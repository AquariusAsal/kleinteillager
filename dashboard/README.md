# Dashboard – Automatisches Kleinteilelager

Web-Dashboard für die Diplomarbeit „Automatisches Kleinteilelager“.
Es zeigt den Lagerstand der Boxen, den Buchungsverlauf und löst eine Ausgabe aus.
Gebaut mit **HTML, CSS und TypeScript** (ohne Framework), gestartet mit **Vite**.

Die Daten kommen vom **Backend** (Ordner `backend/`, ASP.NET Core mit Datenbank).
Zum Arbeiten ohne Backend gibt es einen **Mock-Server** mit denselben Beispieldaten
(24 Boxen, 6 Artikel), die nur im Arbeitsspeicher liegen.

## Starten

Voraussetzung: [Node.js](https://nodejs.org) ab Version 20 (LTS).

Zuerst das Backend starten (siehe `backend/README.md`), dann:

```bash
cd dashboard
npm install      # nur beim ersten Mal
npm run dev      # mit echtem Backend auf http://localhost:5080
npm run dev:mock # ohne Backend, mit Mock-Server
```

Dann im Browser <http://localhost:5173> öffnen.
Vom Touch-Display oder Handy im selben Netz geht es über die „Network“-Adresse,
die Vite im Terminal anzeigt.

Weitere Befehle:

| Befehl            | Wozu                                                          |
|-------------------|---------------------------------------------------------------|
| `npm run build`   | prüft TypeScript und baut die fertige Seite in den Ordner `dist/` |
| `npm run preview` | zeigt den Build an (ohne Mock-Server, braucht echtes Backend) |

Nach `npm run build` kann auch das Backend selbst den Ordner `dist/` ausliefern
(dann nur <http://localhost:5080> öffnen).

## Seiten

- **Lager** – Raster wie im Regal (Reihen A–D, Spalten 1–6). Jede Box zeigt Artikel und Stückzahl.
  Grün = OK, gelb = unter Mindestbestand, rot = leer, gestrichelt = frei.
  Aktualisiert sich alle 5 Sekunden.
- **Ausgabe** – Artikel antippen, Menge mit − / + oder Schnellwahl wählen, „ausgeben“ drücken.
  Das Backend lässt das (vorerst simulierte) Portal die Box holen und zurückstellen,
  das dauert ca. 1,5 s, dann wird abgebucht.
- **Einlagern** – Artikel antippen (oder unten „Neuer Artikel“ anlegen), Menge wählen.
  Das Dashboard schlägt eine Ziel-Box vor (zuerst eine Box mit demselben Artikel, in die die Menge
  noch passt, sonst die erste freie). Im kleinen Regal darunter lässt sich jede freie Box oder jede
  Box mit demselben Artikel selbst wählen. Bei einer freien Box kann der Mindestbestand gesetzt werden.
  Während das Portal fährt, zeigt die Seite die Schritte (Box holen, buchen, zurückstellen),
  danach das Ergebnis mit der Buchungsnummer.
- **Verlauf** – Liste der letzten 50 Buchungen (Einlagerung, Ausgabe, Korrektur).

Das Layout ist für ein 7"-Display (800×480) ausgelegt: alle Knöpfe sind mindestens 48 px hoch.

## REST-Schnittstelle (für das Backend)

Das Dashboard nutzt diese Endpunkte des Backends (Details in `backend/README.md`).
Die genauen Datentypen stehen in `src/types.ts`.

| Methode | Pfad                     | Antwort                                   |
|---------|--------------------------|-------------------------------------------|
| GET     | `/api/bestand`           | Liste aller Lagerplätze mit Artikel, Menge, Mindestbestand, Kapazität |
| GET     | `/api/buchungen?limit=50`| Letzte Buchungen, neueste zuerst          |
| GET     | `/api/artikel`           | alle Artikel                              |
| POST    | `/api/artikel`           | Body `{ "bezeichnung": "…", "norm": "…" }` |
| GET     | `/api/portal`            | Portal-Zustand und Schritt des Auftrags (für die Fortschrittsanzeige) |
| POST    | `/api/ausgabe`           | Body `{ "artikelId": 2, "menge": 10 }`    |
| POST    | `/api/einlagern`         | Body `{ "artikelId": 2, "menge": 25, "lagerplatzId": 20, "mindestbestand": 30 }` |

Bei Fehlern antwortet das Backend mit HTTP 4xx und `{ "ok": false, "meldung": "…" }`.
Die Meldung wird im Dashboard angezeigt.

Beispiel `/api/bestand` (ein Eintrag):

```json
{
  "lagerplatz": { "id": 1, "name": "A1", "reihe": 1, "spalte": 1 },
  "artikel": { "id": 1, "bezeichnung": "Zylinderschraube M3x10", "norm": "DIN 912" },
  "menge": 180,
  "mindestbestand": 50,
  "kapazitaet": 500
}
```

## Backend oder Mock

`npm run dev` leitet alle Anfragen an `/api/...` an `BACKEND_URL` in `vite.config.ts` weiter
(Standard `http://localhost:5080`). `npm run dev:mock` startet Vite im Modus „mock“,
dann antwortet der Mock-Server. Den Nur-Lesen-Modus zeigt der Mock mit
`$env:MOCK_NUR_LESEN=1; npm run dev:mock` (PowerShell).

## Ordnerstruktur

```
dashboard/
├── index.html          Grundgerüst mit Kopfzeile und Navigation
├── vite.config.ts      Adresse des Backends, Mock-Modus
├── mock/
│   ├── daten.ts        Beispieldaten (Artikel, Boxen, Buchungen)
│   └── mockServer.ts   Mock-Backend mit denselben Endpunkten wie das Backend
└── src/
    ├── main.ts         Navigation zwischen den Seiten
    ├── api.ts          alle Backend-Aufrufe an einer Stelle
    ├── types.ts        Datentypen (passend zu den DB-Tabellen)
    ├── hilfen.ts       kleine Hilfsfunktionen
    ├── style.css       Gestaltung inkl. Touch-Layout
    └── views/
        ├── lager.ts      Seite „Lager“
        ├── ausgabe.ts    Seite „Ausgabe“
        ├── einlagern.ts  Seite „Einlagern“
        └── buchungen.ts  Seite „Verlauf“
```

## Bekannte Vereinfachungen (Version 0.1)

- Eine Ausgabe kommt immer aus genau einer Box (die kleinste, die genug enthält).
- Keine Anmeldung / Benutzerverwaltung.
- Alle Boxen fassen gleich viel (`Lager:BoxKapazitaet`, Standard 500 Stück).
- Beim Einlagern wird gebucht, sobald die Box an der Entnahme steht; eine Bestätigung
  „Teile eingelegt“ durch den Bediener gibt es noch nicht.
- Korrekturbuchungen gibt es nur in den Beispieldaten.
