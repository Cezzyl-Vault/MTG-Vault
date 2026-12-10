# ══════════════════════════════════════════════════════════
#  MTG Vault · Datenbank sichern (läuft täglich als Windows-Aufgabe)
# ══════════════════════════════════════════════════════════
#  Schreibt einen kompletten pg_dump (Aufbau + Daten, Schemas public und auth)
#  nach local-db\backups\mtgvault-JJJJ-MM-TT.sql und löscht Sicherungen,
#  die älter als 30 Tage sind. Passwort aus local-db\.env.
#
#  Wiederherstellen (baut die Datenbank aus einer Sicherung neu auf):
#    1. Aufgabe „MTG Vault PostgREST" beenden (Aufgabenplanung, als Admin)
#    2. & 'C:\Program Files\PostgreSQL\17\bin\psql.exe' -h localhost -U postgres -c "drop database mtgvault;"
#    3. .\setup-db.ps1 -Backup backups\mtgvault-….sql
#    4. Aufgabe wieder starten (oder PC neu starten)

$ErrorActionPreference = 'Stop'
$dir = Join-Path $PSScriptRoot 'backups'
$pgDump = 'C:\Program Files\PostgreSQL\17\bin\pg_dump.exe'
$keepDays = 30
New-Item -ItemType Directory -Force $dir | Out-Null
$file = Join-Path $dir ('mtgvault-' + (Get-Date -Format 'yyyy-MM-dd') + '.sql')
$log = Join-Path $dir 'backup.log'

function Write-Log([string]$msg) {
  Add-Content -Path $log -Value ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + ' ' + $msg) -Encoding UTF8
}

try {
  $env:PGPASSWORD = ((Get-Content (Join-Path $PSScriptRoot '.env')) | Where-Object { $_ -like 'POSTGRES_PASSWORD=*' }) -replace '^POSTGRES_PASSWORD=', ''
  $tmp = "$file.tmp"
  & $pgDump -h localhost -U postgres -d mtgvault --schema=public --schema=auth --no-owner -f $tmp
  if ($LASTEXITCODE -ne 0) { throw "pg_dump fehlgeschlagen (Code $LASTEXITCODE). Läuft der Dienst postgresql-x64-17?" }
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
} finally {
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}
