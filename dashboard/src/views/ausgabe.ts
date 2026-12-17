// Seite "Ausgabe": Artikel antippen, Menge wählen, Ausgabe starten.
import { ladeBestand, starteAusgabe } from "../api";
import { esc, fehlerKasten, leerKasten, ladeZeilen, symbol, zahl, zeigeMeldung } from "../hilfen";
import type { Artikel, BestandEintrag, Sitzung } from "../types";

const MENGEN_SCHRITTE = [1, 5, 10, 25];

interface ArtikelSumme {
  artikel: Artikel;
  gesamt: number;
  groessteBox: number; // eine Ausgabe kommt immer aus genau einer Box
  boxen: number;
}

/** Fasst alle Boxen mit demselben Artikel zusammen. */
function summiereNachArtikel(bestand: BestandEintrag[]): ArtikelSumme[] {
  const summen = new Map<number, ArtikelSumme>();
  for (const e of bestand) {
    if (!e.artikel) continue;
    const s = summen.get(e.artikel.id) ?? { artikel: e.artikel, gesamt: 0, groessteBox: 0, boxen: 0 };
    s.gesamt += e.menge;
    s.groessteBox = Math.max(s.groessteBox, e.menge);
    s.boxen += 1;
    summen.set(e.artikel.id, s);
  }
  return [...summen.values()].sort((a, b) => a.artikel.id - b.artikel.id);
}

export function zeigeAusgabe(ziel: HTMLElement, sitzung: Sitzung) {
  let summen: ArtikelSumme[] = [];
  let gewaehlt: ArtikelSumme | null = null;
  let menge = 10;
  let laeuft = false;

  ziel.innerHTML = `
    <section class="seite">
      <div class="seitenkopf">
        <div>
          <h1>Ausgabe</h1>
          <p class="unterzeile">Artikel wählen, Menge festlegen, das Portal holt die passende Box.</p>
        </div>
      </div>
      ${
        sitzung.nurLesen
          ? `<div class="banner">${symbol("schloss")}<span><strong>Nur-Lesen-Modus.</strong> In dieser Online-Version ist die Ausgabe gesperrt. Auswahl ist möglich, gestartet wird nichts.</span></div>`
          : ""
      }
      <div class="ausgabe">
        <div class="ausgabe-liste">
          <div class="spaltenkopf"><span>Artikel</span><span>Bestand</span></div>
          <div id="artikel" role="radiogroup" aria-label="Artikel">${ladeZeilen(6)}</div>
        </div>

        <aside class="auftrag" aria-label="Auftrag">
          <div class="auftrag-kopf">
            <span class="label">Auftrag</span>
            <strong id="auftrag-artikel">Kein Artikel gewählt</strong>
            <span class="auftrag-info" id="auftrag-info">Links einen Artikel antippen.</span>
          </div>
          <div class="menge">
            <span class="label">Menge</span>
            <div class="stepper">
              <button class="knopf zweitrangig quadrat" id="minus" aria-label="weniger">−</button>
              <output id="menge" aria-live="polite"></output>
              <button class="knopf zweitrangig quadrat" id="plus" aria-label="mehr">+</button>
            </div>
            <div class="schnellwahl" id="schnellwahl">
              ${MENGEN_SCHRITTE.map((m) => `<button class="chip" data-menge="${m}">${m}</button>`).join("")}
            </div>
          </div>
          <p class="auftrag-warnung" id="warnung" hidden></p>
          <button class="knopf primaer breit gross" id="start" disabled>Ausgabe starten</button>
        </aside>
      </div>
    </section>`;

  const artikelBereich = ziel.querySelector<HTMLElement>("#artikel")!;
  const mengeAnzeige = ziel.querySelector<HTMLOutputElement>("#menge")!;
  const startKnopf = ziel.querySelector<HTMLButtonElement>("#start")!;
  const auftragArtikel = ziel.querySelector<HTMLElement>("#auftrag-artikel")!;
  const auftragInfo = ziel.querySelector<HTMLElement>("#auftrag-info")!;
  const warnung = ziel.querySelector<HTMLElement>("#warnung")!;
  const auftrag = ziel.querySelector<HTMLElement>(".auftrag")!;

  function zeichneStatus() {
    mengeAnzeige.innerHTML = `${menge}<small>Stk</small>`;
    artikelBereich.querySelectorAll<HTMLButtonElement>(".artikel-zeile").forEach((k) => {
      const aktiv = Number(k.dataset.id) === gewaehlt?.artikel.id;
      k.classList.toggle("gewaehlt", aktiv);
      k.setAttribute("aria-checked", String(aktiv));
    });
    ziel.querySelectorAll<HTMLButtonElement>(".chip").forEach((c) =>
      c.classList.toggle("aktiv", Number(c.dataset.menge) === menge),
    );

    if (gewaehlt) {
      auftragArtikel.textContent = gewaehlt.artikel.bezeichnung;
      auftragInfo.textContent = `${gewaehlt.artikel.norm} · ${zahl(gewaehlt.gesamt)} Stk in ${gewaehlt.boxen} ${gewaehlt.boxen === 1 ? "Box" : "Boxen"}`;
    } else {
      auftragArtikel.textContent = "Kein Artikel gewählt";
      auftragInfo.textContent = "Artikel in der Liste antippen.";
    }
    auftrag.classList.toggle("bereit", !!gewaehlt);

    let problem: string | null = null;
    if (gewaehlt && menge > gewaehlt.groessteBox) {
      problem =
        gewaehlt.groessteBox === 0
          ? "Dieser Artikel ist nicht auf Lager."
          : `Höchstens ${gewaehlt.groessteBox} Stk möglich – eine Ausgabe kommt aus genau einer Box.`;
    }
    warnung.hidden = !problem;
    warnung.textContent = problem ?? "";

    startKnopf.disabled = laeuft || !gewaehlt || !!problem || sitzung.nurLesen;
    startKnopf.classList.toggle("laeuft", laeuft);
    startKnopf.textContent = laeuft
      ? "Portal fährt …"
      : sitzung.nurLesen
        ? "Ausgabe gesperrt"
        : gewaehlt
          ? `${menge} Stk ausgeben`
          : "Ausgabe starten";
  }

  function setzeMenge(neu: number) {
    menge = Math.max(1, Math.min(neu, 999));
    zeichneStatus();
  }

  function zeileHtml(s: ArtikelSumme): string {
    return `
      <button class="artikel-zeile" role="radio" aria-checked="false" data-id="${s.artikel.id}" ${s.gesamt === 0 ? "disabled" : ""}>
        <span class="auswahl-marke" aria-hidden="true"></span>
        <span class="artikel-name">
          <strong>${esc(s.artikel.bezeichnung)}</strong>
          <span>${esc(s.artikel.norm)}</span>
        </span>
        <span class="artikel-bestand">${s.gesamt === 0 ? "leer" : esc(zahl(s.gesamt))}</span>
      </button>`;
  }

  async function ladeArtikel() {
    try {
      summen = summiereNachArtikel(await ladeBestand());
      if (summen.length === 0) {
        artikelBereich.innerHTML = leerKasten("Keine Artikel", "Im Lager ist noch nichts eingelagert.");
      } else {
        artikelBereich.innerHTML = summen.map(zeileHtml).join("");
      }
      // Auswahl nach dem Neuladen beibehalten (mit aktueller Menge)
      if (gewaehlt) gewaehlt = summen.find((s) => s.artikel.id === gewaehlt!.artikel.id) ?? null;
      zeichneStatus();
    } catch (fehler) {
      artikelBereich.innerHTML = fehlerKasten("Artikel konnten nicht geladen werden", fehler);
    }
  }

  artikelBereich.addEventListener("click", (e) => {
    const ziel = e.target as HTMLElement;
    if (ziel.closest('[data-aktion="erneut"]')) {
      artikelBereich.innerHTML = ladeZeilen(6);
      ladeArtikel();
      return;
    }
    const zeile = ziel.closest<HTMLButtonElement>(".artikel-zeile");
    if (!zeile || zeile.disabled || laeuft) return;
    gewaehlt = summen.find((s) => s.artikel.id === Number(zeile.dataset.id)) ?? null;
    zeichneStatus();
  });

  ziel.querySelector("#minus")!.addEventListener("click", () => setzeMenge(menge - 1));
  ziel.querySelector("#plus")!.addEventListener("click", () => setzeMenge(menge + 1));
  ziel.querySelectorAll<HTMLButtonElement>("#schnellwahl button").forEach((k) =>
    k.addEventListener("click", () => setzeMenge(Number(k.dataset.menge))),
  );

  startKnopf.addEventListener("click", async () => {
    if (!gewaehlt || sitzung.nurLesen) return;
    laeuft = true;
    zeichneStatus();
    try {
      const antwort = await starteAusgabe({ artikelId: gewaehlt.artikel.id, menge });
      zeigeMeldung(antwort.meldung, "erfolg");
    } catch (fehler) {
      zeigeMeldung((fehler as Error).message, "fehler");
    } finally {
      laeuft = false;
      await ladeArtikel();
    }
  });

  zeichneStatus();
  ladeArtikel();
}
