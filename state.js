// Décisions sans DOM ni réseau, testées sous Node (state.test.js) : état de l'URL, filtre de la liste, moment choisi,
// durées et frise du jour, favoris.

import { GROUPS } from "./categories.js";

const DAY = 86_400_000;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const fold = (s) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** État de l'interface lu dans le hash ; la clé `map`, écrite par MapLibre, est laissée à la carte. */
export function readState(hash) {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const [day, time] = (p.get("t") ?? "").split("-");
  const valid = /^[0-6]$/.test(day) && TIME.test(time ?? "");
  return {
    group: GROUPS.some((g) => g.id === p.get("r")) ? p.get("r") : "",
    openOnly: p.get("o") === "1",
    favorites: p.get("f") === "1",
    moment: valid ? { day: Number(day), time } : null,
    selected: p.get("s"),
    sheet: p.get("p") === "full" ? "full" : "peek",
  };
}

/** Hash qui porte `state` en gardant la position de la carte présente dans `current`. */
export function writeState(state, current) {
  const p = new URLSearchParams();
  const map = new URLSearchParams(current.replace(/^#/, "")).get("map");
  if (map) p.set("map", map);
  if (state.group) p.set("r", state.group);
  if (state.openOnly) p.set("o", "1");
  if (state.favorites) p.set("f", "1");
  if (state.moment) p.set("t", `${state.moment.day}-${state.moment.time}`);
  if (state.selected) p.set("s", state.selected);
  if (state.sheet !== "peek") p.set("p", state.sheet);
  // URLSearchParams encode « / » et « : » : remis en clair pour un lien lisible, que MapLibre et readState lisent aussi.
  return `#${p.toString().replaceAll("%2F", "/").replaceAll("%3A", ":")}`;
}

/** « Bientôt fermé » compte comme ouvert. */
export const isOpen = (st) => st.kind === "open" || st.kind === "soon";

/** Vrai si le commerce passe tous les filtres. */
export function matches(shop, { group, openOnly, favorites, query, favoriteIds }) {
  return (!group || shop.group === group)
    && (!openOnly || isOpen(shop.st))
    && (!favorites || favoriteIds.has(shop.id))
    && fold(`${shop.name} ${shop.label} ${shop.groupLabel} ${shop.street}`).includes(fold(query));
}

/** Date du jour `day` (0 = dimanche) à `time` dans la semaine en cours : aujourd'hui, ou le prochain jour de ce nom. */
export function momentAt({ day, time }, now) {
  const [h, m] = time.split(":").map(Number);
  const ahead = (day - now.getDay() + 7) % 7;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead, h, m);
}

/** Raccourcis du choix de moment ; celui dont l'heure est déjà passée aujourd'hui est omis. */
export function shortcuts(now) {
  const today = now.getDay();
  return [
    { label: "Ce soir", day: today, time: "20:00" },
    { label: "Demain matin", day: (today + 1) % 7, time: "09:00" },
    { label: "Dimanche", day: 0, time: "10:00" },
  ].filter((s) => momentAt(s, now) > now);
}

/** Durée en clair, à la minute près : « 25 min », « 1 h 10 ». */
export function countdown(ms) {
  const m = Math.max(1, Math.round(ms / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
}

/** Plages [début, fin] en fractions de la journée qui commence à `dayStart`, bornées à 0 et 1 : la frise d'un jour. */
export const segments = (intervals, dayStart) =>
  intervals.map(([a, b]) => [a, b].map((d) => Math.min(1, Math.max(0, (d - dayStart) / DAY))));

/** Favoris dont la ligne de tuile est remplacée par sa version fraîche quand le commerce figure dans `rows`. */
export function mergeFavorites(stored, rows) {
  const fresh = Object.fromEntries(rows.filter((r) => r[2] in stored).map((r) => [r[2], r]));
  return { ...stored, ...fresh };
}
