# Backend – Automatisches Kleinteilelager

REST-Backend für die Diplomarbeit „Automatisches Kleinteilelager“.
Es verwaltet Artikel, Lagerplätze (Boxen), Bestände und Buchungen in einer Datenbank
und gibt dem Portal die Fahraufträge. Das Dashboard (Ordner `dashboard/`) greift
nur über diese Schnittstelle auf das Lager zu.

Gebaut mit **C# / ASP.NET Core (.NET 10)** und **Entity Framework Core**.

- **Entwicklung:** SQLite – die Datenbank ist eine einzelne Datei, nichts zu installieren.
- **Betrieb:** MariaDB – Umstellung nur über die Konfiguration, siehe unten.
- **Portal:** vorerst **simuliert**, weil noch nicht feststeht, ob eine Siemens S7-1200
  oder ein ESP32 die Mechanik steuert.

## Starten

Voraussetzung: [.NET SDK 10](https://dotnet.microsoft.com/download).

```bash
cd backend/Kleinteilelager.Api
dotnet run
```

Das Backend läuft dann unter <http://localhost:5080>.
Beim ersten Start wird die Datei `kleinteilelager.db` angelegt und mit Beispieldaten
gefüllt (24 Boxen, 6 Artikel, 5 alte Buchungen – dieselben wie im Mock des Dashboards).
Zum Zurücksetzen einfach `kleinteilelager.db` löschen und neu starten.

Zusammen mit dem Dashboard (zweites Terminal):

```bash
cd dashboard
npm run dev        # leitet /api/... an http://localhost:5080 weiter
```

Dann <http://localhost:5173> öffnen.

**Ein Programm für alles:** Nach `npm run build` im Ordner `dashboard` liefert das Backend
die fertige Seite selbst aus. Dann reicht `dotnet run` und <http://localhost:5080> im Browser.

## REST-Schnittstelle

Alle Daten sind JSON. Die genauen Typen stehen in `dashboard/src/types.ts`
(Backend-Gegenstück: `Dtos/Dtos.cs`).

| Methode | Pfad                      | Beschreibung |
|---------|---------------------------|--------------|
| GET     | `/api/bestand`            | alle 24 Lagerplätze mit Artikel, Menge, Mindestbestand |
| GET     | `/api/buchungen?limit=50` | letzte Buchungen, neueste zuerst (max. 500) |
| GET     | `/api/artikel`            | alle Artikel |
| POST    | `/api/artikel`            | neuen Artikel anlegen, Body `{ "bezeichnung": "Unterlegscheibe M4", "norm": "DIN 125" }` |
| GET     | `/api/portal`             | Zustand des Portals (`Bereit`, `Faehrt`, `Stoerung`) und Schritt des laufenden Auftrags (`Holen`, `Buchen`, `Zurueckstellen`) |
| POST    | `/api/ausgabe`            | Teile ausgeben, Body `{ "artikelId": 2, "menge": 10 }` |
| POST    | `/api/einlagern`          | Teile einlagern, Body `{ "artikelId": 3, "menge": 50, "lagerplatzId": 20, "mindestbestand": 30 }` |

Bei `einlagern` sind `lagerplatzId` und `mindestbestand` freiwillig. Ohne `lagerplatzId`
nimmt das Backend zuerst eine Box, die schon diesen Artikel enthält und in die die Menge noch passt,
sonst die erste freie (leere) Box. In eine Box passen höchstens `Lager:BoxKapazitaet` Stück
(`appsettings.json`, Standard 500); `GET /api/bestand` liefert den Wert pro Box als `kapazitaet` mit.

Antwort von `ausgabe` und `einlagern`:

```json
{ "ok": true, "meldung": "10 Stück aus Box C2 ausgegeben.", "buchung": { "id": 6, "typ": "Ausgabe", "menge": -10, "...": "..." } }
```

Bei Fehlern kommt ein HTTP-Fehlercode und `{ "ok": false, "meldung": "…" }`:

| Code | Wann |
|------|------|
| 400  | ungültiger Body, Menge ≤ 0 oder größer als eine Box fasst, Artikel ohne Bezeichnung |
| 404  | Artikel oder Lagerplatz gibt es nicht, unbekannter Pfad |
| 409  | nicht genug auf Lager, Box mit anderem Artikel belegt, Box zu voll, keine Box frei, Artikel gibt es schon |
| 503  | Portal meldet eine Störung (es wird nichts gebucht) |

Zum Ausprobieren ohne Dashboard (PowerShell):

```powershell
Invoke-RestMethod http://localhost:5080/api/bestand
Invoke-RestMethod http://localhost:5080/api/ausgabe -Method Post -ContentType application/json -Body '{"artikelId":2,"menge":10}'
```

## Ablauf einer Ausgabe

1. Box auswählen: die Box mit dem **kleinsten** Bestand, die noch genug enthält
   (angebrochene Boxen werden zuerst leer).
2. Portal holt die Box an die Entnahmestelle (`BoxBereitstellenAsync`).
   Klappt das nicht → Fehler 503, **keine** Buchung.
3. Bestand verringern und Buchung schreiben (eine Datenbank-Transaktion).
4. Portal stellt die Box zurück (`BoxZurueckstellenAsync`).

Einlagern läuft genauso, nur wird der Bestand erhöht.
Es gibt nur ein Portal: kommen zwei Aufträge gleichzeitig, wartet der zweite,
bis der erste fertig ist (`PortalSperre`).

## Datenbank

Vier Tabellen:

| Tabelle      | Inhalt | wichtige Spalten |
|--------------|--------|------------------|
| `artikel`    | Sorten von Kleinteilen | `id`, `bezeichnung`, `norm` |
| `lagerplatz` | Boxen im Regal | `id`, `name` (z. B. A3), `reihe`, `spalte` |
| `bestand`    | Inhalt einer Box (max. eine Zeile pro Box, keine Zeile = frei) | `lagerplatz_id`, `artikel_id`, `menge`, `mindestbestand` |
| `buchung`    | jede Bewegung, wird nie geändert | `id`, `zeitpunkt` (UTC), `typ`, `artikel_id`, `lagerplatz_id`, `menge` (+ hinein / − heraus) |

Das vollständige SQL-Schema steht in [`datenbank/schema_mariadb.sql`](datenbank/schema_mariadb.sql).
Die Tabellen legt das Backend beim ersten Start selbst an.

### Auf MariaDB umstellen

1. MariaDB installieren und einmalig als root:
   ```sql
   CREATE DATABASE kleinteilelager CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER 'lager'@'localhost' IDENTIFIED BY 'ein-sicheres-passwort';
   GRANT ALL PRIVILEGES ON kleinteilelager.* TO 'lager'@'localhost';
   ```
2. In `appsettings.MariaDb.json` das Passwort eintragen
   (Passwort nicht ins Git-Repository hochladen!).
3. Mit dieser Einstellung starten:
   ```powershell
   $env:ASPNETCORE_ENVIRONMENT = "MariaDb"; dotnet run --no-launch-profile
   ```
   Alternativ in `appsettings.json` direkt `Anbieter` und `Verbindung` ändern.

Hinweis: EF Core 9 wird verwendet (nicht 10), weil der MariaDB-Treiber
*Pomelo.EntityFrameworkCore.MySql* derzeit nur bis EF Core 9 verfügbar ist.

## Portal-Anbindung

Das Backend spricht das Portal nur über die Schnittstelle
[`Portal/IPortalSteuerung.cs`](Kleinteilelager.Api/Portal/IPortalSteuerung.cs) an:

```csharp
Task BoxBereitstellenAsync(Lagerplatz platz);   // Box aus dem Regal zur Entnahme
Task BoxZurueckstellenAsync(Lagerplatz platz);  // Box zurück ins Regal
```

Derzeit gibt es nur `SimuliertesPortal`: es wartet die Fahrzeit ab
(`Portal:FahrzeitMs` in `appsettings.json`, Standard 750 ms je Fahrt) und schreibt ins Log.

Sobald die Steuerung feststeht, wird eine neue Klasse geschrieben, die die Schnittstelle
umsetzt, z. B.

- **S7-1200:** über S7-Kommunikation (Bibliothek *S7.Net*) oder OPC UA Bits/Datenbausteine
  setzen und auf „fertig“ warten,
- **ESP32:** HTTP- oder MQTT-Befehl schicken und auf die Rückmeldung warten.

Diese Klasse wird in `Program.cs` eingetragen und in `appsettings.json` unter `Portal:Art`
ausgewählt. Datenbank, Lagerlogik und Dashboard bleiben unverändert.
Bei einer Störung wirft die Klasse eine `PortalFehler`-Ausnahme.

## Konfiguration (`appsettings.json`)

| Schlüssel               | Standard | Bedeutung |
|-------------------------|----------|-----------|
| `Urls`                  | `http://localhost:5080` | Adresse; für Zugriff im Netz `http://0.0.0.0:5080` |
| `Datenbank:Anbieter`    | `Sqlite` | `Sqlite` oder `MariaDb` |
| `Datenbank:Verbindung`  | `Data Source=kleinteilelager.db` | Verbindungszeichenfolge |
| `Datenbank:ServerVersion` | `11.4.0-mariadb` | nur MariaDB |
| `Portal:Art`            | `Simuliert` | welche Portal-Klasse verwendet wird |
| `Portal:FahrzeitMs`     | `750` | nur Simulation |
| `Dashboard:Ordner`      | `../../dashboard/dist` | gebautes Dashboard, das mit ausgeliefert wird |

## Ordnerstruktur

```
backend/
├── datenbank/
│   └── schema_mariadb.sql      SQL-Schema (zur Dokumentation)
└── Kleinteilelager.Api/
    ├── Program.cs              Start, Datenbank- und Portal-Auswahl
    ├── appsettings.json        Konfiguration
    ├── Controllers/
    │   └── LagerController.cs  REST-Endpunkte
    ├── Daten/
    │   ├── Entitaeten.cs       Klassen für die vier Tabellen
    │   ├── LagerDbContext.cs   Tabellen- und Spaltennamen, Beziehungen
    │   └── Startdaten.cs       Beispieldaten
    ├── Dienste/
    │   └── LagerService.cs     Lagerlogik (Box wählen, Portal fahren, buchen)
    ├── Dtos/
    │   └── Dtos.cs             JSON-Formate der Schnittstelle
    └── Portal/
        ├── IPortalSteuerung.cs Schnittstelle zur Hardware
        └── SimuliertesPortal.cs Simulation ohne Hardware
```

## Bekannte Vereinfachungen (Version 0.1)

- Eine Ausgabe kommt immer aus genau einer Box.
- Die Entnahme wird nicht gemessen: gebucht wird die angeforderte Menge.
- Keine Anmeldung / Benutzerverwaltung.
- Korrekturbuchungen gibt es nur in den Beispieldaten, noch keinen Endpunkt.
