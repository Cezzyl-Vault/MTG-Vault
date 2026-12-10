# ══════════════════════════════════════════════════════════
#  MTG Vault · Schlüssel für die lokale Datenbank erzeugen
# ══════════════════════════════════════════════════════════
#  Legt local-db\.env an (Datenbank-Passwörter + JWT-Secret) und schreibt den
#  anon-Key (ein mit dem Secret signiertes JWT, Rolle „anon") nach
#  local-db\anon-key.txt. Den anon-Key trägt man in js/defaults.js ein.
#  Vorhandene .env wird NICHT überschrieben (sonst passen Passwörter und
#  bestehende Datenbank nicht mehr zusammen).

$ErrorActionPreference = 'Stop'
$dir = $PSScriptRoot
$envFile = Join-Path $dir '.env'

function New-Secret([int]$bytes) {
  $b = New-Object byte[] $bytes
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  return ([Convert]::ToBase64String($b) -replace '[+/=]', '').Substring(0, [Math]::Min(48, $bytes))
}
function ConvertTo-Base64Url([byte[]]$b) {
  return [Convert]::ToBase64String($b).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

if (Test-Path $envFile) {
  Write-Output '.env existiert schon – bleibt unverändert.'
} else {
  $content = @(
    "POSTGRES_PASSWORD=$(New-Secret 32)",
    "AUTHENTICATOR_PASSWORD=$(New-Secret 32)",
    "JWT_SECRET=$(New-Secret 48)"
  ) -join "`n"
  [IO.File]::WriteAllText($envFile, $content + "`n")
  Write-Output '.env angelegt.'
}

# JWT-Secret aus .env lesen und anon-Key bauen (HS256, ohne Ablaufdatum)
$secret = (Get-Content $envFile | Where-Object { $_ -like 'JWT_SECRET=*' }) -replace '^JWT_SECRET=', ''
$header  = ConvertTo-Base64Url ([Text.Encoding]::UTF8.GetBytes('{"alg":"HS256","typ":"JWT"}'))
$payload = ConvertTo-Base64Url ([Text.Encoding]::UTF8.GetBytes('{"role":"anon","iss":"mtgvault-local"}'))
$hmac = New-Object System.Security.Cryptography.HMACSHA256 (,[Text.Encoding]::UTF8.GetBytes($secret))
$sig = ConvertTo-Base64Url ($hmac.ComputeHash([Text.Encoding]::UTF8.GetBytes("$header.$payload")))
$jwt = "$header.$payload.$sig"
[IO.File]::WriteAllText((Join-Path $dir 'anon-key.txt'), $jwt)
Write-Output 'anon-Key nach anon-key.txt geschrieben.'
