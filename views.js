// Gabarits HTML de l'interface, sans DOM ni réseau : ligne de liste, résultat de recherche, fiche d'un commerce, états vides.
import { fold } from "./state.js";

export const icon = (paths, size = 20, fill = "none") =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
export const ICONS = {
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
  route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M12 3a14 14 0 0 0 0 18 14 14 0 0 0 0-18"/><path d="M3 12h18"/>',
  star: '<path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"/>',
  share: '<path d="M12 3v13"/><path d="m7 8 5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
  pin: '<path d="M20 10c0 5-8 12-8 12s-8-7-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
  locate: '<path d="M3 11 22 2l-9 19-2-8z"/>',
  zoomout: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/><path d="M8 11h6"/>',
  offline: '<path d="M2 8.8a15 15 0 0 1 20 0"/><path d="M5 12.9a10 10 0 0 1 14 0"/><path d="M8.5 16.4a5 5 0 0 1 7 0"/><path d="M12 20h.01"/><path d="M3 3l18 18"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
};

const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
export const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ENTITIES[c]);

const km = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
export function meters(m) {
  if (m === undefined) return "";
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${km.format(m / 1000)} km`;
}

const pct = (fraction) => `${(fraction * 100).toFixed(2)}%`;
// Frise d'un jour, de 0 à 24 h. Décorative : le texte voisin porte les heures. Le trait de l'heure suit la variable CSS --now.
const frise = (spans, now = true) =>
  `<span class="frise" aria-hidden="true">${spans.map(([a, b]) => `<i style="left:${pct(a)};width:${pct(b - a)}"></i>`).join("")}${now ? "<u></u>" : ""}</span>`;
const TICKS = '<span class="ticks" aria-hidden="true"><span style="left:25%">6 h</span><span style="left:50%">12 h</span><span style="left:75%">18 h</span></span>';

// `.live` isole le texte qui change chaque minute (compte à rebours) : l'app le remplace sans réécrire la ligne.
const stateLine = (st) =>
  `<span class="state"><span class="dot"></span><span class="live"><b>${st.word}</b>${st.detail ? ` · ${st.detail}` : ""}</span></span>`;

/** Ligne de liste d'un commerce ; `s.spans` (plages du jour) absent : pas de frise. */
export const row = (s, { fav, current }) => `<li><button type="button" class="row ${s.st.kind}" data-id="${s.id}"${current ? ' aria-current="true"' : ""}>
  <span class="l"><span class="name">${escape(s.name)}${fav ? `${icon(ICONS.star, 15, "currentColor")}<span class="sr-only">, favori</span>` : ""}</span><span class="side">${meters(s.dist)}</span></span>
  <span class="l">${stateLine(s.st)}<span class="side">${escape(s.label)}</span></span>
  ${s.spans ? frise(s.spans) : ""}</button></li>`;

// La partie du texte qui correspond à la saisie, accents ignorés (en français, le repli garde la longueur du texte).
function marked(text, query) {
  const at = query ? fold(text).indexOf(fold(query)) : -1;
  if (at < 0) return escape(text);
  const end = at + query.length;
  return `${escape(text.slice(0, at))}<mark>${escape(text.slice(at, end))}</mark>${escape(text.slice(end))}`;
}

/** Résultat de recherche : `lead` (HTML de la vignette), `text` où `query` est mis en avant, `side` (précision à droite). */
export const hit = ({ lead, text, query, side, kind = "", attr }) =>
  `<button type="button" class="hit ${kind}" ${attr}><span class="big">${lead}</span><span>${marked(text, query)}</span><span>${escape(side)}</span></button>`;

/** État vide : `data-fit` donne sa hauteur au panneau replié. Le bouton porte `data-act="empty"`. */
export const empty = ({ icon: paths, title, text, label }) =>
  `<div class="empty" data-fit><span class="big">${icon(paths, 22)}</span><p><b>${title}</b>${text}</p>${label ? `<button type="button" class="btn" data-act="empty">${label}</button>` : ""}</div>`;

export const SKELETON = '<ul class="rows" aria-hidden="true">'
  + [9.5, 12, 8].map((w) => `<li><span class="row"><i class="sk" style="width:${w}rem;height:1.25rem"></i><i class="sk" style="width:${w + 2.5}rem"></i><i class="sk" style="height:6px"></i></span></li>`).join("")
  + "</ul>";

/**
 * Fiche d'un commerce. Sur mobile, panneau replié, la feuille de style n'en montre que l'aperçu (jusqu'aux actions).
 * `days` vient de week() (null sans horaires exploitables) ; `trip` est l'itinéraire en cours pour ce commerce, ou null.
 */
export function card(s, { fav, trip, days }) {
  const actions = [
    `<button type="button" class="cta" data-act="route">${icon(ICONS.route)}Itinéraire</button>`,
    s.phone && `<a class="act" href="tel:${s.phone.replace(/[^+\d]/g, "")}">${icon(ICONS.phone)}<span>Appeler</span></a>`,
    // Saisie libre d'OSM : seuls les liens web passent, pour qu'aucune valeur « javascript: » ne devienne un lien.
    /^https?:\/\//i.test(s.website ?? "") && `<a class="act more" href="${escape(s.website)}" target="_blank" rel="noopener">${icon(ICONS.globe)}<span>Site web</span></a>`,
    `<button type="button" class="act" data-act="fav" aria-pressed="${fav}">${icon(ICONS.star)}<span>Favori</span></button>`,
    `<button type="button" class="act more" data-act="share">${icon(ICONS.share)}<span>Partager</span></button>`,
  ].filter(Boolean).join("");
  const modes = [["foot", "À pied"], ["car", "En voiture"]].map(([m, label]) =>
    `<button type="button" data-mode="${m}" aria-pressed="${trip?.mode === m}">${label}</button>`).join("");
  const route = trip
    ? `<div class="trip"><div class="seg" role="group" aria-label="Mode de déplacement">${modes}</div>
        <div class="trip-sum"><p role="status">${trip.text}</p><button type="button" class="btn quiet" data-act="close">Fermer</button></div></div>`
    : "";
  const week = days
    ? `<div class="week"><h3>Horaires de la semaine</h3><ul class="days">${days.map((d) =>
      `<li class="day${d.today ? " today" : ""}"${d.today ? ' aria-current="date"' : ""}><span>${d.name}</span>${frise(d.spans, d.today)}<span>${d.hours}</span></li>`).join("")}</ul></div>`
    : `<p class="note">${s.st.word} : la fiche OpenStreetMap ne donne pas d'horaires exploitables.</p>`;
  const address = [s.street, s.city].filter(Boolean).join(", ");
  return `<div class="fiche ${s.st.kind}${trip ? " has-trip" : ""}" data-fit>
    <div class="f-top">
      <div><h2 tabindex="-1">${escape(s.name)}</h2><p>${escape([s.label, s.street, meters(s.dist)].filter(Boolean).join(" · "))}</p></div>
      <button type="button" class="iconbtn" data-act="back" aria-label="Fermer la fiche">${icon(ICONS.x)}</button>
    </div>
    <div class="now">${stateLine(s.st)}${s.spans ? `<div>${frise(s.spans)}${TICKS}</div>` : ""}</div>
    <div class="actions">${actions}</div>
    ${route}
    <div class="rest">
      ${week}
      <div class="foot">${address ? `<span>${escape(address)}</span>` : ""}
        <a href="https://www.openstreetmap.org/${s.id}" target="_blank" rel="noopener">Horaires faux ? Corriger sur OpenStreetMap</a></div>
    </div>
  </div>`;
}
