-- MTG Vault · Welche Variante einer Karte in der Sammlung als Bild erscheint
-- Einmal ausführen (Befehl siehe README, Abschnitt „Datenbank auf dem PC“).
--
-- is_cover = true: vom Nutzer im Karten-Fenster gewählt („Als Bild zeigen“).
-- Leer heißt: automatisch, die wertvollste Variante.
-- Absichtlich ohne „not null“, damit Importe ohne dieses Feld weiter funktionieren.

alter table public.cards add column if not exists is_cover boolean;

notify pgrst, 'reload schema';
