// @ts-check
// Pointage C50 : module « second-avis » (v53). Fait tourner le modèle YOLOX (modele/yolox-c50.onnx, Apache 2.0) sur la photo,
// dans le téléphone, avec ONNX Runtime Web (modele/ort/, MIT). Rien n'est téléchargé tant que l'utilisateur ne touche pas
// « Second avis » : environ 49 Mo la première fois (modèle 34 Mo, moteur 14 Mo), gardés ensuite par le service worker dans
// un cache à part, qui survit aux mises à jour de l'appli (sw.js, CACHE_MODELE) : le second avis marche alors au stand, hors ligne.
// Mesuré le 27/12/2026 sur un Samsung S21 (Samsung Internet, un seul cœur faute d'isolation cross-origin) : 5,3 s par photo.
// v59 : le service worker ajoute les en-têtes d'isolation (sw.js, ISOLE) ; la page isolée calcule sur 4 cœurs. 13/12, Chromium de
// bureau : 4,0 s → 1,1 s par photo, détections identiques. Le nombre de cœurs utilisés est écrit en bas de l'Historique.
import { decodeYolox } from "./avis.js";

const BASE = new URL("../modele/", import.meta.url).href;
const COTE = 1280;                 // côté de l'image d'entrée du modèle (entraînement et mesures à 1280)

/** @type {OrtSession | null} */ let session = null;
/** @type {Promise<OrtSession> | null} */ let chargement = null;
// v53 : un seul tampon d'entrée et un seul canvas pour toutes les photos de la séance (19,7 Mo et 6,5 Mo) : sans cela, chaque
// photo en ajoutait autant jusqu'au passage du ramasse-miettes, et le téléphone ralentissait après plusieurs photos.
/** @type {Float32Array | null} */ let entree = null;
/** @type {HTMLCanvasElement | null} */ let toile = null;

/** Cœurs de calcul du second avis : plusieurs seulement si la page est isolée (sw.js). @returns {number} */
const coeursAvis = () => self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
/** @returns {Promise<OrtModule>} */
function chargerMoteur(){
  if (window.ort) return Promise.resolve(window.ort);
  return new Promise((ok, ko) => {
    const s = document.createElement("script"); s.src = BASE + "ort/ort.wasm.min.js";
    s.onload = () => window.ort ? ok(window.ort) : ko(new Error("moteur illisible"));
    s.onerror = () => { s.remove(); ko(new Error("moteur non téléchargé")); };
    document.head.appendChild(s);
  });
}
/** @param {string} url @param {(part: number) => void} suivi @returns {Promise<Uint8Array>} */
async function telecharger(url, suivi){
  const r = await fetch(url);
  if (!r.ok) throw new Error(`modèle non téléchargé (${r.status})`);
  const tot = Number(r.headers.get("content-length") || 0);
  if (!r.body || !tot) return new Uint8Array(await r.arrayBuffer());
  // la taille annoncée ne sert qu'à l'avancement : un serveur qui compresse annonce la taille compressée
  const lecteur = r.body.getReader(), morceaux = []; let recu = 0;
  for (;;){ const { done, value } = await lecteur.read(); if (done) break;
    morceaux.push(value); recu += value.length; suivi(Math.min(0.99, recu / tot)); }
  const out = new Uint8Array(recu); let k = 0;
  for (const m of morceaux){ out.set(m, k); k += m.length; }
  suivi(1);
  return out;
}
/** Prépare le modèle (une seule fois par page). @param {(part: number) => void} suivi part téléchargée, de 0 à 1 */
function chargerModele(suivi){
  if (session) return Promise.resolve(session);
  if (!chargement){
    chargement = (async () => {
      const ort = await chargerMoteur();
      ort.env.wasm.wasmPaths = BASE + "ort/";
      ort.env.wasm.numThreads = coeursAvis();
      const octets = await telecharger(BASE + "yolox-c50.onnx", suivi);
      session = await ort.InferenceSession.create(octets, { executionProviders: ["wasm"] });
      return session;
    })();
    chargement.catch(() => { chargement = null; });   // échec (hors ligne, réseau coupé) : on pourra réessayer
  }
  return chargement;
}
/**
 * Détections du modèle sur la photo, en pixels de la photo.
 * @param {HTMLCanvasElement} img @param {(part: number) => void} suivi téléchargement (première fois)
 * @returns {Promise<{x: number, y: number, c: number}[]>}
 */
async function detecterYolox(img, suivi){
  const s = await chargerModele(suivi), ort = /** @type {OrtModule} */ (window.ort);
  const r = Math.min(COTE / img.width, COTE / img.height), nw = Math.round(img.width*r), nh = Math.round(img.height*r);
  if (!toile){ toile = document.createElement("canvas"); toile.width = COTE; toile.height = COTE; }
  const g = toile.getContext("2d", { willReadFrequently: true }); if (!g) throw new Error("canvas indisponible");
  // comme à l'entraînement (YOLOX) : image réduite collée en haut à gauche, fond gris 114, canaux B, V, R de 0 à 255
  g.fillStyle = "rgb(114,114,114)"; g.fillRect(0, 0, COTE, COTE);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "medium"; g.drawImage(img, 0, 0, nw, nh);
  const px = g.getImageData(0, 0, COTE, COTE).data, n = COTE*COTE;
  if (!entree) entree = new Float32Array(3*n);
  for (let i = 0; i < n; i++){ entree[i] = px[4*i+2]; entree[n+i] = px[4*i+1]; entree[2*n+i] = px[4*i]; }
  const t = new ort.Tensor("float32", entree, [1, 3, COTE, COTE]);
  const sortie = await s.run({ [s.inputNames[0] || "images"]: t });
  const y = sortie[s.outputNames[0] || "output"];
  if (!y) throw new Error("sortie du modèle absente");
  const dets = decodeYolox(y.data, y.dims[1] || 0, r);
  for (const k of Object.keys(sortie)) sortie[k]?.dispose?.();
  return dets;
}

export { chargerModele, coeursAvis, detecterYolox };
