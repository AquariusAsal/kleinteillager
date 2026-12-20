// Anmelde-Bildschirm. Wird nur gezeigt, wenn im Backend ein Passwort eingestellt ist (Zugriff:Passwort).
import { anmelden, ApiFehler } from "../api";
import { esc, symbol } from "../hilfen";
import type { Sitzung } from "../types";

interface Optionen {
  nurLesen: boolean;
  hinweis?: string;
}

/** Kleine Zeichnung des Regals (4 × 6 Fächer), ein Fach ist "am Portal". */
function regalSchema(): string {
  const belegt = [1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 0, 0, 1, 1, 0, 0];
  return `
    <div class="schema" aria-hidden="true">
      ${belegt.map((b, i) => `<span class="${b ? "voll" : ""}${i === 8 ? " portal" : ""}"></span>`).join("")}
    </div>`;
}

export function zeigeAnmeldung(ziel: HTMLElement, optionen: Optionen, angemeldet: (s: Sitzung) => void) {
  document.title = "Anmelden · SORTIX";
  ziel.innerHTML = `
    <div class="anmeldung">
      <aside class="anmeldung-tafel">
        <div class="marke"><img class="marke-logo" src="/sortix-zeichen.png" alt="" width="32" height="32" /><span class="marke-text">SORT<span class="marke-ix">IX</span></span></div>
        ${regalSchema()}
        <div class="tafel-fuss">
          <p class="tafel-titel">Automatisches Kleinteilelager<br />mit Ausgabeportal</p>
          <p class="tafel-meta">Regal 4 × 6 · Bestand · Ausgabe · Verlauf</p>
        </div>
      </aside>

      <form class="anmeldung-form" novalidate>
        <div class="form-kopf">
          <span class="form-label">${symbol("schloss")} Zugang</span>
          <h1>Anmelden</h1>
        </div>
        ${optionen.hinweis ? `<p class="form-hinweis">${esc(optionen.hinweis)}</p>` : ""}

        <label class="feld">
          <span>Benutzername</span>
          <input name="benutzer" autocomplete="username" autocapitalize="off" spellcheck="false" required />
        </label>
        <label class="feld">
          <span>Passwort</span>
          <span class="feld-zeile">
            <input name="passwort" type="password" autocomplete="current-password" required />
            <button type="button" class="feld-knopf" id="zeigen" aria-label="Passwort anzeigen" aria-pressed="false">${symbol("auge")}</button>
          </span>
        </label>

        <p class="form-fehler" role="alert" hidden></p>

        <button class="knopf primaer breit" type="submit">Anmelden</button>

        ${
          optionen.nurLesen
            ? `<p class="form-info">${symbol("schloss")}<span>Diese Online-Version ist im <strong>Nur-Lesen-Modus</strong>: Bestand und Verlauf sind sichtbar, Ausgabe ist gesperrt.</span></p>`
            : ""
        }
      </form>
    </div>`;

  const form = ziel.querySelector<HTMLFormElement>("form")!;
  const benutzer = form.querySelector<HTMLInputElement>('[name="benutzer"]')!;
  const passwort = form.querySelector<HTMLInputElement>('[name="passwort"]')!;
  const fehlerText = form.querySelector<HTMLElement>(".form-fehler")!;
  const knopf = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const zeigen = form.querySelector<HTMLButtonElement>("#zeigen")!;

  function zeigeFehler(text: string | null) {
    fehlerText.hidden = !text;
    fehlerText.textContent = text ?? "";
    form.classList.toggle("hat-fehler", !!text);
  }

  zeigen.addEventListener("click", () => {
    const sichtbar = passwort.type === "password";
    passwort.type = sichtbar ? "text" : "password";
    zeigen.setAttribute("aria-pressed", String(sichtbar));
    zeigen.setAttribute("aria-label", sichtbar ? "Passwort verbergen" : "Passwort anzeigen");
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!benutzer.value.trim() || !passwort.value) {
      zeigeFehler("Bitte Benutzername und Passwort eingeben.");
      (benutzer.value.trim() ? passwort : benutzer).focus();
      return;
    }
    zeigeFehler(null);
    knopf.disabled = true;
    knopf.textContent = "Prüfe …";
    try {
      angemeldet(await anmelden(benutzer.value.trim(), passwort.value));
    } catch (fehler) {
      const f = fehler as ApiFehler;
      zeigeFehler(f.status === 0 ? "Keine Verbindung zum Server." : f.message);
      passwort.value = "";
      passwort.focus();
      knopf.disabled = false;
      knopf.textContent = "Anmelden";
    }
  });

  benutzer.focus();
}
