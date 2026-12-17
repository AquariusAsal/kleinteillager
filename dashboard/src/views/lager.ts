// Seite "Lager": zeigt alle Boxen als Raster wie im echten Regal.
import { ladeBestand } from "../api";
import { esc, fehlerKasten, leerKasten, uhrzeit, zahl } from "../hilfen";
import type { BestandEintrag } from "../types";

const AKTUALISIERUNG_MS = 5000;

type Zustand = "leer" | "knapp" | "ok" | "frei";

const ZUSTAND_TEXT: Record<Zustand, string> = { ok: "OK", knapp: "knapp", leer: "leer", frei: "frei" };

function boxZustand(e: BestandEintrag): Zustand {
  if (!e.artikel) return "frei";
  if (e.menge === 0) return "leer";
  if (e.menge < e.mindestbestand) return "knapp";
  return "ok";
}

/** Füllstandsbalken: voll = 4 × Mindestbestand. Der Strich markiert den Mindestbestand. */
function fuellstand(e: BestandEintrag): string {
  if (!e.artikel) return "";
  const skala = Math.max(e.mindestbestand * 4, e.menge, 1);
  const anteil = Math.min(100, (e.menge / skala) * 100);
  const marke = (e.mindestbestand / skala) * 100;
  return `
    <div class="fuellstand" title="Mindestbestand ${esc(e.mindestbestand)} Stk.">
      <i style="width:${anteil.toFixed(1)}%"></i>
      <b style="left:${marke.toFixed(1)}%"></b>
    </div>`;
}

function boxHtml(e: BestandEintrag): string {
  const zustand = boxZustand(e);
  return `
    <div class="fach z-${zustand}" style="grid-row:${e.lagerplatz.reihe + 1}; grid-column:${e.lagerplatz.spalte + 1}"
         aria-label="Fach ${esc(e.lagerplatz.name)}: ${e.artikel ? `${esc(e.artikel.bezeichnung)}, ${esc(e.menge)} Stück, ${ZUSTAND_TEXT[zustand]}` : "frei"}">
      <div class="fach-kopf">
        <span class="fach-id">${esc(e.lagerplatz.name)}</span>
        ${zustand === "ok" || zustand === "frei" ? "" : `<span class="fach-status">${ZUSTAND_TEXT[zustand]}</span>`}
        ${e.artikel ? `<span class="fach-menge">${esc(zahl(e.menge))}<small>Stk</small></span>` : ""}
      </div>
      <div class="fach-artikel">${e.artikel ? esc(e.artikel.bezeichnung) : "frei"}</div>
      ${fuellstand(e)}
    </div>`;
}

/** Beschriftung am Rand: Spaltennummern oben, Reihenbuchstaben links. */
function randHtml(bestand: BestandEintrag[]): string {
  const spalten = Math.max(...bestand.map((e) => e.lagerplatz.spalte));
  const reihen = new Map<number, string>();
  for (const e of bestand) if (!reihen.has(e.lagerplatz.reihe)) reihen.set(e.lagerplatz.reihe, e.lagerplatz.name.replace(/\d+$/, ""));
  let html = "";
  for (let s = 1; s <= spalten; s++) html += `<span class="rand oben" style="grid-row:1; grid-column:${s + 1}">${s}</span>`;
  for (const [r, name] of reihen) html += `<span class="rand links" style="grid-row:${r + 1}; grid-column:1">${esc(name)}</span>`;
  return html;
}

export function zeigeLager(ziel: HTMLElement) {
  ziel.innerHTML = `
    <section class="seite">
      <div class="seitenkopf">
        <div>
          <h1>Lagerübersicht</h1>
          <p class="unterzeile" id="stand">Bestand wird geladen …</p>
        </div>
        <div class="legende" aria-label="Legende">
          <span class="status z-ok"><i></i>OK</span>
          <span class="status z-knapp"><i></i>knapp</span>
          <span class="status z-leer"><i></i>leer</span>
          <span class="status z-frei"><i></i>frei</span>
        </div>
      </div>
      <dl class="kennzahlen" id="kennzahlen">
        <div><dt>Fächer belegt</dt><dd>–</dd></div>
        <div><dt>Stück gesamt</dt><dd>–</dd></div>
        <div><dt>Knapp</dt><dd>–</dd></div>
        <div><dt>Leer</dt><dd>–</dd></div>
      </dl>
      <div class="regal-rahmen"><div class="regal lade" id="regal">${Array.from({ length: 24 }, () => '<div class="fach platzhalter"></div>').join("")}</div></div>
    </section>`;

  const regal = ziel.querySelector<HTMLElement>("#regal")!;
  const stand = ziel.querySelector<HTMLElement>("#stand")!;
  const kennzahlen = ziel.querySelector<HTMLElement>("#kennzahlen")!;
  let geladen = false;

  async function aktualisiere() {
    try {
      const bestand = await ladeBestand();
      geladen = true;
      regal.classList.remove("lade");
      if (bestand.length === 0) {
        regal.innerHTML = leerKasten("Keine Lagerplätze", "In der Datenbank sind noch keine Fächer angelegt.");
        return;
      }
      const spalten = Math.max(...bestand.map((e) => e.lagerplatz.spalte));
      regal.style.setProperty("--spalten", String(spalten));
      regal.innerHTML = randHtml(bestand) + bestand.map(boxHtml).join("");

      const z = bestand.map(boxZustand);
      const belegt = bestand.filter((e) => e.artikel).length;
      const stueck = bestand.reduce((s, e) => s + e.menge, 0);
      const knapp = z.filter((x) => x === "knapp").length;
      const leer = z.filter((x) => x === "leer").length;
      kennzahlen.innerHTML = `
        <div><dt>Fächer belegt</dt><dd>${belegt}<small>/${bestand.length}</small></dd></div>
        <div><dt>Stück gesamt</dt><dd>${zahl(stueck)}</dd></div>
        <div class="${knapp ? "z-knapp" : ""}"><dt>Knapp</dt><dd>${knapp}</dd></div>
        <div class="${leer ? "z-leer" : ""}"><dt>Leer</dt><dd>${leer}</dd></div>`;
      stand.textContent = `Stand ${uhrzeit()} · aktualisiert alle ${AKTUALISIERUNG_MS / 1000} s`;
      stand.classList.remove("warnung");
    } catch (fehler) {
      if (geladen) {
        // Alte Daten stehen lassen, nur den Stand als veraltet markieren
        stand.textContent = `Keine Verbindung – Daten vom letzten Stand. ${(fehler as Error).message}`;
        stand.classList.add("warnung");
        return;
      }
      regal.classList.remove("lade");
      regal.innerHTML = fehlerKasten("Bestand konnte nicht geladen werden", fehler);
      regal.querySelector('[data-aktion="erneut"]')?.addEventListener("click", aktualisiere);
      stand.textContent = "Keine Daten";
    }
  }

  aktualisiere();
  const timer = setInterval(aktualisiere, AKTUALISIERUNG_MS);
  return () => clearInterval(timer);
}
