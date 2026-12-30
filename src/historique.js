// @ts-check
// Pointage C50 : module « historique ». Code sorti tel quel de index.html en v38 (modules natifs, sans compilation).
import { $, $dyn, $type, MOA_PER_MRAD, R_BLACK, R_X, ZONE_W, calMm, clicVal, codeErreur, distM, fmt, ls, nbCoups, sgn, state } from "./commun.js";
import { analyzeFliers, bruitJournees, computeStats, sigmaCI, toPts } from "./score.js";
import { serColor } from "./detection.js";
import { currentShots, lot, lotShow, occupe, refresh, renderSeries, surRefresh } from "./interface.js";
import { esc, nettoieSeance, reglagesLus, seancesLues, tireursLus } from "./donnees.js";
import { rapportPdf } from "./rapport.js";

// ---------- tireurs et armes ----------
// c50_tireurs : [{nom, armes:[{arme, cal, dist, click?, unit?}]}] (click/unit depuis la v16 : valeur d'un clic de ses organes de visée). Le premier est le propriétaire du téléphone : ses séances n'ont
// pas de champ « tireur » (celles d'avant la v15 non plus), elles suivent son nom même s'il le renomme.
// Les séances des autres tireurs portent s.tireur = leur nom.
const PRESETS = {
  p320: {arme:"P320 X-Five Legion", cal:"9.0", dist:25, click:"", unit:"mrad"},
  wm:   {arme:"Bergara Wilderness Thumbhole", cal:"7.82", dist:100, click:"", unit:"mrad"},
  blk:  {arme:"Daniel Defense DDM4 300S", cal:"7.82|blk", dist:50, click:"", unit:"mrad"}
};
// v42 : chaque tireur et chaque arme sont vérifiés ; un tireur illisible est écarté sans faire perdre les autres.
const tireursStockes = tireursLus(ls.get("c50_tireurs", null), true);
/** @type {Tireur[]} */
let tireurs = tireursStockes.length ? tireursStockes
  : [{nom:"Moi", armes: Object.values(PRESETS).map(p => ({arme:p.arme, cal:p.cal, dist:p.dist}))}];
let curTireur = 0;                                    // index dans tireurs
const saveTireurs = () => ls.set("c50_tireurs", tireurs);
const ownerName = () => tireurs[0].nom;
/** @param {{tireur?: string} | null | undefined} s @returns {string} */
const tireurOf = s => (s && s.tireur) || ownerName();
/** @param {string} v */
const calLabel = v => { const o = [...$("fCal").options].find(o => o.value === v); return o ? (o.textContent ?? "").split(" · ")[0] : v; };
function renderTireurs(){
  $("fTireur").innerHTML = tireurs.map((t,i) => `<option value="${i}">${esc(t.nom)}${i===0?" (ce téléphone)":""}</option>`).join("") + `<option value="new">＋ Nouveau tireur…</option>`;
  $("fTireur").value = String(curTireur);
  renderPresets();
}
function renderPresets(){
  const t = tireurs[curTireur];
  $("presets").innerHTML = t.armes.map((a,i) => `<span class="chip" role="button" tabindex="0" data-i="${i}"><span class="chiplbl">${esc(armeLabel(a))}</span><b class="chipx" data-x="${i}" title="Retirer cette arme" aria-label="Retirer">×</b></span>`).join("")
    + `<button class="chip" id="bArmeAdd" title="Garde l'arme, le calibre et la distance saisis ci-dessous dans la liste de ce tireur">＋ Ajouter cette arme</button>`;
  $("presets").querySelectorAll(".chip[data-i]").forEach(c => { if (c instanceof HTMLElement) c.onclick = e => {
    const x = e.target instanceof HTMLElement ? e.target.dataset.x : undefined;
    if (x != null){ const a = t.armes[+x];
      if (confirm(`Retirer « ${a.arme} » de la liste de ${t.nom} ? Les séances déjà enregistrées ne changent pas.`)){ t.armes.splice(+x, 1); saveTireurs(); renderPresets(); }
      return; }
    applyArme(t.armes[Number(c.dataset.i)]);
    saveSettings(); markPreset(); refresh();
  }; });
  $type("bArmeAdd", HTMLButtonElement).onclick = () => { const arme = $("fArme").value.trim(); if (!arme){ $("fArme").focus(); return; }
    /** @type {Arme} */
    const a = {arme, cal: $("fCal").value, dist: distM() || 25, click: clicVal(), unit: $("fUnit").value}, k = t.armes.findIndex(x => x.arme === arme && x.cal === a.cal);
    const h = k >= 0 ? t.armes[k].hausse : undefined; if (h) a.hausse = h;   // v57 : la date « Hausse réglée le » reste
    if (k >= 0) t.armes[k] = a; else t.armes.push(a); saveTireurs(); renderPresets(); };
  markPreset();
}
/** @param {Arme} a */
const armeLabel = a => `${a.arme} · ${calLabel(a.cal)}${fmtClick(a)}`;
/** @param {Arme} a */
const fmtClick = a => a.click ? ` · ${String(a.click).replace(".", ",")} ${a.unit === "moa" ? "MOA" : "mrad"}/clic` : "";
/** @param {Arme} a */
function applyArme(a){ $("fArme").value = a.arme; $("fCal").value = a.cal; if (a.dist) $("fDist").value = String(a.dist);
  $("fClick").value = String(a.click || ""); $("fUnit").value = a.unit || "mrad"; }
const armeCourante = () => tireurs[curTireur].armes.find(a => a.arme === $("fArme").value.trim() && a.cal === $("fCal").value);
function markPreset(){ const t = tireurs[curTireur]; document.querySelectorAll("#presets .chip[data-i]").forEach(b => { if (!(b instanceof HTMLElement)) return; const a = t.armes[Number(b.dataset.i)]; b.setAttribute("aria-pressed", String(a.arme === $("fArme").value && a.cal === $("fCal").value)); }); }
/** @param {number} i */
function selectTireur(i){
  curTireur = Math.max(0, Math.min(tireurs.length-1, i)); const a = tireurs[curTireur].armes[0];
  if (a) applyArme(a);
  saveSettings(); renderTireurs(); refresh();
}
/** @type {"new" | "ren" | null} */ let tirEditMode = null;                               // "new" ou "ren"
/** @param {"new" | "ren"} mode */
function openTirEdit(mode){ tirEditMode = mode; $("tirEdit").hidden = false; $("tirMsg").textContent = "";
  $("tirEditLbl").textContent = mode === "new" ? "Nom du nouveau tireur" : "Nouveau nom";
  $("fTirNom").value = mode === "new" ? "" : tireurs[curTireur].nom; $("fTirNom").focus(); }
$("fTireur").onchange = () => { if ($("fTireur").value === "new"){ $("fTireur").value = String(curTireur); openTirEdit("new"); } else selectTireur(+$("fTireur").value); };
$("bTirRen").onclick = () => openTirEdit("ren");
$("bTirNo").onclick = () => { $("tirEdit").hidden = true; tirEditMode = null; };
$("bTirOk").onclick = async () => {
  const nom = $("fTirNom").value.trim().replace(/\s+/g, " "), msg = $("tirMsg");
  if (!nom){ msg.className = "msg err"; msg.textContent = "Indique un nom."; return; }
  if (tireurs.some((t,i) => t.nom.toLowerCase() === nom.toLowerCase() && !(tirEditMode === "ren" && i === curTireur))){ msg.className = "msg err"; msg.textContent = "Ce nom est déjà pris."; return; }
  if (tirEditMode === "new"){ tireurs.push({nom, armes: []}); saveTireurs(); $("tirEdit").hidden = true; selectTireur(tireurs.length-1); return; }
  const old = tireurs[curTireur].nom; tireurs[curTireur].nom = nom; saveTireurs();
  if (curTireur > 0) await renameSessionsTireur(old, nom);   // les séances du propriétaire n'ont pas de champ : rien à changer
  $("tirEdit").hidden = true; renderTireurs(); renderHistory();
};
/** @param {string} old @param {string} nom */
async function renameSessionsTireur(old, nom){
  for (const s of store.sessions.filter(x => x.tireur === old)){
    if (store.kind === "db"){ const doc = sansId({...s, tireur: nom}); try { await store.db.collection("seances").doc(String(s.id)).set(doc); } catch(e){} }
    else s.tireur = nom;
  }
  if (store.kind !== "db") persistSessions();
}
function saveSettings(){ ls.set("c50_settings", {mun:$("fMun").value, pos:$("fPos").value, hand:$("fHand").value, arme:$("fArme").value, cal:$("fCal").value, dist:$("fDist").value, click:$("fClick").value, unit:$("fUnit").value, tireur: tireurs[curTireur].nom}); }
/** Réglages enregistrés, vérifiés (v41, v42). */
const lireReglages = () => reglagesLus(ls.get("c50_settings", PRESETS.p320));
function loadSettings(){
  const s = lireReglages();
  $("fHand").value = String(s.hand||"droitier"); $("fMun").value = String(s.mun||""); if (s.pos) $("fPos").value = String(s.pos); $("fArme").value = String(s.arme||""); $("fCal").value = String(s.cal||"9.0"); $("fDist").value = String(s.dist||25); $("fClick").value = String(s.click||""); $("fUnit").value = String(s.unit||"mrad");
  const k = tireurs.findIndex(t => t.nom === s.tireur); curTireur = k >= 0 ? k : 0;
  const a = armeCourante();
  if (a && a.click === undefined){ a.click = Number(s.click) || null; a.unit = String(s.unit || "mrad"); saveTireurs(); }   // reprise de la valeur globale d'avant la v16
  else if (a){ $("fClick").value = String(a.click || ""); $("fUnit").value = a.unit || "mrad"; }
  renderTireurs();
}
const today = () => { const d = new Date(); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); };

// ---------- historique ----------
/**
 * @typedef {{collection(nom: string): {doc(id: string): {set(doc: object): Promise<unknown>},
 *   onSnapshot(ok: (snap: {docs: {exists: boolean, id: string, data(): unknown}[]}) => void, err: (e: unknown) => void): unknown},
 *   doc(chemin: string): {delete(): Promise<unknown>}}} BaseClaude  stockage de la page hébergée par Claude
 */
/** @type {{kind: "pending" | "local", sessions: Seance[]} | {kind: "db", db: BaseClaude, sessions: Seance[]}} */
let store = {kind:"pending", sessions:[]};
/**
 * Séances abîmées (v41, v42) : entrées du stockage qui ne sont pas des séances lisibles, ou texte JSON cassé. Gardées telles
 * quelles en fin de liste à chaque enregistrement, signalées dans l'historique et incluses dans la sauvegarde .json.
 * @type {unknown[]}
 */
let illisibles = [];
/** @param {Seance} o @returns {SeanceSansId} copie sans identifiant */
const sansId = o => { const {id, ...reste} = o; return reste; };
let syncBase = "", syncWarn = false;   // v36 : texte normal de la ligne d'état (garde le numéro de version quand un avertissement le remplace)
/** @param {string} kind @param {string} txt */
function setSync(kind, txt){ const el=$("sync"); el.className = "sync " + kind; $("syncTxt").textContent = txt; }
async function initStore(){
  surRefresh(ecritBrouillon);   // v44 : ici et non au chargement du module (dépendance circulaire avec interface.js)
  /** @type {BaseClaude | null} */ let db = null;
  try { if (window.claude && typeof window.claude.use === "function"){ const v = await window.claude.use("db");
    if (v && typeof v === "object" && typeof (/** @type {{collection?: unknown}} */ (v)).collection === "function") db = /** @type {BaseClaude} */ (v); } } catch(e){ db = null; }
  if (db){
    const base = db;
    store = {kind:"db", db: base, sessions:[]};
    setSync("ok", "Historique synchronisé");
    base.collection("seances").onSnapshot(snap => {
      store.sessions = snap.docs.flatMap(d => { if (!d.exists) return []; const o = nettoieSeance(d.data(), false); return o ? [{...o, id: d.id}] : []; });   // v42 : même vérification qu'un fichier
      renderHistory();
    }, err => { setSync("local", "Synchro interrompue"); });
  } else {
    const lu = seancesLues(ls.lire("c50_seances"));   // v42 : séances vérifiées ; un texte cassé est gardé, pas écrasé
    illisibles = lu.abimees;
    store = {kind:"local", sessions: lu.seances};
    syncBase = window.claude ? "Historique local (cet appareil)" : LIGNE_LOCALE;
    setSync("local", syncBase);
    renderHistory();
  }
  await reprendBrouillon();
}
const LIGNE_LOCALE = "Données enregistrées sur cet appareil · v62";
/** Numéro de version affiché sous le titre (v48 : écrit aussi dans un fichier partagé). */
const versionAppli = () => (LIGNE_LOCALE.match(/v\d+/) || [""])[0];
// v36 : écrit l'historique ; si le navigateur refuse (stockage plein, désactivé, nettoyé), le dit au lieu de répondre « enregistré ».
// L'avertissement garde le numéro de version de la ligne d'état.
function persistSessions(){
  if (store.kind === "db") return true;
  if (ls.set("c50_seances", illisibles.length ? [...store.sessions, ...illisibles] : store.sessions)){ if (syncWarn){ syncWarn = false; setSync("local", syncBase); } return true; }   // l'écriture réussit de nouveau : l'avertissement disparaît
  const v = (syncBase.match(/v\d+/) || [""])[0]; syncWarn = true;
  setSync("local", "⚠ Stockage refusé : rien n'est gardé après fermeture, fais une sauvegarde .json" + (v ? " · " + v : "")); return false; }
/**
 * Séance en cours telle qu'elle serait enregistrée (v44 : sert aussi au brouillon). null s'il n'y a aucun impact.
 * @returns {SeanceSansId | null}
 */
function seanceCourante(){
  const cal_mm = calMm(), dist = distM(), shots = currentShots();
  if (!shots.length) return null;
  const calLabel = ($("fCal").selectedOptions[0]?.textContent ?? "").split(" · ")[0];
  return {
    v:1, date: $("fDate").value || today(), createdAt: Date.now(),
    arme: $("fArme").value.trim() || "Sans nom", calibre: calLabel, caliberMm: cal_mm, distanceM: dist,
    clickVal: clicVal(), clickUnit: $("fUnit").value, note: $("fNote").value.trim(),
    mun: $("fMun").value.trim(), pos: $("fPos").value, v0: +$("fV0").value || null, vsd: +$("fVsd").value || null,
    // v28 : une dernière série sans impact compte aussi, pour que le tableau des séries reste juste
    series: state.holes.reduce((m,h)=>Math.max(m,(h.s||0)+1), state.sample ? 1 : (state.curSeries||0) + 1),
    ...(curTireur > 0 ? {tireur: tireurs[curTireur].nom} : {}),
    shots: shots.map((p,i) => { const h = state.holes[i], x = Math.round(p.x*10)/10, y = Math.round(p.y*10)/10;
      /** @type {CoupSauve} */ const a = h.o != null ? [x, y, h.s||0, h.o] : [x, y, h.s||0]; return a; })
  };
}
/**
 * Range une séance dans l'historique et rend son identifiant. Lève {code: "stockage"} si le navigateur refuse d'écrire.
 * v45 : avec `remplace`, met à jour cette séance-là (gardée à sa place, avec son identifiant) si elle existe encore.
 * @param {SeanceSansId} doc @param {string | number | null} [remplace]
 * @returns {Promise<string | number>}
 */
async function rangeSeance(doc, remplace){
  if (store.kind === "db"){
    const id = remplace != null && store.sessions.some(x => x.id === remplace) ? String(remplace)
      : doc.date.replace(/-/g,"") + "-" + Math.random().toString(36).slice(2,8);
    await store.db.collection("seances").doc(id).set(doc);
    return id;
  }
  const k = remplace == null ? -1 : store.sessions.findIndex(x => x.id === remplace);
  if (k >= 0){
    const avant = store.sessions[k];
    store.sessions[k] = {...doc, id: avant.id};
    if (!persistSessions()){ store.sessions[k] = avant; throw {code: "stockage"}; }
    renderHistory(); return avant.id;
  }
  const id = "l" + doc.createdAt;
  store.sessions.push({...doc, id});
  if (!persistSessions()){ store.sessions.pop(); throw {code: "stockage"}; }
  renderHistory(); return id;
}
/** @type {(() => void)[]} v46 : à faire après un enregistrement réussi (barre Stand : l'écran n'est plus gardé allumé) */
const apresEnregistrer = [];
async function saveSession(){
  if (occupe()) return;
  if (lot && lot.k !== lot.items.length - 1) await lotShow(lot.items.length - 1);   // revue d'un lot : tous les impacts
  const cal_mm = calMm(), dist = distM(), doc = seanceCourante();
  if (!doc) return;
  const msg = $("saveMsg"); msg.className = "msg"; msg.textContent = "Enregistrement…";
  try {
    const id = await rangeSeance(doc);
    brouillonSauve(doc, id);
    for (const f of apresEnregistrer) f();
    msg.className = "msg ok"; msg.textContent = `Séance enregistrée${curTireur > 0 ? " pour " + tireurs[curTireur].nom : ""} : ${doc.shots.length} impacts, ${computeStats(toPts(doc.shots), cal_mm, dist).total} points.`;
    $("fNote").value = "";
  } catch(e){
    msg.className = "msg err";
    const code = codeErreur(e);
    msg.textContent = code === "stockage" ? "Le navigateur refuse d'écrire : séance non enregistrée. Fais une sauvegarde .json, puis libère de la place." : code === "quota_exceeded" ? "Historique plein : supprime d'anciennes séances puis réessaie." : "Échec de l'enregistrement. Vérifie ta connexion et réessaie.";
  }
  await rangeEnAttente();
}

// ---------- brouillon de la séance en cours (v44, revu en v45) ----------
// c50_brouillon : la séance en cours, au format d'une séance enregistrée, réécrite à chaque changement des coups (onglet Analyse,
// vraie photo). Si Android ferme la page au stand, elle est rangée dans l'historique à l'ouverture suivante.
// v45 : une séance déjà enregistrée puis modifiée (série suivante, coup corrigé) porte `brouillonDe` = l'identifiant de la séance
// enregistrée : à la reprise, c'est cette séance qui est mise à jour (coups et séries seulement), pas une deuxième qui s'ajoute.
// Seuls les coups et le nombre de séries comptent : changer de tireur ou d'arme après l'enregistrement ne crée pas de brouillon.
// Un brouillon que le navigateur refuse de ranger (stockage plein) n'est jamais effacé ni écrasé : il reste dans c50_brouillon
// et est rangé dès qu'un enregistrement réussit, ou à l'ouverture suivante.
const BROUILLON = "c50_brouillon";
let sigSauvee = "";
/** @type {string | number | null} séance enregistrée que la séance en cours prolonge */ let idSauve = null;
/** @type {{doc: SeanceSansId, de: string | number | null} | null} brouillon pas encore rangé (stockage refusé) */ let enAttente = null;
/** @type {ReturnType<typeof setTimeout> | undefined} */ let tBrouillon;
/** @param {SeanceSansId} doc */
const sigSeance = doc => JSON.stringify([doc.shots, doc.series]);
const effaceBrouillon = () => { if (enAttente) return; try { localStorage.removeItem(BROUILLON); } catch(e){ /* stockage inaccessible : rien à effacer */ } };
/** @param {SeanceSansId} doc séance que l'utilisateur vient d'enregistrer @param {string | number} id */
function brouillonSauve(doc, id){ sigSauvee = sigSeance(doc); idSauve = id; clearTimeout(tBrouillon); effaceBrouillon(); }
// Nouvelle séance (première photo) : elle ne prolonge plus celle qui a été enregistrée.
function nouvelleSeance(){ sigSauvee = ""; idSauve = null; }
// Appelé après chaque mise à jour de l'affichage ; l'écriture attend 0,6 s sans changement.
function ecritBrouillon(){
  clearTimeout(tBrouillon);
  if (enAttente) return;
  tBrouillon = setTimeout(() => {
    if (enAttente || $("view-an").hidden || state.sample || !state.img || occupe() || (lot && lot.k !== lot.items.length - 1)) return;
    const doc = seanceCourante();
    if (!doc || sigSeance(doc) === sigSauvee){ effaceBrouillon(); return; }
    ls.set(BROUILLON, idSauve != null ? {...doc, brouillonDe: idSauve} : doc);
  }, 600);
}
/**
 * Range un brouillon : met à jour la séance qu'il prolonge (coups et séries) ou en ajoute une.
 * @param {SeanceSansId} doc @param {string | number | null} de
 */
async function rangeBrouillon(doc, de){
  const ancienne = de == null ? undefined : store.sessions.find(x => x.id === de);
  if (ancienne){ const {id, ...meta} = ancienne; return rangeSeance({...meta, shots: doc.shots, ...(doc.series != null ? {series: doc.series} : {})}, de); }
  return rangeSeance(doc);
}
/** @param {SeanceSansId} doc @param {boolean} maj séance mise à jour plutôt qu'ajoutée */
function annonceBrouillon(doc, maj){
  const d = new Date(doc.createdAt || 0), h = String(d.getHours()).padStart(2, "0") + " h " + String(d.getMinutes()).padStart(2, "0");
  const tot = computeStats(toPts(doc.shots), Number(doc.caliberMm), Number(doc.distanceM)).total, box = $("brouillonBox");
  box.innerHTML = `<b>Séance interrompue retrouvée.</b> Celle du ${esc(fmtDate(doc.date))} (dernier changement à ${h}, ${doc.shots.length} impact${doc.shots.length>1?"s":""}, ${tot} points) `
    + (maj ? "avait changé depuis son enregistrement : elle est mise à jour dans l'historique." : "n'avait pas été enregistrée : elle est maintenant dans l'historique.")
    + ` <button class="btn ghost" id="brouillonOk">Compris</button>`;
  box.hidden = false;
}
// Brouillon gardé de côté (stockage refusé à l'ouverture) : nouvel essai après chaque enregistrement réussi.
async function rangeEnAttente(){
  if (!enAttente) return;
  const {doc, de} = enAttente;
  try { await rangeBrouillon(doc, de); } catch(e){ return; }
  enAttente = null; effaceBrouillon(); annonceBrouillon(doc, de != null && store.sessions.some(x => x.id === de));
}
// À l'ouverture : une séance restée en brouillon (page fermée avant « Enregistrer ») est rangée dans l'historique.
async function reprendBrouillon(){
  const l = ls.lire(BROUILLON);
  if (l.etat !== "ok") return;
  const brut = l.v && typeof l.v === "object" ? /** @type {Record<string, unknown>} */ (l.v) : {};
  const de = typeof brut.brouillonDe === "string" || typeof brut.brouillonDe === "number" ? brut.brouillonDe : null;
  const lu = nettoieSeance(l.v, false);
  if (!lu || !lu.shots.length){ effaceBrouillon(); return; }
  const {id, brouillonDe, ...doc} = lu;
  try {
    await rangeBrouillon(doc, de); effaceBrouillon();
    annonceBrouillon(doc, de != null && store.sessions.some(x => x.id === de));
  } catch(e){
    enAttente = {doc, de};
    const box = $("brouillonBox");
    box.innerHTML = `<b>Séance interrompue retrouvée</b>, mais le navigateur refuse de l'écrire dans l'historique. Elle reste gardée de côté et sera rangée dès qu'un enregistrement réussira : libère de la place (supprime d'anciennes séances après une sauvegarde .json). <button class="btn ghost" id="brouillonOk">Compris</button>`;
    box.hidden = false;
  }
}
$("brouillonBox").addEventListener("click", e => { if (e.target instanceof HTMLElement && e.target.id === "brouillonOk") $("brouillonBox").hidden = true; });
$("bSave").onclick = saveSession;

// Calibre ou distance absents (null) : comptés comme dans un calcul JavaScript (Number : null → 0, absent → NaN), comme avant la v41.
/** @typedef {Stats & {s: Seance}} StatsSeance */
/** @param {Seance} s @returns {StatsSeance} */
function sessionStats(s){ return {...computeStats(toPts(s.shots), Number(s.caliberMm), Number(s.distanceM)), s}; }
/** @type {string | number | null} */ let selectedId = null;
/** @type {number | null} */ let delSerie = null;
let confirmDel = false, editInfo = false;   // delSerie : série dont on confirme la suppression
// v55 : sous le tableau, « Une séance » (détail de la séance choisie, flèches ◀ ▶) ou « Nuage cumulé » (coups de plusieurs séances).
let vueNuage = false, nuageCouleurs = false;
/** @type {number} 0 : toutes les séances comptées */ let nuageN = 10;
/** @param {HTMLSelectElement} el @param {unknown[]} values @param {string} label */
function fillSelect(el, values, label){
  const cur = el.value; el.innerHTML = `<option value="">${label}</option>` + values.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join("");
  if (values.map(String).includes(cur)) el.value = cur;
}
function filtered(){
  const t = $("hTireur").value, a = $("hArme").value, d = $("hDist").value, m = $("hMun").value;
  return store.sessions.filter(s => (!t || tireurOf(s)===t) && (!a || s.arme===a) && (!d || String(s.distanceM)===d) && (!m || (s.mun||"")===m))
    .sort((x,y) => (x.date+String(x.createdAt)).localeCompare(y.date+String(y.createdAt)));
}
function renderHistory(){
  const nA = illisibles.length, hA = $("hAbim");   // v42 : séances abîmées signalées
  hA.hidden = !nA;
  hA.textContent = nA ? `${nA} séance${nA>1?"s":""} abîmée${nA>1?"s":""} dans la mémoire du téléphone : illisible${nA>1?"s":""}, elle${nA>1?"s":""} ne s'affiche${nA>1?"nt":""} pas ici. Rien n'est effacé : elle${nA>1?"s":""} reste${nA>1?"nt":""} gardée${nA>1?"s":""} et part${nA>1?"ent":""} dans la sauvegarde .json.` : "";
  const noms = [...new Set([...tireurs.map(t=>t.nom), ...store.sessions.map(tireurOf)])];
  fillSelect($("hTireur"), noms, "Tous");
  const plusieurs = new Set(store.sessions.map(tireurOf)).size > 1;
  const armes = [...new Set(store.sessions.map(s=>s.arme))].sort();
  const dists = [...new Set(store.sessions.map(s=>s.distanceM))].sort((a,b)=>Number(a)-Number(b)).map(String);
  fillSelect($("hArme"), armes, "Toutes"); fillSelect($("hDist"), dists, "Toutes");
  const muns = [...new Set(store.sessions.map(s=>s.mun||"").filter(Boolean))].sort();
  fillSelect($("hMun"), muns, "Toutes");
  $("munList").innerHTML = muns.map(m=>`<option value="${esc(m)}">`).join("");
  $("armeList").innerHTML = [...new Set([...armes, ...tireurs.flatMap(t=>t.armes.map(a=>a.arme))])].map(a=>`<option value="${esc(a)}">`).join("");
  const list = filtered().map(sessionStats);
  // résumé
  const tot = list.reduce((a,s)=>a+s.n,0);
  const avgSdr = mean(list.map(s=>s.sdr).filter(v=>v!=null));
  const avgAvg = mean(list.filter(s=>s.n).map(s=>s.avg ?? NaN));
  const best = list.filter(s=>s.sdr!=null).reduce((/** @type {StatsSeance | null} */ b, s)=> !b||(s.sdr ?? 0)<(b.sdr ?? 0) ? s : b, null);
  $("hsum").innerHTML = `
    <div><span>Séances</span><strong>${list.length}</strong></div>
    <div><span>Coups tirés</span><strong>${tot}</strong></div>
    <div><span>Moy./coup</span><strong>${avgAvg==null?"–":fmt(avgAvg,2)}</strong></div>
    <div><span>Meilleur <i class="sg">σ</i>R</span><strong>${best?fmt(best.sdr,1)+" mm":"–"}</strong></div>`;
  drawChart(list);
  renderCompare(list);
  $("histBody").innerHTML = list.slice().reverse().map(st => { const s = st.s;
    return `<tr data-id="${esc(s.id)}" aria-selected="${s.id===selectedId}"><td>${esc(fmtDate(s.date))}</td><td>${plusieurs && !$("hTireur").value ? `<b>${esc(tireurOf(s))}</b> · ` : ""}${esc(s.arme)}</td><td>${esc(s.mun||"–")}</td><td>${esc(s.distanceM)} m</td><td>${st.n}</td><td>${st.total}</td><td>${st.n?fmt(st.avg,2):"–"}</td><td>${fmt(st.sdx,1)}</td><td>${fmt(st.sdy,1)}</td><td>${fmt(st.sdr,1)}</td><td>${fmt(st.toMoa(st.sdr),2)}</td><td>${fmt(st.off,1)}</td><td>${(()=>{const f=analyzeFliers(toPts(s.shots), Number(s.caliberMm), Number(s.distanceM), $("fHand").value); return f?f.fliers.length:"–";})()}</td></tr>`;
  }).join("") || `<tr><td colspan="13" class="empty" style="font-family:var(--body)">Aucune séance enregistrée pour ce filtre. Analyse une cible puis « Enregistrer dans l'historique ».</td></tr>`;
  document.querySelectorAll("#histBody tr[data-id]").forEach(tr => { if (tr instanceof HTMLElement) tr.onclick = () => { selectedId = selectedId===tr.dataset.id ? null : tr.dataset.id ?? null; confirmDel=false; delSerie=null; editInfo=false; vueNuage=false; renderHistory(); }; });
  $("hVueS").setAttribute("aria-pressed", String(!vueNuage)); $("hVueN").setAttribute("aria-pressed", String(vueNuage));
  if (vueNuage) renderNuage(list.map(st => st.s)); else renderDetail();
}
$("hVueS").onclick = () => { vueNuage = false; renderHistory(); };
$("hVueN").onclick = () => { vueNuage = true; renderHistory(); };
/** Séance affichée dans le détail : passe à une autre séance du filtre (flèches, glissement du doigt). @param {Seance} s */
function montreSeance(s){ selectedId = s.id; confirmDel = false; delSerie = null; editInfo = false; renderHistory(); }
/**
 * v55 : « Compter dans le nuage ». Champ facultatif horsNuage (true seulement) : une séance sans ce champ, donc toute séance
 * d'avant la v55, est comptée. Même écriture que « Modifier les informations ».
 * @param {Seance} s @param {boolean} compte
 * @returns {Promise<boolean>} faux si l'écriture a échoué
 */
async function compteDansNuage(s, compte){
  try {
    if (store.kind === "db"){ const doc = sansId({...s}); if (compte) delete doc.horsNuage; else doc.horsNuage = true; await store.db.collection("seances").doc(String(s.id)).set(doc); return true; }
    if (compte) delete s.horsNuage; else s.horsNuage = true;
    return persistSessions();
  } catch(e){ return false; }
}
// comparaison des munitions : écart-type radial mis en commun, en MOA pour mélanger les distances
// Comparaison des munitions : seulement entre séances d'une même arme et d'un même tireur. Comparer une carabine en
// appui à un pistolet tenu à la main, ou deux tireurs entre eux, mesurerait l'arme ou le tireur, pas la munition.
/** @param {StatsSeance[]} list */
function pooledByMun(list){
  /** @type {Map<string, {mun: string, sessions: number, n: number, ssx: number, ssy: number, df: number, pts: number}>} */
  const g = new Map();
  list.forEach(st => { const s = st.s, k = s.mun || "(non renseignée)", dm = Number(s.distanceM); if (st.n < 2 || !(dm > 0)) return;
    const f = 1/dm*MOA_PER_MRAD, e = g.get(k) || {mun:k, sessions:0, n:0, ssx:0, ssy:0, df:0, pts:0};
    e.sessions++; e.n += st.n; e.pts += st.total; e.df += st.n-1; e.ssx += (st.n-1)*((st.sdx ?? NaN)*f)**2; e.ssy += (st.n-1)*((st.sdy ?? NaN)*f)**2; g.set(k, e); });
  return [...g.values()].map(e => { const sd = Math.sqrt(e.ssx/e.df + e.ssy/e.df); return {...e, sd, ci: sigmaCI(sd, 2*e.df), avg: e.pts/e.n}; }).sort((a,b)=>a.sd-b.sd);
}
/** @param {StatsSeance[]} list */
function compareGroups(list){
  /** @type {Map<string, {tireur: string, arme: string, list: StatsSeance[]}>} */
  const g = new Map();
  list.forEach(st => { const arme = (st.s.arme || "").trim() || "(arme non renseignée)", k = tireurOf(st.s) + "\u0001" + arme;
    let e = g.get(k); if (!e){ e = {tireur: tireurOf(st.s), arme, list: []}; g.set(k, e); } e.list.push(st); });
  return [...g.values()].map(x => ({...x, rows: pooledByMun(x.list)})).filter(x => x.rows.length >= 2);
}
/** @param {StatsSeance[]} list */
function renderCompare(list){
  const box = $("cmpBox"), groups = compareGroups(list);
  if (!groups.length){ box.innerHTML = ""; return; }
  const plusieurs = new Set(groups.map(x => x.tireur)).size > 1;
  box.innerHTML = `<div style="padding:0 12px 12px"><h2 style="font-family:var(--display);font-weight:600;font-size:15px;letter-spacing:.08em;text-transform:uppercase;margin:4px 0 8px;color:var(--ink-2)">Comparer les munitions</h2>
    ${groups.map(grp => { const rows = grp.rows, best = rows[0];
      return `<h3 style="font-family:var(--body);font-weight:600;font-size:13px;margin:10px 0 6px">${esc(grp.arme)}${plusieurs ? ` · ${esc(grp.tireur)}` : ""}</h3>
      <div class="tablewrap"><table class="hist" style="cursor:default"><thead><tr><th>Munition</th><th>Séances</th><th>Coups</th><th><i class="sg">σ</i>R MOA</th><th>Fourchette 95 %</th><th>Moy./coup</th><th>Verdict</th></tr></thead><tbody>
      ${rows.map((r,i) => { const worse = i>0 && r.ci && best.ci && r.ci[0] > best.ci[1];
        const verdict = i===0 ? "la plus précise" : worse ? "nettement moins précise" : "pas de différence démontrée";
        return `<tr style="cursor:default"><td style="font-family:var(--body)">${esc(r.mun)}</td><td>${r.sessions}</td><td>${r.n}</td><td>${fmt(r.sd,2)}</td><td>${r.ci?fmt(r.ci[0],2)+"–"+fmt(r.ci[1],2):"–"}</td><td>${fmt(r.avg,2)}</td><td style="font-family:var(--body);color:${worse?"var(--crit)":i===0?"var(--good)":"var(--ink-2)"}">${verdict}</td></tr>`; }).join("")}
      </tbody></table></div>`; }).join("")}
    <p class="note">Les munitions ne sont comparées qu'entre séances d'une même arme et d'un même tireur. Écart-type radial mis en commun sur toutes les séances de chaque munition, converti en MOA pour comparer des distances différentes. « Pas de différence démontrée » veut dire que les fourchettes se chevauchent : tire davantage avant de conclure. Au pistolet tenu à la main, la dispersion vient surtout du tireur : pour juger une munition, tire-la en appui stable.</p></div>`;
}
/** @param {number[]} a @returns {number | null} */
const mean = a => a.length ? a.reduce((x,y)=>x+y,0)/a.length : null;
/** @param {string} d AAAA-MM-JJ */
const fmtDate = d => { const [y,m,j] = String(d).split("-"); return j ? `${j}/${m}/${y}` : d; };
/** @type {const} */ (["hTireur","hArme","hDist","hMun","hMetric"]).forEach(id => $(id).addEventListener("change", () => { ls.set("c50_hmetric", $("hMetric").value); renderHistory(); }));

/** @type {Record<string, {get: (s: StatsSeance) => number | null | undefined, ci?: (s: StatsSeance) => (number | null)[] | null | undefined, unit: string, d: number, roll?: string}>} */
const METRICS = {
  sdr:    {get:s=>s.sdr, ci:s=>s.sdrCI, unit:"mm", d:1, roll:"mm"},
  sdrMoa: {get:s=>s.toMoa(s.sdr), ci:s=>s.sdrCI && [s.toMoa(s.sdrCI[0]), s.toMoa(s.sdrCI[1])], unit:"MOA", d:2, roll:"moa"},
  avg:    {get:s=>s.n?s.avg:null, unit:"pts", d:2},
  off:    {get:s=>s.n?s.off:null, unit:"mm", d:1},
  es:     {get:s=>s.es, unit:"mm", d:1}
};
/** @param {number} lo @param {number} hi @param {number} [n] @returns {number[]} graduations */
function niceTicks(lo, hi, n=4){
  if (lo===hi){ lo -= 1; hi += 1; }
  const step0 = (hi-lo)/n, mag = 10**Math.floor(Math.log10(step0)), f = step0/mag;
  const step = (f<1.5?1:f<3?2:f<7?5:10)*mag, a = Math.floor(lo/step)*step, b = Math.ceil(hi/step)*step;
  /** @type {number[]} */ const t=[];
  for (let v=a; v<=b+step/2; v+=step) t.push(+v.toFixed(10)); return t;
}
// Moyenne glissante de l'écart-type radial sur les ROLL_N dernières séances : écart-type mis en commun sur tous
// leurs coups (une séance de 30 coups pèse plus qu'une de 15), pas moyenne des écart-types. Un cumul depuis la
// première séance devenait inerte et cachait les progrès. Seulement pour un même tireur et une même arme ; en mm,
// en plus, pour une même distance : sinon la courbe monterait dès qu'une séance à 25 m arrive.
const ROLL_N = 3;
/** @typedef {{v: number, ci: (number | null)[] | null | undefined, s: StatsSeance}} PointCourbe */
// Facteur MOA absent (distance nulle) : compté 0, sdx absent : NaN, comme le calcul JavaScript d'avant la v41.
/** @param {PointCourbe[]} pts @param {string} unit @returns {(number | null)[]} */
function rollingSd(pts, unit){
  return pts.map((p,i) => { let ss=0, df=0;
    pts.slice(Math.max(0, i-ROLL_N+1), i+1).forEach(q => { const st = q.s, f = unit==="moa" ? st.toMoa(1) ?? 0 : 1;
      ss += (st.n-1)*(((st.sdx ?? NaN)*f)**2 + ((st.sdy ?? NaN)*f)**2); df += st.n-1; });
    return df ? Math.sqrt(ss/df) : null; });
}
/** @param {StatsSeance[]} list */
function drawChart(list){
  const svg = $("chart"), m = METRICS[$("hMetric").value], note = $("chartNote");
  /** @type {PointCourbe[]} */
  const pts = list.flatMap(s => { const v = m.get(s); return v!=null && isFinite(v) ? [{v, ci: m.ci ? m.ci(s) : null, s}] : []; });
  const W=720, H=240, L=48, R=16, T=14, B=34;
  note.hidden = true;
  /** @type {(number | null)[] | null} */ let roll = null;
  if (m.roll && pts.length >= 2){
    /** @param {(s: Seance) => unknown} f */
    const uniq = f => new Set(pts.map(p => f(p.s.s))).size === 1;
    if (!uniq(tireurOf) || !uniq(s => s.arme)) { note.hidden = false; note.textContent = "Choisis un tireur et une arme pour voir la moyenne glissante des 3 dernières séances."; }
    else if (m.roll === "mm" && !uniq(s => s.distanceM)) { note.hidden = false; note.textContent = "En mm, la moyenne glissante ne compare qu'une même distance : choisis une distance, ou passe la courbe en MOA."; }
    else { roll = rollingSd(pts, m.roll); note.hidden = false; note.innerHTML = `Pointillé : écart-type radial mis en commun sur les ${ROLL_N} dernières séances (tous leurs coups). Il suit ton niveau du moment ; une baisse d'une séance à l'autre peut rester dans le bruit.`; }
  }
  if (pts.length < 2){
    svg.innerHTML = `<text x="${W/2}" y="${H/2}" text-anchor="middle" fill="var(--muted)" font-size="14" font-family="IBM Plex Sans, sans-serif">${pts.length?"Encore une séance pour tracer l'évolution.":"Les séances enregistrées apparaîtront ici."}</text>`;
    return;
  }
  // borne de fourchette absente (null) : comptée 0, comme Math.min le faisait avant la v41
  const vals = pts.flatMap(p => p.ci ? [p.v, p.ci[0] ?? 0, p.ci[1] ?? 0] : [p.v]).concat(roll ? roll.filter(v => v!=null) : []), ticks = niceTicks(Math.min(...vals), Math.max(...vals));
  const y0 = ticks[0], y1 = ticks[ticks.length-1];
  /** @param {number} i */
  const X = i => L + (W-L-R) * (pts.length===1 ? .5 : i/(pts.length-1));
  /** @param {number | null} v valeur (null comptée 0, comme avant) */
  const Y = v => T + (H-T-B) * (1 - ((v ?? 0)-y0)/(y1-y0));
  let h = "";
  ticks.forEach(t => { h += `<line x1="${L}" x2="${W-R}" y1="${Y(t)}" y2="${Y(t)}" stroke="var(--line)" stroke-width="1"/>`;
    h += `<text x="${L-8}" y="${Y(t)}" text-anchor="end" dominant-baseline="middle" fill="var(--muted)" font-size="11" font-family="IBM Plex Mono, monospace">${fmt(t, m.d>1&&y1-y0<2?2:(y1-y0<10?1:0))}</text>`; });
  const every = Math.max(1, Math.ceil(pts.length/7));
  pts.forEach((p,i) => { if (i%every===0 || i===pts.length-1) h += `<text x="${X(i)}" y="${H-12}" text-anchor="middle" fill="var(--muted)" font-size="11" font-family="IBM Plex Mono, monospace">${esc(fmtDate(p.s.s.date).slice(0,5))}</text>`; });
  const line = pts.map((p,i)=>`${i?"L":"M"}${X(i).toFixed(1)},${Y(p.v).toFixed(1)}`).join("");
  h += `<path d="${line} L${X(pts.length-1)},${Y(y0)} L${X(0)},${Y(y0)} Z" fill="var(--accent)" opacity=".10"/>`;
  h += `<path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  pts.forEach((p,i) => { if (!p.ci) return; const x = X(i);
    h += `<line x1="${x}" x2="${x}" y1="${Y(p.ci[0])}" y2="${Y(p.ci[1])}" stroke="var(--accent)" stroke-width="1.5" opacity=".45"/><line x1="${x-4}" x2="${x+4}" y1="${Y(p.ci[0])}" y2="${Y(p.ci[0])}" stroke="var(--accent)" stroke-width="1.5" opacity=".45"/><line x1="${x-4}" x2="${x+4}" y1="${Y(p.ci[1])}" y2="${Y(p.ci[1])}" stroke="var(--accent)" stroke-width="1.5" opacity=".45"/>`; });
  if (roll) h += `<path d="${roll.map((v,i)=>`${i?"L":"M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join("")}" fill="none" stroke="var(--ink-2)" stroke-width="2" stroke-dasharray="6 4" stroke-linejoin="round"/>`;
  pts.forEach((p,i) => { const last = i===pts.length-1;
    h += `<circle cx="${X(i)}" cy="${Y(p.v)}" r="${last?5:3.5}" fill="${last?"var(--accent)":"var(--surface)"}" stroke="var(--accent)" stroke-width="2"/>`; });
  const lp = pts[pts.length-1];
  h += `<text x="${X(pts.length-1)-8}" y="${Y(lp.v)-12}" text-anchor="end" fill="var(--ink)" font-size="12" font-weight="600" font-family="IBM Plex Mono, monospace">${fmt(lp.v,m.d)} ${m.unit}</text>`;
  h += `<line id="xh" x1="0" x2="0" y1="${T}" y2="${H-B}" stroke="var(--ink-2)" stroke-width="1" stroke-dasharray="3 3" visibility="hidden"/>`;
  h += `<rect x="0" y="0" width="${W}" height="${H}" fill="transparent" id="hit"/>`;
  svg.innerHTML = h;
  const tip = $("tip"), wrap = $("chartWrap");
  const hit = svg.querySelector("#hit"), xh = svg.querySelector("#xh");
  if (!(hit instanceof SVGElement) || !(xh instanceof SVGElement)) return;
  hit.onpointermove = e => {
    const r = svg.getBoundingClientRect(), sx = (e.clientX - r.left) * W / r.width;
    let bi=0, bd=1e9; pts.forEach((p,i)=>{ const d=Math.abs(X(i)-sx); if(d<bd){bd=d;bi=i;} });
    const p = pts[bi], px = X(bi)*r.width/W, py = Y(p.v)*r.height/H;
    xh.setAttribute("x1", String(X(bi))); xh.setAttribute("x2", String(X(bi))); xh.setAttribute("visibility","visible");
    tip.hidden = false; tip.style.left = "0px"; tip.style.top = (py+12)+"px";
    tip.textContent = `${fmtDate(p.s.s.date)} · ${p.s.s.arme}${p.s.s.mun?" · "+p.s.s.mun:""} ${p.s.s.distanceM} m · ${fmt(p.v,m.d)} ${m.unit}${p.ci?` (${fmt(p.ci[0],m.d)}–${fmt(p.ci[1],m.d)})`:""}${roll?` · moy. ${Math.min(bi+1, ROLL_N)} dernières : ${fmt(roll[bi],m.d)} ${m.unit}`:""}`;
    // bulle centrée au-dessus du point, gardée dans le cadre (sur téléphone, le texte passe à la ligne)
    const ox = r.left - wrap.getBoundingClientRect().left, tw = tip.offsetWidth;
    tip.style.left = Math.max(4, Math.min(wrap.clientWidth - tw - 4, ox + px - tw/2)) + "px";
  };
  hit.onpointerleave = () => { tip.hidden = true; xh.setAttribute("visibility","hidden"); };
}

/** @param {StatsSeance} st @returns {string} carte des impacts (SVG) */
function plotSVG(st){
  const s = st.s, cal = Number(s.caliberMm), shots = toPts(s.shots), mx = st.mx ?? NaN, my = st.my ?? NaN;
  const ext = Math.max(40, ...shots.map(p=>Math.max(Math.abs(p.x),Math.abs(p.y))+cal)) * 1.1;
  const vb = `${-ext} ${-ext} ${2*ext} ${2*ext}`, sw = ext/150;
  let h = `<svg viewBox="${vb}" role="img" aria-label="Carte des impacts"><rect x="${-ext}" y="${-ext}" width="${2*ext}" height="${2*ext}" fill="#E3D8C0"/>`;
  h += `<circle cx="0" cy="0" r="${R_BLACK}" fill="#1b1b1b"/>`;
  for (let k=1;k<=10;k++){ const R=(11-k)*ZONE_W; if (R>ext*1.5) continue; h += `<circle cx="0" cy="0" r="${R}" fill="none" stroke="${R<=R_BLACK?"#cfc6b2":"#1b1b1b"}" stroke-width="${sw}"/>`; }
  h += `<circle cx="0" cy="0" r="${R_X}" fill="none" stroke="#cfc6b2" stroke-width="${sw*0.7}"/>`;
  shots.forEach((p,i) => { const c = serColor(s.shots[i][2]||0); h += `<circle cx="${p.x}" cy="${-p.y}" r="${cal/2}" fill="${c}55" stroke="${c}" stroke-width="${sw*1.5}"/>`; });
  const fa = analyzeFliers(shots, cal, Number(s.distanceM), "droitier");
  if (fa) fa.fliers.forEach(f => { const p = shots[f.i]; h += `<line x1="${fa.core.mx}" y1="${-(fa.core.my ?? NaN)}" x2="${p.x}" y2="${-p.y}" stroke="#E5484D" stroke-width="${sw*1.5}"/><circle cx="${p.x}" cy="${-p.y}" r="${cal/2+1.5}" fill="none" stroke="#E5484D" stroke-width="${sw*2.5}"/>`; });
  if (st.n>=2) h += `<ellipse cx="${st.mx}" cy="${-my}" rx="${st.sdx}" ry="${st.sdy}" fill="none" stroke="#FF6B2C" stroke-width="${sw*1.5}" stroke-dasharray="${sw*4} ${sw*3}"/>`;
  if (st.n) h += `<path d="M${mx-ext/25},${-my}h${ext/12.5}M${mx},${-my-ext/25}v${ext/12.5}" stroke="#FF6B2C" stroke-width="${sw*2.2}"/>`;
  return h + `</svg>`;
}
// ---------- v55 : nuage cumulé ----------
// Additionne les coups de plusieurs séances d'un même tireur, d'une même arme et d'une même distance : additionner une carabine
// et un pistolet, 15 et 25 m, ou deux tireurs mesurerait l'arme, la distance ou le tireur, pas le tir. Si le filtre en mélange,
// l'appli propose les combinaisons au lieu de dessiner. Seules les N dernières séances comptées (horsNuage absent) entrent.
// R50, R90 et écart-type : computeStats, comme pour une séance. Les coups non localisés ne sont jamais enregistrés : absents ici.
/** @param {Seance} s */
const cleNuage = s => [tireurOf(s), s.arme || "", String(s.distanceM ?? "")].join("\u0001");
/** @param {Seance[]} liste séances du filtre, de la plus ancienne à la plus récente */
function renderNuage(liste){
  const box = $("detail");
  if (!liste.length){ box.innerHTML = `<p class="note" style="margin:8px 14px 14px">Aucune séance pour ce filtre.</p>`; return; }
  /** @type {Map<string, Seance[]>} */ const g = new Map();
  liste.forEach(s => { const k = cleNuage(s), e = g.get(k); if (e) e.push(s); else g.set(k, [s]); });
  if (g.size > 1){
    const n = /** @param {(s: Seance) => unknown} f */ f => new Set(liste.map(f)).size;
    const nT = n(tireurOf), nA = n(s => s.arme || ""), nD = n(s => String(s.distanceM ?? ""));
    const quoi = [nT > 1 ? `${nT} tireurs` : "", nA > 1 ? `${nA} armes` : "", nD > 1 ? `${nD} distances` : ""].filter(Boolean).join(", ");
    const combos = [...g.values()].sort((a, b) => b.length - a.length);
    box.innerHTML = `<div class="nuage"><div class="warnbox nwarn" style="margin-top:0"><b>Ce filtre mélange ${quoi}.</b> Additionner leurs coups mesurerait l'arme ou la distance, pas ton tir. Choisis ce que tu veux cumuler :
      ${combos.map((ss, k) => { const s = ss[0], nc = ss.reduce((a, x) => a + x.shots.length, 0);
        return `<button class="chip" data-combo="${k}">${esc(tireurOf(s))} · ${esc(s.arme || "arme non notée")} · ${esc(s.distanceM ?? "?")} m <span class="muted">· ${ss.length} séance${ss.length > 1 ? "s" : ""}, ${nc} coup${nc > 1 ? "s" : ""}</span></button>`; }).join("")}</div></div>`;
    box.querySelectorAll("[data-combo]").forEach(b => { if (b instanceof HTMLElement) b.onclick = () => {
      const s = combos[Number(b.dataset.combo)][0];
      $("hTireur").value = tireurOf(s); $("hArme").value = String(s.arme ?? ""); $("hDist").value = String(s.distanceM ?? ""); $("hMun").value = "";
      renderHistory(); }; });
    return;
  }
  const comptees = liste.filter(s => s.horsNuage !== true), prises = nuageN ? comptees.slice(-nuageN) : comptees;
  const der = prises[prises.length - 1], ref = der || liste[liste.length - 1];
  const cal = Number(ref.caliberMm), dist = Number(ref.distanceM);
  const tir = tireurs.find(x => x.nom === tireurOf(ref)), arm = tir ? tir.armes.find(x => x.arme === ref.arme) : undefined, depuis = arm?.hausse || "";
  const pts = prises.flatMap(s => toPts(s.shots)), st = computeStats(pts, cal, dist), nc = pts.length;
  const muns = [...new Set(prises.map(s => s.mun || "").filter(Boolean))];
  const mm = /** @param {number | undefined} v */ v => `${fmt(v, 1)} mm${st.toMoa(v) != null ? ` · ${fmt(st.toMoa(v), 2)} MOA` : ""}`;
  box.innerHTML = `<div class="nuage">
    <div class="nchips"><span class="muted" style="font-size:12px;font-weight:600;width:100%">Cumuler</span>${/** @type {[number, string][]} */ ([[5, "5 dernières"], [10, "10 dernières"], [0, "Toutes"]]).map(([n, l]) => `<button class="chip" data-n="${n}" aria-pressed="${nuageN === n}">${l}</button>`).join("")}</div>
    <div class="hsum"><div><span>Impacts</span><strong>${nc}</strong></div><div><span>Séances</span><strong>${prises.length}</strong></div><div><span>Période</span><strong style="font-size:12px">${der ? esc(fmtDate(prises[0].date).slice(0, 5)) + " → " + esc(fmtDate(der.date).slice(0, 5)) : "–"}</strong></div></div>
    ${nc ? `<div>${nuageSVG(prises, st, cal)}</div>
    <div class="nleg"><span><i></i>R50 : ${fmt(st.r50, 1)} mm</span><span><i class="d"></i>R90 : ${fmt(st.r90, 1)} mm</span><span style="color:#FF6B2C">✛ PMI</span>${nuageCouleurs ? "" : `<span style="color:#2CC3D8">○ séances</span><span style="color:#F06A30">○ dernière</span>`}</div>
    <label class="nopt"><input type="checkbox" id="nCoul" ${nuageCouleurs ? "checked" : ""}> Une couleur par séance</label>
    <table class="disp"><tbody>
      <tr><td>PMI H</td><td>${sgn(st.mx, 1)} mm</td></tr><tr><td>PMI V</td><td>${sgn(st.my, 1)} mm</td></tr>
      <tr><td>Écart-type radial</td><td>${mm(st.sdr)}</td></tr><tr><td>R50 · 50 % des coups</td><td>${mm(st.r50)}</td></tr><tr><td>R90 · 90 % des coups</td><td>${mm(st.r90)}</td></tr>
    </tbody></table>
    ${conseilHausse(prises, cal, dist, st, liste.map(s => s.date))}` : `<p class="note">Aucune séance comptée : coche au moins une séance ci-dessous.</p>`}
    ${muns.length > 1 ? `<p class="note">Munitions mélangées : ${muns.map(esc).join(", ")}. Le filtre « Munition » n'en garde qu'une.</p>` : ""}
    <h3 style="font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);font-weight:600;margin:14px 0 4px">Séances additionnées</h3>
    ${liste.slice().reverse().map(s => { const dans = prises.includes(s);
      return `<label class="nrow${dans ? "" : " off"}"><input type="checkbox" data-nid="${esc(String(s.id))}" ${s.horsNuage === true ? "" : "checked"}><span style="font-family:var(--mono)">${esc(fmtDate(s.date))}</span>${!dans && s.horsNuage !== true ? `<span class="ntag">hors des ${nuageN} dernières</span>` : ""}${dans && depuis && s.date < depuis ? `<span class="ntag">avant le réglage</span>` : ""}<span class="n">${s.shots.length} coup${s.shots.length > 1 ? "s" : ""}</span></label>`; }).join("")}
    <p class="note">Décocher une séance (tir « fun », essai, autre position) la retire du nuage. Elle reste dans l'historique.</p>
    <div class="msg" id="nMsg"></div></div>`;
  box.querySelectorAll("[data-n]").forEach(b => { if (b instanceof HTMLElement) b.onclick = () => { nuageN = Number(b.dataset.n); renderNuage(liste); }; });
  const nCoul = $dyn("nCoul"); if (nCoul instanceof HTMLInputElement) nCoul.onchange = () => { nuageCouleurs = nCoul.checked; renderNuage(liste); };
  // v56 : date du dernier réglage de la hausse, gardée sur l'arme du tireur (c50_tireurs, champ facultatif hausse)
  /** @param {string} d */
  const noteHausse = d => { if (!arm) return; if (/^\d{4}-\d{2}-\d{2}$/.test(d)) arm.hausse = d; else delete arm.hausse; saveTireurs(); renderNuage(liste); };
  const nH = $dyn("nHausse"); if (nH instanceof HTMLSelectElement) nH.onchange = () => noteHausse(nH.value);
  box.querySelectorAll("input[data-nid]").forEach(c => { if (c instanceof HTMLInputElement) c.onchange = async () => {
    const s = liste.find(x => String(x.id) === c.dataset.nid); if (!s) return;
    if (await compteDansNuage(s, c.checked)){ if (store.kind !== "db") renderNuage(liste); }
    else { c.checked = !c.checked; const m = $dyn("nMsg"); if (m){ m.className = "msg err"; m.textContent = "Échec de l'enregistrement. Réessaie."; } } }; });
}
/**
 * v56 : réglage de la hausse sur le nuage cumulé : coups écartés retirés (analyzeFliers sur l'ensemble des coups). v57 : texte propre
 * au cumul, sans mot de statistique (« ne touche à rien » ou « corrige de N clics vers … »). v57 : les séances d'un même jour forment une seule journée ; l'erreur-type est la plus grande
 * de celle des coups (σ/√n) et de celle des PMI de journée, et le seuil est le t de Student à k − 1 degrés de liberté (bruitJournees) ;
 * avec une seule journée, aucun conseil sur le cumul. Clic : celui de l'arme dans
 * la liste du tireur (organes de visée actuels), sinon celui de la séance la plus récente qui en porte un, sinon pas de clics.
 * La hausse a pu être réglée entre deux séances : l'appli ne le sait pas, le texte le rappelle.
 * @param {Seance[]} prises0 séances du nuage @param {number} cal @param {number} dist @param {Stats} st0 statistiques du nuage
 * @param {string[]} jours dates des séances du filtre (choix de la séance qui suit le réglage)
 * @returns {string} HTML
 */
function conseilHausse(prises0, cal, dist, st0, jours){
  // « hausse » (champ facultatif de l'arme, v56) = date de la PREMIÈRE séance tirée avec la hausse réglée : seules les séances de ce
  // jour ou après comptent. v57 : choisie dans la liste des séances (« Hausse réglée juste avant la séance du »), pour qu'un réglage
  // fait en fin de séance exclue sans ambiguïté la séance du jour : on choisit la séance suivante.
  const ref = prises0[prises0.length - 1], t = tireurs.find(x => x.nom === tireurOf(ref));
  const arme = t ? t.armes.find(x => x.arme === ref.arme) : undefined, depuis = arme?.hausse || "";
  const prises = depuis ? prises0.filter(s => s.date >= depuis) : prises0;
  const dates = [...new Set([...jours, ...(depuis ? [depuis] : [])])].sort().reverse();
  const champ = arme ? `<div class="nopt" style="flex-wrap:wrap"><label for="nHausse">Hausse réglée juste avant la séance du</label><select id="nHausse" style="border:1px solid var(--line-2);background:var(--surface);color:inherit;border-radius:6px;padding:6px 8px;min-height:40px;min-width:160px;font-size:16px"><option value="">pas de réglage noté</option>${dates.map(d => `<option value="${esc(d)}"${d === depuis ? " selected" : ""}>${esc(fmtDate(d))}</option>`).join("")}</select></div>
    <p class="note">Réglée à la fin d'une séance ? Choisis la séance d'après&nbsp;: celle du jour du réglage ne compte pas.</p>`
    : `<p class="note">Pour noter quand tu as réglé la hausse, ajoute cette arme à ta liste (onglet Analyse).</p>`;
  const titre = `<b>Réglage de la hausse</b>${depuis ? ` depuis la séance du ${esc(fmtDate(depuis))}` : ""} : `;
  if (!prises.length) return `<div class="corr">${titre}aucune séance comptée depuis ce réglage.</div>${champ}`;
  const st = prises.length === prises0.length ? st0 : computeStats(prises.flatMap(s => toPts(s.shots)), cal, dist);
  const pts = prises.flatMap(s => toPts(s.shots)), quelle = prises.flatMap((s, j) => s.shots.map(() => j));
  const fa = analyzeFliers(pts, cal, dist, $("fHand").value);
  // v57 : une journée = une seule mesure ; seuil de Student selon le nombre de journées (bruitJournees, score.js)
  const garde = pts.map((p, i) => ({p, j: prises[quelle[i]].date})).filter((_, i) => !(fa && fa.flags[i]));
  if (!garde.length) return "";
  const b = bruitJournees(garde.map(g => g.p), garde.map(g => g.j));
  const nj = new Set(prises.map(s => s.date)).size;
  // valeur d'un clic : celle de l'arme, sinon de la séance la plus récente qui en porte une, sinon rien (jamais supposée)
  const a = arme && Number(arme.click) > 0 ? arme : undefined;
  const sc = prises.slice().reverse().find(s => Number(s.clickVal) > 0);
  const clic = a ? {v: Number(a.click), unit: a.unit === "moa" ? "moa" : "mrad", src: "réglage de l'arme"}
    : sc ? {v: Number(sc.clickVal), unit: sc.clickUnit === "moa" ? "moa" : "mrad", src: `séance du ${fmtDate(sc.date)}`} : null;
  /** @param {number} v */
  const clics = v => { if (!clic || !(dist > 0)) return null; const g = clic.unit === "moa" ? st.toMoa(v) : st.toMrad(v); return Math.round(Math.abs(g ?? 0)/clic.v); };
  const nf = fa ? fa.fliers.length : 0;
  const ecartes = nf ? ` Calculé sans ${nf > 1 ? "les " + nf + " coups écartés" : "le coup écarté"}.` : "";
  const parJour = `${prises.length} séance${prises.length > 1 ? "s" : ""}${nj < prises.length ? `, ${nj} jour${nj > 1 ? "s" : ""} de tir` : ""}`;
  const noteClic = clic ? `Clic de ${fmt(clic.v, clic.v < 0.1 ? 3 : 2)} ${clic.unit === "moa" ? "MOA" : "mrad"} (${esc(clic.src)}).` : "Indique la valeur d'un clic de cette arme dans l'onglet Analyse pour avoir le nombre de clics.";
  if (!("seuil" in b)) return `<div class="corr">${titre}<b>ne touche à rien pour l'instant.</b> Un seul jour de tir${depuis ? " depuis ce réglage" : ""} (${parJour}), c'est trop peu pour savoir si l'écart vient de la hausse ou de ce jour-là.</div>
    <p class="note">Les séances d'un même jour se ressemblent (même lumière, même forme) : elles comptent pour une seule fois. Reviens après un deuxième jour de tir.${ecartes}</p>${champ}`;
  // phrase sans statistique : point moyen, sens de la correction, ou « ne touche à rien »
  const fx = Math.abs(b.mx) > b.seuil * b.seX, fy = Math.abs(b.my) > b.seuil * b.seY;
  const ou = `${fmt(Math.abs(b.mx), 0)} mm ${b.mx > 0 ? "à droite" : "à gauche"} et ${fmt(Math.abs(b.my), 0)} mm ${b.my > 0 ? "en haut" : "en bas"}`;
  /** @param {number} v @param {boolean} h */
  const corr = (v, h) => { const n = clics(v); return `${n != null ? `<b>${n} clic${n > 1 ? "s" : ""}</b>` : `<b>${fmt(Math.abs(v), 0)} mm</b>`} ${h ? (v > 0 ? "vers la gauche" : "vers la droite") : (v > 0 ? "vers le bas" : "vers le haut")}`; };
  const verdict = !fx && !fy ? `<b>ne touche à rien.</b> Ton point moyen est à ${ou} du centre, mais cet écart n'est pas assez net ni assez régulier d'un jour de tir à l'autre pour dire si c'est la hausse ou la séance.`
    : `corrige de ${[fx ? corr(b.mx, true) : "", fy ? corr(b.my, false) : ""].filter(Boolean).join(" et ")}${!fx ? ", ne touche pas à la dérive" : !fy ? ", ne touche pas à la hauteur" : ""}. Ton point moyen est à ${ou} du centre, du même côté jour après jour.`;
  return `<div class="corr">${titre}${verdict}</div>
    <p class="note">Sur ${parJour}. Chaque jour de tir compte pour une seule fois. Plus tu as de jours qui penchent du même côté, plus un petit écart suffit ; avec 2 jours, il faut un écart énorme.${ecartes} ${noteClic}${depuis ? "" : " À suivre seulement si la hausse n'a pas bougé pendant ces séances : sinon, indique ci-dessous quand tu l'as réglée."}</p>${champ}`;
}
/**
 * Carte du nuage : même cible que plotSVG ; coups en cyan, ceux de la dernière séance en orange (ou une couleur par séance),
 * cercles R50 (plein) et R90 (pointillé) autour du PMI.
 * @param {Seance[]} prises @param {Stats} st @param {number} cal
 */
function nuageSVG(prises, st, cal){
  const all = prises.flatMap(s => toPts(s.shots)), mx = st.mx ?? NaN, my = st.my ?? NaN;
  const ext = Math.max(40, ...all.map(p => Math.max(Math.abs(p.x), Math.abs(p.y)) + (Number(cal) || 9))) * 1.1, sw = ext/150;
  let h = `<svg viewBox="${-ext} ${-ext} ${2*ext} ${2*ext}" role="img" aria-label="Nuage des impacts"><rect x="${-ext}" y="${-ext}" width="${2*ext}" height="${2*ext}" fill="#E3D8C0"/>`;
  h += `<circle cx="0" cy="0" r="${R_BLACK}" fill="#1b1b1b"/>`;
  for (let k=1;k<=10;k++){ const R=(11-k)*ZONE_W; if (R>ext*1.5) continue; h += `<circle cx="0" cy="0" r="${R}" fill="none" stroke="${R<=R_BLACK?"#cfc6b2":"#1b1b1b"}" stroke-width="${sw}"/>`; }
  h += `<circle cx="0" cy="0" r="${R_X}" fill="none" stroke="#cfc6b2" stroke-width="${sw*0.7}"/>`;
  const fin = all.length > 120, der = prises[prises.length - 1];
  prises.forEach((s, j) => { const c = nuageCouleurs ? serColor(j) : s === der ? "#F06A30" : "#2CC3D8", r = (Number(s.caliberMm) || 9)/2;
    toPts(s.shots).forEach(p => { h += `<circle cx="${p.x.toFixed(1)}" cy="${(-p.y).toFixed(1)}" r="${r}" fill="${c}30" stroke="${c}" stroke-width="${sw*(fin?1:1.5)}"/>`; }); });
  if (st.n >= 2){
    h += `<circle cx="${mx}" cy="${-my}" r="${st.r50}" fill="none" stroke="#FF6B2C" stroke-width="${sw*2.4}"/>`;
    h += `<circle cx="${mx}" cy="${-my}" r="${st.r90}" fill="none" stroke="#FF6B2C" stroke-width="${sw*2}" stroke-dasharray="${sw*6} ${sw*4}"/>`; }
  if (st.n) h += `<path d="M${mx-ext/22},${-my}h${ext/11}M${mx},${-my-ext/22}v${ext/11}" stroke="#FF6B2C" stroke-width="${sw*3}"/>`;
  return h + `</svg>`;
}
function renderDetail(){
  const box = $("detail"), s = store.sessions.find(x=>x.id===selectedId);
  if (!s){ box.innerHTML = store.sessions.length ? `<p class="note" style="margin:8px 14px 14px">Touche une ligne du tableau pour voir sa cible. Les flèches ◀ ▶ passent ensuite d'une séance à l'autre du filtre.</p>` : ""; return; }
  const st = sessionStats(s), liste = filtered(), i = liste.indexOf(s);
  box.innerHTML = `<div class="detail"><div>
    <div class="hnav"><button class="arr" id="bPrevS" aria-label="Séance précédente" ${i > 0 ? "" : "disabled"}>◀</button>
      <div class="lab"><b>${esc(fmtDate(s.date))}</b><span>${i >= 0 ? `séance ${i+1} sur ${liste.length} du filtre` : "hors du filtre"}</span></div>
      <button class="arr" id="bNextS" aria-label="Séance suivante" ${i >= 0 && i < liste.length-1 ? "" : "disabled"}>▶</button></div>
    <div class="hplot" id="dPlot">${plotSVG(st)}</div>
    <label class="nopt"><input type="checkbox" id="dNuage" ${s.horsNuage === true ? "" : "checked"}> Compter cette séance dans le nuage</label>
    <div class="msg" id="dNuageMsg"></div>
    <div class="row nopt"><span>Cible de travers ?</span><button class="btn ghost" id="bTourG" title="Tourne tous les coups de la séance d'un quart de tour, dans le sens inverse des aiguilles d'une montre">↺ ¼ tour</button><button class="btn ghost" id="bTourD" title="Tourne tous les coups de la séance d'un quart de tour, dans le sens des aiguilles d'une montre">↻ ¼ tour</button></div>
    <div class="msg" id="dTourMsg"></div></div><div>
    <h2 style="font-family:var(--display);font-weight:600;font-size:20px;margin:0 0 4px;text-transform:uppercase;letter-spacing:.04em">${esc(fmtDate(s.date))} · ${esc(s.arme)} · ${esc(s.distanceM)} m</h2>
    <p class="muted" style="margin:0 0 4px">Tireur : <b>${esc(tireurOf(s))}</b></p>
    <p class="muted" style="margin:0 0 10px">${esc(s.calibre||"")}${s.mun?` · ${esc(s.mun)}`:""}${s.pos?` · ${esc(s.pos)}`:""} · ${st.n} coups · ${st.total} pts (${fmt(st.dec,1)}) · ${st.x} X${s.v0?` · ${fmt(s.v0,0)} m/s${s.vsd?` (σ ${fmt(s.vsd,1)})`:""}`:""}${s.note?` · ${esc(s.note)}`:""}</p>
    <table class="disp"><thead><tr><th></th><th>mm</th><th>MOA</th><th>mrad</th></tr></thead><tbody>
    ${/** @type {[string, number | undefined, number?][]} */ ([["PMI H",st.mx,1],["PMI V",st.my,1],["Écart-type H",st.sdx],["Écart-type V",st.sdy],["Écart-type radial",st.sdr],["R50 · 50 % des coups",st.r50],["R90 · 90 % des coups",st.r90],["Groupement",st.es]]).map(([l,v,sg])=>{const f=sg?sgn:fmt;return `<tr><td>${l}</td><td>${f(v,1)}</td><td>${f(st.toMoa(v),2)}</td><td>${f(st.toMrad(v),2)}</td></tr>`;}).join("")}
    </tbody></table>
    ${st.sdrCI?`<p class="note">Fourchette 95 % de l'écart-type radial : ${fmt(st.sdrCI[0],1)}–${fmt(st.sdrCI[1],1)} mm.</p>`:""}
    <div id="dSer" hidden style="margin-top:10px"><table class="disp"><thead><tr><th>Série</th><th>Coups</th><th>Pts</th><th>Moy.</th><th><i class="sg">σ</i>R mm</th><th>PMI x</th><th>PMI y</th></tr></thead><tbody id="dSerBody"></tbody></table><div class="msg" id="dSerMsg"></div>
      ${(s.series||1) > 1 ? `<div class="row" style="margin-top:8px">${delSerie != null
        ? `<span>Supprimer la série ${delSerie+1} (${s.shots.filter(p=>(p[2]||0)===delSerie).length} impact${s.shots.filter(p=>(p[2]||0)===delSerie).length>1?"s":""}) ? Les suivantes seront renumérotées.</span><button class="btn danger" id="bSerYes">Supprimer</button><button class="btn ghost" id="bSerNo">Garder</button>`
        : `<select id="dSerSel" aria-label="Série à supprimer">${Array.from({length: s.series || 1}, (_, k) => `<option value="${k}">Série ${k+1}</option>`).join("")}</select><button class="btn ghost" id="bSerDel">Supprimer cette série</button>`}</div><div class="msg" id="dSerDelMsg"></div>` : ""}</div>
    ${editInfo ? `<div class="fields" style="margin-top:12px">
      <div class="field full"><label for="eTir">Tireur</label><select id="eTir">${[...new Set([...tireurs.map(t=>t.nom), tireurOf(s)])].map(v=>`<option${v===tireurOf(s)?" selected":""}>${esc(v)}</option>`).join("")}</select></div>
      <div class="field full"><label for="eMun">Munition ou recette</label><input id="eMun" list="munList" value="${esc(s.mun||"")}"></div>
      <div class="field"><label for="ePos">Position</label><select id="ePos">${[...new Set([...[...$("fPos").options].map(o=>o.value), s.pos||""])].filter(Boolean).map(v=>`<option${v===(s.pos||"")?" selected":""}>${esc(v)}</option>`).join("")}</select></div>
      <div class="field"><label for="eV0">Vitesse moy. (m/s)</label><input id="eV0" type="number" inputmode="decimal" min="0" value="${s.v0!=null?esc(s.v0):""}"></div>
      <div class="field"><label for="eVsd">Écart-type vitesse</label><input id="eVsd" type="number" inputmode="decimal" min="0" value="${s.vsd!=null?esc(s.vsd):""}"></div>
      <div class="field full"><label for="eNote">Note</label><input id="eNote" value="${esc(s.note||"")}"></div>
      <div class="row full" style="grid-column:1/-1"><button class="btn primary" id="bInfoOk">Enregistrer les modifications</button><button class="btn ghost" id="bInfoNo">Annuler</button></div>
      <div class="msg full" id="infoMsg" style="grid-column:1/-1"></div></div>` : ""}
    <div class="row" style="margin-top:12px">${editInfo ? "" : `<button class="btn" id="bInfo">Modifier les informations</button><button class="btn" id="bRapH">Rapport PDF</button>`}${confirmDel
      ? `<span>Supprimer définitivement cette séance ?</span><button class="btn danger" id="bDelYes">Supprimer</button><button class="btn ghost" id="bDelNo">Garder</button>`
      : `<button class="btn danger" id="bDel">Supprimer la séance</button>`}</div>
    <div class="msg" id="rapHMsg"></div>
  </div></div>`;
  renderSeries(toPts(s.shots), s.shots.map(p=>p[2]||0), Number(s.caliberMm), Number(s.distanceM), $type("dSer", HTMLElement), $type("dSerBody", HTMLElement), $type("dSerMsg", HTMLElement), s.series);
  // munition, position, chronographe et note restent modifiables après l'enregistrement : une faute de saisie ne
  // demande pas de refaire la détection. Calibre, distance et impacts ne changent pas (ils fixent points et MOA).
  const bPrevS = $dyn("bPrevS"), bNextS = $dyn("bNextS"), dPlot = $dyn("dPlot"), dNuage = $dyn("dNuage");
  if (bPrevS) bPrevS.onclick = () => { if (i > 0) montreSeance(liste[i-1]); };
  if (bNextS) bNextS.onclick = () => { if (i >= 0 && i < liste.length-1) montreSeance(liste[i+1]); };
  // glisser le doigt sur la cible : vers la gauche, séance suivante ; vers la droite, précédente (comme les flèches)
  if (dPlot){ let x0 = /** @type {number | null} */ (null);
    dPlot.onpointerdown = e => { x0 = e.clientX; };
    dPlot.onpointercancel = () => { x0 = null; };
    dPlot.onpointerup = e => { if (x0 == null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) < 50 || i < 0) return;
      const j = i + (dx < 0 ? 1 : -1); if (j >= 0 && j < liste.length) montreSeance(liste[j]); }; }
  if (dNuage instanceof HTMLInputElement) dNuage.onchange = async () => {
    const ok = await compteDansNuage(s, dNuage.checked);
    if (!ok){ dNuage.checked = !dNuage.checked; const m = $dyn("dNuageMsg"); if (m){ m.className = "msg err"; m.textContent = "Échec de l'enregistrement. Réessaie."; } } };
  // v58 : séance enregistrée avec la cible couchée (photo prise à plat, 27/12) : ses coups tournent d'un quart de tour autour du
  // centre. La distance au centre ne change pas, donc ni les points ni les points corrigés ; le point moyen et la hausse, si.
  /** @param {1 | -1} sens 1 : sens des aiguilles d'une montre */
  const tourne = async sens => {
    /** @type {CoupSauve[]} */
    const shots = s.shots.map(p => { const x = sens > 0 ? p[1] : -p[1], y = sens > 0 ? -p[0] : p[0];
      /** @type {CoupSauve} */ const q = p.length === 4 ? [x + 0, y + 0, p[2], p[3]] : [x + 0, y + 0, p[2]]; return q; });
    try {
      if (store.kind === "db"){ const doc = sansId({...s, shots}); await store.db.collection("seances").doc(String(s.id)).set(doc); s.shots = shots; }
      else { const avant = s.shots; s.shots = shots; if (!persistSessions()){ s.shots = avant; throw new Error("écriture refusée"); } }
      renderHistory();
      const m = $dyn("dTourMsg"); if (m){ m.className = "msg ok"; m.textContent = `Coups tournés d'un quart de tour ${sens > 0 ? "vers la droite" : "vers la gauche"}. Les points ne changent pas ; le point moyen et le conseil de hausse, si.`; }
    } catch(e){ const m = $dyn("dTourMsg"); if (m){ m.className = "msg err"; m.textContent = "Échec de l'enregistrement. Réessaie."; } }
  };
  const bTourG = $dyn("bTourG"), bTourD = $dyn("bTourD");
  if (bTourG) bTourG.onclick = () => tourne(-1);
  if (bTourD) bTourD.onclick = () => tourne(1);
  const bRapH = $dyn("bRapH"); if (bRapH) bRapH.onclick = () => telechargeRapport(s, tireurOf(s), 0, $type("rapHMsg", HTMLElement));
  const bInfo = $dyn("bInfo"); if (bInfo) bInfo.onclick = () => { editInfo = true; confirmDel = false; renderDetail(); };
  const bInfoNo = $dyn("bInfoNo"); if (bInfoNo) bInfoNo.onclick = () => { editInfo = false; renderDetail(); };
  const bInfoOk = $dyn("bInfoOk"); if (bInfoOk) bInfoOk.onclick = async () => {
    const upd = {mun: $type("eMun", HTMLInputElement).value.trim(), pos: $type("ePos", HTMLSelectElement).value, v0: +$type("eV0", HTMLInputElement).value || null, vsd: +$type("eVsd", HTMLInputElement).value || null, note: $type("eNote", HTMLInputElement).value.trim()};
    const tir = $type("eTir", HTMLSelectElement).value, own = tir === ownerName();            // séance du propriétaire : pas de champ tireur
    try {
      if (store.kind === "db"){ const doc = sansId({...s, ...upd}); if (own) delete doc.tireur; else doc.tireur = tir; await store.db.collection("seances").doc(String(s.id)).set(doc); }
      else { Object.assign(s, upd); if (own) delete s.tireur; else s.tireur = tir; persistSessions(); }
      editInfo = false; renderHistory();
    } catch(e){ const m = $dyn("infoMsg"); if (m){ m.className = "msg err full"; m.textContent = "Échec de l'enregistrement des modifications. Réessaie."; } }
  };
  // Supprimer une série (v28) : ses impacts partent, les séries suivantes reculent d'un numéro. Le format ne change pas
  // (shots [x, y, série, points?], series = nombre de séries). Sert surtout à retirer une série vide ou en double.
  const bSerDel = $dyn("bSerDel"); if (bSerDel) bSerDel.onclick = () => { delSerie = +$type("dSerSel", HTMLSelectElement).value; confirmDel = false; renderDetail(); };
  const bSerNo = $dyn("bSerNo"); if (bSerNo) bSerNo.onclick = () => { delSerie = null; renderDetail(); };
  const bSerYes = $dyn("bSerYes"); if (bSerYes) bSerYes.onclick = async () => {
    const k = delSerie; if (k == null) return;
    const shots = s.shots.filter(p => (p[2]||0) !== k).map(p => {
      /** @type {CoupSauve} */
      const q = p.length === 4 ? [p[0], p[1], p[2], p[3]] : [p[0], p[1], p[2]]; if ((q[2]||0) > k) q[2]--; return q; });
    const upd = {shots, series: Math.max(1, (s.series||1) - 1)};
    if (!shots.length){ delSerie = null; renderDetail(); const m = $type("dSerDelMsg", HTMLElement); m.className = "msg err"; m.textContent = "C'est la seule série avec des impacts : supprime plutôt la séance."; return; }
    try {
      if (store.kind === "db"){ const doc = sansId({...s, ...upd}); await store.db.collection("seances").doc(String(s.id)).set(doc); }
      else { Object.assign(s, upd); persistSessions(); }
      delSerie = null; renderHistory();
    } catch(e){ delSerie = null; renderDetail(); const m = $dyn("dSerDelMsg"); if (m){ m.className = "msg err"; m.textContent = "Échec de la suppression. Réessaie."; } }
  };
  const bDel = $dyn("bDel"); if (bDel) bDel.onclick = () => { confirmDel = true; delSerie = null; renderDetail(); };
  const bDelNo = $dyn("bDelNo"); if (bDelNo) bDelNo.onclick = () => { confirmDel = false; renderDetail(); };
  const bDelYes = $dyn("bDelYes"); if (bDelYes) bDelYes.onclick = async () => {
    try {
      if (store.kind === "db") await store.db.doc("seances/" + s.id).delete();
      else { store.sessions = store.sessions.filter(x=>x.id!==s.id); persistSessions(); }
      selectedId = null; confirmDel = false; editInfo = false; renderHistory();
    } catch(e){ confirmDel = false; renderDetail(); }
  };
}

function buildCSV(){
  const head = ["date","arme","munition","position","v0_ms","sd_v0_ms","calibre","distance_m","coups","points","decimal","mouches","moy_coup","pmi_x_mm","pmi_y_mm","decalage_mm","sd_h_mm","sd_v_mm","sd_radial_mm","sd_radial_moa","sd_radial_mrad","rayon_moyen_mm","groupement_mm","coups_ecartes","groupement_sans_ecartes_mm","sd_radial_sans_ecartes_mm","note","impacts_mm","tireur","r50_mm","r90_mm"];
  /** @param {number | null | undefined} v */
  const n = v => v==null||!isFinite(v) ? "" : String(Math.round(v*100)/100).replace(".", ",");
  /** @param {unknown} v */
  const q = v => `"${String(v??"").replace(/"/g,'""')}"`;
  const rows = filtered().map(sessionStats).map(st => { const s = st.s;
    return [s.date, q(s.arme), q(s.mun||""), q(s.pos||""), n(s.v0), n(s.vsd), q(s.calibre), s.distanceM, st.n, st.total, n(st.dec), st.x, n(st.avg), n(st.mx), n(st.my), n(st.off), n(st.sdx), n(st.sdy), n(st.sdr), n(st.toMoa(st.sdr)), n(st.toMrad(st.sdr)), n(st.mr), n(st.es), ...(()=>{const f=analyzeFliers(toPts(s.shots), Number(s.caliberMm), Number(s.distanceM), "droitier"); return f?[f.fliers.length, n(f.core.es), n(f.core.sdr)]:["","",""];})(), q(s.note), q(s.shots.map(p=>`${p[0]} ${p[1]} s${(p[2]||0)+1}`).join(" | ")), q(tireurOf(s)), n(st.r50), n(st.r90)].join(";"); });
  return "﻿" + head.join(";") + "\n" + rows.join("\n");
}
// Enregistre un fichier : via Claude dans l'artifact, par un lien de téléchargement dans l'appli autonome
// v52 : `data` peut être binaire (rapport PDF) : il part alors toujours par un lien de téléchargement, le service « downloads »
// de la page hébergée par Claude ne recevant que du texte.
/** @param {string} filename @param {string | Uint8Array} data @param {string} mime @returns {Promise<boolean>} faux si rien n'a pu partir */
async function saveFile(filename, data, mime){
  if (typeof data !== "string"){
    try { const url = URL.createObjectURL(new Blob([/** @type {Uint8Array<ArrayBuffer>} */ (data)], {type:mime})), a = document.createElement("a");
      a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url), 4000); return true; } catch(e){ return false; }
  }
  if (window.claude?.use){
    /** @type {{save(o: {filename: string, data: string}): Promise<unknown>} | null} */ let dl = null;
    try { const v = await window.claude.use("downloads");
      if (v && typeof v === "object" && typeof (/** @type {{save?: unknown}} */ (v)).save === "function") dl = /** @type {{save(o: {filename: string, data: string}): Promise<unknown>}} */ (v); } catch(e){}
    if (dl){ try { await dl.save({filename, data}); $("exportArea").hidden = true; return true; } catch(e){ if (codeErreur(e) === "declined") return true; } }
  } else {
    try { const url = URL.createObjectURL(new Blob([data], {type:mime})), a = document.createElement("a");
      a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url), 4000); return true; } catch(e){}
  }
  $("exportArea").hidden = false; $("exportTxt").value = data; $("exportTxt").select();
  return true;
}
// ---------- rapport PDF d'une page (v52) ----------
/** @param {SeanceSansId} s @param {string} tireur @param {number} nonLoc @param {HTMLElement} msg */
async function telechargeRapport(s, tireur, nonLoc, msg){
  msg.className = "msg"; msg.textContent = "Préparation du rapport…";
  try {
    const pdf = rapportPdf(s, {tireur, version: versionAppli(), nonLoc, couleur: serColor});
    const ok = await saveFile(`rapport-c50-${s.date}.pdf`, pdf, "application/pdf");
    msg.className = ok ? "msg ok" : "msg err";
    msg.textContent = ok ? `Rapport PDF prêt (${Math.max(1, Math.round(pdf.length/1024))} Ko) : regarde dans les téléchargements du téléphone.` : "Le navigateur a refusé le téléchargement du rapport.";
  } catch(e){ msg.className = "msg err"; msg.textContent = "Échec de la préparation du rapport."; }
}
$("bRapport").onclick = async () => {
  if (occupe()) return;
  if (lot && lot.k !== lot.items.length - 1) await lotShow(lot.items.length - 1);   // revue d'un lot : tous les impacts, comme Enregistrer
  const doc = seanceCourante(), msg = $("rapMsg");
  if (!doc){ msg.className = "msg err"; msg.textContent = "Aucun impact : rien à mettre dans le rapport."; return; }
  const nS = nbCoups(), nCur = state.holes.filter(h => (h.s||0) === state.curSeries).length;
  telechargeRapport(doc, tireurs[curTireur].nom, nS ? Math.max(0, nS - nCur) : 0, msg);
};
$("bExport").onclick = () => saveFile(`seances-c50-${today()}.csv`, buildCSV(), "text/csv");
// v42 : les séances abîmées partent aussi dans la sauvegarde (champ abimees, ignoré par les versions précédentes).
$("bBackup").onclick = () => saveFile(`pointage-c50-sauvegarde-${today()}.json`, JSON.stringify({app:"pointage-c50", v:1, tireurs, sessions: store.sessions,
  ...(illisibles.length ? {abimees: illisibles} : {})}, null, 1), "application/json");
/** Liste de séances d'une sauvegarde : le fichier entier ou son champ sessions. @param {unknown} o @returns {unknown} */
const listeSauvegarde = o => Array.isArray(o) ? o : o && typeof o === "object" && "sessions" in o ? o.sessions : undefined;
$("fRestore").onchange = async () => {
  const inp = $("fRestore"), f = inp.files?.[0]; inp.value = ""; if (!f) return;
  /** @type {unknown} */ let list; try { /** @type {unknown} */ const o = JSON.parse(await f.text()); list = listeSauvegarde(o); } catch(err){ list = null; }
  const msg = $("restoreMsg");
  if (!Array.isArray(list)){ msg.className = "msg err"; msg.textContent = "Fichier non reconnu : choisis une sauvegarde .json de Pointage C50."; return; }
  /** @type {unknown} */ const o = JSON.parse(await f.text());   // déjà lu sans erreur juste au-dessus
  const r = o && typeof o === "object" ? /** @type {Record<string, unknown>} */ (o) : {};
  // les tireurs et armes d'une sauvegarde (v42 : vérifiés par tireursLus ; un clic écrit en texte, « 0,1 », est repris)
  const lusT = Array.isArray(r.tireurs) ? r.tireurs : [];
  // v60 (audit de sécurité du 28/12) : le premier tireur d'une sauvegarde est pris pour le propriétaire du téléphone. Restaurer
  // la sauvegarde d'un camarade rangeait ses armes et ses séances à ton nom : on demande avant, « Annuler » ne change rien.
  // Le propriétaire d'une sauvegarde est son premier tireur lisible (une entrée vide ou sans nom devant ne doit pas cacher la question).
  // Son nom, écrit par un tiers, est montré sans saut de ligne ni caractère de contrôle et coupé à 40 caractères : il ne peut pas
  // réécrire le texte de la question.
  const rangProprio = lusT.findIndex(x => tireursLus([x]).length > 0), premier = tireursLus(lusT.slice(rangProprio, rangProprio + 1))[0];
  const nomVu = premier ? premier.nom.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029«»"]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) : "";
  // Pas de question quand c'est sûrement ta propre sauvegarde : téléphone neuf (tireur « Moi » par défaut, aucune séance), ou
  // sauvegarde qui contient l'une de tes séances déjà sur le téléphone (même identifiant, sans champ tireur des deux côtés :
  // une seconde restauration sur un téléphone resté « Moi »). Un camarade n'a jamais tes identifiants.
  const tesIds = new Set(store.sessions.filter(x => !x.tireur).map(x => String(x.id)));
  const laTienne = (ownerName() === "Moi" && !store.sessions.length)
    || list.some(x => !!x && typeof x === "object" && !(/** @type {Record<string, unknown>} */ (x)).tireur && tesIds.has(String((/** @type {Record<string, unknown>} */ (x)).id)));
  if (premier && !laTienne && premier.nom.trim().toLowerCase() !== ownerName().trim().toLowerCase()
    && !confirm(`Cette sauvegarde est celle d'un autre tireur : « ${nomVu} ». Le tireur de ce téléphone est « ${ownerName()} ». `
      + `« Restaurer » rangerait ses séances et ses armes à ton nom.\n\nSi c'est celle d'un autre tireur, touche « Annuler » puis « Importer un tireur ». `
      + `Si c'est la tienne (nom changé, nouveau téléphone), touche « OK ».`)){
    msg.className = "msg"; msg.textContent = `Rien n'a été restauré. Pour les séances de ${nomVu}, utilise « Importer un tireur ».`; return;
  }
  lusT.forEach((t0, rang) => { const t = tireursLus([t0])[0]; if (!t) return;
    const cur = tireurs.find(x => x.nom === t.nom) || (rang === rangProprio ? tireurs[0] : null);   // son propriétaire = le tien
    if (cur){ for (const a of t.armes){ const b = cur.armes.find(b => b.arme === a.arme && b.cal === a.cal);
      if (!b){ cur.armes.push(a); continue; }
      // v57 : un téléphone neuf a déjà le X-Five dans sa liste par défaut, sans date ni clic : on reprend ceux de la sauvegarde
      if (a.hausse && !b.hausse) b.hausse = a.hausse;
      if (!(Number(b.click) > 0) && a.click != null && Number(a.click) > 0){ b.click = a.click; if (a.unit) b.unit = a.unit; } } }
    else tireurs.push({nom: t.nom, armes: t.armes}); });
  if (lusT.length){ saveTireurs(); renderTireurs(); }
  // séances abîmées d'une sauvegarde v42 : reprises à part, sans doublon
  const deja = new Set(illisibles.map(x => JSON.stringify(x)));
  const abimees = Array.isArray(r.abimees) ? r.abimees.filter(x => !deja.has(JSON.stringify(x))) : [];
  illisibles.push(...abimees);
  const have = new Set(store.sessions.map(s=>s.id)); let added = 0;
  for (const raw0 of list){
    const raw = nettoieSeance(raw0); if (!raw) continue;
    const id = String(raw.id || ("r" + String(raw.createdAt||Date.now()) + Math.random().toString(36).slice(2,6))).replace(/[^A-Za-z0-9_\-.~:@+]/g, "_");
    if (have.has(id)) continue;
    const doc = {...raw}; delete doc.id;
    try {
      if (store.kind === "db") await store.db.collection("seances").doc(id).set(doc);
      else store.sessions.push({...doc, id});
      have.add(id); added++;
    } catch(err){ break; }
  }
  let ecrit = true; if (store.kind !== "db"){ ecrit = persistSessions(); renderHistory(); }
  msg.className = "msg ok"; msg.textContent = `${added} séance${added>1?"s":""} ajoutée${added>1?"s":""} (les séances déjà présentes sont ignorées).${abimees.length ? ` ${abimees.length} séance${abimees.length>1?"s":""} abîmée${abimees.length>1?"s":""} reprise${abimees.length>1?"s":""} à part.` : ""}${ecrit ? "" : " ⚠ Stockage refusé : non gardé après fermeture."}`;
};

// Import des séances d'un autre tireur, depuis sa propre sauvegarde .json. Elles reçoivent son nom (champ tireur)
// et un identifiant préfixé : elles ne se mélangent pas aux tiennes, et un second import du même fichier est ignoré.
/** @type {import("./donnees.js").SeanceVerifiee[] | null} */ let pendingImport = null;
/** @param {string} t */
const slug = t => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "tireur";
$("fImportT").onchange = async () => {
  const inp = $("fImportT"), f = inp.files?.[0]; inp.value = ""; if (!f) return;
  /** @type {unknown} */ let lu; try { /** @type {unknown} */ const o = JSON.parse(await f.text()); lu = listeSauvegarde(o); } catch(err){ lu = null; }
  const msg = $("restoreMsg"); msg.className = "msg"; msg.textContent = "";
  const list = Array.isArray(lu) ? lu.map(x => nettoieSeance(x)).filter(r => r != null) : null;
  if (!list || !list.length){ msg.className = "msg err"; msg.textContent = "Fichier non reconnu : choisis la sauvegarde .json Pointage C50 de ce tireur."; return; }
  const noms = [...new Set(list.flatMap(r => r.tireur ? [r.tireur] : []))];
  pendingImport = list;
  $("importInfo").textContent = `${list.length} séance${list.length>1?"s":""} trouvée${list.length>1?"s":""} (${[...new Set(list.map(r=>r.arme))].join(", ")}). À quel nom les ranger ?`;
  $("fImpNom").value = noms.length === 1 ? noms[0] : ""; $("importBox").hidden = false; $("fImpNom").focus();
};
$("bImpNo").onclick = () => { pendingImport = null; $("importBox").hidden = true; };
$("bImpOk").onclick = async () => {
  const nom = $("fImpNom").value.trim().replace(/\s+/g, " "), msg = $("restoreMsg");
  if (!pendingImport) return;
  if (!nom){ $("fImpNom").focus(); return; }
  if (nom.toLowerCase() === ownerName().toLowerCase()){ msg.className = "msg err"; msg.textContent = `« ${nom} » est le tireur de ce téléphone : pour tes propres séances, utilise « Restaurer ».`; return; }
  let t = tireurs.find(x => x.nom.toLowerCase() === nom.toLowerCase());
  if (!t){ t = {nom, armes: []}; tireurs.push(t); }
  // ses armes, d'après ses séances : arme + calibre (retrouvé dans la liste des calibres)
  for (const r of pendingImport){ const opt = [...$("fCal").options].find(o => (o.textContent ?? "").split(" · ")[0] === r.calibre) || [...$("fCal").options].find(o => parseFloat(o.value) === r.caliberMm);
    if (r.arme && opt && !t.armes.some(a => a.arme === r.arme && a.cal === opt.value)) t.armes.push({arme: r.arme, cal: opt.value, dist: r.distanceM || 25, click: r.clickVal || null, unit: r.clickUnit || "mrad"}); }
  saveTireurs();
  const have = new Set(store.sessions.map(x => x.id)); let added = 0, skipped = 0;
  for (const raw of pendingImport){
    const id = ("t-" + slug(t.nom) + "-" + String(raw.id || raw.createdAt || raw.date)).replace(/[^A-Za-z0-9_\-.~:@+]/g, "_");
    if (have.has(id)){ skipped++; continue; }
    // ses propres séances n'ont pas de champ tireur : elles prennent son nom ; un tiers déjà nommé chez lui garde le sien,
    // sauf s'il porte ton nom (il serait confondu avec toi)
    const doc = {...raw}; delete doc.id; doc.tireur = raw.tireur && raw.tireur.toLowerCase() !== ownerName().toLowerCase() ? raw.tireur : t.nom;
    try {
      if (store.kind === "db") await store.db.collection("seances").doc(id).set(doc);
      else store.sessions.push({...doc, id});
      have.add(id); added++;
    } catch(err){ break; }
  }
  const ecrit = store.kind === "db" || persistSessions();
  pendingImport = null; $("importBox").hidden = true; renderTireurs(); renderHistory(); $("hTireur").value = t.nom; renderHistory();
  msg.className = "msg ok"; msg.textContent = `${added} séance${added>1?"s":""} de ${t.nom} ajoutée${added>1?"s":""}${skipped?` (${skipped} déjà présente${skipped>1?"s":""}, ignorée${skipped>1?"s":""})`:""}. Tes séances ne sont pas modifiées.${ecrit ? "" : " ⚠ Stockage refusé : non gardé après fermeture."}`;
};

export { apresEnregistrer, armeCourante, seanceCourante, versionAppli, nouvelleSeance, armeLabel, curTireur, initStore, loadSettings, markPreset, renderHistory, saveSettings, saveTireurs, tireurs, today };
