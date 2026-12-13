// Carte vectorielle : fond OpenFreeMap, commerces en pastilles regroupées, tracé d'itinéraire, position de l'utilisateur.
import * as maplibregl from "https://cdn.jsdelivr.net/npm/maplibre-gl@6.22.0/dist/maplibre-gl.mjs";
import { GROUPS } from "./categories.js";

const ICONS = Object.fromEntries(GROUPS.map((g) => [g.id, g.icon]));
const KINDS = ["open", "soon", "closed", "unknown"];
const EMPTY = { type: "FeatureCollection", features: [] };
// Attribution exigée par le serveur OSRM de FOSSGIS ; affichée seulement quand la couche du tracé est visible.
const ROUTE_CREDIT = 'Itinéraire <a href="https://routing.openstreetmap.de/about.html">FOSSGIS OSRM</a>';
const dark = matchMedia("(prefers-color-scheme: dark)");
const styleUrl = () => `https://tiles.openfreemap.org/styles/${dark.matches ? "dark" : "positron"}`;
// Lu avant que MapLibre n'écrive sa propre position dans le hash : sans vue dans le lien, l'app cherche la position.
export const hadView = new URLSearchParams(location.hash.slice(1)).has("map");
const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();

export const map = new maplibregl.Map({
  container: "map",
  style: styleUrl(),
  center: [2.4, 46.6],
  zoom: 5,
  hash: "map",
  attributionControl: { compact: true },
  dragRotate: false,
  pitchWithRotate: false,
});
map.touchZoomRotate.disableRotation();
map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
dark.addEventListener("change", () => map.setStyle(styleUrl(), { diff: false }));

let shops = EMPTY;
let picked = EMPTY;
let route = EMPTY;

// Pastille de 32 px dessinée en SVG : fond de la couleur d'état pour ouvert et bientôt fermé, anneau seul pour fermé,
// anneau pointillé pour inconnu ; la forme porte l'état autant que la couleur.
function pin(group, kind) {
  const color = token(kind);
  const filled = kind === "open" || kind === "soon";
  const ring = kind === "unknown" ? ' stroke-dasharray="5 4"' : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
    <circle cx="32" cy="32" r="27" fill="${filled ? color : token("surface")}" stroke="${filled ? token("surface") : color}" stroke-width="4"${ring}/>
    <svg x="18" y="18" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="${filled ? token("on-status") : color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ICONS[group]}</svg>
  </svg>`;
}

// Le fond de carte demande aussi ses propres images manquantes : seules les pastilles « rayon-état » sont dessinées ici.
map.setMissingStyleImageResolver(async (id) => {
  const [group, kind] = id.split("-");
  if (!ICONS[group] || !KINDS.includes(kind)) return;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(pin(group, kind))}`;
  await img.decode();
  if (!map.hasImage(id)) map.addImage(id, img, { pixelRatio: 2 });
});

// Un changement de thème recharge le style en entier (sans diff), qui efface sources et couches de l'app : elles sont recréées à chaque chargement.
map.on("style.load", () => {
  map.addSource("shops", { type: "geojson", data: shops, cluster: true, clusterMaxZoom: 15, clusterRadius: 30 });
  // Le commerce sélectionné a sa propre source, hors regroupement, pour rester visible quel que soit le zoom.
  map.addSource("picked", { type: "geojson", data: picked });
  map.addSource("route", { type: "geojson", data: route, attribution: ROUTE_CREDIT });
  const routeVisible = route.features.length ? "visible" : "none";
  map.addLayer({ id: "route-case", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round", visibility: routeVisible }, paint: { "line-color": token("surface"), "line-width": 10 } });
  map.addLayer({ id: "route", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round", visibility: routeVisible }, paint: { "line-color": token("accent"), "line-width": 6 } });
  map.addLayer({
    id: "clusters", type: "circle", source: "shops", filter: ["has", "point_count"],
    paint: {
      "circle-color": token("surface"), "circle-stroke-color": token("muted"), "circle-stroke-width": 1.5,
      "circle-radius": ["step", ["get", "point_count"], 15, 10, 18, 50, 22],
    },
  });
  map.addLayer({
    id: "cluster-count", type: "symbol", source: "shops", filter: ["has", "point_count"],
    layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Bold"], "text-size": 13, "text-overlap": "always" },
    paint: { "text-color": token("ink") },
  });
  const pins = (size, minLabelZoom) => ({
    type: "symbol",
    layout: {
      "icon-image": ["concat", ["get", "group"], "-", ["get", "kind"]],
      "icon-size": size,
      "icon-overlap": "always",
      "text-field": ["step", ["zoom"], "", minLabelZoom, ["get", "name"]],
      "text-font": ["Noto Sans Bold"], "text-size": 12, "text-anchor": "top", "text-offset": [0, 1.3 * size], "text-optional": true,
    },
    paint: { "text-color": token("ink"), "text-halo-color": token("bg"), "text-halo-width": 1.5 },
  });
  map.addLayer({ id: "shops", source: "shops", filter: ["!", ["has", "point_count"]], ...pins(1, 16) });
  map.addLayer({ id: "picked", source: "picked", ...pins(1.4, 0) });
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

/** Remplace les commerces affichés ; `selected` (commerce ou null) est grossi, nommé et jamais regroupé. */
export function setShops(list, selected) {
  shops = collection(list.filter((s) => s.id !== selected?.id));
  picked = collection(selected ? [selected] : []);
  map.getSource("shops")?.setData(shops);
  map.getSource("picked")?.setData(picked);
}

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
