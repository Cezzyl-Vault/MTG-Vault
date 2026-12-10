# ══════════════════════════════════════════════════════════
#  MTG Vault · Datenbank anlegen und PostgREST konfigurieren (ohne Admin)
# ══════════════════════════════════════════════════════════
#  Voraussetzung: install-admin.ps1 -Install ist gelaufen.
#   1. Rollen anon/authenticator und Datenbank „mtgvault" anlegen
#   2. Sicherung (Standard: neueste in local-db\backups) einspielen
#   3. D:\Coden\MTG-Vault-DB\postgrest.conf und start-postgrest.cmd schreiben
#  Passwörter und JWT-Secret kommen aus local-db\.env – der anon-Schlüssel
#  in js/defaults.js bleibt dadurch gültig.

param([string]$Backup)
$ErrorActionPreference = 'Stop'
$base  = 'D:\Coden\MTG-Vault-DB'
$pgBin = 'C:\Program Files\PostgreSQL\17\bin'
$cfg = @{}
Get-Content (Join-Path $PSScriptRoot '.env') | Where-Object { $_ -match '^\w+=' } |
  ForEach-Object { $k, $v = $_ -split '=', 2; $cfg[$k] = $v }

if (-not $Backup) {
  $Backup = (Get-ChildItem (Join-Path $PSScriptRoot 'backups') -Filter 'mtgvault-*.sql' |
             Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
}
if (-not (Test-Path $Backup)) { throw "Sicherung nicht gefunden: $Backup" }

$env:PGPASSWORD = $cfg.POSTGRES_PASSWORD
function Invoke-Psql([string]$db, [string]$sql) {
  $sql | & "$pgBin\psql.exe" -h localhost -U postgres -d $db -v ON_ERROR_STOP=1 -q
  if ($LASTEXITCODE -ne 0) { throw "psql-Fehler ($db)" }
}
try {
  # 1. Rollen + Datenbank
  Invoke-Psql 'postgres' @"
do `$`$ begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select from pg_roles where rolname = 'authenticator') then
    create role authenticator login noinherit password '$($cfg.AUTHENTICATOR_PASSWORD)';
  end if;
end `$`$;
grant anon to authenticator;
"@
  $exists = & "$pgBin\psql.exe" -h localhost -U postgres -d postgres -Atc "select 1 from pg_database where datname='mtgvault'"
  if ($exists -eq '1') { throw 'Datenbank mtgvault existiert schon – zum Neuaufbau vorher löschen.' }
  Invoke-Psql 'postgres' "create database mtgvault;"
  Invoke-Psql 'mtgvault' @"
grant usage on schema public to anon;
alter default privileges in schema public grant select, insert, update, delete on tables to anon;
alter default privileges in schema public grant usage, select on sequences to anon;
alter default privileges in schema public grant execute on functions to anon;
"@

  # 2. Sicherung einspielen (Schema „public" gibt es schon → diese Zeilen auslassen)
  $sql = Get-Content $Backup -Encoding UTF8 | Where-Object { $_ -notmatch '^(CREATE SCHEMA public;|COMMENT ON SCHEMA public )' }
  ($sql -join "`n") | & "$pgBin\psql.exe" -h localhost -U postgres -d mtgvault -v ON_ERROR_STOP=1 -q --single-transaction | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Einspielen der Sicherung fehlgeschlagen' }
  Write-Output ('Eingespielt: ' + [IO.Path]::GetFileName($Backup))

  # 3. PostgREST-Konfiguration (enthält Passwort + Secret → liegt außerhalb des Repos)
  @"
db-uri = "postgres://authenticator:$($cfg.AUTHENTICATOR_PASSWORD)@localhost:5432/mtgvault"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "$($cfg.JWT_SECRET)"
db-max-rows = 1000
server-host = "127.0.0.1"
server-port = 54321
server-cors-allowed-origins = "https://cezzyl-vault.github.io,http://localhost:8000"
openapi-mode = "disabled"
log-level = "error"
"@ | Set-Content (Join-Path $base 'postgrest.conf') -Encoding ascii

  # Startdatei für die Autostart-Aufgabe: PostgREST braucht libpq aus dem
  # Postgres-bin-Ordner; endet es (z.B. DB noch nicht bereit), neu starten
  @"
@echo off
set PATH=$pgBin;%PATH%
:loop
"$base\postgrest\postgrest.exe" "$base\postgrest.conf" >> "$base\postgrest.log" 2>&1
timeout /t 5 /nobreak > nul
goto loop
"@ | Set-Content (Join-Path $base 'start-postgrest.cmd') -Encoding ascii
  Write-Output 'postgrest.conf und start-postgrest.cmd geschrieben'
} finally {
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}
