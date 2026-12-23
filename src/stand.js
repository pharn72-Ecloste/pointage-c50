// @ts-check
// Pointage C50 : module « stand » (v44). Barre au pouce en bas de l'écran du téléphone, onglet Analyse : score de la série et
// total toujours visibles, coups de la dernière photo en − / +, photo de la série suivante en un toucher, écran gardé allumé.
// Elle ne calcule rien de neuf : elle reprend les champs et les boutons de la page (fShots, fileCam, fourchette du score).
import { $, $type, calMm, nbCoups, state } from "./commun.js";
import { fourchette, scoreShot } from "./score.js";
import { currentShots, lot, occupe, surRefresh } from "./interface.js";

/** @type {number | null} valeur de « Coups » choisie en − / + et pas encore appliquée */
let nbAttente = null;
/** @type {ReturnType<typeof setTimeout> | undefined} */ let tCoups;
/** @type {HTMLCanvasElement | null | undefined} image affichée au moment du toucher sur le bouton photo (undefined : pas de toucher) */
let imgAvantPhoto;

const nCourante = () => state.holes.filter(h => (h.s||0) === state.curSeries).length;

function majBarre(){
  const shots = currentShots(), cal = calMm(), cur = state.curSeries || 0;
  const nS = nbCoups(), miss = nS ? nS - nCourante() : 0;
  const fo = fourchette(shots, cal, Math.max(0, miss));
  let ser = 0;
  shots.forEach((p, i) => { if ((state.holes[i]?.s||0) === cur) ser += scoreShot(p, cal).pts; });
  const sc = $("stScore");
  if (state.sample) sc.innerHTML = `<span class="muted">Exemple affiché · prends la photo de ta cible</span>`;
  else sc.innerHTML = `<span><b>${ser}</b> <span class="muted">série ${cur+1}</span></span>`
    + `<span><b>${fo.total}</b> <span class="muted">/ ${shots.length*10} au total${fo.lo !== fo.hi ? ` · entre ${fo.lo} et ${fo.hi}` : ""}${miss > 0 ? ` · ${miss} non localisé${miss>1?"s":""}` : miss < 0 ? ` · ${-miss} de trop` : ""}</span></span>`;
  const d = $("stDoute"), nd = fo.doutes.length;
  d.hidden = state.sample || !nd; d.textContent = `≈ ${nd} à vérifier`;
  if (nbAttente == null) $("stNb").textContent = nS ? String(nS) : "–";
  const go = $type("stGo", HTMLLabelElement);
  if (state.sample){ go.htmlFor = "fileCam"; go.textContent = "Prendre la photo"; }
  else { go.htmlFor = "fileNextCam"; go.textContent = `Photo série ${cur+2}`; }
  $type("stSave", HTMLButtonElement).disabled = state.sample || !shots.length;
  // photo prise depuis la barre : la cible est remise à l'écran (un appareil photo annulé ne fait rien défiler)
  if (imgAvantPhoto !== undefined && state.img !== imgAvantPhoto){ imgAvantPhoto = undefined; $("stage").scrollIntoView({block: "start"}); }
  ecranAllume();
}

// − / + : le chiffre change tout de suite, la détection (comme une saisie dans « Coups ») attend 0,7 s sans autre toucher
function appliqueCoups(){
  clearTimeout(tCoups);
  if (nbAttente == null) return;
  const f = $type("fShots", HTMLInputElement), v = nbAttente; nbAttente = null;
  if (nbCoups() === v && f.value !== "") return;
  f.value = String(v);
  f.dispatchEvent(new Event("input", {bubbles: true}));
  f.dispatchEvent(new Event("change", {bubbles: true}));
}
/** @param {number} d */
function pas(d){
  if (occupe()) return;
  const base = nbAttente ?? (nbCoups() || nCourante());
  nbAttente = Math.max(0, Math.min(500, base + d));
  $("stNb").textContent = String(nbAttente);
  clearTimeout(tCoups); tCoups = setTimeout(appliqueCoups, 700);
}
$("stMoins").addEventListener("click", () => pas(-1));
$("stPlus").addEventListener("click", () => pas(1));
// un nombre en attente vaut pour la photo affichée, avant la suivante
$("stGo").addEventListener("click", () => { appliqueCoups(); imgAvantPhoto = state.img; });
/** @param {"douteBox" | "sTot" | "serCard" | "bSave"} id */
const voir = id => { const el = $(id); (el.closest(".card") ?? el).scrollIntoView({block: id === "douteBox" ? "center" : "start"}); };
$("stScore").addEventListener("click", () => voir(lot ? "serCard" : "sTot"));
$("stDoute").addEventListener("click", () => voir("douteBox"));
$("stSave").addEventListener("click", () => voir("bSave"));

// Écran gardé allumé (API Wake Lock) tant qu'une vraie photo est analysée dans l'onglet Analyse et que la page est visible.
// Le navigateur le relâche seul quand la page passe en arrière-plan : on le redemande au retour.
/** @type {WakeLockSentinel | null} */ let verrouEcran = null;
let demande = false;
async function ecranAllume(){
  const veut = !document.hidden && !$("view-an").hidden && !!state.img && !state.sample;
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

surRefresh(majBarre);
majBarre();

/** État de l'écran pour les tests. */
const ecranVerrouille = () => !!verrouEcran;
export { ecranVerrouille };
