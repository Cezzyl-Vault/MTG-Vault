# ══════════════════════════════════════════════════════════
#  MTG Vault · Supabase-Datenbank komplett sichern (einmalig, für den Umzug)
# ══════════════════════════════════════════════════════════
#  Holt Aufbau und Daten des Schemas „public" per pg_dump (läuft im
#  Docker-Container, nichts zu installieren) und schreibt sie nach
#  local-db\supabase-dump.sql. Die Datei enthält deine Daten und bleibt
#  lokal (.gitignore).
#
#  Ausführen in PowerShell:  .\dump-supabase.ps1
#  Das Passwort wird verdeckt abgefragt und nirgends gespeichert.

$ErrorActionPreference = 'Stop'
$dir = $PSScriptRoot

Write-Host ''
Write-Host 'Supabase-Dashboard → oben „Connect" → Reiter „Connection String"'
Write-Host '→ Methode „Session pooler" → die Zeile postgresql://… kopieren.'
Write-Host ''
$conn = (Read-Host 'Verbindungs-Adresse einfügen').Trim()
if ($conn -notmatch '^postgres(ql)?://') { throw 'Das sieht nicht nach einer Adresse postgresql://… aus.' }
# Direkte Verbindung (db.<ref>.supabase.co) geht nur über IPv6 – Docker hat das nicht
if ($conn -match '@db\.[a-z0-9]+\.supabase\.co') {
  throw 'Das ist die Adresse der direkten Verbindung (nur IPv6). Bitte bei „Method" auf „Session pooler" umstellen und die Adresse mit „pooler.supabase.com" kopieren.'
}
# Platzhalter bzw. Passwort aus der Adresse nehmen, Passwort kommt separat
$conn = $conn -replace '^(postgres(?:ql)?://[^:@/]+):[^@]*@', '$1@'

$sec = Read-Host 'Datenbank-Passwort (wird nicht angezeigt)' -AsSecureString
$env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
  [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))

try {
  Write-Host 'Sichere… (dauert meist unter einer Minute)'
  docker run --rm -e PGPASSWORD -v "${dir}:/out" postgres:17-alpine `
    pg_dump $conn --schema=public --no-owner --no-privileges -f /out/supabase-dump.sql
  if ($LASTEXITCODE -ne 0) { throw "pg_dump ist fehlgeschlagen (Code $LASTEXITCODE)." }
  $kb = [Math]::Round((Get-Item (Join-Path $dir 'supabase-dump.sql')).Length / 1KB)
  Write-Host "Fertig: local-db\supabase-dump.sql ($kb KB)" -ForegroundColor Green
} finally {
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}
