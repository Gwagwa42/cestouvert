import { status, spans, week } from "./hours.js";
import { GROUPS, classify } from "./categories.js";
import { map, hadView, onShopClick, setShops, spotlight, showRoute as drawRoute, clearRoute as eraseRoute, showMe } from "./map.js";
import { readState, writeState, matches, isOpen, momentAt, mergeFavorites, shortcuts, countdown } from "./state.js";
import { icon, ICONS, escape, meters, row, hit, empty, card, SKELETON } from "./views.js";
import { wide, heights, topEdge, setSheet as showSheet, onSheet } from "./sheet.js";

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const plural = (n, word) => `${n} ${word}${n > 1 ? "s" : ""}`;
const BY_GROUP = Object.fromEntries(GROUPS.map((g) => [g.id, g]));

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
// À partir de cette largeur, la fiche s'ouvre à côté de la liste au lieu de la remplacer.
const side = matchMedia("(min-width: 1280px)");
const GEOCODER = "https://api-adresse.data.gouv.fr";
// Tuiles de commerces au zoom 14 du schéma 256 px ; MapLibre compte en tuiles de 512 px, d'où un zoom de carte 13 pour la même emprise.
const TILE_ZOOM = 14;
const MIN_ZOOM = 13;
const MAX_ROWS = 300;
const MAX_HITS = 8;
const DAY = 86_400_000;
const tiles = new Map();
const state = readState(location.hash);
let favorites = JSON.parse(localStorage.getItem("favoris") ?? "{}");
let zone = [];
// Commerces qui passent les filtres et la recherche, du plus proche au plus loin : ceux de la carte.
let visible = [];
let cityHits = [];
let trip = null;
let refreshes = 0;
let routes = 0;
// Commerce de la fiche, gardé même quand il sort de la zone affichée (itinéraire long, carte déplacée).
let chosen = null;
let emptyAction = null;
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

// État et distance au centre de la carte ; l'état n'est recalculé que si la minute ou le mode de référence a changé.
// Sur « Maintenant », un changement proche se compte en durée ; avec un moment choisi, il reste une heure.
function place(list) {
  const at = when();
  const live = !state.moment;
  const stamp = `${Math.floor(at.getTime() / 60_000)} ${live}`;
  const center = map.getCenter();
  for (const s of list) {
    if (s.stamp !== stamp) Object.assign(s, { st: status(s.hours, at, live), stamp });
    s.dist = center.distanceTo({ lng: s.lon, lat: s.lat });
  }
  return list.sort((a, b) => a.dist - b.dist);
}

// Plages du jour pour la frise : calculées pour les seuls commerces affichés, gardées tant que le jour de référence ne change pas.
function framed(s) {
  const at = when();
  const day = at.toDateString();
  if (s.day !== day) Object.assign(s, { spans: spans(s.hours, at), day });
  return s;
}

// Commerces de la zone affichée, du plus proche au plus loin du centre.
async function refresh() {
  const run = ++refreshes;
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
  // Liste retriée autour du nouveau centre : elle repart du haut, puis montre la ligne du commerce dont la fiche est à côté.
  $("list").scrollTop = 0;
  render();
  $("results").querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
}

function saveFavorites(next) {
  favorites = next;
  localStorage.setItem("favoris", JSON.stringify(favorites));
}

// En mouvement réduit, easeTo sans durée plutôt que jumpTo, qui ignorerait `offset`.
const moveTo = (options) => (calm ? map.easeTo({ ...options, duration: 0 }) : map.flyTo(options));

const favoriteShops = () => place(Object.values(favorites).map(toShop));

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
  closeSearch();
  moveTo({ center: [lon, lat], zoom: 15.5 });
}

// Rend le focus à l'élément de même rang après une réécriture de `container`, qui détruit l'élément qui l'avait.
function keepFocus(container, rewrite) {
  const controls = () => [...container.querySelectorAll("button, a, input, [tabindex]")];
  const at = controls().indexOf(document.activeElement);
  rewrite();
  if (at >= 0) controls()[at]?.focus({ preventScroll: true });
}

const LIVE = /<span class="live">.*?<\/span>/g;
const painted = new WeakMap();
// Réécrit `el` seulement si son HTML change, et dit s'il l'a fait. Quand seul le compte à rebours diffère (rafraîchissement
// de chaque minute), il est remplacé en place : une réécriture ferait relire la ligne active par les lecteurs d'écran.
function paint(el, html) {
  const old = painted.get(el) ?? "";
  if (html === old) return false;
  painted.set(el, html);
  if (html.replace(LIVE, "") !== old.replace(LIVE, "")) {
    keepFocus(el, () => { el.innerHTML = html; });
    return true;
  }
  const fresh = html.match(LIVE);
  el.querySelectorAll(".live").forEach((node, i) => { node.outerHTML = fresh[i]; });
  return false;
}

const dayName = (day) => $("day").querySelector(`[value="${day}"]`).textContent;
const sameMoment = (m) => state.moment?.day === m.day && state.moment.time === m.time;

function renderFilters() {
  const { moment, group } = state;
  $("momentLabel").textContent = moment ? shortcuts(new Date()).find(sameMoment)?.label ?? `${dayName(moment.day)} ${moment.time}` : "Maintenant";
  $("momentBtn").classList.toggle("on", Boolean(moment));
  $("openBtn").setAttribute("aria-pressed", state.openOnly);
  $("favs").setAttribute("aria-pressed", state.favorites);
  $("groupLabel").textContent = BY_GROUP[group]?.label ?? "Rayons";
  $("groupBtn").classList.toggle("on", Boolean(group));
  for (const b of $("groups").querySelectorAll("[data-group]")) b.setAttribute("aria-pressed", b.dataset.group === group);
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
function emptyFor(pool) {
  if (blocker && !state.favorites) return blocker;
  if (state.favorites && !pool.length) return { icon: ICONS.star, title: "Aucun favori", text: "Touchez l'étoile d'une fiche pour la retrouver ici, même loin de la carte.", label: "Voir tous les commerces", action: reset };
  if (!pool.length) return { icon: ICONS.search, title: "Aucun commerce connu ici", text: "Dézoomez ou cherchez une autre ville.", label: "Autour de moi", action: aroundMe };
  if (!visible.length) return { icon: ICONS.search, title: "Aucun commerce ne correspond", text: "Essayez un autre mot ou retirez les filtres.", label: "Tout afficher", action: reset };
  return null;
}

// Les ouverts d'abord, sans titre : c'est la question posée. Rend le HTML et le commerce de la première ligne.
function rows(shown) {
  const sections = [
    ["", shown.filter((s) => isOpen(s.st))],
    [state.moment ? "Fermés à ce moment" : "Fermés", shown.filter((s) => s.st.kind === "closed")],
    ["Horaires inconnus", shown.filter((s) => s.st.kind === "unknown")],
  ].filter(([, list]) => list.length);
  const html = sections.map(([title, list]) =>
    `${title ? `<h2 class="sec">${title}<span>${list.length}</span></h2>` : ""}<ul class="rows">${list.map((s) =>
      row(framed(s), { fav: s.id in favorites, current: s.id === state.selected })).join("")}</ul>`).join("");
  const more = visible.length > shown.length ? `<p class="note">Les ${MAX_ROWS} commerces les plus proches du centre sont affichés. Zoomez pour voir les autres.</p>` : "";
  return { html: more + html, first: sections[0][1][0] };
}

// « 42 ouverts sur 118 », suivi du moment choisi.
function summary(pool) {
  const open = pool.filter((s) => isOpen(s.st)).length;
  const moment = state.moment ? ` · ${dayName(state.moment.day).toLowerCase()} à ${state.moment.time}` : "";
  return pool.length ? `<b>${open}</b> ouvert${open > 1 ? "s" : ""} sur ${pool.length}${moment}` : "";
}

// Liste, état vide ou chargement. Rend le commerce de la première ligne (null sans liste) et dit si le HTML a été réécrit.
function renderList(pool) {
  const loading = blocker === LOADING;
  const blank = loading ? null : emptyFor(pool);
  const list = blank || loading ? null : rows(visible.slice(0, MAX_ROWS));
  emptyAction = blank?.action;
  $("list").classList.toggle("blank", Boolean(blank));
  if (!loading) {
    $("summary").innerHTML = summary(pool);
    $("results").removeAttribute("aria-busy");
  }
  const count = plural(visible.length, "résultat");
  // Écrit seulement quand il change : la région est lue par les lecteurs d'écran.
  if ($("msg").textContent !== count) $("msg").textContent = count;
  return { first: list?.first ?? null, rewritten: paint($("results"), blank ? empty(blank) : list?.html ?? SKELETON) };
}

function renderCard(picked, at) {
  $("card").hidden = !picked;
  return paint($("card"), picked ? card(framed(picked), { fav: picked.id in favorites, trip: trip?.id === picked.id ? trip : null, days: week(picked.hours, at) }) : "");
}

function render() {
  const pool = state.favorites ? favoriteShops() : zone;
  const at = when();
  const filters = { ...state, query: $("q").value.trim(), favoriteIds: new Set(Object.keys(favorites)) };
  visible = pool.filter((s) => matches(s, filters));
  const picked = selectedShop();
  // La carte regroupe les pastilles et tient toute la zone ; la liste s'arrête aux plus proches du centre.
  setShops(visible, picked);
  root.style.setProperty("--now", (at - new Date(at.getFullYear(), at.getMonth(), at.getDate())) / DAY);
  const { first, rewritten } = renderList(pool);
  // L'aperçu du panneau prend la hauteur de son contenu : à remesurer quand il change.
  if (renderCard(picked, at) || rewritten) showSheet(state.sheet);
  // Sur mobile, panneau replié, le premier commerce de la liste est celui que la carte met en avant.
  if (!wide.matches) spotlight(state.sheet === "peek" && !picked ? first : null);
  if (root.classList.contains("searching")) renderFound();
}

function reset() {
  $("q").value = "";
  Object.assign(state, { group: "", openOnly: false, favorites: false });
  update();
}

function draw() {
  renderFilters();
  render();
  showSheet(state.sheet);
}

function sync() {
  history.replaceState(history.state, "", writeState(state, location.hash));
}

function update() {
  $("list").scrollTop = 0;
  draw();
  sync();
}

// Marge laissée au panneau quand la carte cadre un commerce ou un itinéraire ; s'ajoute à celle de la liste sur grand écran (padMap).
function mapPadding() {
  if (wide.matches) return { top: 48, bottom: 48, left: 36 + (side.matches ? 416 : 0), right: 72 };
  return { top: topEdge() + 24, bottom: heights.peek() + 32, left: 48, right: 48 };
}

// Ouvrir une fiche ajoute une entrée d'historique : le bouton Retour la referme et la carte revient à sa vue d'avant
// (MapLibre relit sa clé `map`). D'une fiche à l'autre, l'entrée est gardée : une fiche venue d'un lien partagé n'en a pas ajouté.
function select(id) {
  const opening = !state.selected;
  Object.assign(state, { selected: id, sheet: "peek" });
  if (trip && trip.id !== id) closeRoute();
  closeSearch();
  if (opening) history.pushState({ card: true }, "", writeState(state, location.hash));
  else sync();
  draw();
  $("card").scrollTop = 0;
  const s = selectedShop();
  // Décalage plutôt que `padding` : un padding passé à flyTo resterait sur la carte et déplacerait le centre des distances.
  if (s) moveTo({ center: [s.lon, s.lat], zoom: Math.max(map.getZoom(), 16), offset: wide.matches ? [side.matches ? 208 : 0, 0] : [0, (topEdge() - heights.peek()) / 2] });
  $("card").querySelector("h2")?.focus({ preventScroll: true });
}

// Lien de l'entrée de la fiche, gardé le temps que la croix ou Échap la quitte : la carte reste où elle est.
// Le bouton Retour du navigateur, lui, la ramène à sa vue d'avant l'ouverture.
let stay = null;
function closeCard() {
  if (history.state?.card) {
    stay = location.hash;
    return history.back();
  }
  // Fiche ouverte par un lien partagé : pas d'entrée d'historique à quitter.
  history.replaceState(null, "", writeState({ ...state, selected: null }, location.hash));
  restore();
}

// Après Retour ou Suivant du navigateur : seuls la fiche et le cran sont relus dans le lien. Les filtres changés entre-temps
// restent, et sont réécrits dans l'entrée retrouvée.
function restore() {
  const left = state.selected;
  const { selected, sheet } = readState(location.hash);
  Object.assign(state, { selected, sheet });
  if (trip && trip.id !== state.selected) closeRoute();
  draw();
  // Écrit avant que MapLibre ne relise sa clé `map` (hashchange suit popstate).
  history.replaceState(history.state, "", writeState(state, stay ?? location.hash));
  stay = null;
  // La liste a pu être retriée autour du commerce : sa ligne reprend le focus. Sans défilement au cran bas du mobile :
  // faire défiler la liste y agrandit le panneau.
  if (left && !state.selected) $("results").querySelector(`[data-id="${CSS.escape(left)}"]`)?.focus({ preventScroll: !wide.matches && state.sheet === "peek" });
}
addEventListener("popstate", restore);

$("card").addEventListener("click", (e) => {
  const s = selectedShop();
  const act = e.target.closest("[data-act]")?.dataset.act;
  const mode = e.target.closest("[data-mode]")?.dataset.mode;
  if (act === "back") closeCard();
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
    // Le panneau redescend pour montrer le trajet ; la marge de cadrage se mesure sur l'aperçu qui porte le résultat.
    state.sheet = "peek";
    set(`<b>${countdown(duration * 1000)}</b> · ${meters(distance)}`);
    sync();
    drawRoute(geometry, mapPadding());
  } catch (e) {
    if (current()) set(escape(e.message));
  }
}

onSheet((name) => {
  state.sheet = name;
  showSheet(name);
  sync();
  render();
});
// Sur grand écran, le centre de la carte (repère des distances et du tri) est celui de la partie visible à droite de la liste.
const padMap = () => map.setPadding({ top: 0, right: 0, bottom: 0, left: wide.matches ? 432 : 0 });
padMap();
wide.addEventListener("change", () => {
  padMap();
  spotlight(null);
  render();
});

// Liste et carte liées : sur grand écran, la ligne survolée ou qui a le focus met sa pastille en avant.
function spot(e) {
  const id = e.type.endsWith("out") || e.type.endsWith("leave") ? null : e.target.closest(".row")?.dataset.id;
  if (wide.matches) spotlight(id && id !== state.selected ? visible.find((s) => s.id === id) : null);
}
for (const type of ["pointerover", "pointerleave", "focusin", "focusout"]) $("results").addEventListener(type, spot);
$("results").addEventListener("click", (e) => {
  const id = e.target.closest(".row")?.dataset.id;
  if (id) select(id);
  else if (e.target.closest('[data-act="empty"]')) emptyAction();
});

// Vue de recherche : les villes du géocodeur, puis les commerces de la carte qui correspondent. Elle s'ouvre au focus du
// champ et ne se ferme jamais à sa perte : un résultat doit rester touchable.
function renderFound() {
  const query = $("q").value.trim();
  const cities = cityHits.map(({ properties: p }, i) =>
    hit({ lead: icon(ICONS.pin), text: p.city, query, side: p.context.split(", ")[1] ?? p.postcode, attr: `data-city="${i}"` }));
  const shops = query ? visible.slice(0, MAX_HITS).map((s) =>
    hit({ lead: '<span class="dot"></span>', text: s.name, query, side: `${s.st.word} · ${meters(s.dist)}`, kind: s.st.kind, attr: `data-id="${s.id}"` })) : [];
  const none = query
    ? `Aucun commerce de la carte ni ville pour « ${escape(query)} ». Vérifiez l'orthographe, ou cherchez la ville d'abord.`
    : "Cherchez un commerce ou une rue de la carte affichée, ou une ville pour y aller.";
  paint($("found"), [
    cities.length ? `<h2 class="sec">Villes</h2>${cities.join("")}` : "",
    shops.length ? `<h2 class="sec">Commerces<span>${escape($("place").textContent)}</span></h2>${shops.join("")}` : "",
  ].join("") || `<p class="note">${none}</p>`);
}
// Ce que la vue de recherche recouvre sort de la tabulation : la liste et la poignée, la fiche sauf quand elle est à côté
// (1280 px et plus) et, sur mobile où la vue prend tout l'écran, la carte et ses contrôles.
function cover(on) {
  $("list").inert = $("grip").inert = on;
  $("card").inert = on && !side.matches;
  $("map").inert = on && !wide.matches;
}
function closeSearch() {
  root.classList.remove("searching");
  cover(false);
  $("q").blur();
}
$("q").addEventListener("focus", () => {
  root.classList.add("searching");
  cover(true);
  renderFound();
});
$("back").onclick = closeSearch;
addEventListener("pointerdown", (e) => e.target.closest("#searchForm, #found") || closeSearch());
$("found").addEventListener("click", (e) => {
  const { city, id } = e.target.closest(".hit")?.dataset ?? {};
  if (city) goTo(cityHits[city]);
  if (id) select(id);
});
let typing;
$("q").addEventListener("input", () => {
  clearTimeout(typing);
  typing = setTimeout(suggest, 200);
  render();
});
$("searchForm").addEventListener("submit", (e) => {
  e.preventDefault();
  if (!visible.length && cityHits[0]) return goTo(cityHits[0]);
  closeSearch();
});
$("clear").onclick = () => {
  $("q").value = "";
  cityHits = [];
  render();
  $("q").focus();
};

// Filtres : favoris, ouverts, rayon, moment.
$("favs").onclick = () => { state.favorites = !state.favorites; update(); };
$("openBtn").onclick = () => { state.openOnly = !state.openOnly; update(); };
$("cells").innerHTML = GROUPS.map((g) => `<button type="button" class="cell" data-group="${g.id}">${icon(g.icon)}${g.label}</button>`).join("");
$("groups").addEventListener("click", (e) => {
  const b = e.target.closest("[data-group]");
  if (!b) return;
  state.group = b.dataset.group === state.group ? "" : b.dataset.group;
  $("groups").hidePopover();
  update();
});
function setMoment(moment) {
  state.moment = moment;
  $("moment").hidePopover();
  place(zone);
  update();
}
// Les raccourcis dépendent de l'heure : relus à chaque ouverture.
$("moment").addEventListener("beforetoggle", (e) => {
  if (e.newState !== "open") return;
  const today = new Date().getDay();
  $("day").value = state.moment?.day ?? today;
  if (state.moment) $("at").value = state.moment.time;
  const option = (label, m) => {
    const pressed = m ? sameMoment(m) : !state.moment;
    // « ven. 09:00 » quand le libellé (« Demain matin ») ne nomme pas le jour.
    const day = !m || m.day === today || label === dayName(m.day) ? "" : `${dayName(m.day).slice(0, 3).toLowerCase()}. `;
    return `<button type="button" class="opt"${m ? ` data-day="${m.day}" data-time="${m.time}"` : ""} aria-pressed="${pressed}">${label}<span>${day}${m?.time ?? ""}${pressed ? icon(ICONS.check, 18) : ""}</span></button>`;
  };
  $("moments").innerHTML = option("Maintenant") + shortcuts(new Date()).map((m) => option(m.label, m)).join("");
});
$("moments").addEventListener("click", (e) => {
  const b = e.target.closest(".opt");
  if (b) setMoment(b.dataset.time ? { day: Number(b.dataset.day), time: b.dataset.time } : null);
});
$("moment").querySelector("form").addEventListener("submit", (e) => {
  e.preventDefault();
  setMoment({ day: Number($("day").value), time: $("at").value });
});

addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || document.querySelector(":popover-open")) return;
  if (root.classList.contains("searching")) closeSearch();
  else if ($("q").value) $("clear").click();
  else if (state.selected) closeCard();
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
update();
// Les tuiles de commerces sont locales : la liste se charge sans attendre le fond de carte, qui peut être hors d'atteinte.
if (blocker === LOCATING) aroundMe();
else refresh();
