// @ts-check
// Tests unitaires de la vérification des séances importées (Restaurer, Importer un tireur) et de l'échappement HTML.
import { test } from "node:test";
import assert from "node:assert/strict";
import { esc, nettoieSeance, MAX_SERIES } from "../../src/donnees.js";

test("esc neutralise les cinq caractères spéciaux du HTML", () => {
  assert.equal(esc(`<img src="x" onerror='a'>&`), "&lt;img src=&quot;x&quot; onerror=&#39;a&#39;&gt;&amp;");
  assert.equal(esc(25), "25");
});

test("une séance enregistrée par l'appli passe sans aucun changement", () => {
  const s = { id: "l1797536028628", date: "2026-12-13", arme: "P320 X-Carry", mun: "9 mm 124 gr", pos: "Debout", calibre: "9.0|9mm",
    caliberMm: 9, distanceM: 15, v0: null, series: 3, createdAt: 1797536028628, v: 1, note: "",
    shots: [[1.2, -3.4, 0], [10.5, 22.1, 1, 9], [-40, 7, 2]] };
  assert.deepEqual(nettoieSeance(structuredClone(s)), s);
});

test("séance d'avant la v15 (sans tireur ni séries) : gardée, séries recalculées", () => {
  const r = nettoieSeance({ date: "2026-10-02", arme: "9 mm", caliberMm: 9, distanceM: 10, shots: [[0, 0, 0], [1, 1, 2]] });
  assert.ok(r);
  assert.equal(r.series, 3);
  assert.equal("tireur" in r, false);
});

test("date absente ou piégée : séance ignorée", () => {
  assert.equal(nettoieSeance({ shots: [] }), null);
  assert.equal(nettoieSeance({ date: "2026-12-01<img src=x onerror=alert(1)>", shots: [] }), null);
  assert.equal(nettoieSeance({ date: "2026-12-01" }), null);
  assert.equal(nettoieSeance(null), null);
  assert.equal(nettoieSeance("2026-12-01"), null);
});

test("coups invalides retirés, série hors limites ramenée à 0, points corrigés hors 0–10,9 ignorés", () => {
  const r = nettoieSeance({ date: "2026-12-01", shots: [[1, 2, 0], ["x", 2, 0], [1, 2, 5e8], [Infinity, 0, 0], [3, 4, 0, 42], [1e6, 0, 0], "a"] });
  assert.ok(r);
  assert.deepEqual(r.shots, [[1, 2, 0], [1, 2, 0], [3, 4, 0]]);
  assert.equal(r.series, 1);
});

test("textes coupés à 200 caractères, nombres invalides supprimés, séries plafonnées", () => {
  const r = nettoieSeance({ date: "2026-12-01", arme: "A".repeat(500), mun: 124, distanceM: "<b>25</b>", v0: NaN, series: 1e9, shots: [[0, 0, 0]] });
  assert.ok(r);
  assert.equal(r.arme?.length, 200);
  assert.equal(r.mun, "124");
  assert.equal("distanceM" in r, false);
  assert.equal("v0" in r, false);
  assert.equal(r.series, 1);
  assert.ok(MAX_SERIES >= 1000);
});

test("v48 : le fichier partagé ne garde rien qui désigne le tireur", async () => {
  const { documentPartage } = await import("../../src/donnees.js");
  const s = { date: "2026-12-24", arme: "Glock de Paul", tireur: "Paul", note: "stand de Lyon", mun: "S&B 124 gr", pos: "Deux mains debout",
    calibre: "9 mm Luger", caliberMm: 9, distanceM: 25, v0: 350, vsd: 4, clickVal: 0.1, clickUnit: "mrad", createdAt: 1798000000000, v: 1, series: 2,
    /** @type {CoupSauve[]} */ shots: [[1.2, -3.4, 0], [10.5, 22.1, 1, 9]] };
  const photos = [{ nom: "photo-01.jpg", serie: 0, coups: 1, largeur: 10, hauteur: 8, jpeg: "AA==" }, { nom: "photo-02.jpg", serie: 1, coups: 1, largeur: 10, hauteur: 8, jpeg: "AA==" }];
  const d = documentPartage(s, photos, "v48");
  assert.deepEqual(Object.keys(d).sort(), ["app", "caliberMm", "calibre", "coupsParPhoto", "date", "distanceM", "mun", "photos", "pos", "series", "shots", "type", "v", "version"]);
  assert.deepEqual(d.shots, s.shots); assert.notEqual(d.shots[0], s.shots[0]);   // copie : la séance en cours n'est pas touchée
  assert.deepEqual(d.coupsParPhoto, [1, 1]);
  assert.doesNotMatch(JSON.stringify(d), /Paul|Lyon|Glock|1798000000000/);
});

test("v49 : ecartsCoups signale « Coups » vide, trou oublié et faux trou, série par série", async () => {
  const { ecartsCoups } = await import("../../src/donnees.js");
  /** @type {CoupSauve[]} */ const shots = [[0, 0, 0], [1, 1, 0], [2, 2, 1], [3, 3, 1], [4, 4, 1], [5, 5, 2]];
  assert.deepEqual(ecartsCoups([{ serie: 0, coups: 2 }, { serie: 1, coups: 3 }, { serie: 2, coups: 1 }], shots), []);
  assert.deepEqual(ecartsCoups([{ serie: 0, coups: 0 }, { serie: 1, coups: 4 }, { serie: 2, coups: 0 }, { serie: 2, coups: 1 }], shots),
    [{ serie: 0, coups: 0, places: 2, estimes: 0 }, { serie: 1, coups: 4, places: 3, estimes: 0 }]);   // série 3 photographiée deux fois : la dernière compte
  assert.deepEqual(ecartsCoups([{ serie: 1, coups: 2 }], shots), [{ serie: 1, coups: 2, places: 3, estimes: 0 }]);
  // nombres justes, mais un coup estimé (pointillé) en série 2 : signalé
  assert.deepEqual(ecartsCoups([{ serie: 0, coups: 2 }, { serie: 1, coups: 3 }], shots, [false, false, false, true, false, false]),
    [{ serie: 1, coups: 3, places: 3, estimes: 1 }]);
});

test("v55 : « Compter dans le nuage » : horsNuage gardé s'il vaut true, retiré sinon ; absent, rien n'est ajouté", () => {
  const base = { date: "2026-12-13", arme: "P320", caliberMm: 9, distanceM: 15, series: 1, shots: [[1, 2, 0]] };
  assert.equal(nettoieSeance({ ...base, horsNuage: true })?.horsNuage, true);
  for (const v of [false, "true", 1, null]) assert.equal("horsNuage" in (nettoieSeance({ ...base, horsNuage: v }) || {}), false);
  assert.equal("horsNuage" in (nettoieSeance(structuredClone(base)) || {}), false);
});

import { armeLue } from "../../src/donnees.js";
test("v56 : date du réglage de la hausse sur une arme : gardée si AAAA-MM-JJ, retirée sinon ; absente, rien n'est ajouté", () => {
  const a = { arme: "P320", cal: "9.0", dist: 25, click: null, unit: "mrad" };
  assert.equal(armeLue({ ...a, hausse: "2026-10-28" })?.hausse, "2026-10-28");
  for (const v of ["28/10/2026", 20261028, null, "2026-10-28<script>"]) assert.equal("hausse" in (armeLue({ ...a, hausse: v }) || {}), false);
  assert.deepEqual(armeLue(structuredClone(a)), a);
});
