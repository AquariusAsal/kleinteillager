// Alle Zugriffe auf das Backend laufen über diese Datei.
// Wird das Backend ausgetauscht, muss hier (und in vite.config.ts) etwas geändert werden,
// der Rest des Dashboards bleibt gleich.
import type {
  Artikel,
  ArtikelAnlegenAnfrage,
  AusgabeAnfrage,
  AusgabeAntwort,
  BestandEintrag,
  Buchung,
  EinlagernAnfrage,
  PortalStatus,
  Sitzung,
} from "./types";

const API_BASIS = "/api";

/** Fehler mit HTTP-Status, damit die Seiten z. B. 401 (abgemeldet) erkennen können. */
export class ApiFehler extends Error {
  constructor(
    meldung: string,
    public status: number,
  ) {
    super(meldung);
  }
}

type Verbindung = "online" | "offline";
let beiVerbindung: (zustand: Verbindung) => void = () => {};
let beiAbgemeldet: () => void = () => {};

/** Wird bei jeder Anfrage mit dem Verbindungszustand aufgerufen (Anzeige oben rechts). */
export function beobachteVerbindung(fn: (zustand: Verbindung) => void) {
  beiVerbindung = fn;
}

/** Wird aufgerufen, wenn das Backend "nicht angemeldet" meldet (z. B. Sitzung abgelaufen). */
export function beimAbmelden(fn: () => void) {
  beiAbgemeldet = fn;
}

async function holeJson<T>(pfad: string, optionen?: RequestInit): Promise<T> {
  let antwort: Response;
  try {
    antwort = await fetch(API_BASIS + pfad, {
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      ...optionen,
    });
  } catch {
    beiVerbindung("offline");
    throw new ApiFehler("Keine Verbindung zum Server.", 0);
  }
  const daten = await antwort.json().catch(() => null);
  // 502/503/504 kommen vom Proxy, wenn das Backend nicht läuft
  beiVerbindung(antwort.status >= 502 && antwort.status <= 504 ? "offline" : "online");
  if (!antwort.ok) {
    if (antwort.status === 401 && !pfad.startsWith("/anmelden")) beiAbgemeldet();
    // Das Backend schickt bei Fehlern { ok: false, meldung: "..." }
    throw new ApiFehler(daten?.meldung ?? `Serverfehler ${antwort.status}`, antwort.status);
  }
  return daten as T;
}

export function ladeSitzung(): Promise<Sitzung> {
  return holeJson("/sitzung");
}

export function anmelden(benutzer: string, passwort: string): Promise<Sitzung> {
  return holeJson("/anmelden", { method: "POST", body: JSON.stringify({ benutzer, passwort }) });
}

export function abmelden(): Promise<Sitzung> {
  return holeJson("/abmelden", { method: "POST" });
}

export function ladeBestand(): Promise<BestandEintrag[]> {
  return holeJson("/bestand");
}

export function ladeBuchungen(limit = 50): Promise<Buchung[]> {
  return holeJson(`/buchungen?limit=${limit}`);
}

export function starteAusgabe(anfrage: AusgabeAnfrage): Promise<AusgabeAntwort> {
  return holeJson("/ausgabe", { method: "POST", body: JSON.stringify(anfrage) });
}

export function starteEinlagern(anfrage: EinlagernAnfrage): Promise<AusgabeAntwort> {
  return holeJson("/einlagern", { method: "POST", body: JSON.stringify(anfrage) });
}

export function ladeArtikel(): Promise<Artikel[]> {
  return holeJson("/artikel");
}

export function legeArtikelAn(anfrage: ArtikelAnlegenAnfrage): Promise<Artikel> {
  return holeJson("/artikel", { method: "POST", body: JSON.stringify(anfrage) });
}

export function ladePortal(): Promise<PortalStatus> {
  return holeJson("/portal");
}
