-- MTG Vault · Zuordnung: jedes Exemplar der Sammlung gehört zu höchstens einem Deck
-- Einmal ausführen (Befehl siehe README, Abschnitt „Datenbank auf dem PC“).
--
-- claimed_at = wann die Karte mit „Hierher holen“ in dieses Deck geholt wurde.
-- Leer heißt: automatisch, das Deck mit dem ältesten Eintrag bekommt die Karte.

alter table public.deck_cards add column if not exists claimed_at timestamptz;

notify pgrst, 'reload schema';
