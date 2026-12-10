#!/bin/sh
# Läuft nur beim allerersten Start (leeres Daten-Volume).
# Rollen für PostgREST: „authenticator" meldet sich an und wechselt in „anon".
# Ohne Login in der App ist „anon" die einzige Rolle (Sicherheitsgrenze = Tailnet).
set -e
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<EOSQL
  create role anon nologin;
  create role authenticator login noinherit password '${AUTHENTICATOR_PASSWORD}';
  grant anon to authenticator;
  grant usage on schema public to anon;
  alter default privileges in schema public grant select, insert, update, delete on tables to anon;
  alter default privileges in schema public grant usage, select on sequences to anon;
  alter default privileges in schema public grant execute on functions to anon;
EOSQL
