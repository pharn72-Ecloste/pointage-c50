// @ts-check
// Pointage C50 : module « score ». Code sorti tel quel de index.html en v38 (modules natifs, sans compilation).
import { MOA_PER_MRAD, R_X, ZONE_W, fmt } from "./commun.js";

// ---------- scoring ----------
/**
 * Points d'un impact selon la règle du cordon (bord de l'ogive).
 * @param {number} rmm distance du centre de l'impact au centre de la cible, mm
 * @param {number} cal diamètre de l'ogive, mm
 * @returns {{pts: number, dec: number, x: boolean}}
 */
function scoreOf(rmm, cal){
  const s = rmm - cal/2;            // bord du trou le plus proche du centre
  if (s > 10*ZONE_W) return {pts:0, dec:0, x:false};
  const pts = s <= ZONE_W ? 10 : Math.max(0, 11 - Math.ceil(s/ZONE_W));
  let dec = Math.floor((11 - s/ZONE_W)*10 + 1e-9)/10;
  dec = Math.min(10.9, dec); if (dec < 1) dec = 0;
  return {pts, dec, x: s <= R_X};
}

// Intervalle de confiance à 95 % d'un écart-type (loi du χ², approximation de Wilson-Hilferty)
/** @param {number} df @param {number} z */
function chi2q(df, z){ const a = 2/(9*df); return df*Math.pow(1 - a + z*Math.sqrt(a), 3); }
/** @param {number | null | undefined} sd @param {number} df @returns {[number, number] | null} */
function sigmaCI(sd, df){ if (!(df>=2) || sd==null) return null; return [sd*Math.sqrt(df/chi2q(df, 1.959964)), sd*Math.sqrt(df/chi2q(df, -1.959964))]; }
// Points d'un impact : calculés, sauf si le tireur les a corrigés à la jauge (p.o).
// near = distance en mm entre le bord du trou et le cordon le plus proche ; sous DOUTE_MM (1 mm, v43), le coup est « à vérifier ».
/** @param {Coup} p @param {number} cal diamètre de l'ogive, mm @returns {PointsCoup} */
function scoreShot(p, cal){
  const r = Math.hypot(p.x, p.y), a = scoreOf(r, cal), sEdge = r - cal/2;
  // v36 : le cordon du centre (0) n'existe pas (un coup à 0,3 mm du centre affichait « ≈ ») ; le cordon du 10 intérieur (12,5 mm)
  // ne change pas les points (10 des deux côtés), donc ne déclenche pas « ≈ »
  const near = sEdge > 0 && sEdge < 10*ZONE_W + 1 ? Math.abs(sEdge - ZONE_W*Math.max(1, Math.round(sEdge/ZONE_W))) : 99;
  if (p.o == null) return {...a, auto:a.pts, near, forced:false};
  return {pts:p.o, dec: p.o > a.pts ? p.o : Math.min(10.9, p.o + 0.9), x: p.o === 10 && a.x, auto:a.pts, near, forced:true};
}
// v43, score honnête : un coup dont le bord passe à moins de DOUTE_MM d'un cordon est « à vérifier ». Mesuré le 23/12/2026 sur
// les 5 séances papier du banc (18 séries, 110 coups) : les 2 seules erreurs de cordon de l'appli avaient le bord à 0,45 et
// 0,52 mm ; à 0,4 mm (le « ≈ » d'avant) aucune n'était signalée, à 1 mm les deux, pour environ 0,7 coup à vérifier par série.
const DOUTE_MM = 1;
/**
 * Points du coup s'il tombait de l'autre côté du cordon le plus proche (bornés à 0–10).
 * @param {Coup} p @param {number} cal diamètre de l'ogive, mm
 */
function autreCote(p, cal){
  const s = Math.hypot(p.x, p.y) - cal/2, pts = scoreOf(Math.hypot(p.x, p.y), cal).pts;
  const k = Math.max(1, Math.round(s/ZONE_W));
  return Math.max(0, Math.min(10, pts === 11 - k ? 10 - k : 11 - k));
}
/**
 * Fourchette du total : les coups à vérifier (près d'un cordon, points non corrigés à la main) peuvent valoir les points de
 * l'autre côté du cordon ; chaque coup annoncé mais non localisé peut valoir de 0 à 10. Un faux trou compté n'est pas couvert.
 * @param {Coup[]} shots @param {number} cal diamètre de l'ogive, mm @param {number} nonLoc coups annoncés non localisés
 * @returns {{total: number, lo: number, hi: number, doutes: {i: number, pts: number, alt: number, near: number}[]}}
 */
function fourchette(shots, cal, nonLoc){
  let total = 0, lo = 0, hi = 0;
  /** @type {{i: number, pts: number, alt: number, near: number}[]} */
  const doutes = [];
  shots.forEach((p, i) => {
    const sc = scoreShot(p, cal); total += sc.pts;
    if (sc.forced || !(sc.near < DOUTE_MM)) return;
    const alt = autreCote(p, cal); if (alt === sc.pts) return;
    doutes.push({i, pts: sc.pts, alt, near: sc.near});
    lo += Math.min(0, alt - sc.pts); hi += Math.max(0, alt - sc.pts);
  });
  return {total, lo: total + lo, hi: total + hi + 10*Math.max(0, nonLoc || 0), doutes};
}
/** @param {CoupSauve[]} sh @returns {Coup[]} */
const toPts = sh => sh.map(([x,y,sr,o]) => o != null ? {x, y, o} : {x, y});
/**
 * @param {Coup[]} shots
 * @param {number} cal diamètre de l'ogive, mm
 * @param {number} dist distance de tir, m (0 ou absente : pas de conversion en mrad ni en MOA)
 * @returns {Stats}
 */
function computeStats(shots, cal, dist){
  const n = shots.length;
  const k = dist > 0 ? 1/dist : null;   // mm/m = mrad
  /** @type {Stats} */
  const out = {n, total:0, dec:0, x:0,
    toMrad: v => (k==null||v==null) ? null : v*k,
    toMoa: v => (k==null||v==null) ? null : v*k*MOA_PER_MRAD};
  shots.forEach(p => { const sc = scoreShot(p, cal); out.total += sc.pts; out.dec += sc.dec; if (sc.x) out.x++; });
  if (!n) return out;
  const mx = shots.reduce((a,p)=>a+p.x,0)/n, my = shots.reduce((a,p)=>a+p.y,0)/n;
  out.mx = mx; out.my = my; out.off = Math.hypot(mx,my); out.avg = out.total/n;
  if (n >= 2){
    let sx=0, sy=0, mr=0, es=0;
    shots.forEach(p => { sx += (p.x-mx)**2; sy += (p.y-my)**2; mr += Math.hypot(p.x-mx,p.y-my); });
    for (let i=0;i<n;i++) for (let j=i+1;j<n;j++){ const d = Math.hypot(shots[i].x-shots[j].x, shots[i].y-shots[j].y); if (d>es){ es=d; out.esI=i; out.esJ=j; } }
    out.sdx = Math.sqrt(sx/(n-1)); out.sdy = Math.sqrt(sy/(n-1));
    out.sdr = Math.hypot(out.sdx, out.sdy); out.mr = mr/n; out.es = es;
    out.sdrCI = n >= 3 ? sigmaCI(out.sdr, 2*(n-1)) : null;
    const rr = rayons(shots, mx, my); out.r50 = rr.r50; out.r90 = rr.r90;
  }
  return out;   // v40 : toMrad et toMoa sont posés à la création (même calcul, l'objet est complet dès le départ)
}

// v52 : R50 et R90, rayons du plus petit cercle centré sur le PMI qui contient au moins 50 % et 90 % des centres d'impact
// (le ⌈p·n⌉-ième rayon dans l'ordre croissant, sans interpolation : le cercle contient vraiment ces coups). Tant qu'il y a moins de
// 10 coups, R90 est le rayon du coup le plus éloigné du PMI. Idée reprise de l'appli d'un camarade, calcul écrit ici.
/**
 * @param {Point[]} shots mm @param {number} mx @param {number} my PMI, mm
 * @returns {{r50: number, r90: number}}
 */
function rayons(shots, mx, my){
  const r = shots.map(p => Math.hypot(p.x - mx, p.y - my)).sort((a, b) => a - b), n = r.length;
  /** @param {number} q */
  const k = q => r[Math.min(n, Math.max(1, Math.ceil(q*n - 1e-9))) - 1];
  return {r50: k(0.5), r90: k(0.9)};
}

// ---------- coups écartés (fliers) ----------
// Centre robuste = médiane des x et des y. Si les impacts suivent une loi normale circulaire,
// la distance au centre suit une loi de Rayleigh : médiane = 1,1774 σ, et P(r > 3σ) ≈ 1 %.
// Un impact au-delà de 3σ est donc très probablement une faute de tir plutôt que la dispersion normale.
/** @type {Record<number, string>} */
const CLOCK_R = {
  12:"poignet qui remonte : anticipation du recul", 1:"talon de la main qui pousse : anticipation", 2:"talon de la main qui pousse : anticipation",
  3:"pouce qui pousse, ou pas assez de doigt sur la détente", 4:"main qui se crispe au départ du coup", 5:"main qui se crispe au départ du coup",
  6:"poignet qui plonge : anticipation vers le bas", 7:"coup de doigt : lâcher brutal, détente arrachée", 8:"coup de doigt : lâcher brutal, détente arrachée",
  9:"trop de doigt sur la détente", 10:"suivi insuffisant, bras qui bouge au départ", 11:"suivi insuffisant, bras qui bouge au départ"
};
/** @param {number[]} a */
const median = a => { const b = a.slice().sort((x,y)=>x-y), m = b.length>>1; return b.length%2 ? b[m] : (b[m-1]+b[m])/2; };
/**
 * @param {Coup[]} shots
 * @param {number} cal diamètre de l'ogive, mm
 * @param {number} dist distance, m
 * @param {string} hand "droite" ou "gauche"
 */
function analyzeFliers(shots, cal, dist, hand){
  const n = shots.length; if (n < 5) return null;
  const cx = median(shots.map(p=>p.x)), cy = median(shots.map(p=>p.y));
  const r = shots.map(p => Math.hypot(p.x-cx, p.y-cy));
  const sigma = Math.max(cal/2, median(r)/1.1774), lim = 3*sigma;
  const flags = r.map(v => v > lim);
  const core = shots.filter((p,i)=>!flags[i]);
  const cs = computeStats(core, cal, dist);
  /** @type {{i: number, d: number, ratio: number, hour: number, label: string | undefined}[]} */
  const fl = [];
  shots.forEach((p,i) => { if (!flags[i]) return;
    const dx = p.x - (cs.mx ?? NaN), dy = p.y - (cs.my ?? NaN);   // core n'est jamais vide (au moins la moitié des coups sous la médiane)
    let deg = (90 - Math.atan2(dy,dx)*180/Math.PI + 360) % 360, h = Math.round(deg/30) % 12; if (h===0) h = 12;
    const hr = hand === "gauche" ? (12 - h) || 12 : h;   // miroir pour un gaucher
    fl.push({i, d: Math.hypot(dx,dy), ratio: r[i]/sigma, hour:h, label: CLOCK_R[hr]});
  });
  const all = computeStats(shots, cal, dist);
  let axis = null;
  if (cs.sdx && cs.sdy){
    if (cs.sdy/cs.sdx >= 1.6) axis = {dir:"verticale", k:cs.sdy/cs.sdx, label:"respiration mal bloquée au départ du coup, ou bras qui s'affaisse"};
    else if (cs.sdx/cs.sdy >= 1.6) axis = {dir:"horizontale", k:cs.sdx/cs.sdy, label:"pression latérale du doigt sur la détente ou prise en main irrégulière"};
  }
  return {cx, cy, sigma, lim, flags, fliers: fl, core: cs, all, axis};
}

// ---------- réglage de la hausse (v56 : règle commune à l'onglet Analyse et au nuage cumulé) ----------
/**
 * Texte d'une composante du réglage. Un décalage inférieur à 2 erreurs-types n'est pas distinguable du hasard : « dans le bruit ».
 * @param {number} v décalage du PMI, mm (x vers la droite ou y vers le haut)
 * @param {number | null} se erreur-type de ce décalage, mm ; null : pas de test (trop peu de coups), la correction est donnée
 * @param {boolean} horiz composante horizontale (sinon verticale)
 * @param {number | null} clics nombre de clics, ou null si la valeur d'un clic ou la distance manque
 * @param {number} [seuil] nombre d'erreurs-types à dépasser (2 sur une séance ; v57 : t de Student sur le nuage cumulé)
 * @returns {string} HTML (aucun texte venu de l'utilisateur)
 */
function partHausse(v, se, horiz, clics, seuil = 2){
  const pos = horiz ? "à droite" : "vers le haut", neg = horiz ? "à gauche" : "vers le bas";
  if (se != null && !(Math.abs(v) > seuil*se)) return `pas de correction ${horiz?"horizontale":"verticale"} (${fmt(Math.abs(v),0)} mm, dans le bruit)`;
  let t = `${fmt(Math.abs(v),0)} mm ${v>0 ? neg : pos}`;
  if (clics != null) t += ` · <b>${clics} clics</b>`;
  return t;
}
// v57 : t de Student bilatéral à 95 %, selon les degrés de liberté (table classique ; au-delà de 30, 1,96)
const T975 = [NaN, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.160, 2.145, 2.131,
  2.120, 2.110, 2.101, 2.093, 2.086, 2.080, 2.074, 2.069, 2.064, 2.060, 2.056, 2.052, 2.048, 2.045, 2.042];
/** @param {number} df @returns {number} */
const studentT975 = df => df < 1 ? NaN : df <= 30 ? T975[Math.floor(df)] : 1.96;
/**
 * v57 : bruit du réglage de la hausse sur un nuage de plusieurs séances. Une journée = une seule mesure (les séances d'un même jour,
 * même lumière, même tenue, se ressemblent) : le décalage est la moyenne des PMI de journée (une vieille journée de 30 coups ne pèse
 * pas plus qu'une récente de 15). Erreur-type = la plus grande de celle des coups
 * (σ/√n) et de celle des PMI de journée (écart-type entre journées / √k) ; seuil = t de Student à k − 1 degrés de liberté.
 * Moins de 2 journées : rien à comparer, pas de seuil (k est rendu pour que l'appelant le dise).
 * @param {{x: number, y: number}[]} pts coups gardés (sans les écartés) @param {string[]} jours date de chaque coup
 * @returns {{k: number, mx: number, my: number, seX: number, seY: number, seCoupsX: number, seCoupsY: number, seuil: number} | {k: number}}
 */
function bruitJournees(pts, jours){
  /** @type {Map<string, {x: number[], y: number[]}>} */ const par = new Map();
  pts.forEach((p, i) => { const j = jours[i]; let q = par.get(j); if (!q){ q = {x: [], y: []}; par.set(j, q); } q.x.push(p.x); q.y.push(p.y); });
  const k = par.size, n = pts.length;
  if (k < 2 || n < 3) return {k};
  const moy = /** @param {number[]} a */ a => a.reduce((s, v) => s + v, 0) / a.length;
  const sd = /** @param {number[]} a */ a => { const m = moy(a); return Math.sqrt(a.reduce((s, v) => s + (v - m)**2, 0) / (a.length - 1)); };
  const qs = [...par.values()], mjx = qs.map(q => moy(q.x)), mjy = qs.map(q => moy(q.y));
  const seCoupsX = sd(pts.map(p => p.x)) / Math.sqrt(n), seCoupsY = sd(pts.map(p => p.y)) / Math.sqrt(n);
  return {k, mx: moy(mjx), my: moy(mjy), seCoupsX, seCoupsY,
    seX: Math.max(seCoupsX, sd(mjx) / Math.sqrt(k)), seY: Math.max(seCoupsY, sd(mjy) / Math.sqrt(k)), seuil: studentT975(k - 1)};
}
/** @param {number} v @param {number} d */
const fmtN = (v, d) => isFinite(v) ? v.toFixed(d).replace(".", ",") : "–";

export { DOUTE_MM, analyzeFliers, bruitJournees, partHausse, studentT975, autreCote, computeStats, fourchette, rayons, scoreOf, scoreShot, sigmaCI, toPts };
