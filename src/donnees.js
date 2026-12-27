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
/** Longueur gardée d'un texte importé (v37 : 200 caractères ; v42 : la note, écrite librement, jusqu'à 10 000). */
const MAX_TEXTE = 200, MAX_NOTE = 10000;
/**
 * @param {unknown} raw
 * @param {boolean} [couper] coupe les textes trop longs (fichier importé) ; false pour le stockage du téléphone, déjà écrit par
 *   l'appli : rien n'y est tronqué (v42)
 * @returns {SeanceVerifiee | null} null si ce n'est pas une séance (pas de coups, date absente ou mal formée)
 */
function nettoieSeance(raw, couper = true){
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
    if (typeof v === "string"){ if (couper) doc[k] = v.slice(0, k === "note" ? MAX_NOTE : MAX_TEXTE); }
    else if (fini(v)) doc[k] = String(v); else delete doc[k]; }
  for (const k of ["caliberMm", "distanceM", "v0", "vsd", "clickVal", "createdAt", "v"]) if (k in doc && doc[k] !== null && !fini(doc[k])) delete doc[k];
  if ("horsNuage" in doc && doc.horsNuage !== true) delete doc.horsNuage;   // v55 : seul true a un sens (absent : comptée)
  const maxS = shots.reduce((m, a) => Math.max(m, a[2] + 1), 1);
  const series = doc.series;
  doc.series = Number.isInteger(series) && fini(series) && series >= maxS && series <= MAX_SERIES ? series : maxS;
  return /** @type {SeanceVerifiee} */ (doc);
}

// ---------- v42 : lecture validée du stockage et des sauvegardes (lot 3 du plan de modernisation) ----------
// Règle commune : ce qui est lisible est gardé tel quel (une donnée écrite par l'appli ressort identique) ; un champ du mauvais
// type est corrigé ou retiré ; ce qui n'est pas lisible du tout est mis de côté, jamais effacé.

/**
 * Valeur d'un clic lue dans un fichier : nombre, ou texte « 0.1 » / « 0,1 » (fichier retouché à la main). null si absente,
 * nulle ou hors de 0 à 100.
 * @param {unknown} v @returns {number | null}
 */
function clicLu(v){
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.trim().replace(",", ".")) : NaN;
  return fini(n) && n > 0 && n <= 100 ? n : null;
}
/**
 * Arme lue (stockage ou sauvegarde). Nom obligatoire ; calibre et distance absents deviennent "" ; unité « moa » ou « mrad ».
 * Les champs inconnus sont gardés. Avec `absents`, un clic ou une unité absents le restent : la reprise des réglages d'avant
 * la v16 (loadSettings) repère une arme sans clic.
 * @param {unknown} a @param {boolean} [absents] @returns {Arme | null}
 */
function armeLue(a, absents = false){
  if (!a || typeof a !== "object") return null;
  const r = /** @type {Record<string, unknown>} */ (a);
  if ((typeof r.arme !== "string" && !fini(r.arme)) || !String(r.arme).trim()) return null;
  /** @type {Arme} */
  const o = {...r, arme: String(r.arme).slice(0, 200), cal: typeof r.cal === "string" || fini(r.cal) ? String(r.cal) : "",
    dist: fini(r.dist) || typeof r.dist === "string" ? r.dist : ""};
  if (!absents || "click" in r) o.click = clicLu(r.click); else delete o.click;
  if (!absents || "unit" in r) o.unit = r.unit === "moa" ? "moa" : "mrad"; else delete o.unit;
  if ("hausse" in o && !(typeof o.hausse === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.hausse))) delete o.hausse;   // v56 : date du dernier réglage
  return o;
}
/**
 * Liste des tireurs (c50_tireurs, ou champ tireurs d'une sauvegarde). Un tireur sans nom est écarté, ses armes illisibles aussi.
 * Avant la v42, un seul tireur mal formé faisait repartir de la liste par défaut, qui écrasait les autres au premier enregistrement.
 * @param {unknown} v @param {boolean} [absents] voir armeLue
 * @returns {Tireur[]} liste vide si rien n'est lisible
 */
function tireursLus(v, absents = false){
  if (!Array.isArray(v)) return [];
  return v.flatMap(t => {
    if (!t || typeof t !== "object") return [];
    const r = /** @type {Record<string, unknown>} */ (t);
    if (typeof r.nom !== "string" || !r.nom.trim()) return [];
    const armes = Array.isArray(r.armes) ? r.armes.flatMap(a => { const x = armeLue(a, absents); return x ? [x] : []; }) : [];
    return [{...r, nom: r.nom.slice(0, 200), armes}];
  });
}
/** @typedef {{mun?: string | number, pos?: string | number, hand?: string | number, arme?: string | number, cal?: string | number, dist?: string | number, click?: string | number, unit?: string | number, tireur?: string | number}} Reglages  c50_settings */
/** Réglages enregistrés : un champ qui n'est ni texte ni nombre est ignoré (v41), un texte coupé à 200 caractères (v42). @param {unknown} v @returns {Reglages} */
function reglagesLus(v){
  if (!v || typeof v !== "object") return {};
  const r = /** @type {Record<string, unknown>} */ (v), out = /** @type {Record<string, string | number>} */ ({});
  for (const k of ["mun", "pos", "hand", "arme", "cal", "dist", "click", "unit", "tireur"]){ const x = r[k];
    if (typeof x === "string") out[k] = x.slice(0, 200); else if (fini(x)) out[k] = x; }
  return out;
}
/**
 * Séances du stockage : les lisibles (vérifiées par nettoieSeance, avec un identifiant) et les autres, gardées à part.
 * Un texte devenu illisible (JSON cassé) est gardé entier comme une seule entrée mise de côté.
 * @param {import("../src/commun.js").Lecture | {etat: "ok", v: unknown}} lecture
 * @returns {{seances: (SeanceVerifiee & {id: string | number})[], abimees: unknown[]}}
 */
function seancesLues(lecture){
  if (lecture.etat === "casse") return {seances: [], abimees: [lecture.brut]};
  if (lecture.etat !== "ok" || lecture.v == null) return {seances: [], abimees: []};
  const tout = Array.isArray(lecture.v) ? lecture.v : [lecture.v];
  /** @type {(SeanceVerifiee & {id: string | number})[]} */ const seances = [];
  /** @type {unknown[]} */ const abimees = [];
  tout.forEach((x, i) => {
    const s = nettoieSeance(x, false);
    if (!s){ abimees.push(x); return; }
    const id = typeof s.id === "string" || fini(s.id) ? s.id : `x${i}-${fini(s.createdAt) ? s.createdAt : 0}`;
    seances.push({...s, id});
  });
  return {seances, abimees};
}

// ---------- partage d'une séance (v48) ----------
/** @typedef {{nom: string, serie: number, coups: number, largeur: number, hauteur: number, jpeg: string}} PhotoPartagee */
/**
 * @typedef {{app: "pointage-c50", type: "partage", v: 1, version: string, date: string, calibre: string, caliberMm: number | null,
 *   distanceM: number | null, mun: string, pos: string, series: number, coupsParPhoto: number[], shots: CoupSauve[],
 *   photos: PhotoPartagee[]}} SeancePartagee
 */
/**
 * Fichier « Partager cette séance » : rien qui désigne le tireur (ni nom, ni arme, ni note, ni clic, ni vitesses, ni
 * identifiant ou heure d'enregistrement). Les champs sont choisis un par un : un champ ajouté plus tard à une séance ne part
 * pas sans qu'on l'ajoute ici.
 * @param {SeanceSansId} s séance telle qu'elle serait enregistrée @param {PhotoPartagee[]} photos @param {string} version
 * @returns {SeancePartagee}
 */
function documentPartage(s, photos, version){
  return {app: "pointage-c50", type: "partage", v: 1, version, date: s.date, calibre: s.calibre || "", caliberMm: s.caliberMm ?? null,
    distanceM: s.distanceM ?? null, mun: s.mun || "", pos: s.pos || "", series: s.series ?? 1, coupsParPhoto: photos.map(p => p.coups),
    shots: s.shots.map(c => /** @type {CoupSauve} */ (c.slice())), photos};
}

/**
 * v49 : séries à vérifier avant un partage. Nombre de coups annoncés vide ou différent des trous placés (essai du 24/12 :
 * « Coups » vide et un trou oublié, 9 placés pour 10 tirés), ou coups en position estimée (pointillé) : le fichier sert de
 * vérité au banc, une position estimée n'en est pas une. Une série photographiée plusieurs fois compte sa dernière photo.
 * @param {{serie: number, coups: number}[]} photos @param {CoupSauve[]} shots
 * @param {boolean[]} [estimes] pour chaque coup de `shots`, vrai s'il est en position estimée
 * @returns {{serie: number, coups: number, places: number, estimes: number}[]} triées par série
 */
function ecartsCoups(photos, shots, estimes = []){
  /** @type {Map<number, number>} */ const annonces = new Map();
  for (const p of photos) annonces.set(p.serie, p.coups);
  return [...annonces].sort((a, b) => a[0] - b[0])
    .map(([serie, coups]) => ({serie, coups, places: shots.filter(c => c[2] === serie).length,
      estimes: shots.filter((c, i) => c[2] === serie && estimes[i]).length}))
    .filter(e => e.coups !== e.places || e.estimes > 0);
}

export { MAX_SERIES, documentPartage, ecartsCoups, armeLue, clicLu, esc, nettoieSeance, reglagesLus, seancesLues, tireursLus };
