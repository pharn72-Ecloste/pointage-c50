// @ts-check
// Pointage C50 : module « longue-vue ». Code sorti tel quel de index.html en v38 (modules natifs, sans compilation).
import { $, avecDelai, calMm, ctx2d, distM, fmt, ls, msgErreur, state } from "./commun.js";
import { computeStats, scoreShot } from "./score.js";
import { calibrate, getCal, imgToMm, mmToImg } from "./calage.js";
import { prepareNextSeries } from "./detection.js";
import { lvColLast, setLvColLast } from "./series.js";
import { currentShots, fit, lot, lotEnd, occupe, refresh, resize, setImage } from "./interface.js";
import { renderHistory, today } from "./historique.js";
import { esc } from "./donnees.js";

// ---------- onglets ----------
// état du mode longue-vue (déclaré ici : showTab peut être appelé au chargement)
/** @typedef {ReturnType<typeof setTimeout>} Minuterie */
/** @typedef {{cx: number, cy: number, R: number, edge: number[], paper: string, w: number, h: number}} Oculaire  cercle de l'oculaire, px de l'image brute */
/** @typedef {{px: number, vis: number | null, pap: number | null}} MesuresImage  échelle et luminances d'une image calée */
/** @type {MediaStream | null} */ let lvStream = null;
/** @type {Minuterie | null} */ let lvTimer = null;
/** @type {{x: number, y: number, n: number}[] | null} */ let lvPending = null;
/** @type {Oculaire | null} */ let lvCircle = null;
/** @type {MesuresImage | null} */ let lvRefMes = null;
let lvVoiceEnabled = true, lvWatching = false, lvBusy = false, lvFails = 0, lvRef = false;
const LV_PERIOD = 3000, LV_MATCH_MM = 4, LV_CONFIRM = window.__lvConfirm != null ? Number(window.__lvConfirm) : 3;   // un trou n'est annoncé qu'après 3 images de suite
/** @typedef {{st: MediaStream, ctx: AudioContext, an: AnalyserNode, buf: Float32Array<ArrayBuffer>, fond: number | null, last: number, n: number, attente: boolean, timer?: ReturnType<typeof setInterval>}} MicroCoup */
/** @type {MicroCoup | null} */
let lvSon = null;
let lvSonErr = "";
/** @type {number[]} */ let lvAnnonces = [];   // v34 : micro (bruit du coup) et séries annoncées en direct
let lvTouched = false;      // le mode direct a changé la photo pendant que l'onglet Analyse était caché : recadrer au retour
/** @param {"an" | "hi" | "lv"} t */
function showTab(t){
  /** @type {("an" | "hi" | "lv")[]} */ (["an","hi","lv"]).forEach(k => { $(`tab-${k}`).setAttribute("aria-selected", String(t===k)); $(`view-${k}`).hidden = t!==k; });
  if (t!=="lv" && lvWatching){ lvPause(); lvStatus("Surveillance en pause (onglet quitté)." + lvBilan()); }
  if (t==="an"){ resize(); if (lvTouched){ lvTouched = false; fit(); refresh(); } }
  else if (t==="hi") renderHistory();
}
$("tab-an").onclick = () => showTab("an"); $("tab-hi").onclick = () => showTab("hi"); $("tab-lv").onclick = () => showTab("lv");
if (location.hash === "#historique") showTab("hi");

// ---------- démarrage ----------
// ---------- mode longue-vue / direct ----------
// Le téléphone filme la cible à travers la longue-vue. « Caler la cible » prend l'image de référence et la cale comme
// une photo ; ensuite, toutes les 3 s, l'image de la caméra passe par le mode séries : on recale sur la référence et on
// ne garde que les trous nouveaux. Un trou n'est annoncé qu'après l'avoir vu sur trois images de suite au même endroit
// (à 4 mm près) : un reflet ou un flou d'une seule image ne déclenche rien. Sans trou nouveau, l'état est remis tel
// qu'avant l'image : la référence ne bouge pas. Chaque coup annoncé devient une série ; à la fin, la séance est dans
// l'onglet Analyse, à vérifier et enregistrer. Pendant l'analyse d'une image, le nombre de coups annoncé vaut 1 : au
// tir lent, un seul coup part entre deux images, et chaque trou nouveau compte pour un (à 0, la taille des trous servait
// à les compter et une déchirure en donnait 2 ou 3). Les coups placés d'office dans une déchirure (est) sont ignorés :
// une balle passée dans un trou existant n'est pas annoncée.
// Non validé à travers une longue-vue : aucune image prise à l'oculaire n'a encore été testée.

/** @param {string} txt */
function speakText(txt){
  if (!txt || !lvVoiceEnabled || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(txt);
  u.lang = 'fr-FR';
  u.rate = 1.0;
  window.speechSynthesis.speak(u);
}
/** @param {string} t */
function lvStatus(t){ $("lvStatus").textContent = "Statut : " + t; }

$("bLvVoice").onclick = () => {
  lvVoiceEnabled = !lvVoiceEnabled;
  $("bLvVoice").textContent = lvVoiceEnabled ? "🔊 Voix : Active" : "🔇 Voix : Coupée";
  speakText(lvVoiceEnabled ? "Voix activée" : "");
};

// Choix de l'objectif. facingMode « environment » laisse le navigateur choisir parmi les caméras arrière : sur un
// téléphone à 3 objectifs (Samsung S21), l'image à travers l'oculaire était minuscule, signe d'un ultra grand-angle.
// On liste les caméras arrière et l'on prend par défaut la principale (sur Android, Chrome la nomme « camera2 0,
// facing back », et « camera 0, facing back » sur le Samsung S21 de l'utilisateur ; d'où aussi le menu). Le choix et le zoom sont gardés dans c50_lvcam.
const LV_RES = { width: {ideal: 3840}, height: {ideal: 2160} };
/** @typedef {{deviceId?: string, zoom?: number, fige?: boolean, son?: boolean}} PrefsCamera  c50_lvcam */
/** Préférences de caméra (c50_lvcam), champ par champ : une valeur d'un autre type est ignorée (v41). @returns {PrefsCamera} */
function lvCamPrefs(){
  const v = ls.get("c50_lvcam", {});
  if (!v || typeof v !== "object") return {};
  const r = /** @type {Record<string, unknown>} */ (v), p = /** @type {PrefsCamera} */ ({});
  if (typeof r.deviceId === "string") p.deviceId = r.deviceId;
  if (typeof r.zoom === "number" && isFinite(r.zoom)) p.zoom = r.zoom;
  if (typeof r.fige === "boolean") p.fige = r.fige;
  if (typeof r.son === "boolean") p.son = r.son;
  return p;
}
/** @param {MediaDeviceInfo} d */
function lvIsBack(d){ return /back|rear|arri[eè]re|environment/i.test(d.label); }
/** @param {MediaDeviceInfo[]} cams @returns {MediaDeviceInfo | undefined} */
function lvMainBack(cams){
  const back = cams.filter(lvIsBack), pool = back.length ? back : cams;
  return pool.find(d => /camera2? 0\b/i.test(d.label)) || pool[0];
}
/** @param {MediaDeviceInfo} d @param {number} i */
function lvCamName(d, i){ return d.label ? d.label.replace(/camera2? (\d+), facing back/i, "Arrière $1").replace(/camera2? (\d+), facing front/i, "Avant $1") : `Caméra ${i+1}`; }
/** Délai d'ouverture de la caméra ou du micro (v42), le temps de répondre à la demande d'autorisation. */
const LV_DELAI_MEDIA = 60000;
/** @param {MediaStream} st */
const lvFermeFlux = st => st.getTracks().forEach(t => t.stop());
/** @param {string | null | undefined} deviceId @returns {Promise<MediaStreamTrack>} */
async function lvOpen(deviceId){
  const video = deviceId ? { deviceId: {exact: deviceId}, ...LV_RES } : { facingMode: "environment", ...LV_RES };
  if (lvStream){ lvStream.getTracks().forEach(t => t.stop()); lvStream = null; }
  // v42 : 60 s au plus, demande d'autorisation comprise ; une caméra ouverte trop tard est refermée aussitôt
  lvStream = await avecDelai(navigator.mediaDevices.getUserMedia({ video, audio: false }), LV_DELAI_MEDIA, "Caméra", lvFermeFlux);
  $("lvVideo").srcObject = lvStream;
  return lvStream.getVideoTracks()[0];
}
/** @param {MediaStreamTrack} track */
function lvSetupZoom(track){
  /** @type {MediaTrackCapabilities} */
  const caps = track && track.getCapabilities ? track.getCapabilities() : {};
  const z = caps.zoom, box = $("lvZoomBox");
  if (!z || !(z.max > z.min)){ box.hidden = true; return; }
  const el = $("lvZoom"), cur = (track.getSettings().zoom) || z.min, saved = lvCamPrefs().zoom;
  el.min = String(z.min); el.max = String(z.max); el.step = String(z.step || 0.1); el.value = String(saved != null ? Math.min(z.max, Math.max(z.min, saved)) : cur);
  const apply = () => { $("lvZoomVal").textContent = "× " + (+el.value).toFixed(1);
    track.applyConstraints({ advanced: [{ zoom: +el.value }] }).catch(() => {}); };
  el.oninput = apply;
  el.onchange = () => { ls.set("c50_lvcam", {...lvCamPrefs(), zoom: +el.value}); lvRecaler(); };
  apply(); box.hidden = false;
}
// v32 : caméra figée après le calage. L'exposition, la balance des blancs et la mise au point automatiques changent
// l'image d'une image à l'autre alors que rien ne bouge sur la cible ; la v31 compense après coup. On fige donc les réglages
// que le téléphone a choisis au calage, s'il l'accepte (Chrome Android : applyConstraints, mode « manual » avec la valeur
// courante, sinon « single-shot »). Chaque téléphone n'honore pas tout : le statut dit ce qui a été figé. Tout repasse en
// automatique avant un nouveau calage et quand l'objectif ou le zoom change.
/** @type {string[]} */ let lvFige = [];
let lvFigeExpo = "";
const lvTrack = () => lvStream && lvStream.getVideoTracks()[0];
/** @param {MediaStreamTrack} t @param {MediaTrackCapabilities} caps @returns {MediaTrackConstraintSet} */
const lvZoomCt = (t, caps) => { const z = t.getSettings ? t.getSettings().zoom : null; return caps.zoom && z != null ? {zoom: z} : {}; };
// v33 : sur Chrome Android, « exposureMode: manual » coupe l'exposition automatique (CONTROL_AE_MODE_OFF) et garde la
// durée de pose, mais la sensibilité (ISO) n'est imposée que si la page la donne. Or getSettings() ne donne pas l'ISO tant
// que la caméra est en automatique : la v32 n'envoyait donc pas d'ISO, le capteur retombait sur sa sensibilité par défaut
// et l'image devenait très sombre (premier essai au stand, 15/11). On fige donc l'exposition en cherchant l'ISO qui rend
// la luminosité mesurée juste avant ; si on n'y arrive pas à 25 % près, l'exposition repasse en automatique. La balance des
// blancs est verrouillée sans température imposée (Chrome : verrou AWB sur la valeur du moment). Chrome ne relit pas ces
// verrous dans getSettings() (exposition « none », balance « continuous ») : seule la luminosité est vraiment contrôlée.
/** @param {number} ms @returns {Promise<void>} */
const lvSleep = ms => new Promise(r => setTimeout(r, ms));
// luminosité du champ : 85e centile de la luminance dans le cercle de l'oculaire (le papier)
/** @returns {number | null} */
function lvLumOnce(){
  const c = lvRaw(320); if (!c) return null;
  const d = ctx2d(c).getImageData(0, 0, c.width, c.height).data;
  const o = lvCircle, k = o ? c.width/o.w : 1, cx = o ? o.cx*k : c.width/2, cy = o ? o.cy*k : c.height/2;
  const R = o ? 0.85*o.R*k : Infinity;
  /** @type {number[]} */ const v = [];
  for (let y=0;y<c.height;y++) for (let x=0;x<c.width;x++){ if ((x-cx)**2 + (y-cy)**2 > R*R) continue;
    const i = 4*(y*c.width + x); v.push((d[i] + d[i+1] + d[i+2])/3); }
  if (v.length < 50) return null; v.sort((a,b) => a-b); return v[Math.floor(0.85*(v.length-1))];
}
/** @returns {Promise<number | null>} */
async function lvLum(){ /** @type {number[]} */ const a = []; for (let i=0;i<3;i++){ const l = lvLumOnce(); if (l != null) a.push(l); await lvSleep(120); }
  return a.length ? a.reduce((x,y) => x+y)/a.length : null; }
/** @param {number} l */
const lvLin = l => Math.pow(Math.max(1, l)/255, 2.2);   // valeur d'écran → lumière reçue, à peu près
// cherche l'ISO qui rend la luminosité L0 ; renvoie {iso, ratio} (ratio = lumière voulue / lumière obtenue), {ignore: true}
// si la caméra ne répond pas à l'ISO, ou null.
// v34 : deux défauts relevés au contrôle de la v33. (1) Un téléphone qui accepte la demande sans l'appliquer laissait
// l'image telle quelle : le premier ISO deviné « tombait juste » et le statut disait « caméra figée, luminosité à 0 % près ».
// (2) Une caméra qui met plus de 0,65 s à appliquer un ISO montrait encore l'image automatique à la première mesure : même
// erreur. D'où une sonde : après l'ISO deviné, on demande un ISO deux fois plus fort (ou quatre fois plus faible si le
// blanc est très clair, huit fois s'il sature) et l'on attend, jusqu'à 3 s, que la luminosité suive. Sans réponse, la caméra n'applique pas l'ISO :
// exposition rendue à l'automatique. Avec réponse, le délai mesuré règle l'attente des essais suivants.
// attend que la luminosité monte (sens > 0) ou baisse d'au moins 40 % (en lumière) ; partant d'un blanc saturé (sat), toute
// baisse visible suffit : le papier peut être presque blanc même à l'ISO le plus bas (scène très claire)
/** @param {number} L1 @param {number} sens @param {number} maxMs @param {boolean} sat @returns {Promise<{dt: number} | null>} */
async function lvLumSuit(L1, sens, maxMs, sat){
  const t0 = performance.now(); let L = null;
  while (performance.now() - t0 < maxMs){ await lvSleep(150); L = lvLumOnce(); if (L == null) return null;
    const r = lvLin(L)/lvLin(L1); if (sat ? L < 245 : sens > 0 ? r > 1.4 : r < 0.6) return {dt: performance.now() - t0}; }
  return {dt: Infinity};
}
/**
 * @param {MediaStreamTrack} t @param {MediaTrackCapabilities} caps @param {MediaTrackSettings} st
 * @param {MediaTrackConstraintSet} acc réglages déjà figés @param {number | null} L0 luminosité à retrouver
 * @returns {Promise<{ignore?: false, iso: number, ratio: number, incertain: boolean} | {ignore: true} | null>}
 */
async function lvFigerExposition(t, caps, st, acc, L0){
  const I = caps.iso; if (!I || !(I.max > 0) || L0 == null) return null;
  /** @param {number} v */
  const clamp = v => Math.round(Math.min(I.max, Math.max(I.min || 1, v)));
  let iso = clamp(st.iso && st.iso > 0 ? st.iso : Math.sqrt(Math.max(1, I.min || 1)*I.max)), ratio = 1, wait = 450;
  /** @param {number} v */
  const pose = v => t.applyConstraints({advanced: [{...acc, exposureMode: "manual", iso: v}]});
  await pose(iso); await lvSleep(450);
  // sonde : la caméra applique-t-elle l'ISO, et en combien de temps ?
  const L1 = await lvLum(); if (L1 == null) return null;
  const L1b = lvLumOnce() ?? L1, Lh = Math.max(L1, L1b), bas = Lh >= 250 ? 8 : 4;   // blanc saturé : la baisse doit être forte pour se voir
  let sens = Lh >= 200 ? -1 : 1, iso2 = clamp(sens > 0 ? 2*iso : iso/bas);
  if (iso2 === iso){ sens = -sens; iso2 = clamp(sens > 0 ? 2*iso : iso/bas); }
  if (iso2 === iso) return {ignore: true};
  await pose(iso2);
  const sat = sens < 0 && Lh >= 250, rep = await lvLumSuit(L1b, sens, 3000, sat); if (!rep) return null;
  // Partant d'un blanc saturé, une image restée blanche ne prouve rien (contrôle de la v34 : scène très claire, ISO
  // automatique près du minimum du capteur, la v34 concluait à tort que l'ISO était ignoré) : on poursuit alors la recherche
  // comme la v33, sans conclure. Hors saturation, aucune réponse en 3 s : la caméra n'applique pas l'ISO.
  if (!isFinite(rep.dt) && !sat){ try { await pose(iso); } catch(e){} return {ignore: true}; }
  wait = isFinite(rep.dt) ? Math.max(450, Math.min(2500, 1.5*rep.dt + 200)) : 450; iso = iso2;
  await lvSleep(isFinite(rep.dt) ? Math.min(1000, wait - rep.dt + 150) : 0);
  for (let it = 0; it < 6; it++){
    const L = await lvLum(); if (L == null) return null;
    ratio = lvLin(L0)/lvLin(L);
    if (L >= 250 && ratio < 1) ratio = Math.min(ratio, 0.5);           // blanc saturé : la mesure sous-estime l'excès
    if (Math.abs(Math.log(ratio)) < Math.log(1.12) || it === 5) break;
    const next = clamp(iso*Math.min(4, Math.max(0.25, ratio)));
    if (next === iso) break; iso = next;
    await pose(iso); await lvSleep(wait);
  }
  return {iso, ratio, incertain: !isFinite(rep.dt)};
}
/** @returns {Promise<string[]>} réglages figés */
async function lvFigerCamera(){
  const t = lvTrack(); lvFige = []; lvFigeExpo = "";
  if (!t || !t.getCapabilities || !t.applyConstraints) return lvFige;
  /** @type {MediaTrackCapabilities} */ const caps = t.getCapabilities() || {};
  /** @type {MediaTrackSettings} */ const st = t.getSettings ? t.getSettings() : {};
  let acc = lvZoomCt(t, caps);
  // 1. exposition : ISO cherché sur la luminosité d'avant, sinon laissée en automatique
  if ((caps.exposureMode || []).includes("manual")){
    const L0 = await lvLum(); let r = null;
    try { r = await lvFigerExposition(t, caps, st, acc, L0); } catch(e){ r = null; }
    if (r && !r.ignore && Math.abs(Math.log(r.ratio)) < Math.log(1.25)){
      acc = {...acc, exposureMode: "manual", iso: r.iso}; lvFige.push("exposition");
      lvFigeExpo = r.incertain ? "papier presque blanc : je ne peux pas contrôler que l'ISO est appliqué"
        : `luminosité à ${Math.round(100*Math.abs(Math.pow(r.ratio, 1/2.2) - 1))} % près`;
    } else {
      lvFigeExpo = r && r.ignore ? "exposition laissée en automatique : la caméra n'applique pas l'ISO demandé"
        : r ? "exposition laissée en automatique : la luminosité ne revenait pas à celle du calage"
        : "exposition laissée en automatique : le téléphone ne permet pas de régler l'ISO";
      try { await t.applyConstraints({advanced: [{...acc, exposureMode: "continuous"}]}); } catch(e){}
    }
  }
  // 2. balance des blancs : verrou sur la valeur du moment, sans température imposée (Chrome la remplacerait par un préréglage)
  // 3. mise au point : distance du moment si le téléphone la donne, sinon une mise au point unique
  for (const [nom, k, vals] of /** @type {[string, "whiteBalanceMode" | "focusMode", "focusDistance"[]][]} */ ([["balance des blancs", "whiteBalanceMode", []], ["mise au point", "focusMode", ["focusDistance"]]])){
    const modes = caps[k] || [];
    /** @type {MediaTrackConstraintSet} */ const v = {};
    vals.forEach(kk => { const x = st[kk]; if (x != null && caps[kk]) v[kk] = x; });
    /** @type {MediaTrackConstraintSet | null} */
    const c = modes.includes("manual") && (Object.keys(v).length || !vals.length) ? {[k]: "manual", ...v} : modes.includes("single-shot") ? {[k]: "single-shot"} : null;
    if (!c) continue;
    try { await t.applyConstraints({advanced: [{...acc, ...c}]}); acc = {...acc, ...c}; lvFige.push(nom); } catch(e){}
  }
  return lvFige;
}
/** @returns {Promise<boolean>} vrai si des réglages étaient figés */
async function lvLibererCamera(){
  const t = lvTrack(), had = lvFige.length; lvFige = []; if (!t || !had || !t.applyConstraints) return false;
  /** @type {MediaTrackCapabilities} */ const caps = t.getCapabilities ? t.getCapabilities() || {} : {};
  const c = lvZoomCt(t, caps);
  for (const k of /** @type {const} */ (["exposureMode", "whiteBalanceMode", "focusMode"])) if ((caps[k] || []).includes("continuous")) c[k] = "continuous";
  try { await t.applyConstraints({advanced: [c]}); } catch(e){}
  return true;
}
/** @param {MediaStreamTrack} track */
function lvInfo(track){
  /** @type {MediaTrackSettings} */ const st = track.getSettings ? track.getSettings() : {};
  const sel = $("lvCamSel"), o = sel.options[sel.selectedIndex];
  return `${o ? o.textContent : "caméra"}, ${st.width || "?"}×${st.height || "?"}`;
}
// changer d'objectif ou de zoom change l'image : l'ancienne référence ne vaut plus
function lvRecaler(){
  lvLibererCamera();
  if (!lvRef && !lvWatching) return;
  lvPause(); lvRef = false; $("bLvAuto").disabled = true;
  lvStatus("Objectif ou zoom changé : recale la cible avant de surveiller.");
}

async function startLvCam(){
  try {
    const prefs = lvCamPrefs();
    let track;
    try { track = await lvOpen(prefs.deviceId); }                    // objectif retenu la dernière fois
    catch(e){ if (!prefs.deviceId) throw e; track = await lvOpen(null); }
    // les noms des caméras ne sont lisibles qu'après l'autorisation : on choisit ensuite la principale
    const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "videoinput");
    const curId = track.getSettings ? track.getSettings().deviceId : null;
    if (!prefs.deviceId && cams.length > 1){
      const main = lvMainBack(cams);
      if (main && main.deviceId && main.deviceId !== curId) track = await lvOpen(main.deviceId);
    }
    const nowId = track.getSettings ? track.getSettings().deviceId : null;
    const sel = $("lvCamSel");
    sel.innerHTML = cams.map((d, i) => `<option value="${esc(d.deviceId)}"${d.deviceId === nowId ? " selected" : ""}>${esc(lvCamName(d, i))}</option>`).join("");
    sel.onchange = async () => {
      try { const t = await lvOpen(sel.value); lvFige = []; ls.set("c50_lvcam", {deviceId: sel.value, ...(lvCamPrefs().fige === false ? {fige: false} : {}), ...(lvCamPrefs().son ? {son: true} : {})}); lvSetupZoom(t); lvRecaler();
        lvStatus("Objectif : " + lvInfo(t) + ". Recale la cible avant de surveiller."); }
      catch(err){ lvStatus("Objectif indisponible : " + msgErreur(err)); }
    };
    $("lvCamRow").hidden = cams.length < 2 && !(track.getCapabilities && track.getCapabilities().zoom);
    lvSetupZoom(track);
    $("lvVideo").style.display = "block";
    $("lvPlaceholder").style.display = "none";
    $("bLvCamStart").disabled = true;
    $("bLvCamStop").disabled = false;
    $("bLvCal").disabled = false; $("bLvSave").disabled = false;
    $("bLvAuto").disabled = true;            // il faut d'abord caler la cible
    lvStatus(`Caméra active (${lvInfo(track)}). Cadre l'oculaire entier au centre de l'écran, règle la netteté avec la molette de la longue-vue jusqu'à voir « Cadrage bon », puis appuie sur « Caler la cible ».`);
    if (!lvCadTimer) lvCadTimer = setTimeout(lvCadTick, 1000);
    speakText("Caméra activée. Cale la cible.");
  } catch(err){
    lvStatus("Erreur caméra : " + msgErreur(err));
  }
}

function lvPause(){
  if (lvTimer) clearTimeout(lvTimer);
  lvTimer = null; lvWatching = false; lvPending = null;
  if (lvStream && !lvCadTimer) lvCadTimer = setTimeout(lvCadTick, 2000);
  $("bLvAuto").textContent = "Démarrer la surveillance";
}
function stopLvCam(){
  lvPause();
  if (lvStream){ lvStream.getTracks().forEach(t => t.stop()); lvStream = null; }
  lvFige = []; lvSonStop();
  $("lvCamRow").hidden = true;
  $("lvVideo").style.display = "none";
  $("lvPlaceholder").style.display = "block";
  $("bLvCamStart").disabled = false;
  $("bLvCamStop").disabled = true;
  $("bLvCal").disabled = true; $("bLvSave").disabled = true;
  $("bLvAuto").disabled = true;
  lvStatus("Caméra arrêtée." + lvBilan()); lvRef = false; $("lvCadrage").hidden = true;
  if (lvCadTimer){ clearTimeout(lvCadTimer); lvCadTimer = null; }
  speakText("Caméra arrêtée.");
}

// image courante de la caméra, dans une zone de dessin comme une photo importée (setImage attend un canvas)
/** @param {number} maxSide px @returns {HTMLCanvasElement | null} */
function lvRaw(maxSide){
  const v = $("lvVideo"); if (!lvStream || !v.videoWidth || !v.videoHeight) return null;
  const s = Math.min(1, maxSide/Math.max(v.videoWidth, v.videoHeight));
  const c = document.createElement("canvas"); c.width = Math.round(v.videoWidth*s); c.height = Math.round(v.videoHeight*s);
  ctx2d(c, false).drawImage(v, 0, 0, c.width, c.height); return c;
}
// Le cercle de l'oculaire est cherché à chaque image (le téléphone bouge) ; si une image ne le montre pas, on garde
// celui du calage. Sans oculaire au calage (cible filmée directement), aucune image n'est recadrée.
/** @param {HTMLCanvasElement | null} [raw] @returns {HTMLCanvasElement | null} */
function lvGrab(raw){ raw = raw || lvRaw(2600); if (!raw || !lvCircle) return raw; return lvCrop(raw, lvFindOculaire(raw) || lvCircle); }
// v34 : pile d'images. Chaque analyse moyenne LV_STACK images prises à ~0,15 s d'écart, comme les caméras de stand et le
// brevet Shotspot moyennent plusieurs images : le bruit du capteur, fort à travers une longue-vue, baisse d'environ √LV_STACK.
// Le téléphone peut bouger d'une image à l'autre : chaque image est recalée sur la première (translation estimée sur une
// image réduite au quart, méthode de Lucas-Kanade) ; une image décalée de plus de 8 px ou qui reste différente après
// recalage (bougé, flou de mouvement au départ du coup) est laissée de côté.
let LV_STACK = window.__lvStack != null ? Number(window.__lvStack) : 3, lvStackN = 0;
/** @typedef {{w: number, h: number, L: Float32Array}} Gris4  luminance au quart */
/** @param {HTMLCanvasElement} c @returns {Gris4} */
function lvGray4(c){
  const w = Math.max(8, c.width >> 2), h = Math.max(8, c.height >> 2), t = document.createElement("canvas"); t.width = w; t.height = h;
  const g = ctx2d(t); g.drawImage(c, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data, L = new Float32Array(w*h);
  for (let i = 0; i < w*h; i++) L[i] = (d[4*i] + d[4*i+1] + d[4*i+2])/3;
  return {w, h, L};
}
/** @param {Gris4} A @param {Gris4} B @returns {{dx: number, dy: number, mad: number}} */
function lvShift(A, B){       // translation (en px de l'image réduite) qui amène B sur A, et écart moyen restant
  const {w, h} = A, a = A.L, b = B.L; let dx = 0, dy = 0, mad = Infinity;
  /** @param {number} x @param {number} y */
  const smp = (x, y) => { const x0 = Math.floor(x), y0 = Math.floor(y); if (x0 < 0 || y0 < 0 || x0 >= w-1 || y0 >= h-1) return NaN;
    const fx = x - x0, fy = y - y0, i = y0*w + x0; return b[i]*(1-fx)*(1-fy) + b[i+1]*fx*(1-fy) + b[i+w]*(1-fx)*fy + b[i+w+1]*fx*fy; };
  const m = Math.round(0.1*Math.min(w, h));
  for (let it = 0; it < 8; it++){
    let sxx = 0, sxy = 0, syy = 0, sx = 0, sy = 0, se = 0, n = 0;
    for (let y = m; y < h-m; y += 2) for (let x = m; x < w-m; x += 2){ const i = y*w + x, v = smp(x + dx, y + dy); if (v !== v) continue;
      const gx = (a[i+1] - a[i-1])/2, gy = (a[i+w] - a[i-w])/2, e = a[i] - v;
      sxx += gx*gx; sxy += gx*gy; syy += gy*gy; sx += gx*e; sy += gy*e; se += Math.abs(e); n++; }
    const det = sxx*syy - sxy*sxy; mad = n ? se/n : Infinity; if (!n || det < 1e-6) break;
    const ux = (syy*sx - sxy*sy)/det, uy = (sxx*sy - sxy*sx)/det;   // a(x) ≈ b(x + d) : d += (Σ∇a∇aᵀ)⁻¹·Σ∇a·erreur
    dx += ux; dy += uy; if (Math.hypot(ux, uy) < 0.02 || Math.hypot(dx, dy) > 6) break;
  }
  return {dx, dy, mad};
}
/** @param {(HTMLCanvasElement | null)[]} images @returns {HTMLCanvasElement | null} moyenne des images recalées */
function lvStack(images){
  const frames = images.filter(f => f != null); lvStackN = frames.length ? 1 : 0; if (frames.length < 2) return frames[0] || null;
  const ref = frames[0], W = ref.width, H = ref.height, g0 = lvGray4(ref);
  const sh = frames.slice(1).map(f => f.width === W && f.height === H ? lvShift(g0, lvGray4(f)) : null);
  const mads = sh.filter(s => s != null).map(s => s.mad).sort((p, q) => p - q), mad0 = mads.length ? mads[0] : 0;
  const keep = [ref], cv = document.createElement("canvas"); cv.width = W; cv.height = H; const g = ctx2d(cv);
  const acc = new Float32Array(W*H*3); let nAcc = 0;
  /** @param {HTMLCanvasElement} c */
  const add = c => { const d = (c === cv ? g : ctx2d(c)).getImageData(0, 0, W, H).data;
    for (let i = 0, j = 0; i < d.length; i += 4, j += 3){ acc[j] += d[i]; acc[j+1] += d[i+1]; acc[j+2] += d[i+2]; } nAcc++; };
  add(ref);
  sh.forEach((s, k) => { if (!s || Math.hypot(s.dx, s.dy) > 2 || s.mad > 1.5*mad0 + 2) return;     // 2 px réduits = 8 px
    g.drawImage(ref, 0, 0); g.drawImage(frames[k+1], -4*s.dx, -4*s.dy); add(cv); keep.push(frames[k+1]); });
  lvStackN = nAcc; if (nAcc < 2) return ref;
  const out = g.createImageData(W, H), o = out.data;
  for (let i = 0, j = 0; i < o.length; i += 4, j += 3){ o[i] = acc[j]/nAcc; o[i+1] = acc[j+1]/nAcc; o[i+2] = acc[j+2]/nAcc; o[i+3] = 255; }
  g.putImageData(out, 0, 0); return cv;
}
// LV_STACK images de la caméra, chacune attendue comme une image vidéo nouvelle (requestVideoFrameCallback quand il existe)
/** @returns {Promise<HTMLCanvasElement | null>} */
async function lvRawStack(){
  const v = $("lvVideo"), fr = [lvRaw(2600)];
  for (let k = 1; k < LV_STACK; k++){
    await /** @type {Promise<void>} */ (new Promise(r => { let done = false; const fin = () => { if (!done){ done = true; r(); } }; setTimeout(fin, 150);
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(() => setTimeout(fin, 100)); }));
    fr.push(lvRaw(2600)); }
  return lvStack(fr);
}
// À travers une longue-vue, l'image est un disque clair (le champ de l'oculaire) dans un grand cadre noir. Ce cadre est
// plus sombre que le visuel, qui paraît gris : le calage le prenait pour le visuel et échouait (essai du 27/10, S21).
// On repère le disque une fois, au calage, et chaque image est recadrée dessus, le noir autour repeint couleur papier.
// Sans cadre noir (téléphone tenu devant la cible), l'image reste telle quelle.
/** @param {HTMLCanvasElement} c @returns {Oculaire | null} */
function lvFindOculaire(c){
  const k = Math.min(1, 400/Math.max(c.width, c.height)), w = Math.max(1, Math.round(c.width*k)), h = Math.max(1, Math.round(c.height*k));
  const t = document.createElement("canvas"); t.width = w; t.height = h; const g = ctx2d(t);
  g.drawImage(c, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data, N = w*h, L = new Float32Array(N);
  for (let i=0;i<N;i++) L[i] = (d[4*i] + d[4*i+1] + d[4*i+2])/3;
  const srt = Float32Array.from(L).sort(), T = Math.max(30, 0.3*srt[Math.floor(0.95*(N-1))]);
  // Contour du champ : pixels clairs qui touchent le noir extérieur (le noir relié au bord de l'image ; le visuel, à
  // l'intérieur, n'en fait pas partie), hors bord de l'image. On y ajuste un cercle (moindres carrés, puis quatre passes
  // qui écartent les points de plus en plus près du cercle, jusqu'à 4 %). Le 01/11, le champ débordait des côtés de l'image : l'ancienne méthode, qui
  // supposait un disque entier, ne le voyait plus. Une feuille carrée sur fond sombre ne donne pas un cercle : refusée.
  let n = 0; for (let i=0;i<N;i++) if (L[i] > T) n++;
  if (n < 0.05*N) return null;
  const out = new Uint8Array(N);
  /** @type {number[]} */ const st = [];
  for (let x=0;x<w;x++) for (const y of [0, h-1]){ const i = y*w+x; if (L[i] <= T && !out[i]){ out[i] = 1; st.push(i); } }
  for (let y=0;y<h;y++) for (const x of [0, w-1]){ const i = y*w+x; if (L[i] <= T && !out[i]){ out[i] = 1; st.push(i); } }
  while (st.length){ const i = st.pop(); if (i === undefined) break; const x = i%w, y = (i/w)|0;
    for (const j of [x>0?i-1:-1, x<w-1?i+1:-1, y>0?i-w:-1, y<h-1?i+w:-1]) if (j >= 0 && !out[j] && L[j] <= T){ out[j] = 1; st.push(j); } }
  let nOut = 0; for (let i=0;i<N;i++) if (out[i]) nOut++;
  if (nOut < 0.08*N) return null;                                            // pas de cadre noir : photo ordinaire
  /** @type {number[][]} */ let P = [];
  for (let y=2;y<h-2;y++) for (let x=2;x<w-2;x++){ const i = y*w+x; if (L[i] > T && (out[i-1] || out[i+1] || out[i-w] || out[i+w])) P.push([x, y]); }
  if (P.length < 60) return null;
  /** @param {number[][]} pts @returns {{cx: number, cy: number, R: number} | null} cercle des moindres carrés */
  const fit = pts => { let sx=0, sy=0, sxx=0, syy=0, sxy=0, sxz=0, syz=0, sz=0; const m = pts.length;
    for (const [x, y] of pts){ const z = x*x + y*y; sx+=x; sy+=y; sxx+=x*x; syy+=y*y; sxy+=x*y; sxz+=x*z; syz+=y*z; sz+=z; }
    // x² + y² + D x + E y + F = 0, résolu par les équations normales (3 × 3)
    const A = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, m]], B = [-sxz, -syz, -sz];
    /** @param {number[][]} M */
    const det3 = M => M[0][0]*(M[1][1]*M[2][2]-M[1][2]*M[2][1]) - M[0][1]*(M[1][0]*M[2][2]-M[1][2]*M[2][0]) + M[0][2]*(M[1][0]*M[2][1]-M[1][1]*M[2][0]);
    const d = det3(A); if (Math.abs(d) < 1e-9) return null;
    const sol = [0,1,2].map(c => det3(A.map((row, r) => row.map((v, cc) => cc === c ? B[r] : v))) / d);
    const cx = -sol[0]/2, cy = -sol[1]/2, R = Math.sqrt(Math.max(0, cx*cx + cy*cy - sol[2])); return {cx, cy, R}; };
  let C = fit(P);
  for (const tol of [0.25, 0.12, 0.06, 0.04]){ if (!C) return null;   // écarte peu à peu les points hors du cercle (zone claire hors champ)
    const c0 = C, Q = P.filter(([x, y]) => Math.abs(Math.hypot(x-c0.cx, y-c0.cy) - c0.R) < tol*c0.R); if (Q.length < 60) return null; P = Q; C = fit(P); }
  if (!C || C.R < 0.15*Math.min(w, h) || C.R > 1.2*Math.max(w, h)) return null;
  const c1 = C, rms = Math.sqrt(P.reduce((a, [x, y]) => a + (Math.hypot(x-c1.cx, y-c1.cy) - c1.R)**2, 0) / P.length);
  if (rms > 0.02*C.R) return null;                                            // le contour n'est pas un cercle
  // il faut qu'une bonne part du cercle soit visible : au moins un quart de sa circonférence en points de contour
  if (P.length < 0.25*2*Math.PI*C.R) return null;
  const cx = C.cx, cy = C.cy, R = C.R;
  /** @type {number[]} */ const vals = []; for (let i=0;i<N;i++){ const x = i%w, y = (i/w)|0; if ((x-cx)**2 + (y-cy)**2 < (0.95*R)**2) vals.push(i); }
  vals.sort((a,b) => L[a]-L[b]); const top = vals.slice(Math.floor(0.85*vals.length));
  let r=0, gg=0, b=0; for (const i of top){ r += d[4*i]; gg += d[4*i+1]; b += d[4*i+2]; }
  // Bord réel du champ, rayon par rayon : en partant de l'extérieur, premier pixel clair. Le champ n'est pas un disque
  // parfait (croissant d'ombre quand le téléphone est décentré) : sur l'image du 28/10, une quarantaine de faux trous
  // longeaient ce croissant. On garde la médiane de 7 rayons voisins, puis on retire une marge de 4 % du rayon. La recherche part de 1,08 × le rayon : plus loin, une
  // zone claire hors du champ (feuillage, ciel) serait prise pour le bord.
  const NA = 180, raw = new Float32Array(NA);
  for (let a=0; a<NA; a++){ const ca = Math.cos(2*Math.PI*a/NA), sa = Math.sin(2*Math.PI*a/NA); raw[a] = 0.5*R;
    for (let rr = 1.08*R; rr > 0.5*R; rr -= 0.5){ const x = Math.round(cx + rr*ca), y = Math.round(cy + rr*sa);
      if (x < 0 || y < 0 || x >= w || y >= h) continue; if (L[y*w + x] > T){ raw[a] = rr; break; } } }
  /** @type {number[]} */ const edge = []; for (let a=0; a<NA; a++){ /** @type {number[]} */ const v = []; for (let j=-3; j<=3; j++) v.push(raw[(a+j+NA)%NA]); v.sort((p,q) => p-q); edge.push((v[3] - 0.04*R)/k); }
  return {cx: cx/k, cy: cy/k, R: R/k, edge, paper: `rgb(${Math.round(r/top.length)},${Math.round(gg/top.length)},${Math.round(b/top.length)})`, w: c.width, h: c.height};
}
/** Recadre l'image sur le champ de l'oculaire, le noir autour repeint couleur papier. @param {HTMLCanvasElement | null} c @param {Oculaire | null} o @returns {HTMLCanvasElement | null} */
function lvCrop(c, o){
  if (!c || !o) return c;
  // Cadre du champ, limité à la photo : au-delà, peindre du papier ferait des bords de la photo des contours internes,
  // que la détection ne sait plus écarter (01/11 : champ plus large que l'image, faux trous le long des côtés).
  const f = c.width/o.w, cx = o.cx*f, cy = o.cy*f, R = o.R*f;
  const x0 = Math.max(0, Math.round(cx - 1.1*R)), y0 = Math.max(0, Math.round(cy - 1.1*R));
  const x1 = Math.min(c.width, Math.round(cx + 1.1*R)), y1 = Math.min(c.height, Math.round(cy + 1.1*R)), bw = x1 - x0, bh = y1 - y0;
  if (bw < 10 || bh < 10) return c;
  const out = document.createElement("canvas"); out.width = bw; out.height = bh; const g = ctx2d(out, false);
  g.fillStyle = o.paper; g.fillRect(0, 0, bw, bh);
  g.save(); g.beginPath();
  if (o.edge){ const NA = o.edge.length; for (let a=0; a<NA; a++){ const t = 2*Math.PI*a/NA, rr = Math.min(0.97*R, o.edge[a]*f);
      const x = cx - x0 + rr*Math.cos(t), y = cy - y0 + rr*Math.sin(t); a ? g.lineTo(x, y) : g.moveTo(x, y); } g.closePath(); }
  else g.arc(cx - x0, cy - y0, 0.97*R, 0, 2*Math.PI);
  g.clip();
  g.drawImage(c, x0, y0, bw, bh, 0, 0, bw, bh); g.restore();
  // bord du champ, en px de cette image : la détection écarte tout candidat qui le touche, comme le bord d'une photo
  out.field = {cx: cx - x0, cy: cy - y0, r: o.edge ? o.edge.map(e => Math.min(0.97*R, e*f)) : null, R: 0.97*R};
  return out;
}
// heure d'horloge vue par le tireur, en mm (y vers le haut) ; près du centre, la direction ne veut rien dire
/** @param {number} x @param {number} y mm */
function convertClockDirection(x, y){
  let hour = Math.round(((Math.atan2(x, y) * 180 / Math.PI + 360) % 360) / 30) % 12;
  return hour === 0 ? 12 : hour;
}
/** @param {Coup} p */
function lvPhrase(p){
  const sc = scoreShot(p, calMm()), r = Math.hypot(p.x, p.y);
  const pts = `${sc.near < 0.4 ? "environ " : ""}${sc.pts} point${sc.pts > 1 ? "s" : ""}${sc.x ? ", mouche" : ""}`;
  if (r < 5) return `${pts}, au centre`;
  const h = convertClockDirection(p.x, p.y);
  return `${pts}, à ${h} heure${h > 1 ? "s" : ""}`;
}
function lvBilan(){
  if (!lvRef || state.sample) return "";      // bilan seulement si une cible a été calée en mode direct
  const sh = currentShots(), st = computeStats(sh, calMm(), distM() || 25);
  return ` Bilan : ${sh.length} impact${sh.length > 1 ? "s" : ""}, ${st.total} points.${lvSon ? ` Coups entendus : ${lvSon.n}.` : ""}`;
}
// Plus exigeant que pour une photo : les trois cordons (9, 8 et bord du visuel) doivent être retrouvés. Sur l'image de
// test d'une caméra sans cible, le calage ordinaire « réussissait » sans aucun cordon et donnait 26 faux impacts.
// Images suivantes (strict = false) : bord du visuel et un cordon suffisent ; l'échelle est de toute façon comparée à la
// référence à 2 % près (lvEcart). Exiger les trois cordons faisait rejeter des images floues mais justes.
function lvCalOk(strict = true){ const r = (state.calInfo || []).map(m => m.R); if (!getCal() || state.calSuspect) return false;
  return strict ? [50, 75, 100].every(R => r.includes(R)) : r.includes(100) && (r.includes(50) || r.includes(75)); }
// copie de l'état de l'onglet Analyse, pour revenir en arrière quand une image n'apporte pas de trou confirmé
/** @returns {Etat} */
function lvSnap(){ return Object.assign({}, state, {view: {...state.view}}); }
/** @param {Etat} snap */
function lvRestore(snap){
  Object.keys(state).forEach(k => { if (!(k in snap)) Reflect.deleteProperty(state, k); }); Object.assign(state, snap);
  $("badge").hidden = !state.sample && !state.curSeries; $("badge").textContent = `Série ${(state.curSeries||0)+1}`; refresh();
}

// Mesures globales d'une image calée : échelle, luminance du visuel (55–70 mm) et du papier (105–120 mm), relevées
// hors des axes où sont les chiffres. Un coup ne les change pas (un trou couvre ~1 % de la couronne mesurée) ; un
// changement de lumière ou de zoom, si : entre deux images réelles du 28/10, échelle +3 %, visuel +14 %, papier +6 %.
/** @returns {MesuresImage | null} */
function lvMesures(){
  const cal = getCal(), img = state.img; if (!cal || !img) return null;
  const d = ctx2d(img).getImageData(0, 0, img.width, img.height).data;
  /** @param {number} r0 @param {number} r1 */
  const moy = (r0, r1) => { let sm = 0, n = 0;
    for (let a=0; a<360; a+=3){ if (a%90 < 12 || a%90 > 78) continue;
      for (let r=r0; r<=r1; r+=2.5){ const q = mmToImg(cal, r*Math.cos(a*Math.PI/180), r*Math.sin(a*Math.PI/180)), x = Math.round(q.x), y = Math.round(q.y);
        if (x < 0 || y < 0 || x >= img.width || y >= img.height) continue; const i = 4*(y*img.width + x); sm += d[i] + d[i+1] + d[i+2]; n++; } }
    return n ? sm/(3*n) : null; };
  return {px: cal.pxmm, vis: moy(55, 70), pap: moy(105, 120)};
}
// v31 : la comparaison se fait sur la couleur, recalée et à lumière égalisée (colorDiff) ; un réglage de zoom de quelques %
// ou un nuage ne justifient plus de tout remettre à zéro (15/11 : chaque image repartait de zéro). Seuils : 6 % d'échelle,
// 25 % de lumière (au-delà, 06/11 : 7 % de zoom, le changement ne se distingue plus du bruit).
// v32 : référence moyennée. Comme le brevet Shotspot (US 9 129 356), la référence n'est plus une seule image mais la
// moyenne des dernières images sans coup (LV_AVG, moyenne glissante, chaque image recalée sur la précédente par lkAlign) :
// le bruit du capteur, fort à travers une longue-vue, baisse d'autant. Remise à une seule image après un coup confirmé
// ou un changement brusque (lvEcart), et si le recalage fin échoue.
let LV_AVG = window.__lvAvg != null ? Number(window.__lvAvg) : 4;
/** @type {{img: HTMLCanvasElement | null, raster: ReleveCouleur | null, n: number} | null} */ let lvAvg = null;
const lvSetRef = () => { lvRefMes = lvMesures(); lvAvg = null; };   // pour les essais (window.__c50)
/** @param {boolean} mix */
function lvAvgUpdate(mix){
  const c = lvColLast; setLvColLast(null);
  if (!(LV_AVG > 1) || !c || c.img !== state.img){ lvAvg = null; return; }
  if (!mix || !c.Ca || !c.Ca.lk){ lvAvg = {img: state.img, raster: c.cur, n: 1}; return; }
  const m = Math.min(c.n, LV_AVG - 1), P = c.P, C = c.Ca, N = P.L.length;
  /** @param {"L" | "A" | "B"} k */
  const mele = k => { const a = P[k], b = C[k], o = new Float32Array(N);
    for (let q = 0; q < N; q++){ const x = a[q], y = b[q]; o[q] = x !== x ? y : y !== y ? x : (x*m + y)/(m + 1); }
    return o; };
  const L = mele("L"), A = mele("A"), B = mele("B");
  lvAvg = {img: state.img, raster: {n: P.n, half: P.half, L, A, B}, n: m + 1};
}
/** Changement brusque d'échelle ou de lumière (null compté 0, comme avant). @param {MesuresImage | null} a @param {MesuresImage | null} b */
const lvEcart = (a, b) => !a || !b || Math.abs(a.px/b.px - 1) > 0.06 || Math.abs((a.vis ?? 0)/(b.vis ?? 0) - 1) > 0.25 || Math.abs((a.pap ?? 0)/(b.pap ?? 0) - 1) > 0.25;
/** Analyse d'une image du direct. @param {HTMLCanvasElement | null} canvas @returns {Coup[] | null} coups confirmés, mm */
function lvFrame(canvas){
  if (!canvas) return null;
  const before = lvSnap(), fs = $("fShots").value;
  if (!prepareNextSeries()) return null;
  if (lvAvg && state.prevCol && lvAvg.img === state.prevCol.img){ state.prevCol.raster = lvAvg.raster; state.prevCol.avgN = lvAvg.n; }
  setLvColLast(null);
  const serie = state.curSeries;
  $("fShots").value = "1";
  state.exclCells = 4;     // à travers l'oculaire, un léger décalage laissait dépasser le bord d'un chiffre imprimé
  state.lvStrict = true;
  try { setImage(canvas, false, true); } finally { $("fShots").value = fs; delete state.exclCells; delete state.lvStrict; }
  lvTouched = true;
  const cal = getCal();
  if (!cal || !lvCalOk(false)){
    lvRestore(before); lvPending = null;
    if (++lvFails >= 3) lvStatus("Cible mal vue sur la caméra (flou, reflet ou cadrage) : vérifie que tout le visuel noir est dans l'image.");
    return null;
  }
  lvFails = 0;
  // un coup placé par le changement de couleur (diff, v31) est gardé : c'est souvent le seul signe d'un trou dans le noir
  state.holes = state.holes.filter(h => !((h.s||0) === serie && h.est && !h.diff));
  const nouvH = state.holes.filter(h => (h.s||0) === serie), nouv = nouvH.map(h => imgToMm(cal, h.x, h.y));
  // Référence glissante : une image sans trou nouveau devient la référence de la suivante (même trous, pas de série
  // en plus). Entre deux images à 3 s d'intervalle, lumière et zoom changent peu ; un nuage ou un réglage de zoom est
  // ainsi absorbé peu à peu au lieu de faire voir des chiffres imprimés comme des trous (images du 28/10 : 1 et 5
  // fausses annonces quand on comparait à l'image du calage). Changement brusque d'échelle ou de lumière : l'image
  // devient la nouvelle référence sans rien annoncer (un coup tiré à cet instant précis est alors perdu).
  const mes = lvMesures();
  const nouvelleRef = () => { state.holes = state.holes.filter(h => (h.s||0) !== serie); state.curSeries = before.curSeries;
    $("badge").textContent = `Série ${(state.curSeries||0)+1}`; lvRefMes = mes; lvPending = null; refresh(); };
  if (lvEcart(mes, lvRefMes)){ nouvelleRef(); lvAvgUpdate(false); if (nouv.length) lvStatus("Lumière ou cadrage changé : nouvelle image de référence, rien n'est annoncé."); return null; }
  if (!nouv.length){ nouvelleRef(); lvAvgUpdate(true); return null; }
  // Confirmation trou par trou : chaque trou nouveau doit être revu au même endroit (4 mm) sur LV_CONFIRM images de
  // suite. Exiger le même ensemble de trous d'une image à l'autre laissait la voix muette au stand (01/11) : quelques
  // faux trous qui apparaissent et disparaissent suffisaient à ne jamais confirmer le vrai.
  const suivi = nouv.map(p => { const q = (lvPending || []).find(q => Math.hypot(p.x-q.x, p.y-q.y) <= LV_MATCH_MM); return {x: p.x, y: p.y, n: q ? q.n + 1 : 1}; });
  const ok = suivi.map(t => t.n >= LV_CONFIRM);
  if (!ok.some(Boolean)){ lvPending = suivi; lvRestore(before); return null; }   // la référence reste celle d'avant le trou
  // on ne garde dans la séance que les trous confirmés ; les autres candidats de cette image sont oubliés
  const garde = new Set(nouvH.filter((h, i) => ok[i]));
  state.holes = state.holes.filter(h => (h.s||0) !== serie || garde.has(h)); refresh();
  lvPending = null; lvRefMes = mes; lvAvgUpdate(false);
  return nouv.filter((p, i) => ok[i]);
}
// v34 : chaque analyse prend une pile de LV_STACK images (lvRawStack) ; après le bruit d'un coup, l'analyse part tout de
// suite et se répète sans attendre les 3 s (lvPlan), le temps que le coup soit confirmé.
async function lvTick(){
  lvTimer = null;
  if (!lvWatching) return;
  if (lvBusy){ lvPlan(); return; }
  const t = performance.now();
  if (lvSon && t - lvSon.last < LV_SON_CALME){ lvPlan(lvSon.last + LV_SON_CALME - t); return; }   // l'arme et la longue-vue vibrent encore
  lvBusy = true;
  try {
    const raw = await lvRawStack();
    if (lvWatching){
      const nouv = lvFrame(lvGrab(raw));
      if (lvCalOk(false)) try { lvCadrageCourant(); } catch(e){}
      if (nouv){
        lvAnnonces.push(state.curSeries); $("bLvRetire").disabled = false; if (lvSon) lvSon.attente = false;
        const txt = nouv.map(lvPhrase).join(". ");
        lvStatus(`Impact${nouv.length > 1 ? "s" : ""} : ${txt}.${lvBilan()}`);
        speakText(`${nouv.length > 1 ? nouv.length + " impacts. " : ""}${txt}.`);
      }
    }
  } catch(e){ lvStatus("Erreur pendant l'analyse : " + msgErreur(e)); }
  lvBusy = false;
  lvPlan();
}
/** @param {number} [ms] délai, sinon 0,25 s après un bruit de coup ou 3 s */
function lvPlan(ms){
  if (lvTimer) clearTimeout(lvTimer); lvTimer = null; if (!lvWatching) return;
  const vite = lvSon && lvSon.attente && performance.now() - lvSon.last < LV_SON_FENETRE;
  lvTimer = setTimeout(lvTick, ms != null ? Math.max(0, ms) : vite ? 250 : LV_PERIOD);
}

// ---------- v34 : bruit du coup ----------
// Idée relevée dans l'étude des applis (aucune ne la décrit, piste « déclenchement au son ») : le micro du téléphone
// entend le départ du coup. Le son ne décide de rien : il ne fait qu'avancer l'analyse. Après un bruit de coup, on attend
// LV_SON_CALME (vibrations) puis on analyse en continu pendant LV_SON_FENETRE, au lieu d'une image toutes les 3 s : le coup
// est annoncé dès qu'il est confirmé sur LV_CONFIRM images. Les coups des voisins de pas de tir déclenchent aussi une
// analyse, sans rien annoncer de plus (rien ne change dans ce qui compte pour un trou). Sans bruit entendu (micro refusé,
// coup trop faible), la surveillance continue toutes les 3 s comme avant.
// Détection : crête au-dessus de 0,5 (pleine échelle 1) et énergie 8 fois au-dessus du bruit de fond, une fois par seconde
// au plus. Réglé sur des sons de synthèse seulement : jamais essayé au stand.
const LV_SON_CALME = 500, LV_SON_FENETRE = 8000;
/** @returns {Promise<MicroCoup | null>} */
async function lvSonStart(){
  if (lvSon || !$("lvSonChk").checked) return lvSon;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC || !navigator.mediaDevices){ lvSonErr = "micro indisponible sur ce navigateur"; return null; }
  try {
    const st = await avecDelai(navigator.mediaDevices.getUserMedia({audio: {echoCancellation: false, noiseSuppression: false, autoGainControl: false}, video: false}),
      LV_DELAI_MEDIA, "Micro", lvFermeFlux);
    const ctx = new AC(), src = ctx.createMediaStreamSource(st), an = ctx.createAnalyser(); an.fftSize = 2048; src.connect(an);
    // v42 : sans toucher récent, Android peut laisser resume() en attente sans fin ; on n'attend que 3 s
    if (ctx.state === "suspended") try { await avecDelai(ctx.resume(), 3000, "Micro"); } catch(e){ /* état relu ci-dessous */ }
    lvSon = {st, ctx, an, buf: new Float32Array(an.fftSize), fond: null, last: -1e9, n: 0, attente: false};
    lvSon.timer = setInterval(lvSonTick, 30);
    lvSonErr = ctx.state === "running" ? "" : "micro mis en pause par le navigateur";
  } catch(e){ lvSon = null; lvSonErr = "micro refusé ou indisponible (" + msgErreur(e) + ")"; }
  return lvSon;
}
function lvSonStop(){
  if (!lvSon) return; clearInterval(lvSon.timer);
  try { lvSon.st.getTracks().forEach(t => t.stop()); lvSon.ctx.close(); } catch(e){}
  lvSon = null;
}
// niveau du son toutes les 30 ms (fenêtre de 2048 échantillons, 43 ms à 48 kHz : rien ne passe entre deux lectures)
/** @param {Float32Array} buf @returns {{pk: number, rms: number}} crête et énergie */
function lvSonNiveau(buf){ let pk = 0, e = 0; for (let i = 0; i < buf.length; i++){ const v = buf[i], a = v < 0 ? -v : v; if (a > pk) pk = a; e += v*v; }
  return {pk, rms: Math.sqrt(e/buf.length)}; }
/** @param {{fond: number | null, last: number}} s @param {{pk: number, rms: number}} niv @param {number} t ms */
function lvSonEstCoup(s, niv, t){
  const coup = niv.pk >= 0.5 && s.fond != null && niv.rms > 8*s.fond + 0.003 && t - s.last > 1000;
  if (!coup && niv.pk < 0.5) s.fond = s.fond == null ? niv.rms : 0.97*s.fond + 0.03*niv.rms;   // bruit de fond, hors coups
  return coup;
}
function lvSonTick(){
  const s = lvSon; if (!s) return; s.an.getFloatTimeDomainData(s.buf);
  const t = performance.now();
  if (!lvSonEstCoup(s, lvSonNiveau(s.buf), t)) return;
  s.last = t; s.n++; s.attente = true;
  if (lvWatching && !lvBusy) lvPlan(LV_SON_CALME);
}
// fausse annonce : on la retire de la séance sans arrêter la surveillance. Le trou (ou le faux trou) reste dans l'image de
// référence : il n'est pas annoncé de nouveau.
$("bLvRetire").onclick = () => {
  const s = lvAnnonces.pop(); $("bLvRetire").disabled = !lvAnnonces.length; if (s == null) return;
  const n = state.holes.filter(h => (h.s||0) === s).length;
  state.holes = state.holes.filter(h => (h.s||0) !== s);
  if (state.curSeries === s) state.curSeries = Math.max(0, s - 1);
  $("badge").textContent = `Série ${(state.curSeries||0)+1}`; lvPending = null; refresh(); lvTouched = true;
  lvStatus(`Dernier coup retiré (${n} impact${n > 1 ? "s" : ""}).${lvBilan()}`); speakText("Dernier coup retiré.");
};
$("lvSonChk").checked = lvCamPrefs().son === true;
$("lvSonChk").onchange = () => { ls.set("c50_lvcam", {...lvCamPrefs(), son: $("lvSonChk").checked}); if (!$("lvSonChk").checked) lvSonStop(); else if (lvWatching) lvSonStart(); };

// ---------- v31 : assistant de calage du téléphone sur la longue-vue ----------
// Mesures de l'image courante, en clair et en couleur (vert / orange / rouge), pour régler vite le téléphone. Repères tirés
// du 15/11 : le cadrage des photos 6 à 9 (oculaire entier, cible visible jusqu'au 2, bord du visuel flou sur 2 à 3 mm,
// 3,8 px/mm dans l'appli) est le plus exploitable ; zoomer davantage n'apporte rien, la détection travaille à 3,5 px/mm.
/** @typedef {{px: number, Rmax: number, net: number | null, dec: number | null, coupe: boolean | null, oculaire: boolean}} QualiteImage */
/** @param {HTMLCanvasElement} img @param {Calage} cal @param {Oculaire | null} oc @returns {QualiteImage} */
function lvQualite(img, cal, oc){
  const W = img.width, H = img.height, d = ctx2d(img).getImageData(0, 0, W, H).data;
  const F = img.field, Fr = F ? F.r : null, NA = Fr ? Fr.length : 0;
  /** @param {Point} q */
  const dedans = q => { if (q.x < 0 || q.y < 0 || q.x >= W || q.y >= H) return false; if (!F) return true;
    const X = q.x - F.cx, Y = q.y - F.cy, rl = Fr && NA ? Fr[Math.round(((Math.atan2(Y, X) + 2*Math.PI) % (2*Math.PI)) / (2*Math.PI) * NA) % NA] : F.R;
    return Math.hypot(X, Y) < rl; };
  /** @param {Point} q */
  const lum = q => { const k = 4*(Math.round(q.y)*W + Math.round(q.x)); return (d[k] + d[k+1] + d[k+2])/3; };
  // cible visible : plus grand cercle (100 à 250 mm) vu sur 95 % de son tour
  let Rmax = 0; for (let R = 100; R <= 250; R += 25){ let n = 0; for (let a = 0; a < 360; a += 5){ const q = mmToImg(cal, R*Math.cos(a*Math.PI/180), R*Math.sin(a*Math.PI/180)); if (dedans(q)) n++; }
    if (n >= 0.95*72) Rmax = R; else break; }
  // netteté : largeur 10–90 % du bord du visuel (r = 100 mm), médiane de 40 rayons hors des axes des chiffres
  /** @type {number[]} */ const larg = [];
  for (let a = 4; a < 360; a += 9){ if (a % 90 < 12 || a % 90 > 78) continue; /** @type {number[]} */ const p = [];
    for (let r = 92; r <= 108; r += 0.25){ const q = mmToImg(cal, r*Math.cos(a*Math.PI/180), r*Math.sin(a*Math.PI/180)); if (!dedans(q)){ p.length = 0; break; } p.push(lum(q)); }
    if (p.length < 60) continue; const lo = p.slice(0, 12).sort((x, y) => x - y)[6], hi = p.slice(-12).sort((x, y) => x - y)[6], c = hi - lo; if (c < 20) continue;
    const i10 = p.findIndex(v => v > lo + 0.1*c), i90 = p.findIndex(v => v > lo + 0.9*c); if (i10 >= 0 && i90 >= i10) larg.push((i90 - i10)*0.25); }
  larg.sort((x, y) => x - y);
  const net = larg.length >= 6 ? larg[larg.length >> 1] : null;
  // oculaire : entier dans l'écran ? cible centrée dans l'oculaire (écart des centres, en rayons de l'oculaire)
  const coupe = oc ? (oc.cx - oc.R < -0.03*oc.w || oc.cx + oc.R > 1.03*oc.w || oc.cy - oc.R < -0.03*oc.h || oc.cy + oc.R > 1.03*oc.h) : null;
  const dec = F ? Math.hypot(cal.cx - F.cx, cal.cy - F.cy)/F.R : null;
  return {px: cal.pxmm, Rmax, net, dec, coupe, oculaire: !!oc};
}
/** @param {QualiteImage} q @returns {string} */
function lvCadrageHtml(q){
  /** @param {number} c 0 rouge, 1 orange, 2 vert */
  const pt = c => `<span style="color:${c === 2 ? "var(--ok, #2e9d5b)" : c === 1 ? "#d98a00" : "var(--bad, #d64545)"}">●</span>`;
  const z = q.Rmax ? 11 - q.Rmax/25 : null, dec = q.dec ?? 0;   // dec absent : compté 0, comme avant
  /** @type {string[]} */ const it = [], conseils = [];
  // l'oculaire peut déborder sur les côtés de l'écran (photos 6 à 9 du 15/11) : ce qui compte, c'est la cible au centre
  const cO = !q.oculaire ? 1 : dec < 0.15 ? 2 : dec < 0.3 ? 1 : 0;
  it.push(`${pt(cO)} ${!q.oculaire ? "oculaire plus grand que l'écran" : dec < 0.15 ? "cible centrée dans l'oculaire" : "cible décentrée dans l'oculaire"}`);
  if (cO < 2) conseils.push(!q.oculaire ? "baisse le zoom jusqu'à voir le cercle de l'oculaire" : "oriente la longue-vue pour mettre le visuel noir au centre du cercle");
  const cZ = q.Rmax >= 125 ? 2 : q.Rmax >= 100 ? 1 : 0;
  it.push(`${pt(cZ)} ${z ? `cible visible jusqu'au ${z} tout autour` : "visuel noir coupé"}`);
  if (cZ < 2) conseils.push("baisse le zoom ou recentre : il faut voir la cible au moins jusqu'au 6 tout autour");
  const cN = q.net == null ? 0 : q.net <= 2.5 ? 2 : q.net <= 3.5 ? 1 : 0;
  it.push(`${pt(cN)} ${q.net == null ? "netteté non mesurée" : `netteté : bord du visuel flou sur ${fmt(q.net, 1)} mm`}`);
  if (cN < 2) conseils.push("fais la mise au point avec la molette de la longue-vue");
  const cP = q.px >= 3.2 ? 2 : q.px >= 2.5 ? 1 : 0;
  it.push(`${pt(cP)} ${fmt(q.px, 1)} px/mm`);
  if (cP < 2) conseils.push("monte un peu le zoom");
  const tout = Math.min(cO, cZ, cN, cP);
  return `<b>Cadrage ${tout === 2 ? "bon" : tout === 1 ? "acceptable" : "à corriger"}</b> : ${it.join(" · ")}${conseils.length ? `<br>${conseils[0][0].toUpperCase() + conseils[0].slice(1)}.` : ""}`;
}
/** @param {QualiteImage | null} q */
function lvShowCadrage(q){ const el = $("lvCadrage"); if (!q){ el.hidden = false; el.innerHTML = "<b>Cadrage</b> : cible non trouvée. Mets le visuel noir entier dans l'image, oculaire au centre."; return; }
  el.hidden = false; el.innerHTML = lvCadrageHtml(q); }
// Avant la surveillance, une mesure toutes les 2 s sur l'image de la caméra, sans toucher à l'onglet Analyse
/** @type {Minuterie | null} */ let lvCadTimer = null;
/** Cadrage de l'image calée de l'onglet Analyse (erreur si rien n'est calé : appelé dans un try). */
function lvCadrageCourant(){
  const cal = getCal(); if (!state.img || !cal) throw new Error("Aucune image calée");
  lvShowCadrage(lvQualite(state.img, cal, lvCircle));
}
function lvCadTick(){
  lvCadTimer = null; if (!lvStream || lvWatching) return;
  try { const raw = lvRaw(2600), oc = raw ? lvFindOculaire(raw) : null, c = lvCrop(raw, oc);
    if (c){ const avant = lvSnap(); state.img = c; let q = null;
      try { if (calibrate() && !state.calSuspect){ const cq = getCal(); if (!cq) throw new Error("Calage absent"); q = lvQualite(c, cq, oc); } } finally { lvRestore(avant); }
      lvShowCadrage(q); } } catch(e){}
  lvCadTimer = setTimeout(lvCadTick, 2000);
}
$("bLvCal").onclick = async () => {
  if (occupe()) return;
  // v37 : la question vient AVANT de fermer le lot. Avant, « Annuler » effaçait quand même les séries cachées d'une revue de lot.
  const aPerdre = state.holes.length || (lot && lot.hidden && lot.hidden.length);
  if (!state.sample && aPerdre && !confirm("Le mode direct remplace la photo et les impacts de l'onglet Analyse. Continuer ?")) return;
  lotEnd();
  // v33 : surveillance arrêtée AVANT de rendre l'automatique, pour qu'aucune image ne soit analysée pendant que la
  // caméra se règle à nouveau ; référence et bouton de surveillance coupés jusqu'à la fin du calage
  lvPause(); lvFails = 0; lvRef = false; $("bLvAuto").disabled = true;
  // caméra figée par un calage précédent : retour à l'automatique, le temps qu'elle se règle sur la lumière du moment
  if (await lvLibererCamera()){ lvStatus("Réglages automatiques de la caméra rendus : calage dans un instant…"); await new Promise(r => setTimeout(r, 1500)); }
  const raw = lvRaw(2600); lvCircle = raw ? lvFindOculaire(raw) : null;
  const c = lvCrop(raw, lvCircle); if (!c){ lvStatus("La caméra n'a pas encore d'image : réessaie dans une seconde."); return; }
  const avant = lvSnap();
  setImage(c, false); lvTouched = true;
  if (!lvCalOk()){
    lvRestore(avant);                        // calage refusé : l'onglet Analyse retrouve sa photo
    $("bLvAuto").disabled = true;
    lvStatus(`Cible non calée${lvCircle ? " (oculaire repéré)" : ""} : centre le téléphone sur l'oculaire, garde le cercle de l'oculaire entier dans l'écran et tout le visuel noir dedans, fais la mise au point, puis recommence.`);
    speakText("Cible non calée.");
    return;
  }
  // Ce qui est vu au calage sert seulement de référence : les trous déjà là (et les faux trous d'une image floue)
  // restent exclus des images suivantes, mais ne comptent ni dans le bilan ni dans la séance.
  state.holes = []; refresh(); lvRefMes = lvMesures(); lvAvg = null; lvAnnonces = []; $("bLvRetire").disabled = true;
  try { lvCadrageCourant(); } catch(e){}
  let fige = "";
  if ($("lvFigeChk").checked){ lvStatus("Cible calée. Réglage de la caméra figée : garde le téléphone immobile…");
    const f = await lvFigerCamera(), ex = lvFigeExpo ? ` (${lvFigeExpo})` : "";
    fige = f.length ? ` Caméra figée : ${f.join(", ")}${ex}. Si la lumière change beaucoup, recale.`
      : ` Le téléphone n'a pas accepté de figer la caméra${ex} : elle reste en automatique.`; }
  lvRef = true; $("bLvAuto").disabled = false;
  lvStatus(`Cible calée${lvCircle ? " (oculaire repéré)" : ""}. Prêt pour la surveillance : seuls les coups tirés à partir de maintenant compteront.${fige}`);
  speakText("Cible calée. Prêt pour la surveillance.");
};

$("bLvAuto").onclick = () => {
  if (lvWatching){
    lvPause();
    lvStatus("Surveillance en pause." + lvBilan());
    speakText("Surveillance en pause.");
  } else {
    lvWatching = true; lvPending = null;
    $("bLvAuto").textContent = "Mettre en pause";
    lvStatus("Surveillance automatique active…");
    speakText("Surveillance automatique activée.");
    lvPlan();
    if ($("lvSonChk").checked) lvSonStart().then(s => { if (lvWatching) lvStatus(s && !lvSonErr ? "Surveillance automatique active, micro à l'écoute du bruit des coups…" : `Surveillance automatique active (${lvSonErr} : une image toutes les 3 s).`); });
  }
};

// image réelle de la caméra, en pleine résolution et sans recadrage, pour régler le calage sur ce que voit le téléphone
// (une capture d'écran est moins détaillée). Un JPEG tiré d'une zone de dessin ne porte aucune métadonnée.
$("bLvSave").onclick = () => {
  const c = lvRaw(1e9); if (!c){ lvStatus("La caméra n'a pas encore d'image."); return; }
  const d = new Date(), p2 = (/** @type {number} */ n) => String(n).padStart(2, "0");
  const name = `pointage-c50-oculaire-${today()}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}.jpg`;
  c.toBlob(b => { if (!b) return; const url = URL.createObjectURL(b), a = document.createElement("a");
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
    lvStatus(`Image enregistrée (${c.width}×${c.height}) : ${name}, dans le dossier Téléchargements.`); }, "image/jpeg", 0.92);
};
$("lvFigeChk").checked = lvCamPrefs().fige !== false;
$("lvFigeChk").onchange = () => { ls.set("c50_lvcam", {...lvCamPrefs(), fige: $("lvFigeChk").checked}); if (!$("lvFigeChk").checked) lvLibererCamera(); };
$("bLvCamStart").onclick = startLvCam;
$("bLvCamStop").onclick = stopLvCam;

export { lvCadrageHtml, lvCrop, lvFindOculaire, lvFrame, lvGray4, lvQualite, lvSetRef, lvShift, lvSon, lvSonEstCoup, lvSonNiveau, lvStack, lvStackN };
