// @ts-check
// Pointage C50 : module « stand » (v44). Barre au pouce en bas de l'écran du téléphone, onglet Analyse : score de la série et
// total toujours visibles, coups de la prochaine série en − / +, photo de la série suivante en un toucher, écran gardé allumé.
// Elle ne calcule rien de neuf : elle reprend les champs et les boutons de la page (fShots, fileCam, fourchette du score).
// v45 : − / + règle la série À VENIR, comme la maquette validée (en v44 il réglait la photo affichée et relançait sa détection).
// Le nombre de coups de la photo affichée se corrige par « Photo : N coups ✎ », qui mène au champ « Coups ».
import { $, $type, calMm, nbCoups, state } from "./commun.js";
import { fourchette, scoreShot } from "./score.js";
import { currentShots, lot, occupe, surAvantPhoto, surRefresh } from "./interface.js";
import { apresEnregistrer } from "./historique.js";
import { coeursAvis } from "./second-avis.js";   // v59 : cœurs du second avis, pour la ligne de diagnostic

/** @type {number | null} coups annoncés pour la prochaine photo, choisis en − / + (null : comme la photo affichée) */
let nbProchain = null;
/** @type {HTMLCanvasElement | null | undefined} image affichée au moment du toucher sur le bouton photo (undefined : pas de toucher) */
let imgAvantPhoto;

const nCourante = () => state.holes.filter(h => (h.s||0) === state.curSeries).length;

function majBarre(){
  const shots = currentShots(), cal = calMm(), cur = state.curSeries || 0;
  const nS = nbCoups(), miss = nS ? nS - nCourante() : 0;
  const fo = fourchette(shots, cal, Math.max(0, miss));
  let ser = 0;
  shots.forEach((p, i) => { if ((state.holes[i]?.s||0) === cur) ser += scoreShot(p, cal).pts; });
  // v46 : deux nombres seulement, en gros ; un total incertain s'écrit « 96–97 » (le détail reste dans la carte Points)
  const sc = $("stScore");
  if (state.sample) sc.innerHTML = `<span class="ex">Exemple affiché · prends la photo de ta cible</span>`;
  else sc.innerHTML = `<span class="v"><span class="l">Série ${cur+1}</span><b>${ser}</b></span>`
    + `<span class="v"><span class="l">Total</span><b>${fo.lo !== fo.hi ? `${fo.lo}–${fo.hi}` : fo.total}</b></span>`;
  sc.setAttribute("aria-label", state.sample ? "Exemple" : `Série ${cur+1} : ${ser} points. Total ${fo.lo !== fo.hi ? `entre ${fo.lo} et ${fo.hi}` : fo.total} sur ${shots.length*10}. Voir le détail.`);
  const d = $("stDoute"), nd = fo.doutes.length;
  d.hidden = state.sample || !nd; d.textContent = `≈ ${nd} à vérifier`;
  const c = $("stCorr");
  c.hidden = state.sample; c.classList.toggle("manque", miss !== 0);
  c.textContent = `Photo : ${nS ? nS + " coup" + (nS>1?"s":"") : "coups ?"}`
    + (miss > 0 ? `, ${miss} non localisé${miss>1?"s":""}` : miss < 0 ? `, ${-miss} de trop` : "") + " ✎";
  const go = $type("stGo", HTMLLabelElement);
  // v45 : en revue d'une série ancienne d'un lot, pas de photo suivante (comme « + Photo série suivante », caché)
  const revue = !state.sample && $("bNext").hidden === true;
  go.classList.toggle("off", revue); go.setAttribute("aria-disabled", String(revue));
  if (state.sample){ go.htmlFor = "fileCam"; go.textContent = "Prendre la photo"; }
  else if (revue){ go.htmlFor = ""; go.textContent = "Reviens à la dernière série"; }
  else { go.htmlFor = "fileNextCam"; go.textContent = `Photo série ${cur+2}`; }
  const n = nbProchain ?? nS;
  $("stNb").textContent = n ? String(n) : "–";
  $("stNbLab").textContent = state.sample ? "coups" : `série ${cur+2}`;
  $type("stSave", HTMLButtonElement).disabled = state.sample || !shots.length;
  // photo prise depuis la barre : la cible est remise à l'écran (un appareil photo annulé ne fait rien défiler)
  if (imgAvantPhoto !== undefined && state.img !== imgAvantPhoto){ imgAvantPhoto = undefined; $("stage").scrollIntoView({block: "start"}); }
  ecranAllume();
}

/** − / + : ne change que le nombre de la prochaine photo ; la photo affichée et sa détection ne bougent pas. @param {number} d */
function pas(d){
  if (occupe()) return;
  const base = nbProchain ?? (nbCoups() || nCourante());
  nbProchain = Math.max(0, Math.min(500, base + d));
  $("stNb").textContent = String(nbProchain);
}
// La photo suivante arrive (barre, « + Photo série suivante », « Prendre une photo », « Importer ») : elle reçoit ce nombre.
surAvantPhoto(() => { if (nbProchain == null) return; $type("fShots", HTMLInputElement).value = String(nbProchain); nbProchain = null; });
/** v63 : passage à « Une photo à la fin » (barre cachée) : le nombre réglé pour la prochaine série est oublié. */
const oublieProchain = () => { nbProchain = null; };
$("stMoins").addEventListener("click", () => pas(-1));
$("stPlus").addEventListener("click", () => pas(1));
$("stGo").addEventListener("click", () => { imgAvantPhoto = state.img; });
/** @param {"douteBox" | "sTot" | "serCard" | "bSave"} id */
const voir = id => { const el = $(id); (el.closest(".card") ?? el).scrollIntoView({block: id === "douteBox" ? "center" : "start"}); };
$("stScore").addEventListener("click", () => voir(lot ? "serCard" : "sTot"));
$("stDoute").addEventListener("click", () => voir("douteBox"));
$("stCorr").addEventListener("click", () => { const f = $("fShots"); f.scrollIntoView({block: "center"}); f.focus({preventScroll: true}); });
$("stSave").addEventListener("click", () => voir("bSave"));

// Écran gardé allumé (API Wake Lock) tant qu'une vraie photo est analysée dans l'onglet Analyse et que la page est visible.
// Le navigateur le relâche seul quand la page passe en arrière-plan : on le redemande au retour.
/** @type {WakeLockSentinel | null} */ let verrouEcran = null;
// v46 : après « Enregistrer », l'écran suit de nouveau le réglage du téléphone, jusqu'à la photo suivante
/** @type {HTMLCanvasElement | null} */ let imgEnregistree = null;
apresEnregistrer.push(() => { imgEnregistree = state.img; ecranAllume(); });
let demande = false;
async function ecranAllume(){
  const veut = !document.hidden && !$("view-an").hidden && !!state.img && !state.sample && state.img !== imgEnregistree;
  if (!("wakeLock" in navigator)) return;
  if (veut && !verrouEcran && !demande){
    demande = true;
    try { const v = await navigator.wakeLock.request("screen"); verrouEcran = v; v.addEventListener("release", () => { if (verrouEcran === v) verrouEcran = null; }); }
    catch(e){ verrouEcran = null; }   // refusé (économie d'énergie, page pas au premier plan) : l'écran suit le réglage du téléphone
    finally { demande = false; }
    if (verrouEcran && (document.hidden || $("view-an").hidden)) ecranAllume();
  } else if (!veut && verrouEcran){ const v = verrouEcran; verrouEcran = null; v.release().catch(() => {}); }
}
document.addEventListener("visibilitychange", ecranAllume);
new MutationObserver(ecranAllume).observe($("view-an"), {attributes: true, attributeFilter: ["hidden"]});

// v47 : clavier ouvert (saisie d'un champ) : la barre s'efface, pour ne pas cacher le champ ni le clavier ; elle revient ensuite
/** @param {EventTarget | null} t */
// v48 : seulement les champs qui ouvrent le clavier ; une liste (« Ajout en ») garde le focus après le choix et cachait la barre
const saisie = t => t instanceof HTMLTextAreaElement
  || (t instanceof HTMLInputElement && ["text", "number", "search", "email", "tel", "url", "password", "date", "time"].includes(t.type));
document.addEventListener("focusin", e => { if (saisie(e.target)) $("standBar").classList.add("clavier"); });
document.addEventListener("focusout", e => { if (saisie(e.target)) $("standBar").classList.remove("clavier"); });

// v48 : marge de secours sous les barres d'Android. Sur le S21 (Samsung Internet, appli ouverte depuis l'icône), la page
// occupait tout l'écran, barres comprises, alors que env(safe-area-inset-*) valait 0 : barre d'état sur le titre, boutons
// de navigation sur la barre Stand. Si la fenêtre a la hauteur de l'écran, les barres du système sont dessinées par-dessus :
// on réserve 28 px en haut et 48 px en bas (barre d'état et navigation à 3 boutons d'Android, en dp ; hypothèse, mesurée sur
// une seule capture). La page prend le plus grand des deux, env() ou la marge : jamais les deux additionnés. Si la fenêtre
// est plus basse que l'écran, le système a déjà réservé la place : aucune marge.
const MARGE_HAUT = 28, MARGE_BAS = 48;
/** @param {string} cote */
function encart(cote){
  const d = document.createElement("div");
  d.style.cssText = `position:fixed;visibility:hidden;padding-top:env(safe-area-inset-${cote},0px)`;
  document.body.appendChild(d);
  const v = parseFloat(getComputedStyle(d).paddingTop) || 0;
  d.remove();
  return Math.round(v);
}
function margesEcran(){
  if (saisie(document.activeElement)) return;   // clavier ouvert : la fenêtre rétrécit, la page ne doit pas sauter
  const portrait = innerHeight >= innerWidth;
  const hEcran = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
  const lEcran = portrait ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height);
  // v48 : la fenêtre et l'écran n'ont pas toujours la même échelle (S21 : fenêtre 411 × 914, écran 360 × 800). On compare
  // donc les proportions, ramenées à la largeur de la fenêtre : un onglet de 800 px de haut ne passe plus pour le plein écran.
  const plein = innerHeight * lEcran >= (hEcran - 2) * innerWidth;
  const r = document.documentElement;
  r.style.setProperty("--haut", plein ? MARGE_HAUT + "px" : "0px");
  r.style.setProperty("--bas", plein ? MARGE_BAS + "px" : "0px");
  const mode = ["standalone", "fullscreen", "minimal-ui"].find(m => matchMedia(`(display-mode: ${m})`).matches) || "onglet";
  const sombre = matchMedia("(prefers-color-scheme: dark)").matches ? "sombre" : "clair";
  $("diagEcran").textContent = `Écran : fenêtre ${innerWidth}×${innerHeight}, écran ${screen.width}×${screen.height}, `
    + `réservé par le système haut ${encart("top")} bas ${encart("bottom")}, mode ${mode}, thème ${sombre}, `
    + `marge de secours ${plein ? `${MARGE_HAUT}/${MARGE_BAS} px` : "non"}, second avis sur ${coeursAvis()} cœur${coeursAvis() > 1 ? "s" : ""}`;
}
addEventListener("resize", margesEcran);
margesEcran();

surRefresh(majBarre);
majBarre();

/** État de l'écran pour les tests. */
const ecranVerrouille = () => !!verrouEcran;
export { ecranVerrouille, oublieProchain };
