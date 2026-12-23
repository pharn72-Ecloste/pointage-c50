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
/**
 * Élément créé par le code (détail de l'historique), de type vérifié. v41 : erreur claire s'il manque ou n'est pas du type attendu.
 * @template {typeof HTMLElement} T
 * @param {string} id @param {T} type ex. HTMLInputElement
 * @returns {InstanceType<T>}
 */
function $type(id, type){
  const el = document.getElementById(id);
  if (!(el instanceof type)) throw new Error(`Élément #${id} absent ou d'un autre type`);
  return /** @type {InstanceType<T>} */ (el);
}
/**
 * Contexte 2D d'un canvas. v41 : erreur explicite s'il manque (jamais vu sur un navigateur récent).
 * @param {HTMLCanvasElement} c
 * @param {boolean} [lu] vrai (défaut) : canvas lu souvent (getImageData), willReadFrequently
 * @returns {CanvasRenderingContext2D}
 */
function ctx2d(c, lu = true){
  const x = lu ? c.getContext("2d", {willReadFrequently:true}) : c.getContext("2d");
  if (!x) throw new Error("Canvas 2D indisponible");
  return x;
}
/** Code d'une erreur attrapée ({code: "…"}), sinon undefined. @param {unknown} e @returns {unknown} */
const codeErreur = e => e && typeof e === "object" && "code" in e ? e.code : undefined;
/** Texte d'une erreur attrapée, quelle qu'elle soit. @param {unknown} e */
const msgErreur = e => e instanceof Error ? e.message : String(e);
const calMm = () => parseFloat($("fCal").value) || 9;   // valeur « diamètre|clé » : deux calibres peuvent avoir le même Ø
/** @param {number | null | undefined} v @param {number} [d] décimales */
const fmt = (v, d=1) => (v==null||!isFinite(v)) ? "–" : v.toFixed(d).replace(".", ",");
/** @param {number | null | undefined} v @param {number} [d] décimales */
const sgn = (v, d=1) => (v==null||!isFinite(v)) ? "–" : (v>0?"+":"") + fmt(v, d);

/** @type {Etat} */
const state = {
  img:null, handles:null, holes:[], mode:"add", view:{s:1,ox:0,oy:0},
  undo:[], sample:true, curSeries:0
};
const ls = {
  /** Lit une clé JSON du stockage ; `d` si absente ou illisible. Valeur non vérifiée : à valider par l'appelant. @param {string} k @param {unknown} d @returns {unknown} */
  get(k, d){ try{ const v = localStorage.getItem(k); return v==null?d:JSON.parse(v);}catch(e){return d;} },
  /** @param {string} k @param {unknown} v @returns {boolean} vrai si l'écriture a réussi */
  set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); return true; }catch(e){ return false; } }   // v36 : dit si l'écriture a réussi
};

export { $, $dyn, $type, MAX_R, codeErreur, ctx2d, msgErreur, MOA_PER_MRAD, R_BLACK, R_X, ZONE_W, calMm, fmt, ls, sgn, state };
