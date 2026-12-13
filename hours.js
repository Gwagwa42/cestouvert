import opening_hours from "https://cdn.jsdelivr.net/npm/opening_hours@3.16.0/+esm";
import { countdown, segments } from "./state.js";

const time = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
const weekday = new Intl.DateTimeFormat("fr-FR", { weekday: "long" });
const shortDay = new Intl.DateTimeFormat("fr-FR", { weekday: "short" });
const DAY = 86_400_000;
// Seuil de « Ferme bientôt » observé sur Google Maps, qui ne le documente pas.
const SOON = 60 * 60_000;
// En deçà, le prochain changement se dit en durée (« ferme dans 25 min ») plutôt qu'en heure.
const COUNTED = 2 * 60 * 60_000;

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const intervals = (oh, day) => oh.getOpenIntervals(day, new Date(day.getTime() + DAY));

// La valeur vient d'OSM, saisie libre : une syntaxe invalide fait lever le constructeur.
function parse(value) {
  try {
    return new opening_hours(value, { address: { country_code: "fr" } });
  } catch {
    return null;
  }
}

/**
 * État à `date` : kind (open, soon, closed, unknown), word (libellé court) et detail (prochain changement).
 * `live` (la date est l'instant présent) compte en durée un changement à moins de deux heures.
 */
export function status(value, date = new Date(), live = false) {
  const oh = value && parse(value);
  if (!oh) return { kind: "unknown", word: value ? "Horaires illisibles" : "Horaires inconnus", detail: "" };
  const next = oh.getNextChange(date);
  const day = next && next.toDateString() !== date.toDateString() ? `${weekday.format(next)} ` : "";
  const at = next ? `${day ? "" : "à "}${day}${time.format(next)}` : "";
  const left = live && next && next - date < COUNTED ? countdown(next - date) : "";
  if (oh.getState(date)) {
    if (next && next - date <= SOON) return { kind: "soon", word: left ? `Ferme dans ${left}` : "Ferme bientôt", detail: at };
    return { kind: "open", word: "Ouvert", detail: left ? `ferme dans ${left}` : at && `ferme ${at}` };
  }
  return { kind: "closed", word: left ? `Ouvre dans ${left}` : "Fermé", detail: left ? at : at && `ouvre ${at}` };
}

/** Plages d'ouverture du jour de `date`, en fractions de journée pour la frise ; null si les horaires sont absents ou illisibles. */
export function spans(value, date) {
  const oh = value && parse(value);
  const day = startOfDay(date);
  return oh ? segments(intervals(oh, day), day) : null;
}

/** Semaine en cours, du lundi au dimanche : [{ name, hours, spans, today }], ou null si les horaires sont absents ou illisibles. */
export function week(value, date = new Date()) {
  const oh = value && parse(value);
  if (!oh) return null;
  const today = startOfDay(date);
  const monday = new Date(today.getTime() - ((today.getDay() + 6) % 7) * DAY);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const open = intervals(oh, d);
    return {
      name: shortDay.format(d),
      hours: open.map(([a, b]) => `${time.format(a)}–${time.format(b)}`).join(", ") || "Fermé",
      spans: segments(open, d),
      today: d.getTime() === today.getTime(),
    };
  });
}
