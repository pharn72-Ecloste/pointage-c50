// @ts-check
// v48 : déballe un fichier « Partager cette séance » (.txt ou .json, contenu JSON) en photos JPEG et en un fichier de vérité au
// format de tests/verite-*.json, à relire et compléter avant tout ajout au banc d'essai.
// Usage : node outils/partage.cjs <fichier reçu> <dossier de sortie>
"use strict";
const fs = require("node:fs"), path = require("node:path");

const [entree, sortie] = process.argv.slice(2);
if (!entree || !sortie) { console.error("Usage : node outils/partage.cjs <fichier reçu> <dossier de sortie>"); process.exit(2); }
/** @type {{app?: unknown, type?: unknown, version?: string, date: string, calibre: string, caliberMm: number | null, distanceM: number | null,
 *   mun: string, pos: string, series: number, coupsParPhoto: number[], shots: number[][],
 *   photos: {nom: string, serie: number, coups: number, largeur: number, hauteur: number, jpeg: string}[]}} */
const doc = JSON.parse(fs.readFileSync(entree, "utf8"));
if (doc.app !== "pointage-c50" || doc.type !== "partage" || !Array.isArray(doc.photos) || !Array.isArray(doc.shots)) {
  console.error("Ce fichier n'est pas un partage de séance Pointage C50."); process.exit(1);
}
fs.mkdirSync(sortie, { recursive: true });
doc.photos.forEach((p, i) => {
  const b = Buffer.from(p.jpeg, "base64");
  if (b[0] !== 0xff || b[1] !== 0xd8) throw new Error(`photo ${i + 1} : pas un JPEG`);
  const nom = `${doc.date}_serie${p.serie + 1}${doc.photos.filter(q => q.serie === p.serie).length > 1 ? "_" + (i + 1) : ""}.jpg`;
  fs.writeFileSync(path.join(sortie, nom), b);
  console.log(`${nom} : série ${p.serie + 1}, ${p.coups} coup(s) annoncé(s), ${p.largeur} × ${p.hauteur} px, ${Math.round(b.length / 1024)} Ko`);
});
const verite = {
  seance: doc.date.split("-").reverse().join("/"),
  source: `fichier « Partager cette séance » (${doc.version || "?"}), positions après les corrections du tireur ; à contrôler sur les photos`,
  calibre: doc.calibre, caliberMm: doc.caliberMm, distanceM: doc.distanceM, mun: doc.mun,
  coupsParPhoto: doc.coupsParPhoto, shots: doc.shots,
};
fs.writeFileSync(path.join(sortie, `verite-${doc.date}.json`), JSON.stringify(verite, null, 1) + "\n");
const parSerie = Array.from({ length: doc.series }, (_, k) => doc.shots.filter(c => c[2] === k).length);
console.log(`verite-${doc.date}.json : ${doc.shots.length} coups, par série ${parSerie.join(" + ")} (annoncés ${doc.coupsParPhoto.join(" + ")})`);
