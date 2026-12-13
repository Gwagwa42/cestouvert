import { status, week } from "./hours.js";
import { GROUPS, classify } from "./categories.js";
import { map, hadView, onShopClick, setShops, showRoute as drawRoute, clearRoute as eraseRoute, showMe } from "./map.js";
import { SHEETS, readState, writeState, matches, isOpen, momentAt, mergeFavorites } from "./state.js";

const $ = (id) => document.getElementById(id);
const plural = (n, word) => `${n} ${word}${n > 1 ? "s" : ""}`;
const icon = (paths, size = 20) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const ICONS = {
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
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
};
const SECTIONS = [["open", "Ouverts"], ["closed", "Fermés"], ["unknown", "Horaires inconnus"]];
const BY_GROUP = Object.fromEntries(GROUPS.map((g) => [g.id, g]));
// Ordre d'affichage lundi → dimanche ; valeur = Date#getDay.
const DAYS = [["Lun.", 1], ["Mar.", 2], ["Mer.", 3], ["Jeu.", 4], ["Ven.", 5], ["Sam.", 6], ["Dim.", 0]];

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const wide = matchMedia("(min-width: 960px)");
const km = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const clock = new Intl.DateTimeFormat("fr-FR", { weekday: "long", hour: "2-digit", minute: "2-digit" });
const GEOCODER = "https://api-adresse.data.gouv.fr";
// Tuiles de commerces au zoom 14 du schéma 256 px ; MapLibre compte en tuiles de 512 px, d'où un zoom de carte 13 pour la même emprise.
const TILE_ZOOM = 14;
const MIN_ZOOM = 13;
const MAX_ROWS = 300;
const tiles = new Map();
const state = readState(location.hash);
let favorites = JSON.parse(localStorage.getItem("favoris") ?? "{}");
let zone = [];
let cityHits = [];
let trip = null;
let refreshes = 0;
let lastCard = "";
let lastList = "";
let routes = 0;
// Commerce de la fiche, gardé même quand il sort de la zone affichée (itinéraire long, carte déplacée).
let chosen = null;
let listScroll = 0;
const ZOOM_IN = { icon: ICONS.zoomout, title: "Zoomez pour voir les commerces", text: "Ou cherchez une ville, ou montrez ce qui est autour de vous.", label: "Autour de moi", action: () => aroundMe() };
const LOCATING = { icon: ICONS.locate, title: "Recherche de votre position…", text: "Autorisez la localisation, ou cherchez une ville.", keep: true };
const LOADING = {};
let blocker = hadView ? LOADING : LOCATING;

function toShop(row) {
  const [lat, lon, id, name, kind, hours, phone, website, street, city] = row;
  const { label, group } = classify(kind);
  return { id, name, label, group, groupLabel: BY_GROUP[group].label, lat, lon, hours, phone, website, street: street.replaceAll(";", "-"), city: city ?? "", row };
}

function loadTile(x, y) {
  const key = `${x}/${y}`;
  if (!tiles.has(key)) {
    tiles.set(key, fetch(`tiles/${TILE_ZOOM}/${key}.json`).then((res) => {
      // build-tiles.py n'écrit pas les tuiles sans commerce : 404 veut dire « vide ».
      if (res.status === 404) return [];
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json().then((list) => list.map(toShop));
    }).catch((e) => {
      tiles.delete(key);
      throw e;
    }));
  }
  return tiles.get(key);
}

const tileX = (lon) => Math.floor(((lon + 180) / 360) * 2 ** TILE_ZOOM);
const tileY = (lat) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** TILE_ZOOM);
const when = () => (state.moment ? momentAt(state.moment, new Date()) : new Date());

// État et distance au centre de la carte ; l'état n'est recalculé que si la minute de référence a changé.
function place(list) {
  const at = when();
  const minute = Math.floor(at.getTime() / 60_000);
  const center = map.getCenter();
  for (const s of list) {
    if (s.minute !== minute) Object.assign(s, { st: status(s.hours, at), minute });
    s.dist = center.distanceTo({ lng: s.lon, lat: s.lat });
  }
  return list.sort((a, b) => a.dist - b.dist);
}

// Commerces de la zone affichée, du plus proche au plus loin du centre.
async function refresh() {
  const run = ++refreshes;
  showClock();
  if (map.getZoom() < MIN_ZOOM) {
    zone = [];
    blocker = blocker?.keep ? blocker : ZOOM_IN;
    return render();
  }
  const b = map.getBounds();
  const jobs = [];
  for (let x = tileX(b.getWest()); x <= tileX(b.getEast()); x++) {
    for (let y = tileY(b.getNorth()); y <= tileY(b.getSouth()); y++) jobs.push(loadTile(x, y));
  }
  let found;
  try {
    found = (await Promise.all(jobs)).flat();
  } catch {
    if (run !== refreshes) return;
    blocker = { icon: ICONS.offline, title: "Commerces non chargés", text: `${navigator.onLine ? "Le serveur ne répond pas." : "Pas de connexion."} Vérifiez le réseau, puis réessayez.`, label: "Réessayer", action: refresh };
    return render();
  }
  if (run !== refreshes) return;
  blocker = null;
  if (found.some((s) => s.id in favorites)) saveFavorites(mergeFavorites(favorites, found.map((s) => s.row)));
  zone = place(found.filter((s) => b.contains([s.lon, s.lat])));
  render();
}

function saveFavorites(next) {
  favorites = next;
  localStorage.setItem("favoris", JSON.stringify(favorites));
}

// En mouvement réduit, easeTo sans durée plutôt que jumpTo, qui ignorerait `offset`.
const moveTo = (options) => (calm ? map.easeTo({ ...options, duration: 0 }) : map.flyTo(options));

const favoriteShops = () => place(Object.values(favorites).map(toShop));

function showClock() {
  $("clock").textContent = clock.format(when());
}

const skeleton = () => Array.from({ length: 4 }, () => Object.assign(document.createElement("div"), { className: "skel", innerHTML: "<i></i><div><i></i><i></i></div>" }));

function emptyState({ icon: paths, title, text, label, action }) {
  const div = document.createElement("div");
  div.className = "empty";
  div.innerHTML = `<span class="big">${icon(paths, 22)}</span><p><b>${title}</b>${text}</p>${label ? `<button type="button" class="btn">${label}</button>` : ""}`;
  if (label) div.querySelector("button").onclick = action;
  return div;
}

async function aroundMe() {
  blocker = LOCATING;
  render();
  try {
    const pos = await locate();
    blocker = ZOOM_IN;
    showMe(pos);
    moveTo({ center: [pos[1], pos[0]], zoom: 15.5 });
  } catch (e) {
    // Gardé jusqu'au prochain chargement réussi : sans cela, le premier déplacement remettrait l'invite générique.
    blocker = { icon: ICONS.locate, title: "Position inconnue", text: `${escape(e.message)} Vous pouvez aussi chercher une ville.`, label: "Chercher une ville", action: () => $("q").focus(), keep: true };
    render();
  }
}

function locate() {
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
    (p) => resolve([p.coords.latitude, p.coords.longitude]),
    (e) => reject(new Error(e.code === e.PERMISSION_DENIED
      ? "Localisation refusée : autorisez-la dans les réglages du navigateur."
      : "Position introuvable : vérifiez que la localisation est activée.")),
    { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
  ));
}

// Le nom de la commune n'est qu'un repère : sans réponse du géocodeur (hors ligne compris), l'ancien nom reste affiché.
async function placeName() {
  if (map.getZoom() < MIN_ZOOM) return;
  const { lat, lng } = map.getCenter();
  const res = await fetch(`${GEOCODER}/reverse/?lat=${lat}&lon=${lng}`).catch(() => null);
  const city = res?.ok && (await res.json()).features[0]?.properties.city;
  if (city) $("place").textContent = city;
}

// Le géocodeur de l'État autorise la saisie semi-automatique (50 requêtes par seconde), contrairement à Nominatim.
async function suggest() {
  const q = $("q").value.trim();
  if (q.length < 3) {
    cityHits = [];
    return render();
  }
  // Hors ligne, pas de section Villes : la recherche de commerces, locale, continue.
  const res = await fetch(`${GEOCODER}/search/?q=${encodeURIComponent(q)}&type=municipality&autocomplete=1&limit=3`).catch(() => null);
  if (q !== $("q").value.trim()) return;
  cityHits = res?.ok ? (await res.json()).features : [];
  render();
}

function goTo(f) {
  const [lon, lat] = f.geometry.coordinates;
  $("q").value = "";
  cityHits = [];
  blocker = ZOOM_IN;
  $("q").blur();
  setSheet("half");
  moveTo({ center: [lon, lat], zoom: 15.5 });
}

function chip(label, pressed, onclick, lead = "") {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "chip";
  b.setAttribute("aria-pressed", pressed);
  b.innerHTML = `${lead}<span>${label}</span>`;
  b.onclick = onclick;
  return b;
}

function toggle(key, value) {
  state[key] = value;
  update();
}

function renderChips() {
  const moment = document.createElement("button");
  moment.type = "button";
  moment.className = `chip moment${state.moment ? " set" : ""}`;
  moment.setAttribute("popovertarget", "moment");
  moment.innerHTML = `${icon(ICONS.clock, 16)}<span>${state.moment ? momentLabel() : "Maintenant"}</span><span class="sr-only">, changer le moment</span>${icon(ICONS.down, 16)}`;
  keepFocus($("chips"), () => $("chips").replaceChildren(
    moment,
    chip("Ouvert", state.openOnly, () => toggle("openOnly", !state.openOnly)),
    chip("Favoris", state.favorites, () => toggle("favorites", !state.favorites), icon(ICONS.star, 16)),
    ...GROUPS.map((g) => chip(g.label, g.id === state.group, () => toggle("group", g.id === state.group ? "" : g.id), icon(g.icon, 16))),
  ));
}

// Rend le focus à l'élément de même rang après une réécriture de `container`, qui détruit l'élément qui l'avait.
function keepFocus(container, rewrite) {
  const controls = () => [...container.querySelectorAll("button, a, input")];
  const at = controls().indexOf(document.activeElement);
  rewrite();
  if (at >= 0) controls()[at]?.focus({ preventScroll: true });
}

const momentLabel = () => `${DAYS.find(([, d]) => d === state.moment.day)[0]} ${state.moment.time}`;

function item(s) {
  const li = document.createElement("li");
  li.innerHTML = `<button type="button" class="item ${s.st.kind}" data-id="${s.id}">
      <span class="ico">${icon(BY_GROUP[s.group].icon)}</span>
      <span class="txt">
        <span class="name">${escape(s.name)}</span>
        <span class="meta">${escape([meters(s.dist), s.label, s.street].filter(Boolean).join(" · "))}</span>
        <span class="state"><span class="dot"></span><span><b>${s.st.word}</b>${s.st.detail ? ` · ${s.st.detail}` : ""}</span></span>
      </span>
      ${s.id in favorites ? `<span class="fav">${icon(ICONS.star, 18).replace('fill="none"', 'fill="currentColor"')}<span class="sr-only">Favori</span></span>` : "<span></span>"}
    </button>`;
  li.firstChild.onclick = () => select(s.id);
  return li;
}

function section(title, count, rows) {
  const sec = document.createElement("section");
  sec.className = "sec";
  sec.innerHTML = `<h2>${title}${count === null ? "" : ` <span>${count}</span>`}</h2><ul></ul>`;
  sec.lastChild.replaceChildren(...rows);
  return sec;
}

function cityRow(f) {
  const li = document.createElement("li");
  const { city, postcode, context } = f.properties;
  li.innerHTML = `<button type="button" class="item city"><span class="ico">${icon(ICONS.pin)}</span>
    <span class="txt"><span class="name">${escape(city)}</span><span class="meta">${escape([postcode, context.split(", ")[1]].filter(Boolean).join(" · "))}</span></span><span></span></button>`;
  li.firstChild.onclick = () => goTo(f);
  return li;
}

// Commerce de la fiche ouverte : dans la zone, sinon celui gardé à l'ouverture, sinon parmi les favoris (lien partagé).
function selectedShop() {
  if (!state.selected) return null;
  const s = zone.find((x) => x.id === state.selected) ?? (chosen?.id === state.selected ? chosen : favoriteShops().find((x) => x.id === state.selected));
  if (s && !zone.includes(s)) place([s]);
  chosen = s ?? null;
  return chosen;
}

// État vide de la liste, ou null quand il y a des lignes à montrer.
function emptyFor(pool, shown) {
  if (blocker && !state.favorites) return emptyState(blocker);
  if (state.favorites && !pool.length) return emptyState({ icon: ICONS.star, title: "Aucun favori", text: "Touchez l'étoile d'une fiche pour la retrouver ici, même loin de la carte." });
  if (!pool.length) return emptyState({ icon: ICONS.search, title: "Aucun commerce connu ici", text: "Dézoomez ou cherchez une autre ville.", label: "Autour de moi", action: aroundMe });
  if (!shown.length && !cityHits.length) return emptyState({ icon: ICONS.search, title: "Aucun commerce ne correspond", text: "Essayez un autre mot ou retirez les filtres.", label: "Tout afficher", action: reset });
  return null;
}

function rows(visible, shown) {
  const out = [];
  if (visible.length > shown.length) out.push(Object.assign(document.createElement("p"), { className: "more", textContent: `Les ${MAX_ROWS} commerces les plus proches du centre sont affichés. Zoomez pour voir les autres.` }));
  // Pendant une recherche de ville, les commerces restent en une seule section, du plus proche au plus loin.
  const groups = cityHits.length ? [["Commerces", shown]] : SECTIONS.map(([kind, title]) =>
    [title, shown.filter((s) => (kind === "open" ? isOpen(s.st) : s.st.kind === kind))]);
  for (const [title, list] of groups) if (list.length) out.push(section(title, list.length, list.map(item)));
  return out;
}

function render() {
  const pool = state.favorites ? favoriteShops() : zone;
  const filters = { ...state, query: $("q").value.trim(), favoriteIds: new Set(Object.keys(favorites)) };
  const visible = pool.filter((s) => matches(s, filters));
  const picked = selectedShop();
  // La carte regroupe les pastilles et tient toute la zone ; la liste s'arrête aux plus proches du centre.
  setShops(visible, picked);
  const shown = visible.slice(0, MAX_ROWS);
  const open = pool.filter((s) => isOpen(s.st)).length;
  $("summary").innerHTML = pool.length ? `<b>${open}</b> ouvert${open > 1 ? "s" : ""} sur ${pool.length}` : "";

  const empty = blocker === LOADING ? null : emptyFor(pool, shown);
  const out = [
    ...(cityHits.length ? [section("Villes", null, cityHits.map(cityRow))] : []),
    ...(blocker === LOADING ? skeleton() : empty ? [empty] : rows(visible, shown)),
  ];
  $("results").removeAttribute("aria-busy");
  // Liste inchangée (rafraîchissement de chaque minute) : pas de réécriture, qui ferait relire la ligne active.
  const html = out.map((n) => n.outerHTML).join("");
  if (html !== lastList) keepFocus($("results"), () => $("results").replaceChildren(...out));
  lastList = html;
  const count = plural(visible.length, "résultat");
  // Écrit seulement quand il change : la région est lue par les lecteurs d'écran.
  if ($("msg").textContent !== count) $("msg").textContent = count;
  renderCard(picked);
}

function reset() {
  $("q").value = "";
  Object.assign(state, { group: "", openOnly: false, favorites: false });
  update();
}

function renderCard(s) {
  $("list").hidden = Boolean(s);
  $("card").hidden = !s;
  if (!s) {
    lastCard = "";
    return;
  }
  const html = card(s);
  // Réécrite seulement si elle change, et le focus rendu au bouton de même rang.
  if (html !== lastCard) {
    keepFocus($("card"), () => { $("card").innerHTML = html; });
    lastCard = html;
    setSheet(state.sheet);
  }
}

function card(s) {
  const days = week(s.hours, when());
  const fav = s.id in favorites;
  const actions = [
    `<button type="button" class="act primary" data-act="route">${icon(ICONS.route)}Itinéraire</button>`,
    s.phone && `<a class="act" href="tel:${s.phone.replace(/[^+\d]/g, "")}">${icon(ICONS.phone)}Appeler</a>`,
    // Saisie libre d'OSM : seuls les liens web passent, pour qu'aucune valeur « javascript: » ne devienne un lien.
    /^https?:\/\//i.test(s.website ?? "") && `<a class="act" href="${escape(s.website)}" target="_blank" rel="noopener">${icon(ICONS.globe)}Site web</a>`,
    `<button type="button" class="act" data-act="fav" aria-pressed="${fav}">${icon(ICONS.star)}Favori</button>`,
    `<button type="button" class="act" data-act="share">${icon(ICONS.share)}Partager</button>`,
  ].filter(Boolean).join("");
  const modes = [["foot", "À pied"], ["car", "En voiture"]].map(([m, label]) =>
    `<button type="button" data-mode="${m}" aria-pressed="${trip?.mode === m}">${label}</button>`).join("");
  const route = trip?.id === s.id
    ? `<div class="trip"><div class="seg" role="group" aria-label="Mode de déplacement">${modes}</div>
        <div class="trip-sum"><p role="status">${trip.text}</p><button type="button" class="link" data-act="close">Fermer</button></div></div>`
    : "";
  const table = days
    ? `<table><caption>Horaires de la semaine</caption>${days.map((d) =>
      `<tr${d.today ? ' class="today" aria-current="date"' : ""}><th scope="row">${d.name}</th><td>${d.hours}</td></tr>`).join("")}</table>`
    : `<p class="note">${s.st.word} : la fiche OpenStreetMap ne donne pas d'horaires exploitables.</p>`;
  const address = [s.street, s.city].filter(Boolean).join(", ");
  return `<div class="card">
    <div class="card-top" data-peek>
      <button type="button" class="round" data-act="back" aria-label="Retour à la liste">${icon(ICONS.back)}</button>
      <div class="${s.st.kind}"><h2 tabindex="-1">${escape(s.name)}</h2><p class="sub">${escape([s.label, s.city].filter(Boolean).join(" · "))}</p>
        <p class="state"><span class="dot"></span><span><b>${s.st.word}</b>${s.st.detail ? ` · ${s.st.detail}` : ""}</span></p></div>
    </div>
    <div class="card-rest">
      <div class="actions">${actions}</div>
      ${route}
      ${table}
      ${address ? `<p class="note">${escape(address)}</p>` : ""}
      <a class="link" href="https://www.openstreetmap.org/${s.id}" target="_blank" rel="noopener">Horaires faux ? Corriger sur OpenStreetMap</a>
    </div>
  </div>`;
}

function select(id) {
  const back = state.selected;
  if (id && !back) listScroll = $("scroll").scrollTop;
  state.selected = id;
  if (trip && trip.id !== id) closeRoute();
  if (id && state.sheet === "peek") state.sheet = "half";
  update();
  $("scroll").scrollTop = id ? 0 : listScroll;
  const s = selectedShop();
  // Décalage plutôt que `padding` : un padding passé à flyTo resterait sur la carte et déplacerait le centre des distances.
  if (s) moveTo({ center: [s.lon, s.lat], zoom: Math.max(map.getZoom(), 16), offset: [0, wide.matches ? 0 : -heights[state.sheet]() / 2] });
  if (id) $("card").querySelector("h2")?.focus({ preventScroll: true });
  // La liste a pu être retriée autour du commerce : la ligne est ramenée à l'écran plutôt que le défilement restauré seul.
  else $("results").querySelector(`[data-id="${back}"]`)?.focus();
}

// Marge du cadrage d'itinéraire, ajoutée par MapLibre à celle du panneau sur grand écran (padMap) ; sur mobile, le panneau
// à son cran d'arrivée, pas à sa hauteur en cours de transition.
function mapPadding() {
  return wide.matches ? { top: 48, bottom: 48, left: 36, right: 72 } : { top: 72, bottom: heights[state.sheet]() + 32, left: 48, right: 48 };
}

$("card").addEventListener("click", (e) => {
  const s = selectedShop();
  const act = e.target.closest("[data-act]")?.dataset.act;
  const mode = e.target.closest("[data-mode]")?.dataset.mode;
  if (act === "back") select(null);
  // Un seul calcul à la fois : la limite d'une requête par seconde du serveur est tenue.
  if ((act === "route" || mode) && !trip?.busy) showRoute(s, mode ?? trip?.mode ?? "foot");
  if (act === "close") {
    closeRoute();
    $("card").querySelector('[data-act="route"]').focus();
  }
  if (act === "share") share(s);
  if (act === "fav") {
    const { [s.id]: dropped, ...rest } = favorites;
    saveFavorites(dropped ? rest : { ...favorites, [s.id]: s.row });
    toast(dropped ? "Retiré des favoris" : "Ajouté aux favoris");
    render();
  }
});

async function share(s) {
  const url = location.href;
  if (navigator.share) {
    // Fermer la feuille de partage rejette avec AbortError : rien à signaler.
    return navigator.share({ title: s.name, url }).catch((e) => e.name === "AbortError" || toast("Partage impossible : copiez l'adresse de la page."));
  }
  await navigator.clipboard.writeText(url).then(() => toast("Lien copié"), () => toast("Copie refusée : copiez l'adresse de la page."));
}

let toastTimer;
function toast(text) {
  $("toast").textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").textContent = ""; }, 2500);
}

function closeRoute() {
  trip = null;
  eraseRoute();
  if (state.selected) render();
}

// Calcul par le serveur OSRM de FOSSGIS, gratuit sous condition : attribution affichée, une requête par seconde au plus,
// d'où un seul calcul à la fois. Une réponse arrivée après Fermer, Retour ou une autre fiche est ignorée.
async function showRoute(s, mode) {
  const run = ++routes;
  const current = () => run === routes && trip?.id === s.id;
  const set = (text, busy = false) => {
    trip = { id: s.id, mode, text, busy };
    render();
  };
  set("Recherche de votre position…", true);
  try {
    const from = await locate();
    if (!current()) return;
    showMe(from);
    set("Calcul de l'itinéraire…", true);
    const [lat, lon] = from;
    const res = await fetch(`https://routing.openstreetmap.de/routed-${mode}/route/v1/driving/${lon},${lat};${s.lon},${s.lat}?overview=full&geometries=geojson`)
      .catch(() => { throw new Error("Pas de connexion : vérifiez le réseau, puis réessayez."); });
    const data = res.ok ? await res.json() : { code: `HTTP ${res.status}` };
    if (!current()) return;
    if (data.code !== "Ok") throw new Error(`Itinéraire indisponible (${data.message ?? data.code}). Réessayez dans un instant.`);
    const { geometry, duration, distance } = data.routes[0];
    if (state.sheet === "full") setSheet("half");
    drawRoute(geometry, mapPadding());
    set(`<b>${minutes(duration)}</b> · ${meters(distance)}`);
  } catch (e) {
    if (current()) set(escape(e.message));
  }
}

function minutes(seconds) {
  const m = Math.max(1, Math.round(seconds / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
}

function meters(m) {
  if (m === undefined) return "";
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${km.format(m / 1000)} km`;
}

function escape(s) {
  const d = document.createElement("div");
  d.textContent = s;
  return d.innerHTML.replaceAll('"', "&quot;");
}

// Panneau mobile : trois hauteurs. Replié, il montre l'en-tête (recherche et résumé, ou titre de la fiche) ; le reste
// devient inerte pour que la tabulation n'atteigne rien hors de l'écran.
const heights = {
  peek: () => {
    const top = [...document.querySelectorAll("[data-peek]")].find((el) => el.offsetParent);
    return top ? top.offsetTop + top.offsetHeight + 16 : 180;
  },
  half: () => innerHeight * 0.55,
  full: () => innerHeight * 0.92,
};

function setSheet(name) {
  state.sheet = name;
  const folded = name === "peek" && !wide.matches;
  document.documentElement.style.setProperty("--h", `${heights[name]()}px`);
  for (const el of [$("below"), $("card").querySelector(".card-rest")]) el?.toggleAttribute("inert", folded);
  if (folded) $("scroll").scrollTop = 0;
  document.documentElement.classList.toggle("sheet-full", name === "full");
  $("grip").setAttribute("aria-label", name === "full" ? "Réduire le panneau" : "Agrandir le panneau");
  sync();
}

function update() {
  renderChips();
  render();
  setSheet(state.sheet);
}

function sync() {
  history.replaceState(history.state, "", writeState(state, location.hash));
}

let drag = null;
// Le clic qui suit un glissé sur la poignée ne doit pas changer de cran une seconde fois.
let dragged = false;
function startDrag(e) {
  if (wide.matches || e.target.closest("input, a, button:not(#grip)")) return;
  dragged = false;
  drag = { y: e.clientY, h: $("sheet").offsetHeight, t: e.timeStamp, v: 0, moved: false, grip: e.currentTarget === $("grip") };
  $("sheet").classList.add("dragging");
  e.currentTarget.setPointerCapture(e.pointerId);
}
function moveDrag(e) {
  if (!drag) return;
  const h = Math.min(heights.full(), Math.max(heights.peek(), drag.h + drag.y - e.clientY));
  drag.v = (drag.y - e.clientY) / Math.max(1, e.timeStamp - drag.t);
  drag.moved ||= Math.abs(drag.y - e.clientY) > 6;
  document.documentElement.style.setProperty("--h", `${h}px`);
}
function endDrag() {
  if (!drag) return;
  $("sheet").classList.remove("dragging");
  const { moved, grip } = drag;
  // Projection de 200 ms selon la vitesse moyenne du geste, puis cran le plus proche.
  const target = $("sheet").offsetHeight + drag.v * 200;
  drag = null;
  if (!moved) return;
  dragged = grip;
  setSheet(SHEETS.reduce((best, n) => (Math.abs(heights[n]() - target) < Math.abs(heights[best]() - target) ? n : best)));
}
for (const el of [$("grip"), $("sheet")]) {
  el.addEventListener("pointerdown", (e) => { if (el === $("grip") || e.target.closest(".top, .card-top")) startDrag(e); });
}
$("sheet").addEventListener("pointermove", moveDrag);
$("sheet").addEventListener("pointerup", endDrag);
$("sheet").addEventListener("pointercancel", endDrag);
$("grip").addEventListener("click", () => {
  if (!dragged) setSheet(SHEETS[(SHEETS.indexOf(state.sheet) + 1) % SHEETS.length]);
  dragged = false;
});
$("q").addEventListener("focus", () => wide.matches || setSheet("full"));
addEventListener("resize", () => setSheet(state.sheet));
// Sur grand écran, le centre de la carte (repère des distances et du tri) est celui de la partie visible à droite du panneau.
const padMap = () => map.setPadding({ top: 0, right: 0, bottom: 0, left: wide.matches ? 412 : 0 });
padMap();
wide.addEventListener("change", () => {
  padMap();
  setSheet(state.sheet);
});

// « Ouvert à… » : jour de la semaine en cours et heure.
let pickedDay = new Date().getDay();
function renderDays() {
  keepFocus($("days"), () => $("days").replaceChildren(...DAYS.map(([label, d]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.setAttribute("aria-pressed", d === pickedDay);
    b.onclick = () => { pickedDay = d; renderDays(); };
    return b;
  })));
}
$("moment").addEventListener("toggle", (e) => {
  if (e.newState !== "open") return;
  pickedDay = state.moment?.day ?? new Date().getDay();
  if (state.moment) $("at").value = state.moment.time;
  renderDays();
});
$("moment").querySelector("form").addEventListener("submit", (e) => {
  e.preventDefault();
  setMoment({ day: pickedDay, time: $("at").value });
});
$("now").onclick = () => setMoment(null);
function setMoment(moment) {
  state.moment = moment;
  $("moment").hidePopover();
  showClock();
  place(zone);
  update();
}

let typing;
$("q").addEventListener("input", () => {
  if (state.sheet === "peek" && !wide.matches) setSheet("full");
  clearTimeout(typing);
  typing = setTimeout(suggest, 200);
  render();
});
$("searchForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const anyShop = $("results").querySelector(".item:not(.city)");
  if (!anyShop && cityHits[0]) return goTo(cityHits[0]);
  $("q").blur();
  setSheet("half");
});
$("clear").onclick = () => {
  $("q").value = "";
  cityHits = [];
  render();
  $("q").focus();
};
addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || $("moment").matches(":popover-open")) return;
  if ($("q").value) $("clear").click();
  else if (state.selected) select(null);
});
// Favoris changés dans un autre onglet : relus, pour que la prochaine écriture d'ici ne les efface pas.
addEventListener("storage", (e) => {
  if (e.key !== "favoris") return;
  favorites = JSON.parse(e.newValue ?? "{}");
  render();
});
$("locate").onclick = aroundMe;
onShopClick(select);
map.on("moveend", refresh);
map.on("moveend", placeName);
map.on("load", placeName);
setInterval(refresh, 60_000);
showClock();
update();
// Les tuiles de commerces sont locales : la liste se charge sans attendre le fond de carte, qui peut être hors d'atteinte.
if (blocker === LOCATING) aroundMe();
else refresh();
