// Réglages Claude Code (v59+) : après chaque modification d'un fichier .js, .cjs ou .ts par une session Claude,
// vérifie les types du projet (npm run types). En cas d'erreur, le code de sortie 2 renvoie le message à Claude,
// qui doit corriger avant de continuer. Sans `npm install` (pas de TypeScript local), le contrôle est sauté.
// Ce fichier ne sert qu'aux sessions Claude : l'appli ne le charge pas et GitHub Pages ne s'en sert pas.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

let fichier = "";
try { fichier = String(JSON.parse(fs.readFileSync(0, "utf8"))?.tool_input?.file_path ?? ""); } catch { /* entrée illisible : rien à vérifier */ }
if (!/\.(c?js|ts)$/.test(fichier)) process.exit(0);

const racine = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const tsc = path.join(racine, "node_modules", "typescript", "bin", "tsc");
if (!fs.existsSync(tsc)) process.exit(0);

try {
  execFileSync(process.execPath, [tsc, "-p", "tsconfig.json", "--pretty", "false"], { cwd: racine, stdio: ["ignore", "pipe", "pipe"] });
} catch (e) {
  const err = /** @type {{stdout?: Buffer, stderr?: Buffer}} */ (e);
  process.stderr.write(`Vérification des types en échec après la modification de ${fichier} :\n${err.stdout ?? ""}${err.stderr ?? ""}`);
  process.exit(2);
}
