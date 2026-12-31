// Test de non-régression de la détection. Rejoue les séances réelles et compare aux résultats de référence :
//   02/10/2026, 10 m : 3 photos de 10 coups, référence tests/attendu.json
//   04/10/2026, 25 m : 2 photos de 10 coups, référence tests/attendu-2026-10-04.json
//   DDM4 .300 BLK, 25 m : 3 photos de 5 coups, référence tests/attendu-ddm4-300blk.json
//     (comptage de l'utilisateur à la jauge : 50, 50, 49 = 149)
//   11/10/2026, 25 m : 5 photos (10 + 5 + 5 + 5 + 5 coups), référence tests/attendu-2026-10-11.json
//     et vérité terrain tests/verite-2026-10-11.json : les 30 positions de l'utilisateur après correction.
//     Banc d'essai : on compte les coups retrouvés à 3 mm près dans la bonne série. Le plancher (28 sur 30,
//     4 en trop au plus) est le niveau de la v14 : le test échoue s'il recule, pas s'il progresse.
//   23/10/2026, 15 m, P320 X-Carry, fond bleu : 6 photos de 5 coups, référence tests/attendu-2026-10-23.json et vérité
//     terrain tests/verite-2026-10-23.json. v20 : 27 sur 30, 5 en trop (dont 3 faux trous sur l'ombre du haut du carton,
//     en série 5) ; v21 : l'ombre est rejetée, 27 sur 30 et 3 en trop ; v22 : rotation juste, 28 sur 30 et 2 en trop,
//     plancher actuel.
// v29 : séance du 06/11/2026 (30 photos de la caméra en mode Longue-Vue, cible à 10 blanc, un coup par photo), vérité terrain
//     tests/verite-2026-11-06.json saisie par l'utilisateur avec l'import par lot. 14 sur 30, 19 en trop. La série 21 (balle
//     notée dans le trou de la série 19, sans trace nouvelle) ne peut être retrouvée par aucune méthode.
// v30 : recalage entre photos par l'image (relief des cordons, chiffres et trous) et, pour les photos à la longue-vue,
//     contrôle par la photo précédente. 06/11 : 27 sur 30, 3 en trop ; 23/10 : 29 sur 30, 1 en trop ; 01/11 : 5 sur 5,
//     1 en trop. Le décalage entre photos du 06/11 retombe sous 1 mm : son plafond particulier (3,5 mm) est retiré.
// v31 : pour les photos à la longue-vue, le contrôle par la photo précédente porte sur le changement de COULEUR (recalage
//     fin, flou égalisé par zones, chiffres et anciens trous comptés moins) et non plus sur le seul assombrissement : le
//     15/11, à fond clair, les trous du visuel noir éclaircissaient. 06/11 : 27 sur 30, 1 en trop ; 01/11 : 5 sur 5, 0 en
//     trop ; séances sur papier inchangées.
//   Séance du 15/11/2026 ajoutée au banc (9 photos à la longue-vue, fond clair, 2+2+2+2+3+1+1+1+1 coups), vérité terrain
//     tests/verite-2026-11-15.json rangée photo par photo. v31 : 6 sur 15, 2 en trop. Les photos 1 à 4, mal cadrées, ne
//     donnent rien de juste (calage refusé sur la photo 2) ; les 4 coups des photos 6 à 9 sont tous retrouvés.
// v35 : seuil abaissé dans le noir quand l'écart est surtout de couleur (hors photos à l'oculaire), élastique rejeté, trou
//     allongé découpé en deux. 11/10 : 30 sur 30, 0 en trop (28 et 4 avant) ; autres séances du banc inchangées sur la vérité.
//   Séances du 20/11/2026 (3 × 5 coups) et du 11/12/2026 (5 + 4 + 11 coups) ajoutées : 14 sur 15, 1 en trop ; 18 sur 20, 1 en trop
//     (v34 : 9 sur 15, 5 en trop ; 15 sur 20, 3 en trop).
// v50 : un trou relié à un arc de cordon n'est plus pris pour un élastique. Séance du 24/12/2026 ajoutée (1 photo, 10 coups),
//     jouée aussi « sans lissage » : 10 sur 10, 0 en trop (la v48 : 9 sur 10 sans lissage, trou du cordon rejeté).
// v62 : séances du 30/12/2026 ajoutées (X-Carry et X-Five, 15 m, 4 × 5 coups chacune) : 19 sur 20, 1 en trop pour chacune.
// Rotation entre photos (v22) : chaque photo est comparée à l'angle de référence `rotRef` (°, par rapport à la photo 1,
//   signe de l'appli), à 0,2° près. Référence mesurée hors de l'appli par corrélation angulaire de chacun des trois
//   anneaux de chiffres (9, 8 et 7) entre la photo k et la photo 1 analysées seules ; les trois anneaux concordent à
//   0,05° près. Sur le 23/10, la v21 (centre des quatre « 9 ») se trompait de 0,35° (photo 2) à 2,2° (photo 6).
// Puis vérifie le calage sur des photos recadrées, qui faisaient voir la cible 25 ou 50 % trop petite avant la v12.
//   node tests/detection.test.cjs            -> vérifie
//   node tests/detection.test.cjs --record   -> réécrit les références (à ne faire qu'après validation visuelle)
const path = require("path"), fs = require("fs"), { demarrer } = require("./serveur.cjs");
let chromium;
try { ({ chromium } = require("playwright")); }
catch (e) { console.error("Playwright manquant : lance `npm install` puis `npx playwright install chromium`."); process.exit(2); }

const ROOT = path.join(__dirname, ".."), PHOTOS = path.join(__dirname, "photos");
const SEANCES = [
  { nom: "02/10/2026", ref: "attendu.json", rotRef: [null, -0.37, -0.41], photos: ["2026-10-02_serie1.jpg", "2026-10-02_serie2.jpg", "2026-10-02_serie3.jpg"] },
  { nom: "04/10/2026", ref: "attendu-2026-10-04.json", rotRef: [null, -0.84], photos: ["2026-10-04_serie1.jpg", "2026-10-04_serie2.jpg"] },
  { nom: "DDM4 .300 BLK", ref: "attendu-ddm4-300blk.json", cal: "7.82|blk", coups: 5, comptage: [50, 100, 149], rotRef: [null, -0.30, 0.60],
    photos: ["ddm4-300blk-25m_serie1.jpg", "ddm4-300blk-25m_serie2.jpg", "ddm4-300blk-25m_serie3.jpg"] },
  { nom: "11/10/2026", ref: "attendu-2026-10-11.json", coups: [10, 5, 5, 5, 5],
    verite: "verite-2026-10-11.json", plancher: { trouves: 30, enTrop: 0 }, rotRef: [null, -0.97, -0.30, -0.44, -0.44],
    photos: ["2026-10-11_serie1.jpg", "2026-10-11_serie2.jpg", "2026-10-11_serie3.jpg", "2026-10-11_serie4.jpg", "2026-10-11_serie5.jpg"] },
  { nom: "23/10/2026", ref: "attendu-2026-10-23.json", coups: [5, 5, 5, 5, 5, 5],
    verite: "verite-2026-10-23.json", plancher: { trouves: 29, enTrop: 1 }, rotRef: [null, 1.79, 1.18, 1.98, 1.54, 2.88],
    photos: ["2026-10-23_serie1.jpg", "2026-10-23_serie2.jpg", "2026-10-23_serie3.jpg", "2026-10-23_serie4.jpg", "2026-10-23_serie5.jpg", "2026-10-23_serie6.jpg"] },
  // 01/11/2026 : 25 m, photos prises à l'oculaire d'une longue-vue, cible à 10 noir, un coup par photo. Pièges : chiffres
  // blancs du visuel pris pour des trous (deux coups tombés sur le « 9 » et le « 8 » du bas), bord sombre de l'oculaire.
  { nom: "01/11/2026", ref: "attendu-2026-11-01.json", coups: [1, 1, 1, 1, 1],
    verite: "verite-2026-11-01.json", plancher: { trouves: 5, enTrop: 0 },
    photos: ["2026-11-01_coup1.jpg", "2026-11-01_coup2.jpg", "2026-11-01_coup3.jpg", "2026-11-01_coup4.jpg", "2026-11-01_coup5.jpg"] },
  { nom: "06/11/2026", ref: "attendu-2026-11-06.json", coups: Array(30).fill(1),
    verite: "verite-2026-11-06.json", plancher: { trouves: 27, enTrop: 1 },
    photos: Array.from({ length: 30 }, (_, i) => `2026-11-06_photo${String(i + 1).padStart(2, "0")}.jpg`) },
  // 15/11/2026 : 25 m, photos à travers la longue-vue, cible à 10 blanc, fond CLAIR derrière la cible (les trous du visuel
  // noir éclaircissent au lieu d'assombrir). Photos 1 à 4 mal cadrées, calage refusé sur la photo 2.
  { nom: "15/11/2026", ref: "attendu-2026-11-15.json", coups: [2, 2, 2, 2, 3, 1, 1, 1, 1],
    verite: "verite-2026-11-15.json", plancher: { trouves: 6, enTrop: 2 },
    photos: Array.from({ length: 9 }, (_, i) => `2026-11-15_photo${String(i + 1).padStart(2, "0")}.jpg`) },
  // 20/11/2026 : 15 m, P320 X-Carry, fond bleu, 3 photos de 5 coups. Pièges : élastique en haut du carton pris pour un trou,
  // deux trous doubles (série 1 en bas à droite du 10, série 2 à droite du 10), déchirure centrale en série 3.
  { nom: "20/11/2026", ref: "attendu-2026-11-20.json", coups: [5, 5, 5],
    verite: "verite-2026-11-20.json", plancher: { trouves: 14, enTrop: 1 },
    photos: ["2026-11-20_photo1.jpg", "2026-11-20_photo2.jpg", "2026-11-20_photo3.jpg"] },
  // 11/12/2026 : 15 m, P320 X-Five, fond bleu foncé, 5 + 4 + 11 coups (séance saisie le 17/12). Pièges : trous du noir
  // presque aussi sombres que l'encre, élastique en haut de la photo 3, déchirure en haut à droite du 10.
  { nom: "11/12/2026", ref: "attendu-2026-12-11.json", coups: [5, 4, 11],
    verite: "verite-2026-12-11.json", plancher: { trouves: 18, enTrop: 1 },
    photos: ["2026-12-11_photo1.jpg", "2026-12-11_photo2.jpg", "2026-12-11_photo3.jpg"] },
  // 13/12/2026 : 15 m, P320 X-Carry, une seule photo après 15 coups. Pièges : grande déchirure dans le 10 (6 coups),
  // trou du noir collé au « 9 » de gauche, trou mince en haut du 10 blanc.
  { nom: "13/12/2026", ref: "attendu-2026-12-13.json", coups: [15],
    verite: "verite-2026-12-13.json", plancher: { trouves: 12, enTrop: 3 },
    photos: ["2026-12-13_photo1.jpg"] },
  // 24/12/2026 : 15 m, une seule photo de 10 coups (fichier « Partager cette séance »). Pièges : trou posé sur le cordon 4/5,
  // relié à l'arc imprimé sur le masque brut et rejeté comme élastique par la v48 ; trou posé sur le « 7 » du bas.
  // Le défaut ne se voit qu'avec une réduction d'image sans lissage (sansLissage), plus proche de ce qu'a donné le téléphone :
  // la séance est jouée dans les deux rendus. Rendu normal : le trou du « 7 » est écarté comme fragment de chiffre (aire
  // 21,9 mm² pour un seuil de 22,9), non localisé.
  // 15/12/2026 : premier envoi d'un camarade (fichier « Partager cette séance », v51), .45 ACP à 25 m, une photo de 5 coups.
  // Premier .45 ACP et première photo directe d'une cible à 10 noir ; trous bien espacés, anneau bleu-vert autour de chacun
  // (enrobage des ogives, hypothèse). Cas facile : ne dit rien des groupements serrés.
  { nom: "15/12/2026, .45 ACP", ref: "attendu-2026-12-15.json", cal: "11.43", coups: [5],
    verite: "verite-2026-12-15.json", plancher: { trouves: 5, enTrop: 0 },
    photos: ["2026-12-15_photo1.jpg"] },
  // 24/10/2026 : deuxième envoi d'un camarade (fichier « Partager cette séance », v61), .38 Special joué en « 9 mm Luger » à 25 m, cible à 10 noir sur un mur
  // clair, 6 photos de la même cible (10 + 5 + 5 + 5 + 10 + 10 coups). Pièges : trous collés au « 9 » de gauche et à d'anciens
  // trous (3 coups manqués en v61) ; halo de fibres claires autour des anciens trous, où la v61 pose 3 coups estimés en trop.
  { nom: "24/10/2026, camarade", ref: "attendu-2026-10-24.json", cal: "9.07", coups: [10, 5, 5, 5, 10, 10],
    verite: "verite-2026-10-24.json", plancher: { trouves: 42, enTrop: 3 },
    photos: ["2026-10-24_photo1.jpg", "2026-10-24_photo2.jpg", "2026-10-24_photo3.jpg", "2026-10-24_photo4.jpg", "2026-10-24_photo5.jpg", "2026-10-24_photo6.jpg"] },
  { nom: "24/12/2026", ref: "attendu-2026-12-24.json", coups: [10],
    verite: "verite-2026-12-24.json", plancher: { trouves: 9, enTrop: 0 },
    photos: ["2026-12-24_photo1.jpg"] },
  { nom: "24/12/2026, sans lissage", ref: "attendu-2026-12-24-sans-lissage.json", coups: [10], sansLissage: true,
    verite: "verite-2026-12-24.json", plancher: { trouves: 10, enTrop: 0 },
    photos: ["2026-12-24_photo1.jpg"] },
  // 30/12/2026 : 15 m, une même journée, deux pistolets, chacun sur sa cible, 4 photos de 5 coups, fond bleu. Vérité : sauvegarde
  // de l'utilisateur du 31/12, positions contrôlées sur les photos. X-Carry : grande déchirure en haut à droite du 10, où le coup
  // de la série 4 est placé 3,1 mm plus haut que la position de l'utilisateur (19 sur 20, 1 en trop en v62). X-Five : trou de la
  // série 3 collé au « 9 » de gauche manqué, et un ancien trou à droite du 10 découpé à sa place (19 sur 20, 1 en trop en v62).
  { nom: "30/12/2026, X-Carry", ref: "attendu-2026-12-30-xcarry.json", coups: [5, 5, 5, 5],
    verite: "verite-2026-12-30-xcarry.json", plancher: { trouves: 19, enTrop: 1 },
    photos: ["2026-12-30_xcarry_serie1.jpg", "2026-12-30_xcarry_serie2.jpg", "2026-12-30_xcarry_serie3.jpg", "2026-12-30_xcarry_serie4.jpg"] },
  { nom: "30/12/2026, X-Five", ref: "attendu-2026-12-30-xfive.json", coups: [5, 5, 5, 5],
    verite: "verite-2026-12-30-xfive.json", plancher: { trouves: 19, enTrop: 1 },
    photos: ["2026-12-30_xfive_serie1.jpg", "2026-12-30_xfive_serie2.jpg", "2026-12-30_xfive_serie3.jpg", "2026-12-30_xfive_serie4.jpg"] },
];
const TOL_VERITE_MM = 3.0;   // un coup est « retrouvé » s'il est à moins de 3 mm de la position de l'utilisateur, dans la même série
// photo recadrée de 200 px en haut -> même échelle, centre décalé de 200 px vers le haut
const RECADRAGES = [
  { photo: "2026-10-04_serie1_recadree.jpg", source: "2026-10-04_serie1.jpg", dy: -200 },
  { photo: "2026-10-04_serie2_recadree.jpg", source: "2026-10-04_serie2.jpg", dy: -200 },
];
const TOL_MM = 1.0;   // tolérance sur la position des trous isolés

(async () => {
  const opts = process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {};
  const browser = await chromium.launch(opts);
  const page = await browser.newPage({ viewport: { width: 1400, height: 1200 } });
  // v50 : rendu « sans lissage » (séances marquées sansLissage) : toute image dessinée sur un canvas est réduite sans
  // lissage, comme le fait vraisemblablement le téléphone (hypothèse : la v48 y a rejeté un trou que Chromium de bureau garde).
  await page.addInitScript(() => { const d = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (...a) { if (window.__sansLissage) this.imageSmoothingEnabled = false; return d.apply(this, a); }; });
  const errors = []; page.on("pageerror", e => errors.push(e.message));
  // v38 : servie en http (les modules ne se chargent pas en file://)
  const serveur = await demarrer(ROOT);
  await page.goto(serveur.url + "index.html");
  await page.waitForFunction(() => window.__c50 && window.__c50.state.img);

  const load = async (input, file) => {
    await page.evaluate(() => { window.__prevImg = window.__c50.state.img; });
    await page.setInputFiles(input, path.join(PHOTOS, file));
    await page.waitForFunction(() => window.__c50.state.img !== window.__prevImg, null, { timeout: 60000 });
    await page.waitForTimeout(500);
  };
  const snapshot = () => page.evaluate(() => {
    const c = window.__c50, shots = c.currentShots();
    return {
      mode: c.state.detectMode,
      parSerie: shots.reduce((a, s, i) => { const k = c.state.holes[i].s || 0; a[k] = (a[k] || 0) + 1; return a; }, {}),
      points: +document.getElementById("sTot").textContent,
      alignement: c.state.lastAlign ? { rot: +c.state.lastAlign.rot.toFixed(2), tx: c.state.lastAlign.tx, ty: c.state.lastAlign.ty } : null,
      perspectiveMm: c.state.persp.map(v => +(v * 10000).toFixed(2)),         // décalage du vrai centre, en mm (w·R²)
      tous: shots.map((s, i) => [c.state.holes[i].s || 0, +s.x.toFixed(1), +s.y.toFixed(1)]),
      isoles: shots.map((s, i) => ({ s: c.state.holes[i].s || 0, split: !!c.state.holes[i].split, x: +s.x.toFixed(1), y: +s.y.toFixed(1) })).filter(h => !h.split).map(h => [h.s, h.x, h.y]),
    };
  });
  const calage = () => page.evaluate(() => {
    const c = window.__c50, cal = c.getCal();
    return { cx: cal.cx, cy: cal.cy, pxmm: cal.pxmm, anneaux: (c.state.calInfo || []).map(m => m.R), douteux: !!c.state.calSuspect };
  });

  const resultats = [];
  for (const se of SEANCES){
    await page.evaluate(v => { window.__sansLissage = v; }, !!se.sansLissage);
    await page.selectOption("#fCal", se.cal || "9.0");
    const r = [];
    for (let i = 0; i < se.photos.length; i++){
      await page.fill("#fShots", String(Array.isArray(se.coups) ? se.coups[i] : (se.coups || 10)));
      await load(i ? "#fileNext" : "#fileGal", se.photos[i]); r.push(await snapshot());
    }
    if (se.verite){ // points de la vérité terrain, série par série, avec la règle de calcul de l'appli
      const v = JSON.parse(fs.readFileSync(path.join(__dirname, se.verite), "utf8"));
      se.vraisPoints = await page.evaluate(([shots, cal]) => { const out = [];
        for (const [x, y, s, o] of shots){ out[s] = (out[s] || 0) + window.__c50.computeStats([{x, y, o}], cal, 25).total; } return out; }, [v.shots, v.caliberMm]);
      se.vraisCoups = v.shots;
    }
    resultats.push(r);
  }
  await page.evaluate(() => { window.__sansLissage = false; });
  const recadrages = [];
  await page.selectOption("#fCal", "9.0"); await page.fill("#fShots", "10");
  for (const rc of RECADRAGES){
    await load("#fileGal", rc.source); const a = await calage();
    await load("#fileGal", rc.photo); const b = await calage();
    recadrages.push({ rc, a, b });
  }
  await browser.close(); await serveur.fermer();

  if (process.argv.includes("--record")){
    SEANCES.forEach((se, i) => fs.writeFileSync(path.join(__dirname, se.ref), JSON.stringify(resultats[i], null, 1)));
    console.log("Références réécrites."); return;
  }

  let ko = 0;
  const check = (label, ok, detail) => { console.log((ok ? "  ok  " : "  ÉCHEC ") + label + (ok ? "" : "  → " + detail)); if (!ok) ko++; };
  if (errors.length) check("aucune erreur JavaScript", false, errors.join(" | "));
  SEANCES.forEach((se, k) => {
    const ref = JSON.parse(fs.readFileSync(path.join(__dirname, se.ref), "utf8"));
    resultats[k].forEach((r, i) => {
      const e = ref[i]; console.log(`Séance du ${se.nom}, photo ${i + 1}`);
      check("mode de détection", r.mode === e.mode, `${r.mode} au lieu de ${e.mode}`);
      check("impacts par série", JSON.stringify(r.parSerie) === JSON.stringify(e.parSerie), `${JSON.stringify(r.parSerie)} au lieu de ${JSON.stringify(e.parSerie)}`);
      check("total des points", r.points === e.points, `${r.points} au lieu de ${e.points}`);
      const far = e.isoles.filter(([s, x, y]) => !r.isoles.some(([s2, x2, y2]) => s2 === s && Math.hypot(x2 - x, y2 - y) <= TOL_MM));
      check(`trous isolés retrouvés à ${TOL_MM} mm près (${e.isoles.length})`, far.length === 0, `${far.length} manquant(s) ou déplacé(s) : ${JSON.stringify(far)}`);
      if (se.comptage) check(`même total que le comptage de l'utilisateur (${se.comptage[i]})`, r.points === se.comptage[i], `${r.points}`);
      const dmax = se.decalageMax || 1.5;
      if (e.alignement) check(`décalage entre photos < ${String(dmax).replace(".", ",")} mm`, Math.abs(r.alignement.tx) <= dmax && Math.abs(r.alignement.ty) <= dmax, JSON.stringify(r.alignement));
      if (se.rotRef && se.rotRef[i] != null) check(`rotation ${se.rotRef[i]}° à 0,2° près`, r.alignement && Math.abs(r.alignement.rot - se.rotRef[i]) <= 0.2, JSON.stringify(r.alignement));
    });
  });
  SEANCES.forEach((se, k) => {
    if (!se.verite) return;
    // appariement par série : chaque coup de l'utilisateur au plus proche impact de l'appli, sans réutiliser un impact
    const fin = resultats[k][resultats[k].length - 1].tous, ns = se.coups.length;
    let trouves = 0, enTrop = 0; const lignes = [];
    for (let s = 0; s < ns; s++){
      const vr = se.vraisCoups.filter(t => t[2] === s), ap = fin.filter(t => t[0] === s);
      const paires = []; vr.forEach((t, i) => ap.forEach((a, j) => paires.push([Math.hypot(t[0]-a[1], t[1]-a[2]), i, j])));
      paires.sort((a, b) => a[0] - b[0]); const ui = new Set(), uj = new Set();
      for (const [d, i, j] of paires){ if (d > TOL_VERITE_MM || ui.has(i) || uj.has(j)) continue; ui.add(i); uj.add(j); }
      const ptsApp = resultats[k][s].points - (s ? resultats[k][s-1].points : 0);
      trouves += ui.size; enTrop += ap.length - uj.size;
      lignes.push(`    série ${s+1} : ${ui.size}/${vr.length} retrouvés, ${ap.length - uj.size} en trop · appli ${ptsApp} pts, utilisateur ${se.vraisPoints[s]} pts`);
    }
    console.log(`Banc d'essai, séance du ${se.nom} (vérité terrain de l'utilisateur)`); lignes.forEach(l => console.log(l));
    const total = se.vraisCoups.length;
    check(`coups retrouvés à ${TOL_VERITE_MM} mm dans la bonne série : ${trouves}/${total} (plancher ${se.plancher.trouves})`, trouves >= se.plancher.trouves, `${trouves}`);
    check(`impacts en trop : ${enTrop} (plafond ${se.plancher.enTrop})`, enTrop <= se.plancher.enTrop, `${enTrop}`);
  });
  for (const { rc, a, b } of recadrages){
    console.log(`Calage sur ${rc.photo}`);
    check("trois anneaux retrouvés", b.anneaux.length === 3 && !b.douteux, `anneaux ${b.anneaux.join(", ") || "aucun"}`);
    check("même échelle que la photo entière (< 1 %)", Math.abs(b.pxmm / a.pxmm - 1) < 0.01, `rapport ${(b.pxmm / a.pxmm).toFixed(3)}`);
    const dc = Math.hypot(b.cx - a.cx, b.cy - (a.cy + rc.dy)) / a.pxmm;
    check("même centre à 0,5 mm près", dc < 0.5, `écart ${dc.toFixed(2)} mm`);
  }
  console.log(ko ? `\n${ko} vérification(s) en échec.` : "\nTout est conforme à la référence.");
  process.exit(ko ? 1 : 0);
})();
