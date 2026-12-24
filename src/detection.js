// @ts-check
// Pointage C50 : module « detection ». Code sorti tel quel de index.html en v38 (modules natifs, sans compilation).
import { $, MAX_R, R_BLACK, ZONE_W, calMm, ctx2d, nbCoups, state } from "./commun.js";
import { components, getCal, hueDist, imgToMm, morph, rgbHSV } from "./calage.js";
import { DIFF_COL, TEX_ALIGN, diffRefine, digitAngles, lumRaster, ringPolar, texGrad, texPoints } from "./series.js";
import { currentShots } from "./interface.js";

const GRID_N = 1040, GRID_C = 0.5;   // repère cible : ±260 mm par cellules de 0,5 mm
let INK_ON = true;            // réglage de l'encre blanche (window.__c50.setInk pour les essais)
/** @param {unknown} v */
const setInk = v => { INK_ON = !!v; };   // v38 : modules, un autre fichier ne peut pas réaffecter INK_ON
// empreinte des entrées de la grille « trous » : image, calage, calibre, mode, strict (longue-vue)
/** @returns {string | null} */
function gridKey(){ const c = getCal(); if (!c) return null;
  return state.img ? [c.cx, c.cy, c.M.join(), c.w.join(), c.pxmm, calMm(), state.holeHue, INK_ON, !!state.lvStrict, state.img.width, state.img.height].join("|") : null; }
/**
 * @typedef {Composante & {ux: number, uy: number, edge: number, light: boolean, a1: number, len: number, wid: number,
 *   mm: number[], t: number, n: number}} Tache  trou candidat, mesuré au fil du tri
 */
/**
 * Détection des impacts sur la photo calée (étapes 2 à 9 de CLAUDE.md).
 * @param {boolean} [rawOnly] vrai : seulement la grille des trous de la photo (state.curGrid), aucun impact rendu
 * @returns {Trou[]} impacts, px image
 */
function detectHoles(rawOnly){
  const cal = getCal(), img = state.img; if (!cal || !img) return [];
  const prevGrid = !rawOnly && state.curSeries > 0 ? state.prevGrid : null;
  const cal_mm = calMm(), nShots = nbCoups();
  const s = Math.min(1, 3.5/cal.pxmm);                 // ~3,5 px/mm de travail
  const W = Math.max(1,Math.round(img.width*s)), H = Math.max(1,Math.round(img.height*s));
  const c = document.createElement("canvas"); c.width=W; c.height=H;
  const cx2 = ctx2d(c); cx2.drawImage(img,0,0,W,H);
  const rgba = cx2.getImageData(0,0,W,H).data;
  const pm = cal.pxmm*s, Mi = cal.Mi, ccx = cal.cx*s, ccy = cal.cy*s;
  const colN = Math.max(Math.hypot(cal.M[0],cal.M[2]), Math.hypot(cal.M[1],cal.M[3]))*s;
  const Rpx = MAX_R*colN*1.05;
  const x0=Math.max(0,Math.floor(ccx-Rpx)), x1=Math.min(W-1,Math.ceil(ccx+Rpx));
  const y0=Math.max(0,Math.floor(ccy-Rpx)), y1=Math.min(H-1,Math.ceil(ccy+Rpx));
  const bw=x1-x0+1, bh=y1-y0+1; if (bw<4||bh<4) return [];
  const N = bw*bh, rr = new Float32Array(N), UX = new Float32Array(N), UY = new Float32Array(N);
  const needHSV = state.holeHue != null;     // v36 : teinte, saturation, valeur ne servent qu'au mode « trou modèle »
  const gv = new Uint8Array(N), hue = new Float32Array(needHSV ? N : 0), sat = new Float32Array(needHSV ? N : 0), val = new Float32Array(needHSV ? N : 0);
  for (let y=0;y<bh;y++) for (let x=0;x<bw;x++){
    const i=y*bw+x, j=((y+y0)*W + x+x0)*4, R=rgba[j], G=rgba[j+1], B=rgba[j+2];
    gv[i] = (R*77+G*150+B*29)>>8; if (needHSV){ const h = rgbHSV(R,G,B); hue[i]=h[0]; sat[i]=h[1]; val[i]=h[2]; }
    // imgToU en ligne (mêmes opérations, même ordre) : évite un tableau de deux nombres par pixel
    const dx = (x+x0+0.5)/s - cal.cx, dy = (y+y0+0.5)/s - cal.cy, qx = Mi[0]*dx + Mi[1]*dy, qy = Mi[2]*dx + Mi[3]*dy, f = 1/(1 - cal.w[0]*qx - cal.w[1]*qy);
    const ux = qx*f, uy = qy*f; UX[i]=ux; UY[i]=uy; rr[i]=Math.hypot(ux,uy);
  }
  // 1) masque de « ce qui n'est pas du papier »
  //    Le carton n'a que deux teintes (clair et noir imprimé). Un trou s'en écarte, quel que soit ce qu'il y a derrière :
  //    vide sombre du pas de tir, bois d'une table, tapis… On compare chaque pixel à la teinte locale attendue du papier.
  const holeHue = state.holeHue;          // seulement si l'utilisateur a touché un trou modèle
  state.holeHueUsed = holeHue;
  /** @type {Uint8Array} */ let mask = new Uint8Array(N);
  let kk = 1; const ink = new Uint8Array(N);
  const dark = new Uint8Array(N);          // pixels du vide : là où la balle est réellement passée
  const gradRef = {T:32, tenWhite:false};
  if (holeHue != null){
    state.detectMode = "couleur";
    for (let i=0;i<N;i++) mask[i] = (rr[i]<255 && sat[i]>0.36 && val[i]>0.12 && val[i]<0.8 && hueDist(hue[i],holeHue)<22) ? 1 : 0;
    kk = Math.max(1, Math.round(0.75*pm));
  } else {
    state.detectMode = "forme";
    // fond modélisé : 10 / noir / beige × cellules 40 mm, + bandes fines aux bords du 10 et du visuel
    const GRID=14, EB=12, ES=8, NB=3*GRID*GRID, NK = NB + 2*EB*ES;
    const key = new Int16Array(N).fill(-1), c1 = new Uint8Array(N), c2 = new Uint8Array(N);
    const hist = new Uint32Array(NK*64), h1 = new Uint32Array(NK*64), h2 = new Uint32Array(NK*64), cnt = new Uint32Array(NK);
    const chist = new Uint32Array(3*64), ch1 = new Uint32Array(3*64), ch2 = new Uint32Array(3*64), ccnt=[0,0,0];
    for (let y=0;y<bh;y++) for (let x=0;x<bw;x++){
      const i=y*bw+x, j=((y+y0)*W + x+x0)*4, R=rgba[j], G=rgba[j+1], B=rgba[j+2];
      c1[i] = Math.max(0, Math.min(255, ((R-G)>>1) + 128)); c2[i] = Math.max(0, Math.min(255, ((2*B-R-G)>>2) + 128));
      const r=rr[i]; if (r > MAX_R) continue; const v=gv[i]; let k;
      const d1 = r - R_BLACK, d0 = r - ZONE_W;
      if (Math.abs(d1) < 3 || Math.abs(d0) < 3){ const e = Math.abs(d1)<3 ? 1 : 0, d = e ? d1 : d0;
        const eb=Math.min(EB-1,Math.floor((d+3)/0.5)); const sec = e ? Math.floor((Math.atan2(UY[i],UX[i])+Math.PI)/(2*Math.PI)*ES)%ES : 0; // bord du 10 : anneau entier, sinon un trou domine la case
        k = NB + e*EB*ES + eb*ES + sec; }
      else { const cls = d0<0 ? 0 : d1<0 ? 1 : 2;
        const cxg=Math.min(GRID-1,Math.max(0,Math.floor((UX[i]+280)/40))), cyg=Math.min(GRID-1,Math.max(0,Math.floor((UY[i]+280)/40)));
        k = cls*GRID*GRID + cyg*GRID + cxg; chist[cls*64+(v>>2)]++; ch1[cls*64+(c1[i]>>2)]++; ch2[cls*64+(c2[i]>>2)]++; ccnt[cls]++; }
      key[i]=k; hist[k*64+(v>>2)]++; h1[k*64+(c1[i]>>2)]++; h2[k*64+(c2[i]>>2)]++; cnt[k]++;
    }
    /** @param {Uint32Array} h @param {number} off @param {number} tot @returns {number} médiane (niveau 0–255) */
    const medH = (h, off, tot) => { let acc=0; const half=tot/2; for (let b=0;b<64;b++){ acc+=h[off+b]; if (acc>=half) return b*4+2; } return 128; };
    const gMed = [0,1,2].map(c => ccnt[c] ? [medH(chist,c*64,ccnt[c]), medH(ch1,c*64,ccnt[c]), medH(ch2,c*64,ccnt[c])] : [[40,40,200][c],128,128]);
    const med = new Float32Array(NK), m1 = new Float32Array(NK), m2 = new Float32Array(NK), minCnt = Math.max(60, 25*pm*pm);
    for (let k=0;k<NK;k++){
      if (cnt[k] && (cnt[k] >= minCnt || k >= NB)){ med[k] = medH(hist,k*64,cnt[k]); m1[k] = medH(h1,k*64,cnt[k]); m2[k] = medH(h2,k*64,cnt[k]); }
      else { const g = gMed[Math.min(2, Math.floor(k/(GRID*GRID)))]; med[k]=g[0]; m1[k]=g[1]; m2[k]=g[2]; }
    }
    const ad = new Uint8Array(N), dh = new Uint32Array(256), chrom = new Uint8Array(N); let nIn=0;
    // Encre blanche dans le noir : chiffres imprimés. Plus clair que le noir local et de la
    // teinte neutre du papier clair, ce n'est pas le fond vu à travers un trou (sombre, ou coloré comme le bleu du 23/10).
    // Photos à l'oculaire du 01/11 (~3,7 px/mm, chiffres éclatants) : les « 8 » et « 9 » survivaient au nettoyage, et la
    // mémoire de la photo précédente les gardait comme « déjà troués » : deux coups tombés dessus étaient perdus.
    const tenBlack = gMed[0][0] <= 128, INK_C = 7;
    // Seulement là où les chiffres sont imprimés (axes, à 37,5 / 62,5 / 87,5 mm) : appliquée à tout le noir, la règle
    // effaçait aussi les trous du 11/10, dont le fond a presque la teinte du papier (28 → 14 coups retrouvés sur 30).
    /** @param {number} i */
    const inDigit = i => { const ax = Math.abs(UX[i]), ay = Math.abs(UY[i]), rad = Math.max(ax, ay);
      return Math.min(ax, ay) < 7 && [37.5, 62.5, 87.5].some(R => Math.abs(rad - R) < 8); };
    /** @param {number} i @param {number} k */
    const isInk = (i, k) => { if (k >= NB) return false; const cls = Math.floor(k/(GRID*GRID));
      if (!(cls === 1 || (cls === 0 && tenBlack)) || !inDigit(i)) return false;
      return gv[i] > med[k] + 12 && Math.abs(c1[i]-gMed[2][1]) <= INK_C && Math.abs(c2[i]-gMed[2][2]) <= INK_C; };
    for (let i=0;i<N;i++){ if (key[i]<0) continue; const k=key[i];
      const dL = gv[i]-med[k], dC = 2*Math.hypot(c1[i]-m1[k], c2[i]-m2[k]);
      let v = Math.sqrt(dL*dL + 1.4*1.4*dC*dC);
      if (INK_ON && isInk(i, k)) ink[i] = 1;
      // v35 : dans le noir, écart surtout de couleur (fond bleu foncé vu à travers le trou, presque aussi sombre que l'encre)
      if (k < NB){ const cls = Math.floor(k/(GRID*GRID)); if ((cls === 1 || (cls === 0 && tenBlack)) && 1.4*dC > Math.abs(dL)) chrom[i] = 1; }
      if (dL < -18 && gv[i] < 0.6*med[k]){ v = Math.max(v, 255); dark[i] = 1; }     // nettement plus sombre que le papier, même sous une lumière faible
      v = Math.min(255, v); ad[i]=v; dh[Math.round(v)]++; nIn++; }
    let acc=0, mad=0; for (let v=0;v<256;v++){ acc+=dh[v]; if (acc>=nIn/2){ mad=v; break; } }
    const T = Math.max(34, 6*mad + 12); gradRef.T = T; gradRef.tenWhite = gMed[0][0] > 128;
    // v35 : seuil abaissé à 55 % pour un pixel du noir qui s'écarte surtout par la couleur. Le 11/12, trois trous nets du
    // noir (fond bleu marine) restaient à 31–48 pour un seuil de 54 ; le 11/10 passe de 28/30 (4 en trop) à 30/30 (0 en trop).
    // Pas sur les photos à l'oculaire (img.field) : floues, elles y gagnaient un faux trou (01/11).
    const lowChrom = !img.field;
    for (let i=0;i<N;i++) mask[i] = (key[i]>=0 && rr[i]<255 && (ad[i]>T || (lowChrom && chrom[i] && ad[i] > 0.55*T))) ? 1 : 0;
    // fermeture : recolle un trou coupé par un anneau imprimé (sur l'anneau, le fond de référence est clair)
    const kc = Math.max(1, Math.round(0.6*pm));
    mask = morph(morph(mask, bw, bh, kc, false), bw, bh, kc, true);
    kk = Math.max(1, Math.round(0.2*cal_mm*pm));
  }
  let inkKept = false;
  const rawMask = mask;                   // masque avant ouverture : sert à reconnaître une bande (élastique)
  // 2) ouverture : efface traits de crayon, anneaux, chiffres
  let opened = morph(morph(mask, bw, bh, kk, true), bw, bh, kk, false);
  /** @param {number} i @returns {number} case de la grille, −1 hors grille */
  const cellOf0 = i => { const gx = Math.floor((UX[i]+260)/GRID_C), gy = Math.floor((UY[i]+260)/GRID_C); return gx>=0&&gy>=0&&gx<GRID_N&&gy<GRID_N ? gy*GRID_N+gx : -1; };
  // Chiffre imprimé qui survit au nettoyage : candidat centré sur l'emplacement d'un chiffre, fait surtout d'encre
  // claire et neutre (ink) et presque sans sombre. On l'efface avant la mémoire « déjà troué » : sinon un coup tombé plus
  // tard sur ce chiffre est pris pour un trou ancien (01/11 : coups sur le « 9 » et le « 8 » du bas). Un trou posé sur un
  // chiffre garde en général un cœur sombre et reste. Sur fond clair, il a pourtant l'allure d'un chiffre (11/10, série 5 :
  // un coup au centre du « 7 ») : en mode séries, un candidat « chiffre » n'est écarté que si ce chiffre était déjà pris
  // pour un trou sur une photo précédente (state.inkGrid) ; s'il apparaît, c'est qu'un coup vient de tomber dessus.
  // Écarter les pixels un à un faisait reculer le banc (11/10 : 28 → 25).
  if (INK_ON && holeHue == null){ const {comps: cc} = components(opened, bw, bh);
    if (!rawOnly && !state.inkGrid) state.inkGrid = new Uint8Array(GRID_N*GRID_N);
    const inkGrid = state.inkGrid, vu = inkGrid ? morph(inkGrid, GRID_N, GRID_N, 4, false) : null;
    for (const cp of cc){ let sx=0, sy=0, ni=0, nd=0; for (const k of cp.px){ sx += UX[k]; sy += UY[k]; if (ink[k]) ni++; if (dark[k]) nd++; }
      const ax = Math.abs(sx/cp.area), ay = Math.abs(sy/cp.area), rad = Math.max(ax, ay);
      // centré sur l'emplacement imprimé à 3 mm près : les chiffres du 01/11 le sont à 2,5 mm, les vrais trous tombés
      // sur un chiffre du 11/10 et du 23/10 (même allure qu'un chiffre) à 4,5–6 mm, sauf celui du « 7 » traité plus bas.
      // (mode Longue-Vue : 5 mm sur l'axe et 4,5 mm sur le rayon, le flou décale les chiffres ; rien n'y est annoncé)
      const tA = state.lvStrict ? 5 : 3, tR = state.lvStrict ? 4.5 : 3;
      const surChiffre = Math.min(ax, ay) < tA && [37.5, 62.5, 87.5].some(R => Math.abs(rad - R) < tR);
      // 01/11 : chiffres 22–91 % d'encre et 2–15 % de sombre (liseré d'accentuation du téléphone) ; vrais trous 94–100 %
      // de sombre et 0 % d'encre.
      if (!(surChiffre && ni >= 0.2*cp.area && nd < 0.3*cp.area)) continue;
      const dejaVu = vu && cp.px.some(k => cellOf0(k) >= 0 && vu[cellOf0(k)]);
      // Nouveau sur ce chiffre et de la taille d'une balle : un coup. Mesures : coup du 11/10 sur le « 7 », 64 mm² ;
      // chiffres du 01/11 qui n'apparaissent qu'après la photo 1, 48 mm² au plus. Seuil : 85 % de la section de l'ogive.
      // En mode Longue-Vue (state.lvStrict), pas d'exception : une fausse annonce vocale gêne plus qu'un coup à ajouter.
      if (prevGrid && !rawOnly && !dejaVu && !state.lvStrict && cp.area/(pm*pm) >= 0.85*Math.PI*(cal_mm/2)**2){ inkKept = true; continue; }
      for (const k of cp.px){ opened[k] = 0; if (!rawOnly && inkGrid){ const c = cellOf0(k); if (c >= 0) inkGrid[c] = 1; } } } }
  // masque des trous reporté dans le repère de la cible (sert à comparer deux photos)
  const grid = new Uint8Array(GRID_N*GRID_N), cellOf = new Int32Array(N).fill(-1);
  for (let i=0;i<N;i++){ const gx=Math.floor((UX[i]+260)/GRID_C), gy=Math.floor((UY[i]+260)/GRID_C);
    if (gx>=0&&gy>=0&&gx<GRID_N&&gy<GRID_N){ cellOf[i]=gy*GRID_N+gx; if (opened[i]) grid[cellOf[i]]=1; } }
  state.curGrid = grid;
  // v36 : empreinte de ce qui a produit curGrid ; prepareNextSeries la réutilise au lieu de refaire le même calcul. Pas de clé si
  // un chiffre a été gardé comme coup (exception du mode séries) : la passe « brute » l'aurait effacé, la grille serait différente.
  state.curGridKey = inkKept ? null : gridKey(); state.curGridImg = state.img;
  if (rawOnly) return [];
  const full = opened.slice();             // tous les trous de cette photo, anciens compris (copie : on efface ensuite)
  if (prevGrid){ // série suivante : on retire tout ce qui était déjà troué sur la photo précédente
    const excl = morph(prevGrid, GRID_N, GRID_N, state.exclCells || 2, false);   // 1 mm ; 2 mm en mode Longue-Vue (images floues)
    for (let i=0;i<N;i++) if (opened[i] && cellOf[i]>=0 && excl[cellOf[i]]) opened[i]=0;
    const k2 = Math.max(1, Math.round(0.6*pm));
    opened = morph(morph(opened, bw, bh, k2, true), bw, bh, k2, false);
  }
  /** @type {Tache[]} */
  const comps = components(opened, bw, bh).comps.map(c => Object.assign(c, {ux: 0, uy: 0, edge: 0, light: false, a1: 0, len: 0, wid: 0, mm: [0, 0], t: 0, n: 1}));
  // 3) tri par la forme : un trou a un bord net, une taille compatible avec l'ogive, et ne sort pas du cadre
  //    Ouverture visible mesurée au pied à coulisse : 5 à 8 mm pour du 9 mm, soit 0,55 à 0,9 calibre ;
  //    avec la couronne de fibres arrachées, jusqu'à 1,2 calibre.
  const aLo = Math.PI*(0.25*cal_mm*pm)**2, aHi = Math.PI*(0.6*cal_mm*pm)**2, minA = 0.45*aLo;
  const edgeMin = Math.max(10, 0.3*gradRef.T);
  // touche le bord de la photo (marge de 4 mm : porte-cible, main, ombre) ou, sur une image recadrée sur le champ
  // d'une longue-vue (lvCrop), le bord du champ (3 mm)
  /** @param {Composante} cp */
  const touchesEdge = cp => { const mg = Math.round(4*pm);
    if (cp.minx + x0 <= mg || cp.miny + y0 <= mg || cp.maxx + x0 >= W-1-mg || cp.maxy + y0 >= H-1-mg) return true;
    if (!img.field) return false;
    const F = img.field, Fr = F.r, NA = Fr ? Fr.length : 0, m3 = 3*cal.pxmm;
    return cp.px.some(k => { const X = (k%bw + x0 + 0.5)/s - F.cx, Y = (((k/bw)|0) + y0 + 0.5)/s - F.cy;
      const rl = Fr && NA ? Fr[Math.round(((Math.atan2(Y, X) + 2*Math.PI) % (2*Math.PI)) / (2*Math.PI) * NA) % NA] : F.R;
      return Math.hypot(X, Y) > rl - m3; }); };
  // v35 : élastique tendu en haut du carton (20/11, 11/12). Sur le masque brut, c'est une bande de plus de 150 mm de large
  // et au moins deux fois moins haute ; un morceau qui survit au nettoyage ressemble à un trou du clair. Un vrai trou du clair
  // peut toucher une grande tache brute (04/10, 11/10 : fond du pas de tir, 250 à 300 mm dans les deux sens), d'où la forme exigée.
  const raw = holeHue == null ? components(rawMask, bw, bh) : null;
  /** @param {Composante} cp */
  const isBand = cp => { if (!raw) return false; const rc = raw.comps[raw.lab[cp.px[0]] - 1]; if (!rc) return false;
    const rw = (rc.maxx-rc.minx+1)/pm, rh = (rc.maxy-rc.miny+1)/pm; if (!(rw > 150 && rh < 0.5*rw)) return false;
    // v50 : un trou posé sur un cordon reste relié, sur le masque brut, à l'arc imprimé, qui a lui aussi l'allure d'une bande
    // (24/12 : trou sur le cordon 4/5, tache brute de 215 × 89 mm, rejeté comme élastique). Mesures : arcs de cordon, 86 à 88 %
    // des pixels à moins de 1,5 mm d'un cordon (rayon multiple de 25 mm) ; élastiques du 20/11 et du 11/12, 11 à 13 %.
    let surCordon = 0; for (const k of rc.px){ const r = rr[k]; if (Math.abs(r - ZONE_W*Math.round(r/ZONE_W)) < 1.5) surCordon++; }
    if (surCordon > 0.5*rc.px.length) return false;
    let sx=0, sy=0; for (const k of cp.px){ sx += UX[k]; sy += UY[k]; } return Math.hypot(sx/cp.area, sy/cp.area) > R_BLACK + 5; };
  const rejected = {bord:0, flou:0, taille:0, chiffre:0, ombre:0, bande:0};
  let blobs = comps.filter(cp => {
    if (cp.area < minA){ return false; }
    if (touchesEdge(cp)){ rejected.bord++; return false; }
    if (isBand(cp)){ rejected.bande++; return false; }
    if (cp.area > 90*aHi){ rejected.taille++; return false; }
    // chiffres imprimés (1 à 9, sur les axes horizontal et vertical, au milieu de chaque zone) : un fragment de chiffre
    // peut survivre au nettoyage. Un vrai trou posé sur un chiffre est plus large et plus grand que ce fragment.
    { let sx=0, sy=0; for (const k of cp.px){ sx += UX[k]; sy += UY[k]; } cp.ux = sx/cp.area; cp.uy = sy/cp.area;
      const ax = Math.abs(cp.ux), ay = Math.abs(cp.uy), rad = Math.max(ax, ay);
      const nearDigit = Math.min(ax, ay) < 7 && rad > 30 && Math.abs(rad - (37.5 + 25*Math.max(0, Math.min(8, Math.round((rad-37.5)/25))))) < 8;
      const minSide = Math.min(cp.maxx-cp.minx+1, cp.maxy-cp.miny+1)/pm;
      if (holeHue == null && nearDigit && (minSide < 0.5*cal_mm || cp.area < Math.PI*(0.3*cal_mm*pm)**2)){ rejected.chiffre++; return false; } }
    // netteté du contour : un trou tranche net, une ombre s'estompe
    let g = 0, nb = 0; const inB = new Set(cp.px);
    for (let q=0; q<cp.px.length; q += 1){ const k = cp.px[q], x = k%bw, y = (k/bw)|0;
      if (x<2||y<2||x>=bw-2||y>=bh-2) continue;
      if (inB.has(k-1) && inB.has(k+1) && inB.has(k-bw) && inB.has(k+bw)) continue;      // pixel intérieur
      const gx = Math.abs(gv[k+2]-gv[k-2]), gy = Math.abs(gv[k+2*bw]-gv[k-2*bw]); g += Math.max(gx,gy); nb++; }
    cp.edge = nb ? g/nb : 0;
    if (holeHue == null && cp.edge < edgeMin){ rejected.flou++; return false; }
    // ombre portée sur un cordon de la zone claire (carton courbé en haut, 23/10) : l'ombre épaissit le trait imprimé, qui
    // survit au nettoyage. Le morceau est allongé le long du cordon et son contour, net seulement côté encre, reste mou.
    // Sur les 5 séances du banc : faux trous d'ombre, contour 1,3 à 2 × le seuil et allongement 1,9 à 4,9 ; vrais trous
    // du clair, contour 3,3 × le seuil au moins et allongement 1,6 au plus. Il faut les deux défauts pour rejeter.
    if (holeHue == null && Math.hypot(cp.ux, cp.uy) > R_BLACK && cp.edge < 2.5*edgeMin){
      let xs=0, ys=0, xx=0, yy=0, xy=0; for (const k of cp.px){ const x = k%bw, y = (k/bw)|0; xs+=x; ys+=y; xx+=x*x; yy+=y*y; xy+=x*y; }
      const n = cp.area, mx = xs/n, my = ys/n, a = xx/n-mx*mx, b = yy/n-my*my, c = xy/n-mx*my, dd = Math.sqrt(Math.max(0, (a-b)**2/4 + c*c));
      const elong = Math.sqrt((a+b)/2 + dd) / Math.sqrt(Math.max(1e-6, (a+b)/2 - dd));
      if (elong > 1.7){ rejected.ombre++; return false; }
    }
    return true;
  });
  // Aire d'un trou isolé, estimée séparément sur le noir et sur le clair : dans le noir, la couronne de fibres
  // blanches s'ajoute à l'ouverture ; sur le clair, seule l'ouverture ressort.
  /** @param {number[]} arr @returns {number} 40e centile */
  const pct = arr => { const a = arr.slice().sort((x,y)=>x-y); return a[Math.floor((a.length-1)*0.4)]; };
  blobs.forEach(b => { let sx=0, sy=0; for (const k of b.px){ sx += UX[k]; sy += UY[k]; } const r = Math.hypot(sx/b.area, sy/b.area);
    b.light = r > R_BLACK || (r < ZONE_W && gradRef.tenWhite); });
  /** @param {number} v */
  const clampA = v => Math.min(aHi, Math.max(aLo, v));
  const aD = blobs.filter(b=>!b.light).map(b=>b.area), aL = blobs.filter(b=>b.light).map(b=>b.area);
  let a1D = aD.length >= 3 ? clampA(pct(aD)) : null, a1L = aL.length >= 3 ? clampA(pct(aL)) : null;
  if (holeHue != null){ const all = blobs.map(b=>b.area); a1D = a1L = all.length ? clampA(pct(all)) : Math.PI*(0.36*cal_mm*pm)**2; }
  if (a1D == null && a1L == null){ a1D = aD.length ? clampA(pct(aD)) : Math.PI*(0.45*cal_mm*pm)**2; a1L = aL.length ? clampA(pct(aL)) : 0.6*a1D; }
  else if (a1D == null && a1L != null) a1D = clampA(1.65*a1L); else if (a1L == null && a1D != null) a1L = clampA(0.6*a1D);
  if (a1D == null || a1L == null) throw new Error("Aire d'un trou isolé non estimée");   // impossible : chaque cas ci-dessus la fixe
  if (holeHue == null) a1L = Math.max(a1L, 0.5*a1D);
  if (prevGrid && state.a1mm){ a1D = state.a1mm.D*pm*pm; a1L = state.a1mm.L*pm*pm; }          // aires apprises sur la 1re photo
  else if (!prevGrid) state.a1mm = {D: a1D/(pm*pm), L: a1L/(pm*pm)};
  const a1 = a1D;
  blobs.forEach(b => { b.a1 = b.light ? a1L : a1D; });
  blobs = blobs.filter(b => b.area >= 0.35*b.a1);
  // 4) nombre d'impacts par trou : proportionnel à l'aire, ou réparti pour atteindre le nombre de coups tirés
  const tear = holeHue != null ? 1.6 : 1.25;   // une déchirure à plusieurs impacts montre plus de vide que la somme des trous
  // longueur du trou le long de son grand axe (en mm) : deux impacts presque superposés donnent un trou allongé
  blobs.forEach(b => { let sx=0, sy=0, n=b.px.length; /** @type {number[]} */ const xs=[], ys=[];
    for (const k of b.px){ const x=k%bw, y=(k/bw)|0; xs.push(x); ys.push(y); sx+=x; sy+=y; }
    const mx=sx/n, my=sy/n; let cxx=0, cyy=0, cxy=0; for (let i=0;i<n;i++){ const dx=xs[i]-mx, dy=ys[i]-my; cxx+=dx*dx; cyy+=dy*dy; cxy+=dx*dy; }
    const th = 0.5*Math.atan2(2*cxy, cxx-cyy), c=Math.cos(th), sn=Math.sin(th); let lo=1e9, hi=-1e9, lo2=1e9, hi2=-1e9;
    for (let i=0;i<n;i++){ const p=(xs[i]-mx)*c+(ys[i]-my)*sn, q=-(xs[i]-mx)*sn+(ys[i]-my)*c; if(p<lo)lo=p; if(p>hi)hi=p; if(q<lo2)lo2=q; if(q>hi2)hi2=q; }
    b.len = (hi-lo+1)/pm; b.wid = (hi2-lo2+1)/pm; b.mm = [UX[b.px[0]], -UY[b.px[0]]]; });
  blobs.forEach(b => { b.t = b.area/b.a1; b.n = nShots ? 1 : Math.max(1, Math.round(b.t/tear)); });
  let missing = 0;
  if (nShots > blobs.length){
    let rest = nShots - blobs.length;
    // un coup de plus n'est attribué qu'à un trou nettement plus grand que ce qu'il contient déjà ;
    // le reste est passé dans un trou existant : on ne l'invente pas, on le signale
    while (rest > 0){ let bi=-1, bv=0.35; blobs.forEach((b,i)=>{ let v = b.t/tear - b.n;
      // v35 : deux balles côte à côte donnent un trou allongé dont l'aire seule ne suffit pas (20/11, série 2 : 16 × 8 mm)
      if (b.n === 1 && b.len >= 1.8*b.wid && b.len >= 1.5*cal_mm) v = Math.max(v, 0.5);
      if (v>bv){bv=v;bi=i;} }); if (bi<0) break; blobs[bi].n++; rest--; }
    missing = rest;
  }
  /** @type {Trou[]} */ const holes=[];
  for (const cp of blobs){
    // centre de l'impact : sur l'ouverture (le vide), pas sur les fibres arrachées qui partent d'un seul côté
    const dk = cp.px.filter(k => dark[k]), src = dk.length >= 0.3*cp.px.length ? dk : cp.px;
    const n = Math.min(40, cp.n), pts = src.map(k => [k%bw, (k/bw)|0]);
    const centers = n===1 ? [centroid(pts)] : kmeans(pts, n);
    for (const [px,py] of centers) holes.push({x:(px+x0+0.5)/s, y:(py+y0+0.5)/s, split:n>1});
  }
  // Coups annoncés sans trou propre, en mode séries : une balle tombée dans une déchirure l'agrandit. Pour chaque
  // déchirure, surplus = surface gagnée depuis la photo précédente − surface des nouveaux impacts déjà comptés dedans.
  // Chaque coup manquant va à la déchirure au plus grand surplus (au moins 0,4 trou isolé), à l'endroit qui a été
  // arraché, avec une position estimée (tracé en pointillé). Le bruit d'une photo à l'autre reste sous 0,5 trou ;
  // le nombre de coups vient toujours de l'utilisateur : la surface désigne où, jamais combien.
  const pg = prevGrid && state.prevHoleGrid;
  if (pg && missing > 0){
    const {lab, comps: fc} = components(full, bw, bh);
    const placed = holes.map(h => ({h, x:(h.x*s - x0 - 0.5), y:(h.y*s - y0 - 0.5)}));
    /** @type {{c: Composante, a1mm: number, surplus: number, inside: {h: Trou, x: number, y: number}[], fresh: boolean, extra: number}[]} */
    const tears = [];
    for (const c of fc){
      // v28 : une « déchirure » qui touche le bord de la photo ou du champ de l'oculaire n'en est pas une. Le 06/11, faute
      // de trou nouveau, 11 coups annoncés partaient sur le bord du champ, à 12–15 cm du centre, hors du carton.
      if (touchesEdge(c)) continue;
      /** @type {Set<number>} */ const now = new Set(), old = new Set(); let sx=0, sy=0;
      for (const k of c.px){ const ce = cellOf[k]; if (ce < 0) continue; now.add(ce); if (pg[ce]) old.add(ce); sx += UX[k]; sy += UY[k]; }
      const r = Math.hypot(sx/c.area, sy/c.area), a1mm = (r > R_BLACK || (r < ZONE_W && gradRef.tenWhite) ? a1L : a1D)/(pm*pm);
      const inside = placed.filter(p => { const x = Math.round(p.x), y = Math.round(p.y); return x>=0 && y>=0 && x<bw && y<bh && lab[y*bw + x] === c.id; });
      if (!old.size && !inside.length) continue;          // ni ancien trou ni nouvel impact : rien où un coup aurait pu se cacher
      const surplus = 0.25*(now.size - old.size) - inside.length*a1mm;
      if (surplus >= 0.4*a1mm) tears.push({c, a1mm, surplus, inside, fresh: !old.size, extra: 0});
    }
    while (missing > 0){
      /** @type {typeof tears[number] | null} */ let t = null; for (const u of tears) if (u.surplus - u.extra*u.a1mm >= 0.4*u.a1mm && (!t || u.surplus - u.extra*u.a1mm > t.surplus - t.extra*t.a1mm)) t = u;
      if (!t) break; t.extra++; missing--;
    }
    const exm = morph(pg, GRID_N, GRID_N, 2, false), rIn = (cal_mm/2)*pm;
    for (const t of tears){ if (!t.extra) continue;
      if (t.fresh){ // déchirure entièrement nouvelle : on la redécoupe en autant d'impacts, comme un trou trop grand
        const dk = t.c.px.filter(k => dark[k]), src = dk.length >= 0.3*t.c.px.length ? dk : t.c.px;
        const centers = kmeans(src.map(k => [k%bw, (k/bw)|0]), t.inside.length + t.extra);
        const olds = new Set(t.inside.map(p => p.h));
        for (let i = holes.length-1; i >= 0; i--) if (olds.has(holes[i])) holes.splice(i, 1);
        // les « estimés » sont les centres les plus éloignés des impacts trouvés au départ
        const far = centers.map(([px,py]) => Math.min(...t.inside.map(p => Math.hypot(px-p.x, py-p.y))));
        const rank = far.map((d,i) => i).sort((i,j) => far[j]-far[i]).slice(0, t.extra);
        centers.forEach(([px,py], i) => holes.push({x:(px+x0+0.5)/s, y:(py+y0+0.5)/s, split:true, est: rank.includes(i)}));
        continue;
      }
      // pixels arrachés depuis la photo précédente, hors des impacts déjà placés dans cette déchirure
      let src = t.c.px.filter(k => cellOf[k] >= 0 && !exm[cellOf[k]]);
      const free = src.filter(k => { const x = k%bw, y = (k/bw)|0; return t.inside.every(p => Math.hypot(x-p.x, y-p.y) > rIn); });
      if (free.length >= 5) src = free; else if (src.length < 5) src = t.c.px;
      const pts = src.map(k => [k%bw, (k/bw)|0]), centers = t.extra === 1 ? [centroid(pts)] : kmeans(pts, t.extra);
      for (const [px,py] of centers) holes.push({x:(px+x0+0.5)/s, y:(py+y0+0.5)/s, split:true, est:true});
    }
  }
  // trous de la pince du porte-cible : paire symétrique en haut du carton, hors du visuel
  const mmH = holes.map(h => imgToMm(cal, h.x, h.y)), drop = new Set();
  for (let i=0;i<mmH.length;i++) for (let j=i+1;j<mmH.length;j++){
    const a=mmH[i], b=mmH[j];
    if (a.y>170 && b.y>170 && Math.abs(a.y-b.y)<15 && Math.abs(a.x+b.x)<20 && Math.abs(a.x)>40){ drop.add(i); drop.add(j); }
  }
  if (drop.size){ const kept = holes.filter((h,i)=>!drop.has(i)); state.lastDetect = {blobs: blobs.length, total: kept.length, clips: drop.size, rejected, missing}; return kept; }
  state.lastDetect = {blobs: blobs.length, total: holes.length, rejected, missing, a1mm: [a1D/(pm*pm), a1L/(pm*pm)].map(v=>Math.round(v)), dbg: blobs.map(b=>[Math.round(b.mm[0]), Math.round(b.mm[1]), b.light?'L':'D', +b.t.toFixed(2), +b.len.toFixed(1), +b.wid.toFixed(1), b.n])};
  return holes;
}
/** @param {number[][]} pts @returns {number[]} */
function centroid(pts){ let x=0,y=0; for(const p of pts){x+=p[0];y+=p[1];} return [x/pts.length, y/pts.length]; }
/** n centres de pts (k-means, 12 tours). @param {number[][]} pts @param {number} n @returns {number[][]} */
function kmeans(pts, n){
  const C=[pts[0].slice()];
  while (C.length<n){ let bi=0, bd=-1;
    for (let i=0;i<pts.length;i+=2){ let md=1e18; for (const c of C){ const d=(pts[i][0]-c[0])**2+(pts[i][1]-c[1])**2; if(d<md)md=d; } if (md>bd){bd=md;bi=i;} }
    C.push(pts[bi].slice()); }
  for (let it=0;it<12;it++){
    const sx=new Float64Array(n), sy=new Float64Array(n), sc=new Float64Array(n);
    for (const p of pts){ let bi=0, bd=1e18; for (let j=0;j<n;j++){ const d=(p[0]-C[j][0])**2+(p[1]-C[j][1])**2; if(d<bd){bd=d;bi=j;} } sx[bi]+=p[0]; sy[bi]+=p[1]; sc[bi]++; }
    for (let j=0;j<n;j++) if (sc[j]) C[j]=[sx[j]/sc[j], sy[j]/sc[j]];
  }
  return C;
}

// ---------- séries ----------
const SERIES_C = ["#22D3EE","#FACC15","#F472B6","#A3E635","#FB923C","#E5E7EB","#60A5FA","#C084FC"];
/** @param {number | undefined} s série */
const serColor = s => SERIES_C[(s||0) % SERIES_C.length];
/** @returns {Trou[]} impacts des séries précédentes et nouveaux impacts de cette photo */
function detectAndMerge(){
  const old = state.holes.filter(h => (h.s||0) < state.curSeries);
  return old.concat(diffRefine(detectHoles()).map(h => ({...h, s: state.curSeries})));
}
/** Prépare la photo suivante d'une série. @returns {boolean} faux sans calage ou sans grille des trous */
function prepareNextSeries(){
  const cal = getCal(); if (!cal || !state.img) return false;
  if (!(state.curGrid && state.curGridKey && state.curGridImg === state.img && state.curGridKey === gridKey())) detectHoles(true);   // v36 : grille déjà calculée sur cette image, ce calage
  const cg = state.curGrid; if (!cg) return false;   // v41 : grille absente (cible hors de l'image), avant une erreur
  state.prevHoleGrid = cg.slice();     // trous réellement vus sur cette photo (sans les disques ci-dessous)
  state.prevDigits = digitAngles(cal);            // orientation de la cible, pour recaler la photo suivante
  // anneaux de chiffres (v22) : relevés sur le calage brut de la photo, avant recalage, avec la rotation qui l'amène sur
  // la photo 1. Le décalage donné par les trous déplace le centre de près de 1 mm : relevés dans le repère recalé, les
  // anneaux se ressemblaient moins d'une photo à l'autre (corrélation 0,5 au lieu de 0,8) et l'angle s'égarait.
  const ref = state.ringRef && state.ringRef.img === state.img ? state.ringRef : null;
  state.prevRings = ref ? ref.rings : ringPolar(cal); state.prevRingTh = ref ? ref.th : 0;
  const G = GRID_N, grid = cg.slice(), rc = Math.ceil((calMm()/2 + 0.5)/GRID_C);
  currentShots().forEach(p => { const cx = Math.floor((p.x+260)/GRID_C), cy = Math.floor((-p.y+260)/GRID_C);
    for (let dy=-rc;dy<=rc;dy++) for (let dx=-rc;dx<=rc;dx++){ if (dx*dx+dy*dy > rc*rc) continue;
      const x=cx+dx, y=cy+dy; if (x>=0&&y>=0&&x<G&&y<G) grid[y*G+x]=1; } });
  /** @type {number[][]} */ const pts = []; let tot = 0; for (let i=0;i<grid.length;i++) if (grid[i]) tot++;
  const stride = Math.max(1, Math.floor(tot/3000)); let k = 0;
  for (let i=0;i<grid.length;i++) if (grid[i] && (k++ % stride === 0)) pts.push([(i%G + 0.5)*GRID_C - 260, (Math.floor(i/G) + 0.5)*GRID_C - 260]);
  state.prevGrid = grid; state.prevPts = pts; state.prevTex = TEX_ALIGN ? texPoints(texGrad(cal, 105)) : null;
  state.prevLum = TEX_ALIGN ? lumRaster(cal, 110) : null;
  // v31 : relevé couleur de cette image, calculé seulement si l'image suivante est prise à la longue-vue (colRefine)
  state.prevCol = TEX_ALIGN && DIFF_COL ? {img: state.img, cal: {...cal}} : null;
  state.carry = state.holes.map(h => ({mm: imgToMm(cal, h.x, h.y), s: h.s||0, split: h.split, o: h.o, manual: h.manual, est: h.est, diff: h.diff}));
  state.curSeries = state.holes.reduce((m,h)=>Math.max(m, h.s||0), state.curSeries) + 1;
  return true;
}

export { GRID_C, GRID_N, detectAndMerge, detectHoles, prepareNextSeries, serColor, setInk };
