// Pointage C50 : fonctionne hors ligne (stand sans réseau).
const CACHE = "pointage-c50-v37";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];
const NAV_MAX_MS = 3000;   // v37 : au-delà, la page vient du cache (réseau faible au stand) ; la réponse tardive met quand même le cache à jour
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
// v37 : seule une vraie page de l'appli remplace la copie hors ligne. Avant, toute réponse était gardée sous le nom
// index.html, même une erreur 503 ou 404 de GitHub Pages ou une autre page du site : hors ligne, l'appli affichait l'erreur.
function estPageAppli(req, r){
  const scope = new URL(self.registration.scope).pathname, p = new URL(req.url).pathname;
  return r && r.ok && r.type === "basic" && (p === scope || p === scope + "index.html")
    && (r.headers.get("content-type") || "").includes("text/html");
}
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  // page : réseau d'abord (pour recevoir les mises à jour), cache si hors ligne ou si le réseau tarde plus de 3 s
  if (e.request.mode === "navigate"){
    const reseau = fetch(e.request).then(r => {
      if (estPageAppli(e.request, r)){ const cp = r.clone(); return caches.open(CACHE).then(c => c.put("./index.html", cp)).then(() => r, () => r); }
      return r;
    });
    e.waitUntil(reseau.catch(() => {}));
    e.respondWith(new Promise(resolve => {
      let fini = false;
      const depuisCache = () => caches.match("./index.html");
      const t = setTimeout(() => depuisCache().then(hit => { if (hit && !fini){ fini = true; resolve(hit); } }), NAV_MAX_MS);
      reseau.then(r => {
        if (fini) return;
        // erreur du serveur sur la page de l'appli : la copie hors ligne vaut mieux qu'une page d'erreur
        if (!r.ok) return depuisCache().then(hit => { if (!fini){ fini = true; clearTimeout(t); resolve(hit || r); } });
        fini = true; clearTimeout(t); resolve(r);
      }, () => depuisCache().then(hit => { if (!fini){ fini = true; clearTimeout(t); resolve(hit || Response.error()); } }));
    }));
    return;
  }
  // polices et fichiers : cache d'abord
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
    if (r.ok || r.type === "opaque"){ const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); }
    return r;
  })));
});
