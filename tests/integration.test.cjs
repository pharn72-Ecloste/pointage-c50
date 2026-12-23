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
    const etat = /** @type {{ img?: unknown } | undefined} */ (window.__c50?.state);
    return !!(etat && etat.img);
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

test("stockage abîmé (v42) : texte cassé gardé, signalé, réécrit tel quel et inclus dans la sauvegarde", async () => {
  const contexte = await navigateur.newContext({ acceptDownloads: true });
  const brut = '[{"id":"l1","date":"2026-12-13","shots":[[1,2,0]]},{"id":"l2"';
  await contexte.addInitScript(b => {
    if (sessionStorage.getItem("init")) return; sessionStorage.setItem("init", "1");
    localStorage.setItem("c50_seances", b);
    localStorage.setItem("c50_tireurs", JSON.stringify([{ nom: "Théo", armes: [{ arme: "P320", cal: "9.0", dist: 25, click: 0.1, unit: "mrad" }] }, { armes: [] }]));
  }, brut);
  const page = await contexte.newPage();
  /** @type {string[]} */ const erreurs = [];
  page.on("pageerror", e => erreurs.push(e.message));
  await page.goto(serveur.url); await appliPrete(page);
  await page.click("#tab-hi");
  assert.match(await page.textContent("#hAbim") || "", /1 séance abîmée/);
  assert.equal(await page.isVisible("#hAbim"), true);
  // un enregistrement (restauration d'une séance) réécrit la liste : le texte cassé y reste, entier
  const f = path.join(TMP, "une-seance.json");
  fs.writeFileSync(f, JSON.stringify([{ id: "l9", date: "2026-12-20", caliberMm: 9, distanceM: 25, series: 1, shots: [[0, 0, 0]] }]));
  await page.setInputFiles("#fRestore", f);
  await page.waitForFunction(() => /ajoutée/.test(document.getElementById("restoreMsg")?.textContent || ""));
  const ecrit = await page.evaluate(() => JSON.parse(localStorage.getItem("c50_seances") || "[]"));
  assert.deepEqual(ecrit.map((/** @type {unknown} */ x) => typeof x === "string" ? x : /** @type {{id: string}} */ (x).id), ["l9", brut]);
  // le tireur sans nom est écarté, Théo et son arme restent
  const tireurs = await page.evaluate(() => JSON.parse(localStorage.getItem("c50_tireurs") || "[]"));
  assert.equal(tireurs[0].nom, "Théo"); assert.equal(tireurs[0].armes[0].click, 0.1);
  // la sauvegarde .json emporte le texte cassé (champ abimees)
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#bBackup")]);
  const sauve = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
  assert.deepEqual(sauve.abimees, [brut]);
  assert.deepEqual(sauve.sessions.map((/** @type {{id: string}} */ x) => x.id), ["l9"]);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("photo annoncée application/octet-stream : ouverte, le décodage tranche (contrôle v42)", async () => {
  const { contexte, page, erreurs } = await ouvrir();
  /** Image affichée et drapeau « exemple » de l'état de l'appli. */
  const image = () => /** @type {{ img?: unknown, sample?: boolean }} */ (window.__c50?.state ?? {});
  await page.evaluate(`window.__avant = (${image})().img`);
  await page.setInputFiles("#fileGal", { name: "IMG_0001.jpg", mimeType: "application/octet-stream",
    buffer: fs.readFileSync(path.join(RACINE, "tests/photos/2026-10-04_serie2.jpg")) });
  await page.waitForFunction(`(${image})().img !== window.__avant && !(${image})().sample`, null, { timeout: PRET_MS });
  assert.doesNotMatch(await page.textContent("#hint") || "", /non chargée/);
  // un fichier qui n'est pas une image est refusé par le décodage, avec son nom
  await page.setInputFiles("#fileGal", { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("pas une image") });
  await page.waitForFunction(() => /non chargée/.test(document.getElementById("hint")?.textContent || ""), null, { timeout: PRET_MS });
  assert.match(await page.textContent("#hint") || "", /notes\.txt/);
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

test("import par lot (contrôle v43) : « Coups » reprend la dernière photo, la fourchette compte son coup non localisé", async () => {
  const { contexte, page, erreurs } = await ouvrir();
  const photos = [1, 2, 3].map(i => path.join(RACINE, "tests", "photos", `2026-12-11_photo${i}.jpg`));
  await page.fill("#fShots", "5");
  await page.setInputFiles("#fileLot", photos);
  await page.evaluate(() => document.querySelectorAll("#lotList input[data-c]").forEach((e, i) => {
    if (!(e instanceof HTMLInputElement)) return;
    e.value = String([5, 4, 11][i]); e.dispatchEvent(new Event("input", { bubbles: true }));
  }));
  await page.click("#lotGo");
  await page.waitForFunction(() => document.getElementById("lotBox")?.hidden === true, null, { timeout: 120000 });
  assert.equal(await page.inputValue("#fShots"), "11");
  // 11/12 en v42 : 10 trous trouvés en série 3 pour 11 coups annoncés ; vrai score 187 (sauvegarde de l'utilisateur)
  const r = await page.evaluate(() => document.getElementById("sRange")?.textContent || "");
  assert.match(r, /1 non localisé/);
  const m = r.match(/entre (\d+) et (\d+)/);
  assert.ok(m && +m[1] <= 187 && 187 <= +m[2], r);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("barre Stand (v44) : score en bas d'écran, coups en − / +, écran allumé, séance interrompue retrouvée", async () => {
  const contexte = await navigateur.newContext({ viewport: { width: 360, height: 720 }, isMobile: true, hasTouch: true });
  // Wake Lock simulé : Chromium sans écran le refuse ; on vérifie que l'appli le demande et le rend
  await contexte.addInitScript(() => {
    const w = /** @type {Window & { __verrous?: { demandes: number, actifs: number } }} */ (window);
    const v = { demandes: 0, actifs: 0 }; w.__verrous = v;
    Object.defineProperty(navigator, "wakeLock", { value: { request: async () => {
      v.demandes++; v.actifs++;
      const t = new EventTarget(); let libre = false;
      return Object.assign(t, { release: async () => { if (!libre){ libre = true; v.actifs--; t.dispatchEvent(new Event("release")); } } });
    } } });
  });
  const page = await contexte.newPage();
  /** @type {string[]} */ const erreurs = [];
  page.on("pageerror", e => erreurs.push(e.message));
  await page.goto(serveur.url);
  await appliPrete(page);
  const barre = () => page.evaluate(() => ({
    score: (document.getElementById("stScore")?.innerText || "").replace(/\s+/g, " "),
    doute: document.getElementById("stDoute")?.hidden ? "" : document.getElementById("stDoute")?.textContent,
    go: document.getElementById("stGo")?.textContent,
    verrous: /** @type {Window & { __verrous?: { actifs: number } }} */ (window).__verrous?.actifs }));
  assert.equal((await barre()).go, "Prendre la photo");
  assert.ok(await page.isVisible("#standBar"));
  const photo = (/** @type {number} */ i) => path.join(RACINE, "tests", "photos", `2026-11-20_photo${i}.jpg`);
  const serie = (/** @type {number} */ n) => page.waitForFunction(k => {
    const e = /** @type {{ curSeries: number, holes: { s?: number }[] } | undefined} */ (window.__c50?.state);
    return !!e && e.curSeries === k && e.holes.filter(h => (h.s || 0) === k).length >= 5;
  }, n, { timeout: PRET_MS });
  await page.fill("#fShots", "5");
  await page.setInputFiles("#fileCam", photo(1)); await serie(0);
  await page.setInputFiles("#fileNextCam", photo(2)); await serie(1);
  // 20/11, série 2 : 47 points, coup 9 à 0,45 mm du cordon 9/10 (mesuré en v43)
  let b = await barre();
  assert.match(b.score, /47 série 2 96 \/ 100 au total · entre 96 et 97/);
  assert.equal(b.doute, "≈ 1 à vérifier");
  assert.equal(b.go, "Photo série 3");
  assert.equal(b.verrous, 1);
  await page.setInputFiles("#fileNextCam", photo(3)); await serie(2);
  b = await barre();
  assert.match(b.score, /46 série 3 142 \/ 150 au total · entre 142 et 143/);
  // − / + : rien ne change tant qu'on touche, puis « Coups » reçoit le nombre ; retour à 5 : mêmes points
  await page.tap("#stPlus"); await page.tap("#stPlus");
  assert.equal(await page.textContent("#stNb"), "7");
  assert.equal(await page.inputValue("#fShots"), "5");
  await page.waitForFunction(() => /** @type {HTMLInputElement} */ (document.getElementById("fShots")).value === "7");
  await page.tap("#stMoins"); await page.tap("#stMoins");
  await page.waitForFunction(() => /** @type {HTMLInputElement} */ (document.getElementById("fShots")).value === "5");
  await page.waitForTimeout(300);
  assert.match((await barre()).score, /46 série 3 142 \/ 150/);
  // onglet Historique : l'écran n'est plus gardé allumé ; retour à l'analyse : il l'est de nouveau
  await page.tap("#tab-hi"); await page.waitForFunction(() => /** @type {Window & { __verrous?: { actifs: number } }} */ (window).__verrous?.actifs === 0);
  await page.tap("#tab-an"); await page.waitForFunction(() => /** @type {Window & { __verrous?: { actifs: number } }} */ (window).__verrous?.actifs === 1);
  // brouillon : la page fermée sans « Enregistrer » retrouve la séance dans l'historique, une seule fois
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem("c50_brouillon") || "null")?.shots?.length) === 15);
  await page.reload(); await appliPrete(page);
  await page.waitForFunction(() => document.getElementById("brouillonBox")?.hidden === false);
  assert.match(await page.textContent("#brouillonBox") || "", /15 impacts, 142 points/);
  const seances = () => page.evaluate(() => JSON.parse(localStorage.getItem("c50_seances") || "[]"));
  let h = await seances();
  assert.equal(h.length, 1);
  assert.equal(h[0].shots.length, 15); assert.equal(h[0].series, 3);
  assert.equal(await page.evaluate(() => localStorage.getItem("c50_brouillon")), null);
  // une séance enregistrée n'est pas reprise une deuxième fois
  await page.setInputFiles("#fileCam", photo(1)); await serie(0);
  await page.waitForFunction(() => !!localStorage.getItem("c50_brouillon"));
  await page.tap("#stSave");
  await page.click("#bSave");
  await page.waitForFunction(() => /enregistrée/.test(document.getElementById("saveMsg")?.textContent || ""));
  await page.waitForTimeout(900);
  await page.reload(); await appliPrete(page); await page.waitForTimeout(500);
  h = await seances();
  assert.equal(h.length, 2);
  assert.equal(await page.isHidden("#brouillonBox"), true);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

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
