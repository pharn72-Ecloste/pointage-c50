// Pas encore de « // @ts-check » : le module testé n'est pas typé (lot 2 du plan de modernisation).
// Tests unitaires du calcul des points (règle du cordon ISSF) et des statistiques de groupement.
import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreOf, scoreShot, computeStats, sigmaCI } from "../../src/score.js";

test("centre : 10, mouche, décimale plafonnée à 10,9", () => {
  assert.deepEqual(scoreOf(0, 9), { pts: 10, dec: 10.9, x: true });
});

test("règle du cordon : le bord de l'ogive (9 mm) qui touche le cordon du 9 compte 9", () => {
  assert.equal(scoreOf(54.5, 9).pts, 9);    // bord à 50 mm : sur le cordon
  assert.equal(scoreOf(54.6, 9).pts, 8);    // bord à 50,1 mm : au-delà
  assert.equal(scoreOf(29.5, 9).pts, 10);   // bord à 25 mm : touche le 10
  assert.equal(scoreOf(29.6, 9).pts, 9);
});

test("le calibre compte : même centre, 10 en 9 mm, 9 en .300 BLK (7,82 mm)", () => {
  assert.equal(scoreOf(29, 9).pts, 10);
  assert.equal(scoreOf(29, 7.82).pts, 9);
});

test("hors cible : 0 point", () => {
  assert.deepEqual(scoreOf(300, 9), { pts: 0, dec: 0, x: false });
});

test("à moins de 0,4 mm d'un cordon, le calcul signale l'incertitude (near)", () => {
  const s = scoreShot({ x: 54.5, y: 0 }, 9);
  assert.ok(s.near < 0.4);
  assert.equal(s.forced, false);
  assert.ok(scoreShot({ x: 0.3, y: 0 }, 9).near >= 0.4, "pas de ≈ près du centre (v36)");
});

test("points corrigés à la main (o) : gardés, valeur automatique conservée à côté", () => {
  const s = scoreShot({ x: 54.6, y: 0, o: 9 }, 9);
  assert.equal(s.pts, 9);
  assert.equal(s.auto, 8);
  assert.equal(s.forced, true);
});

test("statistiques de deux coups : point moyen, écart-types, plus grand écart, conversion en mrad", () => {
  const st = computeStats([{ x: 0, y: 0 }, { x: 3, y: 4 }], 9, 25);
  assert.equal(st.n, 2);
  assert.equal(st.total, 20);
  assert.equal(st.mx, 1.5);
  assert.equal(st.my, 2);
  assert.equal(st.es, 5);
  assert.ok(Math.abs(/** @type {number} */ (st.sdx) - Math.sqrt(4.5)) < 1e-12);
  assert.equal(st.toMrad(25), 1);
  assert.equal(st.sdrCI, null, "pas d'intervalle sous 3 coups");
});

test("séance vide : aucun calcul de dispersion", () => {
  const st = computeStats([], 9, 25);
  assert.equal(st.n, 0);
  assert.equal(st.total, 0);
  assert.equal(st.mx, undefined);
});

test("intervalle de confiance de l'écart-type : encadre la valeur, refusé sous 2 degrés de liberté", () => {
  const ci = sigmaCI(10, 8);
  assert.ok(ci && ci[0] < 10 && ci[1] > 10);
  assert.equal(sigmaCI(10, 1), null);
});

// v43 : score honnête
import { DOUTE_MM, autreCote, fourchette } from "../../src/score.js";

test("seuil « à vérifier » : 1 mm du cordon", () => { assert.equal(DOUTE_MM, 1); });

test("autre côté du cordon : 9 près du cordon 9/10 → 10, 10 près du même cordon → 9, bornes 0–10", () => {
  assert.equal(autreCote({x: 0, y: -29.9}, 9), 10);     // bord à 25,4 mm : 9, cordon du 10 à 0,4 mm
  assert.equal(autreCote({x: 0, y: 29.0}, 9), 9);       // bord à 24,5 mm : 10
  assert.equal(autreCote({x: 254, y: 0}, 9), 0);        // bord à 249,5 mm : 1 ; de l'autre côté du dernier cordon, 0
  assert.ok(autreCote({x: 255, y: 0}, 9) >= 0);
});

test("fourchette : séance réelle du 20/11, série 2 (coup 9 compté 9, vrai 10)", () => {
  const coups = [{x: 22.82, y: 9.82}, {x: 28.27, y: -3.42}, {x: 20.81, y: -4.72}, {x: -0.16, y: -29.95}, {x: -17.37, y: -67.42}];   // positions v42
  const f = fourchette(coups, 9, 0);
  assert.equal(f.total, 47); assert.equal(f.lo, 47); assert.equal(f.hi, 48);
  assert.deepEqual(f.doutes.map(d => [d.i, d.pts, d.alt]), [[3, 9, 10]]);
});

test("fourchette : un coup corrigé à la main n'est plus à vérifier", () => {
  const f = fourchette([{x: -0.2, y: -29.9, o: 10}], 9, 0);
  assert.equal(f.total, 10); assert.equal(f.lo, 10); assert.equal(f.hi, 10); assert.equal(f.doutes.length, 0);
});

test("fourchette : chaque coup non localisé ajoute 0 à 10 points en haut", () => {
  const f = fourchette([{x: 0, y: 0}], 9, 2);
  assert.equal(f.total, 10); assert.equal(f.lo, 10); assert.equal(f.hi, 30);
});

test("fourchette : un coup loin de tout cordon ne change rien", () => {
  const f = fourchette([{x: 0, y: 40}], 9, 0);   // bord à 35,5 mm : 9, à 10,5 mm du cordon
  assert.equal(f.lo, f.hi); assert.equal(f.doutes.length, 0);
});

import { partHausse } from "../../src/score.js";
test("v56 : réglage de la hausse, mêmes mots dans l'onglet Analyse et sous le nuage", () => {
  assert.equal(partHausse(-18.5, 5, true, null), "19 mm à droite");                    // PMI à gauche : corriger vers la droite
  assert.equal(partHausse(12, 4, false, 3), "12 mm vers le bas · <b>3 clics</b>");
  assert.equal(partHausse(-2.5, 6, false, 1), "pas de correction verticale (3 mm, dans le bruit)");
  assert.equal(partHausse(8, 4, true, null), "pas de correction horizontale (8 mm, dans le bruit)");   // pile 2 erreurs-types : bruit
  assert.equal(partHausse(8, null, true, null), "8 mm à gauche");                       // trop peu de coups : pas de test
});

import { bruitJournees, studentT975 } from "../../src/score.js";
/** Journée de n coups en carré 3 × 3 autour de (mx, my), pas de 6 mm : écart-type fixe, moyenne exacte. @param {string} jour @param {number} mx @param {number} my @param {number} n */
const journee = (jour, mx, my, n) => Array.from({length: n}, (_, i) => ({p: {x: mx + ((i % 3) - 1) * 6, y: my + ((Math.floor(i / 3) % 3) - 1) * 6}, j: jour}));
/** @param {{p: {x: number, y: number}, j: string}[]} g */
const bruit = g => bruitJournees(g.map(q => q.p), g.map(q => q.j));
test("v57 : t de Student à 95 %", () => {
  assert.equal(studentT975(1), 12.706); assert.equal(studentT975(3), 3.182); assert.equal(studentT975(30), 2.042);
  assert.equal(studentT975(200), 1.96); assert.ok(Number.isNaN(studentT975(0)));
});
test("v57 : séances d'un même jour = une journée ; une seule journée, pas de seuil", () => {
  const b = bruit([...journee("2026-11-15", -39, 49, 15), ...journee("2026-11-15", -40, 48, 15)]);
  assert.deepEqual(b, {k: 1});
});
test("v57 : X-Carry 15 m (PMI de journée +12, +7, +3, +2 mm) : dans le bruit, alors que « 2 erreurs-types » corrigeait", () => {
  const b = bruit([...journee("2026-10-23", 12, 0, 27), ...journee("2026-10-30", 7, 0, 27), ...journee("2026-11-20", 3, 0, 18), ...journee("2026-12-13", 2, 0, 18)]);
  assert.ok("seuil" in b); if (!("seuil" in b)) return;
  assert.equal(b.k, 4); assert.equal(b.seuil, 3.182); assert.equal(b.mx, 6);          // moyenne des journées, pas des coups
  assert.match(partHausse(b.mx, b.seX, true, 1, b.seuil), /dans le bruit/);
  assert.doesNotMatch(partHausse(b.mx, b.seX, true, 1), /dans le bruit/);              // l'ancien seuil de 2 conseillait un clic
});
test("v57 : X-Five 25 m depuis le 06/11 (+6 mm puis +49 mm en hauteur, 3 séances le 15/11) : 2 journées, dans le bruit", () => {
  const b = bruit([...journee("2026-11-06", -20, 6, 30), ...journee("2026-11-15", -39, 49, 15), ...journee("2026-11-15", -40, 48, 15), ...journee("2026-11-15", -13, 50, 8)]);
  assert.ok("seuil" in b); if (!("seuil" in b)) return;
  assert.equal(b.k, 2); assert.equal(b.seuil, 12.706);
  assert.match(partHausse(b.mx, b.seX, true, 3, b.seuil), /dans le bruit/);
  assert.match(partHausse(b.my, b.seY, false, 3, b.seuil), /dans le bruit/);
});
test("v57 : des journées qui penchent toutes du même côté donnent un conseil", () => {
  const b = bruit(["2026-10-01", "2026-10-08", "2026-10-15", "2026-10-22", "2026-10-29"].flatMap((d, i) => journee(d, 20 + i, 0, 18)));
  assert.ok("seuil" in b); if (!("seuil" in b)) return;
  assert.equal(partHausse(b.mx, b.seX, true, null, b.seuil), "22 mm à gauche");
});
