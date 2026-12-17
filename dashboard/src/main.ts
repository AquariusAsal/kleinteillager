// Einstiegspunkt: einfache Navigation über den Teil nach dem "#" in der Adresse.
import "./style.css";
import { zeigeLager } from "./views/lager";
import { zeigeBuchungen } from "./views/buchungen";
import { zeigeAusgabe } from "./views/ausgabe";

// Jede Seite bekommt den Inhaltsbereich und gibt optional eine Aufräum-Funktion zurück
// (z. B. um den Aktualisierungs-Timer zu stoppen, wenn man die Seite verlässt).
type Seite = (ziel: HTMLElement) => (() => void) | void;

const seiten: Record<string, Seite> = {
  lager: zeigeLager,
  ausgabe: zeigeAusgabe,
  buchungen: zeigeBuchungen,
};

const inhalt = document.getElementById("inhalt")!;
let aufraeumen: (() => void) | void;

function navigiere() {
  const name = location.hash.replace("#/", "") || "lager";
  const seite = seiten[name] ?? seiten.lager;

  if (aufraeumen) aufraeumen();
  inhalt.innerHTML = "";
  aufraeumen = seite(inhalt);

  document.querySelectorAll<HTMLAnchorElement>(".navigation a").forEach((link) => {
    link.classList.toggle("aktiv", link.dataset.seite === name);
  });
}

window.addEventListener("hashchange", navigiere);
navigiere();
