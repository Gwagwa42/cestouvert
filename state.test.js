import { test } from "node:test";
import assert from "node:assert/strict";
import { readState, writeState, matches, momentAt, mergeFavorites } from "./state.js";

test("writeState puis readState rend le même état, et garde la position de MapLibre", () => {
  const cases = [
    { group: "", openOnly: false, favorites: false, moment: null, selected: null, sheet: "peek" },
    { group: "food", openOnly: true, favorites: true, moment: { day: 0, time: "10:00" }, selected: "node/123", sheet: "half" },
  ];
  for (const state of cases) {
    const hash = writeState(state, "#map=15/48.7712/5.1601");
    assert.ok(hash.startsWith("#map=15/48.7712/5.1601"));
    assert.deepEqual(readState(hash), state);
  }
});

test("readState ignore les valeurs invalides", () => {
  const cases = [
    ["", { group: "", openOnly: false, favorites: false, moment: null, selected: null, sheet: "peek" }],
    ["#map=3/1/2&t=9-99:00&p=huge&o=oui&r=inconnu", { group: "", openOnly: false, favorites: false, moment: null, selected: null, sheet: "peek" }],
  ];
  for (const [hash, want] of cases) assert.deepEqual(readState(hash), want);
});

test("matches combine rayon, ouverture, favoris et texte sans accents", () => {
  const shop = { id: "n1", name: "Boulangerie Ange", label: "Boulangerie", groupLabel: "Alimentation", street: "Rue Rousseau", group: "food", st: { kind: "soon" } };
  const base = { group: "", openOnly: false, favorites: false, query: "", favoriteIds: new Set() };
  const cases = [
    [{}, true],
    [{ group: "food" }, true],
    [{ group: "health" }, false],
    [{ openOnly: true }, true],
    [{ favorites: true }, false],
    [{ favorites: true, favoriteIds: new Set(["n1"]) }, true],
    [{ query: "alimentation" }, true],
    [{ query: "rousséau" }, true],
    [{ query: "pharmacie" }, false],
  ];
  for (const [over, want] of cases) assert.equal(matches(shop, { ...base, ...over }), want, JSON.stringify([...Object.entries(over)]));
  assert.equal(matches({ ...shop, st: { kind: "closed" } }, { ...base, openOnly: true }), false);
});

test("momentAt donne la prochaine occurrence du jour et de l'heure, aujourd'hui compris", () => {
  const saturday = new Date(2026, 11, 12, 15, 42); // samedi
  const cases = [
    [{ day: 0, time: "10:00" }, new Date(2026, 11, 13, 10, 0)],
    [{ day: 6, time: "18:00" }, new Date(2026, 11, 12, 18, 0)],
    [{ day: 6, time: "09:00" }, new Date(2026, 11, 12, 9, 0)],
    [{ day: 1, time: "08:30" }, new Date(2026, 11, 14, 8, 30)],
  ];
  for (const [moment, want] of cases) assert.deepEqual(momentAt(moment, saturday), want);
});

test("mergeFavorites remplace la ligne stockée par celle de la tuile, sans ajouter d'inconnus", () => {
  const stored = { "node/1": [1, 2, "node/1", "Ancien nom"], "node/2": [3, 4, "node/2", "Autre"] };
  const rows = [[1, 2, "node/1", "Nouveau nom"], [5, 6, "node/9", "Pas favori"]];
  assert.deepEqual(mergeFavorites(stored, rows), { "node/1": rows[0], "node/2": stored["node/2"] });
});
