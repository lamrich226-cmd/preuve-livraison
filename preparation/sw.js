// Appli Préparation : garde la page et l'icône (les données viennent toujours du serveur)
const CACHE = "prep-v3";
const CORE = ["./", "index.html", "manifest.json", "../fonts/archivo.woff2", "icons/icon-192.png", "icons/apple-touch-icon.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE))); self.skipWaiting(); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("prep-") && k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;     // serveur, script Google : jamais en cache
  const isPage = e.request.mode === "navigate" || u.pathname.endsWith("/preparation/") || u.pathname.endsWith("/preparation/index.html");
  if (u.pathname.endsWith(".gs")) { e.respondWith(fetch(e.request).catch(() => caches.match(e.request))); return; }   // code du script Google : toujours la dernière version
  if (isPage) {
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put("index.html", c)); return r; })
      .catch(() => caches.match("index.html")));
    return;
  }
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
    if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); }
    return r; })));
});
