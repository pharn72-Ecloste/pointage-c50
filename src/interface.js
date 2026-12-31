// @ts-check
// Pointage C50 : module « interface ». Code sorti tel quel de index.html en v38 (modules natifs, sans compilation).
import { $, R_BLACK, R_X, ZONE_W, avecDelai, calMm, clicVal, ctx2d, distM, fmt, msgErreur, nbCoups, sgn, state } from "./commun.js";
import { DOUTE_MM, analyzeFliers, computeStats, fourchette, partHausse, scoreOf, scoreShot } from "./score.js";
import { calibrate, getCal, imgToMm, mmToImg, rgbHSV } from "./calage.js";
import { detectAndMerge, detectHoles, prepareNextSeries, serColor } from "./detection.js";
import { alignToPrev, diffRefine, quartsPourRedresser, tourneCanvas } from "./series.js";
import { armeCourante, armeLabel, curTireur, markPreset, nouvelleSeance, saveSettings, saveTireurs, tireurs } from "./historique.js";
import { esc } from "./donnees.js";
import { lvCrop, lvFindOculaire } from "./longue-vue.js";
import { secondAvis } from "./avis.js";
import { chargerModele, detecterYolox } from "./second-avis.js";

// ---------- exemple synthétique ----------
/**
 * Cible de synthèse (exemple au démarrage, essais).
 * @param {{ppm?: number, dx?: number, dy?: number, rot?: number, holes?: number[][], holeC?: string}} [opt]
 * @returns {HTMLCanvasElement}
 */
function makeSample(opt={}){
  const W=1400, H=1500, ppm=opt.ppm||2.4, c=document.createElement("canvas"); c.width=W; c.height=H;
  const x=ctx2d(c, false);
  const bg=x.createLinearGradient(0,0,W,H); bg.addColorStop(0,"#5f6366"); bg.addColorStop(1,"#4a4d50");
  x.fillStyle=bg; x.fillRect(0,0,W,H);
  x.save(); x.translate(705+(opt.dx||0),760+(opt.dy||0)); x.rotate(opt.rot!=null?opt.rot:0.018); x.scale(ppm, ppm*0.955);
  x.fillStyle="#E3D8C0"; x.fillRect(-262,-262,524,524);
  x.fillStyle="#7c7f81";                             // impacts : fond gris vu à travers le carton
  const holes = opt.holes || [[2,4],[-11,9],[17,-7],[-5,-16],[9,22],[-23,-4],[28,15],[-9,31],[36,-21],[1,-3],[58,-44],[-41,63],[13,-2],[19,2]];
  x.fillStyle="#161616"; x.beginPath(); x.arc(0,0,R_BLACK,0,Math.PI*2); x.fill();
  for (let k=1;k<=10;k++){ const R=(11-k)*ZONE_W; x.beginPath(); x.arc(0,0,R,0,Math.PI*2);
    x.lineWidth=0.8; x.strokeStyle = R>R_BLACK ? "#1a1a1a" : "#cfc6b2"; if (R!==R_BLACK) x.stroke(); }
  x.beginPath(); x.arc(0,0,R_X,0,Math.PI*2); x.strokeStyle="#cfc6b2"; x.lineWidth=0.6; x.stroke();
  x.font="600 10px Arial"; x.textAlign="center"; x.textBaseline="middle";
  for (let k=1;k<=9;k++){ const p=(11-k)*ZONE_W-ZONE_W/2; x.fillStyle = p<R_BLACK ? "#d8cfbb" : "#1a1a1a";
    for (const [a,b] of [[p,0],[-p,0],[0,p],[0,-p]]) x.fillText(String(k),a,b); }
  x.fillStyle="#1a1a1a"; x.font="600 9px Arial"; x.textAlign="left"; x.fillText("C 50", -250, -250);
  for (const [hx,hy] of holes){ x.beginPath(); x.arc(hx,-hy,4.5,0,Math.PI*2); x.fillStyle=opt.holeC||"#7d8083"; x.fill();
    x.lineWidth=0.7; x.strokeStyle="rgba(150,140,125,.8)"; x.stroke(); }
  x.restore();
  const lg=x.createRadialGradient(350,300,50,700,750,1100); lg.addColorStop(0,"rgba(255,255,240,.10)"); lg.addColorStop(1,"rgba(0,0,0,.14)");
  x.fillStyle=lg; x.fillRect(0,0,W,H);
  const id=x.getImageData(0,0,W,H), d=id.data; let seed=7;
  for (let i=0;i<d.length;i+=4){ seed=(seed*16807)%2147483647; const n=(seed/2147483647-0.5)*14; d[i]+=n; d[i+1]+=n; d[i+2]+=n; }
  x.putImageData(id,0,0);
  return c;
}

// ---------- canvas / vue ----------
const cv = $("cv"), ctx = ctx2d(cv, false), stage = $("stage");
let dpr = 1;
function resize(){
  dpr = window.devicePixelRatio || 1;
  const r = stage.getBoundingClientRect();
  cv.width = Math.round(r.width*dpr); cv.height = Math.round(r.height*dpr);
  render();
}
function fit(){
  if (!state.img) return;
  const r = stage.getBoundingClientRect(), cal = getCal();
  let bx=0, by=0, bw=state.img.width, bh=state.img.height;
  if (cal){ // cadre sur la carte (±260 mm)
    const pts = [[-265,-265],[265,-265],[265,265],[-265,265]].map(([a,b])=>mmToImg(cal,a,b));
    const xs=pts.map(p=>p.x), ys=pts.map(p=>p.y);
    bx=Math.max(0,Math.min(...xs)); by=Math.max(0,Math.min(...ys));
    bw=Math.min(state.img.width,Math.max(...xs))-bx; bh=Math.min(state.img.height,Math.max(...ys))-by;
  }
  const s = Math.min(r.width/bw, r.height/bh)*0.96;
  state.cordonVu = undefined;
  state.view = {s, ox: r.width/2 - (bx+bw/2)*s, oy: r.height/2 - (by+bh/2)*s};
  render();
}
/** @param {number} f facteur @param {number} sx @param {number} sy px écran */
function zoomAt(f, sx, sy){
  const v = state.view, ns = Math.max(0.02, Math.min(40, v.s*f));
  v.ox = sx - (sx - v.ox)*ns/v.s; v.oy = sy - (sy - v.oy)*ns/v.s; v.s = ns; render();
}
/** @param {Point} p px image @returns {Point} px écran */
const toScreen = p => ({x: p.x*state.view.s + state.view.ox, y: p.y*state.view.s + state.view.oy});
/** @param {number} sx @param {number} sy px écran @returns {Point} px image */
const toImg = (sx, sy) => ({x: (sx-state.view.ox)/state.view.s, y: (sy-state.view.oy)/state.view.s});
/** @param {string} n */
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
// v53, second avis : mêmes couleurs et signes que la maquette validée par l'utilisateur (27/12), lisibles sur le noir et le clair
const AVIS_C = {oubli: "#FF8A3D", doute: "#FACC15", recentrer: "#C084FC"};
const AVIS_SIGNE = {oubli: "+", doute: "?", recentrer: "↔"};
/** Signe du second avis à gauche d'un cercle (repère écran). @param {Point} p @param {number} rr rayon écran @param {string} t @param {string} c */
function avisSigne(p, rr, t, c){
  ctx.fillStyle = "rgba(0,0,0,.65)"; ctx.fillRect(p.x - rr - 17, p.y - rr - 8, 16, 14);
  ctx.fillStyle = c; ctx.fillText(t, p.x - rr - 9, p.y - rr - 1);
}

/** @returns {Coup[]} impacts en mm, avec les points corrigés à la main */
function currentShots(){
  const cal = getCal(); if (!cal) return [];
  return state.holes.map(h => { const m = imgToMm(cal, h.x, h.y); if (h.o != null) m.o = h.o; return m; });
}

// revue d'un lot (v29) : seuls les impacts de la série affichée sont en couleur, les plus anciens en gris
/** @param {Trou} h */
const holeColor = h => lot && !lot.running && (h.s||0) < state.curSeries ? "rgba(190,190,190,.75)" : serColor(h.s);
function render(){
  if (state.avisOublis?.length && state.avisImg !== state.img) state.avisOublis = [];   // v53 : second avis d'une autre photo
  ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,cv.width,cv.height);
  if (!state.img) return;
  const v = state.view;
  ctx.setTransform(dpr*v.s,0,0,dpr*v.s,dpr*v.ox,dpr*v.oy);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(state.img, 0, 0);
  const cal = getCal(); if (!cal) return;
  const acc = "#FF6B2C", calC = "rgba(255,214,10,.9)";
  const cal_mm = calMm();
  // anneaux et impacts : tracés en pixels image, en passant chaque point par le calage (perspective comprise)
  ctx.save();
  const lw = 1/v.s;
  /** @param {number} x @param {number} y */
  const P = (x,y) => mmToImg(cal, x, y);
  /** @param {(t: number) => number[]} fn @param {number} [n] */
  const poly = (fn, n=72) => { ctx.beginPath(); for (let i=0;i<=n;i++){ const t=i/n*Math.PI*2, q=fn(t), p=P(q[0],q[1]); if(i) ctx.lineTo(p.x,p.y); else ctx.moveTo(p.x,p.y); } };
  /** @param {number} x @param {number} y @param {number} r mm */
  const disc = (x,y,r) => { const p=P(x,y); ctx.beginPath(); ctx.arc(p.x,p.y,r*cal.pxmm,0,Math.PI*2); };
  /** @param {Point} a @param {Point} b */
  const seg = (a,b) => { const p=P(a.x,a.y), q=P(b.x,b.y); ctx.beginPath(); ctx.moveTo(p.x,p.y); ctx.lineTo(q.x,q.y); };
  const showRings = state.mode === "calib";
  ctx.strokeStyle = calC;
  for (let k=1;k<=10;k++){ const R=(11-k)*ZONE_W; if (!showRings && R!==R_BLACK && R!==ZONE_W) continue;
    poly(t => [R*Math.cos(t), R*Math.sin(t)]); ctx.lineWidth = (R===R_BLACK?1.6:0.8)*lw; ctx.setLineDash(R===R_BLACK?[]:[4*lw,4*lw]); ctx.stroke(); }
  ctx.setLineDash([]);
  if (state.cordonVu){ const R = state.cordonVu;   // v43 : cordon près d'un coup à vérifier
    poly(t => [R*Math.cos(t), R*Math.sin(t)], 240); ctx.strokeStyle = "#FACC15"; ctx.lineWidth = 1.5*lw; ctx.setLineDash([5*lw,3*lw]); ctx.stroke(); ctx.setLineDash([]); }
  // impacts
  const shots = currentShots(), st = computeStats(shots, cal_mm, distM());
  const mx = st.mx ?? NaN, my = st.my ?? NaN;   // définis dès qu'il y a un impact
  ctx.lineWidth = 2*lw;
  state.holes.forEach((h,i) => { const u = shots[i]; disc(u.x, u.y, cal_mm/2);
    ctx.strokeStyle = h.avis ? AVIS_C[h.avis] : holeColor(h); ctx.setLineDash(h.split || h.est || h.avis ? [4*lw,3*lw] : []); ctx.stroke(); });
  // v53, second avis : trous proposés (pas comptés) et centre proposé d'un trou à recentrer. Cercles plus fins et un peu plus
  // petits que ceux de l'appli : sur la maquette, des cercles pleine taille surchargeaient un groupement serré.
  const rA = 0.85*cal_mm/2*cal.pxmm;
  ctx.lineWidth = 1.5*lw; ctx.setLineDash([4*lw,3*lw]);
  for (const o of state.avisOublis || []){ ctx.beginPath(); ctx.arc(o.x, o.y, rA, 0, Math.PI*2); ctx.strokeStyle = AVIS_C.oubli; ctx.stroke(); }
  for (const h of state.holes) if (h.avis === "recentrer" && h.vers){ const vx = h.vers.x - h.x, vy = h.vers.y - h.y, d = Math.hypot(vx, vy) || 1;
    ctx.strokeStyle = AVIS_C.recentrer; ctx.beginPath(); ctx.arc(h.vers.x, h.vers.y, rA, 0, Math.PI*2); ctx.stroke();
    ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(h.x, h.y); ctx.lineTo(h.vers.x, h.vers.y);
    const ux = vx/d, uy = vy/d, a = 5*lw; ctx.lineTo(h.vers.x - a*(ux*2 - uy), h.vers.y - a*(uy*2 + ux)); ctx.moveTo(h.vers.x, h.vers.y); ctx.lineTo(h.vers.x - a*(ux*2 + uy), h.vers.y - a*(uy*2 - ux)); ctx.stroke();
    ctx.setLineDash([4*lw,3*lw]); }
  ctx.lineWidth = 2*lw;
  ctx.setLineDash([]);
  const fa = analyzeFliers(shots, cal_mm, distM(), $("fHand").value);
  if (st.n >= 2 && st.esI != null && st.esJ != null){ // écart : segment entre les deux impacts les plus éloignés
    seg(shots[st.esI], shots[st.esJ]); ctx.strokeStyle="rgba(255,255,255,.85)"; ctx.lineWidth=1.2*lw; ctx.setLineDash([3*lw,3*lw]); ctx.stroke(); ctx.setLineDash([]);
  }
  if (fa){
    const cx = fa.core.mx ?? NaN, cy = fa.core.my ?? NaN;
    poly(t => [cx + fa.lim*Math.cos(t), cy + fa.lim*Math.sin(t)]); ctx.strokeStyle="rgba(255,80,80,.55)"; ctx.lineWidth=1*lw; ctx.setLineDash([2*lw,4*lw]); ctx.stroke(); ctx.setLineDash([]);
    fa.fliers.forEach(f => { const p = shots[f.i];
      seg({x:cx, y:cy}, p); ctx.strokeStyle="#FF5050"; ctx.lineWidth=1.5*lw; ctx.stroke();
      disc(p.x, p.y, cal_mm/2); ctx.lineWidth=3*lw; ctx.stroke(); });   // même diamètre que l'ogive : un cercle plus grand ferait croire que l'impact touche le cordon
  }
  if (st.n >= 2){ // ellipse 1σ et PMI
    const sdx = st.sdx ?? NaN, sdy = st.sdy ?? NaN;
    poly(t => [mx + sdx*Math.cos(t), my + sdy*Math.sin(t)]);
    ctx.strokeStyle = acc; ctx.lineWidth = 1.5*lw; ctx.setLineDash([6*lw,4*lw]); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.restore();
  // repères en espace écran
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.font = "600 11px 'IBM Plex Mono', monospace"; ctx.textAlign="center"; ctx.textBaseline="middle";
  // v28 : en mode séries, le numéro de série suit celui de l'impact (« 12·s5 ») : les 8 couleurs reviennent dès la série 9
  const multi = state.holes.some(h => (h.s||0) > 0);
  state.holes.forEach((h,i) => { const p = toScreen(h), rr = Math.max(7, cal_mm/2*cal.pxmm*v.s);
    const txt = multi ? `${i+1}·s${(h.s||0)+1}` : String(i+1), w = Math.max(18, ctx.measureText(txt).width + 6);
    ctx.fillStyle="rgba(0,0,0,.65)"; ctx.fillRect(p.x+rr+1, p.y-rr-8, w, 14);
    ctx.fillStyle=holeColor(h); ctx.fillText(txt, p.x+rr+1+w/2, p.y-rr-1);
    if (h.avis) avisSigne(p, rr, AVIS_SIGNE[h.avis], AVIS_C[h.avis]); });
  for (const o of state.avisOublis || []) avisSigne(toScreen(o), Math.max(7, 0.85*cal_mm/2*cal.pxmm*v.s), AVIS_SIGNE.oubli, AVIS_C.oubli);
  if (st.n >= 1){ const p = toScreen(mmToImg(cal, mx, my));
    ctx.strokeStyle=acc; ctx.lineWidth=2.5; ctx.beginPath(); ctx.moveTo(p.x-10,p.y); ctx.lineTo(p.x+10,p.y); ctx.moveTo(p.x,p.y-10); ctx.lineTo(p.x,p.y+10); ctx.stroke(); }
  const c0 = toScreen({x:cal.cx, y:cal.cy});
  ctx.strokeStyle=calC; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(c0.x-6,c0.y); ctx.lineTo(c0.x+6,c0.y); ctx.moveTo(c0.x,c0.y-6); ctx.lineTo(c0.x,c0.y+6); ctx.stroke();
  const hd = state.handles;
  if (state.mode === "calib" && hd){
    for (const k of /** @type {const} */ (["t","r","b","l"])){ const p = toScreen(hd[k]);
      ctx.fillStyle="rgba(0,0,0,.5)"; ctx.fillRect(p.x-9,p.y-9,18,18);
      ctx.strokeStyle=calC; ctx.lineWidth=2; ctx.strokeRect(p.x-8,p.y-8,16,16); }
  }
}

// ---------- interactions ----------
/** @type {Map<number, Point>} */ const ptrs = new Map();
/**
 * @typedef {{type: "pinch", d0: number, m0: Point, v0: {s: number, ox: number, oy: number}}
 *   | {type: "pan", start: Point, last: Point, moved: boolean, t: number}
 *   | {type: "handle", k: keyof Poignees, start: Point, moved: boolean}
 *   | {type: "hole", i: number, start: Point, moved: boolean}} Geste
 */
/** @type {Geste | null} */ let gesture = null;
/** @param {MouseEvent} e @returns {Point} px écran */
function pos(e){ const r = cv.getBoundingClientRect(); return {x: e.clientX-r.left, y: e.clientY-r.top}; }
function pushUndo(){ state.undo.push(JSON.stringify({holes:state.holes, handles:state.handles, persp:state.persp||[0,0], avis:state.avisOublis||[]})); if (state.undo.length>60) state.undo.shift(); $("bUndo").disabled=false; }
/** @param {Point} p @param {number} maxD @returns {number} indice, −1 si aucun */
function nearestHole(p, maxD){
  let bi=-1, bd=maxD; state.holes.forEach((h,i)=>{ const s=toScreen(h), d=Math.hypot(s.x-p.x,s.y-p.y); if(d<bd){bd=d;bi=i;} }); return bi;
}
function holeHitR(){ const cal=getCal(); return Math.max(18, cal ? calMm()/2*cal.pxmm*state.view.s + 6 : 18); }
cv.addEventListener("pointerdown", e => {
  if (!state.img) return; cv.setPointerCapture(e.pointerId);
  const p = pos(e); ptrs.set(e.pointerId, p);
  if (ptrs.size === 2){
    const [a,b] = [...ptrs.values()];
    gesture = {type:"pinch", d0: Math.hypot(a.x-b.x,a.y-b.y), m0:{x:(a.x+b.x)/2,y:(a.y+b.y)/2}, v0:{...state.view}};
    return;
  }
  gesture = {type:"pan", start:p, last:p, moved:false, t:Date.now()};
  const hd = state.handles;
  if (state.mode === "calib" && hd){
    for (const k of /** @type {const} */ (["t","r","b","l"])){ const s = toScreen(hd[k]); if (Math.hypot(s.x-p.x,s.y-p.y) < 22){ pushUndo(); gesture = {type:"handle", k, start:p, moved:false}; break; } }
  } else if (state.mode === "move"){
    const i = nearestHole(p, holeHitR()); if (i>=0){ pushUndo(); gesture = {type:"hole", i, start:p, moved:false}; }
  }
});
cv.addEventListener("pointermove", e => {
  if (!ptrs.has(e.pointerId) || !gesture) return;
  const p = pos(e); ptrs.set(e.pointerId, p);
  if (gesture.type === "pinch"){   // v41 : un seul doigt restant ne fait plus rien (avant : erreur, le geste n'a pas de départ)
    if (ptrs.size < 2) return;
    const [a,b] = [...ptrs.values()], d = Math.hypot(a.x-b.x,a.y-b.y), m = {x:(a.x+b.x)/2,y:(a.y+b.y)/2};
    const v0 = gesture.v0, ns = Math.max(0.02, Math.min(40, v0.s*d/gesture.d0));
    const ix = (gesture.m0.x - v0.ox)/v0.s, iy = (gesture.m0.y - v0.oy)/v0.s;
    state.view = {s:ns, ox: m.x - ix*ns, oy: m.y - iy*ns}; render(); return;
  }
  if (Math.hypot(p.x-gesture.start.x, p.y-gesture.start.y) > 6) gesture.moved = true;
  if (gesture.type === "pan" && gesture.moved){ state.view.ox += p.x-gesture.last.x; state.view.oy += p.y-gesture.last.y; gesture.last = p; render(); }
  else if (gesture.type === "handle"){ if (state.handles) state.handles[gesture.k] = toImg(p.x, p.y); render(); }
  else if (gesture.type === "hole" && gesture.moved){ const q = toImg(p.x,p.y); state.holes[gesture.i] = {...state.holes[gesture.i], x:q.x, y:q.y, split:false, est:false, diff:false, avis:undefined, vers:undefined}; render(); }   // déplacé par l'utilisateur : plus estimé (v53 : ni en attente du second avis)
  if (gesture.type === "pan") gesture.last = p;
});
/** @param {PointerEvent} e */
function endPtr(e){
  if (!ptrs.has(e.pointerId)) return;
  const p = pos(e); ptrs.delete(e.pointerId);
  if (!gesture) return;
  if (gesture.type === "pinch"){ if (ptrs.size === 0) gesture = null; return; }
  const g = gesture; gesture = null;
  // v52 : en mode Déplacer, un toucher sans glisser sur un cercle en pointillé confirme sa position
  // v53 : le second avis passe avant : un trou en attente de réponse ouvre la question « oui / non »
  if (g.type === "hole" && !g.moved){ state.undo.pop(); const h = state.holes[g.i]; if (h && h.avis) ouvreAvis({t: "trou", i: g.i}, p); else if (h && (h.est || h.split)) confirmeTrou(g.i); else refresh(); return; }
  if (g.type === "handle" || g.type === "hole"){ if (!g.moved) state.undo.pop(); refresh(); return; }
  if (g.type === "pan" && !g.moved){
    const q = toImg(p.x, p.y);
    if (state.mode !== "calib" && state.mode !== "pick"){ const a = avisPres(p); if (a){ ouvreAvis(a, p); return; } }
    fermeAvis();
    if (state.mode === "add"){ pushUndo(); const sv = $("fAddSer").value; state.holes.push({x:q.x, y:q.y, s: sv === "" ? state.curSeries : +sv, manual:true}); refresh(); }
    else if (state.mode === "pick"){ sampleHue(q); }
    else if (state.mode === "del"){ const i = nearestHole(p, holeHitR()); if (i>=0){ pushUndo(); state.holes.splice(i,1); refresh(); } }
  }
}
cv.addEventListener("pointerup", endPtr); cv.addEventListener("pointercancel", endPtr);
cv.addEventListener("wheel", e => { e.preventDefault(); const p = pos(e); zoomAt(Math.exp(-e.deltaY*0.0015), p.x, p.y); }, {passive:false});
$("zin").onclick = () => { const r=stage.getBoundingClientRect(); zoomAt(1.4, r.width/2, r.height/2); };
$("zout").onclick = () => { const r=stage.getBoundingClientRect(); zoomAt(1/1.4, r.width/2, r.height/2); };
$("zfit").onclick = fit;

const CAL_DOUTE = "<b>Calage douteux :</b> les anneaux de la cible n'ont pas été retrouvés. ";
/** @type {Record<string, string>} */
const HINTS = {
  calib: "<b>Calibrer :</b> fais glisser les 4 carrés jaunes sur le bord du visuel noir (haut, droite, bas, gauche). Les anneaux jaunes doivent recouvrir ceux de la cible.",
  add: "<b>Ajouter :</b> touche le centre d'un trou oublié. Pince ou molette pour zoomer, glisse pour te déplacer.",
  del: "<b>Supprimer :</b> touche un cercle bleu pour retirer une fausse détection.",
  move: "<b>Déplacer :</b> fais glisser un cercle bleu pour le recentrer sur son trou. Touche un cercle en pointillé sans le faire glisser pour confirmer qu'il est bien sur un trou.",
  pick: "<b>Trou modèle :</b> touche l'intérieur d'un trou bien net. L'appli cherchera tous les trous qui laissent voir la même couleur. À n'utiliser que si la détection automatique se trompe."
};
/** @param {string} m */
function setMode(m){
  state.mode = m;
  document.querySelectorAll("#modes button").forEach(b => { if (b instanceof HTMLElement) b.setAttribute("aria-pressed", String(b.dataset.mode===m)); });
  $("hint").innerHTML = HINTS[m]; render();
}
document.querySelectorAll("#modes button").forEach(b => { if (b instanceof HTMLElement) b.onclick = () => setMode(String(b.dataset.mode)); });

/** @param {Point} q px image */
function sampleHue(q){
  const cal = getCal(), img = state.img; if (!cal || !img) return;
  const rad = Math.max(3, 2.5*cal.pxmm), x0 = Math.max(0, Math.round(q.x-rad)), y0 = Math.max(0, Math.round(q.y-rad));
  const w = Math.min(img.width-x0, Math.round(2*rad)), h = Math.min(img.height-y0, Math.round(2*rad));
  if (w<1||h<1) return;
  const d = ctx2d(img, false).getImageData(x0,y0,w,h).data; let sx=0, sy=0, n=0;
  for (let j=0;j<d.length;j+=4){ const [hh,ss,vv] = rgbHSV(d[j],d[j+1],d[j+2]); if (ss>0.25 && vv>0.1 && vv<0.9){ sx+=Math.cos(hh*Math.PI/180)*ss; sy+=Math.sin(hh*Math.PI/180)*ss; n++; } }
  if (n < 5){ $("hint").innerHTML = "<b>Pas de couleur nette ici.</b> Touche le centre d'un trou où le fond est bien visible, ou passe en détection par contraste (fond gris ou blanc)."; return; }
  state.holeHue = ((Math.atan2(sy,sx)*180/Math.PI)+360)%360;
  pushUndo(); state.holes = detectAndMerge(); noteDetection(); setMode("add"); refresh();
}
$("bPick").onclick = () => {
  if (state.holeHue != null){ state.holeHue = null; pushUndo(); state.holes = detectAndMerge(); noteDetection(); setMode("add"); refresh(); return; }   // retour à la détection automatique
  if (state.mode === "pick") setMode("add"); else setMode("pick");
};
// v51 : changer « Coups » relance la détection de la série affichée pour chercher ce nombre de trous, mais seulement si l'utilisateur
// n'a pas touché à cette série depuis la dernière détection. Avant, un trou ajouté, déplacé, effacé ou des points fixés à la main
// disparaissaient ; en revue d'une ancienne série d'un lot, ses trous étaient remplacés par une détection faite contre la
// dernière photo (contrôle v49). L'alerte de partage de la v49 invite justement à corriger « Coups ».
/** @type {string | null} trous de la série affichée juste après sa dernière détection (null : inconnu, rien n'est relancé) */
let sigDetection = null;
const sigSerie = () => JSON.stringify(state.holes.filter(h => (h.s || 0) === (state.curSeries || 0))
  .map(h => [Math.round(h.x * 10), Math.round(h.y * 10), h.o ?? null, !!h.manual, !!h.est]));
const noteDetection = () => { sigDetection = sigSerie(); state.avisOublis = []; fermeAvis(); };   // v53 : nouvelle détection, l'ancien second avis ne vaut plus
$("fShots").addEventListener("change", () => { if (!state.img) return;
  const ancienne = !!lot && !lot.running && lot.k !== lot.items.length - 1;
  if (ancienne || sigDetection === null || sigSerie() !== sigDetection){
    refresh();
    const n = (state.curSeries || 0) + 1;
    $("hint").innerHTML = `<b>« Coups » mis à jour, trous de la série ${n} gardés.</b> `
      + (ancienne ? "La détection ne se relance que sur la dernière série d'un lot."
        : "La détection n'est pas relancée, pour ne pas écraser une correction faite à la main. Touche « Détecter les impacts » pour la relancer (les trous de cette série seraient remplacés).");
    return;
  }
  pushUndo(); state.holes = detectAndMerge(); noteDetection(); refresh(); });
$("bUndo").onclick = () => { const s = state.undo.pop(); if (s){
    /** @type {{holes: Trou[], handles: Poignees | null, persp?: [number, number], avis?: {x: number, y: number, c: number}[]}} */ const o = JSON.parse(s);   /* écrit par pushUndo */ state.holes=o.holes; state.handles=o.handles; state.persp=o.persp||[0,0]; state.avisOublis=o.avis||[]; fermeAvis(); } $("bUndo").disabled = !state.undo.length; refresh(); };
$("bClear").onclick = () => { if (!state.holes.length && !state.avisOublis?.length) return; pushUndo(); state.holes = []; state.avisOublis = []; fermeAvis(); refresh(); };
$("bDetect").onclick = () => { pushUndo(); state.holes = detectAndMerge(); noteDetection(); refresh(); };
$("bAutoCal").onclick = () => { pushUndo(); const ok = calibrate(); if (!ok || state.calSuspect) setMode("calib"); fit(); refresh(); if (ok && state.calSuspect) $("hint").innerHTML = CAL_DOUTE + HINTS.calib; };

// photo → zone de dessin prête pour l'analyse. Toujours le même résultat pour un même fichier : la revue d'un lot
// (v29) redécode la photo d'une série au lieu de garder 30 images en mémoire.
// v42 : fichier vérifié avant décodage (taille), décodage limité à 20 s. Une photo de téléphone fait 3 à 25 Mo. Le type annoncé
// ne compte pas : certains téléphones donnent « application/octet-stream » à une vraie photo ; le décodage tranche.
const MAX_MO = 40, DELAI_DECODAGE = 20000;
/** Raison de refuser un fichier avant de le décoder, ou null. @param {File} file @returns {string | null} */
function refusImage(file){
  if (!file.size) return `« ${file.name} » est vide.`;
  if (file.size > MAX_MO * 1e6) return `« ${file.name} » est trop lourd (${Math.round(file.size / 1e6)} Mo, ${MAX_MO} Mo au plus).`;
  return null;
}
/** @param {File} file @returns {Promise<HTMLCanvasElement>} rejette avec un message à afficher (refus, illisible, trop long) */
function decodeFile(file){
  const refus = refusImage(file);
  if (refus) return Promise.reject(new Error(refus));
  return avecDelai(decodeImage(file), DELAI_DECODAGE, `Lecture de « ${file.name} »`).then(c => tourneCanvas(c, quarts.get(file) || 0));
}
// v58 : quarts de tour appliqués à chaque photo pour remettre la cible droite (lecture des chiffres à la première analyse, ou
// bouton « ↻ Quart de tour »). Gardés pour la séance seulement : la revue d'un lot redécode ses photos et doit les retrouver
// tournées comme à l'analyse, « Partager cette séance » recopie la photo dans le même sens que les coups.
/** @type {WeakMap<File, number>} */ const quarts = new WeakMap();
/** Quarts de tour (sens des aiguilles d'une montre) appliqués à cette photo. @param {File} file @returns {number} */
const quartDe = file => quarts.get(file) || 0;
/** @param {File} file @returns {Promise<HTMLCanvasElement>} */
function decodeImage(file){
  return new Promise((ok, ko) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const MAXS = 2600, s = Math.min(1, MAXS/Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement("canvas"); c.width = Math.round(im.naturalWidth*s); c.height = Math.round(im.naturalHeight*s);
      ctx2d(c, false).drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      // photo prise à l'oculaire d'une longue-vue : le noir autour du champ est repeint couleur papier, comme en mode direct
      // (01/11 : faux trous le long du bord sombre du champ). Une photo ordinaire n'est pas touchée (aucune du banc).
      const oc = lvFindOculaire(c);
      ok(oc ? lvCrop(c, oc) ?? c : c);
    };
    im.onerror = () => { URL.revokeObjectURL(url); ko(new Error(`« ${file.name} » est illisible : essaie un JPEG ou un PNG.`)); };
    im.src = url;
  });
}
// v48 : photos de la séance en cours, pour « Partager cette séance ». Seule une référence au fichier est gardée (aucune
// image en mémoire) ; le partage la relit et la recopie sans ses métadonnées. La sauvegarde .json ne contient aucune photo,
// et rien n'est gardé après la fermeture de la page.
/** @typedef {{file: File, serie: number, coups: number}} PhotoSeance */
/** @type {PhotoSeance[]} */ let photosSeance = [];
/** @type {File | null} fichier de la photo que setImage va afficher (null : image sans fichier, calage Longue-Vue ou exemple) */
let photoEnCours = null;
/** @type {number | null} coups annoncés de la photo précédente, tels qu'ils étaient juste avant la nouvelle */
let coupsAvant = null;
/**
 * Retient le fichier de la photo que setImage va afficher, juste avant l'appel.
 * @param {File} file @param {number | null} avant champ « Coups » avant l'arrivée de cette photo (il valait pour la précédente)
 */
function notePhoto(file, avant){ photoEnCours = file; coupsAvant = avant; }
/** Tenu par setImage : une nouvelle séance repart de sa seule photo (ou d'aucune, après un calage Longue-Vue : contrôle v48),
 * une photo de série suivante s'ajoute avec sa série (déjà ouverte par prepareNextSeries). @param {boolean} [next] */
function suitPhotos(next){
  const f = photoEnCours, avant = coupsAvant; photoEnCours = null; coupsAvant = null;
  const der = photosSeance[photosSeance.length - 1];
  if (next && der && avant != null) der.coups = avant;
  if (!next) photosSeance = [];
  if (f) photosSeance.push({file: f, serie: next ? state.curSeries || 0 : 0, coups: nbCoups()});
}
/**
 * Photos de la séance en cours, avec les coups annoncés tels qu'ils sont maintenant (contrôle v48 : « Coups » corrigé après la
 * photo restait figé dans le fichier). En revue d'un lot, les coups de chaque photo du lot ; sinon le champ « Coups » vaut pour
 * la dernière photo, les précédentes gardent ceux qu'elles avaient quand la suivante est arrivée.
 * @returns {PhotoSeance[]}
 */
function photosDeLaSeance(){
  const l = lot;
  if (l && !l.running && l.items.length && photosSeance.length === l.items.length)
    return photosSeance.map((p, i) => ({...p, coups: l.items[i]?.coups ?? p.coups}));
  return photosSeance.map((p, i) => i === photosSeance.length - 1 ? {...p, coups: nbCoups()} : {...p});
}
/** @type {(() => void)[]} v45 : à faire quand une photo arrive, avant son analyse (barre Stand : coups de la prochaine série) */
const avantPhoto = [];
/** @param {() => void} f */
const surAvantPhoto = f => { avantPhoto.push(f); };
/** @param {File | undefined} file @param {boolean} [next] photo de la série suivante */
function loadFile(file, next){
  if (!file || occupe()) return;
  lastFileSig = fileSig(file);
  if (!next) lotEnd();
  decodeFile(file).then(c => { const avant = nbCoups(); for (const f of avantPhoto) f(); notePhoto(file, avant); setImage(c, false, next); }, e => { $("hint").innerHTML = `<b>Photo non chargée.</b> ${esc(msgErreur(e))}`; });
}

// ---------- import d'une séance par lot (v29) ----------
// Toutes les photos d'une séance d'un coup, une par série : rangées par numéro de fichier (1000008984, 8985…) ou, à
// défaut, par date, puis analysées l'une après l'autre comme avec « Photo série suivante ». La revue montre ensuite
// chaque série sur sa propre photo : impacts de la série en couleur, anciens en gris ; on corrige, puis on passe à la
// suivante. Les photos ne sont gardées que le temps de la séance (fichiers, redécodés à la demande) ; la sauvegarde ne
// garde que les impacts, comme avant. Corriger une série ne recalcule pas les suivantes.
/** @typedef {{handles: Poignees | null, persp: number[], calInfo: MesureAnneau[] | undefined, calSuspect: boolean | undefined, lastDetect: InfoDetection | null | undefined}} CalCopie */
/** @typedef {Trou & {mm: Coup}} TrouMm  impact en px et en mm (revue d'un lot) */
/**
 * @typedef {{file: File, coups: number, url?: string, cal?: CalCopie, doute?: boolean,
 *   ring?: {img: HTMLCanvasElement | null, rings: Float32Array | null, th: number} | null, found?: number,
 *   avis?: {x: number, y: number, c: number}[]}} PhotoLot   avis (v54) : trous peut-être oubliés du second avis, en mm
 */
/** @type {{items: PhotoLot[], k: number, master: TrouMm[], hidden: TrouMm[], running?: boolean} | null} */
let lot = null;
/** @param {File} f @returns {number | null} dernier nombre du nom de fichier */
const numOf = f => { const m = f.name.replace(/\.[^.]*$/, "").match(/(\d+)(?!.*\d)/); return m ? +m[1] : null; };
/** @param {File[]} files */
function lotSort(files){
  const nums = files.map(numOf), parNum = nums.every(n => n != null) && new Set(nums).size === nums.length;
  const items = files.map(f => ({file: f, coups: 1}));
  items.sort(parNum ? (a, b) => Number(numOf(a.file)) - Number(numOf(b.file)) : (a, b) => a.file.lastModified - b.file.lastModified || a.file.name.localeCompare(b.file.name));
  return {items, ordre: parNum ? "rangées par numéro de fichier" : "rangées par date de prise de vue"};
}
function lotEnd(){
  // v48 : les coups corrigés pendant la revue suivent les photos de la séance (partage)
  if (lot && !lot.running && lot.items.length === photosSeance.length) lot.items.forEach((it, i) => { const p = photosSeance[i]; if (p) p.coups = it.coups; });
  if (lot) lot.items.forEach(it => { if (it.url) URL.revokeObjectURL(it.url); });
  lot = null; $("lotBox").hidden = true; $("lotNav").hidden = true; $("bNext").hidden = false; $("bDetect").disabled = false; $("bAvis").disabled = false;
}
function lotRenderList(){
  if (!lot) return;
  const n = lot.items.length;
  $("lotTitle").textContent = `${n} photo${n>1?"s":""}, une par série`;
  $("lotGo").textContent = `Analyser les ${n} photo${n>1?"s":""}`; $("lotGo").disabled = !n || !!lot.running;
  $("lotList").innerHTML = lot.items.map((it, i) => { if (!it.url) it.url = URL.createObjectURL(it.file);
    const d = new Date(it.file.lastModified), hh = String(d.getHours()).padStart(2,"0") + ":" + String(d.getMinutes()).padStart(2,"0");
    return `<div class="lotrow"><b style="width:26px">${i+1}</b><img src="${it.url}" loading="lazy" decoding="async" alt=""><span class="nm" title="${esc(it.file.name)}">${esc(it.file.name.length > 14 ? "…" + it.file.name.slice(-12) : it.file.name)} · ${hh}</span>`
      + `<label>coups <input type="number" min="0" step="1" value="${it.coups}" data-c="${i}"></label>`
      + `<button class="btn ghost" data-up="${i}" ${i?"":"disabled"} aria-label="Monter">↑</button><button class="btn ghost" data-dn="${i}" ${i<n-1?"":"disabled"} aria-label="Descendre">↓</button><button class="btn ghost" data-rm="${i}" aria-label="Retirer">✕</button></div>`; }).join("");
}
$("fileLot").onchange = () => { const inp = $("fileLot"), files = [...(inp.files || [])]; inp.value = ""; if (!files.length || occupe()) return;
  lotEnd(); const {items, ordre} = lotSort(files), l = {items, k: 0, master: [], hidden: []}; lot = l; $("bQuart").hidden = true;
  $("lotOrder").textContent = `(${ordre} : vérifie l'ordre, retire les doublons, indique les coups de chaque photo)`;
  $("lotAll").value = String(nbCoups() || 1); l.items.forEach(it => it.coups = +$("lotAll").value);
  $("lotProg").textContent = ""; $("lotBox").hidden = false; lotRenderList(); };
$("lotList").addEventListener("input", e => { const t = e.target; if (!(t instanceof HTMLInputElement)) return; const i = t.dataset.c; if (i != null && lot) lot.items[+i].coups = Math.max(0, Math.min(500, Math.round(+t.value) || 0)); });
$("lotList").addEventListener("click", e => { if (!lot || lot.running || !(e.target instanceof Element)) return; const b = e.target.closest("button"); if (!b) return; const it = lot.items;
  if (b.dataset.up != null){ const i = +b.dataset.up; [it[i-1], it[i]] = [it[i], it[i-1]]; }
  else if (b.dataset.dn != null){ const i = +b.dataset.dn; [it[i+1], it[i]] = [it[i], it[i+1]]; }
  else if (b.dataset.rm != null){ const [x] = it.splice(+b.dataset.rm, 1); if (x && x.url) URL.revokeObjectURL(x.url); }
  lotRenderList(); });
$("lotAllOk").onclick = () => { if (!lot) return; const v = nbCoups("lotAll"); lot.items.forEach(it => it.coups = v); lotRenderList(); };
$("lotNo").onclick = () => { if (lot && !lot.running) lotEnd(); };
/** @returns {Promise<void>} */
const tick = () => new Promise(r => setTimeout(r, 30));
// v37 : pendant l'analyse d'un lot, l'onglet Analyse est verrouillé (seul le cadre du lot reste actif). Avant, « Photo série
// suivante », une autre photo ou « Enregistrer » touchés pendant l'analyse remplaçaient l'état en cours : l'import plantait et
// mélangeait deux cibles, ou une séance incomplète était enregistrée.
const occupe = () => !!(lot && lot.running);
/** @param {boolean} on */
function verrou(on){ $("view-an").classList.toggle("occupe", on); $("bLvCal").classList.toggle("occupe", on); }
["click", "pointerdown", "drop", "dragover"].forEach(t => document.addEventListener(t, e => {
  const t = e.target;
  if (!occupe() || !(t instanceof Element) || t.closest("#lotBox") || !t.closest("#view-an, #bLvCal")) return;
  e.preventDefault(); e.stopPropagation();
}, true));
/** @returns {CalCopie} */
const calCopy = () => ({handles: /** @type {Poignees | null} */ (JSON.parse(JSON.stringify(state.handles))), persp: (state.persp || [0,0]).slice(),
  calInfo: state.calInfo, calSuspect: state.calSuspect, lastDetect: state.lastDetect});
$("lotGo").onclick = async () => {
  const l = lot; if (!l || l.running || !l.items.length) return;
  l.running = true; $("lotGo").disabled = true; photoSnap = null; verrou(true);
  const fs0 = $("fShots").value, its = l.items, tLot = performance.now();   // v36 : chrono de l'import, affiché à la fin
  try {
    for (let i = 0; i < its.length; i++){
      $("lotProg").textContent = `Analyse de la photo ${i+1} sur ${its.length}…`; await tick();
      $("fShots").value = String(its[i].coups);
      const c = await decodeFile(its[i].file);
      if (i && !prepareNextSeries()){ $("lotProg").textContent = `Arrêt à la photo ${i+1} : la photo précédente n'est pas calée. Recale-la puis recommence.`; its.length = i; break; }
      notePhoto(its[i].file, i ? its[i-1]?.coups ?? null : null); setImage(c, false, i > 0);
      its[i].cal = calCopy(); its[i].doute = !getCal() || !!state.calSuspect;
      its[i].ring = state.ringRef && state.ringRef.img === state.img ? state.ringRef : null;   // anneaux bruts de cette photo
      its[i].found = state.holes.filter(h => (h.s||0) === state.curSeries && !h.est).length;   // estimés exclus : à vérifier
    }
  } catch(err){ $("lotProg").textContent = `Analyse arrêtée. ${msgErreur(err)} Retire cette photo de la liste.`; l.running = false; $("lotGo").disabled = false; verrou(false); return; }
  // v43 : « Coups » reprend les coups annoncés de la dernière photo analysée (et non la valeur d'avant le lot) : la fourchette
  // compte ainsi ses coups non localisés, comme après « Photo série suivante » (contrôle v43, 11/12).
  const der = its[its.length - 1];
  $("fShots").value = der ? String(der.coups) : fs0; l.running = false; verrou(false);
  l.k = its.length - 1; l.hidden = []; $("lotBox").hidden = true;
  lotShowNav(); refresh(); $("fAddSer").value = String(l.k);
  $("hint").innerHTML = `<b>${its.length} séries analysées en ${((performance.now() - tLot)/1000).toFixed(1).replace(".", ",")} s.</b> Passe-les en revue avec ◀ ▶ : chaque série s'affiche sur sa photo, les impacts plus anciens en gris. Le signe ⚠ marque une série où le nombre de trous trouvés diffère des coups annoncés.`;
};
// impacts de la vue courante (séries ≤ k, sur la photo k) → repère de la cible (mm), puis réunis avec les séries cachées
function lotStash(){
  const cal = getCal(); if (!lot || !cal) return;
  lot.items[lot.k].cal = calCopy();
  // v54 : les trous peut-être oubliés du second avis suivent la série, comme les douteux (marqués sur les impacts) ; sans cela
  // ils disparaissaient après ◀ ▶ (redécodée, la photo est un nouvel objet) alors que les douteux restaient
  lot.items[lot.k].avis = state.avisImg === state.img ? (state.avisOublis || []).map(o => ({...imgToMm(cal, o.x, o.y), c: o.c})) : [];
  lot.master = state.holes.map(h => ({...h, mm: imgToMm(cal, h.x, h.y)})).concat(lot.hidden);
}
/** Affiche la série k d'un lot sur sa photo. @param {number} k */
async function lotShow(k){
  const l = lot;
  if (!l || k < 0 || k >= l.items.length || l.running) return;
  lotStash(); l.running = true;
  try {
    const it = l.items[k], c = await decodeFile(it.file);
    if (!it.cal) throw new Error("Série non analysée");
    state.img = c; state.sample = false; state.handles = /** @type {Poignees | null} */ (JSON.parse(JSON.stringify(it.cal.handles)));
    const pc = it.cal.persp; state.persp = [pc[0], pc[1]];
    state.calInfo = it.cal.calInfo; state.calSuspect = it.cal.calSuspect; state.lastDetect = it.cal.lastDetect;
    // v30 : la photo est redécodée, donc un nouvel objet ; sans cela « Photo série suivante » relevait les anneaux sur le
    // calage recalé au lieu du calage brut, et la rotation s'égarait (23/10 : 3,22° au lieu de 2,86°).
    state.ringRef = it.ring ? {...it.ring, img: c} : null;
    const cal = getCal(); if (!cal) throw new Error("Calage absent");
    state.avisOublis = (it.avis || []).map(o => ({...mmToImg(cal, o.x, o.y), c: o.c})); state.avisImg = c; fermeAvis();   // v54
    /** @param {TrouMm} h @returns {Trou} */
    const toImg = h => { const p = mmToImg(cal, h.mm.x, h.mm.y), {mm, ...reste} = h; return {...reste, x: p.x, y: p.y}; };
    state.holes = l.master.filter(h => (h.s||0) <= k).map(toImg);
    l.hidden = l.master.filter(h => (h.s||0) > k);
    l.k = k; state.curSeries = k; state.undo = []; $("bUndo").disabled = true; sigDetection = null;   // v51 : pas de nouvelle détection
    $("fShots").value = String(it.coups);
    fit(); setMode(it.doute ? "calib" : "add");
    if (it.doute) $("hint").innerHTML = CAL_DOUTE + HINTS.calib;
  } catch(err){   // v42 : photo devenue illisible (fichier déplacé ou effacé du téléphone) : la série affichée ne change pas
    $("hint").innerHTML = `<b>Série ${k+1} non affichée.</b> ${esc(msgErreur(err))}`; l.running = false; return;
  } finally { l.running = false; }
  lotShowNav(); refresh(); $("fAddSer").value = String(k);   // un impact ajouté va dans la série affichée
}
function lotShowNav(){
  const l = lot; if (!l) return;
  const n = l.items.length, k = l.k, it = l.items[k];
  $("lotNav").hidden = false; $("lotPrev").disabled = k === 0; $("lotNext").disabled = k === n-1;
  $("lotLbl").textContent = `Série ${k+1} / ${n}`;
  const nb = state.holes.filter(h => (h.s||0) === k).length, ne = state.holes.filter(h => (h.s||0) === k && h.est).length;
  it.found = nb - ne;                     // un impact estimé (pointillé) reste « à vérifier » tant qu'il n'est pas déplacé
  $("lotInfo").innerHTML = `${esc(it.file.name)} · ${nb} impact${nb>1?"s":""}${ne ? ` dont ${ne} estimé${ne>1?"s":""}` : ""} pour ${it.coups} coup${it.coups>1?"s":""} annoncé${it.coups>1?"s":""}`
    + (it.doute ? ` · <span class="warn">⚠ calage douteux</span>` : it.found !== it.coups ? ` · <span class="warn">⚠ à vérifier</span>` : "")
    + ` · ${l.items.filter(x => x.found !== x.coups || x.doute).length} série(s) sur ${n} à vérifier après l'analyse`;
  $("badge").hidden = false; $("badge").textContent = `Série ${k+1}`;
  $("bNext").hidden = k !== n-1;          // une photo de plus ne s'ajoute qu'après la dernière série
  $("bDetect").disabled = k !== n-1; $("bAvis").disabled = k !== n-1;   // v53 : le second avis aussi, il juge la série en cours      // la détection compare à la photo précédente : seule la dernière série a la bonne
  $("bPrevPhoto").hidden = true;
}
$("lotPrev").onclick = () => lot && lotShow(lot.k - 1);
$("lotNext").onclick = () => lot && lotShow(lot.k + 1);
$("fShots").addEventListener("input", () => { if (lot && !lot.running && lot.items[lot.k]){ lot.items[lot.k].coups = nbCoups(); lotShowNav(); } });
// « Annuler la dernière photo » (v28) : avant chaque « Photo série suivante », l'état de l'onglet est copié (photo,
// impacts, calage, mémoire « déjà troué ») ; le bouton le remet, et la série ajoutée disparaît avec sa photo. Le 06/11,
// une même photo importée deux fois avait laissé une série vide qu'on ne pouvait plus retirer. Un seul niveau : chaque
// copie garde une image de plusieurs Mo.
/** @type {Etat | null} */ let photoSnap = null;
/** @type {string | null} */ let lastFileSig = null;
/** @type {{meme: boolean} | null} */ let nextFromFile = null;
/** @param {File | undefined} f */
const fileSig = f => f ? `${f.name}|${f.size}|${f.lastModified}` : null;
/** @returns {Etat} */
function snapPhoto(){ return Object.assign({}, state, {view: {...state.view}, undo: [], holes: state.holes.map(h => ({...h})),
  handles: state.handles ? JSON.parse(JSON.stringify(state.handles)) : state.handles, persp: state.persp ? state.persp.slice() : state.persp,
  inkGrid: state.inkGrid ? state.inkGrid.slice() : state.inkGrid, fileSig: lastFileSig}); }
function restorePhoto(){
  if (!photoSnap) return;
  const snap = photoSnap, n = (state.curSeries||0) + 1; photoSnap = null;
  Object.keys(state).forEach(k => { if (!(k in snap)) Reflect.deleteProperty(state, k); }); Object.assign(state, snap);
  lastFileSig = snap.fileSig ?? null; delete state.fileSig;
  $("bUndo").disabled = true; $("bPrevPhoto").hidden = true; sigDetection = null;
  photosSeance = photosSeance.filter(p => p.serie <= (state.curSeries || 0));   // contrôle v48 : une photo illisible n'avait rien ajouté
  $("badge").hidden = !state.sample && !state.curSeries; $("badge").textContent = `Série ${(state.curSeries||0)+1}`;
  fit(); setMode("add"); refresh();
  $("hint").innerHTML = `<b>Dernière photo retirée</b> : la série ${n} et ses impacts sont supprimés. La photo précédente est revenue.`;
}
$("bPrevPhoto").onclick = restorePhoto;
$("fileCam").onchange = () => { const inp = $("fileCam"); loadFile(inp.files?.[0]); inp.value=""; };
$("fileGal").onchange = () => { const inp = $("fileGal"); loadFile(inp.files?.[0]); inp.value=""; };
// v58 : « ↻ Quart de tour » (séance d'une seule photo) : la photo est tournée d'un quart de tour de plus, dans le sens des aiguilles
// d'une montre, puis analysée de nouveau comme si on venait de l'importer. Les retouches faites à la main sont perdues.
$("bQuart").onclick = () => {
  const p = photosSeance[0]; if (occupe() || lot || photosSeance.length !== 1 || !p) return;
  const f = p.file; quarts.set(f, (quartDe(f) + 1) % 4);
  decodeFile(f).then(c => { notePhoto(f, null); setImage(c, false, false);
    $("hint").innerHTML = `<b>Photo tournée d'un quart de tour</b> et analysée de nouveau. Touche encore « ↻ Quart de tour » si les chiffres ne sont pas droits.`; },
    e => { $("hint").innerHTML = `<b>Photo non tournée.</b> ${esc(msgErreur(e))}`; });
};
// v44 : « Photo série suivante » de la barre Stand (appareil photo direct) suit le même chemin que le bouton de la barre d'outils
/** @param {HTMLInputElement} inp */
// v45 : rien en revue d'une série ancienne d'un lot (bouton caché) : la photo serait comparée à la série affichée
const photoSuivante = inp => { const f = inp.files?.[0]; inp.value=""; if (!f || occupe() || $("bNext").hidden) return;
  if (lot){ lotStash(); lotEnd(); }    // après la dernière série d'un lot : on reprend le fonctionnement photo par photo
  const snap = snapPhoto(), meme = !!lastFileSig && fileSig(f) === lastFileSig;
  if (!prepareNextSeries()){ loadFile(f); return; }
  photoSnap = snap; nextFromFile = {meme}; loadFile(f, true); };
$("fileNext").onchange = () => photoSuivante($("fileNext"));
$("fileNextCam").onchange = () => photoSuivante($("fileNextCam"));
stage.addEventListener("dragover", e => e.preventDefault());
stage.addEventListener("drop", e => { e.preventDefault(); loadFile(e.dataTransfer?.files[0]); });

/**
 * Nouvelle photo dans l'onglet Analyse : calage, recalage sur la précédente (série suivante), détection.
 * @param {HTMLCanvasElement} canvas @param {boolean} isSample @param {boolean} [next] photo de la série suivante
 */
function setImage(canvas, isSample, next){
  const fichier = isSample ? null : photoEnCours;
  state.img = canvas; state.sample = isSample; state.undo = []; $("bUndo").disabled = true;
  if (!next && !isSample) nouvelleSeance();
  if (!isSample) suitPhotos(next); else { photoEnCours = null; photosSeance = []; }   // v45 : le brouillon ne prolonge plus la séance enregistrée avant
  if (!next){ state.inkGrid = null; state.curSeries = 0; state.prevGrid = null; state.prevHoleGrid = null; state.prevDigits = null; state.prevRings = null; state.prevRingTh = 0; state.ringRef = null; state.prevPts = null; state.prevTex = null; state.prevLum = null; state.prevCol = null; state.carry = null; state.a1mm = null; state.holeHue = null; state.lastAlign = null; }
  $("badge").hidden = !isSample && !next;
  $("badge").textContent = isSample ? "Exemple · importe ta photo" : `Série ${state.curSeries+1}`;
  let ok = calibrate(), doute = ok && state.calSuspect;
  // v58 : photo d'un fichier pas encore vue : si les chiffres imprimés disent que la cible est couchée ou tête en bas, la photo
  // est tournée puis recalée. Une photo déjà tournée (revue d'un lot, bouton « ↻ Quart de tour ») n'est pas relue.
  let redressee = 0;
  if (fichier && !quarts.has(fichier)){
    const q = ok && !doute ? quartsPourRedresser(getCal()) : null;
    quarts.set(fichier, q || 0);
    if (q){ state.img = tourneCanvas(state.img, q); redressee = q; ok = calibrate(); doute = ok && state.calSuspect; }
  }
  if (next && ok && !doute){ alignToPrev(); }
  const calN = getCal();
  const old = next && state.carry && calN ? state.carry.map(c => { const p = mmToImg(calN, c.mm.x, c.mm.y);
    /** @type {Trou} */ const h = {x:p.x, y:p.y, s:c.s, split:c.split}; if (c.o != null) h.o = c.o; if (c.manual) h.manual = true; if (c.est) h.est = true; if (c.diff) h.diff = true; return h; }) : [];
  // calage douteux : mieux vaut ne rien détecter que remplir la cible de faux impacts
  state.holes = old.concat(!ok || doute ? [] : diffRefine(detectHoles()).map(h => ({...h, s: state.curSeries})));
  noteDetection();
  fit(); setMode(ok && !doute ? "add" : "calib");
  if (!ok) $("hint").innerHTML = "<b>Visuel noir non trouvé automatiquement.</b> Aucun impact n'a été détecté. " + HINTS.calib + " Puis touche « Détecter les impacts ».";
  if (doute) $("hint").innerHTML = CAL_DOUTE + "Aucun impact n'a été détecté. " + HINTS.calib + " Puis touche « Détecter les impacts ».";
  // photo importée par « Photo série suivante » : bouton pour la retirer, et alerte si elle n'apporte rien de nouveau
  if (!next || !nextFromFile){ if (!next) photoSnap = null; nextFromFile = null; }
  $("bPrevPhoto").hidden = !photoSnap;
  $("bQuart").hidden = !fichier || !!lot || photosSeance.length !== 1;
  if (redressee) $("hint").innerHTML = `<b>Photo remise droite</b> (cible ${redressee === 2 ? "tête en bas" : "couchée"}, lue sur les chiffres imprimés). Si elle n'est pas droite, touche « ↻ Quart de tour ». ` + $("hint").innerHTML;
  if (next && nextFromFile){ const {meme} = nextFromFile; nextFromFile = null;
    const nouv = state.holes.filter(h => (h.s||0) === state.curSeries && !h.est).length, nS = state.curSeries + 1;
    if (meme) $("hint").innerHTML = `<b>Même fichier que la photo précédente.</b> Si tu l'as importé deux fois par erreur, touche « Annuler la dernière photo » : la série ${nS} disparaîtra avec elle.`;
    else if (ok && !doute && !nouv) $("hint").innerHTML = `<b>Aucun nouveau trou sur cette photo (série ${nS}).</b> Si c'est une photo en double, touche « Annuler la dernière photo ». Sinon, place les impacts à la main.`;
  }
  refresh();
}

// ---------- panneau résultats ----------
// nSer (v28) : nombre de séries de la séance. Une série sans impact (photo importée deux fois, impacts supprimés) reste
// affichée avec 0 coup : avant, elle disparaissait du tableau et laissait un trou dans la numérotation (06/11, série 19).
/**
 * Tableau des séries.
 * @param {Coup[]} shots @param {number[]} sers série de chaque coup @param {number} cal_mm @param {number} dist m
 * @param {HTMLElement} card @param {HTMLElement} body @param {HTMLElement | null} msgEl @param {number | undefined} nSer
 */
function renderSeries(shots, sers, cal_mm, dist, card, body, msgEl, nSer){
  const ks = [...new Set([...sers, ...Array.from({length: Math.max(0, nSer||0)}, (_, i) => i)])].sort((a,b)=>a-b);
  if (ks.length < 2){ card.hidden = true; return; }
  card.hidden = false;
  const rows = ks.map(k => { const sh = shots.filter((p,i)=>sers[i]===k); return {k, st: computeStats(sh, cal_mm, dist)}; });
  body.innerHTML = rows.map(({k,st}) => !st.n ? `<tr><td><span class="sw" style="background:${serColor(k)}"></span> ${k+1}</td><td>0</td><td colspan="5" class="muted">aucun impact</td></tr>` : `<tr><td><span class="sw" style="background:${serColor(k)}"></span> ${k+1}</td><td>${st.n}</td><td>${st.total}</td><td>${st.n?fmt(st.avg,2):"–"}</td><td>${fmt(st.sdr,1)}</td><td>${sgn(st.mx,0)}</td><td>${sgn(st.my,0)}</td></tr>`).join("");
  const pleins = rows.filter(r => r.st.n), f = (pleins[0] || rows[0]).st, l = (pleins[pleins.length-1] || rows[0]).st;
  if (msgEl && f.n && l.n){
    const d = (l.avg ?? NaN) - (f.avg ?? NaN);
    msgEl.className = "msg"; msgEl.textContent = Math.abs(d) < 0.25 ? `Niveau stable entre la 1re et la dernière série (${fmt(f.avg,2)} → ${fmt(l.avg,2)} pts/coup).`
      : d < 0 ? `Baisse de ${fmt(-d,2)} pt/coup entre la 1re et la dernière série : piste fatigue ou concentration.` : `Progression de ${fmt(d,2)} pt/coup de la 1re à la dernière série : l'échauffement compte.`;
  }
}
/** @type {(() => void)[]} v44 : fonctions appelées après chaque mise à jour de l'affichage (barre Stand, brouillon) */
const apresRefresh = [];
/** @param {() => void} f */
const surRefresh = f => { apresRefresh.push(f); };
function refresh(){
  render();
  if (lot && !lot.running && lot.items[lot.k] && !$("lotNav").hidden) lotShowNav();   // v30 : compteur et ⚠ suivent les corrections
  const cal_mm = calMm(), dist = distM();
  const shots = currentShots(), st = computeStats(shots, cal_mm, dist);
  const ld = state.lastDetect, nS = nbCoups();
  let info = (state.curSeries ? `Série ${state.curSeries+1} · ` : "") + st.n + (st.n>1?" impacts":" impact");
  if (ld) info += ` · ${ld.blobs} trous · ${state.detectMode==="couleur"?"trou modèle":"auto"}`;
  const nCur = state.holes.filter(h => (h.s||0) === state.curSeries).length, miss = nS ? nS - nCur : 0;
  const nEst = state.holes.filter(h => (h.s||0) === state.curSeries && h.est).length;
  if (nEst) info += ` · ${nEst} estimé${nEst>1?"s":""}`;
  if (miss) info += miss > 0 ? ` · ${miss} non localisé${miss>1?"s":""}` : ` · ${-miss} de trop`;
  const mm_ = $("missMsg");
  const nDif = state.holes.filter(h => (h.s||0) === state.curSeries && h.est && h.diff).length, nDec = nEst - nDif;
  const estTxt = (nDec ? `${nDec} coup${nDec>1?"s":""} tombé${nDec>1?"s":""} dans une déchirure : position estimée d'après ce qu'elle a gagné depuis la photo précédente (cercle${nDec>1?"s":""} en pointillé). ` : "")
    + (nDif ? `${nDif} coup${nDif>1?"s":""} placé${nDif>1?"s":""} là où la cible s'est assombrie depuis la photo précédente, sans trou net (cercle${nDif>1?"s":""} en pointillé). ` : "")
    + (nEst ? `Vérifie-${nEst>1?"les":"le"} sur la cible et déplace-${nEst>1?"les":"le"} si besoin : un cercle déplacé devient plein. ` : "");
  mm_.className = "msg"; mm_.textContent = estTxt + (miss > 0
    ? `${miss} coup${miss>1?"s":""} sur ${nS} sans trou propre : ${miss>1?"ils sont passés":"il est passé"} dans un trou existant. ${miss>1?"Ils ne sont pas comptés":"Il n'est pas compté"} : ajoute-${miss>1?"les":"le"} à la main si tu sais où.`
    : miss < 0 ? `${-miss} impact${miss<-1?"s":""} de plus que les ${nS} coups annoncés : supprime les fausses détections.` : "");
  $("pickTxt").textContent = state.holeHue != null ? "Revenir en auto" : "Trou modèle";
  $("nInfo").textContent = info;
  $("hueSw").style.background = state.detectMode==="couleur" && state.holeHueUsed!=null ? `hsl(${state.holeHueUsed} 55% 45%)` : "transparent";
  $("sTot").textContent = String(st.total); $("sOf").textContent = "/ " + st.n*10;
  // v43, score honnête : fourchette du total et coups à vérifier
  const fo = fourchette(shots, cal_mm, Math.max(0, miss)), sr = $("sRange"), db = $("douteBox");
  sr.hidden = fo.lo === fo.hi; sr.textContent = `entre ${fo.lo} et ${fo.hi}` + (fo.doutes.length ? ` · ${fo.doutes.length} coup${fo.doutes.length>1?"s":""} à vérifier` : "") + (miss > 0 ? ` · ${miss} non localisé${miss>1?"s":""}` : "");
  // v52 : cercles en pointillé (position estimée ou trou groupé découpé) : un toucher sur ✓ confirme la position (le cercle devient
  // plein, comme après un déplacement), ✕ retire l'impact. Le coup compte déjà avant d'être confirmé : rien ne change au total.
  const pt = pointilles().filter(i => !state.holes[i].avis), av = avisEnAttente();   // v54 : un coup en attente du second avis n'a qu'une ligne, la sienne
  db.hidden = !fo.doutes.length && !pt.length && !av.length;
  db.innerHTML = (fo.doutes.length ? `<h3>À vérifier : bord à moins de ${fmt(DOUTE_MM,0)} mm d'un cordon</h3>` + fo.doutes.map(d => { const a = Math.min(d.pts, d.alt), b = Math.max(d.pts, d.alt);
    return `<div class="drow"><span>Coup ${d.i+1}, série ${(state.holes[d.i]?.s||0)+1} · ${fmt(d.near,2)} mm du cordon ${a}/${b}, compté ${d.pts}</span><button class="voir" data-voir="${d.i}">Voir</button><button data-i="${d.i}" data-v="${a}" aria-label="Compter ${a}">${a}</button><button data-i="${d.i}" data-v="${b}" aria-label="Compter ${b}">${b}</button></div>`; }).join("") : "")
    + (pt.length ? `<h3>À confirmer : cercle${pt.length>1?"s":""} en pointillé</h3>` + pt.map(i => { const h = state.holes[i];
      const pq = pqTexte(h);
      return `<div class="drow"><span>Coup ${i+1}, série ${(h.s||0)+1} · ${pq}</span><button class="voir" data-voir="${i}" data-pt="1">Voir</button><button data-ok="${i}" aria-label="Confirmer la position du coup ${i+1}">✓</button><button data-del="${i}" aria-label="Retirer le coup ${i+1}">✕</button></div>`; }).join("")
      + `<p class="note" style="margin:4px 0 0">✓ : le trou est bien là, le cercle devient plein. ✕ : ce n'est pas un trou. Mal placé : « Déplacer » puis fais-le glisser.</p>` : "")
    + (av.length ? `<h3>Second avis : ${av.length} à examiner</h3>` + av.map(a => { const q = avisQuestion(a), id = a.t === "oubli" ? `o${a.j}` : `t${a.i}`;
      return `<div class="drow"><span><b style="color:${AVIS_C[avisGenre(a)]}">${AVIS_SIGNE[avisGenre(a)]}</b> ${q.titre}${a.t === "trou" && (state.holes[a.i]?.split || state.holes[a.i]?.est) ? ` · ${pqTexte(state.holes[a.i])}` : ""}</span><button class="voir" data-avis-voir="${id}">Voir</button><button class="oui" data-avis-oui="${id}" aria-label="Oui, ${q.oui}">Oui</button><button class="non" data-avis-non="${id}" aria-label="Non, ${q.non}">Non</button></div>`; }).join("")
      + `<p class="note" style="margin:4px 0 0">Rien n'est ajouté, retiré ni déplacé sans ta réponse. Le score reste celui de l'appli tant que tu n'as pas répondu : un trou peut-être oublié n'est pas compté, un trou douteux l'est.</p>` : "");
  $("sDec").textContent = st.n ? fmt(st.dec,1) : "–";
  $("sAvg").textContent = st.n ? fmt(st.avg,2) : "–";
  $("sX").textContent = st.n ? String(st.x) : "–";
  /** @type {[string, number | [number, number] | null | undefined, boolean?, boolean?][]} */
  const rows = [
    ["PMI horizontal", st.mx, true], ["PMI vertical", st.my, true], ["Décalage PMI", st.off],
    ["Écart-type H", st.sdx], ["Écart-type V", st.sdy], ["Écart-type radial", st.sdr], ["↳ fourchette 95 %", st.sdrCI, false, true],
    ["Rayon moyen", st.mr], ["R50 · 50 % des coups", st.r50], ["R90 · 90 % des coups", st.r90], ["Groupement", st.es]
  ];
  $("dispBody").innerHTML = rows.map(([l,v,signed,ci]) => {
    if (ci){ const w = Array.isArray(v) ? v : null;
      /** @param {number | null} a @param {number | null} b @param {number} d */
      const r = (a,b,d) => a==null ? "–" : `${fmt(a,d)}–${fmt(b,d)}`;
      return `<tr><td class="muted">${l}</td><td>${w?r(w[0],w[1],0):"–"}</td><td>${w?r(st.toMoa(w[0]),st.toMoa(w[1]),1):"–"}</td><td>${w?r(st.toMrad(w[0]),st.toMrad(w[1]),2):"–"}</td></tr>`; }
    const f = signed ? sgn : fmt, x = typeof v === "number" ? v : undefined;
    return `<tr><td>${l}</td><td>${f(x,1)}</td><td>${st.n?f(st.toMoa?.(x),2):"–"}</td><td>${st.n?f(st.toMrad?.(x),2):"–"}</td></tr>`;
  }).join("");
  // correction de visée : sur le cœur du groupement (sans les coups écartés)
  const corr = $("corr");
  if (st.n >= 1){
    const faC = analyzeFliers(shots, cal_mm, dist, $("fHand").value);
    const base = faC && faC.fliers.length ? faC.core : st;
    const cv_ = clicVal() ?? 0, unit = $("fUnit").value;
    /** @param {number} v */
    const ang = v => unit==="moa" ? st.toMoa(v) : st.toMrad(v);
    // un décalage inférieur à 2 erreurs-types n'est pas distinguable du hasard (partHausse, commune au nuage cumulé depuis la v56)
    /** @param {number | undefined} v0 @param {number | undefined} sd @param {boolean} horiz */
    const part = (v0, sd, horiz) => { const v = v0 ?? NaN;
      return partHausse(v, base.n >= 3 && sd ? sd/Math.sqrt(base.n) : null, horiz, cv_ > 0 && dist > 0 ? Math.round(Math.abs(ang(v) ?? 0)/cv_) : null); };
    corr.innerHTML = `Réglage de la hausse${faC && faC.fliers.length ? ` (calculé sans ${faC.fliers.length>1?"les "+faC.fliers.length+" coups écartés":"le coup écarté"})` : ""} : ${part(base.mx, base.sdx, true)}, ${part(base.my, base.sdy, false)}.`;
    corr.hidden = false;
  } else corr.hidden = true;
  const fa = analyzeFliers(shots, cal_mm, dist, $("fHand").value);
  const fb = $("flyBox");
  if (!fa) fb.innerHTML = `<p class="muted" style="margin:0">Il faut au moins 5 impacts pour repérer les coups écartés.</p>`;
  else {
    let h = fa.fliers.length
      ? `<ul class="flyl">${fa.fliers.map(f => `<li><b>#${f.i+1}</b><b>${fmt(f.d,0)} mm à ${f.hour} h · ${fmt(f.ratio,1)} σ</b><span>${f.label}</span></li>`).join("")}</ul>`
      : `<p style="margin:0">Aucun coup écarté : tous les impacts sont dans ${fmt(fa.lim,0)} mm autour du cœur du groupement.</p>`;
    if (fa.fliers.length){
      const a = fa.all, c = fa.core;
      h += `<div class="cmp"><div><span>Groupement</span><strong>${fmt(a.es,0)} → ${fmt(c.es,0)} mm</strong></div><div><span>Écart-type radial</span><strong>${fmt(a.sdr,1)} → ${fmt(c.sdr,1)} mm</strong></div><div><span>Points</span><strong>${a.total} (${fmt(a.avg,2)}/coup)</strong></div><div><span>Sans les écartés</span><strong>${fmt(c.avg,2)}/coup</strong></div></div>`;
    }
    if (fa.axis) h += `<div class="axis">Dispersion ${fa.axis.dir} dominante (rapport ${fmt(fa.axis.k,1)}) : ${fa.axis.label}.</div>`;
    fb.innerHTML = h;
  }
  /** @param {Point} p mm */
  const clock = p => { const r = Math.hypot(p.x,p.y); if (r < 4) return "centre"; let h = Math.round(((90 - Math.atan2(p.y,p.x)*180/Math.PI + 360) % 360)/30) % 12; return (h||12) + " h"; };
  $("shotBody").innerHTML = shots.map((p,i) => { const sc = scoreShot(p, cal_mm), h = state.holes[i];
    return `<tr class="${h.split?"split":""}${fa&&fa.flags[i]?" fly":""}"><td>${i+1}</td><td><span class="sw" style="background:${serColor(h.s)}"></span> ${(h.s||0)+1}</td><td>${clock(p)}</td><td>${sgn(p.x)}</td><td>${sgn(p.y)}</td><td class="pt${sc.forced?" forced":""}" data-i="${i}" title="Toucher pour corriger à la jauge">${sc.pts}${sc.x?"<span class='muted'>x</span>":""}${sc.forced?" ✎":sc.near<DOUTE_MM?"<span class='jg'>≈</span>":""}</td><td>${fmt(sc.dec,1)}</td></tr>`; }).join("")
    || `<tr><td colspan="7" class="muted" style="text-align:center;font-family:var(--body)">Aucun impact</td></tr>`;
  // choix de la série pour un impact ajouté à la main
  const ns = state.curSeries + 1, sel = $("fAddSer"), cur = sel.value;
  $("addSerWrap").hidden = ns < 2;
  // v45 : une série de plus (photo suivante) : l'ajout à la main passe sur elle (restait sur la série 1 depuis la v28).
  // Une série de moins (photo annulée) : garde le choix s'il existe encore. La revue d'un lot choisit sa série après refresh.
  if (sel.options.length !== ns){ const plus = ns > sel.options.length; sel.innerHTML = Array.from({length:ns}, (_,k) => `<option value="${k}">série ${k+1}</option>`).join(""); sel.value = !plus && cur !== "" && +cur < ns ? cur : String(state.curSeries); }
  $("bSave").disabled = st.n === 0; $("bRapport").disabled = st.n === 0;
  renderSeries(shots, state.holes.map(h=>h.s||0), cal_mm, dist, $("serCard"), $("serBody"), $("serMsg"), state.sample ? 0 : (state.curSeries||0) + 1);
  for (const f of apresRefresh) f();
}
$("shotBody").addEventListener("click", e => {
  const td = e.target instanceof Element ? e.target.closest("td.pt") : null; if (!(td instanceof HTMLElement)) return;
  const i = Number(td.dataset.i), h = state.holes[i], cal = getCal(); if (!h || !cal) return;
  const m = imgToMm(cal, h.x, h.y), auto = scoreOf(Math.hypot(m.x, m.y), calMm()).pts;
  pushUndo();
  // cycle : calculé → un point de moins → un point de plus → calculé
  if (h.o == null) h.o = auto > 0 ? auto - 1 : auto + 1;
  else if (h.o < auto && auto < 10) h.o = auto + 1;
  else delete h.o;
  refresh();
});
// v43 : coups à vérifier. « Voir » cadre la photo sur le coup et trace le cordon ; un chiffre fixe ses points (comme la jauge, h.o).
$("douteBox").addEventListener("click", e => {
  const b = e.target instanceof Element ? e.target.closest("button") : null; if (!(b instanceof HTMLElement)) return;
  if (b.dataset.voir != null) return montreCoup(Number(b.dataset.voir), b.dataset.pt == null);
  const idAvis = b.dataset.avisVoir ?? b.dataset.avisOui ?? b.dataset.avisNon;
  if (idAvis != null){ const a = avisDe(idAvis); if (!a) return;
    if (b.dataset.avisVoir != null){ const pa = avisPoint(a); if (pa) cadre(pa, false); return; }
    return repondAvis(a, b.dataset.avisOui != null); }
  if (b.dataset.ok != null) return confirmeTrou(Number(b.dataset.ok));
  if (b.dataset.del != null){ const i = Number(b.dataset.del); if (!state.holes[i]) return; pushUndo(); state.holes.splice(i, 1); state.cordonVu = 0; refresh(); return; }
  const h = state.holes[Number(b.dataset.i)]; if (!h || b.dataset.v == null) return;
  pushUndo(); h.o = Number(b.dataset.v); fit(); refresh();
});
/** v52 : indices des impacts dessinés en pointillé (position estimée, ou découpés dans un trou groupé) */
const pointilles = () => state.holes.flatMap((h, i) => h.est || h.split ? [i] : []);
/** v54 : nature d'un cercle en pointillé, en clair. @param {Trou} h */
const pqTexte = h => h.est && h.diff ? "placé où la cible s'est assombrie" : h.est ? "position estimée dans une déchirure" : "séparé d'un trou groupé";
/** v52 : confirme d'un toucher la position d'un impact en pointillé ; le cercle devient plein (comme après un déplacement). @param {number} i */
function confirmeTrou(i){
  const h = state.holes[i]; if (!h || !(h.est || h.split)) return;
  // v54 : confirmer la position répond aussi au second avis s'il doutait de ce coup (garder, laisser où il est)
  pushUndo(); state.holes[i] = {...h, split:false, est:false, diff:false, avis: undefined, vers: undefined}; state.cordonVu = 0; fermeAvis(); refresh();
}
/** @param {number} i @param {boolean} [cordon] trace aussi le cordon le plus proche (coup près d'un cordon) */
function montreCoup(i, cordon = true){
  const h = state.holes[i]; if (h) cadre(h, cordon);
}
/** Cadre la photo sur un point (px image), zoom × 4. @param {Point} h @param {boolean} cordon */
function cadre(h, cordon){
  const cal = getCal(); if (!cal || !state.img) return;
  fit();
  const m = imgToMm(cal, h.x, h.y), s = Math.hypot(m.x, m.y) - calMm()/2;
  state.cordonVu = cordon ? ZONE_W*Math.max(1, Math.round(s/ZONE_W)) : 0;
  const r = stage.getBoundingClientRect(), p = toScreen(h);
  state.view.ox += r.width/2 - p.x; state.view.oy += r.height/2 - p.y;
  zoomAt(4, r.width/2, r.height/2);
  stage.scrollIntoView({block: "nearest"});
}
/** @type {const} */ (["fCal","fDist","fClick","fUnit","fHand"]).forEach(id => $(id).addEventListener("input", () => { saveSettings(); refresh(); }));
// la valeur du clic appartient à l'arme : la modifier met à jour l'arme choisie dans la liste du tireur
// (on ne redessine pas les boutons : ce « change » part quand on quitte le champ, souvent en touchant une autre arme,
// et un bouton remplacé à cet instant perdrait le toucher)
/** @type {const} */ (["fClick","fUnit"]).forEach(id => $(id).addEventListener("change", () => { const a = armeCourante(); if (!a) return;
  a.click = clicVal(); a.unit = $("fUnit").value; saveTireurs();
  const el = $("presets").querySelector(`.chip[data-i="${tireurs[curTireur].armes.indexOf(a)}"] .chiplbl`); if (el) el.textContent = armeLabel(a); }));
$("fArme").addEventListener("input", () => { saveSettings(); markPreset(); });
$("fCal").addEventListener("change", markPreset);
/** @type {const} */ (["fMun","fPos"]).forEach(id => $(id).addEventListener("change", saveSettings));

// ---------- v53 : second avis (YOLOX) ----------
// Un modèle entraîné sur les cibles de l'utilisateur relit la photo (src/second-avis.js) et la compare aux trous de l'appli
// (src/avis.js) : trous peut-être oubliés (cercle orange « + », pas comptés), trous douteux (cercle jaune « ? », comptés) et
// trous à recentrer (violet « ↔ », flèche vers le centre proposé). Chaque proposition attend un oui ou un non de l'utilisateur,
// par un toucher sur le cercle ou dans le cadre « À vérifier » ; rien ne change sans sa réponse. « Annuler » revient en arrière.
/** @typedef {{t: "oubli", j: number} | {t: "trou", i: number}} AvisRef */
/** @type {AvisRef | null} */ let avisOuvert = null;
let avisEnCours = false;
/** @returns {AvisRef[]} propositions en attente : trous oubliés, puis impacts douteux ou à recentrer */
const avisEnAttente = () => [...(state.avisOublis || []).map((_, j) => /** @type {AvisRef} */ ({t: "oubli", j})),
  ...state.holes.flatMap((h, i) => h.avis ? [/** @type {AvisRef} */ ({t: "trou", i})] : [])];
/** @param {AvisRef} a @returns {"oubli" | "doute" | "recentrer"} */
const avisGenre = a => a.t === "oubli" ? "oubli" : state.holes[a.i]?.avis || "doute";
/** @param {string} id « o3 » (trou proposé 3) ou « t5 » (impact 5) @returns {AvisRef | null} */
function avisDe(id){
  const n = Number(id.slice(1)); if (!Number.isInteger(n) || n < 0) return null;
  if (id[0] === "o") return (state.avisOublis || [])[n] ? {t: "oubli", j: n} : null;
  return id[0] === "t" && state.holes[n]?.avis ? {t: "trou", i: n} : null;
}
/** @param {AvisRef} a @returns {Point | null} px image */
const avisPoint = a => a.t === "oubli" ? (state.avisOublis || [])[a.j] || null : state.holes[a.i] || null;
/** @param {AvisRef} a */
function avisQuestion(a){
  const g = avisGenre(a), n = a.t === "trou" ? a.i + 1 : 0;
  const t = a.t === "trou" ? state.holes[a.i] : undefined, aussi = t && (t.split || t.est) ? " Le cercle est aussi en pointillé : ta réponse vaut pour les deux." : "";   // v54
  if (g === "oubli") return {titre: "Trou peut-être oublié", question: "Le second avis voit ici un trou que l'appli n'a pas compté. Est-ce un impact ?", oui: "ajouter", non: "ignorer"};
  if (g === "doute") return {titre: `Coup ${n}, douteux`, question: `Le second avis ne voit pas de trou sous le coup ${n}. Est-ce bien un impact ?${aussi}`, oui: "garder", non: "retirer"};
  return {titre: `Coup ${n}, à recentrer`, question: `Le second avis place le coup ${n} un peu à côté, au bout de la flèche. Le déplacer ?${aussi}`, oui: "déplacer", non: "laisser"};
}
/** Proposition sous le doigt (repère écran), ou null. @param {Point} p @returns {AvisRef | null} */
function avisPres(p){
  /** @type {AvisRef | null} */ let best = null; let bd = holeHitR();
  /** @param {Point} q @param {AvisRef} a */
  const essai = (q, a) => { const s = toScreen(q), d = Math.hypot(s.x - p.x, s.y - p.y); if (d < bd){ bd = d; best = a; } };
  (state.avisOublis || []).forEach((o, j) => essai(o, {t: "oubli", j}));
  state.holes.forEach((h, i) => { if (!h.avis) return; essai(h, {t: "trou", i}); if (h.vers) essai(h.vers, {t: "trou", i}); });
  return best;
}
/** Question « oui / non » posée près du doigt. @param {AvisRef} a @param {Point} p repère écran */
function ouvreAvis(a, p){
  const q = avisQuestion(a), pop = $("avisPop"), r = stage.getBoundingClientRect();
  avisOuvert = a;
  $("avisQ").textContent = q.question; $("avisOui").textContent = `Oui, ${q.oui}`; $("avisNon").textContent = `Non, ${q.non}`;
  pop.hidden = false;
  const w = pop.offsetWidth, hh = pop.offsetHeight;
  pop.style.left = `${Math.max(8, Math.min(r.width - w - 8, p.x - w/2))}px`;
  pop.style.top = `${p.y + 28 + hh < r.height ? p.y + 28 : Math.max(8, p.y - 28 - hh)}px`;
}
function fermeAvis(){ avisOuvert = null; $("avisPop").hidden = true; }
/** @param {AvisRef} a @param {boolean} oui */
function repondAvis(a, oui){
  fermeAvis();
  if (a.t === "oubli"){
    const o = (state.avisOublis || [])[a.j]; if (!o) return;
    pushUndo(); state.avisOublis = (state.avisOublis || []).filter((_, j) => j !== a.j);
    if (oui) state.holes.push({x: o.x, y: o.y, s: state.curSeries, manual: true});
  } else {
    const h = state.holes[a.i]; if (!h || !h.avis) return;
    pushUndo();
    // v54 : une seule réponse suffit. Pour un coup aussi en pointillé (séparé d'un trou groupé, ou position estimée), garder le
    // coup ou le laisser où il est confirme aussi sa position, comme ✓ (13/12 : coups 5, 8, 10 et 11 demandaient deux réponses)
    const vu = {avis: undefined, vers: undefined, split: false, est: false, diff: false};
    if (h.avis === "doute"){ if (oui) state.holes[a.i] = {...h, ...vu}; else state.holes.splice(a.i, 1); }
    else state.holes[a.i] = oui && h.vers ? {...h, ...vu, x: h.vers.x, y: h.vers.y, manual: true} : {...h, ...vu};
  }
  state.cordonVu = 0; refresh();
}
$("avisOui").onclick = () => { if (avisOuvert) repondAvis(avisOuvert, true); };
$("avisNon").onclick = () => { if (avisOuvert) repondAvis(avisOuvert, false); };
$("avisFerme").onclick = fermeAvis;
$("bAvis").onclick = async () => {
  const img = state.img, cal = getCal(), h = $("hint"), b = $("bAvis");
  if (avisEnCours || !img || occupe()) return;
  if (state.sample){ h.innerHTML = "<b>Second avis :</b> importe d'abord la photo de ta cible."; return; }
  if (!cal || state.calSuspect){ h.innerHTML = "<b>Second avis :</b> cale d'abord la cible (« Recaler le visuel »)."; return; }
  avisEnCours = true; b.disabled = true; fermeAvis();
  const analyse = "<b>Second avis :</b> relecture de la photo, quelques secondes…";
  h.innerHTML = analyse;
  // v60 : durée affichée avec le résultat. Le chrono part une fois le moteur et le modèle prêts : la première fois, leur
  // téléchargement (environ 49 Mo) et leur préparation, une fois par ouverture de la page, ne sont pas comptés.
  /** @param {number} part */
  const suivi = part => { h.innerHTML = part < 1
      ? `<b>Second avis :</b> téléchargement du modèle, ${Math.round(100*part)} %. Environ 49 Mo, une seule fois : il reste ensuite sur le téléphone, même au stand sans réseau.`
      : analyse; };
  try {
    await chargerModele(suivi);
    const t0 = performance.now();
    const dets = await detecterYolox(img, suivi);
    const calN = getCal();
    if (state.img !== img || !calN) return;   // photo changée ou calage perdu pendant le calcul : ce second avis ne vaut plus
    const trous = state.holes.map(t => imgToMm(calN, t.x, t.y));
    const jugeables = state.holes.map(t => (t.s || 0) === state.curSeries && !t.manual);
    // hors du carton (rayon 250 mm), le modèle peut voir la pince ou le bord : on ne propose rien
    const dmm = dets.map(d => ({...imgToMm(calN, d.x, d.y), c: d.c})).filter(d => Math.hypot(d.x, d.y) < 250);
    const r = secondAvis(trous, jugeables, dmm);
    pushUndo();
    state.holes = state.holes.map(t => t.avis ? {...t, avis: undefined, vers: undefined} : t);
    for (const i of r.doutes) state.holes[i] = {...state.holes[i], avis: "doute"};
    for (const q of r.recentrer){ const p = mmToImg(calN, q.x, q.y); state.holes[q.i] = {...state.holes[q.i], avis: "recentrer", vers: {x: p.x, y: p.y}}; }
    state.avisOublis = r.oublis.map(o => { const p = mmToImg(calN, o.x, o.y); return {x: p.x, y: p.y, c: o.c}; });
    state.avisImg = img;
    const n = r.oublis.length + r.doutes.length + r.recentrer.length;
    /** @param {number} k @param {string} s @param {string} p */
    const pl = (k, s, p) => `${k} ${k > 1 ? p : s}`;
    const duree = `<b>Second avis</b> (${((performance.now() - t0)/1000).toFixed(1).replace(".", ",")} s) :`;
    h.innerHTML = !n ? `${duree} d'accord avec l'appli sur tous les trous.`
      : `${duree} ${[r.oublis.length ? pl(r.oublis.length, "trou peut-être oublié", "trous peut-être oubliés") : "", r.doutes.length ? pl(r.doutes.length, "trou douteux", "trous douteux") : "",
        r.recentrer.length ? pl(r.recentrer.length, "trou à recentrer", "trous à recentrer") : ""].filter(Boolean).join(", ")}. Touche un cercle en pointillé pour répondre oui ou non (liste dans « À vérifier »). Rien ne change sans ta réponse.`;
    refresh();
  } catch (e) {
    h.innerHTML = `<b>Second avis indisponible :</b> ${esc(msgErreur(e))}. ` + (navigator.onLine === false
      ? "La première fois, il faut du réseau pour télécharger le modèle (environ 49 Mo)." : "Tu peux réessayer ; l'appli compte comme avant.");
  } finally { avisEnCours = false; b.disabled = !!(lot && !lot.running && lot.k !== lot.items.length - 1); }
};

export { avisEnAttente, avisPoint, avisQuestion, repondAvis, currentShots, photosDeLaSeance, quartDe, surAvantPhoto, surRefresh, fit, lot, lotEnd, lotShow, makeSample, occupe, refresh, renderSeries, resize, setImage, stage, toScreen };
