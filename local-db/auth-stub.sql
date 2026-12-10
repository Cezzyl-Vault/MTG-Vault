-- ══════════════════════════════════════════════════════════
--  Ersatz für das Supabase-Schema „auth" (lokale Datenbank ohne Login)
-- ══════════════════════════════════════════════════════════
--  Die Tabellen aus Supabase verweisen auf auth.users und nutzen auth.uid()
--  als Standardwert und in den Zugriffsregeln. Lokal gibt es nur einen
--  Nutzer: auth.uid() liefert immer dessen feste ID (einzige Zeile in auth.users), damit bleiben Aufbau,
--  Regeln und Daten unverändert gültig.
--  :uid wird beim Einspielen gesetzt (psql -v uid=...).
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key);
insert into auth.users(id) values (:'uid') on conflict do nothing;
create or replace function auth.uid() returns uuid
  language sql stable security definer set search_path = auth as $f$ select id from auth.users limit 1 $f$;
grant usage on schema auth to anon;
grant execute on function auth.uid() to anon;
