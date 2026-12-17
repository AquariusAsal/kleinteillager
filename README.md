# Automatisches Kleinteilelager

Diplomarbeit: ein automatisches Lager für Kleinteile (Schrauben, Muttern …) mit 24 Boxen.
Ein Portal holt die gewünschte Box aus dem Regal, die Bedienung läuft über ein Touch-Dashboard.

| Ordner                     | Inhalt |
|----------------------------|--------|
| [`dashboard/`](dashboard/) | Web-Oberfläche (TypeScript + Vite): Lagerübersicht, Ausgabe, Verlauf |
| [`backend/`](backend/)     | REST-Backend (C# / ASP.NET Core) mit Datenbank (SQLite bzw. MariaDB) und Portal-Anbindung |

## Schnellstart

Voraussetzungen: [.NET SDK 10](https://dotnet.microsoft.com/download) und [Node.js](https://nodejs.org) ab 20.

```bash
# Terminal 1 – Backend (http://localhost:5080)
cd backend/Kleinteilelager.Api
dotnet run

# Terminal 2 – Dashboard (http://localhost:5173)
cd dashboard
npm install
npm run dev
```

Details stehen in [`backend/README.md`](backend/README.md) und [`dashboard/README.md`](dashboard/README.md).

## Stand

- Dashboard und Backend laufen zusammen, die Daten liegen in einer Datenbank.
- Das Portal ist noch **simuliert**: Ob eine Siemens S7-1200 oder ein ESP32 die Mechanik
  steuert, ist offen. Die Hardware wird später über die Schnittstelle `IPortalSteuerung`
  angebunden, ohne dass sich Dashboard oder Datenbank ändern.

## Online betreiben (Docker)

Das `Dockerfile` im Hauptordner baut Dashboard und Backend in einen Container. Es läuft bei jedem
Anbieter, der Docker-Container startet (z. B. Railway oder Fly.io). Der Anbieter gibt den Port über
`PORT` vor, die Datenbank liegt unter `/data` (dort ein dauerhaftes Volume einhängen).

Einstellungen werden beim Anbieter als Umgebungsvariablen gesetzt, nicht im Repository:

| Variable | Bedeutung |
|---|---|
| `Zugriff__Passwort` | wenn gesetzt, zeigt das Dashboard einen Anmelde-Bildschirm (Benutzer `lager` + dieses Passwort). Nach 5 Fehlversuchen ist die Anmeldung 15 Minuten gesperrt |
| `Zugriff__Benutzer` | anderer Benutzername als `lager` (optional) |
| `Zugriff__NurLesen` | `true`: Ausgabe und Einlagern gesperrt, Dashboard zeigt nur an |
| `Zugriff__SchluesselOrdner` | Ordner für die Sitzungs-Schlüssel, damit man nach einem Neustart angemeldet bleibt (im Docker-Image `/data/schluessel`) |
| `Datenbank__Anbieter` / `Datenbank__Verbindung` | statt SQLite eine gehostete MariaDB verwenden |
