// @ts-check
// Pointage C50 : module « photo unique » (v63). Une seule photo de la cible en fin de tir, comme la maquette validée le 31/12 :
// « Coups » repris de la dernière cible, une photo, le second avis lancé tout seul, puis ses questions une à une, en grand.
// Rien de neuf dans les calculs : la détection, le second avis et le score sont ceux du mode par séries, qui ne change pas.
// Mesure du 31/12 (dernière photo de 10 séances papier du banc, v62) : sur les 7 cibles jamais vues du modèle (145 coups), photo
// seule avec « Coups » 124 trous justes et 9 en trop ; après des réponses justes au second avis, 133 et 2, pour 20 questions.
// Sans « Coups », le vrai total ne tombait dans la fourchette que sur 1 cible sur 7 : le nombre de coups reste demandé.
// Stockage : c50_mode = {mode: "unique" | "series", coups: nombre} (clé ajoutée en v63, absente avant : mode par séries).
import { $, $type, calMm, ctx2d, distM, ls, nbCoups, state } from "./commun.js";
import { fourchette } from "./score.js";
import { getCal } from "./calage.js";
import { avisEnAttente, avisPoint, avisQuestion, currentShots, lot, occupe, repondAvis, surRefresh } from "./interface.js";
import { oublieProchain } from "./stand.js";
import { apresEnregistrer } from "./historique.js";
import { seancesLues } from "./donnees.js";

/** @typedef {{mode: "unique" | "series", coups: number}} ReglageMode */
/** @returns {ReglageMode} c50_mode relu champ par champ ; illisible ou absent : par séries, sans nombre retenu */
function modeLu(){
  const v = ls.get("c50_mode", null);
  /** @type {ReglageMode} */ const r = {mode: "series", coups: 0};
  if (v && typeof v === "object"){
    if ("mode" in v && v.mode === "unique") r.mode = "unique";
    if ("coups" in v && typeof v.coups === "number" && Number.isInteger(v.coups) && v.coups > 0 && v.coups <= 500) r.coups = v.coups;
  }
  return r;
}
let reglage = modeLu();
const unique = () => reglage.mode === "unique";
const garde = () => { ls.set("c50_mode", reglage); };

/** @type {HTMLCanvasElement | null} photo dont le second avis a déjà été lancé d'office (une fois par photo) */
let avisLance = null;
/** @type {HTMLCanvasElement | null} photo dont l'arrivée a déjà fait défiler l'écran jusqu'à la cible */
let vue = null;
/** Second avis des trous affichés : pas lancé, demandé (en attente ou en cours), rendu, ou impossible. */
/** @type {"aucun" | "attente" | "fait" | "echec"} */ let etatAvis = "aucun";
/** @type {ReturnType<typeof setTimeout> | undefined} une seule relance en attente, même après plusieurs touchers sur − / + */
let minuterie;
/** @type {HTMLCanvasElement | null} photo enregistrée en dernier (« Nouvelle cible » prévient avant d'en remplacer une autre) */
let enregistree = null;
let confirmeNouvelle = false;
/** Nombre repris d'une séance enregistrée : il compte les trous enregistrés, pas les coups tirés ; confirmé une fois avant la photo. */
let aConfirmer = false;

function appliqueMode(){
  document.body.classList.toggle("pu-unique", unique());
  for (const b of $("puMode").querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.pu === reglage.mode));
  // nombre retenu repris seulement avant la photo : sur une photo déjà analysée, il fausserait les « non trouvés »
  if (unique() && state.sample && !nbCoups()){ const n = coupsRepris(); if (n.coups){ $type("fShots", HTMLInputElement).value = String(n.coups); $("puNote").textContent = n.d; aConfirmer = n.confirmer; } }
  maj();
}
$("puMode").addEventListener("click", e => {
  const b = e.target instanceof Element ? e.target.closest("button") : null;
  if (!b || !b.dataset.pu || occupe()) return;
  const vers = b.dataset.pu === "unique" ? "unique" : "series";
  if (vers === "unique" && !unique() && (lot || (state.curSeries || 0) > 0)){
    $("hint").innerHTML = "<b>Une photo à la fin :</b> cette séance a plusieurs séries. Enregistre-la ou prends la photo d'une nouvelle cible en mode « Par séries », puis change de mode.";
    $("hint").scrollIntoView({block: "center"}); return;
  }
  if (vers === "unique") oublieProchain();   // un nombre réglé sur la barre Stand (cachée ici) ne doit pas remplacer « Coups »
  reglage.mode = vers; garde();
  appliqueMode();
});

/**
 * Nombre proposé avant la photo : celui de la dernière cible en photo unique, sinon le total des coups de la dernière séance
 * enregistrée (en séries, toutes les séries de la cible ; les coups non localisés ne sont pas enregistrés, d'où « au moins »).
 * @returns {{coups: number, d: string, confirmer: boolean}}
 */
function coupsRepris(){
  if (reglage.coups) return {coups: reglage.coups, d: "Repris de ta dernière cible. Sans ce nombre, l'appli ne peut pas dire combien de coups elle n'a pas vus.", confirmer: false};
  const {seances} = seancesLues(ls.lire("c50_seances"));
  const der = seances.filter(x => !x.tireur).sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0) || String(a.date).localeCompare(String(b.date))).pop();
  const n = der ? Math.min(500, der.shots.length) : 0;
  if (!der || !n) return {coups: 0, d: "Sans ce nombre, l'appli ne peut pas dire combien de coups elle n'a pas vus.", confirmer: false};
  const ser = Math.max(1, Number(der.series) || 1);
  // contrôle du 31/12 : 20 coups annoncés et 17 trous trouvés donnent 17 ici ; non confirmé, la cible suivante dirait « 17 sur 17 »
  return {coups: n, confirmer: true, d: `Repris de ta dernière séance (${der.date}${ser > 1 ? `, ${ser} séries` : ""}) : ${n} trous enregistrés ; si des coups n'avaient pas été trouvés, il y en avait plus. Touche le nombre pour le confirmer, ou règle-le avec − et +.`};
}
/** − / + : règle « Coups » de la cible ; après la photo, la détection se relance comme quand on tape le nombre (v51). @param {number} d */
function pas(d){
  if (occupe()) return;
  const f = $type("fShots", HTMLInputElement);
  const n = Math.max(0, Math.min(500, nbCoups() + d));
  f.value = n ? String(n) : "";
  if (n){ reglage.coups = n; garde(); }
  aConfirmer = false;
  f.dispatchEvent(new Event("input", {bubbles: true}));
  f.dispatchEvent(new Event("change", {bubbles: true}));   // relance éventuelle du second avis : écouteur « change » ci-dessous
  maj();
}
$("puMoins").addEventListener("click", () => pas(-1));
$("puPlus").addEventListener("click", () => pas(1));
/** Toucher sur le nombre : le confirme tel quel. */
function confirme(){
  const n = nbCoups(); if (!aConfirmer || !n) return;
  aConfirmer = false; reglage.coups = n; garde();
  $("puNote").textContent = "Nombre confirmé. Sans ce nombre, l'appli ne peut pas dire combien de coups elle n'a pas vus.";
  maj();
}
$("puNb").addEventListener("click", confirme);
$("puNb").addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " "){ e.preventDefault(); confirme(); } });
/** @type {unknown} trous tels qu'au dernier « Coups » (l'écouteur de src/interface.js, plus ancien, a déjà relancé la détection) */
let trousVus = null;
$("fShots").addEventListener("focus", () => { trousVus = state.holes; });
$("fShots").addEventListener("input", () => { if (trousVus === null) trousVus = state.holes; });
$("fShots").addEventListener("change", () => {
  const n = nbCoups(); if (unique() && n){ reglage.coups = n; garde(); aConfirmer = false; }
  // détection relancée (trous remplacés), au clavier comme par − / + : le second avis juge les nouveaux trous. Trous gardés
  // (corrigés à la main) : les réponses déjà données restent.
  if (unique() && !state.sample && state.img && trousVus !== null && state.holes !== trousVus){ etatAvis = "aucun"; lanceAvis(true); }
  trousVus = null; maj();
});
$("puArmeVoir").addEventListener("click", () => { const f = $("fArme"); (f.closest(".card") ?? f).scrollIntoView({block: "start"}); });
for (const id of /** @type {const} */ (["fArme", "fCal", "fDist", "fTireur"])) $(id).addEventListener("change", () => maj());
/** Photo (appareil ou galerie) : il faut le nombre de coups, et une cible pas encore enregistrée n'est remplacée qu'au 2e toucher. @param {Event} e */
function avantPhotoUnique(e){
  if (!nbCoups()){ e.preventDefault(); $("puNote").textContent = "Indique d'abord le nombre de coups tirés sur la cible, avec − et +."; return; }
  if (aConfirmer){ e.preventDefault(); $("puNb").focus(); return; }   // le message de coupsRepris dit déjà pourquoi
  if (!state.sample && state.holes.length && state.img !== enregistree && !confirmeNouvelle){
    e.preventDefault(); confirmeNouvelle = true;
    $type("puGo", HTMLLabelElement).textContent = "Cible pas enregistrée : touche encore pour en prendre une autre";
  }
}
$("puGo").addEventListener("click", avantPhotoUnique);
$("puGal").addEventListener("click", avantPhotoUnique);
$("bDetect").addEventListener("click", () => { if (unique()){ etatAvis = "aucun"; lanceAvis(true); } });

/** Lance le second avis sur la photo affichée, une fois par photo (ou de nouveau si `encore`). @param {boolean} [encore] */
function lanceAvis(encore){
  const b = $type("bAvis", HTMLButtonElement), img = state.img;
  // onglet Analyse seulement : le direct Longue-Vue passe aussi par setImage, une image toutes les quelques secondes
  if (!unique() || state.sample || !img || lot || $("view-an").hidden || (!encore && avisLance === img)) return;
  const cal = getCal(); if (!cal || state.calSuspect) return;
  avisLance = img;
  clearTimeout(minuterie);
  let essais = 0;
  // après la détection et l'affichage : le bouton refuse tant qu'un second avis ou une analyse est en cours ; on attend sa fin
  const essai = (/** @type {number} */ ms) => { minuterie = setTimeout(() => {
    if (state.img !== img || !unique()) return;
    if (b.disabled || occupe()){ if (++essais < 150) essai(400); else { etatAvis = "echec"; maj(); } return; }
    etatAvis = "attente"; b.click(); maj();
  }, ms); };
  etatAvis = "attente"; essai(60);
}
// fin du second avis, lue sur son message (le bouton n'est rendu qu'après le dernier rafraîchissement de la page)
new MutationObserver(() => {
  if (etatAvis !== "attente") return;
  const t = $("hint").textContent || "";
  if (/^Second avis \(/.test(t)) etatAvis = "fait";
  else if (/^Second avis (indisponible|:)/.test(t) && !/relecture|téléchargement/.test(t)) etatAvis = "echec";
  else return;
  maj();
}).observe($("hint"), {childList: true, characterData: true, subtree: true});

/** Texte « N trous trouvés sur M coups… » et total, d'après la fourchette de l'onglet (cordons et coups non localisés). */
function maj(){
  const avant = unique() && state.sample, apres = unique() && !state.sample && !!state.img;
  $("puAvant").hidden = !unique();
  $("puRes").hidden = !apres;
  const nS = nbCoups();
  $("puNb").textContent = nS ? String(nS) : "–";
  const go = $type("puGo", HTMLLabelElement);
  go.classList.toggle("off", !nS || aConfirmer);
  $("puNb").classList.toggle("aconf", aConfirmer && !!nS);
  if (!confirmeNouvelle) go.textContent = !nS ? "Indique d'abord le nombre de coups" : aConfirmer ? "Confirme d'abord le nombre de coups" : avant ? "📷 Photographier la cible" : "📷 Nouvelle cible";
  const cal = $type("fCal", HTMLSelectElement), opt = cal.options[cal.selectedIndex];
  const arme = $type("fArme", HTMLInputElement).value.trim() || "Arme non indiquée", dist = distM();
  $("puArme").textContent = `${arme} · ${(opt?.text || "").split(" · ")[0]}${dist ? ` · ${dist} m` : ""}`;
  if (!apres) return;
  // trous de la série affichée, comme le compteur de l'onglet (une séance en séries ne passe pas en photo unique)
  const cur = state.curSeries || 0, shots = currentShots().filter((_, i) => (state.holes[i]?.s || 0) === cur), n = shots.length, miss = nS ? nS - n : 0;
  const fo = fourchette(shots, calMm(), Math.max(0, miss));
  const sur = 10 * Math.max(nS, n);
  $("puTot").innerHTML = `${fo.lo !== fo.hi ? `${fo.lo} à ${fo.hi}` : fo.total}<small>points sur ${sur}</small>`;
  const pl = (/** @type {number} */ k, /** @type {string} */ s) => `${k} ${s}${k > 1 ? "s" : ""}`;
  let etat = !nS ? `${pl(n, "trou")} trouvé${n > 1 ? "s" : ""}. <b>Nombre de coups inconnu</b> : l'appli ne peut pas dire s'il en manque.`
    : `${pl(n, "trou")} trouvé${n > 1 ? "s" : ""} sur ${pl(nS, "coup")}.`;
  if (miss > 0) etat += ` <b>${miss} non trouvé${miss > 1 ? "s" : ""}</b> : chacun peut valoir de 0 à 10, d'où l'écart.`;
  if (miss < 0) etat += ` <b>${pl(-miss, "trou")} de trop</b> : un faux trou s'est peut-être glissé, regarde la photo.`;
  if (fo.doutes.length) etat += ` ${pl(fo.doutes.length, "coup")} près d'un cordon (≈), à trancher à la jauge.`;
  $("puEtat").innerHTML = etat;
  const fait = etatAvis === "fait", echec = etatAvis === "echec", enCours = etatAvis === "attente";
  const q = enCours ? 0 : avisEnAttente().length;
  const bq = $type("puQ", HTMLButtonElement);
  bq.classList.toggle("calme", !q);
  $("puQn").textContent = enCours ? "…" : q ? String(q) : fait ? "✓" : "–";
  $("puQtxt").textContent = enCours ? "Second avis en cours, quelques secondes…"
    : q ? `question${q > 1 ? "s" : ""} du second avis` : fait ? "Le second avis n'a plus de question." : echec ? "Second avis indisponible : voir le message sous la photo."
    : "Second avis pas encore lancé (touche « Second avis » sous la photo).";
  $type("puRep", HTMLButtonElement).hidden = !q;
}

// ---------- questions du second avis, une à la fois, en grand ----------
let qTotal = 0;
function ouvreQuestions(){
  const n = avisEnAttente().length; if (!n || occupe()) return;
  qTotal = n; $("puDlg").hidden = false; question();
}
function fermeQuestions(){ $("puDlg").hidden = true; maj(); }
function question(){
  const liste = avisEnAttente(), a = liste[0], img = state.img, cal = getCal();
  if (!a || !img || !cal){ fermeQuestions(); return; }
  const p = avisPoint(a); if (!p){ fermeQuestions(); return; }
  const q = avisQuestion(a);
  $("puDlgT").textContent = `Question ${Math.min(qTotal, qTotal - liste.length + 1)} sur ${qTotal}`;
  $("puDlgQ").textContent = q.question;
  $type("puOui", HTMLButtonElement).textContent = `Oui, ${q.oui}`;
  $type("puNon", HTMLButtonElement).textContent = `Non, ${q.non}`;
  // vue de 24 mm de côté autour du trou (plus large pour un trou à recentrer, qui montre aussi le centre proposé)
  const h = a.t === "trou" ? state.holes[a.i] : undefined, vers = h?.vers;
  const c = vers ? {x: (p.x + vers.x)/2, y: (p.y + vers.y)/2} : p;
  const demi = Math.max(12 * cal.pxmm, vers ? Math.hypot(vers.x - p.x, vers.y - p.y)/2 + 8 * cal.pxmm : 0);
  const cv = $type("puZoom", HTMLCanvasElement), g = ctx2d(cv, false), S = cv.width, k = S / (2*demi);
  g.fillStyle = "#0B0D0C"; g.fillRect(0, 0, S, S);
  g.imageSmoothingEnabled = true; g.drawImage(img, c.x - demi, c.y - demi, 2*demi, 2*demi, 0, 0, S, S);
  const P = (/** @type {{x: number, y: number}} */ m) => ({x: (m.x - c.x + demi)*k, y: (m.y - c.y + demi)*k});
  const r = Math.max(10, calMm()/2 * 1.2 * cal.pxmm * k);
  g.lineWidth = 3; g.setLineDash([]); g.strokeStyle = "rgba(44,195,216,.8)";
  state.holes.forEach((t, i) => { if (a.t === "trou" && i === a.i) return; const s = P(t); if (s.x < -r || s.y < -r || s.x > S + r || s.y > S + r) return;
    g.beginPath(); g.arc(s.x, s.y, r*0.8, 0, Math.PI*2); g.stroke(); });
  const s = P(p);
  g.lineWidth = 6; g.setLineDash([14, 9]); g.strokeStyle = "#F06A30";
  g.beginPath(); g.arc(s.x, s.y, r, 0, Math.PI*2); g.stroke();
  if (vers){ const v = P(vers); g.setLineDash([]); g.strokeStyle = "#B48CF0"; g.lineWidth = 5;
    g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(v.x, v.y); g.stroke();
    g.setLineDash([10, 7]); g.beginPath(); g.arc(v.x, v.y, r, 0, Math.PI*2); g.stroke(); }
  g.setLineDash([]);
  $("puDlgN").textContent = `Vue de ${Math.round(2*demi/cal.pxmm)} mm de côté autour du trou. Les autres trous comptés sont en bleu.`;
}
/** @param {boolean} oui */
function repond(oui){ const a = avisEnAttente()[0]; if (!a) { fermeQuestions(); return; } repondAvis(a, oui); question(); }
$("puOui").addEventListener("click", () => repond(true));
$("puNon").addEventListener("click", () => repond(false));
$("puDlgFerme").addEventListener("click", fermeQuestions);
$("puRep").addEventListener("click", ouvreQuestions);
$("puQ").addEventListener("click", ouvreQuestions);
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("puDlg").hidden) fermeQuestions(); });

// « Enregistrer » : le même enregistrement que le bouton de la carte « Enregistrer la séance » (date, munition et note de cette carte)
$("puSave").addEventListener("click", () => { $("puMsg").className = "msg"; $("puMsg").textContent = ""; $type("bSave", HTMLButtonElement).click(); });
new MutationObserver(() => { if (!unique()) return; const m = $("saveMsg"); $("puMsg").className = m.className; $("puMsg").textContent = m.textContent; })
  .observe($("saveMsg"), {childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["class"]});
apresEnregistrer.push(() => { enregistree = state.img; maj(); });

surRefresh(() => {
  if (state.img !== vue){
    vue = state.img; etatAvis = "aucun"; confirmeNouvelle = false; clearTimeout(minuterie);
    if (unique() && !state.sample && state.img && !$("view-an").hidden) $("stage").scrollIntoView({block: "start"});
  }
  lanceAvis();
  maj();
});
appliqueMode();

/** État pour les tests. */
const modePhoto = () => reglage.mode;
export { modePhoto };
