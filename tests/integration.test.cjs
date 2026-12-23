// @ts-check
// Tests d'intégration dans un vrai navigateur (Chromium par Playwright), sur l'appli servie en http comme sur GitHub Pages :
// démarrage des modules, fonctionnement hors ligne, page d'erreur du serveur, fichier piégé, restauration d'une sauvegarde.
// Lancement : npm run test:integration (variable PW_CHROMIUM pour un autre Chromium, comme le banc).
"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { chromium } = require("playwright");
const { demarrer } = require("./serveur.cjs");

const RACINE = path.join(__dirname, "..");
const VERSION = (fs.readFileSync(path.join(RACINE, "sw.js"), "utf8").match(/pointage-c50-(v\d+)/) || [])[1] || "";
const PRET_MS = 20000;

/** @type {import("playwright").Browser} */ let navigateur;
/** @type {{ url: string, fermer: () => Promise<void> }} */ let serveur;
/** @type {string | null} code d'erreur imposé par le test à la page de l'appli (null : fichiers servis normalement) */
let erreurPage = null;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "c50-integration-"));

before(async () => {
  navigateur = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  serveur = await demarrer(RACINE, {
    intercepte: chemin => (erreurPage && (chemin === "/" || chemin === "/index.html")
      ? { status: Number(erreurPage), corps: `<h1>ERREUR ${erreurPage}</h1>` } : null),
  });
});
after(async () => {
  await navigateur?.close();
  await serveur?.fermer();
  fs.rmSync(TMP, { recursive: true, force: true });
});

/** Ouvre l'appli dans un contexte neuf ; relève les erreurs JavaScript de la page. */
async function ouvrir() {
  const contexte = await navigateur.newContext();
  const page = await contexte.newPage();
  /** @type {string[]} */ const erreurs = [];
  page.on("pageerror", e => erreurs.push(e.message));
  await page.goto(serveur.url);
  await appliPrete(page);
  return { contexte, page, erreurs };
}
/** @param {import("playwright").Page} page */
async function appliPrete(page) {
  await page.waitForFunction(() => {
    const w = /** @type {Window & { __c50?: { state: { img: unknown } } }} */ (window);
    return !!(w.__c50 && w.__c50.state.img);
  }, null, { timeout: PRET_MS });
}
/** Attend que le service worker contrôle la page (cache hors ligne rempli). @param {import("playwright").Page} page */
async function swActif(page) {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: PRET_MS });
}
/** @param {import("playwright").Page} page */
const texte = page => page.evaluate(() => document.body.innerText);

test("l'appli démarre en modules, sans erreur, avec le bon numéro de version", async () => {
  const { contexte, page, erreurs } = await ouvrir();
  assert.match(await texte(page), new RegExp(`Données enregistrées sur cet appareil · ${VERSION}`));
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("hors ligne : l'appli redémarre entièrement depuis le cache (page et tous les modules)", async () => {
  const { contexte, page, erreurs } = await ouvrir();
  await swActif(page);
  await page.reload();
  await appliPrete(page);
  await contexte.setOffline(true);
  await page.reload();
  await appliPrete(page);
  assert.match(await texte(page), new RegExp(VERSION));
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("erreur 503 de GitHub Pages : la copie hors ligne s'affiche, pas la page d'erreur", async () => {
  const { contexte, page, erreurs } = await ouvrir();
  await swActif(page);
  await page.reload();
  await appliPrete(page);
  erreurPage = "503";
  try {
    await page.reload();
    await appliPrete(page);
    assert.doesNotMatch(await texte(page), /ERREUR 503/);
  } finally { erreurPage = null; }
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("fichier piégé dans « Restaurer » : aucun code exécuté, séance à date piégée ignorée", async () => {
  const { contexte, page, erreurs } = await ouvrir();
  const piege = `<img src=x onerror="window.__pwn=(window.__pwn||0)+1">`;
  const f = path.join(TMP, "piege.json");
  fs.writeFileSync(f, JSON.stringify({ app: "pointage-c50", v: 1, sessions: [
    { id: "x1", date: `2026-12-01${piege}`, arme: "A", caliberMm: 9, distanceM: 25, shots: [[1, 1, 0]] },
    { id: "x2", date: "2026-12-02", arme: piege, caliberMm: 9, distanceM: piege, v0: piege, shots: [[1, 1, 0]] },
    { id: "x3", date: "2026-12-03", arme: "C", caliberMm: 9, distanceM: 25, series: 1e9, shots: [[1, 1, 5e8]] } ] }));
  await page.setInputFiles("#fRestore", f);
  await page.waitForFunction(() => (document.getElementById("restoreMsg")?.textContent || "").length > 0);
  await page.click("#tab-hi");
  await page.evaluate(() => document.querySelectorAll("#histBody tr[data-id]").forEach(tr => /** @type {HTMLElement} */ (tr).click()));
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => /** @type {Window & { __pwn?: number }} */ (window).__pwn || 0), 0);
  assert.match(await page.textContent("#restoreMsg") || "", /^2 séances ajoutées/);
  const enregistre = await page.evaluate(() => JSON.parse(localStorage.getItem("c50_seances") || "[]"));
  assert.deepEqual(enregistre.map((/** @type {{ id: string }} */ s) => s.id).sort(), ["x2", "x3"]);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("restauration d'une sauvegarde : les séances sont gardées à l'identique (format du téléphone inchangé)", async () => {
  const { contexte, page, erreurs } = await ouvrir();
  const seances = [
    { id: "l1797536028628", date: "2026-12-13", arme: "P320 X-Carry", mun: "9 mm 124 gr", calibre: "9.0|9mm", caliberMm: 9, distanceM: 15,
      series: 1, createdAt: 1797536028628, v: 1, shots: [[1.2, -3.4, 0], [10.5, 22.1, 0, 9]] },
    { id: "r1", date: "2026-10-02", arme: "9 mm", caliberMm: 9, distanceM: 10, series: 3, shots: [[0, 0, 0], [5, 5, 1], [-3, 2, 2]] },
    { id: "t-Paul-l5", date: "2026-11-20", tireur: "Paul", arme: "CZ", caliberMm: 9, distanceM: 25, series: 2, clickVal: 0.1, clickUnit: "mrad",
      shots: [[2, 2, 0], [3, -1, 1, 10]] } ];
  const f = path.join(TMP, "sauvegarde.json");
  fs.writeFileSync(f, JSON.stringify({ app: "pointage-c50", v: 1, sessions: seances }));
  await page.setInputFiles("#fRestore", f);
  await page.waitForFunction(() => /ajoutée/.test(document.getElementById("restoreMsg")?.textContent || ""));
  const enregistre = await page.evaluate(() => JSON.parse(localStorage.getItem("c50_seances") || "[]"));
  /** @param {{ id: string }} a @param {{ id: string }} b */
  const parId = (a, b) => a.id.localeCompare(b.id);
  assert.deepEqual([...enregistre].sort(parId), [...seances].sort(parId));
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

/** Copie les fichiers servis de l'appli (page, service worker, modules, icônes) dans un dossier neuf. @param {string} dest */
function copieAppli(dest) {
  fs.mkdirSync(path.join(dest, "src"), { recursive: true });
  for (const f of fs.readdirSync(RACINE)) if (/^(index\.html|sw\.js|manifest\.webmanifest|.*\.png)$/.test(f)) fs.copyFileSync(path.join(RACINE, f), path.join(dest, f));
  for (const f of fs.readdirSync(path.join(RACINE, "src"))) fs.copyFileSync(path.join(RACINE, "src", f), path.join(dest, "src", f));
}
/** Remplace un texte unique dans un fichier copié. @param {string} f @param {string} avant @param {string} apres */
function remplace(f, avant, apres) {
  const s = fs.readFileSync(f, "utf8");
  assert.equal(s.split(avant).length, 2, `${avant} doit figurer une fois dans ${f}`);
  fs.writeFileSync(f, s.replace(avant, apres));
}

test("mise à jour sur réseau lent : jamais la nouvelle page avec d'anciens modules (v39)", async () => {
  // A = l'appli telle quelle ; B = une version suivante simulée dont main.js importe un nom que seul le nouveau commun.js
  // exporte. Si un ancien commun.js du cache se mêle aux nouveaux fichiers, le module ne se charge pas : page blanche.
  const A = path.join(TMP, "maj-A"), B = path.join(TMP, "maj-B");
  copieAppli(A); copieAppli(B);
  const n = Number(VERSION.slice(1)), VB = `v${n + 1}`;
  remplace(path.join(B, "sw.js"), `pointage-c50-${VERSION}`, `pointage-c50-${VB}`);
  remplace(path.join(B, "src", "historique.js"), `sur cet appareil · ${VERSION}`, `sur cet appareil · ${VB}`);
  remplace(path.join(B, "src", "commun.js"), "\nexport {", "\nconst NOUVEAU = 1;\nexport { NOUVEAU,");
  remplace(path.join(B, "src", "main.js"), "\nloadSettings();", "\nimport { NOUVEAU } from \"./commun.js\";\nwindow.__nouveau = NOUVEAU;\nloadSettings();");
  let lent = 0;
  const srv = await demarrer(A, { delai: chemin => (chemin === "/src/commun.js" ? lent : 0) });
  const contexte = await navigateur.newContext();
  const page = await contexte.newPage();
  /** @type {string[]} */ const erreurs = [];
  page.on("pageerror", e => erreurs.push(e.message));
  try {
    await page.goto(srv.url);
    await appliPrete(page);
    await swActif(page);
    await page.reload();
    await appliPrete(page);
    // la version B arrive, mais commun.js met 4 s : l'ouverture doit rester entièrement sur A
    srv.changerRacine(B); lent = 4000;
    await page.reload();
    await appliPrete(page).catch(() => assert.fail(`page blanche : modules de deux versions mélangés (${erreurs.join(" | ")})`));
    assert.deepEqual(erreurs, []);
    const v1 = await texte(page);
    assert.ok(v1.includes(`appareil · ${VERSION}`) || v1.includes(`appareil · ${VB}`));
    // réseau revenu à la normale : B s'installe en entier, au plus tard à la deuxième ouverture
    lent = 0;
    await page.waitForTimeout(4500);
    for (let i = 0; i < 2 && !(await texte(page)).includes(`appareil · ${VB}`); i++) { await page.reload(); await appliPrete(page); }
    assert.match(await texte(page), new RegExp(`appareil · ${VB}`));
    assert.equal(await page.evaluate(() => /** @type {Window & { __nouveau?: number }} */ (window).__nouveau), 1);
    // hors ligne ensuite : B complète depuis le cache
    await contexte.setOffline(true);
    await page.reload();
    await appliPrete(page);
    assert.match(await texte(page), new RegExp(`appareil · ${VB}`));
    assert.deepEqual(erreurs, []);
  } finally {
    await contexte.close();
    await srv.fermer();
  }
});
