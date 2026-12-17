// Seite "Lager": zeigt alle Boxen als Raster wie im echten Regal.
import { ladeBestand } from "../api";
import { esc } from "../hilfen";
import type { BestandEintrag } from "../types";

const AKTUALISIERUNG_MS = 5000;

function boxZustand(e: BestandEintrag): "leer" | "knapp" | "ok" | "frei" {
  if (!e.artikel) return "frei";
  if (e.menge === 0) return "leer";
  if (e.menge < e.mindestbestand) return "knapp";
  return "ok";
}

function boxHtml(e: BestandEintrag): string {
  const zustand = boxZustand(e);
  const titel = e.artikel ? esc(e.artikel.bezeichnung) : "frei";
  const menge = e.artikel ? `${esc(e.menge)} Stk.` : "";
  return `
    <div class="box ${zustand}" style="grid-row:${e.lagerplatz.reihe}; grid-column:${e.lagerplatz.spalte}">
      <span class="box-name">${esc(e.lagerplatz.name)}</span>
      <span class="box-artikel">${titel}</span>
      <span class="box-menge">${menge}</span>
    </div>`;
}

export function zeigeLager(ziel: HTMLElement) {
  ziel.innerHTML = `
    <div class="seitenkopf">
      <h2>Lagerübersicht</h2>
      <div class="legende">
        <span class="punkt ok"></span>OK
        <span class="punkt knapp"></span>knapp
        <span class="punkt leer"></span>leer
      </div>
    </div>
    <p class="zusammenfassung" id="zusammenfassung"></p>
    <div class="regal" id="regal"><p>Lade Bestand …</p></div>`;

  const regal = ziel.querySelector<HTMLElement>("#regal")!;
  const zusammenfassung = ziel.querySelector<HTMLElement>("#zusammenfassung")!;

  async function aktualisiere() {
    try {
      const bestand = await ladeBestand();
      regal.innerHTML = bestand.map(boxHtml).join("");
      const belegt = bestand.filter((e) => e.artikel).length;
      const knapp = bestand.filter((e) => ["knapp", "leer"].includes(boxZustand(e))).length;
      zusammenfassung.textContent =
        `${belegt} von ${bestand.length} Boxen belegt · ${knapp} Boxen knapp oder leer`;
    } catch (fehler) {
      regal.innerHTML = `<p class="fehlertext">Bestand konnte nicht geladen werden: ${esc((fehler as Error).message)}</p>`;
    }
  }

  aktualisiere();
  const timer = setInterval(aktualisiere, AKTUALISIERUNG_MS);
  return () => clearInterval(timer);
}
