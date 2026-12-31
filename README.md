# MTG Vault

Magic: The Gathering Sammlungs-Manager.

Hostet auf GitHub Pages, alle App-Logik im Browser. Die Daten liegen in einer Datenbank auf
dem eigenen PC (Postgres + PostgREST als Windows-Dienste), erreichbar über Tailscale – siehe
[Datenbank auf dem PC](#datenbank-auf-dem-pc). Bis Dezember 2026 lagen sie bei Supabase.

## Features

**Karten in die Sammlung bringen** (zwei Wege)
- **CSV-Import** (ManaBox-Format): dedupliziert intelligent (Set+Sammlernr+Foil+Sprache), zeigt Live-Fortschritt bei der Anreicherung, lädt die Sammlung auch bei Teilfehlern korrekt neu
- **Manuell per Suche** („＋ Karte hinzufügen", prominent oben in der Sammlung + im Header): Scryfall-Autocomplete → Druckung wählen (mit Bild + EUR-Preis) → Foil/Zustand/Sprache/Anzahl/Kaufpreis setzen. Existiert die Variante schon, wird die Menge erhöht statt doppelt angelegt
- **Per Sprache oder Freitext**: Im „＋ Karte"-Fenster ganze Sätze sagen oder tippen, z.B. „2 Sol Ring from Commander 2021 foil" – dann Enter. Die App findet den Namen per Scryfall-Fuzzy-Suche (verzeiht Aussprache-/Tippfehler), grenzt die Versionen auf die genannte Edition bzw. Sammlernummer („number 263") ein, wählt einen eindeutigen Treffer automatisch und übernimmt Anzahl und Foil. Trennwort vor der Edition: „from" (oder „aus", „von", „edition", „set"); ohne Trennwort werden die letzten Wörter als Edition erkannt. Der 🎤-Knopf nutzt die Spracherkennung des Browsers (Chrome; englisch eingestellt, weil Kartennamen englisch sind). In Brave/Firefox gibt es die nicht – dort das Mikrofon der Handy-Tastatur nutzen, der diktierte Text wird genauso ausgewertet. Nach dem Hinzufügen bleibt das Fenster offen für die nächste Karte
- Beide Wege reichern automatisch an: Manawert, Farben, Kartentyp, Farbidentität, Commander-Legalität und Kartentext (von Scryfall)

**Sammlung**
- **Volltextsuche**: Das Suchfeld durchsucht Name, Set, Kartentyp und Kartentext (Oracle-Text). Mehrere Wörter müssen alle vorkommen, egal wo – „draw creature" findet Kreaturen, die Karten ziehen (`cardMatchesText` in `js/collection.js`). Der Kartentext braucht die Spalte `oracle_text` (`supabase/oracle_text.sql` einmalig ausführen); für vorhandene Karten lädt ihn das Banner „Jetzt anreichern" nach
- Erweiterte Filter: Manawert (Pills 0–5+), Farben (Mana-Symbole WUBRG + ◇), Kartentyp, Foil, Set, Zustand, Seltenheit
- Karten-Gruppierung: gleiche Namen werden zu einem Tile zusammengefasst. Als Bild erscheint die wertvollste Variante (Marktpreis, sonst Kaufpreis; bei Gleichstand die älteste Edition). „🖼 Als Bild" im Karten-Fenster legt eine andere fest, nochmal tippen hebt die Wahl auf (`pickCover` in `js/collection.js`, Spalte `is_cover`)
- **Sortierung nach Farbe**: Abschnitte Weiß, Blau, Schwarz, Rot, Grün, Mehrfarbig, Farblos & Artefakte, Länder (jeweils mit Anzahl), darin alphabetisch — in Kachel- und Listenansicht. Länder = Vorderseite ist ein Land (auch Artefakt-Länder); doppelseitige Karten zählen nach ihrer Farbidentität. Nicht angereicherte Karten stehen unter „Ohne Kartendaten" (`colorCategory` in `js/collection.js`)
- **Weitere Sortierungen**: Auswahlfeld „Sortieren" neben der Suche – Farbe (Standard), Wert, Name, Neueste zuerst. „Wert" ordnet nach dem Preis **einer** Karte (wertvollste Variante; Marktpreis, sonst Kaufpreis), die Anzahl zählt nicht mit
- Stats-Bar mit Einträge/Karten/Wert
- Klick auf Karte → Modal mit allen Varianten als Tabelle
- **Pro Variante einen "+ Deck"-Button**: jede einzelne Druckung kann gezielt zu einem Deck hinzugefügt werden (mit Mengen-Eingabe)
- Export als CSV oder druckbares PDF (respektiert aktive Filter)

**Decks**
- Übersicht mit Karten-Anzahl, Wert €, Ø Manawert, Farb-Punkten pro Deck
- **Karten hinzufügen wie bei deckstats.net**: In jeder Kategorie (und in „Ohne Kategorie") gibt es ein Tippfeld. Kartennamen tippen → Vorschläge (Scryfall-Autocomplete) → anklicken oder Enter → die Karte landet sofort in genau dieser Kategorie. Das Feld bleibt fokussiert, sodass man mehrere Karten zügig hintereinander eintippen kann; daneben ein Anzahl-Feld. Es lassen sich beliebige Karten hinzufügen — **auch solche, die man (noch) nicht besitzt**
- **Maybeboard**: Ganz unten in jedem Deck steht immer das „💭 Maybeboard" (gestrichelt, mit eigenem Tippfeld) für Karten, die man sich überlegt. Es **zählt nicht zum Deck**: nicht bei Kartenzahl (Kopf zeigt „100 Karten · 5 Maybe"), Deck-Übersicht, Statistik, Commander-Prüfung, „In Sammlung" und Deck-Nutzung in der Sammlung (dort nur als Hinweis „(Maybeboard)"). „✦ Fehlende" listet Maybeboard-Karten getrennt und lässt sie aus Text, Download und Wunschliste weg. Karten wandern über „Verschieben" bzw. das Kategorie-Feld zwischen Deck und Maybeboard. Der Export schreibt einen eigenen Block „Maybeboard" (nicht im Arena-Format), der Import erkennt ihn wieder (`isMaybeCat`, `isOutsideDeck`, `mainDeckCards` in `js/decks.js`)
- **Kartensuche mit Filtern**: „🔍 Suchen" im Deck sucht Karten nach Kartentext, Typ, Manawert von/bis, Höchstpreis (€) und Farbidentität (vorbelegt mit der des Commanders), optional mit eigener Scryfall-Syntax (z.B. `kw:flying pow>=4`). Online über Scryfall: nur Commander-legale Karten, sortiert nach Beliebtheit (EDHREC-Rang), je Karte eine legal spielbare Druckung (Druckungs-Filter im Suchtext, siehe CLAUDE.md), 175 pro Seite mit „Weitere laden". Mit „nur Karten aus meiner Sammlung" laufen dieselben Filter lokal (Preis = aktueller Marktpreis). Treffer zeigen Preis und „im Deck" / „Maybe" / „✓ Sammlung"; Bild antippen = groß, „＋" legt die Karte in die gewählte Kategorie (Standard: Maybeboard, Auswahl wird gemerkt) (`js/deck-search.js`)
- **Deck-Kopf**: Ansicht, Bearbeiten, Suchen und Probehand stehen direkt im Kopf; Vorschläge, Fehlende, Liste, In Sammlung, Kategorie anlegen, Teilen, Verlauf und Deck bearbeiten liegen im Menü „⋯ Mehr"
- **EDHREC-Vorschläge**: „⋯ Mehr → 💡 Vorschläge" lädt die Listen von EDHREC für den Commander des Decks (Hohe Synergie, Top-Karten, Kreaturen, Länder …; bei Partnern das Paar). Karten, die schon im Deck sind, werden ausgeblendet, besessene als „✓ Sammlung" markiert, optional „nur aus meiner Sammlung". Pro Karte: Anteil der Decks, die sie spielen, und Synergie. „＋ Deck" legt sie nach Kartentyp in die passende Kategorie, „💭 Maybe" ins Maybeboard – immer in einer legal spielbaren Druckung (`isPlayablePrint`). Antworten werden 24 Stunden gemerkt (`js/edhrec.js`)
- **Deck teilen**: „📋 Als Liste teilen" im Teilen-Fenster schickt die Deckliste als Text (Android-Teilen-Menü bzw. Zwischenablage, mit Kategorien oder einfach) – auch offline. „⋯ Mehr → 🔗 Teilen" erstellt einen Link (`…/?deck=<Schlüssel>`), mit dem man das Deck ansehen kann (nur im eigenen Tailnet) – ohne Konto, immer im aktuellen Stand, nur lesen: Commander, Kategorien mit Bildern, Maybeboard, Manakurve, Marktwert und „Deckliste kopieren". Kaufpreise und Sammlung sind nicht sichtbar. „Link deaktivieren" macht den Link sofort ungültig (`js/share.js`, Datenbank-Funktion `get_shared_deck` in `supabase/deck_share.sql` einmalig ausführen)
- **Versionshistorie**: Jede Änderung an einem Deck landet automatisch im Verlauf (3 Sekunden nach der letzten Änderung). Beim ersten Öffnen entsteht ein „Ausgangsstand", Änderungen innerhalb von 30 Minuten ergeben einen gemeinsamen Eintrag, höchstens 60 Einträge pro Deck. „⋯ Mehr → 🕘 Verlauf" zeigt pro Eintrag, was sich geändert hat (+2 Sol Ring · −1 Counterspell · Brainstorm → Maybeboard), und „↺ Wiederherstellen" setzt das Deck auf diesen Stand zurück – der jetzige Stand wird vorher gesichert, also lässt sich auch das rückgängig machen (`js/deck-history.js`, Tabelle: `supabase/deck_history.sql` einmalig ausführen)
- **Probehand**: „🎲 Probehand" im Deck mischt die Bibliothek (ohne Commander und Maybeboard) und zieht 7 Karten. „↻ Mulligan" nach London-Regel – der erste Mulligan ist im Commander frei, danach tippt man die Karten an, die unter die Bibliothek kommen. „＋ Karte ziehen" spielt Zug für Zug weiter (neue Karten gold umrandet, mit Zug-Nummer), Antippen zeigt die Karte groß. Darunter die Starthand-Statistik: Wahrscheinlichkeit für 2–4 / 0–1 / 5+ Länder, Ø Länder in 7 Karten und „bis Zug 3 mindestens 3 Länder" (hypergeometrische Verteilung, `js/playtest.js`). Am Handy wird die Hand quer gescrollt
- **„Fehlt"-Markierung**: Karten, die in keinem Sammlungs-Eintrag vorkommen, werden abgedunkelt mit rotem „fehlt"-Badge angezeigt (Listen-Ansicht: „fehlt"-Tag). Der Abgleich läuft live über den Kartennamen — wer die Karte später kauft und importiert, sieht die Markierung automatisch verschwinden
- **Jede Karte nur in einem Deck**: Jedes Exemplar der Sammlung gehört zu höchstens einem Deck (2× besessen = reicht für zwei Decks). Automatisch bekommt es das Deck, in dem die Karte zuerst eingetragen wurde; „⇤ Hierher holen" im Karten-Fenster des Decks ordnet sie um (auch offline). Schilder im Deck: „fehlt" (nicht in der Sammlung), „in *Deckname*" (steckt woanders), „1 von 3" (nur ein Teil hier). Standardländer werden nicht zugeordnet, das Maybeboard belegt nichts, das Sideboard zählt mit (`js/deck-claims.js`, Spalte `claimed_at`: `supabase/deck_claim.sql` einmalig ausführen). Die Fehlt-Liste eines Decks trennt „fehlt in der Sammlung" und „steckt in einem anderen Deck"; die Liste über alle Decks zeigt, was für alle Decks gleichzeitig fehlt
- **In welchen Decks steckt eine Karte?** Das Karten-Fenster der Sammlung zeigt unter „In Decks" alle Decks mit dieser Karte (Kategorie + Anzahl, Klick öffnet das Deck). Brauchen die Decks zusammen mehr Exemplare, als du besitzt, erscheint eine Warnung (Basic Lands ausgenommen)
- **Deckliste als Text**: „⇩ Liste importieren" in der Decks-Übersicht legt aus einer eingefügten Liste ein neues Deck an; „⇅ Liste" im Deck exportiert es als Text (mit Kategorien, einfach für Moxfield/Archidekt oder im MTG-Arena-Format, optional mit Set + Nummer) und fügt Karten aus einer Liste hinzu. Versteht „1 Sol Ring", „1x Sol Ring (C21) 263", Archidekt-Kategorien „[Ramp]", Überschriften wie „// Ramp" oder „Commander" sowie MTGO-„SB:"-Zeilen. Nicht gefundene Karten bleiben zum Korrigieren im Feld stehen
- **Deck-Karten in die Sammlung übernehmen**: „⇩ In Sammlung" im Deck (und als Angebot direkt nach einem Listen-Import) geht das Deck Karte für Karte durch. Pro Karte wählt man die genaue Version (Set, Nummer, Normal/Foil) — vorausgewählt ist die Druckung aus dem Deck bzw. die neueste normale Druckung, nur legal spielbare Versionen. Anzahl = Deck-Menge, Kaufpreis = aktueller Preis der Version (änderbar), Zustand und Sprache wählbar. Jede Karte wird sofort gespeichert; vorhandene gleiche Karten bekommen mehr Menge. Standardländer werden übersprungen, gleichnamige Deck-Zeilen zusammengefasst
- **Deck-Karten wieder aus der Sammlung nehmen** (vorübergehend): „⋯ Mehr → ⇧ Aus Sammlung entfernen" listet die Karten des Decks (ohne Maybeboard), die in der Sammlung sind – aus dem aktuellen Stand oder einem älteren Stand aus dem Verlauf. Pro Karte wählbar, wie viele Stück entfernt werden (vorbelegt: Menge im Deck; Standardländer nicht vorausgewählt). Verringert wird zuerst dieselbe Druckung wie im Deck, dann die zuletzt angelegten Einträge; Menge 0 löscht den Eintrag. Vorher Rückfrage und (abwählbar) ein Komplett-Backup, das Deck bleibt unverändert (`js/deck-from-collection.js`)
- **Fehlt-Liste**: „✦ Fehlende" im Deck (pro Deck) bzw. „✦ Fehlende Karten" in der Decks-Übersicht (über alle Decks) zeigt alle nicht besessenen Karten mit Mengen — kopierbar und als .txt herunterladbar (z.B. als Einkaufsliste)
- **Wunschliste mit Preisalarm**: „★ Wunschliste" in der Decks-Übersicht. Karten per Tippfeld hinzufügen oder aus der Fehlt-Liste übernehmen („★ Auf die Wunschliste"), pro Karte einen Wunschpreis setzen. Angezeigt wird die günstigste spielbare Druckung mit Euro-Preis (ohne Goldrand, Silberrand, Sammler-Sets wie Collectors' Edition/30th Anniversary, Token, Übergroße) (Scryfall/Cardmarket) samt Cardmarket-Link (ohne Scryfalls Tracking-Zusätze, die Cloudflare bei Cardmarket blockiert). Liegt der Preis auf oder unter dem Wunschpreis, wird die Zeile grün, der Button zeigt einen Zähler und beim App-Start erscheint einmal am Tag ein Hinweis. Braucht die Tabelle `wishlist` (siehe [Datenbank-Schema](#datenbank-schema))
- Karten-Detail mit zwei Ansichten:
  - **Karten-Ansicht** (Standard): Bilder als Grid, klickbar für Detail-Modal
  - **Listen-Ansicht**: kompakte Zeilen
- **Karten-Größe konfigurierbar** (Klein/Mittel/Groß) — siehe Settings
- **Karten gleichen Namens werden zusammengefasst** dargestellt (z.B. 4× Insel aus 3 Sets = ein Tile mit ×4)
- **Anzahl-Pille** auf jeder Karte immer sichtbar (×N)
- **Bearbeiten-Modus** mit Multi-Select für Verschieben/Entfernen mehrerer Karten gleichzeitig
- **Klick auf eine Deck-Karte** öffnet ein schlichtes Deck-Fenster: Bild, Anzahl (−/＋), Kategorie, „Speichern", „Entfernen", Scryfall-Link und ob die Karte in der Sammlung ist. Keine Sammlungs-Varianten-Tabelle mehr. Im Edit-Modus erfolgt die Mehrfach-Auswahl weiterhin über die Checkbox-Overlay
- **"Alle markieren"-Button** pro Kategorie im Edit-Modus (Toggle)
- Kategorien sortierbar via ▲▼-Pfeile (nur im Edit-Modus sichtbar)
- Kategorien einklappbar via Klick auf Header
- Karten ohne Kategorie landen in "Ohne Kategorie"-Sektion oben
- **Visueller Move-Picker**: Karten verschieben über klickbare Kategorien-Liste (statt Texteingabe)
- **Entkoppelt von der Sammlung**: Ein Deck ist eine reine Kartenliste (Name + Anzahl + Kategorie). Ob du eine Karte besitzt, ist nur eine Anzeige-Info (die „fehlt"-Markierung), kein Fundament — Karten verschwinden nicht aus Decks, wenn sich die Sammlung ändert. In der Sammlung gibt es zusätzlich pro Karte einen „+ Deck"-Knopf als Schnellweg

**Statistik pro Deck** (einklappbar)
- KPIs: Karten + Anzahl Länder / Ø Manawert ohne und mit Ländern / **Marktwert** (aktueller Preis aller Deck-Karten, daneben der Kaufpreis) / **Fehlende Karten kosten** (Marktwert der Karten, die du nicht besitzt)
- Mana-Kurve (ohne Länder)
- Farbverteilung (ohne Länder)
- Typenverteilung
- **Farbquellen**: pro Farbe die farbigen Symbole in den Manakosten (Bedarf, gold) gegen die Quellen (türkis: Länder + Mana-Steine/-Kreaturen bis Manawert 3, laut Scryfall „produced_mana"). ⚠ markiert Farben, deren Anteil an den Quellen deutlich (< 70 %) unter ihrem Anteil am Bedarf liegt. Hybrid zählt für beide Farben, bei Abenteuer-/Split-Karten nur die Vorderseite
- Preise und Manakosten der Deck-Karten lädt die App beim Öffnen gebündelt von Scryfall und merkt sie sich 24 Stunden (`ensureDeckSfData`, localStorage `mtgvault_deck_sf_v1`); besessene Karten nehmen den Live-Preis der Sammlung (inkl. Foil). Standardländer ohne Preis zählen als 0 €
- Zählt auch nicht besessene Karten mit, das Maybeboard nicht. Auf-/Zugeklappt bleibt beim Bearbeiten erhalten

**Commander-Validierung** (nur bei Format = Commander)
- Karten-Anzahl: 100 Hauptdeck + Sideboard separat
- Singleton-Regel (außer Basic Lands, gilt über Hauptdeck + Sideboard)
- Format-Legalität pro Karte (Scryfall)
- Banlist (Scryfall)
- Farbidentität (Karten in Kategorie "Commander" definieren erlaubte Farben)
- Geschützte "Commander"-Kategorie mit 👑
- Prüft auch nicht besessene Karten (deren Legalitäts-Daten werden beim Hinzufügen mitgespeichert)
- Nur außerhalb des Bearbeiten-Modus sichtbar (im Edit-Modus ausgeblendet)

**Statistik global**
- Karten/Einträge/Sets/Foils/Decks, Kaufwert und aktueller **Marktwert**
- **Marktwert-Bereich**: Gewinn/Verlust gegenüber dem Kaufpreis (nur Karten mit Kaufpreis), Top 10 der wertvollsten Karten, größte Gewinner und Verlierer; „↻ Preise" lädt neu. Das Karten-Fenster zeigt pro Variante „jetzt X €" mit Gewinn/Verlust. Preise kommen von Scryfall (Cardmarket) und werden pro Gerät 24 Stunden zwischengespeichert
- Wertentwicklung als Linechart (wöchentliche Snapshots, Live-Preise von Scryfall; Foils nutzen den Foil-Preis)
- Seltenheit, Top Sets, Sprachen, Zustände als Bar-Charts

**Konto & Einstellungen**
- Kein Login: Die App nutzt nur eine Person. Wer in deinem Tailscale-Netz ist, kommt direkt rein
- Settings-Modal: Start-Reiter beim App-Start und Karten-Größe im Deck konfigurierbar (gespeichert im LocalStorage des Browsers)
- **Backup herunterladen** (im Settings-Modal): Sammlung, Decks, Deck-Karten und Preisverlauf als JSON-Datei

**UX**
- **Als App installierbar** (PWA): eigenes Icon auf dem Startbildschirm, startet ohne Browserleiste, öffnet auch offline (siehe [Als App aufs Handy](#als-app-aufs-handy))
- Bottom-Navigation auf Mobile
- Karten-Modal mit Sticky-"Schließen"-Button unten
- Bestätigungs-Modals im App-Stil
- Lade-Indikatoren auf Buttons
- Semantische Toasts (✓/⚠/ℹ)
- Datenbank-Verbindung fest in `js/defaults.js` (kein Setup-Bildschirm)
- Auto-Cache-Busting bei jedem Release

## Projektstruktur

```
MTG-Vault/
├── index.html                    HTML-Skelett + Datei-Referenzen
├── manifest.webmanifest          App-Name, Farben, Icons für die Installation (PWA)
├── sw.js                         Service Worker: Netz zuerst, offline aus dem Cache
├── supabase/wishlist.sql         SQL für die Tabelle der Wunschliste (einmalig ausführen)
├── supabase/oracle_text.sql      SQL für die Spalte Kartentext (Volltextsuche, einmalig ausführen)
├── supabase/deck_history.sql     SQL für die Tabelle der Deck-Versionen (einmalig ausführen)
├── supabase/deck_claim.sql       SQL für die Zuordnung Karte → Deck (einmalig ausführen)
├── supabase/card_cover.sql       SQL für die Bildauswahl pro Karte (einmalig ausführen)
├── supabase/deck_share.sql       SQL für Teilen-Links (Spalte share_token + get_shared_deck)
├── local-db/                     Datenbank auf dem PC (Skripte) – siehe unten
├── icons/                        App-Icons (192/512, maskable, Apple, Favicon)
├── README.md                     diese Datei
├── .github/workflows/
│   └── version-bump.yml          Auto-Versionierung + Cache-Busting
├── styles/
│   ├── base.css                  Variablen, Body, Hintergrund, Scrollbar
│   ├── auth.css                  Logo, DB-Status-Bildschirm
│   ├── header.css                Header, Desktop-Nav, Mobile-Drawer, Bottom-Nav
│   ├── collection.css            Filter, Karten-Grid, Listen-Ansicht, Export-Buttons
│   ├── stats.css                 KPIs, Bar-Charts, Preis-Linechart
│   ├── decks.css                 Decks-Übersicht + Detail (incl. Karten-Grid, Edit-Mode)
│   └── modals.css                Modals + Toast + Spinner, „In Decks"-Block
└── js/
    ├── state.js                  Globale Variablen
    ├── defaults.js               Datenbank-Adresse, Schlüssel und Nutzer-ID
    ├── utils.js                  Hilfsfunktionen (esc, escJs, Toast, Bild-URLs, Modal)
    ├── ui.js                     confirmAction, setBusy, toast{Success,Error,Info}
    ├── settings.js               Nutzer-Einstellungen im LocalStorage
    ├── sets.js                   Scryfall-Sets-Cache
    ├── db.js                     Alle Datenbank-Aufrufe (supabase-js)
    ├── scryfall.js               Karten-Anreicherung
    ├── config.js                 Verbindung, Start ohne Login, DB-Status-Bildschirm
    ├── csv-import.js             ManaBox-CSV Parser (mit Auto-Anreicherung)
    ├── add-card.js               Karte per Scryfall-Suche, Freitext oder Sprache hinzufügen
    │                             (selbstständig: injiziert eigenes Modal, CSS + Buttons)
    ├── collection.js             Sammlung: Filter, Grid/Liste, Karten-Modal (inkl. „In Decks")
    ├── export.js                 CSV-Export + PDF-Druckansicht
    ├── deck-stats.js             Stats-Panel pro Deck
    ├── deck-validation.js        Commander-Validierung (alle 5 Regeln)
    ├── deck-claims.js            Zuordnung: welches Deck bekommt welches Exemplar („Hierher holen")
    ├── decks.js                  Decks-Übersicht, Detail, Karten-/Listen-Modus, Edit-Mode,
    │                             Tippfeld-Hinzufügen pro Kategorie, Deck-Karten-Fenster,
    │                             "fehlt"-Markierung + Fehlt-Liste
    ├── deck-list.js              Deckliste als Text: Export (3 Formate) + Import
    │                             (selbstständig: injiziert eigenes Modal + CSS)
    ├── wishlist.js               Wunschliste mit Wunschpreis + Preisalarm
    │                             (selbstständig: injiziert Button, Modal + CSS)
    ├── deck-to-collection.js     Deck-Karten mit Versionsauswahl in die Sammlung übernehmen
    ├── deck-from-collection.js   Vorübergehend: Karten eines Decks wieder aus der Sammlung nehmen
    │                             (selbstständig: injiziert Modal + CSS, nutzt .acs-* aus add-card.js)
    ├── playtest.js               Probehand: mischen, Mulligan, ziehen, Starthand-Statistik
    ├── deck-search.js            Kartensuche im Deck: Filter, Scryfall-Suche, Treffer ins Deck
    ├── deck-history.js           Versionshistorie: automatische Stände, Unterschiede, Wiederherstellen
    ├── share.js                  Deck teilen: Link erstellen/deaktivieren, Ansicht für Empfänger
    ├── edhrec.js                 EDHREC-Vorschläge für den Commander, Karten ins Deck/Maybeboard
    ├── offline-cache.js          Offline-Modus: Schnappschuss + Warteliste in IndexedDB, Abgleich
    ├── price-tracking.js         Wöchentliche Snapshots, aktuelle Preise pro Karte (24-h-Cache)
    ├── stats.js                  Globale Statistik, Marktwert + Top-Listen, Wertverlaufs-Chart
    └── app.js                    Orchestrierung: View-Wechsel, Mobile-Nav, Startup
```

## Wichtig: Reihenfolge der JS-Dateien

`index.html` lädt die JS-Dateien in einer bestimmten Reihenfolge.
Diese Reihenfolge nicht ändern, sonst funktioniert die App nicht:

1. `state.js` — globale Variablen müssen zuerst existieren
2. `defaults.js` — Hardcoded-Config wird in config.js gelesen
3. `utils.js` — Hilfsfunktionen (esc, escJs) werden überall genutzt
4. `ui.js` — confirmAction, setBusy, Toast-Varianten
5. `settings.js` — Nutzer-Einstellungen
6. `sets.js`, `db.js`, `scryfall.js`
7. `config.js`, `auth.js`, `csv-import.js`, `add-card.js`, `collection.js`, `export.js`, `deck-stats.js`, `deck-validation.js`, `decks.js`, `deck-list.js`, `wishlist.js` und `deck-to-collection.js` (nach `decks.js`, nutzen dessen Helfer; `deck-to-collection.js` zuletzt, braucht `isPlayablePrint` aus `wishlist.js`), `price-tracking.js`, `stats.js`
8. `app.js` — als Letztes, weil hier der Startup-Code läuft

Statistik (`deck-stats.js`) und Validierung (`deck-validation.js`) lösen Deck-Karten
über `resolveDeckCard` aus `decks.js` auf. Das passiert erst zur Laufzeit, daher ist
die Ladereihenfolge zwischen diesen drei Dateien egal.

## Wo ändere ich was?

| Möchtest du… | Bearbeite… |
|---|---|
| Farben, Schriften, Layout | Datei in `styles/` |
| CSV-Import-Logik | `js/csv-import.js` |
| Karte per Suche/Sprache hinzufügen (Satz-Auswertung: `parseCardPhrase`) | `js/add-card.js` |
| Karten-Anreicherung (Scryfall) | `js/scryfall.js` |
| Filter/Anzeige der Sammlung | `js/collection.js` |
| Decks-Logik, Tippfeld-Hinzufügen, Deck-Karten-Fenster, Fehlt-Liste | `js/decks.js` |
| Deckliste importieren/exportieren (Formate, Parser) | `js/deck-list.js` |
| Wunschliste, Wunschpreis, Preisalarm | `js/wishlist.js`, Tabelle: `supabase/wishlist.sql` |
| Deck-Karten in die Sammlung übernehmen (Versionsauswahl) | `js/deck-to-collection.js` |
| Deck-Karten wieder aus der Sammlung nehmen (vorübergehend) | `js/deck-from-collection.js` |
| Versionshistorie der Decks | `js/deck-history.js`, Tabelle: `supabase/deck_history.sql` |
| Deck teilen, Ansicht für Empfänger | `js/share.js`, SQL: `supabase/deck_share.sql` |
| EDHREC-Vorschläge | `js/edhrec.js` |
| Pro-Deck-Statistik | `js/deck-stats.js` |
| Commander-Validierung | `js/deck-validation.js` |
| Globale Statistik + Wertverlauf | `js/stats.js` |
| Preis-Snapshots, aktuelle Preise pro Karte | `js/price-tracking.js` |
| CSV/PDF-Export, Komplett-Backup | `js/export.js` |
| Bestätigungs-Modals, Toasts | `js/ui.js` |
| Texte/Buttons im HTML | `index.html` |
| Datenbank-Adresse/Schlüssel | `js/defaults.js`, `local-db/` |
| Auto-Versionierung | `.github/workflows/version-bump.yml` |

## Auto-Versionierung + Cache-Busting

Bei jedem Push auf `main` läuft eine GitHub Action, die:

1. Die Versionsnummer im Header (`v0.X`) auf die Anzahl der "echten" Commits setzt
2. An alle CSS- und JS-Imports einen `?v=X`-Query-Parameter anhängt

Damit lädt der Browser bei jedem Release frische Dateien — kein manuelles Strg+F5 mehr nötig.

Die Action ignoriert ihre eigenen Commits (markiert mit `[skip ci]`), damit sie keine Endlosschleife produziert.

## Datenbank auf dem PC

Supabase (kostenloser Plan) pausierte das Projekt trotz täglichem Wachhalte-Ping immer
wieder. Seit Dezember 2026 läuft die Datenbank deshalb auf dem eigenen PC – ohne Docker,
als Windows-Dienste, die mit Windows unsichtbar starten:

- **Postgres 17** (per winget installiert), Windows-Dienst `postgresql-x64-17`, Daten in
  `D:\Coden\MTG-Vault-DB\data`, nur auf `localhost:5432` erreichbar
- **PostgREST 12.2.12** (dieselbe Schnittstelle wie bei Supabase unter `/rest/v1`), läuft über
  die Aufgabe „MTG Vault PostgREST" (als SYSTEM beim Systemstart) auf `127.0.0.1:54321`.
  Programm, Konfiguration und Protokoll liegen in `D:\Coden\MTG-Vault-DB`
  (`postgrest\postgrest.exe`, `postgrest.conf`, `start-postgrest.cmd`, `postgrest.log`)

Die Skripte liegen im Ordner `local-db/`:

```
local-db/
├── setup.ps1            Erzeugt .env (Passwörter, JWT-Secret) und anon-key.txt
├── install-admin.ps1    Mit Admin-Rechten: -Install installiert Postgres als Dienst und legt
│                        die Aufgabe „MTG Vault PostgREST" an, -Start startet sie
├── setup-db.ps1         Rollen anon/authenticator + Datenbank anlegen, Sicherung einspielen,
│                        postgrest.conf und start-postgrest.cmd schreiben
├── backup.ps1           Tägliche Sicherung (pg_dump) nach local-db/backups
├── auth-stub.sql        Ersatz für Supabase-„auth": auth.users mit einer Zeile,
│                        auth.uid() liefert immer diese feste Nutzer-ID (steckt auch in
│                        jeder Sicherung)
├── .env                 Geheim, nicht im Repo
└── anon-key.txt         Schlüssel für js/defaults.js, nicht im Repo
```

**So hängt es zusammen**: Die App (GitHub Pages) spricht weiter mit supabase-js, nur mit
einer anderen Adresse. `tailscale serve` gibt PostgREST unter
`https://cezzyl-pc.tail93b418.ts.net:8443/rest/v1` frei – mit HTTPS-Zertifikat, aber
**nur im eigenen Tailnet**. Einen Login gibt es nicht mehr: Wer die Adresse erreicht, ist
im eigenen Tailscale-Netz. Deshalb die Adresse **nie per Tailscale Funnel** öffentlich
machen. PostgREST nimmt außerdem nur Anfragen von der App-Seite an (CORS).

- **Voraussetzungen**: PC an, Tailscale auf PC und Handy. Sonst nichts zu starten
- **Neu aufsetzen** (z.B. neuer PC): `setup.ps1`, `install-admin.ps1 -Install` (als Admin),
  `setup-db.ps1 -Backup <Sicherung>`, PostgREST-Zip von GitHub nach
  `D:\Coden\MTG-Vault-DB\postgrest` entpacken, `install-admin.ps1 -Start` (als Admin)
- **Tailscale-Freigabe neu anlegen**:
  `tailscale serve --bg --https=8443 --set-path /rest/v1 http://127.0.0.1:54321`
- **Backup**: Windows-Aufgabe „MTG Vault Backup" startet `backup.ps1` täglich um 20:00 Uhr
  (war der PC aus, wird sie beim nächsten Start nachgeholt). Sicherungen der letzten 30 Tage
  liegen in `local-db/backups`, das Protokoll in `backups/backup.log`. Wiederherstellen: siehe
  Kopf von `backup.ps1`. Zusätzlich gibt es weiter das Komplett-Backup in der App
- **SQL ausführen**: `& 'C:\Program Files\PostgreSQL\17\bin\psql.exe' -h localhost -U postgres -d mtgvault`
  (Passwort: `POSTGRES_PASSWORD` aus `.env`). Nach neuen Tabellen/Spalten
  `notify pgrst, 'reload schema';` ausführen
- **In der App**: Ist die Datenbank nicht erreichbar (PC aus, Tailscale am Gerät aus),
  startet die App im [Offline-Modus](#als-app-aufs-handy) – Decks bleiben bearbeitbar und
  werden später abgeglichen. Sie prüft alle 15 Sekunden erneut (`checkDbReachable` in
  `js/db.js`, Ablauf in `connectAndStart`/`handleDbUnreachable` in `js/config.js`)
- **Teilen-Links** funktionieren nur auf Geräten im eigenen Tailnet, während der PC läuft

## Als App aufs Handy

- **Android (Chrome)**: Seite öffnen → Menü ⋮ → „App installieren" bzw. „Zum Startbildschirm hinzufügen"
- **iPhone (Safari)**: Seite öffnen → Teilen-Symbol → „Zum Home-Bildschirm"
- **PC (Chrome/Edge)**: Installations-Symbol rechts in der Adressleiste

Die App startet dann mit eigenem Icon und ohne Browserleiste. Der Service Worker
(`sw.js`) lädt jede Datei zuerst frisch aus dem Netz — Updates kommen also wie gewohnt
sofort an. Nur ohne Internet nimmt er die zuletzt geladene Kopie, damit die App trotzdem
startet. Kartenbilder von `cards.scryfall.io` speichert er zusätzlich „Cache zuerst" in
einem eigenen Cache (höchstens 800 Bilder, die ältesten fliegen raus). Datenbank- und
Scryfall-API-Anfragen werden nicht zwischengespeichert. Icons neu erzeugen: Bilder in
`icons/` ersetzen (gleiche Namen und Größen).

**Offline-Modus** (`js/offline-cache.js`): Nach jedem Laden legt die App gedrosselt
(höchstens 1× pro Minute) einen Schnappschuss aller Tabellen in IndexedDB ab. Ist die
Datenbank beim Start oder während der Nutzung nicht erreichbar (PC aus, Tailscale aus,
kein Netz), öffnet die App direkt diesen Stand – Banner „📡 Offline · Stand …", Status
„Offline". Nur ohne gespeicherten Stand erscheint der Bildschirm „PC nicht erreichbar".

- **Decks bleiben bearbeitbar**: Deck anlegen, umbenennen, löschen, Karten hinzufügen
  (Eingabefeld, Suche, EDHREC), Anzahl/Kategorie ändern, entfernen, Kategorien. Kartensuche,
  Bilder und EDHREC kommen weiter aus dem Internet
- **Sammlung, Wunschliste, Teilen-Links und Verlauf** sind offline gesperrt bzw. ausgeblendet
  (das Teilen-Fenster bietet offline nur „📋 Als Liste teilen")
- **Technisch**: Ein Offline-Client ersetzt `_sb`. Lese-Abfragen beantwortet er aus dem
  Schnappschuss. Schreibzugriffe auf `decks`/`deck_cards` ändert er sofort im Schnappschuss
  (neue Zeilen bekommen schon hier `id` und `created_at`) und legt sie zusätzlich in eine
  Warteliste (IndexedDB-Store `outbox`). Beides übersteht einen Neustart der App. Das Banner
  zeigt „N Änderungen warten"
- **Abgleich** (`syncOutbox`): Alle 15 Sekunden, beim Zurückkehren in die App, wenn das Netz
  zurückkommt und per „↻ Abgleichen" prüft die App die Verbindung. Ist der PC erreichbar,
  spielt sie die Warteliste der Reihe nach ein und lädt dann neu. Schon übertragene Zeilen
  (gleiche `id`) werden nicht doppelt angelegt, Karten für ein inzwischen gelöschtes Deck
  übersprungen. Jeder andere Fehler stoppt den Abgleich – der Rest bleibt in der Warteliste,
  ein Banner „⚠ N Änderungen warten · ↻ Abgleichen" bietet einen neuen Versuch an
- **Konflikte**: einfache Regel – die Änderungen vom Handy werden in ihrer Reihenfolge
  nachgespielt, die letzte Änderung gewinnt
- Kartenbilder erscheinen offline nur, wenn sie vorher schon einmal angezeigt wurden

## Datenbank-Schema

Neue Spalten oder Tabellen werden per `psql` in der Datenbank auf dem PC angelegt
(siehe [Datenbank auf dem PC](#datenbank-auf-dem-pc)). Die Dateien in `supabase/` stammen
noch aus der Supabase-Zeit und sind in der lokalen Datenbank schon enthalten. Fehlen
bei Karten angereicherte Daten (Manawert, Farben, Typ …), bietet ein Banner in der
Sammlung an, sie von Scryfall nachzuladen. Aktuelle Tabellen:

```
cards          standardfelder + mana_value, colors[], type_line,
                color_identity[], legal_commander,
                oracle_text (anlegen: supabase/oracle_text.sql)
                is_cover (als Bild gewählte Variante; anlegen: supabase/card_cover.sql)
decks          standardfelder + category_order[],
                share_token (uuid, nur bei geteilten Decks; anlegen: supabase/deck_share.sql)
deck_cards     deck_id, card_id (nullable!), category, quantity
                + eigene Karten-Identität für nicht besessene Karten:
                card_name, scryfall_id, set_code, set_name,
                collector_number, rarity, mana_value, colors[],
                color_identity[], type_line, legal_commander
                + claimed_at (Zeitpunkt von „Hierher holen", sonst leer;
                anlegen: supabase/deck_claim.sql)
price_snapshots user_id, snapshot_date, total_value, card_count
                (unique pro user_id+snapshot_date)
wishlist       user_id, card_name, max_price, note
                (unique pro user_id+card_name; anlegen: supabase/wishlist.sql)
deck_history   user_id, deck_id (on delete cascade), note, cards (jsonb:
                alle Deck-Zeilen eines Stands), created_at, updated_at
                (anlegen: supabase/deck_history.sql)
```

Zum `deck_cards`-Design: Jede Zeile trägt ihre Karten-Identität selbst
(`card_name`, `scryfall_id`, …) und hat `card_id = NULL` — egal ob sie über das
Tippfeld oder über „+ Deck" in der Sammlung entstanden ist. Das Deck funktioniert
damit auch als Wunschliste, und Löschen in der Sammlung lässt Decks unberührt.
Ob eine Karte "besessen" ist, wird zur Laufzeit per Namensabgleich mit der
Sammlung ermittelt (nicht gespeichert); dabei wird bevorzugt dieselbe Druckung
(`scryfall_id`) angezeigt. Welches Deck die Exemplare bekommt, berechnet
`buildDeckClaims()` in `js/deck-claims.js` (jüngstes `claimed_at`, sonst ältestes
`created_at`).

`card_id` ist eine Altlast: Früher speicherte „+ Deck" nur diesen Verweis, und
wegen `on delete cascade` verschwand die Deck-Karte mit der Sammlungskarte. Solche
Zeilen stellt die App beim Start einmalig um (`migrateLegacyDeckCards` in
`js/decks.js`, mit Rückfrage und vorherigem Backup).

Die Row-Level-Security-Regeln aus Supabase sind noch da (`auth.uid() = user_id`). Lokal
liefert `auth.uid()` immer die eine feste Nutzer-ID (`local-db/auth-stub.sql`), die auch in
`js/defaults.js` als `DEFAULT_USER_ID` steht.

## Lokale Entwicklung

GitHub Pages liefert die Dateien direkt aus — kein Build-Step nötig.

Für lokales Testen einen einfachen HTTP-Server starten (nicht via `file://` öffnen,
sonst werden die externen Dateien nicht geladen):

```bash
python3 -m http.server 8000
# oder
npx serve
```

Dann im Browser `http://localhost:8000` öffnen.

## Tipps für die Bearbeitung

**Inline-Eventhandler & Apostrophen**: Wenn du in einem Template-String einen `onclick="foo('${name}')"` einbaust und der Inhalt von `name` einen Apostroph enthalten kann (z.B. Karten-Namen wie *Morningtide's Light*), nutze `escJs(name)` statt `esc(name)`. `esc()` ist HTML-Escape und produziert `&#39;`, was beim Browser-Parsen wieder zu `'` wird und das JS-String-Literal beendet. `escJs()` macht die richtige Maskierung mit Backslash für JS.

**State im Deck-Detail**: Edit-Modus, View-Modus und eingeklappte Kategorien sind in `state.js` verwaltet (`deckEditMode`, `deckViewMode`, `deckCollapsedCategories`, `deckEditSelected`). Beim Schließen des Decks werden diese Werte zurückgesetzt — beim Wechsel zwischen Decks bleibt aber der View-Modus bestehen.

**Selbst-injizierende Module**: `add-card.js` und der Erweiterungs-Block am Ende
von `decks.js` fügen ihre Modals, Styles und Buttons selbst ins DOM ein. Vorteil:
neue Features brauchen keine `index.html`-Änderung. Wer deren Aussehen ändern
will, sucht das CSS also in der jeweiligen JS-Datei (Style-Tags `#acs-styles`
in add-card.js bzw. `#dx-styles` und `#dx2-styles` in decks.js), nicht in `styles/`.
