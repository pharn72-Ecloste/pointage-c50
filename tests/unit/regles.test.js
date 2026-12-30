// @ts-check
// Règles du dépôt vérifiées à chaque test : liste hors ligne complète, aucune échappatoire au typage.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const RACINE = join(import.meta.dirname, "..", "..");
const lire = (/** @type {string} */ f) => readFileSync(join(RACINE, f), "utf8");
const modules = readdirSync(join(RACINE, "src")).filter(f => f.endsWith(".js")).sort();

test("chaque module de src/ est dans la liste hors ligne de sw.js (sinon l'appli ne démarre pas au stand)", () => {
  const sw = lire("sw.js"), liste = sw.match(/const MODULES = \[([^\]]*)\]/);
  assert.ok(liste && liste[1], "liste MODULES introuvable dans sw.js");
  const dansSw = [...liste[1].matchAll(/"([\w-]+)"/g)].map(m => `${m[1]}.js`).sort();
  assert.deepEqual(dansSw, modules);
});

test("index.html charge l'appli par src/main.js en module", () => {
  assert.match(lire("index.html"), /<script type="module" src="src\/main\.js"><\/script>/);
});

test("v48 : la page déclare ses thèmes clair et sombre (sinon le mode sombre de Samsung Internet la recolore)", () => {
  const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
  assert.match(html, /<meta name="color-scheme" content="light dark">/);
});

test("v47 : pas de viewport-fit=cover (sinon Android dessine la page sous ses barres du haut et du bas)", () => {
  const m = lire("index.html").match(/<meta name="viewport" content="([^"]*)">/);
  assert.ok(m && m[1]);
  assert.doesNotMatch(m[1], /viewport-fit\s*=\s*cover/);
});

test("v47 : les <div> de index.html sont équilibrés (un </div> en trop sortait des onglets de la page)", () => {
  const corps = lire("index.html").replace(/<script[\s\S]*?<\/script>|<!--[\s\S]*?-->/g, "");
  let p = 0, min = 0;
  for (const m of corps.matchAll(/<(\/?)div\b/g)) { p += m[1] ? -1 : 1; min = Math.min(min, p); }
  assert.equal(min, 0); assert.equal(p, 0);
});

test("même numéro de version dans l'appli et dans le nom du cache", () => {
  const v = lire("src/historique.js").match(/sur cet appareil · v(\d+)/), c = lire("sw.js").match(/pointage-c50-v(\d+)/);
  assert.ok(v && c);
  assert.equal(v[1], c[1]);
});

test("aucune échappatoire au typage (@ts-ignore, @ts-nocheck, @ts-expect-error, type any)", () => {
  const fichiers = [...modules.map(f => `src/${f}`), ...readdirSync(join(RACINE, "tests")).filter(f => /\.c?js$/.test(f)).map(f => `tests/${f}`), "outils/elements.cjs",
    ...readdirSync(join(RACINE, "tests", "unit")).map(f => `tests/unit/${f}`)];
  for (const f of fichiers.filter(f => f !== "tests/unit/regles.test.js")) {   // ce fichier contient les motifs cherchés
    const s = lire(f);
    assert.doesNotMatch(s, /@ts-(ignore|nocheck|expect-error)/, f);
    assert.doesNotMatch(s, /\{\s*(any|\*)\s*\}|<any>|\bas any\b/, f);
  }
});

test("types/elements.d.ts à jour avec les id de index.html (sinon : node outils/elements.cjs)", () => {
  const r = spawnSync(process.execPath, [join(RACINE, "outils", "elements.cjs"), "--verifier"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr || r.stdout);
});

test("les dix modules typés le restent (lot 2)", () => {
  for (const f of ["commun", "score", "calage", "detection", "series", "interface", "donnees", "historique", "longue-vue", "main"]) assert.match(lire(`src/${f}.js`), /^\/\/ @ts-check\n/, f);
});

test("v48 : outils/partage.cjs refuse un fichier piégé ou abîmé sans rien écrire hors du dossier prévu", async () => {
  const { mkdtempSync, writeFileSync, existsSync, readdirSync: lister } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const base = mkdtempSync(join(tmpdir(), "c50-partage-")), sortie = join(base, "a", "b");
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString("base64");
  const bon = { app: "pointage-c50", type: "partage", v: 1, version: "v48", date: "2026-12-24", calibre: "9 mm", caliberMm: 9, distanceM: 25,
    mun: "", pos: "", series: 1, coupsParPhoto: [1], shots: [[1, 2, 0]], photos: [{ nom: "photo-01.jpg", serie: 0, coups: 1, largeur: 1, hauteur: 1, jpeg }] };
  /** @param {unknown} doc @param {string} [brut] */
  const lance = (doc, brut) => { const f = join(base, "recu.txt"); writeFileSync(f, brut ?? JSON.stringify(doc));
    return spawnSync(process.execPath, [join(RACINE, "outils", "partage.cjs"), f, sortie], { encoding: "utf8" }); };
  const pieges = [{ ...bon, date: "../../x" }, { ...bon, photos: [{ ...bon.photos[0], serie: "../../y" }] }, { ...bon, photos: [{ ...bon.photos[0], serie: 5 }] },
    { ...bon, shots: [[1, "a", 0]] }, { ...bon, photos: [{ ...bon.photos[0], jpeg: "AAAA" }] }, { ...bon, photos: undefined }];
  for (const p of pieges) {
    const r = lance(p);
    assert.equal(r.status, 1, r.stderr); assert.match(r.stderr, /Fichier refusé/); assert.doesNotMatch(r.stderr, /at .*\.cjs/);
  }
  const abime = lance(null, '{"app":"pointage-c50", "type": "partage", "date": "2026-');
  assert.equal(abime.status, 1); assert.match(abime.stderr, /Fichier refusé : illisible/);
  assert.equal(existsSync(sortie), false);
  assert.deepEqual(lister(base).sort(), ["recu.txt"]);
  const r = lance(bon);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(lister(sortie).sort(), ["2026-12-24_serie1.jpg", "verite-2026-12-24.json"]);
});

test("liste des calibres : chaque valeur et chaque nom sont uniques (le nom est gardé dans la séance), .38 Special à 9,07 mm (v62)", () => {
  const sel = lire("index.html").match(/<select id="fCal">([\s\S]*?)<\/select>/);
  assert.ok(sel && sel[1], "liste fCal introuvable");
  const opts = [...sel[1].matchAll(/<option value="([^"]+)"[^>]*>([^<]+)<\/option>/g)].map(m => ({v: m[1], nom: (m[2] ?? "").split(" · ")[0]}));
  assert.equal(new Set(opts.map(o => o.v)).size, opts.length);
  assert.equal(new Set(opts.map(o => o.nom)).size, opts.length);
  const s38 = opts.find(o => o.nom === ".38 Special");
  assert.ok(s38, ".38 Special absent");
  assert.equal(parseFloat(s38.v), 9.07);
  assert.ok(opts.some(o => o.v === "9.0"), "le 9 mm doit garder sa valeur, lue par les séances enregistrées");
});
