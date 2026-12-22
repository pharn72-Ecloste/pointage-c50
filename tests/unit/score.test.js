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
