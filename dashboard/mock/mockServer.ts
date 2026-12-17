// Mock-Backend als Vite-Plugin.
// Es stellt dieselbe REST-Schnittstelle bereit wie das echte Backend (backend/):
//
//   GET  /api/bestand            -> BestandEintrag[]
//   GET  /api/buchungen?limit=50 -> Buchung[] (neueste zuerst)
//   GET  /api/artikel            -> Artikel[]
//   POST /api/artikel            -> Artikel          Body: { bezeichnung, norm }
//   GET  /api/portal             -> PortalStatus
//   POST /api/ausgabe            -> AusgabeAntwort   Body: { artikelId, menge }
//   POST /api/einlagern          -> AusgabeAntwort   Body: { artikelId, menge, lagerplatzId?, mindestbestand? }
//   GET  /api/sitzung            -> Sitzung (im Mock immer ohne Anmeldung)
//
// Nur-Lesen-Modus zum Ausprobieren: MOCK_NUR_LESEN=1 npm run dev:mock
// (PowerShell: $env:MOCK_NUR_LESEN=1; npm run dev:mock)
//
// Die Daten liegen nur im Arbeitsspeicher (keine Datenbank).
import type { Plugin } from "vite";
import type { IncomingMessage, ServerResponse } from "node:http";
import type {
  ArtikelAnlegenAnfrage,
  AusgabeAnfrage,
  AusgabeAntwort,
  BestandEintrag,
  Buchung,
  EinlagernAnfrage,
  PortalStatus,
} from "../src/types";
import { artikel, BOX_KAPAZITAET, bestand, buchungen } from "./daten";

// Simulierte Dauer einer Portal-Fahrt (Regal -> Entnahme oder zurück) in Millisekunden
const FAHRZEIT_MS = 1200;
const NUR_LESEN = process.env.MOCK_NUR_LESEN === "1";

type Ergebnis = { status: number; antwort: AusgabeAntwort };
const fehler = (status: number, meldung: string): Ergebnis => ({ status, antwort: { ok: false, meldung } });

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

// ---------- Simuliertes Portal ----------

const portal: PortalStatus = { art: "Simuliert (Mock)", zustand: "Bereit", aktuelleBox: null, schritt: null };
let portalKette: Promise<unknown> = Promise.resolve(); // nur ein Auftrag gleichzeitig, wie PortalSperre

async function fahre(box: string) {
  portal.zustand = "Faehrt";
  portal.aktuelleBox = box;
  await new Promise((r) => setTimeout(r, FAHRZEIT_MS));
  portal.zustand = "Bereit";
}

/** Box holen, buchen, Box zurückstellen. Prüfungen laufen erst, wenn das Portal frei ist. */
function mitPortal(pruefen: () => Ergebnis | { box: BestandEintrag; buchen: () => Ergebnis }): Promise<Ergebnis> {
  const auftrag = portalKette.then(async () => {
    const vorbereitet = pruefen();
    if ("status" in vorbereitet) return vorbereitet;
    try {
      portal.schritt = "Holen";
      await fahre(vorbereitet.box.lagerplatz.name);
      portal.schritt = "Buchen";
      const ergebnis = vorbereitet.buchen();
      portal.schritt = "Zurueckstellen";
      await fahre(vorbereitet.box.lagerplatz.name);
      return ergebnis;
    } finally {
      portal.aktuelleBox = null;
      portal.schritt = null;
    }
  });
  portalKette = auftrag.catch(() => undefined);
  return auftrag;
}

function neueBuchung(typ: Buchung["typ"], box: BestandEintrag, menge: number): Buchung {
  const buchung: Buchung = {
    id: buchungen.length + 1,
    zeitpunkt: new Date().toISOString(),
    typ,
    artikel: box.artikel!,
    lagerplatzName: box.lagerplatz.name,
    menge,
  };
  buchungen.push(buchung);
  return buchung;
}

// ---------- Ausgabe ----------

/** Nimmt zuerst aus der Box mit dem kleinsten Bestand, damit Boxen leer werden. */
function ausgabe(anfrage: AusgabeAnfrage): Promise<Ergebnis> {
  const { artikelId, menge } = anfrage;
  if (!Number.isInteger(artikelId) || !Number.isInteger(menge)) return Promise.resolve(fehler(400, "Ungültige Anfrage."));
  if (menge <= 0) return Promise.resolve(fehler(400, "Die Menge muss größer als 0 sein."));

  return mitPortal(() => {
    const boxen = bestand.filter((e) => e.artikel?.id === artikelId && e.menge > 0).sort((a, b) => a.menge - b.menge);
    const gesamt = boxen.reduce((summe, e) => summe + e.menge, 0);
    if (boxen.length === 0) return fehler(409, "Artikel nicht auf Lager.");
    // Vereinfachung: eine Ausgabe kommt immer aus genau einer Box
    const box = boxen.find((e) => e.menge >= menge);
    if (!box) return fehler(409, `Keine Box hat ${menge} Stück (gesamt ${gesamt}, größte Box ${boxen.at(-1)!.menge}).`);
    return {
      box,
      buchen: () => {
        box.menge -= menge;
        const buchung = neueBuchung("Ausgabe", box, -menge);
        return { status: 200, antwort: { ok: true, meldung: `${menge} Stück aus Box ${box.lagerplatz.name} ausgegeben.`, buchung } };
      },
    };
  });
}

// ---------- Einlagern (gleiche Regeln wie LagerService.EinlagernAsync) ----------

const istFrei = (e: BestandEintrag) => !e.artikel || e.menge === 0;

function einlagern(anfrage: EinlagernAnfrage): Promise<Ergebnis> {
  const { artikelId, menge, lagerplatzId, mindestbestand } = anfrage;
  if (!Number.isInteger(artikelId) || !Number.isInteger(menge)) return Promise.resolve(fehler(400, "Ungültige Anfrage."));
  if (menge <= 0) return Promise.resolve(fehler(400, "Die Menge muss größer als 0 sein."));
  if (menge > BOX_KAPAZITAET) return Promise.resolve(fehler(400, `Höchstens ${BOX_KAPAZITAET} Stück passen in eine Box.`));
  if (mindestbestand != null && (!Number.isInteger(mindestbestand) || mindestbestand < 0))
    return Promise.resolve(fehler(400, "Der Mindestbestand darf nicht negativ sein."));

  return mitPortal(() => {
    const art = artikel.find((a) => a.id === artikelId);
    if (!art) return fehler(404, `Artikel ${artikelId} gibt es nicht.`);

    let box: BestandEintrag | undefined;
    if (lagerplatzId != null) {
      box = bestand.find((e) => e.lagerplatz.id === lagerplatzId);
      if (!box) return fehler(404, `Lagerplatz ${lagerplatzId} gibt es nicht.`);
      if (!istFrei(box) && box.artikel!.id !== artikelId)
        return fehler(409, `Box ${box.lagerplatz.name} ist mit „${box.artikel!.bezeichnung}“ belegt. Bitte eine freie Box oder eine Box mit demselben Artikel wählen.`);
      const drin = istFrei(box) ? 0 : box.menge;
      if (drin + menge > box.kapazitaet)
        return fehler(409, drin >= box.kapazitaet
          ? `Box ${box.lagerplatz.name} ist voll (${drin} von ${box.kapazitaet} Stück).`
          : `Box ${box.lagerplatz.name} ist zu voll: Es passen nur noch ${box.kapazitaet - drin} Stück hinein.`);
    } else {
      box =
        bestand
          .filter((e) => e.artikel?.id === artikelId && e.menge > 0 && e.menge + menge <= e.kapazitaet)
          .sort((a, b) => a.menge - b.menge || a.lagerplatz.id - b.lagerplatz.id)[0] ??
        bestand.filter(istFrei).sort((a, b) => a.lagerplatz.reihe - b.lagerplatz.reihe || a.lagerplatz.spalte - b.lagerplatz.spalte)[0];
      if (!box) return fehler(409, "Keine passende Box frei: Alle Boxen mit diesem Artikel sind zu voll und es gibt keine leere Box.");
    }

    const ziel = box;
    return {
      box: ziel,
      buchen: () => {
        if (ziel.artikel?.id !== artikelId) {
          // Leere Box bekommt einen neuen Artikel: alter Mindestbestand gilt nicht mehr
          ziel.artikel = art;
          ziel.menge = 0;
          ziel.mindestbestand = 0;
        }
        ziel.menge += menge;
        if (mindestbestand != null) ziel.mindestbestand = mindestbestand;
        const buchung = neueBuchung("Einlagerung", ziel, menge);
        return { status: 200, antwort: { ok: true, meldung: `${menge} Stück in Box ${ziel.lagerplatz.name} eingelagert.`, buchung } };
      },
    };
  });
}

// ---------- Artikel anlegen ----------

function artikelAnlegen(anfrage: ArtikelAnlegenAnfrage): { status: number; daten: unknown } {
  const bezeichnung = String(anfrage.bezeichnung ?? "").trim();
  const norm = String(anfrage.norm ?? "").trim();
  if (!bezeichnung) return { status: 400, daten: { ok: false, meldung: "Bitte eine Bezeichnung eingeben." } };
  if (bezeichnung.length > 100) return { status: 400, daten: { ok: false, meldung: "Die Bezeichnung darf höchstens 100 Zeichen lang sein." } };
  if (norm.length > 30) return { status: 400, daten: { ok: false, meldung: "Die Norm darf höchstens 30 Zeichen lang sein." } };
  const gleich = (x: string, y: string) => x.toLowerCase() === y.toLowerCase();
  const vorhanden = artikel.find((a) => gleich(a.bezeichnung, bezeichnung) && gleich(a.norm, norm));
  if (vorhanden)
    return { status: 409, daten: { ok: false, meldung: `„${vorhanden.bezeichnung}“ gibt es schon (Artikel ${vorhanden.id}).` } };
  const neu = { id: Math.max(0, ...artikel.map((a) => a.id)) + 1, bezeichnung, norm };
  artikel.push(neu);
  return { status: 201, daten: neu };
}

export function mockApi(): Plugin {
  return {
    name: "mock-api",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? "/", "http://localhost");
        const pfad = url.pathname;

        // Im Mock gibt es keine Anmeldung (wie das Backend ohne Zugriff:Passwort)
        if (pfad === "/api/sitzung" || pfad === "/api/anmelden" || pfad === "/api/abmelden") {
          return sendeJson(res, 200, { anmeldungNoetig: false, angemeldet: true, benutzer: null, nurLesen: NUR_LESEN });
        }

        if (NUR_LESEN && pfad.startsWith("/api/") && req.method !== "GET") {
          return sendeJson(res, 403, { ok: false, meldung: "Nur-Lesen-Modus: Ausgabe und Einlagern sind in dieser Online-Version gesperrt." });
        }

        if (req.method === "GET" && pfad === "/api/bestand") return sendeJson(res, 200, bestand);
        if (req.method === "GET" && pfad === "/api/artikel") return sendeJson(res, 200, artikel);
        if (req.method === "GET" && pfad === "/api/portal") return sendeJson(res, 200, portal);

        if (req.method === "GET" && pfad === "/api/buchungen") {
          const limit = Number(url.searchParams.get("limit") ?? 50);
          return sendeJson(res, 200, [...buchungen].reverse().slice(0, limit));
        }

        if (req.method === "POST" && ["/api/ausgabe", "/api/einlagern", "/api/artikel"].includes(pfad)) {
          let body: unknown;
          try {
            body = JSON.parse(await leseBody(req));
          } catch {
            return sendeJson(res, 400, { ok: false, meldung: "Ungültige Anfrage." });
          }
          if (pfad === "/api/artikel") {
            const { status, daten } = artikelAnlegen(body as ArtikelAnlegenAnfrage);
            return sendeJson(res, status, daten);
          }
          const { status, antwort } =
            pfad === "/api/ausgabe" ? await ausgabe(body as AusgabeAnfrage) : await einlagern(body as EinlagernAnfrage);
          return sendeJson(res, status, antwort);
        }

        if (pfad.startsWith("/api/")) {
          return sendeJson(res, 404, { ok: false, meldung: "Unbekannter Endpunkt." });
        }
        next();
      });
    },
  };
}
