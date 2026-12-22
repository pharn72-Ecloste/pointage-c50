// Pas encore de « // @ts-check » : le module testé n'est pas typé (lot 2 du plan de modernisation).
// Tests unitaires du modèle de calage : conversions mm ↔ image et correction de perspective p = c0 + M·u / (1 + w·u).
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { state } from "../../src/commun.js";
import { getCal, handlesFrom, imgToMm, mmToImg } from "../../src/calage.js";

/** @param {{x: number, y: number}} a @param {{x: number, y: number}} b @param {number} tol */
const proche = (a, b, tol) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < tol, `${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);

beforeEach(() => { state.handles = null; state.persp = undefined; });

test("sans poignées, pas de calage", () => {
  assert.equal(getCal(), null);
});

test("photo de face, 5 px/mm : centre, échelle et sens de l'axe y (vers le haut)", () => {
  state.handles = handlesFrom(500, 400, [5, 0, 0, 5]);
  const cal = getCal();
  assert.ok(cal);
  assert.equal(cal.pxmm, 5);
  assert.equal(cal.cx, 500);
  assert.equal(cal.cy, 400);
  proche(mmToImg(cal, 10, 20), { x: 550, y: 300 }, 1e-9);
  proche(imgToMm(cal, 550, 300), { x: 10, y: 20 }, 1e-9);
});

test("perspective : l'aller-retour mm → image → mm est exact", () => {
  state.handles = handlesFrom(800, 600, [4.8, 0.3, -0.2, 5.1]);
  state.persp = [1.5e-4, -8e-5];
  const cal = getCal();
  assert.ok(cal);
  for (const [x, y] of [[0, 0], [100, 0], [-75, 50], [12.5, -99]]) proche(imgToMm(cal, mmToImg(cal, x, y).x, mmToImg(cal, x, y).y), { x, y }, 1e-9);
});

test("perspective : le vrai centre est décalé de M·R²·w par rapport au centre de l'ellipse du visuel (pas R²/2)", () => {
  state.handles = handlesFrom(800, 600, [5, 0, 0, 5]);
  state.persp = [1e-4, 0];
  const cal = getCal();
  assert.ok(cal);
  assert.ok(Math.abs((cal.cx - cal.chx) - 5 * 1e4 * 1e-4) < 1e-9);
  assert.equal(cal.cy, cal.chy);
});

test("poignées alignées : calage refusé plutôt qu'une division par zéro", () => {
  state.handles = handlesFrom(500, 400, [0, 0, 0, 0]);
  assert.equal(getCal(), null);
});
