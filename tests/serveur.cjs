// @ts-check
// Petit serveur de fichiers pour les tests (v38). Les modules JavaScript (src/*.js) ne se chargent pas en file:// :
// Chromium les refuse. Le serveur n'écoute que sur 127.0.0.1, sur un port libre choisi par le système, et ne sert que
// les fichiers du dépôt (aucun chemin en dehors, aucune liste de dossier).
"use strict";
const http = require("node:http"), fs = require("node:fs/promises"), path = require("node:path");

/** @type {Record<string, string>} */
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json",
  ".webmanifest": "application/manifest+json", ".png": "image/png", ".jpg": "image/jpeg", ".css": "text/css",
  // v53 : moteur du second avis (modele/ort/), types servis par GitHub Pages
  ".mjs": "text/javascript; charset=utf-8", ".wasm": "application/wasm",
};

/**
 * Démarre le serveur sur la racine donnée.
 * @param {string} racine dossier servi
 * @param {{
 *   intercepte?: (chemin: string) => { status: number, type?: string, corps?: string } | null,
 *   delai?: (chemin: string) => number
 * }} [options]
 *   `intercepte` permet à un test de remplacer une réponse (page d'erreur 503, par exemple) ; `delai` de retarder un
 *   fichier (réseau lent, en millisecondes).
 * @returns {Promise<{ url: string, fermer: () => Promise<void>, changerRacine: (r: string) => void }>}
 *   `changerRacine` sert une autre copie de l'appli à la même adresse (mise à jour simulée, v39).
 */
async function demarrer(racine, options = {}) {
  let base = path.resolve(racine);
  const serveur = http.createServer(async (req, res) => {
    try {
      const chemin = decodeURIComponent(new URL(req.url || "/", "http://127.0.0.1").pathname);
      const attente = options.delai ? options.delai(chemin) : 0;
      if (attente > 0) await new Promise(ok => setTimeout(ok, attente));
      const remplace = options.intercepte ? options.intercepte(chemin) : null;
      if (remplace) {
        res.writeHead(remplace.status, { "content-type": remplace.type || "text/html; charset=utf-8" });
        res.end(remplace.corps || "");
        return;
      }
      const fichier = path.resolve(base, "." + (chemin.endsWith("/") ? chemin + "index.html" : chemin));
      if (fichier !== base && !fichier.startsWith(base + path.sep)) { res.writeHead(403).end(); return; }
      const corps = await fs.readFile(fichier);
      res.writeHead(200, { "content-type": TYPES[path.extname(fichier)] || "application/octet-stream", "cache-control": "no-store" });
      res.end(corps);
    } catch (e) {
      const code = e && /** @type {NodeJS.ErrnoException} */ (e).code;
      res.writeHead(code === "ENOENT" || code === "EISDIR" ? 404 : 500).end();
    }
  });
  await new Promise((ok, ko) => { serveur.once("error", ko); serveur.listen(0, "127.0.0.1", () => ok(undefined)); });
  const adresse = serveur.address();
  if (!adresse || typeof adresse === "string") throw new Error("Adresse du serveur de test introuvable");
  return {
    url: `http://127.0.0.1:${adresse.port}/`,
    changerRacine: r => { base = path.resolve(r); },
    fermer: () => new Promise((ok, ko) => { serveur.closeAllConnections(); serveur.close(e => (e ? ko(e) : ok())); }),
  };
}

module.exports = { demarrer };
