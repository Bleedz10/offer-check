/* Offer Check service worker: works offline after the first visit.
   Bump VERSION on every release (it also clears the old offline copy). */
const VERSION = "offercheck-v13";
const SHELL = ["./", "index.html", "css/app.css", "js/core.js", "js/app.js", "manifest.webmanifest",
  "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];
const NET_WAIT = 3000; // weak signal in a parked car: use the saved copy after 3 s

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

/* App files: network first, so an update shows on the very next open. If the network fails or is slower than
   NET_WAIT, answer from the saved copy (and still save the fresh copy when it arrives).
   Google Fonts: saved copy first (they never change). Anything else is not touched. */
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET") return;
  const scope = new URL(self.registration.scope);
  const own = url.origin === scope.origin && url.pathname.startsWith(scope.pathname);
  const fonts = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (fonts) { e.respondWith(caches.open(VERSION).then(async c => (await c.match(req)) || fetch(req).then(r => { if (r.ok || r.type === "opaque") c.put(req, r.clone()); return r; }))); return; }
  if (!own) return;
  // Only the app page itself falls back to the saved index.html (not e.g. tests/index.html).
  const appPage = req.mode === "navigate" && (url.pathname === scope.pathname || url.pathname === scope.pathname + "index.html");
  if (req.mode === "navigate" && !appPage) return;
  const key = appPage ? "index.html" : req;
  e.respondWith(caches.open(VERSION).then(cache => {
    const net = fetch(req, { cache: "no-cache" }).then(res => { if (res && res.ok) cache.put(key, res.clone()); return res; });
    const saved = () => cache.match(key, { ignoreSearch: true });
    return new Promise(resolve => {
      let done = false;
      const fallback = async () => { if (done) return; const hit = await saved(); if (hit && !done) { done = true; resolve(hit); } };
      const timer = setTimeout(fallback, NET_WAIT);
      net.then(res => { clearTimeout(timer); if (!done) { done = true; resolve(res); } })
         .catch(async () => { clearTimeout(timer); const hit = await saved(); if (!done) { done = true; resolve(hit || Response.error()); } });
    });
  }));
});
