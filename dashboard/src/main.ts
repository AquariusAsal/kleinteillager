// Einstiegspunkt: prüft die Sitzung, zeigt Anmeldung oder Dashboard
// und navigiert über den Teil nach dem "#" in der Adresse.
import "@fontsource/barlow/400.css";
import "@fontsource/barlow/500.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow-condensed/500.css";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./style.css";
import { abmelden, beimAbmelden, beobachteVerbindung, ladeSitzung } from "./api";
import { aktuellesThema, esc, fehlerKasten, setzeThema, symbol, zeigeMeldung } from "./hilfen";
import type { Sitzung } from "./types";
import { zeigeAnmeldung } from "./views/anmeldung";
import { zeigeAusgabe } from "./views/ausgabe";
import { zeigeBuchungen } from "./views/buchungen";
import { zeigeEinlagern } from "./views/einlagern";
import { zeigeLager } from "./views/lager";

// Jede Seite bekommt den Inhaltsbereich und die Sitzung und gibt optional eine Aufräum-Funktion zurück
// (z. B. um den Aktualisierungs-Timer zu stoppen, wenn man die Seite verlässt).
type Seite = (ziel: HTMLElement, sitzung: Sitzung) => (() => void) | void;

const seiten: Record<string, { titel: string; symbol: Parameters<typeof symbol>[0]; zeige: Seite }> = {
  lager: { titel: "Lager", symbol: "lager", zeige: zeigeLager },
  ausgabe: { titel: "Ausgabe", symbol: "ausgabe", zeige: zeigeAusgabe },
  einlagern: { titel: "Einlagern", symbol: "einlagern", zeige: zeigeEinlagern },
  buchungen: { titel: "Verlauf", symbol: "verlauf", zeige: zeigeBuchungen },
};

const app = document.getElementById("app")!;
let aufraeumen: (() => void) | void;
let sitzung: Sitzung | null = null;

function zeigeOberflaeche(s: Sitzung) {
  sitzung = s;
  document.title = "SORTIX";
  app.innerHTML = `
    <header class="kopf">
      <a class="marke" href="#/lager" aria-label="SORTIX, zur Übersicht">
        <img class="marke-logo" src="/sortix-zeichen.png" alt="" width="32" height="32" />
        <span class="marke-text">SORT<span class="marke-ix">IX</span></span>
      </a>
      <nav class="navigation" aria-label="Hauptnavigation">
        ${Object.entries(seiten)
          .map(([name, s]) => `<a href="#/${name}" data-seite="${name}">${symbol(s.symbol)}<span>${s.titel}</span></a>`)
          .join("")}
      </nav>
      <div class="kopf-rechts">
        ${s.nurLesen ? `<span class="modus" title="Ausgabe und Einlagern sind gesperrt">${symbol("schloss")}<span>Nur lesen</span></span>` : ""}
        <span class="verbindung" id="verbindung" title="Verbindung zum Server"><i></i><span>Online</span></span>
        <button class="kopf-knopf" id="thema" title="Hell / Dunkel umschalten" aria-label="Hell oder dunkel">${symbol("thema")}</button>
        ${
          s.anmeldungNoetig
            ? `<button class="kopf-knopf" id="abmelden" title="Abmelden${s.benutzer ? ` (${esc(s.benutzer)})` : ""}" aria-label="Abmelden">${symbol("abmelden")}<span class="nur-breit">Abmelden</span></button>`
            : ""
        }
      </div>
    </header>
    <main id="inhalt" class="inhalt"></main>`;

  app.querySelector("#thema")!.addEventListener("click", () =>
    setzeThema(aktuellesThema() === "hell" ? "dunkel" : "hell"),
  );
  app.querySelector("#abmelden")?.addEventListener("click", async () => {
    try {
      await abmelden();
    } catch {
      /* egal – lokal trotzdem abmelden */
    }
    zeigeLogin();
  });

  navigiere();
}

function navigiere() {
  const inhalt = document.getElementById("inhalt");
  if (!inhalt || !sitzung) return;
  const name = location.hash.replace("#/", "");
  const seite = seiten[name] ? name : "lager";

  if (aufraeumen) aufraeumen();
  inhalt.innerHTML = "";
  aufraeumen = seiten[seite].zeige(inhalt, sitzung);
  document.title = `${seiten[seite].titel} · SORTIX`;

  document.querySelectorAll<HTMLAnchorElement>(".navigation a").forEach((link) => {
    const aktiv = link.dataset.seite === seite;
    link.classList.toggle("aktiv", aktiv);
    if (aktiv) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

function zeigeLogin(hinweis?: string) {
  if (aufraeumen) aufraeumen();
  aufraeumen = undefined;
  const nurLesen = sitzung?.nurLesen ?? false;
  sitzung = null;
  zeigeAnmeldung(app, { nurLesen, hinweis }, zeigeOberflaeche);
}

async function start() {
  app.innerHTML = `<div class="startbild"><img class="marke-logo" src="/sortix-zeichen.png" alt="SORTIX" width="64" height="64" /></div>`;
  try {
    const s = await ladeSitzung();
    if (s.anmeldungNoetig && !s.angemeldet) {
      sitzung = s;
      zeigeLogin();
    } else {
      zeigeOberflaeche(s);
    }
  } catch (fehler) {
    app.innerHTML = `<div class="startbild fehler">${fehlerKasten("Server nicht erreichbar", fehler)}</div>`;
    app.querySelector('[data-aktion="erneut"]')!.addEventListener("click", start);
  }
}

beobachteVerbindung((zustand) => {
  const anzeige = document.getElementById("verbindung");
  if (!anzeige) return;
  anzeige.dataset.zustand = zustand;
  anzeige.querySelector("span")!.textContent = zustand === "online" ? "Online" : "Offline";
});

beimAbmelden(() => {
  if (!sitzung) return; // Anmelde-Bildschirm wird schon gezeigt
  zeigeLogin("Deine Sitzung ist abgelaufen. Bitte neu anmelden.");
  zeigeMeldung("Sitzung abgelaufen", "fehler");
});

window.addEventListener("hashchange", navigiere);
start();
