// @ts-check
// Génère types/elements.d.ts : pour chaque élément de index.html qui porte un id, son type DOM (input, select, canvas…).
// La fonction $ de src/commun.js s'en sert : $("fCal") est connu comme un <select>, une faute de frappe dans un id est
// signalée par la vérification des types. Usage : node outils/elements.cjs (réécrit le fichier) ; --verifier (échoue s'il
// n'est plus à jour, utilisé par tests/unit/regles.test.js).
"use strict";
const fs = require("node:fs"), path = require("node:path");
const RACINE = path.join(__dirname, "..");
const SORTIE = path.join(RACINE, "types", "elements.d.ts");

/** @param {string} html @returns {string} contenu du fichier de types */
function genere(html) {
  /** @type {Map<string, string>} */ const ids = new Map();
  for (const m of html.matchAll(/<([a-z][a-z0-9]*)\b[^>]*?\sid="([^"]+)"/g)) {
    const [, balise, id] = m;
    if (!balise || !id) continue;
    if (ids.has(id) && ids.get(id) !== balise) throw new Error(`id en double avec deux balises : ${id}`);
    ids.set(id, balise);
  }
  const lignes = [...ids].sort(([a], [b]) => a.localeCompare(b)).map(([id, balise]) =>
    `  ${JSON.stringify(id)}: ${balise === "svg" ? "SVGSVGElement" : `HTMLElementTagNameMap[${JSON.stringify(balise)}]`};`);
  return `// Fichier généré par outils/elements.cjs à partir de index.html : ne pas modifier à la main.
// Éléments de la page qui portent un id, avec leur type DOM (utilisé par $ dans src/commun.js).
interface ElementsC50 {
${lignes.join("\n")}
}
`;
}

const attendu = genere(fs.readFileSync(path.join(RACINE, "index.html"), "utf8"));
if (process.argv.includes("--verifier")) {
  const actuel = fs.existsSync(SORTIE) ? fs.readFileSync(SORTIE, "utf8") : "";
  if (actuel !== attendu) { console.error("types/elements.d.ts n'est plus à jour : lance node outils/elements.cjs"); process.exit(1); }
} else {
  fs.mkdirSync(path.dirname(SORTIE), { recursive: true });
  fs.writeFileSync(SORTIE, attendu);
  console.log(`types/elements.d.ts : ${attendu.split("\n").length - 5} éléments`);
}
