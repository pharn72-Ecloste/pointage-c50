// @ts-check
// Pointage C50 : module « rapport » (v52). Rapport PDF d'une page pour une séance : cible dessinée avec les impacts, points,
// groupement (R50, R90), séries et liste des coups. Le PDF est écrit à la main (texte, traits, cercles, police Helvetica du
// lecteur PDF) : aucune bibliothèque, aucun réseau, et le module ne touche pas à la page, ce qui permet de le tester sous Node.
// Idée d'un rapport PDF reprise de l'appli d'un camarade ; rien de son code.
import { MOA_PER_MRAD, R_BLACK, R_X, ZONE_W, fmt, sgn } from "./commun.js";
import { DOUTE_MM, computeStats, fourchette, scoreShot, toPts } from "./score.js";

const PAGE_W = 595.28, PAGE_H = 841.89;   // A4 en points

// ---------- écriture du PDF ----------
// Caractères hors de Latin-1 que l'encodage WinAnsi des polices standard sait écrire (les autres deviennent « ? »).
/** @type {Record<string, number>} */
const WIN = {"€":0x80, "‚":0x82, "„":0x84, "…":0x85, "‘":0x91, "’":0x92, "“":0x93, "”":0x94, "•":0x95, "–":0x96, "—":0x97, "œ":0x9C, "Œ":0x8C, "≈":0x7E, "σ":0x73, "✎":0x2A};
/** Texte → octets WinAnsi (chaîne de caractères 0–255), échappé pour une chaîne PDF entre parenthèses. @param {string} t */
function pdfTexte(t){
  let o = "";
  for (const ch of String(t).normalize("NFC")){
    const c = ch.codePointAt(0) ?? 63;
    const b = WIN[ch] ?? (c >= 32 && c <= 126 || c >= 160 && c <= 255 ? c : c === 9 ? 32 : 63);
    const s = String.fromCharCode(b);
    o += s === "(" || s === ")" || s === "\\" ? "\\" + s : s;
  }
  return o;
}
// Largeurs Helvetica (millièmes d'em) des caractères des nombres, pour aligner les colonnes à droite ; 556 pour le reste
// (valeur des chiffres) : une estimation suffit pour le texte courant, coupé à la longueur, jamais aligné à droite.
/** @type {Record<string, number>} */
const LARG = {" ":278, ",":278, ".":278, "+":584, "-":333, "–":556, "/":278, "%":889, "(":333, ")":333, ":":278, "I":278, "i":222, "l":222, "j":222, "f":278, "t":278, "r":333};
/** @param {string} t @param {number} taille */
const largeur = (t, taille) => [...t].reduce((a, ch) => a + (LARG[ch] ?? 556), 0) * taille / 1000;

/** @param {number} v */
const n2 = v => (Math.round(v*100)/100).toString();
/** Couleur « #RRGGBB » → « r g b » (0–1). @param {string} hex */
function rgb(hex){
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return "0 0 0";
  return [m[1], m[2], m[3]].map(h => n2(parseInt(h, 16)/255)).join(" ");
}

/** Page en cours de dessin : liste d'opérations PDF ; y compté depuis le HAUT de la page (converti à l'écriture). */
class Page {
  constructor(){
    /** @type {string[]} */
    this.ops = [];
  }
  /** @param {number} y */
  Y(y){ return n2(PAGE_H - y); }
  /**
   * @param {number} x @param {number} y ligne de base, depuis le haut @param {string} t
   * @param {{taille?: number, gras?: boolean, coul?: string, droite?: boolean, centre?: boolean}} [o]
   */
  texte(x, y, t, o = {}){
    const taille = o.taille ?? 9, w = o.droite || o.centre ? largeur(t, taille) : 0;
    const x0 = o.droite ? x - w : o.centre ? x - w/2 : x;
    this.ops.push(`BT /${o.gras ? "F2" : "F1"} ${taille} Tf ${rgb(o.coul ?? "#1b1b1b")} rg ${n2(x0)} ${this.Y(y)} Td (${pdfTexte(t)}) Tj ET`);
  }
  /** @param {number} x1 @param {number} y1 @param {number} x2 @param {number} y2 @param {string} [coul] @param {number} [ep] */
  trait(x1, y1, x2, y2, coul = "#999999", ep = 0.5){
    this.ops.push(`${rgb(coul)} RG ${n2(ep)} w [] 0 d ${n2(x1)} ${this.Y(y1)} m ${n2(x2)} ${this.Y(y2)} l S`);
  }
  /** @param {number} x @param {number} y coin haut gauche @param {number} w @param {number} h @param {string} coul */
  rect(x, y, w, h, coul){ this.ops.push(`${rgb(coul)} rg ${n2(x)} ${this.Y(y + h)} ${n2(w)} ${n2(h)} re f`); }
  /**
   * Cercle (quatre arcs de Bézier).
   * @param {number} cx @param {number} cy @param {number} r
   * @param {{plein?: string, trait?: string, ep?: number, tirets?: number[]}} o
   */
  cercle(cx, cy, r, o){
    const k = 0.5523*r, X = cx, Yc = PAGE_H - cy, f = n2;
    const p = `${f(X + r)} ${f(Yc)} m ${f(X + r)} ${f(Yc + k)} ${f(X + k)} ${f(Yc + r)} ${f(X)} ${f(Yc + r)} c `
      + `${f(X - k)} ${f(Yc + r)} ${f(X - r)} ${f(Yc + k)} ${f(X - r)} ${f(Yc)} c `
      + `${f(X - r)} ${f(Yc - k)} ${f(X - k)} ${f(Yc - r)} ${f(X)} ${f(Yc - r)} c `
      + `${f(X + k)} ${f(Yc - r)} ${f(X + r)} ${f(Yc - k)} ${f(X + r)} ${f(Yc)} c`;
    const style = o.plein && o.trait ? "B" : o.plein ? "f" : "S";
    this.ops.push(`${o.plein ? rgb(o.plein) + " rg " : ""}${o.trait ? rgb(o.trait) + " RG " : ""}${n2(o.ep ?? 0.5)} w [${(o.tirets ?? []).map(n2).join(" ")}] 0 d ${p} ${style}`);
  }
  /** Restreint le dessin qui suit au rectangle (jusqu'à fin()). @param {number} x @param {number} y @param {number} w @param {number} h */
  debutClip(x, y, w, h){ this.ops.push(`q ${n2(x)} ${this.Y(y + h)} ${n2(w)} ${n2(h)} re W n`); }
  finClip(){ this.ops.push("Q"); }
}

/**
 * Document PDF 1.4 d'une page, avec Helvetica et Helvetica-Bold (polices standard, non embarquées).
 * @param {Page} page @param {string} titre @returns {Uint8Array}
 */
function pdfOctets(page, titre){
  const flux = page.ops.join("\n");
  const objets = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Length ${flux.length} >>\nstream\n${flux}\nendstream`,
    `<< /Title (${pdfTexte(titre)}) /Producer (Pointage C50) >>`
  ];
  let s = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
  /** @type {number[]} */ const pos = [];
  objets.forEach((o, i) => { pos.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = s.length;
  s += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n` + pos.map(p => String(p).padStart(10, "0") + " 00000 n \n").join("");
  s += `trailer\n<< /Size ${objets.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255;   // tout est déjà en octets (WinAnsi)
  return b;
}

// ---------- mise en page du rapport ----------
/** @param {string} d AAAA-MM-JJ */
const dateFr = d => { const [y, m, j] = String(d).split("-"); return j ? `${j}/${m}/${y}` : String(d); };
/** Coupe un texte en lignes d'au plus `max` caractères, aux espaces. @param {string} t @param {number} max */
function lignes(t, max){
  /** @type {string[]} */ const out = []; let cur = "";
  for (const mot of String(t).replace(/\s+/g, " ").trim().split(" ")){
    if (!mot) continue;
    if ((cur + " " + mot).trim().length > max && cur){ out.push(cur); cur = ""; }
    cur = (cur ? cur + " " : "") + (mot.length > max ? mot.slice(0, max - 1) + "…" : mot);
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * Rapport PDF d'une page.
 * @param {SeanceSansId} s séance (format d'enregistrement, coups en mm)
 * @param {{tireur?: string, version?: string, nonLoc?: number, couleur?: (serie: number) => string, genereLe?: Date}} [o]
 *   nonLoc : coups annoncés non localisés (élargit la fourchette) ; couleur : couleur d'une série
 * @returns {Uint8Array}
 */
function rapportPdf(s, o = {}){
  const P = new Page(), M = 40, cal = Number(s.caliberMm) || 9, dist = Number(s.distanceM) || 0;
  const coul = o.couleur ?? (() => "#FF6B2C");
  const shots = toPts(s.shots), sers = s.shots.map(p => p[2] || 0), st = computeStats(shots, cal, dist);
  const nSer = Math.max(1, Number(s.series) || 1, ...sers.map(k => k + 1));
  const fo = fourchette(shots, cal, Math.max(0, o.nonLoc || 0));
  const ORANGE = "#E2551B", GRIS = "#666666";

  // en-tête
  let y = M + 14;
  P.texte(M, y, "Pointage C50 · rapport de séance", {taille: 16, gras: true});
  P.texte(PAGE_W - M, y, dateFr(s.date), {taille: 14, gras: true, droite: true});
  y += 18;
  const info = [o.tireur ? "Tireur : " + o.tireur : "", s.arme ? "Arme : " + s.arme : "", s.calibre || (cal + " mm"), dist ? dist + " m" : "",
    s.mun || "", s.pos || ""].filter(Boolean).join(" · ");
  for (const l of lignes(info, 105).slice(0, 2)){ P.texte(M, y, l, {taille: 9.5, coul: "#333333"}); y += 12; }
  P.trait(M, y - 4, PAGE_W - M, y - 4, "#BBBBBB", 0.7);

  // cible dessinée (zoom sur les impacts, comme le détail de l'historique)
  const top = y + 6, side = 262, x0 = M;
  const ext = Math.max(40, ...shots.map(p => Math.max(Math.abs(p.x), Math.abs(p.y)) + cal)) * 1.1;
  const k = side/(2*ext), cx = x0 + side/2, cy = top + side/2;
  /** @param {number} x @param {number} yy mm, y vers le haut */
  const T = (x, yy) => ({x: cx + x*k, y: cy - yy*k});
  P.debutClip(x0, top, side, side);
  P.rect(x0, top, side, side, "#E8DFCB");
  P.cercle(cx, cy, R_BLACK*k, {plein: "#1B1B1B"});
  for (let z = 1; z <= 10; z++){ const R = (11 - z)*ZONE_W; if (R > ext*1.5) continue;
    P.cercle(cx, cy, R*k, {trait: R <= R_BLACK ? "#CFC6B2" : "#1B1B1B", ep: 0.6});
    // chiffre de la zone, à droite, au milieu de la bande (zones 1 à 9)
    if (z < 10 && R - ZONE_W/2 < ext*1.4) P.texte(cx + (R - ZONE_W/2)*k, cy + 3, String(z), {taille: 7, centre: true, coul: R <= R_BLACK ? "#CFC6B2" : "#1B1B1B"}); }
  P.cercle(cx, cy, R_X*k, {trait: "#CFC6B2", ep: 0.4});
  shots.forEach((p, i) => { const q = T(p.x, p.y);
    P.cercle(q.x, q.y, Math.max(1.5, cal/2*k), {plein: coul(sers[i]), trait: "#000000", ep: 0.5}); });
  if (st.n >= 2 && st.mx != null && st.my != null){
    const c = T(st.mx, st.my);
    if (st.r50 != null) P.cercle(c.x, c.y, st.r50*k, {trait: ORANGE, ep: 1.2});
    if (st.r90 != null) P.cercle(c.x, c.y, st.r90*k, {trait: ORANGE, ep: 1, tirets: [4, 3]});
  }
  if (st.n && st.mx != null && st.my != null){ const c = T(st.mx, st.my);
    P.trait(c.x - 7, c.y, c.x + 7, c.y, ORANGE, 1.6); P.trait(c.x, c.y - 7, c.x, c.y + 7, ORANGE, 1.6); }
  if (shots.length <= 40) shots.forEach((p, i) => { const q = T(p.x, p.y), r = Math.max(1.5, cal/2*k);
    P.texte(q.x + r + 1, q.y - r + 1, String(i + 1), {taille: 6.5, gras: true, coul: Math.hypot(p.x, p.y) < R_BLACK ? "#FFFFFF" : "#000000"}); });
  P.finClip();
  P.trait(x0, top, x0 + side, top, "#999999"); P.trait(x0, top + side, x0 + side, top + side, "#999999");
  P.trait(x0, top, x0, top + side, "#999999"); P.trait(x0 + side, top, x0 + side, top + side, "#999999");
  P.texte(x0, top + side + 11, `Croix : point moyen d'impact (PMI). Cercle plein : R50, en tirets : R90. Côté : ${fmt(2*ext, 0)} mm.`, {taille: 7, coul: GRIS});

  // points et groupement (colonne de droite)
  const xr = x0 + side + 22, wr = PAGE_W - M - xr;
  let yr = top + 22;
  P.texte(xr, yr, String(st.total), {taille: 26, gras: true});
  P.texte(xr + largeur(String(st.total), 26) + 6, yr, `/ ${st.n*10} points`, {taille: 11, coul: "#333333"});
  yr += 15;
  if (fo.lo !== fo.hi){ P.texte(xr, yr, `entre ${fo.lo} et ${fo.hi}` + (fo.doutes.length ? ` · ${fo.doutes.length} coup${fo.doutes.length > 1 ? "s" : ""} à vérifier` : "")
      + (o.nonLoc ? ` · ${o.nonLoc} non localisé${o.nonLoc > 1 ? "s" : ""}` : ""), {taille: 9, coul: ORANGE}); yr += 13; }
  P.texte(xr, yr, `${st.n} coup${st.n > 1 ? "s" : ""} · décimal ${fmt(st.dec, 1)} · moyenne ${st.n ? fmt(st.avg, 2) : "–"} · ${st.x} X`, {taille: 9}); yr += 20;

  const cMm = xr + wr*0.62, cMoa = xr + wr*0.81, cMrad = xr + wr;
  P.texte(xr, yr, "Groupement", {taille: 10, gras: true});
  P.texte(cMm, yr, "mm", {taille: 8, gras: true, droite: true});
  if (dist){ P.texte(cMoa, yr, "MOA", {taille: 8, gras: true, droite: true}); P.texte(cMrad, yr, "mrad", {taille: 8, gras: true, droite: true}); }
  yr += 4; P.trait(xr, yr, xr + wr, yr, "#BBBBBB");
  /** @type {[string, number | undefined, boolean?][]} */
  const rows = [["PMI horizontal", st.mx, true], ["PMI vertical", st.my, true], ["Écart-type H", st.sdx], ["Écart-type V", st.sdy],
    ["Écart-type radial", st.sdr], ["Rayon moyen", st.mr], ["R50 · 50 % des coups", st.r50], ["R90 · 90 % des coups", st.r90], ["Groupement (écart)", st.es]];
  for (const [l, v, signe] of rows){
    yr += 12.5; const f = signe ? sgn : fmt;
    P.texte(xr, yr, l, {taille: 9});
    P.texte(cMm, yr, f(v, 1), {taille: 9, droite: true});
    if (dist){ P.texte(cMoa, yr, v == null ? "–" : f(st.toMoa(v), 2), {taille: 9, droite: true}); P.texte(cMrad, yr, v == null ? "–" : f(st.toMrad(v), 2), {taille: 9, droite: true}); }
  }
  yr += 14;
  const notes = [st.n >= 2 && st.n < 10 ? `Moins de 10 coups : R90 est le rayon du coup le plus éloigné du PMI.` : "",
    st.sdrCI ? `Fourchette 95 % de l'écart-type radial : ${fmt(st.sdrCI[0], 1)}–${fmt(st.sdrCI[1], 1)} mm.` : "",
    dist ? `1 MOA = ${fmt(dist/MOA_PER_MRAD, 1)} mm à ${dist} m.` : ""].filter(Boolean);
  for (const n of notes) for (const l of lignes(n, 58)){ P.texte(xr, yr, l, {taille: 7.5, coul: GRIS}); yr += 10; }

  // séries
  y = Math.max(top + side + 30, yr + 6);
  const BAS = PAGE_H - M - 30;   // le pied de page commence ici
  if (nSer > 1){
    P.texte(M, y, "Séries", {taille: 10, gras: true}); y += 4;
    const lignesSer = Array.from({length: nSer}, (_, kk) => { const sh = shots.filter((p, i) => sers[i] === kk); return {kk, st: computeStats(sh, cal, dist)}; });
    const parCol = Math.ceil(nSer/2), cols = nSer > 8 ? 2 : 1, wcol = (PAGE_W - 2*M - (cols - 1)*20)/cols;
    const hauteur = Math.min(cols === 2 ? parCol : nSer, Math.floor((BAS - 120 - y)/11));
    const montrees = Math.min(nSer, hauteur*cols);
    for (let c = 0; c < cols; c++){
      const xc = M + c*(wcol + 20);
      /** @type {[string, number][]} */
      const tete = [["Série", 0], ["Coups", 0.3], ["Points", 0.5], ["Moy.", 0.68], ["R50 mm", 0.84], ["Éc. type", 1]];
      tete.forEach(([t, f], j) => P.texte(xc + wcol*f, y + 9, t, {taille: 7.5, gras: true, droite: j > 0}));
      P.trait(xc, y + 12, xc + wcol, y + 12, "#BBBBBB");
      for (let r = 0; r < hauteur; r++){
        const idx = cols === 2 ? c*hauteur + r : r; if (idx >= montrees) break;
        const {kk, st: ss} = lignesSer[idx], yy = y + 23 + r*11;
        P.cercle(xc + 3, yy - 3, 2.6, {plein: coul(kk), trait: "#000000", ep: 0.3});
        P.texte(xc + 9, yy, String(kk + 1), {taille: 8.5});
        P.texte(xc + wcol*0.3, yy, String(ss.n), {taille: 8.5, droite: true});
        P.texte(xc + wcol*0.5, yy, ss.n ? String(ss.total) : "–", {taille: 8.5, droite: true});
        P.texte(xc + wcol*0.68, yy, ss.n ? fmt(ss.avg, 2) : "–", {taille: 8.5, droite: true});
        P.texte(xc + wcol*0.84, yy, fmt(ss.r50, 1), {taille: 8.5, droite: true});
        P.texte(xc + wcol, yy, fmt(ss.sdr, 1), {taille: 8.5, droite: true});
      }
    }
    y += 23 + hauteur*11;
    if (montrees < nSer){ P.texte(M, y, `… ${nSer - montrees} série${nSer - montrees > 1 ? "s" : ""} de plus, voir l'appli.`, {taille: 8, coul: GRIS}); y += 11; }
    y += 6;
  }

  // coups : numéro, série, points (≈ : bord à moins de DOUTE_MM d'un cordon ; j : points fixés à la jauge)
  if (shots.length){
    P.texte(M, y, "Coups", {taille: 10, gras: true});
    P.texte(M + 40, y, `n° · série · points   ≈ bord à moins de ${fmt(DOUTE_MM, 0)} mm d'un cordon   j points fixés à la main`, {taille: 7.5, coul: GRIS});
    y += 4;
    const nc = 8, wc = (PAGE_W - 2*M)/nc, place = Math.max(0, Math.floor((BAS - 50 - y)/10.5));
    const max = Math.min(shots.length, place*nc);
    for (let i = 0; i < max; i++){
      const sc = scoreShot(shots[i], cal), xx = M + (i % nc)*wc, yy = y + 13 + Math.floor(i/nc)*10.5;
      P.texte(xx, yy, `${i + 1} · s${sers[i] + 1} · ${sc.pts}${sc.forced ? " j" : sc.near < DOUTE_MM ? " ≈" : ""}`, {taille: 8.5, coul: sc.forced || sc.near < DOUTE_MM ? ORANGE : "#1b1b1b"});
    }
    y += 13 + Math.ceil(max/nc)*10.5;
    if (max < shots.length){ P.texte(M, y, `… ${shots.length - max} coups de plus, voir l'appli ou l'export CSV.`, {taille: 8, coul: GRIS}); y += 11; }
    y += 4;
  }

  // note du tireur
  if (s.note && y < BAS - 20){
    P.texte(M, y + 4, "Note", {taille: 10, gras: true}); y += 16;
    const ls = lignes(String(s.note), 110), place = Math.max(1, Math.floor((BAS - y)/11));
    ls.slice(0, place).forEach((l, i) => P.texte(M, y + i*11, i === place - 1 && ls.length > place ? l + " …" : l, {taille: 8.5}));
  }

  // pied de page
  const g = o.genereLe ?? new Date(), p2 = (/** @type {number} */ v) => String(v).padStart(2, "0");
  P.trait(M, PAGE_H - M - 20, PAGE_W - M, PAGE_H - M - 20, "#BBBBBB", 0.5);
  P.texte(M, PAGE_H - M - 10, `Pointage C50${o.version ? " " + o.version : ""} · généré le ${p2(g.getDate())}/${p2(g.getMonth() + 1)}/${g.getFullYear()}. `
    + `Points selon la règle du cordon ISSF : bord d'une ogive de ${fmt(cal, 2)} mm.`, {taille: 7, coul: GRIS});
  P.texte(M, PAGE_H - M, "Positions relevées sur la photo par l'appli et corrigées par le tireur ; la jauge fait foi sur un coup à vérifier.", {taille: 7, coul: GRIS});
  return pdfOctets(P, `Pointage C50 · séance du ${dateFr(s.date)}`);
}

export { lignes, pdfTexte, rapportPdf };
