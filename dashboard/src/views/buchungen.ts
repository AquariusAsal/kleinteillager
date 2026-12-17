// Seite "Verlauf": Liste der letzten Buchungen (Einlagerungen, Ausgaben, Korrekturen).
import { ladeBuchungen } from "../api";
import { esc, fehlerKasten, formatiereZeit, leerKasten, ladeZeilen, symbol, uhrzeit, zahl } from "../hilfen";
import type { Buchung, BuchungsTyp } from "../types";

const FILTER: { wert: BuchungsTyp | "alle"; text: string }[] = [
  { wert: "alle", text: "Alle" },
  { wert: "Ausgabe", text: "Ausgaben" },
  { wert: "Einlagerung", text: "Einlagerungen" },
  { wert: "Korrektur", text: "Korrekturen" },
];

function zeileHtml(b: Buchung): string {
  const vorzeichen = b.menge > 0 ? "+" : b.menge < 0 ? "−" : "";
  return `
    <tr>
      <td class="zeit">${esc(formatiereZeit(b.zeitpunkt))}</td>
      <td><span class="vorgang v-${esc(b.typ.toLowerCase())}"><i></i>${esc(b.typ)}</span></td>
      <td class="artikel">${esc(b.artikel.bezeichnung)}<span class="norm">${esc(b.artikel.norm)}</span></td>
      <td class="fach-zelle">${esc(b.lagerplatzName)}</td>
      <td class="zahl ${b.menge < 0 ? "minus" : "plus"}">${vorzeichen}${esc(zahl(Math.abs(b.menge)))}</td>
    </tr>`;
}

export function zeigeBuchungen(ziel: HTMLElement) {
  let filter: BuchungsTyp | "alle" = "alle";
  let buchungen: Buchung[] = [];

  ziel.innerHTML = `
    <section class="seite">
      <div class="seitenkopf">
        <div>
          <h1>Buchungsverlauf</h1>
          <p class="unterzeile" id="stand">Die letzten 50 Buchungen, neueste zuerst.</p>
        </div>
        <button class="knopf zweitrangig" id="neu-laden">${symbol("neu")}<span>Neu laden</span></button>
      </div>
      <div class="filter" role="group" aria-label="Filter">
        ${FILTER.map((f) => `<button class="chip${f.wert === "alle" ? " aktiv" : ""}" data-filter="${f.wert}">${f.text}</button>`).join("")}
      </div>
      <div id="liste">${ladeZeilen(8)}</div>
    </section>`;

  const liste = ziel.querySelector<HTMLElement>("#liste")!;
  const stand = ziel.querySelector<HTMLElement>("#stand")!;
  const neuLaden = ziel.querySelector<HTMLButtonElement>("#neu-laden")!;

  function zeichne() {
    const sichtbar = filter === "alle" ? buchungen : buchungen.filter((b) => b.typ === filter);
    if (buchungen.length === 0) {
      liste.innerHTML = leerKasten("Noch keine Buchungen", "Sobald etwas ausgegeben oder eingelagert wird, steht es hier.");
      return;
    }
    if (sichtbar.length === 0) {
      liste.innerHTML = leerKasten("Keine Treffer", "Für diesen Filter gibt es in den letzten 50 Buchungen nichts.");
      return;
    }
    liste.innerHTML = `
      <div class="tabelle-rahmen">
        <table class="tabelle">
          <thead>
            <tr><th>Zeit</th><th>Vorgang</th><th>Artikel</th><th>Fach</th><th class="zahl">Menge</th></tr>
          </thead>
          <tbody>${sichtbar.map(zeileHtml).join("")}</tbody>
        </table>
      </div>`;
  }

  async function laden() {
    neuLaden.disabled = true;
    try {
      buchungen = await ladeBuchungen();
      stand.textContent = `Die letzten ${buchungen.length} Buchungen · Stand ${uhrzeit()}`;
      zeichne();
    } catch (fehler) {
      liste.innerHTML = fehlerKasten("Verlauf konnte nicht geladen werden", fehler);
      liste.querySelector('[data-aktion="erneut"]')?.addEventListener("click", laden);
    } finally {
      neuLaden.disabled = false;
    }
  }

  ziel.querySelectorAll<HTMLButtonElement>("[data-filter]").forEach((k) =>
    k.addEventListener("click", () => {
      filter = k.dataset.filter as typeof filter;
      ziel.querySelectorAll("[data-filter]").forEach((x) => x.classList.toggle("aktiv", x === k));
      zeichne();
    }),
  );
  neuLaden.addEventListener("click", laden);
  laden();
}
