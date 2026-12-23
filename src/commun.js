// @ts-check
// Pointage C50 : module « commun ». Code sorti tel quel de index.html en v38 (modules natifs, sans compilation).

// ---------- C50 geometry (ISSF précision pistolet) ----------
const ZONE_W = 25;           // mm entre anneaux
const R_BLACK = 100;         // rayon du visuel noir (zones 7 à 10)
const R_X = 12.5;            // 10 intérieur
const MAX_R = 262;
const MOA_PER_MRAD = 3.43775;

/**
 * Élément de la page par son id, avec son type (types/elements.d.ts, généré depuis index.html). v40 : un id absent lève
 * une erreur claire au lieu de renvoyer null (avant : « Cannot read properties of null » plus loin).
 * @template {keyof ElementsC50} K
 * @param {K} id
 * @returns {ElementsC50[K]}
 */
const $ = id => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Élément #${id} absent de la page`);
  return /** @type {ElementsC50[K]} */ (el);
};
/**
 * Élément créé après coup (détail d'une séance dans l'historique) : null s'il n'est pas affiché.
 * @param {string} id
 * @returns {HTMLElement | null}
 */
const $dyn = id => document.getElementById(id);
const calMm = () => parseFloat($("fCal").value) || 9;   // valeur « diamètre|clé » : deux calibres peuvent avoir le même Ø
/** @param {number | null | undefined} v @param {number} [d] décimales */
const fmt = (v, d=1) => (v==null||!isFinite(v)) ? "–" : v.toFixed(d).replace(".", ",");
/** @param {number | null | undefined} v @param {number} [d] décimales */
const sgn = (v, d=1) => (v==null||!isFinite(v)) ? "–" : (v>0?"+":"") + fmt(v, d);

/** @type {Etat} */
const state = {
  img:null, handles:null, holes:[], mode:"add", view:{s:1,ox:0,oy:0},
  undo:[], sample:true
};
const ls = {
  /** Lit une clé JSON du stockage ; `d` si absente ou illisible. Valeur non vérifiée : à valider par l'appelant. @param {string} k @param {unknown} d @returns {unknown} */
  get(k, d){ try{ const v = localStorage.getItem(k); return v==null?d:JSON.parse(v);}catch(e){return d;} },
  /** @param {string} k @param {unknown} v @returns {boolean} vrai si l'écriture a réussi */
  set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); return true; }catch(e){ return false; } }   // v36 : dit si l'écriture a réussi
};

export { $, $dyn, MAX_R, MOA_PER_MRAD, R_BLACK, R_X, ZONE_W, calMm, fmt, ls, sgn, state };
