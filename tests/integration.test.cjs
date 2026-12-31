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

test("v60 : « Restaurer » la sauvegarde d'un autre tireur demande avant ; « Annuler » ne change rien, « OK » restaure", async () => {
  const { contexte, page, erreurs } = await ouvrir();
  /** @type {string[]} */ const questions = [];
  let reponse = false;
  page.on("dialog", d => { questions.push(d.message()); reponse ? d.accept() : d.dismiss(); });
  /** @param {string} nom @param {unknown} contenu */
  const fichier = (nom, contenu) => { const f = path.join(TMP, nom); fs.writeFileSync(f, JSON.stringify(contenu)); return f; };
  /** @param {string} f @param {RegExp} attendu */
  const restaure = async (f, attendu) => {
    await page.evaluate(() => { const m = document.getElementById("restoreMsg"); if (m) m.textContent = ""; });
    await page.setInputFiles("#fRestore", f);
    await page.waitForFunction(re => new RegExp(re).test(document.getElementById("restoreMsg")?.textContent || ""), attendu.source);
  };
  const ids = async () => (await page.evaluate(() => JSON.parse(localStorage.getItem("c50_seances") || "[]"))).map((/** @type {{ id: string }} */ s) => s.id);
  // téléphone neuf (« Moi », aucune séance) : sa propre sauvegarde passe sans question, et une seconde restauration aussi
  const mienne = fichier("la-mienne.json", { app: "pointage-c50", v: 1, tireurs: [{ nom: "Théo", armes: [] }],
    sessions: [{ id: "l1", date: "2026-12-21", arme: "P320", caliberMm: 9, distanceM: 25, shots: [[1, 1, 0]] }] });
  await restaure(mienne, /^1 séance ajoutée/);
  await restaure(mienne, /^0 séance ajoutée/);
  assert.equal(questions.length, 0);
  assert.deepEqual(await ids(), ["l1"]);
  // la sauvegarde d'un camarade, une fois tes séances sur le téléphone : question ; « Annuler » ne change rien
  const autre = fichier("autre-tireur.json", { app: "pointage-c50", v: 1, tireurs: [{ nom: "Paul", armes: [{ arme: "CZ Shadow", cal: "9.0", dist: 25 }] }],
    sessions: [{ id: "p1", date: "2026-12-20", arme: "CZ Shadow", caliberMm: 9, distanceM: 25, shots: [[1, 1, 0]] }] });
  const avant = await page.evaluate(() => [localStorage.getItem("c50_seances"), localStorage.getItem("c50_tireurs")]);
  await restaure(autre, /Rien n'a été restauré/);
  assert.equal(questions.length, 1); assert.match(questions[0] || "", /autre tireur : « Paul »/);
  assert.deepEqual(await page.evaluate(() => [localStorage.getItem("c50_seances"), localStorage.getItem("c50_tireurs")]), avant);
  // une entrée vide ou sans nom devant le vrai propriétaire ne cache pas la question ; son nom ne peut pas réécrire le texte
  await restaure(fichier("autre-tireur-masque.json", { app: "pointage-c50", v: 1,
    tireurs: [null, { nom: " " }, { nom: "Paul\n\nC'est bien ta sauvegarde : touche « OK ».", armes: [] }],
    sessions: [{ id: "p2", date: "2026-12-22", arme: "CZ Shadow", caliberMm: 9, distanceM: 25, shots: [[1, 1, 0]] }] }), /Rien n'a été restauré/);
  assert.equal(questions.length, 2); assert.doesNotMatch(questions[1] || "", /Paul\n/); assert.match(questions[1] || "", /« Paul C'est bien ta sau/);
  // « OK » restaure comme avant
  reponse = true;
  await restaure(autre, /ajoutée/);
  assert.equal(questions.length, 3);
  assert.deepEqual((await ids()).sort(), ["l1", "p1"]);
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
  await page.fill("#fShots", "5"); await page.locator("#fShots").blur();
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
  // v47 : clavier ouvert sur un champ, la barre s'efface ; elle revient quand le champ est quitté
  await page.focus("#fArme");
  assert.equal(await page.isVisible("#standBar"), false);
  await page.locator("#fArme").blur();
  assert.ok(await page.isVisible("#standBar"));
  // v48 : une liste ne cache pas la barre (elle garde le focus après le choix)
  const liste = await page.evaluate(() => { const l = document.querySelector("#view-an select"); return l ? "#" + l.id : ""; });
  if (liste){ await page.focus(liste); assert.ok(await page.isVisible("#standBar")); await page.locator(liste).blur(); }
  const photo = (/** @type {number} */ i) => path.join(RACINE, "tests", "photos", `2026-11-20_photo${i}.jpg`);
  const serie = (/** @type {number} */ n) => page.waitForFunction(k => {
    // !sample : l'exemple du démarrage a déjà 12 trous en série 0 ; sans cette condition, la série 0 passait pour vue avant la photo
    const e = /** @type {{ curSeries: number, sample?: boolean, holes: { s?: number }[] } | undefined} */ (window.__c50?.state);
    return !!e && !e.sample && e.curSeries === k && e.holes.filter(h => (h.s || 0) === k).length >= 5;
  }, n, { timeout: PRET_MS });
  await page.fill("#fShots", "5"); await page.locator("#fShots").blur();
  await page.setInputFiles("#fileCam", photo(1)); await serie(0);
  await page.setInputFiles("#fileNextCam", photo(2)); await serie(1);
  // 20/11, série 2 : 47 points, coup 9 à 0,45 mm du cordon 9/10 (mesuré en v43)
  let b = await barre();
  assert.match(b.score, /Série 2 47 Total 96–97/);
  assert.equal(b.doute, "≈ 1 à vérifier");
  assert.equal(b.go, "Photo série 3");
  assert.equal(b.verrous, 1);
  await page.setInputFiles("#fileNextCam", photo(3)); await serie(2);
  b = await barre();
  assert.match(b.score, /Série 3 46 Total 142–143/);
  // − / + (v45) : règle la prochaine série seulement ; la photo affichée et ses points ne bougent pas
  await page.tap("#stPlus"); await page.tap("#stPlus");
  assert.equal(await page.textContent("#stNb"), "7");
  await page.waitForTimeout(1000);
  assert.equal(await page.inputValue("#fShots"), "5");
  assert.match((await barre()).score, /Série 3 46 Total 142–143/);
  await page.tap("#stMoins"); await page.tap("#stMoins");
  assert.equal(await page.textContent("#stNb"), "5");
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
  // une séance enregistrée n'est pas reprise une deuxième fois (« Coups » est vide après le rechargement : sans lui, la photo 1
  // n'a que 4 trous détectés, et le test passait sur les 12 trous de l'exemple)
  await page.fill("#fShots", "5"); await page.locator("#fShots").blur();
  await page.setInputFiles("#fileCam", photo(1)); await serie(0);
  await page.waitForFunction(() => !!localStorage.getItem("c50_brouillon"));
  await page.tap("#stSave");
  await page.click("#bSave");
  await page.waitForFunction(() => /enregistrée/.test(document.getElementById("saveMsg")?.textContent || ""));
  // v46 : séance enregistrée, l'écran n'est plus gardé allumé ; une nouvelle photo le reprend
  await page.waitForFunction(() => /** @type {Window & { __verrous?: { actifs: number } }} */ (window).__verrous?.actifs === 0);
  await page.setInputFiles("#fileNextCam", photo(2));
  await page.waitForFunction(() => /** @type {{ curSeries: number } | undefined} */ (window.__c50?.state)?.curSeries === 1, null, { timeout: PRET_MS });
  await page.waitForFunction(() => /** @type {Window & { __verrous?: { actifs: number } }} */ (window).__verrous?.actifs === 1);
  await page.click("#bSave");
  await page.waitForTimeout(900);
  await page.reload(); await appliPrete(page); await page.waitForTimeout(500);
  h = await seances();
  assert.equal(h.length, 3);   // deux « Enregistrer » explicites : deux séances, comme avant la v44
  assert.equal(await page.isHidden("#brouillonBox"), true);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

// ---------- v45 : défauts de la v44 trouvés par le contrôle (brouillon et barre Stand) ----------
/** Contexte de téléphone neuf ; `init` tourne avant l'appli à chaque chargement. @param {(() => void) | undefined} [init] */
async function telephone(init) {
  const contexte = await navigateur.newContext({ viewport: { width: 360, height: 720 }, isMobile: true, hasTouch: true });
  if (init) await contexte.addInitScript(init);
  const page = await contexte.newPage();
  /** @type {string[]} */ const erreurs = [];
  page.on("pageerror", e => erreurs.push(e.message));
  await page.goto(serveur.url);
  await appliPrete(page);
  return { contexte, page, erreurs };
}
const photo20 = (/** @type {number} */ i) => path.join(RACINE, "tests", "photos", `2026-11-20_photo${i}.jpg`);
/** Attend la série k (0 = première) avec au moins 5 impacts. @param {import("playwright").Page} page @param {number} k */
const serieVue = (page, k) => page.waitForFunction(n => {
  // !sample : l'exemple du démarrage a déjà 12 trous en série 0 (voir la barre Stand)
  const e = /** @type {{ curSeries: number, sample?: boolean, holes: { s?: number }[] } | undefined} */ (window.__c50?.state);
  return !!e && !e.sample && e.curSeries === n && e.holes.filter(h => (h.s || 0) === n).length >= 5;
}, k, { timeout: PRET_MS });
/** @param {import("playwright").Page} page @returns {Promise<{ id: string, tireur?: string, shots: unknown[], series: number }[]>} */
const historique = page => page.evaluate(() => JSON.parse(localStorage.getItem("c50_seances") || "[]"));
/** @param {import("playwright").Page} page */
async function enregistre(page) {
  await page.evaluate(() => { const m = document.getElementById("saveMsg"); if (m) m.textContent = ""; });
  await page.click("#bSave");
  await page.waitForFunction(() => /enregistrée/.test(document.getElementById("saveMsg")?.textContent || ""));
  await page.waitForTimeout(900);   // laisse passer l'écriture du brouillon (0,6 s)
}
/** @param {import("playwright").Page} page */
async function recharge(page) { await page.reload(); await appliPrete(page); await page.waitForTimeout(600); }

test("v45 : séance enregistrée puis série suivante, page fermée : la même séance est mise à jour, pas doublée", async () => {
  const { contexte, page, erreurs } = await telephone();
  await page.fill("#fShots", "5"); await page.locator("#fShots").blur();
  await page.setInputFiles("#fileCam", photo20(1)); await serieVue(page, 0);
  await page.setInputFiles("#fileNextCam", photo20(2)); await serieVue(page, 1);
  await enregistre(page);
  const id = (await historique(page))[0]?.id;
  await page.setInputFiles("#fileNextCam", photo20(3)); await serieVue(page, 2);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("c50_brouillon") || "null")?.shots?.length === 15);
  await recharge(page);
  const h = await historique(page);
  assert.equal(h.length, 1);
  assert.equal(h[0]?.id, id);
  assert.equal(h[0]?.shots.length, 15); assert.equal(h[0]?.series, 3);
  assert.match(await page.textContent("#brouillonBox") || "", /mise à jour/);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("v45 : − / + règle la prochaine série (comme la maquette) ; « Ajout en » suit la nouvelle série", async () => {
  const { contexte, page, erreurs } = await telephone();
  const photo = (/** @type {number} */ i) => path.join(RACINE, "tests", "photos", `2026-12-11_photo${i}.jpg`);
  /** @param {number} k */
  const serie = async k => { await page.waitForFunction(n => /** @type {{ curSeries: number } | undefined} */ (window.__c50?.state)?.curSeries === n, k, { timeout: PRET_MS }); await page.waitForTimeout(800); };
  await page.fill("#fShots", "5"); await page.locator("#fShots").blur();
  await page.setInputFiles("#fileCam", photo(1)); await serie(0);
  // 11/12 : 5, 4 puis 11 coups. − avant la photo 2 : la photo 1 garde 5 coups, sans nouvelle détection
  const avant = await page.evaluate(() => JSON.stringify(/** @type {{ holes: unknown[] }} */ (window.__c50?.state).holes));
  await page.tap("#stMoins");
  assert.equal(await page.textContent("#stNb"), "4");
  await page.waitForTimeout(1000);
  assert.equal(await page.inputValue("#fShots"), "5");
  assert.equal(await page.evaluate(() => JSON.stringify(/** @type {{ holes: unknown[] }} */ (window.__c50?.state).holes)), avant);
  await page.setInputFiles("#fileNext", photo(2)); await serie(1);   // « + Photo série suivante » (galerie) : même nombre
  assert.equal(await page.inputValue("#fShots"), "4");
  assert.equal(await page.inputValue("#fAddSer"), "1");
  for (let i = 0; i < 7; i++) await page.tap("#stPlus");
  await page.setInputFiles("#fileNextCam", photo(3)); await serie(2);
  assert.equal(await page.inputValue("#fShots"), "11");
  assert.equal(await page.inputValue("#fAddSer"), "2");
  // même résultat que l'import par lot du 11/12 (contrôle v43), vrai score 187
  const r = await page.evaluate(() => document.getElementById("sRange")?.textContent || "");
  assert.match(r, /entre 176 et 187 · 1 coup à vérifier · 1 non localisé/);
  assert.equal(await page.textContent("#stCorr"), "Photo : 11 coups, 1 non localisé ✎");
  await page.tap("#stCorr");
  assert.equal(await page.evaluate(() => document.activeElement?.id), "fShots");
  // enregistrée puis rechargée : une seule séance
  await page.evaluate(() => /** @type {HTMLElement} */ (document.activeElement).blur());
  await enregistre(page);
  await recharge(page);
  assert.equal((await historique(page)).length, 1);
  assert.equal(await page.isHidden("#brouillonBox"), true);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("v45 : séance enregistrée puis changement de tireur : pas rangée une deuxième fois", async () => {
  const { contexte, page, erreurs } = await telephone(() => {
    if (!localStorage.getItem("c50_tireurs")) localStorage.setItem("c50_tireurs", JSON.stringify([
      { nom: "Moi", armes: [{ arme: "P320", cal: "9.0", dist: 15 }] }, { nom: "Paul", armes: [{ arme: "Glock", cal: "9.0", dist: 25 }] }]));
  });
  await page.fill("#fShots", "5"); await page.locator("#fShots").blur();
  await page.setInputFiles("#fileCam", photo20(1)); await serieVue(page, 0);
  await enregistre(page);
  await page.selectOption("#fTireur", "1");
  await page.waitForTimeout(1200);
  assert.equal(await page.evaluate(() => localStorage.getItem("c50_brouillon")), null);
  await recharge(page);
  const h = await historique(page);
  assert.equal(h.length, 1);
  assert.equal(h[0]?.tireur, undefined);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("v45 : stockage plein à l'ouverture : le brouillon est gardé, puis rangé au premier enregistrement réussi", async () => {
  const { contexte, page, erreurs } = await telephone(() => {
    // c50_seances refusé tant que localStorage.plein vaut « 1 » (lu sans passer par setItem)
    const ecrit = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === "c50_seances" && sessionStorage.getItem("plein") === "1") throw new DOMException("plein", "QuotaExceededError");
      return ecrit.call(this, k, v);
    };
  });
  await page.fill("#fShots", "5"); await page.locator("#fShots").blur();
  await page.setInputFiles("#fileCam", photo20(1)); await serieVue(page, 0);
  await page.setInputFiles("#fileNextCam", photo20(2)); await serieVue(page, 1);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("c50_brouillon") || "null")?.shots?.length === 10);
  await page.evaluate(() => sessionStorage.setItem("plein", "1"));
  await recharge(page);
  assert.match(await page.textContent("#brouillonBox") || "", /refuse/);
  assert.equal((await historique(page)).length, 0);
  // nouvelle séance, enregistrement refusé puis accepté : le brouillon ne doit jamais être perdu
  await page.fill("#fShots", "5"); await page.locator("#fShots").blur();
  await page.setInputFiles("#fileCam", photo20(1)); await serieVue(page, 0);
  await page.click("#bSave");
  await page.waitForFunction(() => /refuse/.test(document.getElementById("saveMsg")?.textContent || ""));
  await page.waitForTimeout(900);
  assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem("c50_brouillon") || "null"))?.shots?.length, 10);
  await page.evaluate(() => sessionStorage.removeItem("plein"));
  await enregistre(page);
  const h = await historique(page);
  assert.equal(h.length, 2);
  assert.deepEqual(h.map(s => s.shots.length).sort(), [10, 5]);
  assert.equal(await page.evaluate(() => localStorage.getItem("c50_brouillon")), null);
  assert.match(await page.textContent("#brouillonBox") || "", /maintenant dans l'historique/);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("v45 : en revue d'une série ancienne d'un lot, la barre ne prend pas de photo suivante", async () => {
  const { contexte, page, erreurs } = await telephone();
  await page.fill("#fShots", "5"); await page.locator("#fShots").blur();
  await page.setInputFiles("#fileLot", [1, 2, 3].map(photo20));
  await page.click("#lotGo");
  await page.waitForFunction(() => document.getElementById("lotBox")?.hidden === true, null, { timeout: 120000 });
  await page.click("#lotPrev"); await page.click("#lotPrev");
  await page.waitForFunction(() => /Série 1/.test(document.getElementById("lotLbl")?.textContent || ""));
  assert.equal(await page.textContent("#stGo"), "Reviens à la dernière série");
  assert.equal(await page.getAttribute("#stGo", "aria-disabled"), "true");
  const avant = await page.evaluate(() => /** @type {{ holes: unknown[] }} */ (window.__c50?.state).holes.length);
  await page.setInputFiles("#fileNextCam", photo20(3));
  await page.waitForTimeout(2500);
  assert.equal(await page.evaluate(() => /** @type {{ holes: unknown[] }} */ (window.__c50?.state).holes.length), avant);
  await page.click("#lotNext"); await page.click("#lotNext");
  await page.waitForFunction(() => document.getElementById("stGo")?.textContent === "Photo série 4");
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("v48 : marge de secours seulement si la page occupe tout l'écran (S21 : 360 × 800), jamais en plus des barres réservées", async () => {
  /** @param {number} h @param {number} [l] largeur de la fenêtre (le S21 donne 411 pour un écran annoncé de 360) */
  const essai = async (h, l = 360) => {
    const contexte = await navigateur.newContext({ viewport: { width: l, height: h }, screen: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
    const page = await contexte.newPage();
    await page.goto(serveur.url);
    await page.waitForFunction(() => /v\d+/.test(document.getElementById("syncTxt")?.textContent || ""));
    const m = await page.evaluate(() => {
      const r = getComputedStyle(document.documentElement), b = /** @type {HTMLElement} */ (document.getElementById("standBar"));
      const boutons = [...b.querySelectorAll("button")].filter(x => x.offsetParent).map(x => x.getBoundingClientRect().bottom);
      return { haut: r.paddingTop, barre: getComputedStyle(b).paddingBottom, basBoutons: Math.max(...boutons),
        diag: document.getElementById("diagEcran")?.textContent || "" };
    });
    await contexte.close();
    return m;
  };
  const plein = await essai(800);
  assert.equal(plein.haut, "28px");
  assert.equal(plein.barre, "56px");
  assert.ok(plein.basBoutons <= 800 - 48, `boutons de la barre sous la navigation d'Android : ${plein.basBoutons}`);
  assert.match(plein.diag, /fenêtre 360×800, écran 360×800.*marge de secours 28\/48 px/);
  const reserve = await essai(726);   // le système a réservé 26 px en haut et 48 en bas : aucune marge ajoutée
  assert.equal(reserve.haut, "0px");
  assert.equal(reserve.barre, "8px");
  assert.match(reserve.diag, /marge de secours non/);
  // v48 : échelles différentes, comme le S21 en vrai (diagnostic du 23/12 : fenêtre 411 × 914, écran 360 × 800)
  const s21 = await essai(914, 411);
  assert.equal(s21.haut, "28px");
  const onglet = await essai(800, 411);   // onglet avec ses barres : 800 px de haut sur 914 possibles, pas de marge
  assert.equal(onglet.haut, "0px");
  assert.match(onglet.diag, /marge de secours non/);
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

// ---------- v48 : « Partager cette séance » ----------
/** Photo du 20/11 avec un bloc EXIF ajouté (texte « GPS-SECRET ») : il ne doit pas sortir. @param {number} i */
function photoAvecExif(i) {
  const jpg = fs.readFileSync(photo20(i));
  const charge = Buffer.concat([Buffer.from("Exif\0\0MM\0*\0\0\0\x08\0\0\0\0\0\0", "latin1"), Buffer.from("GPS-SECRET 45.76N 4.83E")]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, (charge.length + 2) >> 8, (charge.length + 2) & 255]), charge]);
  const f = path.join(TMP, `exif-${i}.jpg`);
  fs.writeFileSync(f, Buffer.concat([jpg.subarray(0, 2), app1, jpg.subarray(2)]));
  return f;
}
/** Prépare le fichier puis l'enregistre ; rend son contenu. @param {import("playwright").Page} page */
async function fichierPartage(page) {
  await page.click("#bShare");
  await page.waitForFunction(() => document.getElementById("shareReady")?.hidden === false || document.getElementById("shareWarn")?.hidden === false, null, { timeout: 60000 });
  if (await page.isVisible("#shareWarn")) {   // v49 : coups différents des trous placés, on passe outre (testé à part)
    await page.click("#bShareForce");
    await page.waitForFunction(() => document.getElementById("shareReady")?.hidden === false, null, { timeout: 60000 });
  }
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#bShareDl")]);
  const f = await dl.path();
  return { nom: dl.suggestedFilename(), doc: JSON.parse(fs.readFileSync(f, "utf8")) };
}

test("v48 : partager une séance photo par photo : photos sans métadonnées, coups corrigés, ni nom ni note", async () => {
  const { contexte, page, erreurs } = await telephone(() => {
    if (!localStorage.getItem("c50_tireurs")) localStorage.setItem("c50_tireurs", JSON.stringify([{ nom: "Théo", armes: [] }, { nom: "Paul Martin", armes: [] }]));
  });
  assert.equal(await page.isHidden("#shareCard"), true);   // exemple au démarrage : rien à partager
  assert.ok(fs.readFileSync(photoAvecExif(1)).includes("GPS-SECRET"));
  await page.selectOption("#fTireur", { label: "Paul Martin" });
  await page.fill("#fArme", "Glock de Paul"); await page.fill("#fNote", "stand de Lyon");
  await page.fill("#fShots", "5"); await page.locator("#fShots").blur();
  await page.setInputFiles("#fileCam", photoAvecExif(1)); await serieVue(page, 0);
  assert.equal(await page.isHidden("#shareCard"), false);   // dès la première photo, sans autre changement
  await page.setInputFiles("#fileNext", photoAvecExif(2)); await serieVue(page, 1);
  await page.setInputFiles("#fileNext", photoAvecExif(3)); await serieVue(page, 2);
  await page.click("#bPrevPhoto");   // « Annuler la dernière photo » : la photo 3 ne part pas
  await page.waitForFunction(() => /** @type {{ curSeries: number } | undefined} */ (window.__c50?.state)?.curSeries === 1);
  assert.equal(await page.isHidden("#bPrevPhoto"), true);   // un seul niveau : le bouton disparaît après usage
  assert.equal(await page.isDisabled("#bUndo"), true);
  assert.equal(await page.isHidden("#shareCard"), false);
  const { nom, doc } = await fichierPartage(page);
  assert.match(nom, /^pointage-c50-partage-\d{4}-\d{2}-\d{2}\.json$/);
  assert.equal(doc.type, "partage"); assert.equal(doc.version, VERSION);
  assert.deepEqual(doc.photos.map((/** @type {{ serie: number, coups: number }} */ p) => [p.serie, p.coups]), [[0, 5], [1, 5]]);
  const enCours = await page.evaluate(() => /** @type {{ currentShots: () => { x: number, y: number }[] }} */ (/** @type {unknown} */ (window.__c50)).currentShots().length);
  assert.equal(doc.shots.length, enCours); assert.equal(doc.series, 2);
  const texteDoc = JSON.stringify({ ...doc, photos: doc.photos.map((/** @type {{ jpeg: string }} */ p) => ({ ...p, jpeg: "" })) });   // hors images
  assert.doesNotMatch(texteDoc, /Paul|Lyon|Glock|Théo/);
  for (const p of doc.photos) {
    const b = Buffer.from(p.jpeg, "base64");
    assert.equal(b[0], 0xff); assert.equal(b[1], 0xd8);
    assert.ok(!b.includes("GPS-SECRET") && !b.includes("Exif"), "métadonnées recopiées");
    assert.ok(Math.max(p.largeur, p.hauteur) <= 2600);
  }
  // la séance change (une série de plus) : le fichier préparé n'est plus proposé
  await page.setInputFiles("#fileNext", photo20(3)); await serieVue(page, 2);
  assert.equal(await page.isHidden("#shareReady"), true);
  assert.match(await page.textContent("#shareMsg") || "", /prépare de nouveau/);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("v48 : partager une séance importée par lot : une photo par série, depuis la revue d'une série ancienne", async () => {
  const { contexte, page, erreurs } = await telephone();
  await page.fill("#fShots", "5"); await page.locator("#fShots").blur();
  await page.setInputFiles("#fileLot", [1, 2, 3].map(photo20));
  await page.click("#lotGo");
  await page.waitForFunction(() => document.getElementById("lotBox")?.hidden === true, null, { timeout: 120000 });
  await page.click("#lotPrev");
  await page.waitForFunction(() => /Série 2/.test(document.getElementById("lotLbl")?.textContent || ""));
  const { doc } = await fichierPartage(page);
  assert.deepEqual(doc.photos.map((/** @type {{ serie: number }} */ p) => p.serie), [0, 1, 2]);
  assert.deepEqual(doc.coupsParPhoto, [5, 5, 5]);
  assert.equal(doc.series, 3);
  assert.deepEqual([0, 1, 2].map(k => doc.shots.filter((/** @type {number[]} */ c) => c[2] === k).length).every(n => n >= 4), true);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("v48 (contrôle) : coups corrigés après la photo, photo illisible annulée, calage sans photo", async () => {
  const { contexte, page, erreurs } = await telephone();
  /** @param {import("playwright").Page} p @returns {Promise<number[][]>} */
  const coups = async p => (await fichierPartage(p)).doc.photos.map((/** @type {{ serie: number, coups: number }} */ x) => [x.serie, x.coups]);
  await page.fill("#fShots", "5"); await page.locator("#fShots").blur();
  await page.setInputFiles("#fileCam", photo20(1)); await serieVue(page, 0);
  await page.fill("#fShots", "4"); await page.locator("#fShots").dispatchEvent("change"); await page.locator("#fShots").blur();
  assert.deepEqual(await coups(page), [[0, 4]]);   // « Coups » corrigé après la photo : 4, pas 5
  await page.fill("#fShots", "5"); await page.locator("#fShots").blur();
  await page.setInputFiles("#fileNext", photo20(2)); await serieVue(page, 1);
  await page.fill("#fShots", "6"); await page.locator("#fShots").blur();
  assert.deepEqual(await coups(page), [[0, 5], [1, 6]]);   // la photo 1 garde la valeur qu'elle avait quand la 2 est arrivée
  // photo illisible en série 3, puis « Annuler la dernière photo » : les deux vraies photos restent
  const faux = path.join(TMP, "illisible.jpg"); fs.writeFileSync(faux, Buffer.from("pas une image"));
  await page.setInputFiles("#fileNext", faux);
  await page.waitForFunction(() => /Photo non chargée/.test(document.getElementById("hint")?.textContent || ""));
  await page.click("#bPrevPhoto");
  await page.waitForFunction(() => /** @type {{ curSeries: number } | undefined} */ (window.__c50?.state)?.curSeries === 1);
  assert.deepEqual((await coups(page)).map((/** @type {number[]} */ x) => x[0]), [0, 1]);
  // image sans fichier (calage Longue-Vue) : nouvelle séance sans photo, rien à partager
  await page.evaluate(() => { const c = /** @type {{ setImage: (c: HTMLCanvasElement, s: boolean) => void, makeSample: () => HTMLCanvasElement }} */ (/** @type {unknown} */ (window.__c50)); c.setImage(c.makeSample(), false); });
  await page.waitForTimeout(300);
  assert.equal(await page.isHidden("#shareCard"), true);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("v49 : avant de partager, l'appli prévient si « Coups » est vide ou différent des trous placés, sans bloquer", async () => {
  const { contexte, page, erreurs } = await telephone();
  /** @returns {Promise<string>} */
  const avertit = async () => {
    await page.click("#bShare");
    await page.waitForFunction(() => document.getElementById("shareReady")?.hidden === false || document.getElementById("shareWarn")?.hidden === false, null, { timeout: 60000 });
    return (await page.isVisible("#shareWarn")) ? (await page.textContent("#shareWarnTxt") || "") : "";
  };
  // essai de Théo du 24/12 : « Coups » laissé vide
  await page.fill("#fShots", ""); await page.locator("#fShots").blur();
  await page.setInputFiles("#fileCam", photo20(1));
  await page.waitForFunction(() => { const e = /** @type {{ sample: boolean, holes: unknown[] } | undefined} */ (window.__c50?.state); return !!e && !e.sample && e.holes.length > 0; }, null, { timeout: PRET_MS });
  await page.waitForTimeout(500);
  const n = await page.evaluate(() => /** @type {{ currentShots: () => unknown[] }} */ (/** @type {unknown} */ (window.__c50)).currentShots().length);
  assert.match(await avertit(), new RegExp(`Série 1 : ${n} trous placés, mais « Coups » est vide`));
  assert.equal(await page.isHidden("#shareReady"), true);   // rien de préparé tant qu'on n'a pas choisi
  // 5 coups annoncés (la détection en retrouve 5), puis un trou retiré : comme le trou oublié de l'essai
  await page.fill("#fShots", "5"); await page.locator("#fShots").dispatchEvent("change"); await page.locator("#fShots").blur();
  await page.evaluate(() => { /** @type {{ holes: unknown[] }} */ (window.__c50?.state).holes.pop(); });
  assert.match(await avertit(), /Série 1 : 4 trous placés pour 5 coups. Un trou oublié/);
  // un coup vraiment hors de la cible : « Préparer quand même » donne le fichier, avec les coups annoncés
  await page.click("#bShareForce");
  await page.waitForFunction(() => document.getElementById("shareReady")?.hidden === false, null, { timeout: 60000 });
  assert.equal(await page.isHidden("#shareWarn"), true);
  await page.fill("#fShots", "4"); await page.locator("#fShots").blur();
  await page.evaluate(() => { const e = /** @type {{ holes: unknown[] }} */ (window.__c50?.state); e.holes = e.holes.slice(0, 4); });
  assert.equal(await avertit(), "");   // nombres justes : pas d'avertissement, fichier prêt
  assert.equal(await page.isVisible("#shareReady"), true);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("v49 (contrôle) : l'alerte disparaît dès que la séance change ; un coup en position estimée est signalé", async () => {
  const { contexte, page, erreurs } = await telephone();
  /** @returns {Promise<string>} */
  const avertit = async () => {
    await page.click("#bShare");
    await page.waitForFunction(() => document.getElementById("shareReady")?.hidden === false || document.getElementById("shareWarn")?.hidden === false, null, { timeout: 60000 });
    return (await page.isVisible("#shareWarn")) ? (await page.textContent("#shareWarnTxt") || "") : "";
  };
  await page.fill("#fShots", ""); await page.locator("#fShots").blur();
  await page.setInputFiles("#fileCam", photo20(1));
  await page.waitForFunction(() => { const e = /** @type {{ sample: boolean, holes: unknown[] } | undefined} */ (window.__c50?.state); return !!e && !e.sample && e.holes.length > 0; }, null, { timeout: PRET_MS });
  await page.waitForTimeout(500);
  assert.match(await avertit(), /« Coups » est vide/);
  // « Coups » corrigé : l'alerte d'avant ne parle plus de la séance affichée, elle disparaît
  await page.fill("#fShots", "5"); await page.locator("#fShots").blur();
  await page.waitForFunction(() => document.getElementById("shareWarn")?.hidden === true, null, { timeout: 5000 });
  assert.match(await page.textContent("#shareMsg") || "", /Séance modifiée/);
  // nombres justes, mais un coup en position estimée (pointillé) : signalé, ce n'est pas une vérité
  const n = await page.evaluate(() => /** @type {{ holes: { est?: boolean }[] }} */ (window.__c50?.state).holes.length);
  await page.fill("#fShots", String(n)); await page.locator("#fShots").blur();
  await page.evaluate(() => { const h = /** @type {{ holes: { est?: boolean }[] }} */ (window.__c50?.state).holes[0]; if (h) h.est = true; });
  const t = await avertit();
  assert.match(t, /Série 1 : 1 coup en position estimée/);
  assert.doesNotMatch(t, /trous placés pour|est vide/);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

// ---------- v51 : changer « Coups » n'efface plus les corrections ----------
/** Trous d'une série, arrondis au dixième de pixel. @param {import("playwright").Page} page @param {number} k */
const trousSerie = (page, k) => page.evaluate(n => JSON.stringify(/** @type {{ holes: { x: number, y: number, s?: number, manual?: boolean }[] }} */ (window.__c50?.state).holes
  .filter(h => (h.s || 0) === n).map(h => [Math.round(h.x * 10), Math.round(h.y * 10), !!h.manual])), k);

test("v51 : « Coups » changé après une correction à la main : la série n'est pas redétectée, rien n'est effacé", async () => {
  const { contexte, page, erreurs } = await telephone();
  await page.fill("#fShots", "5"); await page.locator("#fShots").blur();
  await page.setInputFiles("#fileCam", photo20(1)); await serieVue(page, 0);
  // trou ajouté à la main (comme un toucher en mode ajout)
  await page.evaluate(() => { const e = /** @type {{ holes: { x: number, y: number, s?: number, manual?: boolean }[] }} */ (window.__c50?.state);
    const h = e.holes[0]; if (h) e.holes.push({ x: h.x + 120, y: h.y + 80, s: 0, manual: true }); });
  const avant = await trousSerie(page, 0);
  await page.fill("#fShots", "6"); await page.locator("#fShots").blur();
  await page.waitForFunction(() => /trous de la série 1 gardés/.test(document.getElementById("hint")?.textContent || ""));
  assert.equal(await trousSerie(page, 0), avant);
  // « Détecter les impacts » relance quand même la détection, à la demande
  await page.click("#bDetect");
  assert.notEqual(await trousSerie(page, 0), avant);
  // série non retouchée depuis cette détection : « Coups » relance la détection comme avant
  const pile = () => page.evaluate(() => /** @type {{ undo: unknown[] }} */ (window.__c50?.state).undo.length);
  const n0 = await pile();
  await page.fill("#fShots", "5"); await page.locator("#fShots").blur();
  await page.waitForTimeout(300);
  assert.equal(await pile(), n0 + 1);   // nouvelle détection (annulable), comme avant la v51
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("v51 : « Coups » changé en revue d'une ancienne série d'un lot : ses trous restent, le nombre est retenu", async () => {
  const { contexte, page, erreurs } = await telephone();
  await page.fill("#fShots", "5"); await page.locator("#fShots").blur();
  await page.setInputFiles("#fileLot", [1, 2, 3].map(photo20));
  await page.click("#lotGo");
  await page.waitForFunction(() => document.getElementById("lotBox")?.hidden === true, null, { timeout: 120000 });
  await page.click("#lotPrev");
  await page.waitForFunction(() => /Série 2/.test(document.getElementById("lotLbl")?.textContent || ""));
  const avant = await trousSerie(page, 1);
  await page.fill("#fShots", "6"); await page.locator("#fShots").blur();
  await page.waitForFunction(() => /trous de la série 2 gardés/.test(document.getElementById("hint")?.textContent || ""));
  assert.equal(await trousSerie(page, 1), avant);
  assert.match(await page.textContent("#lotInfo") || "", /pour 6 coups annoncés/);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("v52 : un cercle en pointillé se confirme d'un toucher (✓ ou toucher en Déplacer), R50/R90 affichés, rapport PDF d'une page", async () => {
  const { contexte, page, erreurs } = await telephone();
  await page.fill("#fShots", "5"); await page.locator("#fShots").blur();
  await page.setInputFiles("#fileCam", photo20(1));
  await page.waitForFunction(() => { const e = /** @type {{ sample: boolean, holes: unknown[] } | undefined} */ (window.__c50?.state); return !!e && !e.sample && e.holes.length > 1; }, null, { timeout: PRET_MS });
  await page.waitForTimeout(500);
  assert.match(await page.textContent("#dispBody") || "", /R50 · 50 % des coups.*R90 · 90 % des coups/s);
  /** @returns {Promise<number>} */
  const aVerifier = async () => (await page.isHidden("#stDoute")) ? 0 : Number((/(\d+) à vérifier/.exec(await page.textContent("#stDoute") || "") || [])[1]);
  const doutesCordon = await aVerifier();
  // deux trous passent en pointillé (comme une position estimée) ; un changement de réglage redessine
  await page.evaluate(() => { const e = /** @type {{ holes: { est?: boolean, split?: boolean }[] }} */ (window.__c50?.state); e.holes[0].est = true; e.holes[1].split = true; });
  await page.selectOption("#fHand", "gauche"); await page.dispatchEvent("#fHand", "input");
  assert.match(await page.textContent("#douteBox") || "", /À confirmer : cercles en pointillé.*Coup 1, série 1 · position estimée dans une déchirure.*Coup 2, série 1 · séparé d'un trou groupé/s);
  assert.equal(await aVerifier(), doutesCordon);   // la barre Stand ne compte que les coups près d'un cordon (fourchette), comme en v46
  const nAvant = await page.evaluate(() => /** @type {{ holes: unknown[] }} */ (window.__c50?.state).holes.length);
  await page.click('#douteBox button[data-ok="0"]');
  const est0 = await page.evaluate(() => { const h = /** @type {{ holes: { est?: boolean, x: number }[] }} */ (window.__c50?.state).holes[0]; return !!h.est; });
  assert.equal(est0, false);
  assert.equal(await page.evaluate(() => /** @type {{ holes: unknown[] }} */ (window.__c50?.state).holes.length), nAvant);   // rien d'ajouté ni de retiré
  // le second : toucher sans glisser en mode Déplacer
  await page.click('button[data-mode="move"]');
  await page.locator("#cv").scrollIntoViewIfNeeded();
  const p = await page.evaluate(() => { const c = /** @type {{ state: { holes: { x: number, y: number }[] }, toScreen: (p: {x: number, y: number}) => {x: number, y: number} }} */ (/** @type {unknown} */ (window.__c50)); return c.toScreen(c.state.holes[1]); });
  const box = await page.locator("#cv").boundingBox(); assert.ok(box);
  await page.mouse.click(box.x + p.x, box.y + p.y);
  const h1 = await page.evaluate(() => { const h = /** @type {{ holes: { split?: boolean }[] }} */ (window.__c50?.state).holes[1]; return !!h.split; });
  assert.equal(h1, false);
  assert.doesNotMatch(await page.textContent("#douteBox") || "", /Coup [12], série 1 · (position|séparé)/);
  // « Annuler » remet le pointillé
  await page.click("#bUndo");
  assert.equal(await page.evaluate(() => !!(/** @type {{ holes: { split?: boolean }[] }} */ (window.__c50?.state).holes[1].split)), true);
  // rapport PDF de la séance en cours
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#bRapport")]);
  assert.match(dl.suggestedFilename(), /^rapport-c50-\d{4}-\d{2}-\d{2}\.pdf$/);
  const pdf = fs.readFileSync(/** @type {string} */ (await dl.path())).toString("latin1");
  assert.ok(pdf.startsWith("%PDF-1.4") && pdf.trimEnd().endsWith("%%EOF"));
  assert.equal((pdf.match(/\/Type \/Page\b/g) || []).length, 1);
  assert.match(await page.textContent("#rapMsg") || "", /Rapport PDF prêt/);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

/** v53 : charge une photo du banc par la galerie. @param {import("playwright").Page} page @param {string} f @param {string} coups */
async function photoBanc(page, f, coups) {
  await page.fill("#fShots", coups); await page.locator("#fShots").blur();
  await page.setInputFiles("#fileGal", path.join(RACINE, "tests/photos", f));
  await page.waitForFunction(() => { const e = /** @type {{ sample: boolean, holes: unknown[] } | undefined} */ (window.__c50?.state); return !!e && !e.sample && e.holes.length > 0; }, null, { timeout: PRET_MS });
  await page.waitForTimeout(500);
}
/** v53 : lance le second avis et attend sa fin. @param {import("playwright").Page} page */
async function secondAvis(page) {
  await page.click("#bAvis");
  await page.waitForFunction(() => { const b = document.getElementById("bAvis"); return b instanceof HTMLButtonElement && !b.disabled && /Second avis/.test(document.getElementById("hint")?.textContent || ""); }, null, { timeout: 120000 });
  return page.evaluate(() => { const e = /** @type {{ holes: { avis?: string }[], avisOublis?: unknown[] }} */ (window.__c50?.state);
    return { trous: e.holes.length, doutes: e.holes.filter(h => h.avis === "doute").length, recentrer: e.holes.filter(h => h.avis === "recentrer").length,
      oublis: (e.avisOublis || []).length, total: document.getElementById("sTot")?.textContent || "", hint: document.getElementById("hint")?.textContent || "" }; });
}

test("v53 : second avis sur la photo du 13/12 (jamais vue du modèle) : propositions comme la maquette, rien ne change sans réponse", async () => {
  const { contexte, page, erreurs } = await ouvrir();
  await photoBanc(page, "2026-12-13_photo1.jpg", "15");
  const avant = await page.evaluate(() => ({ n: /** @type {{ holes: unknown[] }} */ (window.__c50?.state).holes.length, total: document.getElementById("sTot")?.textContent || "" }));
  const r = await secondAvis(page);
  assert.match(r.hint, /^Second avis \(\d+,\d s\) : /);   // v60 : durée affichée avec le résultat
  // mesure du 27/12 (maquette validée) : 3 trous peut-être oubliés, 4 douteux, 1 à recentrer
  assert.deepEqual([r.oublis, r.doutes, r.recentrer], [3, 4, 1], r.hint);
  assert.equal(r.trous, avant.n); assert.equal(r.total, avant.total);   // le score reste celui de l'appli
  assert.match(await page.textContent("#douteBox") || "", /Second avis : 8 à examiner.*Trou peut-être oublié.*douteux.*à recentrer/s);
  // « oui » à un trou oublié, par un toucher sur son cercle : il est ajouté et compté
  await page.locator("#cv").scrollIntoViewIfNeeded();
  const p = await page.evaluate(() => { const c = /** @type {{ state: { avisOublis: {x: number, y: number}[] }, toScreen: (p: {x: number, y: number}) => {x: number, y: number} }} */ (/** @type {unknown} */ (window.__c50)); return c.toScreen(c.state.avisOublis[0]); });
  const box = await page.locator("#cv").boundingBox(); assert.ok(box);
  await page.mouse.click(box.x + p.x, box.y + p.y);
  assert.equal(await page.isVisible("#avisPop"), true);
  assert.match(await page.textContent("#avisQ") || "", /trou que l'appli n'a pas compté/);
  await page.click("#avisOui");
  assert.equal(await page.evaluate(() => /** @type {{ holes: unknown[] }} */ (window.__c50?.state).holes.length), avant.n + 1);
  // « non » à un trou douteux, depuis la liste : il est retiré
  await page.click('#douteBox button[aria-label="Non, retirer"]');
  assert.equal(await page.evaluate(() => /** @type {{ holes: unknown[] }} */ (window.__c50?.state).holes.length), avant.n);
  // « Annuler » remet le trou et sa question
  await page.click("#bUndo");
  assert.equal(await page.evaluate(() => /** @type {{ holes: { avis?: string }[] }} */ (window.__c50?.state).holes.filter(t => t.avis === "doute").length), 4);
  // une nouvelle détection efface le second avis (il ne vaut que pour les trous qu'il a jugés)
  await page.click("#bDetect");
  assert.deepEqual(await page.evaluate(() => { const e = /** @type {{ holes: { avis?: string }[], avisOublis?: unknown[] }} */ (window.__c50?.state); return [e.holes.filter(t => t.avis).length, (e.avisOublis || []).length]; }), [0, 0]);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("v54 : un coup à la fois en pointillé et douteux n'a qu'une ligne et une seule réponse (13/12, coups 5, 8, 10 et 11)", async () => {
  const { contexte, page, erreurs } = await ouvrir();
  await photoBanc(page, "2026-12-13_photo1.jpg", "15");
  await secondAvis(page);
  /** @returns {Promise<{ deux: number[], liste: string }>} */
  const etat = () => page.evaluate(() => ({
    deux: /** @type {{ holes: { avis?: string, split?: boolean, est?: boolean }[] }} */ (window.__c50?.state).holes.flatMap((h, i) => h.avis && (h.split || h.est) ? [i + 1] : []),
    liste: document.getElementById("douteBox")?.textContent || "" }));
  const a = await etat();
  assert.deepEqual(a.deux, [5, 8, 10, 11]);
  for (const n of a.deux) assert.doesNotMatch(a.liste, new RegExp(`Coup ${n}, série \\d+ · séparé`));   // plus dans « À confirmer »
  assert.match(a.liste, /Coup 5, douteux · séparé d'un trou groupé/);
  // « Oui, garder » : le coup n'attend plus rien, ni le second avis ni la confirmation de sa position
  await page.click('#douteBox button[data-avis-oui="t4"]');
  const h = await page.evaluate(() => /** @type {{ holes: { avis?: string, split?: boolean, est?: boolean }[] }} */ (window.__c50?.state).holes[4]);
  assert.ok(!h.avis && !h.split && !h.est, JSON.stringify(h));
  assert.deepEqual((await etat()).deux, [8, 10, 11]);
  // en mode Déplacer, un toucher sur le coup 8 pose une seule question, qui vaut aussi pour le pointillé
  await page.click('button[data-mode="move"]');
  await page.locator("#cv").scrollIntoViewIfNeeded();
  const p = await page.evaluate(() => { const c = /** @type {{ state: { holes: {x: number, y: number}[] }, toScreen: (p: {x: number, y: number}) => {x: number, y: number} }} */ (/** @type {unknown} */ (window.__c50)); return c.toScreen(c.state.holes[7]); });
  const box = await page.locator("#cv").boundingBox(); assert.ok(box);
  await page.mouse.click(box.x + p.x, box.y + p.y);
  assert.equal(await page.isVisible("#avisPop"), true);
  assert.match(await page.textContent("#avisQ") || "", /coup 8.*vaut pour les deux/s);
  await page.click("#avisOui");
  const h8 = await page.evaluate(() => /** @type {{ holes: { avis?: string, split?: boolean, est?: boolean }[] }} */ (window.__c50?.state).holes[7]);
  assert.ok(!h8.avis && !h8.split && !h8.est, JSON.stringify(h8));
  assert.deepEqual((await etat()).deux, [10, 11]);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("v54 : en revue d'un lot, les trous peut-être oubliés du second avis reviennent avec leur série après ◀ ▶", async () => {
  const { contexte, page, erreurs } = await ouvrir();
  const photos = [1, 2, 3].map(i => path.join(RACINE, "tests", "photos", `2026-12-11_photo${i}.jpg`));
  await page.fill("#fShots", "5"); await page.locator("#fShots").blur();
  await page.setInputFiles("#fileLot", photos);
  await page.evaluate(() => document.querySelectorAll("#lotList input[data-c]").forEach((e, i) => {
    if (!(e instanceof HTMLInputElement)) return;
    e.value = String([5, 4, 11][i]); e.dispatchEvent(new Event("input", { bubbles: true }));
  }));
  await page.click("#lotGo");
  await page.waitForFunction(() => document.getElementById("lotBox")?.hidden === true, null, { timeout: 120000 });
  const r = await secondAvis(page);
  assert.ok(r.oublis >= 1, r.hint);
  const avant = await page.evaluate(() => /** @type {{ avisOublis: {x: number, y: number}[] }} */ (/** @type {unknown} */ (window.__c50?.state)).avisOublis);
  const liste = async () => ((await page.textContent("#douteBox")) || "").match(/Second avis : (\d+) à examiner/)?.[1] || "0";
  const n = await liste();
  await page.click("#lotPrev"); await page.waitForFunction(() => /** @type {{ curSeries: number } | undefined} */ (window.__c50?.state)?.curSeries === 1, null, { timeout: 30000 });
  assert.equal(await liste(), "0");   // la série 2 n'a pas de second avis : rien de la photo 3 sur la photo 2
  await page.click("#lotNext"); await page.waitForFunction(() => /** @type {{ curSeries: number } | undefined} */ (window.__c50?.state)?.curSeries === 2, null, { timeout: 30000 });
  await page.waitForTimeout(200);
  const apres = await page.evaluate(() => /** @type {{ avisOublis: {x: number, y: number}[] }} */ (/** @type {unknown} */ (window.__c50?.state)).avisOublis);
  assert.equal(apres.length, avant.length);
  apres.forEach((o, j) => assert.ok(Math.hypot(o.x - avant[j].x, o.y - avant[j].y) < 0.5, `${JSON.stringify(o)} / ${JSON.stringify(avant[j])}`));
  assert.equal(await liste(), n);
  // et « Oui, ajouter » fonctionne toujours après le retour
  const t = await page.evaluate(() => /** @type {{ holes: unknown[] }} */ (window.__c50?.state).holes.length);
  await page.click('#douteBox button[data-avis-oui="o0"]');
  assert.equal(await page.evaluate(() => /** @type {{ holes: { s?: number }[] }} */ (window.__c50?.state).holes.length), t + 1);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("v53 : second avis hors ligne après un premier usage en ligne (modèle gardé dans son cache, qui survit aux mises à jour)", async () => {
  const { contexte, page, erreurs } = await ouvrir();
  await swActif(page); await page.reload(); await appliPrete(page);
  await photoBanc(page, "2026-12-24_photo1.jpg", "10");
  const enLigne = await secondAvis(page);
  assert.doesNotMatch(enLigne.hint, /indisponible/);
  assert.ok(await page.evaluate(() => caches.has("pointage-c50-modele-1")));
  await contexte.setOffline(true);
  await page.reload(); await appliPrete(page);
  await photoBanc(page, "2026-12-24_photo1.jpg", "10");
  const horsLigne = await secondAvis(page);
  assert.doesNotMatch(horsLigne.hint, /indisponible/);
  assert.deepEqual([horsLigne.oublis, horsLigne.doutes, horsLigne.recentrer], [enLigne.oublis, enLigne.doutes, enLigne.recentrer]);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("v59 : page isolée par le service worker, second avis sur plusieurs cœurs, mêmes propositions qu'avec un seul", async () => {
  const { contexte, page, erreurs } = await ouvrir();
  /** @type {string[]} */ const refus = [];
  page.on("requestfailed", r => refus.push(`${r.url()} ${r.failure()?.errorText}`));
  const etat = () => page.evaluate(() => ({ iso: self.crossOriginIsolated, coeurs: Math.min(4, navigator.hardwareConcurrency || 1),
    diag: document.getElementById("diagEcran")?.textContent || "",
    polices: [...new Set([...document.fonts].filter(f => f.status === "loaded").map(f => f.family))].sort().join(",") }));
  /** @param {import("playwright").Page} p */
  const positions = p => p.evaluate(() => { const e = /** @type {{ holes: { x: number, y: number, avis?: string }[], avisOublis?: { x: number, y: number }[] }} */ (window.__c50?.state);
    return { avis: e.holes.map(h => h.avis || "").join(","), oublis: (e.avisOublis || []).map(o => [+o.x.toFixed(1), +o.y.toFixed(1)]) }; });
  // première ouverture : la page ne vient pas encore du service worker, elle n'est pas isolée (un seul cœur, comme en v57)
  const e1 = await etat();
  assert.equal(e1.iso, false);
  await photoBanc(page, "2026-12-13_photo1.jpg", "15");
  const un = await secondAvis(page), pos1 = await positions(page);
  await swActif(page); await page.reload(); await appliPrete(page);
  const e2 = await etat();
  assert.equal(e2.iso, true);
  assert.match(e2.diag, new RegExp(`second avis sur ${e2.coeurs} cœur`));
  await page.waitForFunction(() => document.fonts.status === "loaded");
  assert.equal((await etat()).polices, e1.polices);   // les polices de Google passent toujours (COEP « credentialless »)
  await photoBanc(page, "2026-12-13_photo1.jpg", "15");
  const plusieurs = await secondAvis(page);
  assert.deepEqual([plusieurs.oublis, plusieurs.doutes, plusieurs.recentrer, plusieurs.total], [un.oublis, un.doutes, un.recentrer, un.total]);
  assert.deepEqual(await positions(page), pos1);
  // hors ligne : toujours isolée (en-têtes ajoutés aux réponses du cache)
  await contexte.setOffline(true);
  await page.reload(); await appliPrete(page);
  assert.equal((await etat()).iso, true);
  assert.deepEqual(refus.filter(r => !/fonts\.g/.test(r)), []);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("v55 : flèches ◀ ▶ entre les séances du filtre, nuage cumulé d'une seule combinaison, séance retirée du nuage", async () => {
  const { contexte, page, erreurs } = await ouvrir();
  // vraies positions du banc (vérités 11/10, 06/11, 23/10) et une séance d'un autre tireur
  const v = (/** @type {string} */ d) => JSON.parse(fs.readFileSync(path.join(__dirname, `verite-${d}.json`), "utf8")).shots;
  const seances = [
    { id: "a1", date: "2026-10-11", arme: "P320 X-Five", caliberMm: 9, distanceM: 25, series: 5, shots: v("2026-10-11") },
    { id: "a2", date: "2026-11-06", arme: "P320 X-Five", caliberMm: 9, distanceM: 25, series: 30, shots: v("2026-11-06") },
    { id: "b1", date: "2026-10-23", arme: "P320 X-Carry", caliberMm: 9, distanceM: 15, series: 6, shots: v("2026-10-23") },
    { id: "t-Paul-1", date: "2026-12-15", tireur: "Paul", arme: "45", caliberMm: 11.43, distanceM: 25, series: 1, shots: v("2026-12-15") } ];
  const f = path.join(TMP, "nuage.json");
  fs.writeFileSync(f, JSON.stringify({ app: "pointage-c50", v: 1, sessions: seances }));
  await page.setInputFiles("#fRestore", f);
  await page.waitForFunction(() => (document.getElementById("restoreMsg")?.textContent || "").length > 0);
  await page.click("#tab-hi");
  await page.selectOption("#hArme", "P320 X-Five");
  await page.click("#histBody tr[data-id='a2']");
  assert.match(await page.textContent(".hnav") || "", /06\/11\/2026.*séance 2 sur 2/s);
  assert.equal(await page.isDisabled("#bNextS"), true);
  await page.click("#bPrevS");
  assert.match(await page.textContent(".hnav") || "", /11\/10\/2026.*séance 1 sur 2/s);
  assert.equal(await page.getAttribute("#histBody tr[data-id='a1']", "aria-selected"), "true");
  // glisser vers la gauche sur la cible : séance suivante
  await page.locator("#dPlot").scrollIntoViewIfNeeded();
  const b = await page.locator("#dPlot").boundingBox(); assert.ok(b);
  await page.mouse.move(b.x + b.width*0.8, b.y + b.height/2); await page.mouse.down(); await page.mouse.move(b.x + b.width*0.2, b.y + b.height/2); await page.mouse.up();
  assert.match(await page.textContent(".hnav") || "", /06\/11\/2026/);
  // nuage, filtre mélangé : pas de dessin, une combinaison à choisir
  await page.selectOption("#hArme", "");
  await page.click("#hVueN");
  assert.match(await page.textContent("#detail") || "", /Ce filtre mélange 2 tireurs, 3 armes, 2 distances/);
  assert.equal(await page.locator("#detail svg").count(), 0);
  await page.click("#detail [data-combo='0']");
  assert.equal(await page.inputValue("#hArme"), "P320 X-Five");
  assert.equal(await page.inputValue("#hDist"), "25");
  assert.equal(await page.locator("#detail svg").count(), 1);
  const imp = () => page.evaluate(() => document.querySelector("#detail .hsum strong")?.textContent);
  assert.equal(await imp(), "60");
  // R50 et R90 : même calcul que le module score sur les 60 coups
  const attendu = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("c50_seances") || "[]").filter((/** @type {{arme: string}} */ x) => x.arme === "P320 X-Five");
    const pts = s.flatMap((/** @type {{shots: number[][]}} */ x) => x.shots.map(p => ({ x: p[0], y: p[1] })));
    const cs = /** @type {(p: {x: number, y: number}[], c: number, d: number) => {r50?: number, r90?: number}} */ (window.__c50?.computeStats);
    const st = cs(pts, 9, 25); return [st.r50, st.r90].map(v => (v ?? 0).toFixed(1).replace(".", ",")); });
  const leg = await page.textContent(".nleg") || "";
  assert.ok(leg.includes(`R50 : ${attendu[0]} mm`) && leg.includes(`R90 : ${attendu[1]} mm`), leg);
  // décocher une séance la retire du nuage et l'écrit dans le stockage ; recocher retire le champ
  await page.click("#detail input[data-nid='a1']");
  assert.equal(await imp(), "30");
  let st = await page.evaluate(() => JSON.parse(localStorage.getItem("c50_seances") || "[]"));
  assert.equal(st.find((/** @type {{id: string}} */ s) => s.id === "a1").horsNuage, true);
  await page.click("#detail input[data-nid='a1']");
  assert.equal(await imp(), "60");
  st = await page.evaluate(() => JSON.parse(localStorage.getItem("c50_seances") || "[]"));
  assert.equal("horsNuage" in st.find((/** @type {{id: string}} */ s) => s.id === "a1"), false);
  // « 5 dernières » sur 2 séances : rien ne change ; retour à « Une séance »
  await page.click("#detail [data-n='5']"); assert.equal(await imp(), "60");
  await page.click("#hVueS");
  assert.equal(await page.locator(".hnav").count(), 1);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("v56 : réglage de la hausse sous le nuage ; date du dernier réglage notée sur l'arme", async () => {
  const { contexte, page, erreurs } = await ouvrir();
  const v = (/** @type {string} */ d) => JSON.parse(fs.readFileSync(path.join(__dirname, `verite-${d}.json`), "utf8")).shots;
  const seances = [
    { id: "a1", date: "2026-10-11", arme: "P320 X-Five Legion", caliberMm: 9, distanceM: 25, series: 5, shots: v("2026-10-11") },
    { id: "a2", date: "2026-11-06", arme: "P320 X-Five Legion", caliberMm: 9, distanceM: 25, series: 30, shots: v("2026-11-06") },
    { id: "a3", date: "2026-11-15", arme: "P320 X-Five Legion", caliberMm: 9, distanceM: 25, series: 9, shots: v("2026-11-15") } ];
  const f = path.join(TMP, "hausse.json");
  fs.writeFileSync(f, JSON.stringify({ app: "pointage-c50", v: 1, sessions: seances }));
  await page.setInputFiles("#fRestore", f);
  await page.waitForFunction(() => (document.getElementById("restoreMsg")?.textContent || "").length > 0);
  await page.click("#tab-hi");
  await page.click("#hVueN");
  const corr = () => page.textContent("#detail .corr");
  assert.match(await corr() || "", /^Réglage de la hausse : (ne touche à rien\. Ton point moyen est à \d+ mm|corrige de )/);   // v57 : texte sans statistique
  assert.match(await page.textContent("#detail .corr + .note") || "", /Indique la valeur d'un clic/);   // aucune valeur de clic supposée
  // date du réglage : seules les séances de ce jour ou après comptent, la date est gardée sur l'arme
  await page.selectOption("#nHausse", "2026-11-06");   // v57 : choisie parmi les séances (première séance tirée après le réglage)
  assert.match(await corr() || "", /^Réglage de la hausse depuis la séance du 06\/11\/2026 : /);
  assert.match(await page.textContent("#detail .corr + .note") || "", /^Sur 2 séances\./);
  const tir = await page.evaluate(() => JSON.parse(localStorage.getItem("c50_tireurs") || "[]"));
  assert.equal(tir[0].armes.find((/** @type {{arme: string}} */ a) => a.arme === "P320 X-Five Legion").hausse, "2026-11-06");
  await page.selectOption("#nHausse", "2026-11-15");
  assert.match(await corr() || "", /ne touche à rien pour l'instant\. Un seul jour de tir depuis ce réglage/);
  await page.selectOption("#nHausse", "");
  assert.match(await corr() || "", /^Réglage de la hausse : /);
  // valeur d'un clic notée sur l'arme : nombre de clics affiché
  await page.evaluate(() => { const t = JSON.parse(localStorage.getItem("c50_tireurs") || "[]"); t[0].armes.find((/** @type {{arme: string}} */ a) => a.arme === "P320 X-Five Legion").click = 0.1; localStorage.setItem("c50_tireurs", JSON.stringify(t)); });
  await page.reload(); await appliPrete(page); await page.click("#tab-hi"); await page.click("#hVueN");
  assert.match(await page.textContent("#detail .corr + .note") || "", /Clic de 0,10 mrad \(réglage de l'arme\)/);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("v57 : une journée = une mesure, seuil de Student ; la date du réglage survit à « Ajouter cette arme » et à la restauration", async () => {
  const { contexte, page, erreurs } = await ouvrir();
  const v = (/** @type {string} */ d) => JSON.parse(fs.readFileSync(path.join(__dirname, `verite-${d}.json`), "utf8")).shots;
  const s15 = v("2026-11-15"), A = "P320 X-Five Legion";
  const seances = [
    { id: "b1", date: "2026-11-06", arme: A, caliberMm: 9, distanceM: 25, series: 30, shots: v("2026-11-06") },
    { id: "b2", date: "2026-11-15", arme: A, caliberMm: 9, distanceM: 25, series: 3, shots: s15.slice(0, 5) },
    { id: "b3", date: "2026-11-15", arme: A, caliberMm: 9, distanceM: 25, series: 3, shots: s15.slice(5, 10) },
    { id: "b4", date: "2026-11-15", arme: A, caliberMm: 9, distanceM: 25, series: 3, shots: s15.slice(10) } ];
  // le téléphone connaît déjà l'arme, sans date ; la sauvegarde porte la date du réglage
  await page.evaluate(a => { const t = JSON.parse(localStorage.getItem("c50_tireurs") || "[]"); t[0].armes.push({arme: a, cal: "9.0", dist: 25}); localStorage.setItem("c50_tireurs", JSON.stringify(t)); }, A);
  await page.reload(); await appliPrete(page);
  const f = path.join(TMP, "hausse57.json");
  fs.writeFileSync(f, JSON.stringify({ app: "pointage-c50", v: 1, sessions: seances,
    tireurs: [{ nom: "Moi", armes: [{ arme: A, cal: "9.0", dist: 25, click: 1.37, unit: "moa", hausse: "2026-11-06" }] }] }));
  await page.setInputFiles("#fRestore", f);
  await page.waitForFunction(() => (document.getElementById("restoreMsg")?.textContent || "").length > 0);
  const hausse = () => page.evaluate(a => JSON.parse(localStorage.getItem("c50_tireurs") || "[]")[0].armes.find((/** @type {{arme: string}} */ x) => x.arme === a)?.hausse, A);
  assert.equal(await hausse(), "2026-11-06");
  assert.equal(await page.evaluate(a => JSON.parse(localStorage.getItem("c50_tireurs") || "[]")[0].armes.find((/** @type {{arme: string}} */ x) => x.arme === a)?.click, A), 1.37);
  await page.click("#tab-hi"); await page.click("#hVueN");
  const corr = () => page.textContent("#detail .corr");
  const c = await corr() || "";
  // la v56 conseillait 3 clics à droite et 3 vers le bas : 2 jours qui se contredisent ne suffisent pas
  assert.match(c, /^Réglage de la hausse depuis la séance du 06\/11\/2026 : ne touche à rien\. Ton point moyen est à \d+ mm à gauche et \d+ mm en haut du centre, mais cet écart n'est pas assez net/);
  assert.match(await page.textContent("#detail .corr + .note") || "", /^Sur 4 séances, 2 jours de tir\./);
  // réglage fait à la fin du 06/11 : on choisit la séance d'après, il ne reste qu'un jour, pas de conseil
  await page.selectOption("#nHausse", "2026-11-15");
  assert.match(await corr() || "", /ne touche à rien pour l'instant\. Un seul jour de tir depuis ce réglage \(3 séances, 1 jour de tir\)/);
  await page.selectOption("#nHausse", "2026-11-06");
  // « ＋ Ajouter cette arme » (onglet Analyse) met l'arme à jour sans effacer la date
  await page.click("#tab-an");
  await page.fill("#fArme", A); await page.selectOption("#fCal", "9.0");
  await page.click("#bArmeAdd");
  assert.equal(await hausse(), "2026-11-06");
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("v58 : cible photographiée couchée (27/12) : remise droite par les chiffres, quart de tour à la main, séance enregistrée tournée", async () => {
  const { contexte, page, erreurs } = await ouvrir();
  const p24 = path.join(RACINE, "tests", "photos", "2026-12-24_photo1.jpg");
  /** @returns {Promise<{ w: number, h: number, shots: { x: number, y: number }[] }>} */
  const etat = () => page.evaluate(() => { const c = /** @type {{ state: { img: HTMLCanvasElement }, currentShots: () => { x: number, y: number }[] }} */ (/** @type {unknown} */ (window.__c50));
    return { w: c.state.img.width, h: c.state.img.height, shots: c.currentShots() }; });
  const charge = async (/** @type {string} */ f) => {
    await page.evaluate(() => { /** @type {{ prev?: unknown }} */ (/** @type {unknown} */ (window)).prev = /** @type {{ img?: HTMLCanvasElement } | undefined} */ (window.__c50?.state)?.img; });
    await page.setInputFiles("#fileGal", f);
    await page.waitForFunction(() => /** @type {{ img?: HTMLCanvasElement } | undefined} */ (window.__c50?.state)?.img !== /** @type {{ prev?: unknown }} */ (/** @type {unknown} */ (window)).prev, null, { timeout: 60000 });
    await page.waitForTimeout(300);
  };
  await page.fill("#fShots", "10");
  await charge(p24); const droite = await etat();
  assert.ok(droite.h > droite.w); assert.ok(droite.shots.length >= 9);   // 9 sur 10 au banc en rendu normal (trou sur le « 7 »)
  assert.doesNotMatch(await page.textContent("#hint") || "", /remise droite/);
  assert.equal(await page.isHidden("#bQuart"), false);
  // même photo couchée, haut de la cible à droite, comme celle du 27/12 (tournée dans la page, en PNG : pixels identiques)
  const b64 = await page.evaluate(async () => { const im = new Image(); im.src = "tests/photos/2026-12-24_photo1.jpg"; await im.decode();
    const c = document.createElement("canvas"); c.width = im.naturalHeight; c.height = im.naturalWidth; const x = c.getContext("2d");
    if (!x) throw new Error("canvas"); x.translate(c.width, 0); x.rotate(Math.PI/2); x.drawImage(im, 0, 0);
    return c.toDataURL("image/png").slice(22); });
  const couchee = path.join(TMP, "couchee-24.png"); fs.writeFileSync(couchee, Buffer.from(b64, "base64"));
  await charge(couchee); const redressee = await etat();
  assert.match(await page.textContent("#hint") || "", /Photo remise droite/);
  assert.ok(redressee.h > redressee.w, "photo pas remise droite");
  assert.equal(redressee.shots.length, droite.shots.length);
  for (const s of droite.shots) assert.ok(redressee.shots.some(t => Math.hypot(t.x - s.x, t.y - s.y) <= 1.5), `coup ${JSON.stringify(s)} perdu`);
  // le partage recopie la photo droite, dans le même sens que les coups
  const { doc } = await fichierPartage(page);
  assert.ok(doc.photos[0].hauteur > doc.photos[0].largeur);
  // « ↻ Quart de tour » : la photo tourne encore d'un quart, puis revient droite après trois de plus
  await page.click("#bQuart"); await page.waitForFunction(() => { const i = /** @type {{ img?: HTMLCanvasElement } | undefined} */ (window.__c50?.state)?.img; return !!i && i.width > i.height; });
  assert.match(await page.textContent("#hint") || "", /Photo tournée d'un quart de tour/);
  for (let k = 0; k < 3; k++){ const avant = await etat(); await page.click("#bQuart");
    await page.waitForFunction(w => { const i = /** @type {{ img?: HTMLCanvasElement } | undefined} */ (window.__c50?.state)?.img; return !!i && i.width !== w; }, avant.w); }
  const fin = await etat(); assert.ok(fin.h > fin.w); assert.equal(fin.shots.length, droite.shots.length);
  // séance enregistrée couchée : ↻ dans l'historique tourne ses coups autour du centre, points inchangés
  await enregistre(page);
  const [s0] = await historique(page);
  await page.click("#tab-hi"); await page.click("#histBody tr[data-id]");
  const pts = () => page.evaluate(() => document.getElementById("detail")?.querySelector("h2 + p + p")?.textContent || "");
  const avantPts = (await pts()).match(/(\d+) pts/)?.[1];
  await page.click("#bTourD");
  await page.waitForFunction(() => /quart de tour vers la droite/.test(document.getElementById("dTourMsg")?.textContent || ""));
  const [s1] = await historique(page);
  /** @type {number[][]} */ const a = /** @type {number[][]} */ (s0.shots), b = /** @type {number[][]} */ (s1.shots);
  a.forEach((p, i) => { assert.equal(b[i]?.[0], p[1] + 0); assert.equal(b[i]?.[1], -p[0] + 0); assert.equal(b[i]?.[2], p[2]); });
  assert.equal((await pts()).match(/(\d+) pts/)?.[1], avantPts);
  await page.click("#bTourG"); await page.waitForFunction(() => /vers la gauche/.test(document.getElementById("dTourMsg")?.textContent || ""));
  assert.deepEqual((await historique(page))[0].shots, s0.shots);
  assert.deepEqual(erreurs, []);
  await contexte.close();
});

test("v63 : une photo à la fin : « Coups » repris, second avis lancé seul, questions une à une, mode par séries inchangé", async () => {
  const { contexte, page, erreurs } = await ouvrir();
  // par défaut, mode par séries : rien ne change pour qui ne choisit pas la photo unique
  assert.equal(await page.isHidden("#puAvant"), true);
  assert.equal(await page.isVisible("#bNext"), true);
  await page.click('#puMode button[data-pu="unique"]');
  await page.click("#puPlus"); await page.click("#puPlus");   // 0 → 2 puis réglé à 20 au clavier
  await page.fill("#fShots", "20"); await page.locator("#fShots").dispatchEvent("change");
  assert.deepEqual(JSON.parse(await page.evaluate(() => localStorage.getItem("c50_mode") || "null")), { mode: "unique", coups: 20 });
  // nouvelle ouverture : le mode et le nombre de coups sont repris
  await page.reload(); await appliPrete(page);
  assert.equal(await page.textContent("#puNb"), "20");
  assert.equal(await page.isHidden("#bNext"), true);
  // X-Five du 30/12, série 4 seule (20 coups) : mesure du 31/12, 17 trous, 3 non trouvés, 1 trou peut-être oublié
  await page.setInputFiles("#fileGal", path.join(RACINE, "tests/photos/2026-12-30_xfive_serie4.jpg"));
  await page.waitForFunction(() => /^Second avis \(/.test(document.getElementById("hint")?.textContent || ""), null, { timeout: 120000 });
  await page.waitForFunction(() => /question du second avis/.test(document.getElementById("puQtxt")?.textContent || ""));
  assert.match(await page.textContent("#puEtat") || "", /^17 trous trouvés sur 20 coups\. 3 non trouvés/);
  assert.equal(await page.textContent("#puTot"), "146 à 177points sur 200");
  // contrôle du 31/12 : les boutons photo de la barre d'outils ne contournent pas « Coups » ni « Nouvelle cible »
  assert.equal(await page.isHidden('.stagecard label[for="fileCam"]'), true);
  assert.equal(await page.isHidden('.stagecard label[for="fileGal"]'), true);
  // contrôle du 31/12 : « Coups » tapé au clavier relance la détection (trous pas retouchés), puis le second avis
  await page.fill("#fShots", "19"); await page.locator("#fShots").blur();
  await page.waitForFunction(() => /question du second avis/.test(document.getElementById("puQtxt")?.textContent || ""), null, { timeout: 120000 });
  await page.fill("#fShots", "20"); await page.locator("#fShots").blur();
  await page.waitForFunction(() => /question du second avis/.test(document.getElementById("puQtxt")?.textContent || "") && /sur 20 coups/.test(document.getElementById("puEtat")?.textContent || ""), null, { timeout: 120000 });
  assert.match(await page.textContent("#puEtat") || "", /^17 trous trouvés sur 20 coups\. 3 non trouvés/);
  await page.click("#puRep");
  assert.equal(await page.isVisible("#puDlg"), true);
  assert.equal(await page.textContent("#puDlgT"), "Question 1 sur 1");
  await page.click("#puOui");
  assert.equal(await page.isHidden("#puDlg"), true);
  assert.match(await page.textContent("#puEtat") || "", /^18 trous trouvés sur 20 coups\. 2 non trouvés/);
  assert.equal(await page.textContent("#puTot"), "155 à 176points sur 200");
  // « Coups » changé après une réponse : trous gardés (corrigés à la main), le second avis n'est pas relancé, la réponse reste
  await page.click("#puPlus"); await page.click("#puMoins"); await page.waitForTimeout(800);
  assert.equal(await page.textContent("#puQtxt"), "Le second avis n'a plus de question.");
  assert.equal(await page.evaluate(() => /** @type {{ holes: unknown[] }} */ (window.__c50?.state).holes.length), 18);
  await page.click("#puSave");
  await page.waitForFunction(() => /Séance enregistrée : 18 impacts/.test(document.getElementById("puMsg")?.textContent || ""));
  // retour au mode par séries : boutons de série de nouveau là
  await page.click('#puMode button[data-pu="series"]');
  assert.equal(await page.isVisible("#bNext"), true);
  assert.equal(await page.isHidden("#puRes"), true);
  // contrôle du 31/12 : sans nombre retenu en photo unique, « Coups » est repris de la dernière séance enregistrée
  await page.evaluate(() => localStorage.setItem("c50_mode", JSON.stringify({ mode: "unique" })));
  await page.reload(); await appliPrete(page);
  assert.equal(await page.textContent("#puNb"), "18");
  assert.match(await page.textContent("#puNote") || "", /^Repris de ta dernière séance \(\d{4}-\d{2}-\d{2}\)/);
  // recontrôle du 31/12 : ce nombre compte les trous enregistrés ; il est confirmé une fois avant la photo
  assert.match(await page.textContent("#puNote") || "", /18 trous enregistrés ; si des coups n'avaient pas été trouvés, il y en avait plus/);
  assert.equal(await page.textContent("#puGo"), "Confirme d'abord le nombre de coups");
  const [choix] = await Promise.all([page.waitForEvent("filechooser", { timeout: 1500 }).catch(() => null), page.click("#puGo")]);
  assert.equal(choix, null, "la photo ne doit pas s'ouvrir avant la confirmation");
  const [choixG] = await Promise.all([page.waitForEvent("filechooser", { timeout: 1500 }).catch(() => null), page.click("#puGal")]);
  assert.equal(choixG, null);
  await page.click("#puNb");
  assert.equal(await page.textContent("#puGo"), "📷 Photographier la cible");
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("c50_mode") || "{}").coups), 18);
  // nombre repris de la dernière cible en photo unique : pas de confirmation
  await page.reload(); await appliPrete(page);
  assert.equal(await page.textContent("#puNb"), "18");
  assert.match(await page.textContent("#puNote") || "", /^Repris de ta dernière cible/);
  assert.equal(await page.textContent("#puGo"), "📷 Photographier la cible");
  // confirmation aussi par − / +
  await page.evaluate(() => localStorage.setItem("c50_mode", JSON.stringify({ mode: "unique" })));
  await page.reload(); await appliPrete(page);
  assert.equal(await page.textContent("#puGo"), "Confirme d'abord le nombre de coups");
  await page.click("#puPlus");
  assert.equal(await page.textContent("#puNb"), "19");
  assert.equal(await page.textContent("#puGo"), "📷 Photographier la cible");
  assert.deepEqual(erreurs, []);
  await contexte.close();
});
