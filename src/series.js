// @ts-check
// Pointage C50 : module « series ». Code sorti tel quel de index.html en v38 (modules natifs, sans compilation).
import { $, ctx2d, nbCoups, state } from "./commun.js";
import { getCal, handlesFrom, imgToMm, mmToImg } from "./calage.js";
import { GRID_C, GRID_N, detectHoles } from "./detection.js";

// recale la nouvelle photo sur la précédente (petite rotation et décalage) grâce aux trous déjà présents
// Orientation de la cible sur la photo : angle (°, sens trigonométrique, repère du calage) de chacun des quatre « 9 »
// blancs imprimés sur les axes, entre 30 et 45 mm du centre. Entre deux photos de la même cible, la différence de ces
// angles donne la rotation, même quand tous les trous sont groupés au centre (une rotation les déplace alors trop peu
// pour être mesurée sur eux : 4 à 5° d'erreur sur la séance DDM4).
/** @param {Calage | null} cal @returns {(number | null)[] | null} écart angulaire (°) de chaque « 9 » à son axe, null si illisible */
function digitAngles(cal){
  const img = state.img; if (!cal || !img) return null;
  const corners = [[-46,-46],[46,-46],[-46,46],[46,46]].map(([x,y]) => mmToImg(cal, x, y));
  const bx0 = Math.max(0, Math.floor(Math.min(...corners.map(p=>p.x)))), by0 = Math.max(0, Math.floor(Math.min(...corners.map(p=>p.y))));
  const bx1 = Math.min(img.width-1, Math.ceil(Math.max(...corners.map(p=>p.x)))), by1 = Math.min(img.height-1, Math.ceil(Math.max(...corners.map(p=>p.y))));
  if (bx1-bx0 < 10 || by1-by0 < 10) return null;
  const bw = bx1-bx0+1, d = ctx2d(img).getImageData(bx0, by0, bw, by1-by0+1).data;
  /** @param {number} x @param {number} y @returns {number} */
  const L = (x,y) => { const xi = Math.round(x)-bx0, yi = Math.round(y)-by0; if (xi<0||yi<0||xi>=bw||yi>by1-by0) return -1; const j = (yi*bw+xi)*4; return (d[j]*77+d[j+1]*150+d[j+2]*29)>>8; };
  /** @type {number[][]} */ const samp = [];
  for (const a0 of [0,90,180,270]) for (let a=a0-12; a<=a0+12; a+=0.1) for (let r=30; r<=45; r+=0.25){
    const t = a*Math.PI/180, p = mmToImg(cal, r*Math.cos(t), r*Math.sin(t)), v = L(p.x, p.y); if (v >= 0) samp.push([a0, a, v]); }
  if (samp.length < 1000) return null;
  const vs = samp.map(q => q[2]).sort((x,y)=>x-y), med = vs[vs.length>>1], hi = vs[Math.floor(vs.length*0.99)];
  if (hi - med < 60) return null;                       // pas de chiffre blanc sur fond noir (photo trop sombre, autre modèle)
  const thr = med + 0.5*(hi - med);
  return [0,90,180,270].map(a0 => { let sa=0, n=0; for (const [b,a,v] of samp) if (b===a0 && v > thr){ sa += a; n++; } return n >= 30 ? sa/n - a0 : null; });
}
// v58 : sens de la cible sur la photo, par quart de tour. Une cible posée à plat et photographiée d'au-dessus arrive souvent
// couchée : le téléphone ne sait plus comment il est tenu et écrit une orientation fausse dans la photo (S21, 27/12 : quatre
// photos de travers d'un quart de tour étiquetées « tournée de 180° »). On lit les douze chiffres blancs du visuel (9, 8 et 7
// sur les quatre axes), imprimés droits quelle que soit leur place : un chiffre est plus haut que large (dispersion de son
// encre), ce qui dit si la cible est droite ou couchée ; un « 7 » a son encre en haut (la barre), ce qui dit dans quel sens.
// Mesuré le 28/12 sur les 72 photos du banc tournées dans les quatre sens (288 cas) : 280 justes, 8 sans réponse, 0 faux ;
// sur 86 photos reçues : 5 redressées (4 couchées du 27/12, 1 tête en bas d'un camarade), toutes justes à l'œil, 0 faux.
/**
 * @param {Calage | null} cal
 * @returns {0 | 1 | 2 | 3 | null} quarts de tour à appliquer à la photo, dans le sens des aiguilles d'une montre, pour la
 *   remettre droite (0 : déjà droite) ; null si les chiffres ne le disent pas assez nettement
 */
function quartsPourRedresser(cal){
  const img = state.img; if (!cal || !img) return null;
  const HALF = 9, ST = 0.3, N = Math.round(2*HALF/ST) + 1;
  // fenêtre de lecture : carré de 200 mm autour du centre
  const coins = [[-100,-100],[100,-100],[-100,100],[100,100]].map(([x,y]) => mmToImg(cal, x, y));
  const bx0 = Math.max(0, Math.floor(Math.min(...coins.map(p=>p.x)))), by0 = Math.max(0, Math.floor(Math.min(...coins.map(p=>p.y))));
  const bx1 = Math.min(img.width-1, Math.ceil(Math.max(...coins.map(p=>p.x)))), by1 = Math.min(img.height-1, Math.ceil(Math.max(...coins.map(p=>p.y))));
  if (bx1-bx0 < 10 || by1-by0 < 10) return null;
  const bw = bx1-bx0+1, bh = by1-by0+1, d = ctx2d(img).getImageData(bx0, by0, bw, bh).data;
  /** @param {number} x @param {number} y @returns {number} */
  const L = (x, y) => { const xi = Math.round(x)-bx0, yi = Math.round(y)-by0; if (xi<0||yi<0||xi>=bw||yi>=bh) return NaN;
    const j = (yi*bw+xi)*4; return d[j]*0.3 + d[j+1]*0.59 + d[j+2]*0.11; };
  /** @type {{r: number, E: number, Tv: number, Tu: number}[]} */ const chiffres = [];
  for (const r of [37.5, 62.5, 87.5]) for (const [ax, ay] of [[1,0],[0,1],[-1,0],[0,-1]]){
    const g = new Float32Array(N*N); let manque = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++){
      const p = mmToImg(cal, r*ax - HALF + i*ST, r*ay + HALF - j*ST), v = L(p.x, p.y); g[j*N+i] = v; if (v !== v) manque++; }
    if (manque > N*N*0.05) continue;                                  // chiffre hors de la photo
    const vs = Array.from(g).filter(x => x === x).sort((a, b) => a - b), med = vs[vs.length >> 1], hi = vs[Math.floor(vs.length*0.98)];
    if (hi - med < 40) continue;                                      // pas de chiffre blanc lisible
    const seuil = med + 0.5*(hi - med);
    /** @type {number[]} */ const us = [], vv = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (g[j*N+i] > seuil){ us.push(-HALF + i*ST); vv.push(HALF - j*ST); }
    const n = us.length; if (n < 30) continue;
    const mu = us.reduce((a, b) => a + b, 0)/n, mv = vv.reduce((a, b) => a + b, 0)/n;
    let suu = 0, svv = 0; for (let k = 0; k < n; k++){ suu += (us[k]-mu)**2; svv += (vv[k]-mv)**2; }
    const su = [...us].sort((a, b) => a - b), sv = [...vv].sort((a, b) => a - b);
    /** @param {number[]} a @param {number} f */ const q = (a, f) => a[Math.floor(f*(a.length-1))];
    const u0 = q(su, 0.02), u1 = q(su, 0.98), v0 = q(sv, 0.02), v1 = q(sv, 0.98);
    chiffres.push({r, E: (svv - suu)/(svv + suu), Tv: (mv - (v0+v1)/2)/Math.max(1, v1-v0), Tu: (mu - (u0+u1)/2)/Math.max(1, u1-u0)});
  }
  /** @param {number[]} a */ const med = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
  if (chiffres.length < 6) return null;
  const E = med(chiffres.map(c => c.E));
  if (Math.abs(E) < 0.15 || chiffres.filter(c => Math.sign(c.E) === Math.sign(E)).length < 0.75*chiffres.length) return null;
  const sept = chiffres.filter(c => c.r === 87.5).map(c => E > 0 ? c.Tv : c.Tu);
  if (sept.length < 2) return null;
  const T = med(sept);
  if (Math.abs(T) < 0.05 || sept.filter(t => Math.sign(t) === Math.sign(T)).length < Math.max(2, sept.length - 1)) return null;
  // haut de la cible : en haut (0), en bas (2), à droite (3 quarts dans le sens des aiguilles), à gauche (1)
  return E > 0 ? (T > 0 ? 0 : 2) : (T > 0 ? 3 : 1);
}
/**
 * Photo tournée de q quarts de tour dans le sens des aiguilles d'une montre (nouveau canvas).
 * @param {HTMLCanvasElement} c @param {number} q @returns {HTMLCanvasElement}
 */
function tourneCanvas(c, q){
  q = ((q % 4) + 4) % 4; if (!q) return c;
  const o = document.createElement("canvas"); o.width = q % 2 ? c.height : c.width; o.height = q % 2 ? c.width : c.height;
  const x = ctx2d(o, false); x.translate(o.width/2, o.height/2); x.rotate(q*Math.PI/2); x.drawImage(c, -c.width/2, -c.height/2);
  return o;
}
// Orientation de la cible, mesure principale depuis la v22 : image « polaire » des trois anneaux de chiffres blancs
// (9, 8 et 7, entre 29 et 96 mm du centre) sur 360°. On cherche le décalage angulaire qui superpose au mieux celle de la
// photo précédente (corrélation). Le centre des pixels blancs des quatre « 9 » (digitAngles) se laissait tirer par un trou
// ou par le bord de sa fenêtre : sur la séance du 23/10, il manquait 0,3 à 0,5° à chaque photo, et l'erreur s'accumulait
// jusqu'à 2,2° sur la photo 6. Les trois anneaux, corrélés séparément, donnent le même angle à 0,05° près sur les 5 séances.
const RING_BANDS = [[29, 46], [54, 71], [79, 96]], RING_NA = 1800;     // pas angulaire 0,2°, pas radial 1 mm
/** @param {Calage | null} cal @returns {Float32Array | null} luminance des trois anneaux, RING_NA valeurs par mm de rayon */
function ringPolar(cal){
  const img = state.img; if (!cal || !img) return null;
  const pts = []; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [r0, r1] of RING_BANDS) for (let r = r0; r <= r1; r++) for (let k = 0; k < RING_NA; k++){
    const t = k/RING_NA*2*Math.PI, p = mmToImg(cal, r*Math.cos(t), r*Math.sin(t)); pts.push(p);
    if (p.x < x0) x0 = p.x; if (p.y < y0) y0 = p.y; if (p.x > x1) x1 = p.x; if (p.y > y1) y1 = p.y; }
  const bx0 = Math.max(0, Math.floor(x0)), by0 = Math.max(0, Math.floor(y0));
  const bx1 = Math.min(img.width-1, Math.ceil(x1)), by1 = Math.min(img.height-1, Math.ceil(y1));
  if (bx1-bx0 < 10 || by1-by0 < 10) return null;
  const bw = bx1-bx0+1, d = ctx2d(img).getImageData(bx0, by0, bw, by1-by0+1).data;
  const v = new Float32Array(pts.length);
  pts.forEach((p, i) => { const xi = Math.round(p.x)-bx0, yi = Math.round(p.y)-by0;
    if (xi<0||yi<0||xi>=bw||yi>by1-by0){ v[i] = NaN; return; } const j = (yi*bw+xi)*4; v[i] = d[j]*0.3 + d[j+1]*0.59 + d[j+2]*0.11; });
  return v;
}
// Rotation (°, sens trigonométrique) qui amène les anneaux de la photo précédente sur ceux de cette photo, avec la
// corrélation obtenue ; null si les anneaux ne se ressemblent pas assez (photo floue, autre modèle de cible).
/** @param {Float32Array | null | undefined} A @param {Float32Array | null | undefined} B @returns {{deg: number, corr: number} | null} */
function ringRotation(A, B){
  if (!A || !B || A.length !== B.length) return null;
  const rows = A.length/RING_NA;
  /** @param {number} s décalage, pas de 0,2° @returns {number} corrélation */
  const ncc = s => { let sa=0, sb=0, saa=0, sbb=0, sab=0, n=0;
    for (let r = 0; r < rows; r++){ const o = r*RING_NA;
      for (let k = 0; k < RING_NA; k++){ const a = A[o+k], b = B[o + (k + s + RING_NA) % RING_NA]; if (a !== a || b !== b) continue;
        sa+=a; sb+=b; saa+=a*a; sbb+=b*b; sab+=a*b; n++; } }
    if (n < 1000) return -1; const den = Math.sqrt((saa - sa*sa/n)*(sbb - sb*sb/n)); return den > 0 ? (sab - sa*sb/n)/den : -1; };
  let best = [-2, 0];
  for (let s = -40; s <= 40; s += 2){ const c = ncc(s); if (c > best[0]) best = [c, s]; }       // ± 8°, pas de 0,4°
  for (let s = best[1]-2; s <= best[1]+2; s++){ const c = ncc(s); if (c > best[0]) best = [c, s]; }
  if (best[0] < 0.3) return null;
  const cm = ncc(best[1]-1), cp = ncc(best[1]+1), den = cm - 2*best[0] + cp, off = den < 0 ? (cm - cp)/(2*den) : 0;
  return {deg: (best[1] + off)*360/RING_NA, corr: best[0]};
}
// Recalage par l'image (v30) : relief (gradient de luminance) de la cible, relevé tous les 0,5 mm dans le repère du
// calage (x à droite, y vers le bas, comme les trous) entre 15 et 105 mm du centre : cordons, chiffres, bords des trous.
// Le décalage qui superpose au mieux celui de la photo précédente remplace, quand la rotation vient des anneaux, celui
// que donnaient les trous seuls : sur le 06/11 (zoom changé, photos floues), ces derniers s'égaraient de 2 à 4 mm et
// tous les chiffres imprimés devenaient de « nouveaux trous ».
const TEX_STEP = 0.5; let TEX_ALIGN = !window.__noTex;
/** @param {Calage | null} cal @param {number} half mm @returns {ReleveLum | null} */
function lumRaster(cal, half){
  const img = state.img; if (!cal || !img) return null;
  const n = Math.round(2*half/TEX_STEP) + 1, v = new Float32Array(n*n).fill(NaN);
  const cs = [[-half,-half],[half,-half],[-half,half],[half,half]].map(([x,y]) => mmToImg(cal, x, -y));
  const bx0 = Math.max(0, Math.floor(Math.min(...cs.map(p=>p.x)))), by0 = Math.max(0, Math.floor(Math.min(...cs.map(p=>p.y))));
  const bx1 = Math.min(img.width-1, Math.ceil(Math.max(...cs.map(p=>p.x)))), by1 = Math.min(img.height-1, Math.ceil(Math.max(...cs.map(p=>p.y))));
  if (bx1-bx0 < 10 || by1-by0 < 10) return null;
  const bw = bx1-bx0+1, bh = by1-by0+1, d = ctx2d(img).getImageData(bx0, by0, bw, bh).data;
  const fld = img.field;          // champ de l'oculaire : hors du cercle, rien n'est relevé
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++){
    const p = mmToImg(cal, -half + i*TEX_STEP, half - j*TEX_STEP), xi = Math.round(p.x) - bx0, yi = Math.round(p.y) - by0;
    if (xi < 0 || yi < 0 || xi >= bw || yi >= bh) continue;
    if (fld && Math.hypot(p.x - fld.cx, p.y - fld.cy) > fld.R*0.97) continue;
    const k = (yi*bw + xi)*4; v[j*n + i] = d[k]*0.3 + d[k+1]*0.59 + d[k+2]*0.11; }
  return {n, half, v};
}
/** @param {Calage | null} cal @param {number} half mm @returns {ReleveGrad | null} */
function texGrad(cal, half){
  const L = lumRaster(cal, half); if (!L) return null; const {n, v} = L;
  const g = new Float32Array(n*n).fill(NaN);
  for (let j = 1; j < n-1; j++) for (let i = 1; i < n-1; i++){ const o = j*n + i;
    const gx = v[o+1] - v[o-1], gy = v[o+n] - v[o-n]; if (gx === gx && gy === gy) g[o] = Math.hypot(gx, gy); }
  return {n, half, g};
}
// points du relief de la photo précédente : [x, y, poids centré], dans l'anneau 15–105 mm
/** @param {ReleveGrad | null} T @returns {Float32Array | null} */
function texPoints(T){
  if (!T) return null; /** @type {number[]} */ const pts = [];
  for (let j = 0; j < T.n; j++) for (let i = 0; i < T.n; i++){ const v = T.g[j*T.n + i]; if (v !== v) continue;
    const x = -T.half + i*TEX_STEP, y = -T.half + j*TEX_STEP, r = Math.hypot(x, y); if (r < 15 || r > 105) continue; pts.push(x, y, v); }
  if (pts.length < 3*20000) return null;
  let m = 0; for (let k = 2; k < pts.length; k += 3) m += pts[k]; m /= pts.length/3;
  for (let k = 2; k < pts.length; k += 3) pts[k] -= m;
  return new Float32Array(pts);
}
// meilleur décalage (mm, repère des trous) pour une rotation th donnée ; null si le pic n'est pas net
/** @param {Float32Array | null | undefined} P points de texPoints @param {ReleveGrad | null} C @param {number} th rotation, rad @returns {{tx: number, ty: number, pic: number} | null} */
function texShift(P, C, th){
  if (!P || !C) return null;
  const co = Math.cos(th), sn = Math.sin(th), n = C.n, h = C.half, inv = 1/TEX_STEP;
  /** @param {number} tx @param {number} ty @param {number} [pas] */
  const score = (tx, ty, pas = 3) => { let s = 0;
    for (let k = 0; k < P.length; k += pas){ const x = P[k], y = P[k+1];
      const i = Math.round((co*x - sn*y + tx + h)*inv), j = Math.round((sn*x + co*y + ty + h)*inv);
      if (i < 0 || j < 0 || i >= n || j >= n) continue; const g = C.g[j*n + i]; if (g === g) s += P[k+2]*g; }
    return s; };
  /** @type {number[]} */ const S = [];
  const R = 4, m = Math.round(2*R*inv) + 1; let best = [-Infinity, 0, 0];
  // recherche grossière sur un point sur cinq (temps divisé par cinq sur téléphone), puis tous les points autour du pic
  for (let b = 0; b < m; b++) for (let a = 0; a < m; a++){ const v = score(-R + a*TEX_STEP, -R + b*TEX_STEP, 15); S.push(v); if (v > best[0]) best = [v, a, b]; }
  const [, a0, b0] = best; if (!(best[0] > 0) || a0 === 0 || b0 === 0 || a0 === m-1 || b0 === m-1) return null;
  // netteté : le pic doit dominer nettement la valeur moyenne de la zone de recherche
  const mean = S.reduce((s, v) => s + v, 0)/S.length; if (best[0] < mean*1.25) return null;
  /** @type {Record<string, number>} */ const F = {};
  /** @param {number} a @param {number} b */
  const at = (a, b) => F[a + "," + b] ?? (F[a + "," + b] = score(-R + a*TEX_STEP, -R + b*TEX_STEP)), v0 = at(a0, b0);
  /** @param {number} l @param {number} c @param {number} r */
  const sub = (l, c, r) => { const den = l - 2*c + r; return den < 0 ? Math.max(-0.5, Math.min(0.5, (l - r)/(2*den))) : 0; };
  const dx = sub(at(a0-1, b0), v0, at(a0+1, b0)), dy = sub(at(a0, b0-1), v0, at(a0, b0+1));
  return {tx: -R + (a0 + dx)*TEX_STEP, ty: -R + (b0 + dy)*TEX_STEP, pic: +(best[0]/mean).toFixed(2)};
}
// Ce qui a changé depuis la photo précédente (v30) : luminance des deux photos, recalées, relevée tous les 0,5 mm,
// lissée sur 1,5 mm ; assombrissement corrigé de l'écart local de lumière (médiane par carrés de 10 mm).
/** @param {Float32Array} v @param {number} n */
function boxBlur(v, n){ const o = new Float32Array(n*n).fill(NaN);
  for (let j = 1; j < n-1; j++) for (let i = 1; i < n-1; i++){ let s = 0, c = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++){ const x = v[(j+b)*n + i + a]; if (x === x){ s += x; c++; } }
    if (c >= 6) o[j*n + i] = s/c; }
  return o; }
/** @returns {CarteDiff | null} */
function diffMap(){
  const P = state.prevLum, C = lumRaster(getCal(), 110); if (!P || !C || P.n !== C.n) return null;
  const n = C.n, a = boxBlur(P.v, n), b = boxBlur(C.v, n), D = new Float32Array(n*n).fill(NaN), B = 20;
  for (let k = 0; k < n*n; k++) if (a[k] === a[k] && b[k] === b[k]) D[k] = a[k] - b[k];
  /** @param {number[]} arr */
  const med = arr => { arr.sort((x, y) => x - y); return arr[arr.length >> 1]; };
  for (let J = 0; J < n; J += B) for (let I = 0; I < n; I += B){ /** @type {number[]} */ const q = [];
    for (let j = J; j < Math.min(n, J+B); j++) for (let i = I; i < Math.min(n, I+B); i++){ const x = D[j*n + i]; if (x === x) q.push(x); }
    if (q.length < 40) continue; const m = med(q);
    for (let j = J; j < Math.min(n, J+B); j++) for (let i = I; i < Math.min(n, I+B); i++) D[j*n + i] -= m; }
  /** @type {number[]} */ const all = []; for (let k = 0; k < n*n; k += 3) if (D[k] === D[k]) all.push(Math.abs(D[k]));
  if (all.length < 1000) return null;
  const thr = Math.max(15, 5*1.4826*med(all));
  return {n, half: C.half, D, thr, cur: b};
}
// surface (mm²) assombrie depuis la photo précédente dans un disque (repère mm de la cible, y vers le haut)
/** @param {CarteDiff | null} M @param {number} x @param {number} y @param {number} rad mm @param {boolean} [clair] éclairci au lieu d'assombri @returns {number | null} */
function changeArea(M, x, y, rad, clair){
  if (!M) return null; const {n, half, D, thr} = M; let c = 0;
  const i0 = Math.round((x - rad + half)/TEX_STEP), i1 = Math.round((x + rad + half)/TEX_STEP);
  const j0 = Math.round((half - y - rad)/TEX_STEP), j1 = Math.round((half - y + rad)/TEX_STEP);
  for (let j = Math.max(0, j0); j <= Math.min(n-1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(n-1, i1); i++){
    const xx = -half + i*TEX_STEP, yy = half - j*TEX_STEP; if ((xx-x)**2 + (yy-y)**2 > rad*rad) continue;
    if (clair ? D[j*n + i] < -thr : D[j*n + i] > thr) c++; }
  return c*TEX_STEP*TEX_STEP;
}
// ---------- v31 : ce qui a changé de COULEUR depuis l'image précédente (longue-vue) ----------
// Le 15/11 (fond clair derrière la cible), à travers la longue-vue, un trou du visuel noir n'était pas plus sombre : un
// peu plus clair et brun. La v30 n'en voyait aucun sur 10 (écart de luminosité 8 à 17, noyé sous les chiffres et cordons
// blancs, 66 à 76). Le 06/11 (fond sombre), un trou assombrissait. Un trou change donc toujours la couleur ou la
// luminosité de l'endroit où il tombe ; les chiffres et les cordons, eux, ne changent pas, à condition d'égaliser le flou
// des deux images. Mesuré hors appli : le plus fort changement est le vrai coup 25 fois sur 28 paires (06/11) et 5 sur 6
// (15/11). On relève Lab tous les 0,5 mm dans le repère de la cible (même grille que lumRaster).
const COL_HALF = 125, COL_KL = 0.3; let COL_RATIO = Number(window.__colRatio) || 1.2;
let COL_FLOOR = 10, COL_KEEP = 9, COL_DIGIT = 0.5, COL_OLD = Number(window.__colOld) || 0.8;
/** @param {number} c 0–255 */
function srgbLin(c){ c /= 255; return c <= 0.04045 ? c/12.92 : Math.pow((c + 0.055)/1.055, 2.4); }
const SRGB_LUT = (() => { const t = new Float32Array(256); for (let i = 0; i < 256; i++) t[i] = srgbLin(i); return t; })();
/** @param {number} r @param {number} g @param {number} b @returns {number[]} L, a, b */
function labOf(r, g, b){
  const R = SRGB_LUT[r], G = SRGB_LUT[g], B = SRGB_LUT[b];
  const x = (0.4124*R + 0.3576*G + 0.1805*B)/0.95047, y = 0.2126*R + 0.7152*G + 0.0722*B, z = (0.0193*R + 0.1192*G + 0.9505*B)/1.08883;
  /** @param {number} t */
  const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787*t + 16/116, fx = f(x), fy = f(y), fz = f(z);
  return [116*fy - 16, 500*(fx - fy), 200*(fy - fz)];
}
/** @param {Calage | null} cal @param {number} [half] mm @param {HTMLCanvasElement | null} [img] @returns {ReleveCouleur | null} */
function colorRaster(cal, half = COL_HALF, img = state.img){
  if (!cal || !img) return null;
  const n = Math.round(2*half/TEX_STEP) + 1, N = n*n, L = new Float32Array(N).fill(NaN), A = new Float32Array(N).fill(NaN), B = new Float32Array(N).fill(NaN);
  const W = img.width, H = img.height, d = ctx2d(img).getImageData(0, 0, W, H).data;
  const F = img.field, Fr = F ? F.r : null, NA = Fr ? Fr.length : 0;
  /** @param {number} x @param {number} y */
  const inField = (x, y) => { if (!F) return true; const X = x - F.cx, Y = y - F.cy;
    const rl = Fr && NA ? Fr[Math.round(((Math.atan2(Y, X) + 2*Math.PI) % (2*Math.PI)) / (2*Math.PI) * NA) % NA] : F.R;
    return Math.hypot(X, Y) < rl - 2*cal.pxmm; };
  const o = 0.125;    // quatre points par case de 0,5 mm : moyenne, pas un pixel isolé
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++){
    const xm = -half + i*TEX_STEP, ym = half - j*TEX_STEP; if (xm*xm + ym*ym > half*half) continue;
    let r = 0, g = 0, b = 0, c = 0;
    for (const [u, v] of [[-o,-o],[o,-o],[-o,o],[o,o]]){ const p = mmToImg(cal, xm + u, ym + v), x = Math.round(p.x), y = Math.round(p.y);
      if (x < 0 || y < 0 || x >= W || y >= H || !inField(p.x, p.y)) { c = -9; break; }
      const k = 4*(y*W + x); r += d[k]; g += d[k+1]; b += d[k+2]; c++; }
    if (c !== 4) continue;
    const lab = labOf(Math.round(r/4), Math.round(g/4), Math.round(b/4)), q = j*n + i; L[q] = lab[0]; A[q] = lab[1]; B[q] = lab[2]; }
  return {n, half, L, A, B};
}
// flou gaussien séparable d'un canal (NaN ignorés)
/** @param {Float32Array} v @param {number} n @param {number} sg écart-type, cases @returns {Float32Array} */
function gaussNaN(v, n, sg){
  if (!(sg > 0)) return v;
  const R = Math.ceil(2.5*sg);
  /** @type {number[]} */
  const w = []; for (let k = -R; k <= R; k++) w.push(Math.exp(-k*k/(2*sg*sg)));
  /** @param {Float32Array} src @param {boolean} horiz */
  const pass = (src, horiz) => { const out = new Float32Array(n*n).fill(NaN);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++){ const q = j*n + i; if (src[q] !== src[q]) continue; let s = 0, sw = 0;
      for (let k = -R; k <= R; k++){ const ii = horiz ? i+k : i, jj = horiz ? j : j+k; if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
        const x = src[jj*n + ii]; if (x === x){ s += w[k+R]*x; sw += w[k+R]; } }
      out[q] = s/sw; }
    return out; };
  return pass(pass(v, true), false);
}
// Recalage fin entre deux relevés (affine, Lucas-Kanade sur la luminosité floutée de 1 mm) : le recalage par l'image
// (texShift) ne corrige que rotation et décalage ; il reste jusqu'à 1 mm au bord du visuel (zoom, perspective), assez pour
// que le bord du noir passe pour un changement. Retourne C rééchantillonné sur P.
/** @param {Float32Array} v @param {number} n @param {number} x @param {number} y */
function sampleBil(v, n, x, y){ const i = Math.floor(x), j = Math.floor(y); if (i < 0 || j < 0 || i >= n-1 || j >= n-1) return NaN;
  const fx = x - i, fy = y - j, q = j*n + i, a = v[q], b = v[q+1], c = v[q+n], d = v[q+n+1];
  return a*(1-fx)*(1-fy) + b*fx*(1-fy) + c*(1-fx)*fy + d*fx*fy; }
/** @param {ReleveCouleur} P @param {ReleveCouleur} C @returns {ReleveCouleur} C recalé sur P, ou C tel quel */
function lkAlign(P, C){
  const n = C.n, N = n*n, c0 = (n-1)/2, pL = gaussNaN(P.L, n, 2), cL = gaussNaN(C.L, n, 2);
  let a = [0, 0, 0, 0, 0, 0];          // x' = x + a0 + a2·u + a3·v ; y' = y + a1 + a4·u + a5·v  (u, v centrés, en cases)
  /** @param {Float32Array} v @param {number[]} A */
  const warp = (v, A) => { const o = new Float32Array(N).fill(NaN);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++){ const u = i - c0, w = j - c0; o[j*n + i] = sampleBil(v, n, i + A[0] + A[2]*u + A[3]*w, j + A[1] + A[4]*u + A[5]*w); }
    return o; };
  for (let it = 0; it < 6; it++){
    const W = warp(cL, a), H = Array.from({length: 6}, () => new Float64Array(6)), g = new Float64Array(6);
    let mo = 0, mc = 0, k = 0; for (let q = 0; q < N; q += 5) if (pL[q] === pL[q] && W[q] === W[q]){ mo += pL[q]; mc += W[q]; k++; }
    if (k < 2000) return C; const off = (mo - mc)/k;
    for (let j = 2; j < n-2; j += 2) for (let i = 2; i < n-2; i += 2){ const q = j*n + i;
      const r = pL[q] - W[q] - off, gx = (W[q+1] - W[q-1])/2, gy = (W[q+n] - W[q-n])/2; if (!(r === r && gx === gx && gy === gy)) continue;
      if (Math.abs(r) > 25) continue;                      // trou nouveau, reflet : hors du calcul
      const u = i - c0, w = j - c0, J = [gx, gy, gx*u, gx*w, gy*u, gy*w];
      for (let m = 0; m < 6; m++){ g[m] += J[m]*r; for (let l = 0; l < 6; l++) H[m][l] += J[m]*J[l]; } }
    // résolution 6 × 6 (Gauss)
    const M = H.map((row, m) => [...row, g[m]]);
    for (let c = 0; c < 6; c++){ let piv = c; for (let r = c+1; r < 6; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
      [M[c], M[piv]] = [M[piv], M[c]]; if (Math.abs(M[c][c]) < 1e-9) return C;
      for (let r = 0; r < 6; r++) if (r !== c){ const f = M[r][c]/M[c][c]; for (let l = c; l < 7; l++) M[r][l] -= f*M[c][l]; } }
    const da = M.map((row, m) => row[6]/row[m]);
    a = a.map((v, m) => v + da[m]);
    if (Math.abs(da[0]) + Math.abs(da[1]) < 0.01) break; }
  if (Math.abs(a[0]) > 6 || Math.abs(a[1]) > 6 || a.slice(2).some(v => Math.abs(v) > 0.05)) return C;   // plus de 3 mm ou 5 % : refusé
  return {n, half: C.half, L: warp(C.L, a), A: warp(C.A, a), B: warp(C.B, a), lk: a};
}
// max / min glissants (carré de côté 2r+1), NaN ignorés
/** @param {Float32Array} v @param {number} n @param {number} r @param {boolean} isMax */
function slideExt(v, n, r, isMax){
  /** @param {Float32Array} src @param {boolean} horiz */
  const pass = (src, horiz) => { const out = new Float32Array(n*n).fill(NaN);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++){ let m = NaN;
      for (let k = -r; k <= r; k++){ const ii = horiz ? i+k : i, jj = horiz ? j : j+k; if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
        const x = src[jj*n + ii]; if (x === x && (m !== m || (isMax ? x > m : x < m))) m = x; }
      out[j*n + i] = m; }
    return out; };
  return pass(pass(v, true), false);
}
// Carte du changement : flou égalisé (on floute la plus nette des deux), lumière égalisée (médianes), écart de chaque case
// à la plage de valeurs de l'image précédente dans un voisinage de 0,5 mm (tolère un léger décalage), luminosité comptée à
// 30 %, puis moyenne sur un disque de 2,5 mm. Retourne aussi les maxima locaux (un tous les 5 mm), du plus fort au plus faible.
/** @param {ReleveCouleur | null | undefined} P @param {ReleveCouleur | null} C @returns {CarteCouleur | null} */
function colorDiff(P, C){
  if (!P || !C || P.n !== C.n) return null;
  const tA = performance.now(); C = lkAlign(P, C); const tB = performance.now();
  const n = C.n, half = C.half, N = n*n, ok = new Uint8Array(N);
  let cnt = 0; for (let q = 0; q < N; q++) if (P.L[q] === P.L[q] && C.L[q] === C.L[q]){ ok[q] = 1; cnt++; }
  if (cnt < 20000) return null;
  /** @type {number[]} */ const sample = []; for (let q = 0; q < N; q += 7) if (ok[q]) sample.push(q);
  /** @param {number[]} a */
  const med = a => { const s = Float32Array.from(a).sort(); return s[s.length >> 1]; };
  let pa = [P.L, P.A, P.B], ca = [C.L, C.A, C.B];
  // flou, par carrés de 20 mm (le flou d'une longue-vue varie dans le champ : le bas des photos du 15/11 est plus flou) :
  // on cherche qui flouter et de combien (0 à 1,5 mm) pour que les deux images s'y ressemblent le plus
  /** @type {Record<string, Float32Array>} */ const cacheP = {}, cacheC = {};
  const SG = [0, 1, 2, 3];
  /** @param {Float32Array[]} src @param {Record<string, Float32Array>} cache @param {number} k @param {number} c */
  const bl = (src, cache, k, c) => cache[k + "," + c] || (cache[k + "," + c] = SG[k] ? gaussNaN(src[c], n, SG[k]) : src[c]);
  const blurP = SG.map((_, k) => [0, 1, 2].map(c => ({get v(){ return bl(pa, cacheP, k, c); }})));
  const blurC = SG.map((_, k) => [0, 1, 2].map(c => ({get v(){ return bl(ca, cacheC, k, c); }})));
  const opts = [[0, 0]]; for (let k = 1; k < SG.length; k++) opts.push([k, 0], [0, k]);
  const T = 40, nt = Math.ceil(n/T), choice = new Uint8Array(nt*nt), stats = new Array(opts.length).fill(0);
  for (let tj = 0; tj < nt; tj++) for (let ti = 0; ti < nt; ti++){
    /** @type {number[]} */
    const qs = [];
    for (let j = tj*T; j < Math.min(n, (tj+1)*T); j += 2) for (let i = ti*T; i < Math.min(n, (ti+1)*T); i += 2) if (ok[j*n + i]) qs.push(j*n + i);
    if (qs.length < 50) continue; let bo = 0, be = Infinity;
    opts.forEach(([kp, kc], o) => { const P0 = blurP[kp][0].v, C0 = blurC[kc][0].v, e = med(qs.map(q => Math.abs(P0[q] - C0[q]))); if (e < be - 1e-6){ be = e; bo = o; } });
    choice[tj*nt + ti] = bo; stats[bo]++; }
  /** @param {number} q */
  const tileOf = q => { const i = q % n, j = (q/n)|0; return choice[Math.floor(j/T)*nt + Math.floor(i/T)]; };
  pa = [0, 1, 2].map(c => { const o = new Float32Array(N); for (let q = 0; q < N; q++) o[q] = blurP[opts[tileOf(q)][0]][c].v[q]; return o; });
  ca = [0, 1, 2].map(c => { const o = new Float32Array(N); for (let q = 0; q < N; q++) o[q] = blurC[opts[tileOf(q)][1]][c].v[q]; return o; });
  const best = [0, 0, 0]; { let k = 0; stats.forEach((v, o) => { if (v > stats[k]) k = o; }); best[1] = opts[k][1] ? 1 : 0; best[2] = opts[k][0] || opts[k][1] ? SG[opts[k][0] || opts[k][1]] : 0; }
  const tC = performance.now();
  const off = [0, 1, 2].map(c => med(sample.map(q => pa[c][q])) - med(sample.map(q => ca[c][q])));
  const lo = pa.map(v => slideExt(v, n, 1, false)), hi = pa.map(v => slideExt(v, n, 1, true));
  const E = new Float32Array(N);
  for (let q = 0; q < N; q++){ if (!ok[q]) continue; let s = 0;
    for (let c = 0; c < 3; c++){ const x = ca[c][q] + off[c]; let dd = x > hi[c][q] ? x - hi[c][q] : x < lo[c][q] ? x - lo[c][q] : 0;
      if (dd !== dd) dd = 0; s += c ? 4*dd*dd : COL_KL*(2.55*dd)**2; }
    E[q] = Math.sqrt(s); }
  // moyenne sur un carré de 5,5 mm (somme glissante), et validité : rien à moins de 5 mm du bord du champ ou de l'image
  const rD = 5, n1 = n+1, I = new Int32Array(n1*n1), Z = new Float64Array(n1*n1), S = new Float32Array(N).fill(NaN);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++){ const o = (j+1)*n1 + i+1, q = j*n + i;
    I[o] = (ok[q] ? 0 : 1) + I[o-n1] + I[o-1] - I[o-n1-1]; Z[o] = E[q] + Z[o-n1] + Z[o-1] - Z[o-n1-1]; }
  /** @param {Int32Array | Float64Array} A @param {number} i @param {number} j @param {number} r */
  const box = (A, i, j, r) => { const a = i-r, b = j-r, c = i+r+1, d = j+r+1; return A[d*n1 + c] - A[b*n1 + c] - A[d*n1 + a] + A[b*n1 + a]; };
  for (let j = 10; j < n-10; j++) for (let i = 10; i < n-10; i++){ if (box(I, i, j, 10) > 0) continue; S[j*n + i] = box(Z, i, j, rD)/((2*rD+1)**2); }
  // maxima locaux (un tous les 5 mm), seulement parmi les cases qui ont nettement changé
  /** @type {PicCouleur[]} */ const peaks = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++){ const v = S[j*n + i]; if (!(v >= 5)) continue; let top = true;
    for (let b = -10; b <= 10 && top; b++) for (let a = -10; a <= 10; a++){ const ii = i+a, jj = j+b; if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
      const w = S[jj*n + ii]; if (w > v || (w === v && (b < 0 || (b === 0 && a < 0)))){ top = false; break; } }
    if (top) peaks.push({x: -half + i*TEX_STEP, y: half - j*TEX_STEP, v, w: v}); }
  peaks.sort((a, b) => b.v - a.v);
  return {n, half, S, peaks, Ca: C, tm: [Math.round(tB-tA), Math.round(tC-tB), Math.round(performance.now()-tC)], lk: C.lk ? C.lk.map(v => +v.toFixed(3)) : null, flou: best[2] ? (best[1] ? "actuelle" : "précédente") + " floutée " + best[2]*TEX_STEP + " mm" : "aucun"};
}
// valeur du changement au point (mm) : maximum dans un disque de 3 mm
/** @param {CarteCouleur} M @param {number} x @param {number} y @param {number} [rad] mm */
function colAt(M, x, y, rad = 3){
  const {n, half, S} = M; let m = 0;
  const i0 = Math.round((x + half)/TEX_STEP), j0 = Math.round((half - y)/TEX_STEP), r = Math.round(rad/TEX_STEP);
  for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++){ if (a*a + b*b > r*r) continue; const i = i0+a, j = j0+b;
    if (i < 0 || j < 0 || i >= n || j >= n) continue; const v = S[j*n + i]; if (v > m) m = v; }
  return m;
}
// Contrôle par la photo précédente (v30, mode séries, photos prises à la longue-vue — champ de l'oculaire repéré —, et
// seulement quand le recalage par l'image a réussi). À 25 m derrière la longue-vue, le fond vu par un trou est sombre :
// un coup assombrit. Sur papier (11/10, 23/10) un trou peut au contraire éclaircir : la règle y faisait perdre 15 coups
// sur 60, elle n'est donc pas appliquée aux photos ordinaires. Sur le 06/11,
// un vrai coup assombrit 20 à 63 mm² dans un disque de 5,5 mm ; un chiffre imprimé ou un ancien trou repris à tort, au
// plus 22. Un nouvel impact sous DIFF_VETO mm² est écarté ; s'il manque des coups annoncés, les plus fortes zones
// assombries (au moins DIFF_ADD mm²) hors des impacts déjà placés deviennent des impacts, à la place des positions
// estimées dans les déchirures. Le nombre vient toujours de l'utilisateur.
let DIFF_ON = !window.__noDiff; const DIFF_VETO = 18, DIFF_ADD = 18, DIFF_R = 5.5;
/** @param {Trou[]} holes @returns {Trou[]} */
function diffRefine(holes){
  if (!DIFF_ON || !state.curSeries || !(state.img?.field || state.lvStrict) || !state.prevLum || !state.lastAlign || state.lastAlign.source !== "anneaux+image" || state.holeHue != null) return holes;
  const cal = getCal(); if (!cal) return holes;
  if (DIFF_COL && state.prevCol){ const r = colRefine(holes, cal); if (r) return r; }
  const M = diffMap(); if (!M) return holes;
  const nShots = nbCoups(), info = {veto: 0, ajout: 0};
  // un trou ne fait que s'assombrir ; un chiffre ou un cordon flou s'assombrit d'un côté et s'éclaircit de l'autre
  /** @param {number} x @param {number} y */
  const nouveau = (x, y) => { const d = changeArea(M, x, y, DIFF_R) ?? 0; return d >= DIFF_VETO && (changeArea(M, x, y, DIFF_R, true) ?? 0) < 0.9*d; };
  let kept = holes.filter(h => { if (h.est || h.manual) return true; const m = imgToMm(cal, h.x, h.y); return nouveau(m.x, m.y); });
  info.veto = holes.length - kept.length;
  const real = kept.filter(h => !h.est), est = kept.filter(h => h.est);
  let missing = nShots ? nShots - real.length : 0;
  if (missing > 0){
    // zones assombries : somme glissante sur un carré de 9 mm, maxima pris un à un
    const {n, half, D, thr} = M, C = new Float32Array((n+1)*(n+1));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++){ const o = (j+1)*(n+1) + i+1; C[o] = (D[j*n + i] > thr ? 1 : 0) + C[o-n-1] + C[o-1] - C[o-n-2]; }
    const w = Math.round(4.5/TEX_STEP);
    /** @param {number} i @param {number} j */
    const box = (i, j) => { const a = Math.max(0, i-w), b = Math.max(0, j-w), c = Math.min(n, i+w+1), d = Math.min(n, j+w+1);
      return C[d*(n+1) + c] - C[b*(n+1) + c] - C[d*(n+1) + a] + C[b*(n+1) + a]; };
    // pas d'exclusion autour des anciens trous : ils ne changent pas d'une photo à l'autre, sauf si un coup y tombe
    const taken = real.map(h => imgToMm(cal, h.x, h.y));
    /** @type {Point[]} */ const added = [];
    /** @param {number} x @param {number} y @param {number} r */
    const near = (x, y, r) => taken.concat(added).some(p => Math.hypot(p.x - x, p.y - y) < r);
    /** @type {number[][]} */ const cands = [];
    for (let j = w; j < n-w; j += 2) for (let i = w; i < n-w; i += 2){ const x = -half + i*TEX_STEP, y = half - j*TEX_STEP;
      if (Math.hypot(x, y) > 105) continue; const v = box(i, j)*TEX_STEP*TEX_STEP; if (v >= DIFF_ADD) cands.push([v, i, j]); }
    cands.sort((a, b) => b[0] - a[0]);
    for (const [v, i, j] of cands){ if (added.length >= missing) break;
      // centre : barycentre des points assombris, pondéré par l'assombrissement, dans un disque de 5 mm
      let sx = 0, sy = 0, sw = 0; const r = Math.round(5/TEX_STEP);
      for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++){ if (a*a + b*b > r*r) continue; const ii = i+a, jj = j+b;
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue; const d = D[jj*n + ii]; if (!(d > thr)) continue;
        sx += d*(-half + ii*TEX_STEP); sy += d*(half - jj*TEX_STEP); sw += d; }
      if (!sw) continue; const x = sx/sw, y = sy/sw;
      if (near(x, y, 7) || !nouveau(x, y)) continue;
      added.push({x, y}); }
    info.ajout = added.length;
    // position déduite de la zone assombrie, pas d'un trou mesuré : dessinée en pointillé et comptée « à vérifier »
    // (06/11 : 3 faux sur 18, dont deux à 5 cm du vrai coup)
    const p = added.map(m => { const q = mmToImg(cal, m.x, m.y); return {x: q.x, y: q.y, est: true, diff: true}; });
    kept = real.concat(p, est.slice(0, Math.max(0, missing - added.length)));
  }
  if (state.lastDetect) state.lastDetect.diff = info;
  return kept;
}
// v31 : même contrôle, mais sur le changement de couleur (colorDiff) au lieu du seul assombrissement. Un nouvel impact
// trouvé sur la photo est gardé si l'endroit a changé (au moins COL_KEEP) ; s'il manque des coups annoncés, les plus forts
// changements deviennent des impacts, à deux conditions : au moins COL_FLOOR, et 30 % de plus que le changement suivant
// (sinon rien ne se distingue du bruit : changement de zoom, flou, balle passée dans un trou). Position déduite de la
// zone qui a changé : pointillé, « à vérifier ».
let DIFF_COL = !window.__noCol;
/** @type {{img: HTMLCanvasElement | null, P: ReleveCouleur, n: number, cur: ReleveCouleur | null, Ca: ReleveCouleur} | null} */
let lvColLast = null;   // v38 : déclaré ici (écrit par colRefine, lu par le direct Longue-Vue)
/** @param {typeof lvColLast} v */
const setLvColLast = v => { lvColLast = v; };
/**
 * @typedef {{det: true, h: Trou, x: number, y: number, w: number}} CandidatTrou  impact trouvé sur la photo
 * @typedef {CandidatTrou | (PicCouleur & {det?: undefined})} Candidat  impact trouvé ou changement de couleur seul
 */
/** @param {Trou[]} holes @param {Calage} cal @returns {Trou[] | null} null si le changement de couleur n'a pu être mesuré */
function colRefine(holes, cal){
  const t0 = performance.now(), pc = state.prevCol; if (!pc) return null;
  if (!pc.raster) pc.raster = colorRaster(pc.cal, COL_HALF, pc.img);
  const cr = colorRaster(cal), t1 = performance.now(), M = colorDiff(pc.raster, cr); if (!M || !pc.raster) return null;
  lvColLast = {img: state.img, P: pc.raster, n: pc.avgN || 1, cur: cr, Ca: M.Ca};    // v32 : pour la référence moyennée du direct
  const t2 = performance.now();
  const nShots = nbCoups();
  /** @type {InfoDiff} */
  const info = {ms: [Math.round(t1-t0), Math.round(t2-t1)], tm: M.tm, veto: 0, ajout: 0, couleur: true, flou: M.flou, lk: M.lk, pics: []};
  // chiffres imprimés (axes, à 37,5 + 25 k mm) : leur flou change d'une image à l'autre ; un changement centré dessus
  // compte moitié moins (06/11 : les « 5 » à 112 mm faisaient le plus fort changement de 5 photos sans coup dessus)
  /** @param {Point} p */
  const surChiffre = p => { const ax = Math.abs(p.x), ay = Math.abs(p.y), rad = Math.max(ax, ay);
    return Math.min(ax, ay) < 9 && rad > 30 && Math.abs(rad - (37.5 + 25*Math.max(0, Math.round((rad - 37.5)/25)))) < 6; };
  // ancien trou : son bord flou change aussi d'une image à l'autre (06/11, photo 25 : l'ancien trou de la série 11 venait
  // juste derrière le vrai coup). Un coup peut tomber dans un ancien trou : on ne l'écarte pas, il compte 20 % de moins.
  const anciens = (state.carry || []).map(c => c.mm);
  /** @param {Point} p */
  const surAncien = p => anciens.some(a => Math.hypot(a.x - p.x, a.y - p.y) < 4);
  M.peaks.forEach(p => { p.w = (surChiffre(p) ? p.v*COL_DIGIT : p.v)*(surAncien(p) ? COL_OLD : 1); }); M.peaks.sort((a, b) => b.w - a.w);
  info.pics = M.peaks.slice(0, 4).map(p => [Math.round(p.x), Math.round(p.y), +p.w.toFixed(1)]);
  const top = M.peaks.length ? M.peaks[0].w : 0, keepMin = Math.max(COL_KEEP, 0.5*top);
  // Candidats : impacts trouvés sur la photo (score = changement à leur endroit) et plus forts changements ailleurs.
  // Avec un nombre de coups annoncé, on garde les meilleurs, dans la limite de ce nombre : un impact trouvé sur la photo
  // doit avoir changé (au moins COL_KEEP et la moitié du plus fort changement) ; un changement seul doit dépasser COL_FLOOR
  // et le premier candidat écarté de COL_RATIO (sinon rien ne se distingue du bruit : zoom changé, flou, balle passée
  // dans un trou). Sans nombre annoncé, seuls les impacts trouvés sont filtrés.
  const fixe = holes.filter(h => h.est || h.manual);
  /** @type {CandidatTrou[]} */
  const det = holes.filter(h => !h.est && !h.manual).map(h => { const m = imgToMm(cal, h.x, h.y), v = colAt(M, m.x, m.y);
    return {h, x: m.x, y: m.y, w: surChiffre(m) ? v*COL_DIGIT : v, det: true}; });
  const detOk = det.filter(c => c.w >= keepMin);
  info.veto = det.length - detOk.length;
  let kept;
  if (!nShots) kept = detOk.map(c => c.h).concat(fixe);
  else {
    const pk = M.peaks.filter(p => Math.hypot(p.x, p.y) <= 120 && !det.some(c => Math.hypot(c.x - p.x, c.y - p.y) < 7));
    /** @type {Candidat[]} */ const all = [...detOk, ...pk], sel = [];
    all.sort((a, b) => b.w - a.w);
    for (let k = 0; k < all.length && sel.length < nShots; k++){ const c = all[k];
      if (c.det){ sel.push(c); continue; }
      const next = all.slice(k+1).find(o => !o.det), ref = next ? next.w : 0;
      if (c.w < COL_FLOOR || c.w < COL_RATIO*ref) break;
      sel.push(c); }
    /** @param {Candidat} c @returns {c is CandidatTrou} */
    const estTrou = c => c.det === true;
    const added = sel.filter(c => !c.det).map(p => {
      // centre : barycentre du changement (au-dessus de la moitié du pic) dans un disque de 5 mm
      const {n, half, S} = M, i0 = Math.round((p.x + half)/TEX_STEP), j0 = Math.round((half - p.y)/TEX_STEP), r = 10;
      let sx = 0, sy = 0, sw = 0;
      for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++){ if (a*a + b*b > r*r) continue; const i = i0+a, j = j0+b;
        if (i < 0 || j < 0 || i >= n || j >= n) continue; const v = S[j*n + i]; if (!(v > 0.5*p.v)) continue;
        const w = v - 0.5*p.v; sx += w*(-half + i*TEX_STEP); sy += w*(half - j*TEX_STEP); sw += w; }
      return sw ? {x: sx/sw, y: sy/sw} : {x: p.x, y: p.y}; });
    info.ajout = added.length; info.veto += detOk.length - sel.filter(estTrou).length;
    const real = sel.filter(estTrou).map(c => c.h), est = fixe.filter(h => h.est && !h.manual), man = fixe.filter(h => h.manual);
    const pts = added.map(m => { const q = mmToImg(cal, m.x, m.y); return {x: q.x, y: q.y, est: true, diff: true}; });
    kept = real.concat(pts, man, est.slice(0, Math.max(0, nShots - real.length - pts.length - man.length)));
  }
  if (state.lastDetect) state.lastDetect.diff = info;
  return kept;
}
/** Recale la photo sur la précédente (rotation, décalage) : modifie state.handles et state.lastAlign. */
function alignToPrev(){
  const pts = state.prevPts; if (!pts || !pts.length) return;
  // v36 : la grille des trous de la photo (detectHoles(true)) ne sert qu'à noter un recalage par les trous ; quand les anneaux
  // et l'image donnent la rotation et le décalage, elle n'est plus calculée (un passage de détection en moins par photo).
  /** @type {Uint8Array | null | undefined} */ let g = null; const G = GRID_N;
  /** @param {number} th @param {number} tx @param {number} ty */
  const score = (th, tx, ty) => { if (!g){ detectHoles(true); g = state.curGrid; } if (!g) return 0; const gg = g;
    /** @param {number} x @param {number} y */
    const look = (x,y) => { const gx=Math.floor((x+260)/GRID_C), gy=Math.floor((y+260)/GRID_C); return (gx>=0&&gy>=0&&gx<G&&gy<G) ? gg[gy*G+gx] : 0; };
    const c=Math.cos(th), sn=Math.sin(th); let n=0; for (const [x,y] of pts) n += look(c*x - sn*y + tx, sn*x + c*y + ty); return n; };
  // Rotation donnée par les anneaux de chiffres (ringRotation) ; à défaut par les quatre « 9 » ; sinon par les trous seuls.
  // Pour les « 9 » : un décalage du centre fait tourner en sens opposé deux chiffres opposés (0,5 mm ≈ 0,8° à 37,5 mm),
  // la moyenne d'une paire opposée ne garde que la rotation. Il faut une paire complète, et les deux paires d'accord à 1°.
  let thD = null, src = null;
  const rings = ringPolar(getCal()), rr = ringRotation(state.prevRings, rings);
  if (rr){ thD = (state.prevRingTh || 0) - rr.deg*Math.PI/180; src = "anneaux"; }     // repère des trous : y vers le bas, sens inverse
  const cur = thD == null ? digitAngles(getCal()) : null, prv = state.prevDigits;
  if (cur && prv){ const dd = cur.map((v,i) => { const p = prv[i]; return v != null && p != null ? v - p : null; });
    /** @type {number[]} */ const pairs = [];
    for (const [i, j] of [[0,2],[1,3]]){ const a = dd[i], b = dd[j]; if (a != null && b != null) pairs.push((a+b)/2); }
    if (pairs.length === 1 || (pairs.length === 2 && Math.abs(pairs[0]-pairs[1]) <= 1))
    { thD = -pairs.reduce((a,v)=>a+v,0)/pairs.length*Math.PI/180; src = "chiffres"; } }
  const ts = thD != null && TEX_ALIGN ? texShift(state.prevTex, texGrad(getCal(), 110), thD) : null;
  let s0 = 0, best;
  // Les trous n'affinent pas ce décalage : essayé à ± 0,5 mm, le banc recule (23/10 : 29 → 28 sur 30 ; 06/11 : 27 → 24).
  if (ts && thD != null){ best = {v: 0, th: thD, tx: ts.tx, ty: ts.ty}; src = "anneaux+image"; }     // gain non calculé : champ informatif, lu nulle part
  else {
  s0 = score(0,0,0); best = thD != null ? {v:score(thD,0,0), th:thD, tx:0, ty:0} : {v:s0, th:0, tx:0, ty:0};
  const angles = thD != null ? [thD] : []; if (thD == null) for (let d=-5; d<=5; d+=0.5) angles.push(d*Math.PI/180);
  for (const th of angles) for (let tx=-4; tx<=4; tx+=0.5) for (let ty=-4; ty<=4; ty+=0.5){
    const v = score(th, tx, ty); if (v > best.v) best = {v, th, tx, ty}; }
  const b0 = {...best}, dSpan = thD != null ? 0 : 0.5;        // angle des chiffres : les trous n'affinent que le décalage
  for (let d=-dSpan; d<=dSpan+1e-9; d+=0.1) for (let tx=-0.5; tx<=0.5; tx+=0.25) for (let ty=-0.5; ty<=0.5; ty+=0.25){
    const th = b0.th + d*Math.PI/180, v = score(th, b0.tx+tx, b0.ty+ty); if (v > best.v) best = {v, th, tx:b0.tx+tx, ty:b0.ty+ty}; }
  }
  state.lastAlign = {rot: best.th*180/Math.PI, tx: best.tx, ty: best.ty, gain: s0 ? best.v/s0 : 0, chiffres: thD != null, source: src, corr: rr ? +rr.corr.toFixed(2) : null, pic: ts ? ts.pic : null};
  if (thD == null && best.v < s0*1.05 + 5) return;
  state.ringRef = {img: state.img, rings, th: best.th};
  const cal = getCal(); if (!cal) return;
  const [a,b,c,d] = cal.M, co = Math.cos(best.th), sn = Math.sin(best.th);
  const cx = cal.chx + a*best.tx + b*best.ty, cy = cal.chy + c*best.tx + d*best.ty;
  state.handles = handlesFrom(cx, cy, [a*co + b*sn, -a*sn + b*co, c*co + d*sn, -c*sn + d*co]);
}

export { DIFF_COL, TEX_ALIGN, alignToPrev, quartsPourRedresser, tourneCanvas, changeArea, colorDiff, colorRaster, diffMap, diffRefine, digitAngles, lumRaster, lvColLast, ringPolar, setLvColLast, texGrad, texPoints, texShift };
