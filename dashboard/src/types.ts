// Datentypen, die zwischen Dashboard und Backend ausgetauscht werden.
// Sie orientieren sich an den geplanten MariaDB-Tabellen
// artikel, lagerplatz, bestand und buchung.

/** Tabelle "artikel": eine Sorte Kleinteil, z. B. Schraube M4x20 */
export interface Artikel {
  id: number;
  bezeichnung: string; // z. B. "Zylinderschraube M4x20"
  norm: string; // z. B. "DIN 912"
}

/** Tabelle "lagerplatz": eine Box im Regal */
export interface Lagerplatz {
  id: number;
  name: string; // z. B. "A3" (Reihe A, Spalte 3)
  reihe: number; // 1 = oben
  spalte: number; // 1 = links
}

/** Antwort von GET /api/bestand: ein Lagerplatz mit Inhalt (Join aus lagerplatz, bestand, artikel) */
export interface BestandEintrag {
  lagerplatz: Lagerplatz;
  artikel: Artikel | null; // null = Box ist leer / nicht belegt
  menge: number; // Stück in der Box
  mindestbestand: number; // darunter wird die Box als "knapp" markiert
  kapazitaet: number; // höchstens so viele Stück passen in die Box
}

export type BuchungsTyp = "Einlagerung" | "Ausgabe" | "Korrektur";

/** Antwort von GET /api/buchungen: eine Zeile aus der Tabelle "buchung" */
export interface Buchung {
  id: number;
  zeitpunkt: string; // ISO-Datum, z. B. "2026-12-17T14:30:00Z"
  typ: BuchungsTyp;
  artikel: Artikel;
  lagerplatzName: string;
  menge: number; // positiv bei Einlagerung, negativ bei Ausgabe
}

/** Body von POST /api/ausgabe */
export interface AusgabeAnfrage {
  artikelId: number;
  menge: number;
}

/** Antwort von POST /api/ausgabe */
export interface AusgabeAntwort {
  ok: boolean;
  meldung: string;
  buchung?: Buchung;
}

/** Body von POST /api/einlagern. Ohne lagerplatzId sucht das Backend selbst eine Box. */
export interface EinlagernAnfrage {
  artikelId: number;
  menge: number;
  lagerplatzId?: number;
  mindestbestand?: number;
}

/** Body von POST /api/artikel */
export interface ArtikelAnlegenAnfrage {
  bezeichnung: string;
  norm: string;
}

/** Antwort von GET /api/portal */
export interface PortalStatus {
  art: string; // z. B. "Simuliert"
  zustand: "Bereit" | "Faehrt" | "Stoerung";
  aktuelleBox: string | null; // Box an der Entnahmestelle oder unterwegs
  schritt: "Holen" | "Buchen" | "Zurueckstellen" | null; // Schritt des laufenden Auftrags
}

/** Antwort von GET /api/sitzung, POST /api/anmelden und POST /api/abmelden */
export interface Sitzung {
  anmeldungNoetig: boolean; // false = kein Passwort eingestellt (lokale Entwicklung)
  angemeldet: boolean;
  benutzer: string | null;
  nurLesen: boolean; // true = Ausgabe und Einlagern sind gesperrt
}
