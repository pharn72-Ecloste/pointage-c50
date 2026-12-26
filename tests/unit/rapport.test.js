// @ts-check
// v52 : R50 / R90 et rapport PDF d'une page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeStats, rayons } from "../../src/score.js";
import { lignes, pdfTexte, rapportPdf } from "../../src/rapport.js";

test("R50 et R90 : plus petit cercle centré sur le PMI qui contient 50 % et 90 % des coups", () => {
  // 10 coups sur l'axe x, PMI en 0 : distances 1 à 10 (par paires symétriques)
  const pts = [1, 2, 3, 4, 5].flatMap(d => [{x: d, y: 0}, {x: -d, y: 0}]);
  const r = rayons(pts, 0, 0);
  assert.equal(r.r50, 3);   // 5e plus petite distance : 1,1,2,2,3
  assert.equal(r.r90, 5);   // 9e : …,5
  const st = computeStats(pts, 9, 25);
  assert.equal(st.r50, 3); assert.equal(st.r90, 5);
});
test("R90 sous 10 coups : rayon du coup le plus éloigné ; rien sous 2 coups", () => {
  const pts = [{x: 0, y: 0}, {x: 10, y: 0}, {x: 0, y: 20}, {x: -4, y: -5}, {x: 3, y: 1}];
  const st = computeStats(pts, 9, 25), mx = st.mx ?? NaN, my = st.my ?? NaN;
  const d = pts.map(p => Math.hypot(p.x - mx, p.y - my)).sort((a, b) => a - b);
  assert.equal(st.r90, d[4]); assert.equal(st.r50, d[2]);
  assert.equal(computeStats([{x: 1, y: 1}], 9, 25).r50, undefined);
});
test("texte PDF : accents en WinAnsi, parenthèses échappées, caractère inconnu remplacé", () => {
  assert.equal(pdfTexte("Série (é)"), "S\xE9rie \\(\xE9\\)");
  assert.equal(pdfTexte("–"), "\x96");
  assert.equal(pdfTexte("漢"), "?");
  assert.deepEqual(lignes("un deux trois quatre", 9), ["un deux", "trois", "quatre"]);
});
test("rapport PDF : une page, structure et table xref justes, texte présent", () => {
  const s = {date: "2026-10-02", caliberMm: 9, distanceM: 10, arme: "P320 (essai)", calibre: "9 mm", series: 3, note: "vent léger",
    shots: /** @type {CoupSauve[]} */ ([[0, 0, 0], [10, 5, 0], [-30, 20, 1, 8], [52, 1, 1], [5, -60, 2], [1, 2, 2]])};
  const b = rapportPdf(s, {tireur: "Théo", version: "v52", nonLoc: 1, genereLe: new Date(2026, 11, 26)});
  const t = Buffer.from(b).toString("latin1");
  assert.ok(t.startsWith("%PDF-1.4"));
  assert.ok(t.trimEnd().endsWith("%%EOF"));
  assert.equal((t.match(/\/Type \/Page\b/g) || []).length, 1);
  // chaque entrée de la table xref pointe sur le début de son objet
  const xref = Number(/startxref\n(\d+)/.exec(t)?.[1]);
  assert.ok(t.slice(xref).startsWith("xref"));
  const offs = [...t.slice(xref).matchAll(/(\d{10}) 00000 n /g)].map(m => Number(m[1]));
  assert.equal(offs.length, 7);
  offs.forEach((o, i) => assert.ok(t.slice(o).startsWith(`${i + 1} 0 obj`), `objet ${i + 1}`));
  // longueur du flux de contenu exacte
  const m = /<< \/Length (\d+) >>\nstream\n/.exec(t); assert.ok(m);
  const debut = (m.index ?? 0) + m[0].length, L = Number(m[1]);
  assert.equal(t.slice(debut + L, debut + L + 10), "\nendstream");
  assert.ok(t.includes("Th\xE9o") && t.includes("P320 \\(essai\\)") && t.includes("vent l\xE9ger") && t.includes("02/10/2026"));
  assert.ok(t.includes("R50") && t.includes("R90"));
  // une séance de 120 coups en 30 séries tient sur une page (listes coupées et annoncées)
  const gros = {date: "2026-11-06", caliberMm: 9, distanceM: 25, series: 30,
    shots: /** @type {CoupSauve[]} */ (Array.from({length: 120}, (_, i) => [Math.cos(i)*40, Math.sin(i*1.3)*40, i % 30]))};
  const t2 = Buffer.from(rapportPdf(gros)).toString("latin1");
  assert.equal((t2.match(/\/Type \/Page\b/g) || []).length, 1);
  // aucun texte écrit sous le bas de la page (y PDF < 30 pt)
  const ys = [...t2.matchAll(/ ([\d.]+) ([\d.]+) Td/g)].map(x => Number(x[2]));
  assert.ok(Math.min(...ys) >= 30, "texte trop bas : " + Math.min(...ys));
});
