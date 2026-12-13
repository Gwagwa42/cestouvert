// Carte vectorielle : fond OpenFreeMap recoloré, commerces en pastilles regroupées, commerce choisi ou survolé en
// marqueur, tracé d'itinéraire, position de l'utilisateur.
import * as maplibregl from "https://cdn.jsdelivr.net/npm/maplibre-gl@6.22.0/dist/maplibre-gl.mjs";
import { GROUPS } from "./categories.js";

const ICONS = Object.fromEntries(GROUPS.map((g) => [g.id, g.icon]));
const KINDS = ["open", "soon", "closed", "unknown"];
const EMPTY = { type: "FeatureCollection", features: [] };
// Attribution exigée par le serveur OSRM de FOSSGIS ; affichée seulement quand la couche du tracé est visible.
const ROUTE_CREDIT = 'Itinéraire <a href="https://routing.openstreetmap.de/about.html">FOSSGIS OSRM</a>';
const STYLE = "https://tiles.openfreemap.org/styles/liberty";
// Couches du fond retirées : les commerces du fond (les pastilles de l'app sont les seuls), les aplats de quartier (de la
// teinte des bâtiments, ils les noieraient) et ce qu'une couleur ne recolore pas (image satellite, motifs, écussons,
// flèches, bâtiments en volume).
const HIDDEN = /^(poi_|landuse_(residential|hospital|school)$|natural_earth$|building-3d$|road_area_pattern$|landcover_wetland$|highway-shield|road_shield|road_one_way)/;
const GREEN = /^(landcover_(wood|grass)|landuse_(pitch|track|cemetery))$/;
// Lu avant que MapLibre n'écrive sa propre position dans le hash : sans vue dans le lien, l'app cherche la position.
export const hadView = new URLSearchParams(location.hash.slice(1)).has("map");
const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();

// Token de couleur d'une couche du fond, selon sa nature et non son nom exact : une couche ajoutée en amont suit la règle.
function tint({ id, type, "source-layer": source }) {
  if (type === "symbol") return id.startsWith("label_") ? "ink" : "muted";
  if (type === "background") return "m-land";
  if (source === "water" || source === "waterway") return "m-water";
  if (source === "park" || GREEN.test(id)) return "m-park";
  if (source === "boundary") return "muted";
  if (type === "line") return /casing|rail/.test(id) ? "m-case" : "m-road";
  return "m-block";
}

// Le style Liberty est recoloré aux tokens du thème à chaque chargement, en clair comme en sombre.
function recolor(_, style) {
  const layers = style.layers.filter((l) => !HIDDEN.test(l.id)).map((layer) => {
    const color = token(tint(layer));
    const paint = Object.fromEntries(Object.entries(layer.paint ?? {}).map(([key, value]) =>
      [key, !key.endsWith("-color") ? value : key.includes("halo") ? token("m-land") : color]));
    return { ...layer, paint };
  });
  return { ...style, layers };
}

export const map = new maplibregl.Map({
  container: "map",
  center: [2.4, 46.6],
  zoom: 5,
  hash: "map",
  attributionControl: { compact: true },
  dragRotate: false,
  pitchWithRotate: false,
});
map.touchZoomRotate.disableRotation();
// « Autour de moi » (bouton de la page) puis le zoom s'empilent au-dessus de l'attribution, en bas à droite.
map.addControl({ onAdd: () => document.getElementById("locate"), onRemove() {} }, "bottom-right");
map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
const loadStyle = () => map.setStyle(STYLE, { diff: false, transformStyle: recolor });
loadStyle();
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", loadStyle);

let shops = EMPTY;
let route = EMPTY;

// Pastille de 32 px dessinée en SVG, à l'icône du rayon. La forme porte l'état autant que la couleur : anneau plein,
// demi-pastille en coin pour « ferme bientôt », anneau pointillé pour inconnu.
function pin(group, kind) {
  const color = token(kind);
  const ring = kind === "unknown" ? ' stroke-dasharray="5 4"' : "";
  const badge = kind === "soon"
    ? `<circle cx="52" cy="12" r="10" fill="${token("pin")}"/><circle cx="52" cy="12" r="6.5" fill="${token("pin")}" stroke="${color}" stroke-width="3"/><path d="M52 5.5a6.5 6.5 0 0 0 0 13z" fill="${color}"/>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
    <circle cx="32" cy="32" r="28" fill="${token("pin")}" stroke="${color}" stroke-width="3"${ring}/>
    <svg x="18" y="18" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ICONS[group]}</svg>${badge}
  </svg>`;
}

// Signe de 12 px des commerces fermés ou sans horaires, dans une image de 24 px pour garder une cible de 24 px :
// anneau pour fermé, losange creux pour inconnu.
function dot(kind) {
  const shape = kind === "closed" ? '<circle cx="24" cy="24" r="9"' : '<rect x="15" y="15" width="18" height="18" transform="rotate(45 24 24)"';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">
    ${shape} fill="none" stroke="${token("pin")}" stroke-width="11"/>${shape} fill="${token("pin")}" stroke="${token(kind)}" stroke-width="5"/>
  </svg>`;
}

// Le fond de carte demande aussi ses propres images manquantes : seules les images « rayon-état » et « dot-état » sont dessinées ici.
map.setMissingStyleImageResolver(async (id) => {
  const [group, kind] = id.split("-");
  if (!KINDS.includes(kind) || !(group === "dot" || ICONS[group])) return;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(group === "dot" ? dot(kind) : pin(group, kind))}`;
  await img.decode();
  if (!map.hasImage(id)) map.addImage(id, img, { pixelRatio: 2 });
});

// Un changement de thème recharge le style en entier (sans diff), qui efface sources et couches de l'app : elles sont recréées à chaque chargement.
map.on("style.load", () => {
  // Chaque regroupement porte le nombre de ses commerces ouverts : c'est ce nombre que montre la bulle.
  map.addSource("shops", {
    type: "geojson", data: shops, cluster: true, clusterMaxZoom: 15, clusterRadius: 30,
    clusterProperties: { open: ["+", ["match", ["get", "kind"], ["open", "soon"], 1, 0]] },
  });
  const openColor = ["case", [">", ["get", "open"], 0], token("open"), token("muted")];
  map.addSource("route", { type: "geojson", data: route, attribution: ROUTE_CREDIT });
  const routeVisible = route.features.length ? "visible" : "none";
  map.addLayer({ id: "route-case", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round", visibility: routeVisible }, paint: { "line-color": token("pin"), "line-width": 10 } });
  map.addLayer({ id: "route", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round", visibility: routeVisible }, paint: { "line-color": token("accent"), "line-width": 6 } });
  map.addLayer({
    id: "clusters", type: "circle", source: "shops", filter: ["has", "point_count"],
    paint: {
      "circle-color": token("pin"), "circle-stroke-color": openColor, "circle-stroke-width": 2,
      "circle-radius": ["step", ["get", "point_count"], 15, 10, 18, 50, 22],
    },
  });
  map.addLayer({
    id: "cluster-count", type: "symbol", source: "shops", filter: ["has", "point_count"],
    layout: { "text-field": ["to-string", ["get", "open"]], "text-font": ["Noto Sans Bold"], "text-size": 13, "text-overlap": "always" },
    paint: { "text-color": openColor },
  });
  const pastille = ["concat", ["get", "group"], "-", ["get", "kind"]];
  map.addLayer({
    id: "shops", type: "symbol", source: "shops", filter: ["!", ["has", "point_count"]],
    layout: {
      // Avant le zoom 17, les commerces fermés ou sans horaires ne sont qu'un signe : les ouverts ressortent.
      "icon-image": ["step", ["zoom"], ["match", ["get", "kind"], ["open", "soon"], pastille, ["concat", "dot-", ["get", "kind"]]], 17, pastille],
      "icon-overlap": "always",
      "symbol-sort-key": ["match", ["get", "kind"], ["open", "soon"], 2, 1],
      "text-field": ["step", ["zoom"], "", 16, ["get", "name"]],
      "text-font": ["Noto Sans Bold"], "text-size": 12, "text-anchor": "top", "text-offset": [0, 1.3], "text-optional": true,
    },
    paint: { "text-color": token("ink"), "text-halo-color": token("m-land"), "text-halo-width": 1.5 },
  });
});

for (const layer of ["shops", "clusters"]) {
  map.on("mouseenter", layer, () => { map.getCanvas().style.cursor = "pointer"; });
  map.on("mouseleave", layer, () => { map.getCanvas().style.cursor = ""; });
}
map.on("click", "clusters", async (e) => {
  const [feature] = e.features;
  const zoom = await map.getSource("shops").getClusterExpansionZoom(feature.properties.cluster_id);
  map.easeTo({ center: feature.geometry.coordinates, zoom });
});

/** Appelle `onPick(id)` au clic sur la pastille d'un commerce. */
export function onShopClick(onPick) {
  map.on("click", "shops", (e) => onPick(e.features[0].properties.id));
}

const collection = (list) => ({
  type: "FeatureCollection",
  features: list.map((s) => ({
    type: "Feature",
    geometry: { type: "Point", coordinates: [s.lon, s.lat] },
    properties: { id: s.id, name: s.name, group: s.group, kind: s.st.kind },
  })),
});

// Marqueur HTML d'un commerce mis en avant : la pastille agrandie et son nom, hors regroupement, animés par la feuille de style.
const marker = (className) => new maplibregl.Marker({ element: Object.assign(document.createElement("div"), { className }) });
const chosen = marker("pin sel");
const spotted = marker("pin");
function put(mark, shop) {
  // Reposé seulement si le commerce, son état ou le thème change : chaque pose rejoue l'animation d'apparition.
  const key = shop && `${shop.id} ${shop.st.kind} ${token("pin")}`;
  if (mark.key === key) return;
  mark.key = key;
  if (!shop) return mark.remove();
  mark.getElement().innerHTML = `${pin(shop.group, shop.st.kind)}<span></span>`;
  mark.getElement().lastChild.textContent = shop.name;
  mark.setLngLat([shop.lon, shop.lat]).addTo(map);
}

/** Remplace les commerces affichés ; `selected` (commerce ou null) passe en marqueur agrandi et nommé. */
export function setShops(list, selected) {
  shops = collection(list.filter((s) => s.id !== selected?.id));
  map.getSource("shops")?.setData(shops);
  put(chosen, selected);
}

/** Met en avant `shop` (ligne survolée ou en tête de liste), ou plus aucun commerce si null. */
export const spotlight = (shop) => put(spotted, shop);

/** Trace `geometry` (GeoJSON LineString) et cadre la carte dessus ; `padding` réserve la place du panneau. */
export function showRoute(geometry, padding) {
  route = { type: "FeatureCollection", features: [{ type: "Feature", geometry, properties: {} }] };
  setRouteVisible("visible");
  const bounds = geometry.coordinates.reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds(geometry.coordinates[0], geometry.coordinates[0]));
  map.fitBounds(bounds, { padding, maxZoom: 17 });
}

export function clearRoute() {
  route = EMPTY;
  setRouteVisible("none");
}

function setRouteVisible(visibility) {
  map.getSource("route")?.setData(route);
  for (const id of ["route-case", "route"]) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", visibility);
}

const meEl = Object.assign(document.createElement("div"), { className: "me", title: "Vous êtes ici" });
const me = new maplibregl.Marker({ element: meEl });

/** Place le point « Vous êtes ici » en [lat, lon]. */
export function showMe([lat, lon]) {
  me.setLngLat([lon, lat]).addTo(map);
}
