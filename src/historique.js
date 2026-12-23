// Pointage C50 : module « historique ». Code sorti tel quel de index.html en v38 (modules natifs, sans compilation).
import { $, $dyn, MOA_PER_MRAD, R_BLACK, R_X, ZONE_W, calMm, fmt, ls, sgn, state } from "./commun.js";
import { analyzeFliers, computeStats, sigmaCI, toPts } from "./score.js";
import { serColor } from "./detection.js";
import { currentShots, lot, lotShow, occupe, refresh, renderSeries } from "./interface.js";
import { esc, nettoieSeance } from "./donnees.js";

// ---------- tireurs et armes ----------
// c50_tireurs : [{nom, armes:[{arme, cal, dist, click?, unit?}]}] (click/unit depuis la v16 : valeur d'un clic de ses organes de visée). Le premier est le propriétaire du téléphone : ses séances n'ont
// pas de champ « tireur » (celles d'avant la v15 non plus), elles suivent son nom même s'il le renomme.
// Les séances des autres tireurs portent s.tireur = leur nom.
const PRESETS = {
  p320: {arme:"P320 X-Five Legion", cal:"9.0", dist:25, click:"", unit:"mrad"},
  wm:   {arme:"Bergara Wilderness Thumbhole", cal:"7.82", dist:100, click:"", unit:"mrad"},
  blk:  {arme:"Daniel Defense DDM4 300S", cal:"7.82|blk", dist:50, click:"", unit:"mrad"}
};
let tireurs = ls.get("c50_tireurs", null);
if (!Array.isArray(tireurs) || !tireurs.length || !tireurs.every(t => t && typeof t.nom === "string" && Array.isArray(t.armes)))
  tireurs = [{nom:"Moi", armes: Object.values(PRESETS).map(p => ({arme:p.arme, cal:p.cal, dist:p.dist}))}];
let curTireur = 0;                                    // index dans tireurs
const saveTireurs = () => ls.set("c50_tireurs", tireurs);
const ownerName = () => tireurs[0].nom;
const tireurOf = s => (s && s.tireur) || ownerName();
const calLabel = v => { const o = [...$("fCal").options].find(o => o.value === v); return o ? o.textContent.split(" · ")[0] : v; };
function renderTireurs(){
  $("fTireur").innerHTML = tireurs.map((t,i) => `<option value="${i}">${esc(t.nom)}${i===0?" (ce téléphone)":""}</option>`).join("") + `<option value="new">＋ Nouveau tireur…</option>`;
  $("fTireur").value = String(curTireur);
  renderPresets();
}
function renderPresets(){
  const t = tireurs[curTireur];
  $("presets").innerHTML = t.armes.map((a,i) => `<span class="chip" role="button" tabindex="0" data-i="${i}"><span class="chiplbl">${esc(armeLabel(a))}</span><b class="chipx" data-x="${i}" title="Retirer cette arme" aria-label="Retirer">×</b></span>`).join("")
    + `<button class="chip" id="bArmeAdd" title="Garde l'arme, le calibre et la distance saisis ci-dessous dans la liste de ce tireur">＋ Ajouter cette arme</button>`;
  $("presets").querySelectorAll(".chip[data-i]").forEach(c => c.onclick = e => {
    if (e.target.dataset.x != null){ const a = t.armes[+e.target.dataset.x];
      if (confirm(`Retirer « ${a.arme} » de la liste de ${t.nom} ? Les séances déjà enregistrées ne changent pas.`)){ t.armes.splice(+e.target.dataset.x, 1); saveTireurs(); renderPresets(); }
      return; }
    applyArme(t.armes[+c.dataset.i]);
    saveSettings(); markPreset(); refresh();
  });
  $("bArmeAdd").onclick = () => { const arme = $("fArme").value.trim(); if (!arme){ $("fArme").focus(); return; }
    const a = {arme, cal: $("fCal").value, dist: +$("fDist").value || 25, click: +$("fClick").value || null, unit: $("fUnit").value}, k = t.armes.findIndex(x => x.arme === arme && x.cal === a.cal);
    if (k >= 0) t.armes[k] = a; else t.armes.push(a); saveTireurs(); renderPresets(); };
  markPreset();
}
const armeLabel = a => `${a.arme} · ${calLabel(a.cal)}${fmtClick(a)}`;
const fmtClick = a => a.click ? ` · ${String(a.click).replace(".", ",")} ${a.unit === "moa" ? "MOA" : "mrad"}/clic` : "";
function applyArme(a){ $("fArme").value = a.arme; $("fCal").value = a.cal; if (a.dist) $("fDist").value = a.dist;
  $("fClick").value = a.click || ""; $("fUnit").value = a.unit || "mrad"; }
const armeCourante = () => tireurs[curTireur].armes.find(a => a.arme === $("fArme").value.trim() && a.cal === $("fCal").value);
function markPreset(){ const t = tireurs[curTireur]; document.querySelectorAll("#presets .chip[data-i]").forEach(b => { const a = t.armes[+b.dataset.i]; b.setAttribute("aria-pressed", a.arme === $("fArme").value && a.cal === $("fCal").value); }); }
function selectTireur(i){
  curTireur = Math.max(0, Math.min(tireurs.length-1, i)); const a = tireurs[curTireur].armes[0];
  if (a) applyArme(a);
  saveSettings(); renderTireurs(); refresh();
}
let tirEditMode = null;                               // "new" ou "ren"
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
async function renameSessionsTireur(old, nom){
  for (const s of store.sessions.filter(x => x.tireur === old)){
    if (store.kind === "db"){ const doc = {...s, tireur: nom}; delete doc.id; try { await store.db.collection("seances").doc(s.id).set(doc); } catch(e){} }
    else s.tireur = nom;
  }
  if (store.kind !== "db") persistSessions();
}
function saveSettings(){ ls.set("c50_settings", {mun:$("fMun").value, pos:$("fPos").value, hand:$("fHand").value, arme:$("fArme").value, cal:$("fCal").value, dist:$("fDist").value, click:$("fClick").value, unit:$("fUnit").value, tireur: tireurs[curTireur].nom}); }
function loadSettings(){
  const s = ls.get("c50_settings", PRESETS.p320);
  $("fHand").value = s.hand||"droitier"; $("fMun").value = s.mun||""; if (s.pos) $("fPos").value = s.pos; $("fArme").value = s.arme||""; $("fCal").value = s.cal||"9.0"; $("fDist").value = s.dist||25; $("fClick").value = s.click||""; $("fUnit").value = s.unit||"mrad";
  const k = tireurs.findIndex(t => t.nom === s.tireur); curTireur = k >= 0 ? k : 0;
  const a = armeCourante();
  if (a && a.click === undefined){ a.click = +s.click || null; a.unit = s.unit || "mrad"; saveTireurs(); }   // reprise de la valeur globale d'avant la v16
  else if (a){ $("fClick").value = a.click || ""; $("fUnit").value = a.unit || "mrad"; }
  renderTireurs();
}
const today = () => { const d = new Date(); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); };

// ---------- historique ----------
let store = {kind:"pending", sessions:[]};
let syncBase = "", syncWarn = false;   // v36 : texte normal de la ligne d'état (garde le numéro de version quand un avertissement le remplace)
function setSync(kind, txt){ const el=$("sync"); el.className = "sync " + kind; $("syncTxt").textContent = txt; }
async function initStore(){
  let db = null;
  try { if (window.claude && typeof window.claude.use === "function") db = await window.claude.use("db"); } catch(e){ db = null; }
  if (db){
    store = {kind:"db", db, sessions:[]};
    setSync("ok", "Historique synchronisé");
    db.collection("seances").onSnapshot(snap => {
      store.sessions = snap.docs.filter(d=>d.exists).map(d => ({id:d.id, ...d.data()}));
      renderHistory();
    }, err => { setSync("local", "Synchro interrompue"); });
  } else {
    store = {kind:"local", sessions: ls.get("c50_seances", [])};
    syncBase = window.claude ? "Historique local (cet appareil)" : "Données enregistrées sur cet appareil · v40";
    setSync("local", syncBase);
    renderHistory();
  }
}
// v36 : écrit l'historique ; si le navigateur refuse (stockage plein, désactivé, nettoyé), le dit au lieu de répondre « enregistré ».
// L'avertissement garde le numéro de version de la ligne d'état.
function persistSessions(){
  if (store.kind === "db") return true;
  if (ls.set("c50_seances", store.sessions)){ if (syncWarn){ syncWarn = false; setSync("local", syncBase); } return true; }   // l'écriture réussit de nouveau : l'avertissement disparaît
  const v = (syncBase.match(/v\d+/) || [""])[0]; syncWarn = true;
  setSync("local", "⚠ Stockage refusé : rien n'est gardé après fermeture, fais une sauvegarde .json" + (v ? " · " + v : "")); return false; }
async function saveSession(){
  if (occupe()) return;
  if (lot && lot.k !== lot.items.length - 1) await lotShow(lot.items.length - 1);   // revue d'un lot : tous les impacts
  const cal_mm = calMm(), dist = +$("fDist").value, shots = currentShots();
  if (!shots.length) return;
  const calLabel = $("fCal").selectedOptions[0].textContent.split(" · ")[0];
  const doc = {
    v:1, date: $("fDate").value || today(), createdAt: Date.now(),
    arme: $("fArme").value.trim() || "Sans nom", calibre: calLabel, caliberMm: cal_mm, distanceM: dist,
    clickVal: +$("fClick").value || null, clickUnit: $("fUnit").value, note: $("fNote").value.trim(),
    mun: $("fMun").value.trim(), pos: $("fPos").value, v0: +$("fV0").value || null, vsd: +$("fVsd").value || null,
    // v28 : une dernière série sans impact compte aussi, pour que le tableau des séries reste juste
    series: state.holes.reduce((m,h)=>Math.max(m,(h.s||0)+1), state.sample ? 1 : (state.curSeries||0) + 1),
    ...(curTireur > 0 ? {tireur: tireurs[curTireur].nom} : {}),
    shots: shots.map((p,i) => { const h = state.holes[i], a = [Math.round(p.x*10)/10, Math.round(p.y*10)/10, h.s||0]; if (h.o != null) a.push(h.o); return a; })
  };
  const msg = $("saveMsg"); msg.className = "msg"; msg.textContent = "Enregistrement…";
  try {
    if (store.kind === "db"){
      const id = doc.date.replace(/-/g,"") + "-" + Math.random().toString(36).slice(2,8);
      await store.db.collection("seances").doc(id).set(doc);
    } else {
      doc.id = "l" + doc.createdAt; store.sessions.push(doc);
      if (!persistSessions()){ store.sessions.pop(); throw {code: "stockage"}; }
      renderHistory();
    }
    msg.className = "msg ok"; msg.textContent = `Séance enregistrée${curTireur > 0 ? " pour " + tireurs[curTireur].nom : ""} : ${shots.length} impacts, ${computeStats(toPts(doc.shots), cal_mm, dist).total} points.`;
    $("fNote").value = "";
  } catch(e){
    msg.className = "msg err";
    msg.textContent = e && e.code === "stockage" ? "Le navigateur refuse d'écrire : séance non enregistrée. Fais une sauvegarde .json, puis libère de la place." : e && e.code === "quota_exceeded" ? "Historique plein : supprime d'anciennes séances puis réessaie." : "Échec de l'enregistrement. Vérifie ta connexion et réessaie.";
  }
}
$("bSave").onclick = saveSession;

function sessionStats(s){ const st = computeStats(toPts(s.shots), s.caliberMm, s.distanceM); st.s = s; return st; }
let selectedId = null, confirmDel = false, editInfo = false, delSerie = null;   // delSerie : série dont on confirme la suppression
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
  const noms = [...new Set([...tireurs.map(t=>t.nom), ...store.sessions.map(tireurOf)])];
  fillSelect($("hTireur"), noms, "Tous");
  const plusieurs = new Set(store.sessions.map(tireurOf)).size > 1;
  const armes = [...new Set(store.sessions.map(s=>s.arme))].sort();
  const dists = [...new Set(store.sessions.map(s=>s.distanceM))].sort((a,b)=>a-b).map(String);
  fillSelect($("hArme"), armes, "Toutes"); fillSelect($("hDist"), dists, "Toutes");
  const muns = [...new Set(store.sessions.map(s=>s.mun||"").filter(Boolean))].sort();
  fillSelect($("hMun"), muns, "Toutes");
  $("munList").innerHTML = muns.map(m=>`<option value="${esc(m)}">`).join("");
  $("armeList").innerHTML = [...new Set([...armes, ...tireurs.flatMap(t=>t.armes.map(a=>a.arme))])].map(a=>`<option value="${esc(a)}">`).join("");
  const list = filtered().map(sessionStats);
  // résumé
  const tot = list.reduce((a,s)=>a+s.n,0);
  const avgSdr = mean(list.filter(s=>s.sdr!=null).map(s=>s.sdr));
  const avgAvg = mean(list.filter(s=>s.n).map(s=>s.avg));
  const best = list.filter(s=>s.sdr!=null).reduce((b,s)=> !b||s.sdr<b.sdr ? s : b, null);
  $("hsum").innerHTML = `
    <div><span>Séances</span><strong>${list.length}</strong></div>
    <div><span>Coups tirés</span><strong>${tot}</strong></div>
    <div><span>Moy./coup</span><strong>${avgAvg==null?"–":fmt(avgAvg,2)}</strong></div>
    <div><span>Meilleur <i class="sg">σ</i>R</span><strong>${best?fmt(best.sdr,1)+" mm":"–"}</strong></div>`;
  drawChart(list);
  renderCompare(list);
  $("histBody").innerHTML = list.slice().reverse().map(st => { const s = st.s;
    return `<tr data-id="${esc(s.id)}" aria-selected="${s.id===selectedId}"><td>${esc(fmtDate(s.date))}</td><td>${plusieurs && !$("hTireur").value ? `<b>${esc(tireurOf(s))}</b> · ` : ""}${esc(s.arme)}</td><td>${esc(s.mun||"–")}</td><td>${esc(s.distanceM)} m</td><td>${st.n}</td><td>${st.total}</td><td>${st.n?fmt(st.avg,2):"–"}</td><td>${fmt(st.sdx,1)}</td><td>${fmt(st.sdy,1)}</td><td>${fmt(st.sdr,1)}</td><td>${fmt(st.toMoa(st.sdr),2)}</td><td>${fmt(st.off,1)}</td><td>${(()=>{const f=analyzeFliers(toPts(s.shots), s.caliberMm, s.distanceM, $("fHand").value); return f?f.fliers.length:"–";})()}</td></tr>`;
  }).join("") || `<tr><td colspan="13" class="empty" style="font-family:var(--body)">Aucune séance enregistrée pour ce filtre. Analyse une cible puis « Enregistrer dans l'historique ».</td></tr>`;
  document.querySelectorAll("#histBody tr[data-id]").forEach(tr => tr.onclick = () => { selectedId = selectedId===tr.dataset.id ? null : tr.dataset.id; confirmDel=false; delSerie=null; editInfo=false; renderHistory(); });
  renderDetail();
}
// comparaison des munitions : écart-type radial mis en commun, en MOA pour mélanger les distances
// Comparaison des munitions : seulement entre séances d'une même arme et d'un même tireur. Comparer une carabine en
// appui à un pistolet tenu à la main, ou deux tireurs entre eux, mesurerait l'arme ou le tireur, pas la munition.
function pooledByMun(list){
  const g = new Map();
  list.forEach(st => { const s = st.s, k = s.mun || "(non renseignée)"; if (st.n < 2 || !(s.distanceM > 0)) return;
    const f = 1/s.distanceM*MOA_PER_MRAD, e = g.get(k) || {mun:k, sessions:0, n:0, ssx:0, ssy:0, df:0, pts:0};
    e.sessions++; e.n += st.n; e.pts += st.total; e.df += st.n-1; e.ssx += (st.n-1)*(st.sdx*f)**2; e.ssy += (st.n-1)*(st.sdy*f)**2; g.set(k, e); });
  return [...g.values()].map(e => { const sd = Math.sqrt(e.ssx/e.df + e.ssy/e.df); return {...e, sd, ci: sigmaCI(sd, 2*e.df), avg: e.pts/e.n}; }).sort((a,b)=>a.sd-b.sd);
}
function compareGroups(list){
  const g = new Map();
  list.forEach(st => { const arme = (st.s.arme || "").trim() || "(arme non renseignée)", k = tireurOf(st.s) + "\u0001" + arme;
    if (!g.has(k)) g.set(k, {tireur: tireurOf(st.s), arme, list: []}); g.get(k).list.push(st); });
  return [...g.values()].map(x => ({...x, rows: pooledByMun(x.list)})).filter(x => x.rows.length >= 2);
}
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
const mean = a => a.length ? a.reduce((x,y)=>x+y,0)/a.length : null;
const fmtDate = d => { const [y,m,j] = String(d).split("-"); return j ? `${j}/${m}/${y}` : d; };
["hTireur","hArme","hDist","hMun","hMetric"].forEach(id => $(id).addEventListener("change", () => { ls.set("c50_hmetric", $("hMetric").value); renderHistory(); }));

const METRICS = {
  sdr:    {get:s=>s.sdr, ci:s=>s.sdrCI, unit:"mm", d:1, roll:"mm"},
  sdrMoa: {get:s=>s.toMoa(s.sdr), ci:s=>s.sdrCI && [s.toMoa(s.sdrCI[0]), s.toMoa(s.sdrCI[1])], unit:"MOA", d:2, roll:"moa"},
  avg:    {get:s=>s.n?s.avg:null, unit:"pts", d:2},
  off:    {get:s=>s.n?s.off:null, unit:"mm", d:1},
  es:     {get:s=>s.es, unit:"mm", d:1}
};
function niceTicks(lo, hi, n=4){
  if (lo===hi){ lo -= 1; hi += 1; }
  const step0 = (hi-lo)/n, mag = 10**Math.floor(Math.log10(step0)), f = step0/mag;
  const step = (f<1.5?1:f<3?2:f<7?5:10)*mag, a = Math.floor(lo/step)*step, b = Math.ceil(hi/step)*step, t=[];
  for (let v=a; v<=b+step/2; v+=step) t.push(+v.toFixed(10)); return t;
}
// Moyenne glissante de l'écart-type radial sur les ROLL_N dernières séances : écart-type mis en commun sur tous
// leurs coups (une séance de 30 coups pèse plus qu'une de 15), pas moyenne des écart-types. Un cumul depuis la
// première séance devenait inerte et cachait les progrès. Seulement pour un même tireur et une même arme ; en mm,
// en plus, pour une même distance : sinon la courbe monterait dès qu'une séance à 25 m arrive.
const ROLL_N = 3;
function rollingSd(pts, unit){
  return pts.map((p,i) => { let ss=0, df=0;
    pts.slice(Math.max(0, i-ROLL_N+1), i+1).forEach(q => { const st = q.s, f = unit==="moa" ? st.toMoa(1) : 1;
      ss += (st.n-1)*((st.sdx*f)**2 + (st.sdy*f)**2); df += st.n-1; });
    return df ? Math.sqrt(ss/df) : null; });
}
function drawChart(list){
  const svg = $("chart"), m = METRICS[$("hMetric").value], note = $("chartNote");
  const pts = list.map(s => ({v:m.get(s), ci: m.ci ? m.ci(s) : null, s})).filter(p => p.v!=null && isFinite(p.v));
  const W=720, H=240, L=48, R=16, T=14, B=34;
  note.hidden = true;
  let roll = null;
  if (m.roll && pts.length >= 2){
    const uniq = f => new Set(pts.map(p => f(p.s.s))).size === 1;
    if (!uniq(tireurOf) || !uniq(s => s.arme)) { note.hidden = false; note.textContent = "Choisis un tireur et une arme pour voir la moyenne glissante des 3 dernières séances."; }
    else if (m.roll === "mm" && !uniq(s => s.distanceM)) { note.hidden = false; note.textContent = "En mm, la moyenne glissante ne compare qu'une même distance : choisis une distance, ou passe la courbe en MOA."; }
    else { roll = rollingSd(pts, m.roll); note.hidden = false; note.innerHTML = `Pointillé : écart-type radial mis en commun sur les ${ROLL_N} dernières séances (tous leurs coups). Il suit ton niveau du moment ; une baisse d'une séance à l'autre peut rester dans le bruit.`; }
  }
  if (pts.length < 2){
    svg.innerHTML = `<text x="${W/2}" y="${H/2}" text-anchor="middle" fill="var(--muted)" font-size="14" font-family="IBM Plex Sans, sans-serif">${pts.length?"Encore une séance pour tracer l'évolution.":"Les séances enregistrées apparaîtront ici."}</text>`;
    return;
  }
  const vals = pts.flatMap(p => p.ci ? [p.v, p.ci[0], p.ci[1]] : [p.v]).concat(roll ? roll.filter(v => v!=null) : []), ticks = niceTicks(Math.min(...vals), Math.max(...vals));
  const y0 = ticks[0], y1 = ticks[ticks.length-1];
  const X = i => L + (W-L-R) * (pts.length===1 ? .5 : i/(pts.length-1));
  const Y = v => T + (H-T-B) * (1 - (v-y0)/(y1-y0));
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
  hit.onpointermove = e => {
    const r = svg.getBoundingClientRect(), sx = (e.clientX - r.left) * W / r.width;
    let bi=0, bd=1e9; pts.forEach((p,i)=>{ const d=Math.abs(X(i)-sx); if(d<bd){bd=d;bi=i;} });
    const p = pts[bi], px = X(bi)*r.width/W, py = Y(p.v)*r.height/H;
    xh.setAttribute("x1", X(bi)); xh.setAttribute("x2", X(bi)); xh.setAttribute("visibility","visible");
    tip.hidden = false; tip.style.left = "0px"; tip.style.top = (py+12)+"px";
    tip.textContent = `${fmtDate(p.s.s.date)} · ${p.s.s.arme}${p.s.s.mun?" · "+p.s.s.mun:""} ${p.s.s.distanceM} m · ${fmt(p.v,m.d)} ${m.unit}${p.ci?` (${fmt(p.ci[0],m.d)}–${fmt(p.ci[1],m.d)})`:""}${roll?` · moy. ${Math.min(bi+1, ROLL_N)} dernières : ${fmt(roll[bi],m.d)} ${m.unit}`:""}`;
    // bulle centrée au-dessus du point, gardée dans le cadre (sur téléphone, le texte passe à la ligne)
    const ox = r.left - wrap.getBoundingClientRect().left, tw = tip.offsetWidth;
    tip.style.left = Math.max(4, Math.min(wrap.clientWidth - tw - 4, ox + px - tw/2)) + "px";
  };
  hit.onpointerleave = () => { tip.hidden = true; xh.setAttribute("visibility","hidden"); };
}

function plotSVG(st){
  const s = st.s, cal = s.caliberMm, shots = toPts(s.shots);
  const ext = Math.max(40, ...shots.map(p=>Math.max(Math.abs(p.x),Math.abs(p.y))+cal)) * 1.1;
  const vb = `${-ext} ${-ext} ${2*ext} ${2*ext}`, sw = ext/150;
  let h = `<svg viewBox="${vb}" role="img" aria-label="Carte des impacts"><rect x="${-ext}" y="${-ext}" width="${2*ext}" height="${2*ext}" fill="#E3D8C0"/>`;
  h += `<circle cx="0" cy="0" r="${R_BLACK}" fill="#1b1b1b"/>`;
  for (let k=1;k<=10;k++){ const R=(11-k)*ZONE_W; if (R>ext*1.5) continue; h += `<circle cx="0" cy="0" r="${R}" fill="none" stroke="${R<=R_BLACK?"#cfc6b2":"#1b1b1b"}" stroke-width="${sw}"/>`; }
  h += `<circle cx="0" cy="0" r="${R_X}" fill="none" stroke="#cfc6b2" stroke-width="${sw*0.7}"/>`;
  shots.forEach((p,i) => { const c = serColor(s.shots[i][2]||0); h += `<circle cx="${p.x}" cy="${-p.y}" r="${cal/2}" fill="${c}55" stroke="${c}" stroke-width="${sw*1.5}"/>`; });
  const fa = analyzeFliers(shots, cal, s.distanceM, "droitier");
  if (fa) fa.fliers.forEach(f => { const p = shots[f.i]; h += `<line x1="${fa.core.mx}" y1="${-fa.core.my}" x2="${p.x}" y2="${-p.y}" stroke="#E5484D" stroke-width="${sw*1.5}"/><circle cx="${p.x}" cy="${-p.y}" r="${cal/2+1.5}" fill="none" stroke="#E5484D" stroke-width="${sw*2.5}"/>`; });
  if (st.n>=2) h += `<ellipse cx="${st.mx}" cy="${-st.my}" rx="${st.sdx}" ry="${st.sdy}" fill="none" stroke="#FF6B2C" stroke-width="${sw*1.5}" stroke-dasharray="${sw*4} ${sw*3}"/>`;
  if (st.n) h += `<path d="M${st.mx-ext/25},${-st.my}h${ext/12.5}M${st.mx},${-st.my-ext/25}v${ext/12.5}" stroke="#FF6B2C" stroke-width="${sw*2.2}"/>`;
  return h + `</svg>`;
}
function renderDetail(){
  const box = $("detail"), s = store.sessions.find(x=>x.id===selectedId);
  if (!s){ box.innerHTML = ""; return; }
  const st = sessionStats(s);
  box.innerHTML = `<div class="detail"><div>${plotSVG(st)}</div><div>
    <h2 style="font-family:var(--display);font-weight:600;font-size:20px;margin:0 0 4px;text-transform:uppercase;letter-spacing:.04em">${esc(fmtDate(s.date))} · ${esc(s.arme)} · ${esc(s.distanceM)} m</h2>
    <p class="muted" style="margin:0 0 4px">Tireur : <b>${esc(tireurOf(s))}</b></p>
    <p class="muted" style="margin:0 0 10px">${esc(s.calibre||"")}${s.mun?` · ${esc(s.mun)}`:""}${s.pos?` · ${esc(s.pos)}`:""} · ${st.n} coups · ${st.total} pts (${fmt(st.dec,1)}) · ${st.x} X${s.v0?` · ${fmt(s.v0,0)} m/s${s.vsd?` (σ ${fmt(s.vsd,1)})`:""}`:""}${s.note?` · ${esc(s.note)}`:""}</p>
    <table class="disp"><thead><tr><th></th><th>mm</th><th>MOA</th><th>mrad</th></tr></thead><tbody>
    ${[["PMI H",st.mx,1],["PMI V",st.my,1],["Écart-type H",st.sdx],["Écart-type V",st.sdy],["Écart-type radial",st.sdr],["Groupement",st.es]].map(([l,v,sg])=>{const f=sg?sgn:fmt;return `<tr><td>${l}</td><td>${f(v,1)}</td><td>${f(st.toMoa(v),2)}</td><td>${f(st.toMrad(v),2)}</td></tr>`;}).join("")}
    </tbody></table>
    ${st.sdrCI?`<p class="note">Fourchette 95 % de l'écart-type radial : ${fmt(st.sdrCI[0],1)}–${fmt(st.sdrCI[1],1)} mm.</p>`:""}
    <div id="dSer" hidden style="margin-top:10px"><table class="disp"><thead><tr><th>Série</th><th>Coups</th><th>Pts</th><th>Moy.</th><th><i class="sg">σ</i>R mm</th><th>PMI x</th><th>PMI y</th></tr></thead><tbody id="dSerBody"></tbody></table><div class="msg" id="dSerMsg"></div>
      ${(s.series||1) > 1 ? `<div class="row" style="margin-top:8px">${delSerie != null
        ? `<span>Supprimer la série ${delSerie+1} (${s.shots.filter(p=>(p[2]||0)===delSerie).length} impact${s.shots.filter(p=>(p[2]||0)===delSerie).length>1?"s":""}) ? Les suivantes seront renumérotées.</span><button class="btn danger" id="bSerYes">Supprimer</button><button class="btn ghost" id="bSerNo">Garder</button>`
        : `<select id="dSerSel" aria-label="Série à supprimer">${Array.from({length: s.series}, (_, k) => `<option value="${k}">Série ${k+1}</option>`).join("")}</select><button class="btn ghost" id="bSerDel">Supprimer cette série</button>`}</div><div class="msg" id="dSerDelMsg"></div>` : ""}</div>
    ${editInfo ? `<div class="fields" style="margin-top:12px">
      <div class="field full"><label for="eTir">Tireur</label><select id="eTir">${[...new Set([...tireurs.map(t=>t.nom), tireurOf(s)])].map(v=>`<option${v===tireurOf(s)?" selected":""}>${esc(v)}</option>`).join("")}</select></div>
      <div class="field full"><label for="eMun">Munition ou recette</label><input id="eMun" list="munList" value="${esc(s.mun||"")}"></div>
      <div class="field"><label for="ePos">Position</label><select id="ePos">${[...new Set([...[...$("fPos").options].map(o=>o.value), s.pos||""])].filter(Boolean).map(v=>`<option${v===(s.pos||"")?" selected":""}>${esc(v)}</option>`).join("")}</select></div>
      <div class="field"><label for="eV0">Vitesse moy. (m/s)</label><input id="eV0" type="number" inputmode="decimal" min="0" value="${s.v0!=null?esc(s.v0):""}"></div>
      <div class="field"><label for="eVsd">Écart-type vitesse</label><input id="eVsd" type="number" inputmode="decimal" min="0" value="${s.vsd!=null?esc(s.vsd):""}"></div>
      <div class="field full"><label for="eNote">Note</label><input id="eNote" value="${esc(s.note||"")}"></div>
      <div class="row full" style="grid-column:1/-1"><button class="btn primary" id="bInfoOk">Enregistrer les modifications</button><button class="btn ghost" id="bInfoNo">Annuler</button></div>
      <div class="msg full" id="infoMsg" style="grid-column:1/-1"></div></div>` : ""}
    <div class="row" style="margin-top:12px">${editInfo ? "" : `<button class="btn" id="bInfo">Modifier les informations</button>`}${confirmDel
      ? `<span>Supprimer définitivement cette séance ?</span><button class="btn danger" id="bDelYes">Supprimer</button><button class="btn ghost" id="bDelNo">Garder</button>`
      : `<button class="btn danger" id="bDel">Supprimer la séance</button>`}</div>
  </div></div>`;
  renderSeries(toPts(s.shots), s.shots.map(p=>p[2]||0), s.caliberMm, s.distanceM, $("dSer"), $("dSerBody"), $("dSerMsg"), s.series);
  // munition, position, chronographe et note restent modifiables après l'enregistrement : une faute de saisie ne
  // demande pas de refaire la détection. Calibre, distance et impacts ne changent pas (ils fixent points et MOA).
  if ($dyn("bInfo")) $dyn("bInfo").onclick = () => { editInfo = true; confirmDel = false; renderDetail(); };
  if ($dyn("bInfoNo")) $dyn("bInfoNo").onclick = () => { editInfo = false; renderDetail(); };
  if ($dyn("bInfoOk")) $dyn("bInfoOk").onclick = async () => {
    const upd = {mun: $("eMun").value.trim(), pos: $("ePos").value, v0: +$("eV0").value || null, vsd: +$("eVsd").value || null, note: $("eNote").value.trim()};
    const tir = $("eTir").value, own = tir === ownerName();            // séance du propriétaire : pas de champ tireur
    try {
      if (store.kind === "db"){ const doc = {...s, ...upd}; delete doc.id; if (own) delete doc.tireur; else doc.tireur = tir; await store.db.collection("seances").doc(s.id).set(doc); }
      else { Object.assign(s, upd); if (own) delete s.tireur; else s.tireur = tir; persistSessions(); }
      editInfo = false; renderHistory();
    } catch(e){ const m = $dyn("infoMsg"); if (m){ m.className = "msg err full"; m.textContent = "Échec de l'enregistrement des modifications. Réessaie."; } }
  };
  // Supprimer une série (v28) : ses impacts partent, les séries suivantes reculent d'un numéro. Le format ne change pas
  // (shots [x, y, série, points?], series = nombre de séries). Sert surtout à retirer une série vide ou en double.
  if ($dyn("bSerDel")) $dyn("bSerDel").onclick = () => { delSerie = +$("dSerSel").value; confirmDel = false; renderDetail(); };
  if ($dyn("bSerNo")) $dyn("bSerNo").onclick = () => { delSerie = null; renderDetail(); };
  if ($dyn("bSerYes")) $dyn("bSerYes").onclick = async () => {
    const k = delSerie, shots = s.shots.filter(p => (p[2]||0) !== k).map(p => { const q = p.slice(); if ((q[2]||0) > k) q[2]--; return q; });
    const upd = {shots, series: Math.max(1, (s.series||1) - 1)};
    if (!shots.length){ delSerie = null; renderDetail(); const m = $("dSerDelMsg"); m.className = "msg err"; m.textContent = "C'est la seule série avec des impacts : supprime plutôt la séance."; return; }
    try {
      if (store.kind === "db"){ const doc = {...s, ...upd}; delete doc.id; await store.db.collection("seances").doc(s.id).set(doc); }
      else { Object.assign(s, upd); persistSessions(); }
      delSerie = null; renderHistory();
    } catch(e){ delSerie = null; renderDetail(); const m = $dyn("dSerDelMsg"); if (m){ m.className = "msg err"; m.textContent = "Échec de la suppression. Réessaie."; } }
  };
  if ($dyn("bDel")) $dyn("bDel").onclick = () => { confirmDel = true; delSerie = null; renderDetail(); };
  if ($dyn("bDelNo")) $dyn("bDelNo").onclick = () => { confirmDel = false; renderDetail(); };
  if ($dyn("bDelYes")) $dyn("bDelYes").onclick = async () => {
    try {
      if (store.kind === "db") await store.db.doc("seances/" + s.id).delete();
      else { store.sessions = store.sessions.filter(x=>x.id!==s.id); persistSessions(); }
      selectedId = null; confirmDel = false; editInfo = false; renderHistory();
    } catch(e){ confirmDel = false; renderDetail(); }
  };
}

function buildCSV(){
  const head = ["date","arme","munition","position","v0_ms","sd_v0_ms","calibre","distance_m","coups","points","decimal","mouches","moy_coup","pmi_x_mm","pmi_y_mm","decalage_mm","sd_h_mm","sd_v_mm","sd_radial_mm","sd_radial_moa","sd_radial_mrad","rayon_moyen_mm","groupement_mm","coups_ecartes","groupement_sans_ecartes_mm","sd_radial_sans_ecartes_mm","note","impacts_mm","tireur"];
  const n = v => v==null||!isFinite(v) ? "" : String(Math.round(v*100)/100).replace(".", ",");
  const q = v => `"${String(v??"").replace(/"/g,'""')}"`;
  const rows = filtered().map(sessionStats).map(st => { const s = st.s;
    return [s.date, q(s.arme), q(s.mun||""), q(s.pos||""), n(s.v0), n(s.vsd), q(s.calibre), s.distanceM, st.n, st.total, n(st.dec), st.x, n(st.avg), n(st.mx), n(st.my), n(st.off), n(st.sdx), n(st.sdy), n(st.sdr), n(st.toMoa(st.sdr)), n(st.toMrad(st.sdr)), n(st.mr), n(st.es), ...(()=>{const f=analyzeFliers(toPts(s.shots), s.caliberMm, s.distanceM, "droitier"); return f?[f.fliers.length, n(f.core.es), n(f.core.sdr)]:["","",""];})(), q(s.note), q(s.shots.map(p=>`${p[0]} ${p[1]} s${(p[2]||0)+1}`).join(" | ")), q(tireurOf(s))].join(";"); });
  return "﻿" + head.join(";") + "\n" + rows.join("\n");
}
// Enregistre un fichier : via Claude dans l'artifact, par un lien de téléchargement dans l'appli autonome
async function saveFile(filename, data, mime){
  if (window.claude?.use){
    let dl = null; try { dl = await window.claude.use("downloads"); } catch(e){}
    if (dl){ try { await dl.save({filename, data}); $("exportArea").hidden = true; return; } catch(e){ if (e && e.code === "declined") return; } }
  } else {
    try { const url = URL.createObjectURL(new Blob([data], {type:mime})), a = document.createElement("a");
      a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url), 4000); return; } catch(e){}
  }
  $("exportArea").hidden = false; $("exportTxt").value = data; $("exportTxt").select();
}
$("bExport").onclick = () => saveFile(`seances-c50-${today()}.csv`, buildCSV(), "text/csv");
$("bBackup").onclick = () => saveFile(`pointage-c50-sauvegarde-${today()}.json`, JSON.stringify({app:"pointage-c50", v:1, tireurs, sessions: store.sessions}, null, 1), "application/json");
$("fRestore").onchange = async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  let list; try { const o = JSON.parse(await f.text()); list = Array.isArray(o) ? o : o.sessions; } catch(err){ list = null; }
  const msg = $("restoreMsg");
  if (!Array.isArray(list)){ msg.className = "msg err"; msg.textContent = "Fichier non reconnu : choisis une sauvegarde .json de Pointage C50."; return; }
  try { const o = JSON.parse(await f.text());
    if (o && Array.isArray(o.tireurs)) for (const t of o.tireurs){ if (!t || typeof t.nom !== "string" || !Array.isArray(t.armes)) continue;
      const cur = tireurs.find(x => x.nom === t.nom) || (o.tireurs.indexOf(t) === 0 ? tireurs[0] : null);   // son propriétaire = le tien
      if (cur){ for (const a of t.armes) if (a && a.arme && !cur.armes.some(b => b.arme === a.arme && b.cal === a.cal)) cur.armes.push({arme:a.arme, cal:a.cal, dist:a.dist, click:a.click||null, unit:a.unit||"mrad"}); }
      else tireurs.push({nom: t.nom, armes: t.armes.filter(a => a && a.arme).map(a => ({arme:a.arme, cal:a.cal, dist:a.dist, click:a.click||null, unit:a.unit||"mrad"}))}); }
    saveTireurs(); renderTireurs();
  } catch(err){}
  const have = new Set(store.sessions.map(s=>s.id)); let added = 0;
  for (const raw0 of list){
    const raw = nettoieSeance(raw0); if (!raw) continue;
    const id = String(raw.id || ("r" + (raw.createdAt||Date.now()) + Math.random().toString(36).slice(2,6))).replace(/[^A-Za-z0-9_\-.~:@+]/g, "_");
    if (have.has(id)) continue;
    const doc = {...raw}; delete doc.id;
    try {
      if (store.kind === "db") await store.db.collection("seances").doc(id).set(doc);
      else store.sessions.push({...doc, id});
      have.add(id); added++;
    } catch(err){ break; }
  }
  let ecrit = true; if (store.kind !== "db"){ ecrit = persistSessions(); renderHistory(); }
  msg.className = "msg ok"; msg.textContent = `${added} séance${added>1?"s":""} ajoutée${added>1?"s":""} (les séances déjà présentes sont ignorées).${ecrit ? "" : " ⚠ Stockage refusé : non gardé après fermeture."}`;
};

// Import des séances d'un autre tireur, depuis sa propre sauvegarde .json. Elles reçoivent son nom (champ tireur)
// et un identifiant préfixé : elles ne se mélangent pas aux tiennes, et un second import du même fichier est ignoré.
let pendingImport = null;
const slug = t => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "tireur";
$("fImportT").onchange = async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  let list; try { const o = JSON.parse(await f.text()); list = Array.isArray(o) ? o : o.sessions; } catch(err){ list = null; }
  const msg = $("restoreMsg"); msg.className = "msg"; msg.textContent = "";
  list = Array.isArray(list) ? list.map(nettoieSeance).filter(Boolean) : null;
  if (!list || !list.length){ msg.className = "msg err"; msg.textContent = "Fichier non reconnu : choisis la sauvegarde .json Pointage C50 de ce tireur."; return; }
  const noms = [...new Set(list.map(r => r.tireur).filter(Boolean))];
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
  for (const r of pendingImport){ const opt = [...$("fCal").options].find(o => o.textContent.split(" · ")[0] === r.calibre) || [...$("fCal").options].find(o => parseFloat(o.value) === r.caliberMm);
    if (r.arme && opt && !t.armes.some(a => a.arme === r.arme && a.cal === opt.value)) t.armes.push({arme: r.arme, cal: opt.value, dist: r.distanceM || 25, click: r.clickVal || null, unit: r.clickUnit || "mrad"}); }
  saveTireurs();
  const have = new Set(store.sessions.map(x => x.id)); let added = 0, skipped = 0;
  for (const raw of pendingImport){
    const id = ("t-" + slug(t.nom) + "-" + String(raw.id || raw.createdAt || raw.date)).replace(/[^A-Za-z0-9_\-.~:@+]/g, "_");
    if (have.has(id)){ skipped++; continue; }
    // ses propres séances n'ont pas de champ tireur : elles prennent son nom ; un tiers déjà nommé chez lui garde le sien,
    // sauf s'il porte ton nom (il serait confondu avec toi)
    const doc = {...raw, tireur: raw.tireur && raw.tireur.toLowerCase() !== ownerName().toLowerCase() ? raw.tireur : t.nom}; delete doc.id;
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

export { armeCourante, armeLabel, curTireur, initStore, loadSettings, markPreset, renderHistory, saveSettings, saveTireurs, tireurs, today };
