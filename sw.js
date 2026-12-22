// Pointage C50 : fonctionne hors ligne (stand sans réseau).
const CACHE = "pointage-c50-v38";
// v38 : le code est réparti en modules (src/). Chaque fichier doit figurer ici, sinon l'appli ne démarre pas hors ligne
// (tests/unit/regles.test.js vérifie que la liste est complète).
const MODULES = ["commun", "score", "calage", "detection", "series", "interface", "donnees", "historique", "longue-vue", "main"]
  .map(m => `./src/${m}.js`);
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", ...MODULES];
const NAV_MAX_MS = 3000;   // v37 : au-delà, la page vient du cache (réseau faible au stand) ; la réponse tardive met quand même le cache à jour
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
const scope = () => new URL(self.registration.scope).pathname;
// v37 : seule une vraie page de l'appli remplace la copie hors ligne. Avant, toute réponse était gardée sous le nom
// index.html, même une erreur 503 ou 404 de GitHub Pages ou une autre page du site : hors ligne, l'appli affichait l'erreur.
function estPageAppli(req, r){
  const p = new URL(req.url).pathname;
  return r && r.ok && r.type === "basic" && (p === scope() || p === scope() + "index.html")
    && (r.headers.get("content-type") || "").includes("text/html");
}
// v38 : un module de l'appli (src/*.js) servi correctement en JavaScript
function estModuleAppli(req, r){
  const p = new URL(req.url).pathname;
  return r && r.ok && r.type === "basic" && p.startsWith(scope() + "src/") && p.endsWith(".js")
    && (r.headers.get("content-type") || "").includes("javascript");
}
// Réseau d'abord (pour recevoir les mises à jour), copie hors ligne si le réseau échoue, répond en erreur ou tarde plus
// de 3 s. Une bonne réponse met la copie à jour, même tardive.
// v38 : les modules suivent la même règle que la page. En « cache d'abord », la première ouverture après une mise à jour
// aurait associé la nouvelle page aux anciens modules encore en cache.
function reseauDabord(e, cle, valide){
  const reseau = fetch(e.request).then(r => {
    if (valide(e.request, r)){ const cp = r.clone(); return caches.open(CACHE).then(c => c.put(cle, cp)).then(() => r, () => r); }
    return r;
  });
  e.waitUntil(reseau.catch(() => {}));
  e.respondWith(new Promise(resolve => {
    let fini = false;
    const depuisCache = () => caches.match(cle);
    const t = setTimeout(() => depuisCache().then(hit => { if (hit && !fini){ fini = true; resolve(hit); } }), NAV_MAX_MS);
    reseau.then(r => {
      if (fini) return;
      // erreur du serveur : la copie hors ligne vaut mieux qu'une page d'erreur
      if (!r.ok) return depuisCache().then(hit => { if (!fini){ fini = true; clearTimeout(t); resolve(hit || r); } });
      fini = true; clearTimeout(t); resolve(r);
    }, () => depuisCache().then(hit => { if (!fini){ fini = true; clearTimeout(t); resolve(hit || Response.error()); } }));
  }));
}
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  if (e.request.mode === "navigate") return reseauDabord(e, "./index.html", estPageAppli);
  const u = new URL(e.request.url);
  if (u.origin === self.location.origin && u.pathname.startsWith(scope() + "src/") && u.pathname.endsWith(".js"))
    return reseauDabord(e, e.request, estModuleAppli);
  // polices et fichiers : cache d'abord
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
    if (r.ok || r.type === "opaque"){ const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); }
    return r;
  })));
});
