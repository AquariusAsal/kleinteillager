// Alle Zugriffe auf das Backend laufen über diese Datei.
// Wird das Backend ausgetauscht, muss hier (und in vite.config.ts) etwas geändert werden,
// der Rest des Dashboards bleibt gleich.
import type { AusgabeAnfrage, AusgabeAntwort, BestandEintrag, Buchung } from "./types";

const API_BASIS = "/api";

async function holeJson<T>(pfad: string, optionen?: RequestInit): Promise<T> {
  const antwort = await fetch(API_BASIS + pfad, {
    headers: { "Content-Type": "application/json" },
    ...optionen,
  });
  const daten = await antwort.json().catch(() => null);
  if (!antwort.ok) {
    // Das Backend schickt bei Fehlern { ok: false, meldung: "..." }
    throw new Error(daten?.meldung ?? `Serverfehler ${antwort.status}`);
  }
  return daten as T;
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
