# ══════════════════════════════════════════════════════════
#  MTG Vault · Datenbank sichern (läuft täglich als Windows-Aufgabe)
# ══════════════════════════════════════════════════════════
#  Schreibt einen kompletten pg_dump (Aufbau + Daten, Schemas public und auth)
#  nach local-db\backups\mtgvault-JJJJ-MM-TT.sql und löscht Sicherungen,
#  die älter als 30 Tage sind.
#
#  Wiederherstellen (überschreibt die aktuelle Datenbank!):
#    docker exec -i mtgvault-db-1 psql -U postgres -d mtgvault -c "drop schema public cascade; drop schema auth cascade;"
#    Get-Content backups\mtgvault-….sql -Raw | docker exec -i mtgvault-db-1 psql -U postgres -d mtgvault
#    docker exec mtgvault-db-1 psql -U postgres -d mtgvault -c "notify pgrst, 'reload schema';"

$ErrorActionPreference = 'Stop'
$dir = Join-Path $PSScriptRoot 'backups'
$keepDays = 30
New-Item -ItemType Directory -Force $dir | Out-Null
$file = Join-Path $dir ('mtgvault-' + (Get-Date -Format 'yyyy-MM-dd') + '.sql')
$log = Join-Path $dir 'backup.log'

function Write-Log([string]$msg) {
  Add-Content -Path $log -Value ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + ' ' + $msg) -Encoding UTF8
}

try {
  # pg_dump läuft im Container und schreibt nach stdout → Datei auf dem PC
  $tmp = "$file.tmp"
  cmd /c "docker exec mtgvault-db-1 pg_dump -U postgres -d mtgvault --schema=public --schema=auth --no-owner > `"$tmp`""
  if ($LASTEXITCODE -ne 0) { throw "pg_dump fehlgeschlagen (Code $LASTEXITCODE). Läuft Docker?" }
  if ((Get-Item $tmp).Length -lt 1000) { throw 'Sicherung ist verdächtig klein.' }
  Move-Item -Force $tmp $file
  Get-ChildItem $dir -Filter 'mtgvault-*.sql' |
    Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$keepDays) } |
    Remove-Item -Force
  Write-Log ("OK " + [IO.Path]::GetFileName($file) + ' (' + [Math]::Round((Get-Item $file).Length / 1KB) + ' KB)')
} catch {
  Write-Log ('FEHLER ' + $_.Exception.Message)
  if (Test-Path "$file.tmp") { Remove-Item -Force "$file.tmp" }
  exit 1
}
