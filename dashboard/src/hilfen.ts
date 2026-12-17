// Kleine Hilfsfunktionen, die von mehreren Seiten genutzt werden.

/** Schützt vor HTML-Einschleusung, wenn Text aus dem Backend in innerHTML landet. */
export function esc(text: string | number): string {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function formatiereZeit(iso: string): string {
  const d = new Date(iso);
  const zwei = (n: number) => String(n).padStart(2, "0");
  return `${zwei(d.getDate())}.${zwei(d.getMonth() + 1)}. ${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
}

export function uhrzeit(datum = new Date()): string {
  return datum.toLocaleTimeString("de-AT", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

/** Zahl mit Tausenderpunkt, z. B. 2.345 */
export function zahl(n: number): string {
  return n.toLocaleString("de-AT");
}

let meldungTimer: number | undefined;

/** Zeigt unten am Bildschirm kurz eine Meldung an. */
export function zeigeMeldung(text: string, art: "erfolg" | "fehler" = "erfolg") {
  const box = document.getElementById("meldung")!;
  box.innerHTML = `<span class="meldung-marke"></span><span>${esc(text)}</span>`;
  box.className = `meldung ${art}`;
  box.hidden = false;
  clearTimeout(meldungTimer);
  meldungTimer = window.setTimeout(() => (box.hidden = true), art === "fehler" ? 7000 : 4000);
}

// ---------- Zustände: laden / Fehler / leer ----------

/** Graue Platzhalter-Zeilen, solange Daten geladen werden. */
export function ladeZeilen(anzahl = 4): string {
  return `<div class="lade-zeilen" aria-busy="true" aria-label="Wird geladen">${"<span></span>".repeat(anzahl)}</div>`;
}

/** Fehlerkasten mit "Erneut versuchen"-Knopf (data-aktion="erneut"). */
export function fehlerKasten(titel: string, fehler: unknown): string {
  const text = fehler instanceof Error ? fehler.message : String(fehler);
  return `
    <div class="zustand fehler" role="alert">
      <div class="zustand-text">
        <strong>${esc(titel)}</strong>
        <span>${esc(text)}</span>
      </div>
      <button class="knopf zweitrangig" data-aktion="erneut">Erneut versuchen</button>
    </div>`;
}

export function leerKasten(titel: string, text: string): string {
  return `
    <div class="zustand leer">
      <div class="zustand-text"><strong>${esc(titel)}</strong><span>${esc(text)}</span></div>
    </div>`;
}

// ---------- Hell / Dunkel ----------

const THEMA_SCHLUESSEL = "kleinteilelager.thema";

export function aktuellesThema(): "hell" | "dunkel" {
  return document.documentElement.dataset.thema === "dunkel" ? "dunkel" : "hell";
}

export function setzeThema(thema: "hell" | "dunkel") {
  document.documentElement.dataset.thema = thema;
  localStorage.setItem(THEMA_SCHLUESSEL, thema);
}

// ---------- Symbole (eigene SVGs, keine Emojis) ----------

const pfade = {
  lager: '<path d="M3 4h18M3 12h18M3 20h18M7 4v16M17 4v16"/>',
  ausgabe: '<path d="M12 3v12m0 0-5-5m5 5 5-5M4 21h16"/>',
  einlagern: '<path d="M12 15V3m0 0L7 8m5-5 5 5M4 21h16"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  haken: '<path d="M5 12l5 5 9-10"/>',
  verlauf: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  abmelden: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
  thema: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>',
  schloss: '<rect x="5" y="11" width="14" height="10"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  neu: '<path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5"/>',
  auge: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
} as const;

export function symbol(name: keyof typeof pfade): string {
  return `<svg class="symbol" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square">${pfade[name]}</svg>`;
}
