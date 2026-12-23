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
