// Panneau mobile à deux crans : aperçu flottant (« peek ») ou pleine hauteur sous la recherche (« full »). Sur grand écran,
// le panneau est une colonne fixe : un cran n'y change ni la hauteur ni le défilement.
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const GRIP = 24;
export const wide = matchMedia("(min-width: 960px)");
/** Bas de la barre de recherche et de filtres, en pixels depuis le haut de l'écran. */
export const topEdge = () => $("top").getBoundingClientRect().bottom;

let current = "peek";
let request = () => {};
/** `handler(cran)` est appelé quand un geste (poignée, glissé, défilement) demande un cran. */
export const onSheet = (handler) => { request = handler; };

// Aperçu : la hauteur du contenu marqué `data-fit` (fiche repliée, état vide) quand il y en a un d'affiché, sinon un
// tiers d'écran de liste. À ne mesurer qu'au cran « peek » : au cran haut, la fiche est dépliée.
export const heights = {
  peek() {
    const fit = [...$("sheet").querySelectorAll("[data-fit]")].find((el) => el.offsetParent);
    const rem = parseFloat(getComputedStyle(root).fontSize);
    return fit ? Math.min(fit.offsetHeight + GRIP, innerHeight * 0.7) : Math.min(17.5 * rem, innerHeight * 0.45);
  },
  full: () => innerHeight - topEdge() - 8,
};

/** Applique le cran `name` ; la classe précède la mesure, qui dépend de ce que le cran montre. */
export function setSheet(name) {
  current = name;
  root.classList.toggle("sheet-full", name === "full");
  root.style.setProperty("--h", `${heights[name]()}px`);
  // L'aperçu montre le haut du contenu. Sur grand écran, liste et fiche gardent leur position quand elles sont réécrites.
  if (name === "peek" && !wide.matches) for (const el of [$("list"), $("card")]) el.scrollTop = 0;
  $("grip").setAttribute("aria-label", name === "full" ? "Réduire le panneau" : "Agrandir le panneau");
}

// La feuille de style place le panneau et les popovers sous la barre du haut, dont la hauteur varie (filtres sur deux lignes).
const fit = () => {
  root.style.setProperty("--top", `${topEdge()}px`);
  setSheet(current);
};
new ResizeObserver(fit).observe($("top"));
addEventListener("resize", fit);
wide.addEventListener("change", fit);

let drag = null;
// Le clic qui suit un glissé sur la poignée ne doit pas changer de cran une seconde fois.
let dragged = false;
function startDrag(e) {
  const zone = e.currentTarget === $("grip") || e.target.closest(current === "peek" ? ".head, #card" : ".head, .f-top");
  if (wide.matches || !zone || e.target.closest("a, button:not(#grip)")) return;
  dragged = false;
  drag = { y: e.clientY, h: $("sheet").offsetHeight, t: e.timeStamp, v: 0, moved: false, grip: e.currentTarget === $("grip") };
  $("sheet").classList.add("dragging");
  e.currentTarget.setPointerCapture(e.pointerId);
}
function moveDrag(e) {
  if (!drag) return;
  const h = Math.min(heights.full(), Math.max(120, drag.h + drag.y - e.clientY));
  drag.v = (drag.y - e.clientY) / Math.max(1, e.timeStamp - drag.t);
  drag.moved ||= Math.abs(drag.y - e.clientY) > 6;
  root.style.setProperty("--h", `${h}px`);
}
function endDrag() {
  if (!drag) return;
  $("sheet").classList.remove("dragging");
  const { moved, grip } = drag;
  // Projection de 200 ms selon la vitesse moyenne du geste : au-dessus de la mi-hauteur de l'écran, cran haut.
  const target = $("sheet").offsetHeight + drag.v * 200;
  drag = null;
  // Un appui sans glissé a pu déplacer le panneau de quelques pixels : il revient à son cran.
  if (!moved) return setSheet(current);
  dragged = grip;
  request(target > innerHeight / 2 ? "full" : "peek");
}
for (const el of [$("grip"), $("sheet")]) el.addEventListener("pointerdown", startDrag);
$("sheet").addEventListener("pointermove", moveDrag);
$("sheet").addEventListener("pointerup", endDrag);
$("sheet").addEventListener("pointercancel", endDrag);
$("grip").addEventListener("click", () => {
  if (!dragged) request(current === "full" ? "peek" : "full");
  dragged = false;
});
$("collapse").onclick = () => request("peek");
// Faire défiler la liste depuis l'aperçu agrandit le panneau.
$("list").addEventListener("scroll", () => {
  if (!wide.matches && current === "peek" && $("list").scrollTop > 0) request("full");
});
// Tirer vers le bas ne réduit le panneau que si son contenu est en haut de course ; sinon le geste fait défiler.
let pull = null;
$("sheet").addEventListener("touchstart", (e) => {
  // Un glissé en cours (poignée, en-tête) décide déjà du cran.
  pull = !drag && current === "full" && e.target.closest("#list, #card")?.scrollTop <= 0 ? e.touches[0].clientY : null;
}, { passive: true });
$("sheet").addEventListener("touchend", (e) => {
  if (pull !== null && e.changedTouches[0].clientY - pull > 80) request("peek");
}, { passive: true });
