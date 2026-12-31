// Pointage C50 : fonctionne hors ligne (stand sans réseau).
const CACHE = "pointage-c50-v63";
// v38 : le code est réparti en modules (src/). Chaque fichier doit figurer ici, sinon l'appli ne démarre pas hors ligne
// (tests/unit/regles.test.js vérifie que la liste est complète).
const MODULES = ["commun", "score", "calage", "detection", "series", "interface", "donnees", "historique", "longue-vue", "stand", "partage", "rapport", "avis", "second-avis", "photo-unique", "main"]
  .map(m => `./src/${m}.js`);
// v39 : la « coquille » = la page et ses modules. Elle se met à jour d'un seul bloc : chaque ouverture en ligne
// télécharge les 17 fichiers (v63 ; 16 avant) ; s'ils arrivent tous, valides, en moins de 3 s, ils forment la nouvelle coquille ; sinon la
// page et TOUS ses modules viennent de la coquille précédente. En v38, chaque module suivait sa propre règle : un module
// lent (plus de 3 s) venait de l'ancienne version, mêlé aux nouveaux, et la page restait blanche à cette ouverture.
const COQUILLE = ["./index.html", ...MODULES];
const AUTRES = ["./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];
const PREFIXE = "pointage-c50-coquille-";   // une coquille = un cache nommé PREFIXE + horodatage
const META = "pointage-c50-meta";            // garde le nom de la coquille courante
const NAV_MAX_MS = 3000;                     // v37 : au-delà, la page vient du cache (réseau faible au stand)
// v53 : modèle du second avis et son moteur (dossier modele/, environ 49 Mo), téléchargés au premier usage seulement. Cache à part,
// gardé d'une version de l'appli à l'autre : sans cela, chaque mise à jour effaçait le modèle et le second avis ne marchait plus
// au stand avant un nouveau téléchargement. Changer de nom (pointage-c50-modele-2…) si le modèle change.
const CACHE_MODELE = "pointage-c50-modele-1";
const estModele = u => u.origin === self.location.origin && u.pathname.startsWith(scope() + "modele/");

// v59 : isolation cross-origin. GitHub Pages ne permet pas d'envoyer les en-têtes COOP / COEP ; le service worker les ajoute
// aux réponses de l'appli qu'il sert. La page devient « crossOriginIsolated » dès la deuxième ouverture (la première n'est pas
// encore servie par lui) et le second avis peut calculer sur 4 cœurs au lieu d'un (src/second-avis.js) : 13/12, Chromium de
// bureau, 4,0 s → 1,1 s par photo, détections identiques. « credentialless » laisse passer les polices de Google sans
// en-tête particulier. Un navigateur qui ne connaît pas ces en-têtes les ignore : un seul cœur, comme avant.
const ISOLE = { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "credentialless" };
/** @param {Response} r */
function isole(r){
  if (!r || r.type !== "basic" && r.type !== "default") return r;   // réponse opaque (polices) : intouchable, et inutile
  const h = new Headers(r.headers);
  for (const [k, v] of Object.entries(ISOLE)) h.set(k, v);
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
}
const scope = () => new URL(self.registration.scope).pathname;
const typeDe = r => r.headers.get("content-type") || "";
// v37 : seule une vraie page de l'appli remplace la copie hors ligne (pas une erreur 503 ou 404 de GitHub Pages)
const pageValide = r => r.ok && r.type === "basic" && typeDe(r).includes("text/html");
const moduleValide = r => r.ok && r.type === "basic" && typeDe(r).includes("javascript");
const estModule = u => u.origin === self.location.origin && u.pathname.startsWith(scope() + "src/") && u.pathname.endsWith(".js");

async function coquilleCourante(){
  const r = await (await caches.open(META)).match("./coquille");
  return r ? r.text() : null;
}
// Garde la coquille courante et la précédente (une page encore ouverte peut en charger les modules), efface les autres.
async function changerCoquille(nom){
  const avant = await coquilleCourante();
  await (await caches.open(META)).put("./coquille", new Response(nom));
  const garder = new Set([nom, avant]);
  const ks = await caches.keys();
  await Promise.all(ks.filter(k => k.startsWith(PREFIXE) && !garder.has(k)).map(k => caches.delete(k)));
}
/** @returns {Promise<boolean>} vrai si la coquille `nom` contient exactement ces fichiers, octet pour octet */
async function memesFichiers(nom, fichiers){
  const c = await caches.open(nom);
  for (const x of fichiers){
    const r = await c.match(x.f); if (!r) return false;
    const [a, b] = await Promise.all([r.arrayBuffer(), x.corps.arrayBuffer()]);
    if (a.byteLength !== b.byteLength) return false;
    const ua = new Uint8Array(a), ub = new Uint8Array(b);
    for (let i = 0; i < ua.length; i++) if (ua[i] !== ub[i]) return false;
  }
  return true;
}
// Télécharge toute la coquille. Échoue si un seul fichier manque ou n'est pas valide : rien n'est alors écrit.
let enCours = null;
function telechargerCoquille(){
  if (enCours) return enCours;   // plusieurs ouvertures rapprochées partagent le même téléchargement
  enCours = (async () => {
    // chaque corps est lu dès son arrivée : laissés en attente, les gros fichiers gardaient leur connexion et les
    // derniers téléchargements ne partaient jamais (blocage constaté dans Chromium)
    const fichiers = await Promise.all(COQUILLE.map(async (f, i) => {
      const r = await fetch(f, { cache: "no-cache" });
      if (!(i === 0 ? pageValide(r) : moduleValide(r))) throw new Error(`fichier refusé : ${f} (${r.status})`);
      return { f, corps: await r.blob(), type: typeDe(r) };
    }));
    // fichiers identiques à la coquille courante (cas le plus fréquent) : rien à réécrire sur le téléphone
    const courante = await coquilleCourante();
    if (courante && await memesFichiers(courante, fichiers)) return courante;
    const nom = PREFIXE + Date.now();
    const c = await caches.open(nom);
    await Promise.all(fichiers.map(x => c.put(x.f, new Response(x.corps, { headers: { "content-type": x.type } }))));
    await changerCoquille(nom);
    return nom;
  })();
  enCours.then(() => { enCours = null; }, () => { enCours = null; });
  return enCours;
}
const attendre = ms => new Promise(ok => setTimeout(() => ok(null), ms));
// Coquille utilisée par chaque page ouverte : ses modules viennent tous de là, même si une coquille plus récente arrive
// pendant son chargement. Perdu si le navigateur arrête le service worker entre la page et ses modules (quelques
// centaines de ms) : on prend alors la coquille courante, la même sauf mise à jour arrivée dans cet intervalle.
const parPage = new Map();

self.addEventListener("install", e => {
  e.waitUntil(Promise.all([telechargerCoquille(), caches.open(CACHE).then(c => c.addAll(AUTRES))]));
  self.skipWaiting();
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== META && k !== CACHE_MODELE && !k.startsWith(PREFIXE)).map(k => caches.delete(k)))));
  self.clients.claim();
});

async function ouvrirPage(e){
  const essai = telechargerCoquille();
  e.waitUntil(essai.catch(() => {}));   // arrivée tardive : la coquille servira à l'ouverture suivante
  const neuve = await Promise.race([essai.catch(() => null), attendre(NAV_MAX_MS)]);
  const nom = neuve || await coquilleCourante();
  const page = nom ? await (await caches.open(nom)).match("./index.html") : null;
  if (!page) return isole(await fetch(e.request));   // aucune coquille complète en cache : le réseau seul
  if (e.resultingClientId) parPage.set(e.resultingClientId, nom);
  e.waitUntil(self.clients.matchAll().then(cs => {   // oublie les pages fermées
    const vivantes = new Set(cs.map(c => c.id));
    for (const id of parPage.keys()) if (id !== e.resultingClientId && !vivantes.has(id)) parPage.delete(id);
  }));
  return isole(page);
}
async function servirModule(e){
  const nom = parPage.get(e.clientId) || await coquilleCourante();
  const hit = nom ? await (await caches.open(nom)).match(e.request, { ignoreSearch: true }) : null;
  return isole(hit || await fetch(e.request));
}
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  if (e.request.mode === "navigate"){
    const p = new URL(e.request.url).pathname;
    if (p === scope() || p === scope() + "index.html") return e.respondWith(ouvrirPage(e));
    return;   // autre page du site : le navigateur s'en charge
  }
  if (estModule(new URL(e.request.url))) return e.respondWith(servirModule(e));
  if (estModele(new URL(e.request.url))) return e.respondWith(caches.open(CACHE_MODELE).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => {
    if (r.ok && r.type === "basic" && r.status === 200) c.put(e.request, r.clone()).catch(() => {});   // stockage plein : le second avis marche, sans copie hors ligne
    return r;
  }))).then(isole));
  // polices et fichiers : cache d'abord
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
    if (r.ok || r.type === "opaque"){ const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); }
    return r;
  })).then(isole));
});
