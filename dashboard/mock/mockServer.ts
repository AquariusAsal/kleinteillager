// Mock-Backend als Vite-Plugin.
// Es stellt dieselbe REST-Schnittstelle bereit, die später das echte Backend liefern soll:
//
//   GET  /api/bestand            -> BestandEintrag[]
//   GET  /api/buchungen?limit=50 -> Buchung[] (neueste zuerst)
//   POST /api/ausgabe            -> AusgabeAntwort   Body: { artikelId, menge }
//   GET  /api/sitzung            -> Sitzung (im Mock immer ohne Anmeldung)
//
// Die Daten liegen nur im Arbeitsspeicher (keine Datenbank).
import type { Plugin } from "vite";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AusgabeAnfrage, AusgabeAntwort, Buchung } from "../src/types";
import { bestand, buchungen } from "./daten";

// Simulierte Fahrzeit des Portals in Millisekunden
const FAHRZEIT_MS = 1500;

function sendeJson(res: ServerResponse, status: number, daten: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(daten));
}

function leseBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (teil) => (body += teil));
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

/** Bucht eine Ausgabe. Nimmt zuerst aus der Box mit dem kleinsten Bestand, damit Boxen leer werden. */
function bucheAusgabe(anfrage: AusgabeAnfrage): { status: number; antwort: AusgabeAntwort } {
  const { artikelId, menge } = anfrage;
  if (!Number.isInteger(artikelId) || !Number.isInteger(menge) || menge <= 0) {
    return { status: 400, antwort: { ok: false, meldung: "Ungültige Anfrage." } };
  }

  const boxen = bestand
    .filter((e) => e.artikel?.id === artikelId && e.menge > 0)
    .sort((a, b) => a.menge - b.menge);
  const gesamt = boxen.reduce((summe, e) => summe + e.menge, 0);

  if (boxen.length === 0) {
    return { status: 409, antwort: { ok: false, meldung: "Artikel nicht auf Lager." } };
  }
  // Vereinfachung: eine Ausgabe kommt immer aus genau einer Box
  const box = boxen.find((e) => e.menge >= menge);
  if (!box) {
    return {
      status: 409,
      antwort: { ok: false, meldung: `Keine Box hat ${menge} Stück (gesamt ${gesamt}, größte Box ${boxen.at(-1)!.menge}).` },
    };
  }

  box.menge -= menge;
  const buchung: Buchung = {
    id: buchungen.length + 1,
    zeitpunkt: new Date().toISOString(),
    typ: "Ausgabe",
    artikel: box.artikel!,
    lagerplatzName: box.lagerplatz.name,
    menge: -menge,
  };
  buchungen.push(buchung);
  return {
    status: 200,
    antwort: { ok: true, meldung: `${menge} Stück aus Box ${box.lagerplatz.name} ausgegeben.`, buchung },
  };
}

export function mockApi(): Plugin {
  return {
    name: "mock-api",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? "/", "http://localhost");

        // Im Mock gibt es keine Anmeldung (wie das Backend ohne Zugriff:Passwort)
        if (url.pathname === "/api/sitzung" || url.pathname === "/api/anmelden" || url.pathname === "/api/abmelden") {
          return sendeJson(res, 200, { anmeldungNoetig: false, angemeldet: true, benutzer: null, nurLesen: false });
        }

        if (req.method === "GET" && url.pathname === "/api/bestand") {
          return sendeJson(res, 200, bestand);
        }

        if (req.method === "GET" && url.pathname === "/api/buchungen") {
          const limit = Number(url.searchParams.get("limit") ?? 50);
          const neuesteZuerst = [...buchungen].reverse().slice(0, limit);
          return sendeJson(res, 200, neuesteZuerst);
        }

        if (req.method === "POST" && url.pathname === "/api/ausgabe") {
          try {
            const anfrage = JSON.parse(await leseBody(req)) as AusgabeAnfrage;
            await new Promise((r) => setTimeout(r, FAHRZEIT_MS));
            const { status, antwort } = bucheAusgabe(anfrage);
            return sendeJson(res, status, antwort);
          } catch {
            return sendeJson(res, 400, { ok: false, meldung: "Body ist kein gültiges JSON." });
          }
        }

        if (url.pathname.startsWith("/api/")) {
          return sendeJson(res, 404, { ok: false, meldung: "Unbekannter Endpunkt." });
        }
        next();
      });
    },
  };
}
