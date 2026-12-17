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
  return new Date(iso).toLocaleString("de-AT", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

let meldungTimer: number | undefined;

/** Zeigt unten am Bildschirm kurz eine Meldung an. */
export function zeigeMeldung(text: string, art: "erfolg" | "fehler" = "erfolg") {
  const box = document.getElementById("meldung")!;
  box.textContent = text;
  box.className = `meldung ${art}`;
  box.hidden = false;
  clearTimeout(meldungTimer);
  meldungTimer = window.setTimeout(() => (box.hidden = true), 4000);
}
