// @ts-check
// v48 : déballe un fichier « Partager cette séance » (.txt ou .json, contenu JSON) en photos JPEG et en un fichier de vérité au
// format de tests/verite-*.json, à relire et compléter avant tout ajout au banc d'essai.
// Usage : node outils/partage.cjs <fichier reçu> <dossier de sortie>
"use strict";
const fs = require("node:fs"), path = require("node:path");

const [entree, sortie] = process.argv.slice(2);
if (!entree || !sortie) { console.error("Usage : node outils/partage.cjs <fichier reçu> <dossier de sortie>"); process.exit(2); }
/** @param {string} m */
const refus = m => { console.error(`Fichier refusé : ${m}`); process.exit(1); };
/** @type {unknown} */ let brut;
try { brut = JSON.parse(fs.readFileSync(entree, "utf8")); } catch (e) { refus(`illisible (${e instanceof Error ? e.message : String(e)})`); }
// v48 (contrôle) : tout ce qui sert à nommer un fichier ou à compter est vérifié avant d'écrire quoi que ce soit. Un fichier reçu
// d'un tiers est une donnée : une date comme « ../../x » écrivait hors du dossier de sortie.
const o = /** @type {Record<string, unknown>} */ (brut && typeof brut === "object" ? brut : {});
if (o.app !== "pointage-c50" || o.type !== "partage") refus("ce n'est pas un partage de séance Pointage C50.");
const date = typeof o.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.date) ? o.date : refus("date absente ou mal écrite (AAAA-MM-JJ attendu).");
const entier = (/** @type {unknown} */ v, /** @type {number} */ max) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;
const series = entier(o.series, 1000) ? /** @type {number} */ (o.series) : refus("nombre de séries invalide.");
const shots = Array.isArray(o.shots) && o.shots.every(c => Array.isArray(c) && c.length >= 3 && c.length <= 4 && c.every(x => typeof x === "number" && Number.isFinite(x)) && entier(c[2], series - 1))
  ? /** @type {number[][]} */ (o.shots) : refus("coups invalides.");
/** @typedef {{serie: number, coups: number, largeur: number, hauteur: number, jpeg: string}} Photo */
const photos = Array.isArray(o.photos) && o.photos.length && o.photos.every(p => p && typeof p === "object" && entier(p.serie, series - 1) && entier(p.coups, 500) && typeof p.jpeg === "string")
  ? /** @type {Photo[]} */ (o.photos) : refus("photos absentes ou invalides.");
const texte = (/** @type {unknown} */ v) => typeof v === "string" ? v.slice(0, 200) : "";
const nombre = (/** @type {unknown} */ v) => typeof v === "number" && Number.isFinite(v) ? v : null;
const jpegs = photos.map((p, i) => { const b = Buffer.from(p.jpeg, "base64");
  return b.length > 2 && b[0] === 0xff && b[1] === 0xd8 ? b : refus(`photo ${i + 1} : pas un JPEG.`); });
fs.mkdirSync(sortie, { recursive: true });
photos.forEach((p, i) => {
  const nom = `${date}_serie${p.serie + 1}${photos.filter(q => q.serie === p.serie).length > 1 ? "_" + (i + 1) : ""}.jpg`;
  fs.writeFileSync(path.join(sortie, nom), jpegs[i]);
  console.log(`${nom} : série ${p.serie + 1}, ${p.coups} coup(s) annoncé(s), ${p.largeur} × ${p.hauteur} px, ${Math.round(jpegs[i].length / 1024)} Ko`);
});
const coupsParPhoto = photos.map(p => p.coups);
const verite = {
  seance: date.split("-").reverse().join("/"),
  source: `fichier « Partager cette séance » (${texte(o.version) || "?"}), positions après les corrections du tireur ; à contrôler sur les photos`,
  calibre: texte(o.calibre), caliberMm: nombre(o.caliberMm), distanceM: nombre(o.distanceM), mun: texte(o.mun),
  coupsParPhoto, shots,
};
fs.writeFileSync(path.join(sortie, `verite-${date}.json`), JSON.stringify(verite, null, 1) + "\n");
const parSerie = Array.from({ length: series }, (_, k) => shots.filter(c => c[2] === k).length);
console.log(`verite-${date}.json : ${shots.length} coups, par série ${parSerie.join(" + ")} (annoncés ${coupsParPhoto.join(" + ")})`);
