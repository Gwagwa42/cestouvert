import opening_hours from "https://cdn.jsdelivr.net/npm/opening_hours@3.16.0/+esm";
import { segments, statusAt } from "./state.js";

const time = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
const shortDay = new Intl.DateTimeFormat("fr-FR", { weekday: "short" });
const DAY = 86_400_000;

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

/** État à `date` : celui de statusAt (state.js), ou kind « unknown » quand les horaires sont absents ou illisibles. */
export function status(value, date = new Date(), live = false) {
  const oh = value && parse(value);
  if (!oh) return { kind: "unknown", word: value ? "Horaires illisibles" : "Horaires inconnus", detail: "" };
  return statusAt(oh.getState(date), oh.getNextChange(date), date, live);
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
