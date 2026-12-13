import opening_hours from "https://cdn.jsdelivr.net/npm/opening_hours@3.16.0/+esm";

const time = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
const weekday = new Intl.DateTimeFormat("fr-FR", { weekday: "long" });
const DAY = 86_400_000;
// Seuil de « Ferme bientôt » observé sur Google Maps, qui ne le documente pas.
const SOON = 60 * 60_000;

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const ranges = (oh, day) => oh.getOpenIntervals(day, new Date(day.getTime() + DAY))
  .map(([a, b]) => `${time.format(a)}–${time.format(b)}`).join(", ");

// La valeur vient d'OSM, saisie libre : une syntaxe invalide fait lever le constructeur.
function parse(value) {
  try {
    return new opening_hours(value, { address: { country_code: "fr" } });
  } catch {
    return null;
  }
}

/** État à `date` : kind (open, soon, closed, unknown), word (libellé court) et detail (prochain changement). */
export function status(value, date = new Date()) {
  const oh = value && parse(value);
  if (!oh) return { kind: "unknown", word: value ? "Horaires illisibles" : "Horaires inconnus", detail: "" };
  const next = oh.getNextChange(date);
  const day = next && next.toDateString() !== date.toDateString() ? `${weekday.format(next)} ` : "";
  const at = next ? `${day}${time.format(next)}` : "";
  if (oh.getState(date)) {
    const soon = next && next - date <= SOON;
    return { kind: soon ? "soon" : "open", word: soon ? "Ferme bientôt" : "Ouvert", detail: at && (soon ? `à ${at}` : `ferme à ${at}`) };
  }
  return { kind: "closed", word: "Fermé", detail: at && `ouvre ${day ? "" : "à "}${at}` };
}

/** Semaine en cours, du lundi au dimanche : [{ name, hours, today }], ou null si les horaires sont absents ou illisibles. */
export function week(value, date = new Date()) {
  const oh = value && parse(value);
  if (!oh) return null;
  const today = startOfDay(date);
  const monday = new Date(today.getTime() - ((today.getDay() + 6) % 7) * DAY);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    return { name: weekday.format(d), hours: ranges(oh, d) || "Fermé", today: d.getTime() === today.getTime() };
  });
}
