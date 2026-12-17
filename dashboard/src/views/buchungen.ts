// Seite "Verlauf": Liste der letzten Buchungen (Einlagerungen, Ausgaben, Korrekturen).
import { ladeBuchungen } from "../api";
import { esc, formatiereZeit } from "../hilfen";
import type { Buchung } from "../types";

function zeileHtml(b: Buchung): string {
  const vorzeichen = b.menge > 0 ? "+" : "";
  return `
    <tr>
      <td>${esc(formatiereZeit(b.zeitpunkt))}</td>
      <td><span class="typ ${esc(b.typ.toLowerCase())}">${esc(b.typ)}</span></td>
      <td>${esc(b.artikel.bezeichnung)}</td>
      <td>${esc(b.lagerplatzName)}</td>
      <td class="zahl ${b.menge < 0 ? "minus" : "plus"}">${vorzeichen}${esc(b.menge)}</td>
    </tr>`;
}

export function zeigeBuchungen(ziel: HTMLElement) {
  ziel.innerHTML = `
    <div class="seitenkopf">
      <h2>Buchungsverlauf</h2>
      <button class="knopf klein" id="neu-laden">Neu laden</button>
    </div>
    <div class="tabelle-rahmen">
      <table>
        <thead>
          <tr><th>Zeit</th><th>Typ</th><th>Artikel</th><th>Box</th><th class="zahl">Menge</th></tr>
        </thead>
        <tbody id="zeilen"><tr><td colspan="5">Lade Buchungen …</td></tr></tbody>
      </table>
    </div>`;

  const zeilen = ziel.querySelector<HTMLElement>("#zeilen")!;

  async function laden() {
    try {
      const buchungen = await ladeBuchungen();
      zeilen.innerHTML = buchungen.length
        ? buchungen.map(zeileHtml).join("")
        : `<tr><td colspan="5">Noch keine Buchungen.</td></tr>`;
    } catch (fehler) {
      zeilen.innerHTML = `<tr><td colspan="5" class="fehlertext">Fehler: ${esc((fehler as Error).message)}</td></tr>`;
    }
  }

  ziel.querySelector("#neu-laden")!.addEventListener("click", laden);
  laden();
}
