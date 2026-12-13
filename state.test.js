import { test } from "node:test";
import assert from "node:assert/strict";
import { readState, writeState, matches, momentAt, mergeFavorites, countdown, segments, shortcuts, statusAt } from "./state.js";

test("writeState puis readState rend le même état, et garde la position de MapLibre", () => {
  const cases = [
    { group: "", openOnly: false, favorites: false, moment: null, selected: null, sheet: "peek" },
    { group: "food", openOnly: true, favorites: true, moment: { day: 0, time: "10:00" }, selected: "node/123", sheet: "full" },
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
    // Cran intermédiaire des anciens liens partagés.
    ["#p=half", { group: "", openOnly: false, favorites: false, moment: null, selected: null, sheet: "peek" }],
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

test("countdown dit la durée en minutes, puis en heures et minutes", () => {
  const cases = [[20_000, "1 min"], [25 * 60_000, "25 min"], [59.4 * 60_000, "59 min"], [60 * 60_000, "1 h 00"], [70 * 60_000, "1 h 10"]];
  for (const [ms, want] of cases) assert.equal(countdown(ms), want);
});

test("segments rend les plages en fractions de la journée, bornées à ses limites", () => {
  const day = new Date(2026, 11, 10);
  const at = (h, d = 10) => new Date(2026, 11, d, h);
  const cases = [
    [[], []],
    [[[at(6), at(12)], [at(18), at(24)]], [[0.25, 0.5], [0.75, 1]]],
    [[[at(22, 9), at(3)], [at(21), at(2, 11)]], [[0, 0.125], [0.875, 1]]],
  ];
  for (const [intervals, want] of cases) assert.deepEqual(segments(intervals, day), want);
});

test("shortcuts ne propose pas un moment déjà passé aujourd'hui", () => {
  const evening = { label: "Ce soir", day: 4, time: "20:00" };
  const sunday = { label: "Dimanche", day: 0, time: "10:00" };
  const cases = [
    [new Date(2026, 11, 10, 15, 42), [evening, { label: "Demain matin", day: 5, time: "09:00" }, sunday]], // jeudi
    [new Date(2026, 11, 10, 20, 30), [{ label: "Demain matin", day: 5, time: "09:00" }, sunday]],
    [new Date(2026, 11, 12, 15, 42), [{ label: "Ce soir", day: 6, time: "20:00" }, { label: "Demain matin", day: 0, time: "09:00" }, sunday]], // samedi
    [new Date(2026, 11, 13, 9, 0), [{ label: "Ce soir", day: 0, time: "20:00" }, { label: "Demain matin", day: 1, time: "09:00" }, sunday]], // dimanche
    [new Date(2026, 11, 13, 11, 0), [{ label: "Ce soir", day: 0, time: "20:00" }, { label: "Demain matin", day: 1, time: "09:00" }]],
  ];
  for (const [now, want] of cases) assert.deepEqual(shortcuts(now), want, now.toString());
});

test("statusAt compte en durée un changement à moins de deux heures, seulement sur l'instant présent", () => {
  const date = new Date(2026, 11, 10, 15, 42); // jeudi
  const at = (h, m = 0, d = 10) => new Date(2026, 11, d, h, m);
  const cases = [
    [true, at(19, 30), true, { kind: "open", word: "Ouvert", detail: "ferme à 19:30" }],
    [true, at(17), true, { kind: "open", word: "Ouvert", detail: "ferme dans 1 h 18" }],
    [true, at(17), false, { kind: "open", word: "Ouvert", detail: "ferme à 17:00" }],
    [true, at(16, 30), true, { kind: "soon", word: "Ferme dans 48 min", detail: "à 16:30" }],
    [true, at(16, 30), false, { kind: "soon", word: "Ferme bientôt", detail: "à 16:30" }],
    [false, at(16), true, { kind: "closed", word: "Ouvre dans 18 min", detail: "à 16:00" }],
    [false, at(16), false, { kind: "closed", word: "Fermé", detail: "ouvre à 16:00" }],
    [false, at(9, 0, 11), true, { kind: "closed", word: "Fermé", detail: "ouvre vendredi 09:00" }],
    [true, undefined, true, { kind: "open", word: "Ouvert", detail: "" }],
    [false, undefined, true, { kind: "closed", word: "Fermé", detail: "" }],
  ];
  for (const [open, next, live, want] of cases) assert.deepEqual(statusAt(open, next, date, live), want, `${open} ${next} ${live}`);
});
