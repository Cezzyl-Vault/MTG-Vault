// ══════════════════════════════════════════════════════════
//  DEFAULTS  ·  Festkodierte Standard-Konfiguration
// ══════════════════════════════════════════════════════════
//
//  Die Datenbank läuft auf dem eigenen PC (Windows-Dienste, Ordner local-db) und ist
//  per Tailscale nur für die eigenen Geräte erreichbar:
//    PC  → Postgres + PostgREST (dieselbe Schnittstelle wie bei Supabase)
//    tailscale serve → https://<pc>.<tailnet>.ts.net:8443/rest/v1
//  Die App liest die Werte ausschließlich von hier (js/config.js → loadCfg).
//
//  Sicherheitseinordnung:
//    - Es gibt keinen Login mehr, die App nutzt nur eine Person.
//      Die Sicherheitsgrenze ist das Tailnet: Wer nicht in deinem
//      Tailscale-Netz ist, erreicht die Adresse gar nicht.
//    - Der Schlüssel ist ein mit dem JWT-Secret aus local-db/.env signierter
//      Ausweis für die Rolle "anon". Neu erzeugen: local-db/setup.ps1.
//    - Die Adresse NIE per Tailscale Funnel öffentlich freigeben.
//
//  DEFAULT_USER_ID: feste Nutzer-ID, mit der alle Zeilen gespeichert sind
//  (übernommen aus der früheren Supabase-Datenbank).

const DEFAULT_SUPABASE_URL = 'https://cezzyl-pc.tail93b418.ts.net:8443';
const DEFAULT_SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6Im10Z3ZhdWx0LWxvY2FsIn0.-ZpltZ0MKLWX4jUpZHrgZRG3VwroDK-U9ZRBPw8G0GI';
const DEFAULT_USER_ID = 'be6bebf7-1369-4201-af22-0827d2e6e7bb';
