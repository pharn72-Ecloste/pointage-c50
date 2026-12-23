// @ts-check
// Pointage C50 : module « calage ». Code sorti tel quel de index.html en v38 (modules natifs, sans compilation).
import { R_BLACK, state } from "./commun.js";

// ---------- calibration ----------
// handles = {t,r,b,l} en px image, posés sur le bord du visuel noir (Ø200 mm)
/** @returns {Calage | null} null sans poignées ou si elles sont alignées */
function getCal(){
  const h = state.handles; if (!h) return null;
  const cx = (h.t.x+h.r.x+h.b.x+h.l.x)/4, cy = (h.t.y+h.r.y+h.b.y+h.l.y)/4;
  const a = (h.r.x-h.l.x)/(2*R_BLACK), c = (h.r.y-h.l.y)/(2*R_BLACK);  // colonne x-mm
  const b = (h.b.x-h.t.x)/(2*R_BLACK), d = (h.b.y-h.t.y)/(2*R_BLACK);  // colonne y-mm (vers le bas)
  const det = a*d - b*c; if (Math.abs(det) < 1e-9) return null;
  // Perspective : une photo prise de biais décale le centre apparent des anneaux d'autant plus qu'ils sont grands.
  // Modèle : p = c0 + M·u / (1 + w·u). Le cercle de rayon r a pour image une ellipse dont le centre est décalé
  // de −M·w·r² (et non de −M·w·r²/2 : le point vers lequel la photo penche et le point opposé se décalent tous deux
  // de r²·w). Les poignées donnent l'ellipse du visuel noir (centre chx, chy) ; le vrai centre est c0 = ch + M·R²·w.
  const w = state.persp || [0,0], k2 = R_BLACK*R_BLACK;
  const c0x = cx + (a*w[0] + b*w[1])*k2, c0y = cy + (c*w[0] + d*w[1])*k2;
  return {cx:c0x, cy:c0y, chx:cx, chy:cy, w, M:[a,b,c,d], Mi:[d/det, -b/det, -c/det, a/det], pxmm: Math.sqrt(Math.abs(det))};
}
/** @param {Calage} cal @param {number} x @param {number} y px @returns {[number, number]} mm, y vers le bas */
function imgToU(cal, x, y){ const dx=x-cal.cx, dy=y-cal.cy, m=cal.Mi, qx=m[0]*dx+m[1]*dy, qy=m[2]*dx+m[3]*dy, f=1/(1 - cal.w[0]*qx - cal.w[1]*qy); return [qx*f, qy*f]; }
/** @param {Calage} cal @param {number} x @param {number} y px @returns {Coup} mm, y vers le haut */
function imgToMm(cal, x, y){ const u = imgToU(cal, x, y); return {x:u[0], y:-u[1]}; }
/** @param {Calage} cal @param {number} x @param {number} y mm, y vers le haut @returns {Point} px */
function mmToImg(cal, x, y){ const m=cal.M, yd=-y, f=1/(1 + cal.w[0]*x + cal.w[1]*yd); return {x: cal.cx + (m[0]*x + m[1]*yd)*f, y: cal.cy + (m[2]*x + m[3]*yd)*f}; }
/** @param {number} cx @param {number} cy centre, px @param {Matrice2 | number[]} M [a,b,c,d] px/mm @returns {Poignees} */
function handlesFrom(cx, cy, M){ // M = [a,b,c,d] px/mm
  /** @param {number} ux @param {number} uy @returns {Point} */
  const p = (ux,uy) => ({x: cx + M[0]*ux + M[1]*uy, y: cy + M[2]*ux + M[3]*uy});
  return {t:p(0,-R_BLACK), r:p(R_BLACK,0), b:p(0,R_BLACK), l:p(-R_BLACK,0)};
}

/** @param {CanvasRenderingContext2D} ctx @param {number} W @param {number} H @returns {Uint8Array} niveaux de gris */
function grayOf(ctx, W, H){
  const d = ctx.getImageData(0,0,W,H).data, g = new Uint8Array(W*H);
  for (let i=0,j=0;i<g.length;i++,j+=4) g[i] = (d[j]*77 + d[j+1]*150 + d[j+2]*29) >> 8;
  return g;
}
/** Seuil d'Otsu. @param {Uint8Array} g @returns {number} */
function otsu(g){
  const h = new Float64Array(256); for (const v of g) h[v]++;
  let sum=0; for (let i=0;i<256;i++) sum += i*h[i];
  let sB=0, wB=0, best=0, t=128; const tot=g.length;
  for (let i=0;i<256;i++){ wB += h[i]; if(!wB) continue; const wF = tot-wB; if(!wF) break; sB += i*h[i];
    const mB = sB/wB, mF = (sum-sB)/wF, v = wB*wF*(mB-mF)**2; if (v>best){best=v;t=i;} }
  return t;
}
/** @typedef {{id: number, area: number, minx: number, maxx: number, miny: number, maxy: number, touch: boolean, px: number[]}} Composante */
/**
 * Composantes connexes (4-voisinage) d'un masque.
 * @param {ArrayLike<number>} mask @param {number} W @param {number} H
 * @returns {{lab: Int32Array, comps: Composante[]}}
 */
function components(mask, W, H){
  /** @type {Composante[]} */ const comps = [];
  const lab = new Int32Array(W*H), st = new Int32Array(W*H); let n=0;
  for (let i=0;i<mask.length;i++){
    if (!mask[i] || lab[i]) continue;
    n++; let sp=0; st[sp++]=i; lab[i]=n;
    /** @type {Composante} */
    const c={id:n, area:0, minx:W, maxx:0, miny:H, maxy:0, touch:false, px:[]};
    while (sp){
      const k = st[--sp], x = k%W, y = (k/W)|0;
      c.area++; c.px.push(k);
      if (x<c.minx)c.minx=x; if(x>c.maxx)c.maxx=x; if(y<c.miny)c.miny=y; if(y>c.maxy)c.maxy=y;
      if (x===0||y===0||x===W-1||y===H-1) c.touch=true;
      if (x>0   && mask[k-1] && !lab[k-1]){lab[k-1]=n; st[sp++]=k-1;}
      if (x<W-1 && mask[k+1] && !lab[k+1]){lab[k+1]=n; st[sp++]=k+1;}
      if (y>0   && mask[k-W] && !lab[k-W]){lab[k-W]=n; st[sp++]=k-W;}
      if (y<H-1 && mask[k+W] && !lab[k+W]){lab[k+W]=n; st[sp++]=k+W;}
    }
    comps.push(c);
  }
  return {lab, comps};
}

/** Premier calage sur le disque noir. @param {boolean} close fermeture morphologique @returns {boolean} faux : poignées de repli */
function autoCalib(close){
  const img = state.img; if (!img) return false;
  const s = Math.min(1, 720/Math.max(img.width, img.height));
  const W = Math.round(img.width*s), H = Math.round(img.height*s);
  const c = document.createElement("canvas"); c.width=W; c.height=H;
  const x = c.getContext("2d", {willReadFrequently:true});
  if (!x) throw new Error("Canvas 2D indisponible");   // v40 : explicite (jamais vu sur un navigateur récent)
  x.drawImage(img,0,0,W,H);
  const g = grayOf(x, W, H), t = otsu(g);
  const dark = new Uint8Array(W*H); for (let i=0;i<g.length;i++) dark[i] = g[i] < t ? 1 : 0;
  // close : fermeture morphologique. À cette résolution un cordon blanc ne fait qu'un ou deux pixels et peut couper
  // le visuel en un disque et des couronnes ; on ne garderait alors que le disque intérieur (cible 25 ou 50 % trop petite).
  // Elle n'est pas appliquée d'office : elle déplace un peu le calage des photos qui passent déjà.
  const mask = close ? morph(morph(dark, W, H, 2, false), W, H, 2, true) : dark;
  const {lab, comps} = components(mask, W, H);
  /** @type {Composante | null} */ let best=null;
  for (const cp of comps){
    if (cp.touch || cp.area < 0.004*W*H) continue;
    const bw = cp.maxx-cp.minx+1, bh = cp.maxy-cp.miny+1, fill = cp.area/(bw*bh), asp = bw/bh;
    if (fill < 0.5 || fill > 0.9 || asp < 0.6 || asp > 1.67) continue;
    if (!best || cp.area > best.area) best = cp;
  }
  if (!best){ // repli : visuel supposé au centre de l'image
    const R = Math.min(img.width, img.height)*0.2/R_BLACK;
    state.handles = handlesFrom(img.width/2, img.height/2, [R,0,0,R]);
    return false;
  }
  // remplit les trous internes (impacts, chiffres) puis moments d'inertie
  const bx0=best.minx, by0=best.miny, bw=best.maxx-bx0+1, bh=best.maxy-by0+1;
  const out = new Uint8Array(bw*bh), id = best.id;
  /** @type {number[]} */ const st=[];
  /** @param {number} xx @param {number} yy */
  const inC = (xx,yy) => lab[(yy+by0)*W + xx+bx0] === id;
  for (let xx=0;xx<bw;xx++){ for (const yy of [0,bh-1]) if(!inC(xx,yy)&&!out[yy*bw+xx]){out[yy*bw+xx]=1;st.push(yy*bw+xx);} }
  for (let yy=0;yy<bh;yy++){ for (const xx of [0,bw-1]) if(!inC(xx,yy)&&!out[yy*bw+xx]){out[yy*bw+xx]=1;st.push(yy*bw+xx);} }
  while (st.length){ const k=/** @type {number} */ (st.pop()), xx=k%bw, yy=(k/bw)|0;
    for (const [nx,ny] of [[xx-1,yy],[xx+1,yy],[xx,yy-1],[xx,yy+1]]){
      if (nx<0||ny<0||nx>=bw||ny>=bh) continue; const kk=ny*bw+nx;
      if (!out[kk] && !inC(nx,ny)){ out[kk]=1; st.push(kk); } } }
  let n=0, sx=0, sy=0;
  for (let yy=0;yy<bh;yy++) for (let xx=0;xx<bw;xx++) if(!out[yy*bw+xx]){ n++; sx+=xx; sy+=yy; }
  const mx=sx/n, my=sy/n; let cxx=0, cyy=0, cxy=0;
  for (let yy=0;yy<bh;yy++) for (let xx=0;xx<bw;xx++) if(!out[yy*bw+xx]){ const dx=xx-mx, dy=yy-my; cxx+=dx*dx; cyy+=dy*dy; cxy+=dx*dy; }
  cxx=4*cxx/n; cyy=4*cyy/n; cxy=4*cxy/n;   // 4Σ = M·Mᵀ (en px de travail, rayon 1)
  const det = Math.sqrt(Math.max(1e-9, cxx*cyy-cxy*cxy)), tr = Math.sqrt(cxx+cyy+2*det);
  const k = 1/(s*R_BLACK*tr);
  /** @type {Matrice2} */
  const M = [(cxx+det)*k, cxy*k, cxy*k, (cyy+det)*k];
  state.handles = handlesFrom((mx+bx0+0.5)/s, (my+by0+0.5)/s, M);
  return true;
}

// Affine le calage sur les anneaux imprimés : cordons blancs du 9 (r = 50) et du 8 (r = 75), bord du visuel (r = 100).
// Le décalage de leurs centres apparents (proportionnel à r²) donne la perspective et le vrai centre.
/** @returns {{shift: number, scale: number, rings: number} | null} null si moins de deux anneaux ou perspective invraisemblable */
function refineCalib(){
  state.persp = [0,0];
  const cal = getCal(), img = state.img; if (!cal || !img) return null;
  const W = img.width, H = img.height;
  const ctx = img.getContext("2d", {willReadFrequently:true});
  if (!ctx) throw new Error("Canvas 2D indisponible");
  const g = grayOf(ctx, W, H);
  /** @param {number} x @param {number} y @returns {number} niveau de gris, −1 hors de l'image */
  const at = (x,y) => { const xi = Math.round(x), yi = Math.round(y); return (xi<0||yi<0||xi>=W||yi>=H) ? -1 : g[yi*W+xi]; };
  /** @type {MesureAnneau[]} */ const meas = [];
  for (const [R, type] of /** @type {[number, string][]} */ ([[50,"line"],[75,"line"],[100,"edge"]])){
    /** @type {[number, number][]} */ const pts = [];
    for (let a=0; a<360; a+=1.5){
      const th = a*Math.PI/180, co = Math.cos(th), sn = Math.sin(th);
      /** @type {number[]} */ const prof = [];
      let ok = true;
      for (let r=R-6; r<=R+(type==="edge"?9:6)+0.001; r+=0.2){ const p = mmToImg(cal, r*co, -r*sn), v = at(p.x, p.y); if (v<0){ ok=false; break; } prof.push(v); }
      if (!ok) continue;
      if (type === "line"){
        const srt = prof.slice().sort((x,y)=>x-y), base = srt[srt.length>>1]; let mx=-1, mi=0;
        prof.forEach((v,i)=>{ if (v>mx){mx=v;mi=i;} });
        if (mx - base < 28) continue;
        const half = base + 0.5*(mx-base); let sw=0, sr=0, i0=mi, i1=mi;
        while (i0>0 && prof[i0-1]>half) i0--; while (i1<prof.length-1 && prof[i1+1]>half) i1++;
        if ((i1-i0)*0.2 > 2.2) continue;                         // trop large pour un cordon : chiffre ou fibres arrachées
        for (let i=i0;i<=i1;i++){ const wv = prof[i]-half; sw += wv; sr += wv*(R-6+i*0.2); }
        pts.push([th, sr/sw]);
      } else {
        let best=0, bi=-1; for (let i=3;i<58;i++){ const d = (prof[i+3]+prof[i+2]) - (prof[i-3]+prof[i-2]); if (d>best){best=d;bi=i;} }
        if (best < 60) continue;
        // un vrai bord reste clair au-delà ; un cordon blanc pris pour le bord redevient noir après 1 mm
        const lo = (prof[bi-3]+prof[bi-2])/2, hi = (prof[bi+3]+prof[bi+2])/2, beyond = prof.slice(bi+8, bi+16);
        if (beyond.length < 4 || Math.min(...beyond) < (lo+hi)/2) continue;
        pts.push([th, R-6+bi*0.2]);
      }
    }
    if (pts.length < 70) continue;
    // ajustement robuste de r(θ) = R' + dx·cosθ + dy·sinθ (dy vers le bas)
    /** @type {MesureAnneau | null} */ let fit = null;
    let keep = pts;
    for (let it=0; it<5; it++){
      let s11=0,s12=0,s13=0,s22=0,s23=0,s33=0,b1=0,b2=0,b3=0;
      for (const [th,r] of keep){ const c=Math.cos(th), sn=Math.sin(th); s11+=1; s12+=c; s13+=sn; s22+=c*c; s23+=c*sn; s33+=sn*sn; b1+=r; b2+=r*c; b3+=r*sn; }
      const det = s11*(s22*s33-s23*s23) - s12*(s12*s33-s23*s13) + s13*(s12*s23-s22*s13); if (Math.abs(det)<1e-9) break;
      const R0 = (b1*(s22*s33-s23*s23) - s12*(b2*s33-s23*b3) + s13*(b2*s23-s22*b3))/det;
      const dx = (s11*(b2*s33-s23*b3) - b1*(s12*s33-s23*s13) + s13*(s12*b3-b2*s13))/det;
      const dy = (s11*(s22*b3-b2*s23) - s12*(s12*b3-b2*s13) + b1*(s12*s23-s22*s13))/det;
      const res = keep.map(([th,r]) => r - R0 - dx*Math.cos(th) - dy*Math.sin(th));
      const sd = Math.sqrt(res.reduce((a,v)=>a+v*v,0)/res.length), lim = Math.max(0.5, 2.2*sd);
      fit = {R, R0, dx, dy, n: keep.length, sd};           // (dx, dy) : décalage du centre de l'anneau, y vers le bas
      const nk = keep.filter((p,i)=>Math.abs(res[i])<=lim); if (nk.length === keep.length || nk.length < 60) break; keep = nk;
    }
    if (fit && fit.sd < 1.2) meas.push(fit);
  }
  state.calInfo = meas;
  if (meas.length < 2) return null;
  // δ(r) = c0' + k·r²  (régression sur r²)
  const n = meas.length, mr = meas.reduce((a,m)=>a+m.R*m.R,0)/n, mdx = meas.reduce((a,m)=>a+m.dx,0)/n, mdy = meas.reduce((a,m)=>a+m.dy,0)/n;
  let vr=0, cx_=0, cy_=0; meas.forEach(m => { const q = m.R*m.R - mr; vr += q*q; cx_ += q*(m.dx-mdx); cy_ += q*(m.dy-mdy); });
  const kx = cx_/vr, ky = cy_/vr, R2 = R_BLACK*R_BLACK;
  if (Math.hypot(kx,ky)*R2 > 10) return null;                 // perspective invraisemblable : on garde le calage simple
  const e = [mdx + kx*(R2-mr), mdy + ky*(R2-mr)];             // centre apparent du visuel dans l'ancien repère
  const ed = meas.find(m => m.R === R_BLACK), sc = ed ? ed.R0/R_BLACK : 1;   // échelle : sur le bord du visuel seulement (un cordon se mesure à son bord extérieur, pas en son milieu)
  const M = cal.M.map(v => v*sc);
  state.handles = handlesFrom(cal.chx + cal.M[0]*e[0] + cal.M[1]*e[1], cal.chy + cal.M[2]*e[0] + cal.M[3]*e[1], M);
  state.persp = [-kx, -ky];                                   // décalage mesuré k·r² = −w·r² (v12 et avant : −2k, perspective doublée)
  return {shift: Math.hypot(kx,ky)*R2, scale: sc, rings: n};
}

// Calage complet. Si les trois anneaux ne sont pas tous retrouvés, le disque noir pris par autoCalib est peut-être
// l'intérieur d'un cordon (r = 75 ou 50) : on réessaie à ces échelles, puis avec la fermeture, et on garde l'essai
// qui retrouve le plus d'anneaux. state.calSuspect signale un calage sans bord du visuel ou avec un seul anneau :
// on ne détecte rien dessus.
/** @returns {boolean} faux si aucun disque noir n'a été trouvé (poignées de repli) */
function calibrate(){
  state.calSuspect = false;
  const rings = () => (state.calInfo||[]).length;
  /** @type {{n: number, handles: Poignees | null, persp: [number, number] | undefined, info: MesureAnneau[]} | null} */
  let best = null;
  for (const close of [false, true]){
    if (!autoCalib(close)) continue;
    const h0 = state.handles, cal0 = getCal();
    if (!h0 || !cal0) continue;   // autoCalib vient de poser des poignées valides : jamais nul en pratique
    const cx = (h0.t.x+h0.r.x+h0.b.x+h0.l.x)/4, cy = (h0.t.y+h0.r.y+h0.b.y+h0.l.y)/4, M0 = cal0.M;
    for (const k of [1, R_BLACK/75, R_BLACK/50]){
      state.handles = handlesFrom(cx, cy, M0.map(v => v*k));
      refineCalib();
      if (!best || rings() > best.n) best = {n: rings(), handles: state.handles, persp: state.persp, info: state.calInfo || []};
      if (best.n === 3) break;
    }
    if (best && best.n === 3) break;
  }
  if (!best){ state.persp = [0,0]; state.calInfo = []; return false; }   // autoCalib a posé les poignées de repli
  state.handles = best.handles; state.persp = best.persp; state.calInfo = best.info;
  state.calSuspect = best.n < 2 || !best.info.some(m => m.R === R_BLACK);
  return true;
}

// ---------- détection des impacts ----------
/** @param {ArrayLike<number>} src @param {Uint32Array | Uint16Array | Float32Array | Float64Array | Int32Array} dst @param {number} W @param {number} H @param {number} k @param {boolean} horiz */
function boxSum1D(src, dst, W, H, k, horiz){
  // somme glissante de fenêtre 2k+1 le long d'un axe
  if (horiz){
    for (let y=0;y<H;y++){ let acc=0; const o=y*W;
      for (let x=-k;x<W+k;x++){ const add=x+k, rem=x-k-1;
        if (add<W) acc+=src[o+add]; if (rem>=0) acc-=src[o+rem]; if (x>=0&&x<W) dst[o+x]=acc; } }
  } else {
    for (let x=0;x<W;x++){ let acc=0;
      for (let y=-k;y<H+k;y++){ const add=y+k, rem=y-k-1;
        if (add<H) acc+=src[add*W+x]; if (rem>=0) acc-=src[rem*W+x]; if (y>=0&&y<H) dst[y*W+x]=acc; } }
  }
}
/** Dilatation ou érosion carrée de rayon k. @param {ArrayLike<number>} mask @param {number} W @param {number} H @param {number} k @param {boolean} erode @returns {Uint8Array} */
function morph(mask, W, H, k, erode){
  // v36 : même résultat que la version à deux sommes glissantes, sans tableau Uint16 intermédiaire et avec un passage
  // vertical qui lit les lignes dans l'ordre de la mémoire (colonnes cumulées dans acc).
  const N = W*H, full = 2*k+1, m1 = new Uint8Array(N), o = new Uint8Array(N), kh = Math.min(k, W);
  for (let y=0;y<H;y++){ const r = y*W; let acc = 0;
    for (let x=0;x<kh;x++) acc += mask[r+x];
    for (let x=0;x<W;x++){ const add = x+k, rem = x-k-1;
      if (add < W) acc += mask[r+add]; if (rem >= 0) acc -= mask[r+rem];
      m1[r+x] = erode ? (acc === full ? 1 : 0) : (acc > 0 ? 1 : 0); } }
  const acc = new Uint16Array(W), kv = Math.min(k, H);
  for (let y=0;y<kv;y++){ const r = y*W; for (let x=0;x<W;x++) acc[x] += m1[r+x]; }
  for (let y=0;y<H;y++){ const add = y+k, rem = y-k-1;
    if (add < H){ const r = add*W; for (let x=0;x<W;x++) acc[x] += m1[r+x]; }
    if (rem >= 0){ const r = rem*W; for (let x=0;x<W;x++) acc[x] -= m1[r+x]; }
    const r = y*W;
    if (erode) for (let x=0;x<W;x++) o[r+x] = acc[x] === full ? 1 : 0; else for (let x=0;x<W;x++) o[r+x] = acc[x] > 0 ? 1 : 0; }
  return o;
}

/** @param {number} r @param {number} g @param {number} b 0–255 @returns {[number, number, number]} teinte (°), saturation, valeur (0–1) */
function rgbHSV(r,g,b){ const mx=Math.max(r,g,b), mn=Math.min(r,g,b), d=mx-mn; let h=0;
  if (d>0){ if (mx===r) h=((g-b)/d)%6; else if (mx===g) h=(b-r)/d+2; else h=(r-g)/d+4; h*=60; if(h<0)h+=360; }
  return [h, mx>0?d/mx:0, mx/255]; }
/** Écart entre deux teintes, ° (0–180). @param {number} a @param {number} b */
const hueDist = (a,b) => Math.abs(((a-b)%360+540)%360-180);

export { calibrate, components, getCal, handlesFrom, hueDist, imgToMm, mmToImg, morph, refineCalib, rgbHSV };
