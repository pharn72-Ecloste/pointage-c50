// @ts-check
// v53 : second avis (src/avis.js), règles mesurées sur le banc le 27/12/2026.
import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeYolox, secondAvis } from "../../src/avis.js";

test("trou peut-être oublié : détection sûre (≥ 0,6) à plus de 3 mm de tout trou de l'appli, y compris des anciennes séries", () => {
  const trous = [{x: 0, y: 0}, {x: 40, y: 0}];
  const dets = [{x: 0.5, y: 0.5, c: 0.9}, {x: 40, y: 2.5, c: 0.9}, {x: 20, y: 20, c: 0.95}, {x: -30, y: 10, c: 0.55}];
  const r = secondAvis(trous, [true, false], dets);
  assert.deepEqual(r.oublis, [{x: 20, y: 20, c: 0.95}]);   // la détection à 0,55 ne suffit pas
  assert.deepEqual(r.doutes, []);
  assert.deepEqual(r.recentrer, []);
});

test("trou douteux : aucune détection, même faible (≥ 0,1), à 3 mm ; seuls les trous jugeables sont mis en doute", () => {
  const trous = [{x: 0, y: 0}, {x: 50, y: 0}, {x: -50, y: 0}, {x: 0, y: 60}];
  const dets = [{x: 1, y: 1, c: 0.12}, {x: 0, y: 60.5, c: 0.05}];
  const r = secondAvis(trous, [true, true, false, true], dets);
  assert.deepEqual(r.doutes, [1, 3]);   // 0 : vu faiblement ; 2 : posé à la main ou ancienne série ; 3 : détection sous 0,1
  assert.deepEqual(r.oublis, []);
});

test("à recentrer : un douteux et un oublié à moins de 6 mm sont le même trou mal centré (un seul cercle, pas deux)", () => {
  const trous = [{x: 0, y: 0}, {x: 30, y: 0}];
  const dets = [{x: 4.5, y: 0, c: 0.8}, {x: 30, y: 0, c: 0.9}, {x: 70, y: 0, c: 0.7}];
  const r = secondAvis(trous, [true, true], dets);
  assert.deepEqual(r.recentrer, [{i: 0, x: 4.5, y: 0, c: 0.8}]);
  assert.deepEqual(r.doutes, []);
  assert.deepEqual(r.oublis, [{x: 70, y: 0, c: 0.7}]);
});

test("sortie du modèle : confiance objet × classe, doublons retirés, centres ramenés à la taille de la photo", () => {
  // trois boîtes : deux presque superposées (on garde la plus sûre), une faible sous le seuil
  const y = [100, 100, 20, 20, 0.9, 0.9,   102, 101, 20, 20, 0.8, 0.9,   300, 50, 20, 20, 0.2, 0.3];
  const d = decodeYolox(y, 3, 0.5, 0.1);
  assert.equal(d.length, 1);
  assert.equal(d[0].x, 200); assert.equal(d[0].y, 200); assert.ok(Math.abs(d[0].c - 0.81) < 1e-9);
  assert.equal(decodeYolox(y, 3, 0.5, 0.05).length, 2);
});
