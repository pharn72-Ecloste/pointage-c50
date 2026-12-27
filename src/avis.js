// @ts-check
// Pointage C50 : module « avis » (v53). Second avis d'un modèle de détection (YOLOX) sur les trous trouvés par l'appli.
// Calculs seuls, sans page ni réseau : testés sous Node (tests/unit/avis.test.js). La page est dans src/second-avis.js.
//
// Règles mesurées le 27/12/2026 sur le banc (155 photos, dont 13 jamais vues du modèle et 3 modèles entraînés chacun sans
// les séances qu'ils jugent) : un trou « peut-être oublié » est une détection de confiance ≥ 0,6 à plus de 3 mm de tout trou
// de l'appli ; un trou « douteux » est un trou de l'appli sans détection de confiance ≥ 0,1 à moins de 3 mm. Un douteux et
// un oublié à moins de 6 mm l'un de l'autre sont le même trou mal centré : « à recentrer ». Sur les 13 photos jamais vues
// (154 trous), l'appli seule : 129 justes, 19 en trop ; après les réponses de l'utilisateur : 151 justes, 1 en trop.

export const SEUIL_OUBLI = 0.6, SEUIL_VU = 0.1, TOL_MM = 3, IOU = 0.5;

/**
 * Sortie décodée du modèle (1, N, 6) : cx, cy, largeur, hauteur, objet, classe, en pixels de l'image d'entrée.
 * Garde les boîtes de confiance (objet × classe) ≥ seuil, retire les doublons (recouvrement > IOU), rend les centres en
 * pixels de la photo (entrée réduite d'un facteur r, collée en haut à gauche).
 * @param {ArrayLike<number>} y @param {number} n nombre de boîtes @param {number} r @param {number} [seuil]
 * @returns {{x: number, y: number, c: number}[]}
 */
export function decodeYolox(y, n, r, seuil = SEUIL_VU){
  /** @type {{cx: number, cy: number, w: number, h: number, c: number}[]} */ const cand = [];
  for (let i = 0; i < n; i++){ const c = y[6*i+4] * y[6*i+5]; if (c >= seuil) cand.push({cx: y[6*i], cy: y[6*i+1], w: y[6*i+2], h: y[6*i+3], c}); }
  cand.sort((a, b) => b.c - a.c);
  /** @type {typeof cand} */ const gardes = [];
  for (const a of cand){
    if (gardes.every(b => {
      const ix = Math.max(0, Math.min(a.cx + a.w/2, b.cx + b.w/2) - Math.max(a.cx - a.w/2, b.cx - b.w/2));
      const iy = Math.max(0, Math.min(a.cy + a.h/2, b.cy + b.h/2) - Math.max(a.cy - a.h/2, b.cy - b.h/2));
      const inter = ix*iy; return inter / (a.w*a.h + b.w*b.h - inter) <= IOU; })) gardes.push(a);
  }
  return gardes.map(a => ({x: a.cx / r, y: a.cy / r, c: a.c}));
}

/**
 * Compare les trous de l'appli aux détections du modèle (positions en mm sur la cible).
 * @param {{x: number, y: number}[]} trous tous les impacts de l'appli (les anciennes séries comprises)
 * @param {boolean[]} jugeables vrai pour un impact que le second avis peut mettre en doute (série en cours, pas posé à la main)
 * @param {{x: number, y: number, c: number}[]} dets
 * @param {number} [tol] mm
 * @returns {{oublis: {x: number, y: number, c: number}[], doutes: number[], recentrer: {i: number, x: number, y: number, c: number}[]}}
 *   oublis : trous proposés en plus ; doutes : indices des impacts douteux ; recentrer : impact i à déplacer en (x, y)
 */
export function secondAvis(trous, jugeables, dets, tol = TOL_MM){
  const d2 = (/** @type {{x: number, y: number}} */ a, /** @type {{x: number, y: number}} */ b) => Math.hypot(a.x - b.x, a.y - b.y);
  const oublis = dets.filter(d => d.c >= SEUIL_OUBLI && trous.every(t => d2(t, d) > tol));
  const doutes = trous.flatMap((t, i) => jugeables[i] && !dets.some(d => d.c >= SEUIL_VU && d2(t, d) <= tol) ? [i] : []);
  /** @type {{i: number, x: number, y: number, c: number}[]} */ const recentrer = [];
  const pris = new Set();
  for (const i of doutes){
    let bj = -1, bd = 2*tol;
    oublis.forEach((d, j) => { const e = d2(trous[i], d); if (!pris.has(j) && e <= bd){ bd = e; bj = j; } });
    if (bj >= 0){ pris.add(bj); recentrer.push({i, x: oublis[bj].x, y: oublis[bj].y, c: oublis[bj].c}); }
  }
  return { oublis: oublis.filter((_, j) => !pris.has(j)), doutes: doutes.filter(i => !recentrer.some(r => r.i === i)), recentrer };
}
