// Décisions sans DOM ni réseau, testées sous Node (state.test.js) : état de l'URL, filtre de la liste, moment choisi, favoris.

import { GROUPS } from "./categories.js";

export const SHEETS = ["peek", "half", "full"];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const fold = (s) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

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
    sheet: SHEETS.includes(p.get("p")) ? p.get("p") : "peek",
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

/** Favoris dont la ligne de tuile est remplacée par sa version fraîche quand le commerce figure dans `rows`. */
export function mergeFavorites(stored, rows) {
  const fresh = Object.fromEntries(rows.filter((r) => r[2] in stored).map((r) => [r[2], r]));
  return { ...stored, ...fresh };
}
