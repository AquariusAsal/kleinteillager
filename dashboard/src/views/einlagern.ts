// Seite "Einlagern": Artikel wählen (oder neu anlegen), Menge festlegen, Ziel-Box bestätigen
// oder im Regal selbst antippen, dann fährt das Portal die Box zur Entnahme.
import { ladeArtikel, ladeBestand, ladePortal, legeArtikelAn, starteEinlagern } from "../api";
import { esc, fehlerKasten, formatiereZeit, ladeZeilen, leerKasten, symbol, zahl, zeigeMeldung } from "../hilfen";
import type { Artikel, BestandEintrag, Buchung, Sitzung } from "../types";

const MENGEN_SCHRITTE = [10, 25, 50, 100];
const PORTAL_ABFRAGE_MS = 200;

interface ArtikelZeile {
  artikel: Artikel;
  gesamt: number;
  boxen: number;
}

/** Eine Box gilt als frei, wenn nichts drin ist (auch wenn sie früher einen Artikel hatte). */
function istFrei(e: BestandEintrag): boolean {
  return !e.artikel || e.menge === 0;
}

/**
 * Vorschlag wie im Backend: zuerst eine Box mit demselben Artikel, in die die Menge noch passt
 * (die mit dem kleinsten Bestand), sonst die erste freie Box.
 */
function vorschlag(bestand: BestandEintrag[], artikelId: number, menge: number): BestandEintrag | null {
  const gleiche = bestand
    .filter((e) => e.artikel?.id === artikelId && e.menge > 0 && e.menge + menge <= e.kapazitaet)
    .sort((a, b) => a.menge - b.menge || a.lagerplatz.id - b.lagerplatz.id);
  if (gleiche.length) return gleiche[0];
  const frei = bestand
    .filter(istFrei)
    .sort((a, b) => a.lagerplatz.reihe - b.lagerplatz.reihe || a.lagerplatz.spalte - b.lagerplatz.spalte);
  return frei[0] ?? null;
}

/** Was in der Box landet, darf nur derselbe Artikel sein oder die Box muss frei sein. */
function passtArtikel(e: BestandEintrag, artikelId: number): boolean {
  return istFrei(e) || e.artikel?.id === artikelId;
}

type Phase = 0 | 1 | 2 | 3; // 0 holen, 1 einlegen/buchen, 2 zurückstellen, 3 fertig

interface Ergebnis {
  ok: boolean;
  meldung: string;
  buchung?: Buchung;
  phase: Phase; // bei Fehler: Schritt, in dem es passiert ist
}

export function zeigeEinlagern(ziel: HTMLElement, sitzung: Sitzung) {
  let bestand: BestandEintrag[] = [];
  let zeilen: ArtikelZeile[] = [];
  let gewaehlt: Artikel | null = null;
  let menge = 25;
  let manuelleBox: number | null = null; // Lagerplatz-Id, wenn selbst im Regal gewählt
  let mindest: number | null = null; // nur für freie Boxen, null = Vorgabe
  let laeuft = false;
  let phase: Phase = 0;
  let laufBox = "";
  let ergebnis: Ergebnis | null = null;
  let formOffen = false;
  let aktiv = true;

  ziel.innerHTML = `
    <section class="seite">
      <div class="seitenkopf">
        <div>
          <h1>Einlagern</h1>
          <p class="unterzeile">Artikel wählen, Menge festlegen, Box bestätigen. Das Portal bringt die Box zur Entnahme.</p>
        </div>
      </div>
      ${
        sitzung.nurLesen
          ? `<div class="banner">${symbol("schloss")}<span><strong>Nur-Lesen-Modus.</strong> In dieser Online-Version ist das Einlagern gesperrt. Auswahl ist möglich, gestartet und angelegt wird nichts.</span></div>`
          : ""
      }
      <div class="ausgabe einlagern">
        <div class="einlagern-links">
          <div class="ausgabe-liste">
            <div class="spaltenkopf"><span><b class="schritt-nr">1</b>Artikel</span><span>Bestand</span></div>
            <div id="artikel" role="radiogroup" aria-label="Artikel">${ladeZeilen(6)}</div>
            <div class="neu-artikel" id="neu-artikel"></div>
          </div>

          <div class="box-wahl" id="box-wahl">
            <div class="spaltenkopf"><span><b class="schritt-nr">2</b>Ziel-Box</span><span id="box-hinweis">Zuerst Artikel wählen</span></div>
            <div class="mini-regal" id="mini-regal" role="radiogroup" aria-label="Ziel-Box"></div>
          </div>
        </div>

        <aside class="auftrag" aria-label="Einlager-Auftrag">
          <div class="auftrag-kopf">
            <span class="label">Einlagern</span>
            <strong id="auftrag-artikel">Kein Artikel gewählt</strong>
            <span class="auftrag-info" id="auftrag-info">Links einen Artikel antippen.</span>
          </div>
          <div class="auftrag-eingabe" id="eingabe">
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
            <div class="ziel-zeile">
              <div class="ziel-text">
                <span class="label">Ziel-Box</span>
                <span id="ziel"><strong>–</strong></span>
              </div>
              <button class="knopf zweitrangig klein" id="vorschlag-nehmen" hidden>Vorschlag</button>
            </div>
            <label class="mindest-zeile" id="mindest-zeile" hidden>
              <span><span class="label">Mindestbestand</span><small>Darunter gilt die Box als knapp.</small></span>
              <input id="mindest" type="number" inputmode="numeric" min="0" max="9999" step="1" />
            </label>
            <p class="auftrag-warnung" id="warnung" hidden></p>
          </div>
          <div class="ablauf" id="ablauf" hidden></div>
          <button class="knopf primaer breit gross" id="start" disabled>Einlagern starten</button>
        </aside>
      </div>
    </section>`;

  const $ = <T extends HTMLElement>(sel: string) => ziel.querySelector<T>(sel)!;
  const artikelBereich = $("#artikel");
  const neuBereich = $("#neu-artikel");
  const regal = $("#mini-regal");
  const boxHinweis = $("#box-hinweis");
  const mengeAnzeige = $<HTMLOutputElement>("#menge");
  const startKnopf = $<HTMLButtonElement>("#start");
  const auftragArtikel = $("#auftrag-artikel");
  const auftragInfo = $("#auftrag-info");
  const zielAnzeige = $("#ziel");
  const vorschlagKnopf = $<HTMLButtonElement>("#vorschlag-nehmen");
  const mindestZeile = $("#mindest-zeile");
  const mindestFeld = $<HTMLInputElement>("#mindest");
  const warnung = $("#warnung");
  const eingabe = $("#eingabe");
  const ablauf = $("#ablauf");
  const auftrag = $(".auftrag");

  // ---------- Berechnungen ----------

  function zielBox(): { box: BestandEintrag | null; istVorschlag: boolean } {
    if (!gewaehlt) return { box: null, istVorschlag: false };
    if (manuelleBox !== null) {
      const box = bestand.find((e) => e.lagerplatz.id === manuelleBox) ?? null;
      if (box) return { box, istVorschlag: false };
    }
    return { box: vorschlag(bestand, gewaehlt.id, menge), istVorschlag: true };
  }

  /** Mindestbestand, den andere Boxen mit diesem Artikel schon haben (sonst 0). */
  function vorgabeMindest(): number {
    const andere = bestand.find((e) => e.artikel?.id === gewaehlt?.id && e.mindestbestand > 0);
    return andere?.mindestbestand ?? 0;
  }

  function problem(box: BestandEintrag | null): string | null {
    if (!gewaehlt) return null;
    if (!box) return "Keine passende Box frei: Alle Boxen mit diesem Artikel sind zu voll und es gibt keine leere Box.";
    if (!passtArtikel(box, gewaehlt.id))
      return `Box ${box.lagerplatz.name} ist mit „${box.artikel!.bezeichnung}“ belegt. Bitte eine freie Box wählen.`;
    const drin = istFrei(box) ? 0 : box.menge;
    if (drin + menge > box.kapazitaet) {
      const rest = box.kapazitaet - drin;
      return rest <= 0
        ? `Box ${box.lagerplatz.name} ist voll (${zahl(drin)} von ${zahl(box.kapazitaet)} Stk).`
        : `In Box ${box.lagerplatz.name} passen nur noch ${zahl(rest)} Stk. Menge verringern oder andere Box wählen.`;
    }
    return null;
  }

  // ---------- Zeichnen ----------

  function zeichneArtikel() {
    if (zeilen.length === 0) {
      artikelBereich.innerHTML = leerKasten("Noch keine Artikel", "Unten einen neuen Artikel anlegen.");
      return;
    }
    artikelBereich.innerHTML = zeilen
      .map(
        (z) => `
        <button class="artikel-zeile" role="radio" aria-checked="false" data-id="${z.artikel.id}">
          <span class="auswahl-marke" aria-hidden="true"></span>
          <span class="artikel-name">
            <strong>${esc(z.artikel.bezeichnung)}</strong>
            <span>${esc(z.artikel.norm || "ohne Norm")}</span>
          </span>
          <span class="artikel-bestand">${z.boxen === 0 ? '<span class="neu-marke">neu</span>' : esc(zahl(z.gesamt))}</span>
        </button>`,
      )
      .join("");
  }

  function zeichneNeuForm() {
    if (!formOffen) {
      neuBereich.innerHTML = `<button class="neu-artikel-knopf" id="neu-oeffnen">${symbol("plus")}<span>Neuer Artikel</span></button>`;
      return;
    }
    neuBereich.innerHTML = `
      <form class="neu-form" id="neu-form" novalidate>
        <span class="label">Neuer Artikel</span>
        <label class="feld"><span>Bezeichnung</span><input id="neu-bezeichnung" maxlength="100" autocomplete="off" placeholder="z. B. Unterlegscheibe M4" required /></label>
        <label class="feld"><span>Norm <small>(freiwillig)</small></span><input id="neu-norm" maxlength="30" autocomplete="off" placeholder="z. B. DIN 125" /></label>
        <p class="form-fehler" id="neu-fehler" role="alert" hidden></p>
        <div class="neu-knoepfe">
          <button type="button" class="knopf zweitrangig" id="neu-abbrechen">Abbrechen</button>
          <button type="submit" class="knopf primaer" id="neu-anlegen" ${sitzung.nurLesen ? "disabled" : ""}>${sitzung.nurLesen ? "Anlegen gesperrt" : "Anlegen"}</button>
        </div>
      </form>`;
    neuBereich.querySelector<HTMLInputElement>("#neu-bezeichnung")!.focus();
  }

  function zeichneRegal() {
    if (bestand.length === 0) {
      regal.innerHTML = leerKasten("Keine Lagerplätze", "In der Datenbank sind noch keine Boxen angelegt.");
      return;
    }
    const spalten = Math.max(...bestand.map((e) => e.lagerplatz.spalte));
    regal.style.setProperty("--spalten", String(spalten));
    const { box: zielE, istVorschlag } = zielBox();
    regal.innerHTML = bestand
      .map((e) => {
        const frei = istFrei(e);
        const waehlbar = !!gewaehlt && passtArtikel(e, gewaehlt.id) && !laeuft;
        const istZiel = zielE?.lagerplatz.id === e.lagerplatz.id;
        const gleich = !!gewaehlt && !frei && e.artikel?.id === gewaehlt.id;
        const fuell = frei ? 0 : Math.min(100, (e.menge / e.kapazitaet) * 100);
        const klassen = [
          "mini-fach",
          frei ? "frei" : "belegt",
          gleich ? "gleich" : "",
          gewaehlt && !waehlbar ? "gesperrt" : "",
          istZiel ? (istVorschlag ? "ziel vorschlag" : "ziel") : "",
        ].join(" ");
        const inhalt = frei ? "frei" : `${e.artikel!.bezeichnung}, ${e.menge} Stück`;
        return `
          <button class="${klassen}" role="radio" aria-checked="${istZiel}" data-id="${e.lagerplatz.id}"
                  style="grid-row:${e.lagerplatz.reihe}; grid-column:${e.lagerplatz.spalte}"
                  aria-label="Box ${esc(e.lagerplatz.name)}: ${esc(inhalt)}${istZiel && istVorschlag ? ", Vorschlag" : ""}"
                  ${waehlbar ? "" : "disabled"}>
            <span class="mini-kopf"><span class="mini-id">${esc(e.lagerplatz.name)}</span>${frei ? "" : `<span class="mini-menge">${esc(zahl(e.menge))}</span>`}</span>
            <span class="mini-text">${frei ? "frei" : esc(e.artikel!.bezeichnung)}</span>
            <span class="mini-fuell"><i style="width:${fuell.toFixed(1)}%"></i></span>
          </button>`;
      })
      .join("");
    boxHinweis.textContent = !gewaehlt
      ? "Zuerst Artikel wählen"
      : istVorschlag
        ? "Vorschlag markiert · andere Box antippen"
        : "Selbst gewählt";
  }

  function zeichneAblauf() {
    const zeigen = laeuft || !!ergebnis;
    ablauf.hidden = !zeigen;
    eingabe.hidden = zeigen;
    if (!zeigen) return;
    const schritte = [
      `Box ${laufBox} zur Entnahme holen`,
      "Teile einlegen und buchen",
      `Box ${laufBox} zurück ins Regal`,
    ];
    const fehlerPhase = ergebnis && !ergebnis.ok ? ergebnis.phase : -1;
    const fertigBis = ergebnis?.ok ? 3 : phase;
    const liste = schritte
      .map((text, i) => {
        const zustand = i === fehlerPhase ? "fehler" : i < fertigBis ? "fertig" : i === phase && laeuft ? "aktiv" : "offen";
        return `<li class="schritt ${zustand}"><span class="schritt-marke">${zustand === "fertig" ? symbol("haken") : i + 1}</span><span>${esc(text)}</span></li>`;
      })
      .join("");
    let fuss = "";
    if (ergebnis?.ok && ergebnis.buchung) {
      const b = ergebnis.buchung;
      fuss = `
        <div class="ergebnis ok" role="status">
          <strong>+${esc(zahl(b.menge))} Stk in Box ${esc(b.lagerplatzName)}</strong>
          <span>${esc(ergebnis.meldung)}</span>
          <span class="ergebnis-meta">Buchung #${esc(b.id)} · ${esc(formatiereZeit(b.zeitpunkt))} · <a href="#/buchungen">im Verlauf ansehen</a></span>
        </div>`;
    } else if (ergebnis && !ergebnis.ok) {
      fuss = `
        <div class="ergebnis fehler" role="alert">
          <strong>Nicht eingelagert</strong>
          <span>${esc(ergebnis.meldung)}</span>
          <span class="ergebnis-meta">Es wurde nichts gebucht.</span>
        </div>`;
    }
    ablauf.innerHTML = `<span class="label">Portal</span><ol class="schritte">${liste}</ol>${fuss}`;
  }

  function zeichneStatus() {
    mengeAnzeige.innerHTML = `${menge}<small>Stk</small>`;
    artikelBereich.querySelectorAll<HTMLButtonElement>(".artikel-zeile").forEach((k) => {
      const an = Number(k.dataset.id) === gewaehlt?.id;
      k.classList.toggle("gewaehlt", an);
      k.setAttribute("aria-checked", String(an));
      k.setAttribute("aria-disabled", String(laeuft));
    });
    ziel.querySelectorAll<HTMLButtonElement>("#schnellwahl .chip").forEach((c) =>
      c.classList.toggle("aktiv", Number(c.dataset.menge) === menge),
    );

    const zeile = zeilen.find((z) => z.artikel.id === gewaehlt?.id);
    if (gewaehlt) {
      auftragArtikel.textContent = gewaehlt.bezeichnung;
      auftragInfo.textContent = zeile?.boxen
        ? `${gewaehlt.norm || "ohne Norm"} · ${zahl(zeile.gesamt)} Stk in ${zeile.boxen} ${zeile.boxen === 1 ? "Box" : "Boxen"}`
        : `${gewaehlt.norm || "ohne Norm"} · noch nicht auf Lager`;
    } else {
      auftragArtikel.textContent = "Kein Artikel gewählt";
      auftragInfo.textContent = "Links einen Artikel antippen oder neu anlegen.";
    }
    auftrag.classList.toggle("bereit", !!gewaehlt);

    const { box, istVorschlag } = zielBox();
    if (!gewaehlt || !box) {
      zielAnzeige.innerHTML = "<strong>–</strong>";
    } else {
      const drin = istFrei(box) ? 0 : box.menge;
      zielAnzeige.innerHTML = `
        <strong class="ziel-name">${esc(box.lagerplatz.name)}</strong>
        <span class="ziel-marke ${istVorschlag ? "vorschlag" : ""}">${istVorschlag ? "Vorschlag" : "gewählt"}</span>
        <span class="ziel-info">${istFrei(box) ? "frei" : `${esc(zahl(drin))} Stk`} → ${esc(zahl(drin + menge))} von ${esc(zahl(box.kapazitaet))}</span>`;
    }
    vorschlagKnopf.hidden = istVorschlag || !gewaehlt;

    // Mindestbestand nur, wenn die Box neu belegt wird
    const neuBelegt = !!box && istFrei(box);
    mindestZeile.hidden = !gewaehlt || !neuBelegt;
    if (document.activeElement !== mindestFeld) mindestFeld.value = String(mindest ?? vorgabeMindest());

    const p = problem(box);
    warnung.hidden = !p;
    warnung.textContent = p ?? "";

    zeichneRegal();
    zeichneAblauf();

    if (ergebnis) {
      startKnopf.disabled = false;
      startKnopf.classList.remove("laeuft");
      startKnopf.textContent = ergebnis.ok ? "Weiter einlagern" : "Zurück zum Auftrag";
      return;
    }
    startKnopf.disabled = laeuft || !gewaehlt || !!p || sitzung.nurLesen;
    startKnopf.classList.toggle("laeuft", laeuft);
    startKnopf.textContent = laeuft
      ? "Portal fährt …"
      : sitzung.nurLesen
        ? "Einlagern gesperrt"
        : gewaehlt && box
          ? `${menge} Stk in ${box.lagerplatz.name} einlagern`
          : "Einlagern starten";
  }

  function setzeMenge(neu: number) {
    if (laeuft || ergebnis) return;
    menge = Math.max(1, Math.min(Number.isFinite(neu) ? Math.round(neu) : 1, 9999));
    zeichneStatus();
  }

  function waehleArtikel(a: Artikel | null) {
    gewaehlt = a;
    manuelleBox = null;
    mindest = null;
    zeichneStatus();
  }

  // ---------- Laden ----------

  async function ladeAlles() {
    try {
      const [b, a] = await Promise.all([ladeBestand(), ladeArtikel()]);
      if (!aktiv) return;
      bestand = b;
      zeilen = a.map((artikel) => {
        const boxen = b.filter((e) => e.artikel?.id === artikel.id && e.menge > 0);
        return { artikel, gesamt: boxen.reduce((s, e) => s + e.menge, 0), boxen: boxen.length };
      });
      if (gewaehlt) gewaehlt = a.find((x) => x.id === gewaehlt!.id) ?? null;
      zeichneArtikel();
      zeichneStatus();
    } catch (fehler) {
      if (!aktiv) return;
      artikelBereich.innerHTML = fehlerKasten("Daten konnten nicht geladen werden", fehler);
    }
  }

  // ---------- Ablauf mit Portal-Anzeige ----------

  /** Fragt während des Auftrags den Portal-Zustand ab und schaltet die Schritte weiter. */
  function beobachtePortal(): () => void {
    const reihenfolge = ["Holen", "Buchen", "Zurueckstellen"] as const;
    let stopp = false;
    (async () => {
      while (!stopp && aktiv) {
        try {
          const p = await ladePortal();
          if (stopp) break;
          const i = p.schritt ? reihenfolge.indexOf(p.schritt) : -1;
          // Nur vorwärts: ein kurzer Schritt (Buchen) kann zwischen zwei Abfragen liegen
          if (i > phase && p.aktuelleBox === laufBox) {
            phase = i as Phase;
            zeichneAblauf();
          }
        } catch {
          /* egal – das Ergebnis kommt trotzdem mit der Antwort */
        }
        await new Promise((r) => setTimeout(r, PORTAL_ABFRAGE_MS));
      }
    })();
    return () => (stopp = true);
  }

  async function starte() {
    if (!gewaehlt || sitzung.nurLesen) return;
    const { box } = zielBox();
    if (!box || problem(box)) return;
    const neuBelegt = istFrei(box);
    const mindestWert = neuBelegt ? Math.max(0, Math.round(Number(mindestFeld.value) || 0)) : undefined;

    laeuft = true;
    phase = 0;
    laufBox = box.lagerplatz.name;
    ergebnis = null;
    zeichneStatus();
    const stoppe = beobachtePortal();
    try {
      const antwort = await starteEinlagern({
        artikelId: gewaehlt.id,
        menge,
        lagerplatzId: box.lagerplatz.id,
        mindestbestand: mindestWert,
      });
      ergebnis = { ok: true, meldung: antwort.meldung, buchung: antwort.buchung, phase: 3 };
      zeigeMeldung(antwort.meldung, "erfolg");
    } catch (fehler) {
      ergebnis = { ok: false, meldung: (fehler as Error).message, phase };
      zeigeMeldung((fehler as Error).message, "fehler");
    } finally {
      stoppe();
      laeuft = false;
      if (!aktiv) return;
      manuelleBox = null;
      mindest = null;
      await ladeAlles();
      zeichneStatus();
    }
  }

  async function legeNeuAn(form: HTMLFormElement) {
    const bezeichnung = form.querySelector<HTMLInputElement>("#neu-bezeichnung")!.value.trim();
    const norm = form.querySelector<HTMLInputElement>("#neu-norm")!.value.trim();
    const fehlerText = form.querySelector<HTMLElement>("#neu-fehler")!;
    const knopf = form.querySelector<HTMLButtonElement>("#neu-anlegen")!;
    const zeigeFehler = (t: string) => {
      fehlerText.textContent = t;
      fehlerText.hidden = false;
    };
    if (!bezeichnung) return zeigeFehler("Bitte eine Bezeichnung eingeben.");

    // Gibt es den Artikel schon? Dann einfach auswählen statt doppelt anlegen.
    const gleich = (x: string, y: string) => x.localeCompare(y, "de", { sensitivity: "base" }) === 0;
    const vorhanden = zeilen.find((z) => gleich(z.artikel.bezeichnung, bezeichnung) && gleich(z.artikel.norm, norm));
    if (vorhanden) {
      formOffen = false;
      zeichneNeuForm();
      waehleArtikel(vorhanden.artikel);
      zeigeMeldung(`„${vorhanden.artikel.bezeichnung}“ gibt es schon – ausgewählt.`);
      return;
    }

    knopf.disabled = true;
    knopf.textContent = "Wird angelegt …";
    try {
      const neu = await legeArtikelAn({ bezeichnung, norm });
      formOffen = false;
      zeichneNeuForm();
      await ladeAlles();
      waehleArtikel(zeilen.find((z) => z.artikel.id === neu.id)?.artikel ?? neu);
      zeigeMeldung(`Artikel „${neu.bezeichnung}“ angelegt.`);
    } catch (fehler) {
      zeigeFehler((fehler as Error).message);
      knopf.disabled = false;
      knopf.textContent = "Anlegen";
    }
  }

  // ---------- Ereignisse ----------

  artikelBereich.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-aktion="erneut"]')) {
      artikelBereich.innerHTML = ladeZeilen(6);
      ladeAlles();
      return;
    }
    const zeile = t.closest<HTMLButtonElement>(".artikel-zeile");
    if (!zeile || laeuft) return;
    if (ergebnis) ergebnis = null;
    waehleArtikel(zeilen.find((z) => z.artikel.id === Number(zeile.dataset.id))?.artikel ?? null);
  });

  neuBereich.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("#neu-oeffnen")) {
      formOffen = true;
      zeichneNeuForm();
    } else if (t.closest("#neu-abbrechen")) {
      formOffen = false;
      zeichneNeuForm();
    }
  });
  neuBereich.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!sitzung.nurLesen) legeNeuAn(e.target as HTMLFormElement);
  });

  regal.addEventListener("click", (e) => {
    const fach = (e.target as HTMLElement).closest<HTMLButtonElement>(".mini-fach");
    if (!fach || fach.disabled || laeuft) return;
    if (ergebnis) ergebnis = null;
    manuelleBox = Number(fach.dataset.id);
    zeichneStatus();
  });

  vorschlagKnopf.addEventListener("click", () => {
    manuelleBox = null;
    zeichneStatus();
  });

  mindestFeld.addEventListener("input", () => {
    const wert = Number(mindestFeld.value);
    mindest = mindestFeld.value === "" || !Number.isFinite(wert) ? null : Math.max(0, Math.round(wert));
  });

  $("#minus").addEventListener("click", () => setzeMenge(menge - 1));
  $("#plus").addEventListener("click", () => setzeMenge(menge + 1));
  ziel.querySelectorAll<HTMLButtonElement>("#schnellwahl .chip").forEach((k) =>
    k.addEventListener("click", () => setzeMenge(Number(k.dataset.menge))),
  );

  startKnopf.addEventListener("click", () => {
    if (ergebnis) {
      ergebnis = null;
      zeichneStatus();
      return;
    }
    starte();
  });

  zeichneNeuForm();
  zeichneStatus();
  ladeAlles();
  return () => {
    aktiv = false;
  };
}
