// Seite "Ausgabe": Artikel antippen, Menge wählen, Ausgabe starten.
import { ladeBestand, starteAusgabe } from "../api";
import { esc, zeigeMeldung } from "../hilfen";
import type { Artikel, BestandEintrag } from "../types";

const MENGEN_SCHRITTE = [1, 5, 10, 25];

interface ArtikelSumme {
  artikel: Artikel;
  gesamt: number;
}

/** Fasst alle Boxen mit demselben Artikel zusammen. */
function summiereNachArtikel(bestand: BestandEintrag[]): ArtikelSumme[] {
  const summen = new Map<number, ArtikelSumme>();
  for (const e of bestand) {
    if (!e.artikel) continue;
    const s = summen.get(e.artikel.id) ?? { artikel: e.artikel, gesamt: 0 };
    s.gesamt += e.menge;
    summen.set(e.artikel.id, s);
  }
  return [...summen.values()].sort((a, b) => a.artikel.id - b.artikel.id);
}

export function zeigeAusgabe(ziel: HTMLElement) {
  let gewaehlt: ArtikelSumme | null = null;
  let menge = 10;
  let laeuft = false;

  ziel.innerHTML = `
    <h2>Ausgabe auslösen</h2>
    <h3>1. Artikel wählen</h3>
    <div class="artikel-auswahl" id="artikel"><p>Lade Artikel …</p></div>
    <h3>2. Menge wählen</h3>
    <div class="menge-wahl">
      <button class="knopf rund" id="minus" aria-label="weniger">−</button>
      <output class="menge-anzeige" id="menge"></output>
      <button class="knopf rund" id="plus" aria-label="mehr">+</button>
      <div class="schnellwahl" id="schnellwahl">
        ${MENGEN_SCHRITTE.map((m) => `<button class="knopf klein" data-menge="${m}">${m}</button>`).join("")}
      </div>
    </div>
    <button class="knopf gross" id="start" disabled>Ausgabe starten</button>`;

  const artikelBereich = ziel.querySelector<HTMLElement>("#artikel")!;
  const mengeAnzeige = ziel.querySelector<HTMLOutputElement>("#menge")!;
  const startKnopf = ziel.querySelector<HTMLButtonElement>("#start")!;

  function zeichneStatus() {
    mengeAnzeige.textContent = `${menge} Stk.`;
    artikelBereich.querySelectorAll<HTMLButtonElement>("button").forEach((k) => {
      k.classList.toggle("gewaehlt", Number(k.dataset.id) === gewaehlt?.artikel.id);
    });
    startKnopf.disabled = laeuft || !gewaehlt || menge > (gewaehlt?.gesamt ?? 0);
    startKnopf.textContent = laeuft
      ? "Portal fährt …"
      : gewaehlt
        ? `${menge} × ${gewaehlt.artikel.bezeichnung} ausgeben`
        : "Ausgabe starten";
  }

  function setzeMenge(neu: number) {
    menge = Math.max(1, Math.min(neu, 999));
    zeichneStatus();
  }

  async function ladeArtikel() {
    try {
      const summen = summiereNachArtikel(await ladeBestand());
      artikelBereich.innerHTML = summen
        .map(
          (s) => `
          <button class="artikel-knopf" data-id="${s.artikel.id}" ${s.gesamt === 0 ? "disabled" : ""}>
            <strong>${esc(s.artikel.bezeichnung)}</strong>
            <span>${esc(s.artikel.norm)} · ${esc(s.gesamt)} Stk. lagernd</span>
          </button>`,
        )
        .join("");
      artikelBereich.querySelectorAll<HTMLButtonElement>("button").forEach((knopf) => {
        knopf.addEventListener("click", () => {
          gewaehlt = summen.find((s) => s.artikel.id === Number(knopf.dataset.id)) ?? null;
          zeichneStatus();
        });
      });
      // Auswahl nach dem Neuladen beibehalten (mit aktueller Menge)
      if (gewaehlt) gewaehlt = summen.find((s) => s.artikel.id === gewaehlt!.artikel.id) ?? null;
      zeichneStatus();
    } catch (fehler) {
      artikelBereich.innerHTML = `<p class="fehlertext">Artikel konnten nicht geladen werden: ${esc((fehler as Error).message)}</p>`;
    }
  }

  ziel.querySelector("#minus")!.addEventListener("click", () => setzeMenge(menge - 1));
  ziel.querySelector("#plus")!.addEventListener("click", () => setzeMenge(menge + 1));
  ziel.querySelectorAll<HTMLButtonElement>("#schnellwahl button").forEach((k) =>
    k.addEventListener("click", () => setzeMenge(Number(k.dataset.menge))),
  );

  startKnopf.addEventListener("click", async () => {
    if (!gewaehlt) return;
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
