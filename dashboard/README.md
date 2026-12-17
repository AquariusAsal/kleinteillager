# Dashboard – Automatisches Kleinteilelager

Web-Dashboard für die Diplomarbeit „Automatisches Kleinteilelager“.
Es zeigt den Lagerstand der Boxen, den Buchungsverlauf und löst eine Ausgabe aus.
Gebaut mit **HTML, CSS und TypeScript** (ohne Framework), gestartet mit **Vite**.

Solange es noch kein echtes Backend gibt, liefert ein **Mock-Server** Beispieldaten
(24 Boxen, 6 Artikel). Die Daten liegen nur im Arbeitsspeicher und werden bei jedem
Neustart zurückgesetzt.

## Starten

Voraussetzung: [Node.js](https://nodejs.org) ab Version 20 (LTS).

```bash
cd dashboard
npm install      # nur beim ersten Mal
npm run dev
```

Dann im Browser <http://localhost:5173> öffnen.
Vom Touch-Display oder Handy im selben Netz geht es über die „Network“-Adresse,
die Vite im Terminal anzeigt.

Weitere Befehle:

| Befehl            | Wozu                                                          |
|-------------------|---------------------------------------------------------------|
| `npm run build`   | prüft TypeScript und baut die fertige Seite in den Ordner `dist/` |
| `npm run preview` | zeigt den Build an (ohne Mock-Server, braucht echtes Backend) |

## Seiten

- **Lager** – Raster wie im Regal (Reihen A–D, Spalten 1–6). Jede Box zeigt Artikel und Stückzahl.
  Grün = OK, gelb = unter Mindestbestand, rot = leer, gestrichelt = frei.
  Aktualisiert sich alle 5 Sekunden.
- **Ausgabe** – Artikel antippen, Menge mit − / + oder Schnellwahl wählen, „ausgeben“ drücken.
  Der Mock wartet 1,5 s (simulierte Fahrt des Portals) und bucht dann ab.
- **Verlauf** – Liste der letzten 50 Buchungen (Einlagerung, Ausgabe, Korrektur).

Das Layout ist für ein 7"-Display (800×480) ausgelegt: alle Knöpfe sind mindestens 48 px hoch.

## REST-Schnittstelle (für das Backend)

Das echte Backend (z. B. FastAPI auf dem Raspberry Pi) muss nur diese drei Endpunkte
anbieten. Die genauen Datentypen stehen in `src/types.ts`.

| Methode | Pfad                     | Antwort                                   |
|---------|--------------------------|-------------------------------------------|
| GET     | `/api/bestand`           | Liste aller Lagerplätze mit Artikel, Menge, Mindestbestand |
| GET     | `/api/buchungen?limit=50`| Letzte Buchungen, neueste zuerst          |
| POST    | `/api/ausgabe`           | Body `{ "artikelId": 2, "menge": 10 }`    |

Bei Fehlern antwortet das Backend mit HTTP 4xx und `{ "ok": false, "meldung": "…" }`.
Die Meldung wird im Dashboard angezeigt.

Beispiel `/api/bestand` (ein Eintrag):

```json
{
  "lagerplatz": { "id": 1, "name": "A1", "reihe": 1, "spalte": 1 },
  "artikel": { "id": 1, "bezeichnung": "Zylinderschraube M3x10", "norm": "DIN 912" },
  "menge": 180,
  "mindestbestand": 50
}
```

## Auf das echte Backend umstellen

In `vite.config.ts`:

```ts
const USE_MOCK = false;
const BACKEND_URL = "http://localhost:8000"; // Adresse des Backends
```

Vite leitet dann alle Anfragen an `/api/...` an das Backend weiter.
Für den fertigen Betrieb kann das Backend auch den Ordner `dist/` direkt ausliefern.

## Ordnerstruktur

```
dashboard/
├── index.html          Grundgerüst mit Kopfzeile und Navigation
├── vite.config.ts      Mock an/aus, Adresse des Backends
├── mock/
│   ├── daten.ts        Beispieldaten (Artikel, Boxen, Buchungen)
│   └── mockServer.ts   Mock-Backend mit den drei Endpunkten
└── src/
    ├── main.ts         Navigation zwischen den Seiten
    ├── api.ts          alle Backend-Aufrufe an einer Stelle
    ├── types.ts        Datentypen (passend zu den DB-Tabellen)
    ├── hilfen.ts       kleine Hilfsfunktionen
    ├── style.css       Gestaltung inkl. Touch-Layout
    └── views/
        ├── lager.ts      Seite „Lager“
        ├── ausgabe.ts    Seite „Ausgabe“
        └── buchungen.ts  Seite „Verlauf“
```

## Bekannte Vereinfachungen (Version 0.1)

- Eine Ausgabe kommt immer aus genau einer Box (die kleinste, die genug enthält).
- Keine Anmeldung / Benutzerverwaltung.
- Einlagern und Korrekturbuchungen gibt es im Dashboard noch nicht, nur in den Beispieldaten.
