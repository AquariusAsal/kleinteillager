// Beispieldaten für den Mock-Server. Werden beim Neustart von "npm run dev" zurückgesetzt.
import type { Artikel, Buchung, BestandEintrag, Lagerplatz } from "../src/types";

export const artikel: Artikel[] = [
  { id: 1, bezeichnung: "Zylinderschraube M3x10", norm: "DIN 912" },
  { id: 2, bezeichnung: "Zylinderschraube M4x20", norm: "DIN 912" },
  { id: 3, bezeichnung: "Zylinderschraube M5x25", norm: "DIN 912" },
  { id: 4, bezeichnung: "Sechskantmutter M3", norm: "DIN 934" },
  { id: 5, bezeichnung: "Sechskantmutter M4", norm: "DIN 934" },
  { id: 6, bezeichnung: "Sechskantmutter M5", norm: "DIN 934" },
];

// Höchstens so viele Stück passen in eine Box (wie Lager:BoxKapazitaet im Backend)
export const BOX_KAPAZITAET = 500;

// Regal mit 4 Reihen (A–D) und 6 Spalten = 24 Boxen
const REIHEN = ["A", "B", "C", "D"];
const SPALTEN = 6;

export const lagerplaetze: Lagerplatz[] = REIHEN.flatMap((buchstabe, r) =>
  Array.from({ length: SPALTEN }, (_, s) => ({
    id: r * SPALTEN + s + 1,
    name: `${buchstabe}${s + 1}`,
    reihe: r + 1,
    spalte: s + 1,
  })),
);

// Belegung: Lagerplatz-Id -> [Artikel-Id, Menge, Mindestbestand]
const belegung: Record<number, [number, number, number]> = {
  1: [1, 180, 50], 2: [1, 35, 50], 3: [2, 140, 50], 4: [2, 160, 50],
  5: [3, 90, 40], 6: [3, 12, 40], 7: [4, 250, 80], 8: [4, 210, 80],
  9: [5, 60, 80], 10: [5, 300, 80], 11: [6, 120, 60], 12: [6, 0, 60],
  13: [1, 200, 50], 14: [2, 75, 50], 15: [4, 95, 80],
};

export const bestand: BestandEintrag[] = lagerplaetze.map((platz) => {
  const b = belegung[platz.id];
  return {
    lagerplatz: platz,
    artikel: b ? artikel.find((a) => a.id === b[0])! : null,
    menge: b ? b[1] : 0,
    mindestbestand: b ? b[2] : 0,
    kapazitaet: BOX_KAPAZITAET,
  };
});

// Ein paar Buchungen aus der Vergangenheit, damit der Verlauf nicht leer ist
const jetzt = Date.now();
const minutenVorher = (min: number) => new Date(jetzt - min * 60_000).toISOString();

export const buchungen: Buchung[] = [
  { id: 1, zeitpunkt: minutenVorher(300), typ: "Einlagerung", artikel: artikel[0], lagerplatzName: "A1", menge: 200 },
  { id: 2, zeitpunkt: minutenVorher(240), typ: "Einlagerung", artikel: artikel[3], lagerplatzName: "B1", menge: 250 },
  { id: 3, zeitpunkt: minutenVorher(180), typ: "Ausgabe", artikel: artikel[0], lagerplatzName: "A1", menge: -20 },
  { id: 4, zeitpunkt: minutenVorher(90), typ: "Ausgabe", artikel: artikel[2], lagerplatzName: "A6", menge: -28 },
  { id: 5, zeitpunkt: minutenVorher(30), typ: "Korrektur", artikel: artikel[5], lagerplatzName: "B6", menge: -4 },
];
