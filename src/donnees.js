// @ts-check
// Pointage C50 : module « donnees ». Fonctions pures sur les données (aucun accès à la page), testables sous Node.
// Code sorti tel quel de index.html en v38.

/** Valeurs que remplacent les entités HTML. @type {Record<string, string>} */
const ENTITES = {"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"};
/**
 * Échappe un texte avant de l'insérer dans du HTML (v37 : tout ce qui vient d'un fichier importé passe par là).
 * @param {unknown} s
 * @returns {string}
 */
function esc(s){ return String(s).replace(/[&<>"']/g, c => ENTITES[c] ?? c); }

/** Séance lue dans un fichier, après vérification : champs connus nettoyés, autres champs gardés tels quels. */
/**
 * @typedef {Record<string, unknown> & {date: string, shots: CoupSauve[], series: number,
 *   arme?: string, mun?: string, pos?: string, calibre?: string, note?: string, tireur?: string, clickUnit?: string,
 *   caliberMm?: number | null, distanceM?: number | null, v0?: number | null, vsd?: number | null, clickVal?: number | null,
 *   createdAt?: number | null, v?: number | null}} SeanceVerifiee
 */

/** @param {unknown} v @returns {v is number} */
const fini = v => typeof v === "number" && isFinite(v);

// v37 : une séance venue d'un fichier (« Restaurer », « Importer un tireur ») est vérifiée champ par champ avant d'entrer
// dans l'historique. Un fichier piégé pouvait glisser du code dans la date ou la distance, affichées telles quelles, ou un
// nombre de séries démesuré qui figeait la page. Une séance enregistrée par l'appli passe sans changement de valeur.
const MAX_SERIES = 1000;
/**
 * @param {unknown} raw
 * @returns {SeanceVerifiee | null} null si ce n'est pas une séance (pas de coups, date absente ou mal formée)
 */
function nettoieSeance(raw){
  if (!raw || typeof raw !== "object") return null;
  const r = /** @type {Record<string, unknown>} */ (raw);
  if (!Array.isArray(r.shots)) return null;
  const date = typeof r.date === "string" ? r.date.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  /** @type {CoupSauve[]} */ const shots = [];
  for (const p of /** @type {unknown[]} */ (r.shots)){
    if (!Array.isArray(p)) continue;
    const [x, y, serie, pts] = /** @type {unknown[]} */ (p);
    if (!fini(x) || !fini(y) || Math.abs(x) > 1000 || Math.abs(y) > 1000) continue;
    /** @type {CoupSauve} */
    const a = [x, y, Number.isInteger(serie) && fini(serie) && serie >= 0 && serie < MAX_SERIES ? serie : 0];
    if (fini(pts) && pts >= 0 && pts <= 10.9) a.push(pts);
    shots.push(a);
  }
  /** @type {Record<string, unknown>} */
  const doc = {...r, date, shots};
  for (const k of ["arme", "mun", "pos", "calibre", "note", "tireur", "clickUnit"]) if (k in doc){
    const v = doc[k];
    if (typeof v === "string") doc[k] = v.slice(0, 200); else if (fini(v)) doc[k] = String(v); else delete doc[k]; }
  for (const k of ["caliberMm", "distanceM", "v0", "vsd", "clickVal", "createdAt", "v"]) if (k in doc && doc[k] !== null && !fini(doc[k])) delete doc[k];
  const maxS = shots.reduce((m, a) => Math.max(m, a[2] + 1), 1);
  const series = doc.series;
  doc.series = Number.isInteger(series) && fini(series) && series >= maxS && series <= MAX_SERIES ? series : maxS;
  return /** @type {SeanceVerifiee} */ (doc);
}

export { MAX_SERIES, esc, nettoieSeance };
