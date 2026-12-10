# ══════════════════════════════════════════════════════════
#  MTG Vault · Datenbank ohne Docker einrichten (Teil mit Admin-Rechten)
# ══════════════════════════════════════════════════════════
#  Läuft mit Admin-Rechten (Windows fragt einmal nach). Macht:
#   -Install : Postgres 17 per winget als Windows-Dienst installieren
#              (Daten in D:\Coden\MTG-Vault-DB\data, nur auf localhost)
#              und die Autostart-Aufgabe „MTG Vault PostgREST" anlegen
#   -Start   : PostgREST-Aufgabe jetzt starten
#  Alles wird nach D:\Coden\MTG-Vault-DB\install.log protokolliert.
#  Das Superuser-Passwort kommt aus local-db\.env (POSTGRES_PASSWORD).

param([switch]$Install, [switch]$Start)
$ErrorActionPreference = 'Stop'
$base   = 'D:\Coden\MTG-Vault-DB'
$pgBin  = 'C:\Program Files\PostgreSQL\17\bin'
$svc    = 'postgresql-x64-17'
$task   = 'MTG Vault PostgREST'
$log    = Join-Path $base 'install.log'
New-Item -ItemType Directory -Force $base | Out-Null
function Log([string]$m) { Add-Content $log ((Get-Date -Format 'HH:mm:ss') + ' ' + $m) -Encoding UTF8; Write-Host $m -ForegroundColor Cyan }

try {
  if ($Install) {
    Log '── Installation startet'
    $pw = ((Get-Content (Join-Path $PSScriptRoot '.env')) | Where-Object { $_ -like 'POSTGRES_PASSWORD=*' }) -replace '^POSTGRES_PASSWORD=', ''
    if (-not $pw) { throw 'POSTGRES_PASSWORD fehlt in .env' }

    if (-not (Test-Path "$pgBin\postgres.exe")) {
      $override = "--mode unattended --unattendedmodeui none --superpassword $pw --serverport 5432 " +
                  "--datadir `"$base\data`" --disable-components pgAdmin,stackbuilder"
      Write-Host 'Lade und installiere Postgres 17 – das dauert ein paar Minuten, Fenster bitte offen lassen…' -ForegroundColor Yellow
      winget install -e --id PostgreSQL.PostgreSQL.17 --silent --accept-package-agreements `
        --accept-source-agreements --override $override
      if (-not (Test-Path "$pgBin\postgres.exe")) { throw "Postgres-Installation fehlgeschlagen (winget-Code $LASTEXITCODE)" }
      Log 'Postgres installiert'
    } else { Log 'Postgres war schon installiert' }

    # Nur auf dem PC selbst erreichbar (nicht über das Netzwerk/Tailnet)
    $env:PGPASSWORD = $pw
    & "$pgBin\psql.exe" -h localhost -U postgres -d postgres -qc "alter system set listen_addresses = 'localhost';"
    Remove-Item Env:PGPASSWORD
    Set-Service $svc -StartupType Automatic
    Restart-Service $svc
    Log "Dienst ${svc}: $((Get-Service $svc).Status), Start: Automatisch, nur localhost"

    # PostgREST beim Systemstart unsichtbar starten (als SYSTEM, ohne Anmeldung)
    $action   = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c `"$base\start-postgrest.cmd`"" -WorkingDirectory $base
    $trigger  = New-ScheduledTaskTrigger -AtStartup
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
                  -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)
    $principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
    Register-ScheduledTask -TaskName $task -Description 'MTG Vault: PostgREST-Schnittstelle (Port 54321, nur localhost)' `
      -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
    Log "Aufgabe „$task“ angelegt"
  }
  if ($Start) {
    Start-ScheduledTask -TaskName $task
    Log "Aufgabe „$task“ gestartet"
  }
  Log 'OK'
  $code = 0
} catch {
  Log ('FEHLER ' + $_.Exception.Message)
  $code = 1
}
if ($Install) { Read-Host 'Fertig – Enter drücken zum Schließen' | Out-Null }
exit $code
