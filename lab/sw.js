/* Offline shell for TipDash Lab. */
const CACHE_VERSION = "lab-0.1.0";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./auth.js?v=0.1.0",
  "./styles.css?v=0.1.0",
  "./config.js?v=0.1.0",
  "./api.js?v=0.1.0",
  "./core.js?v=0.1.0",
  "./demo.js?v=0.1.0",
  "./import.js?v=0.1.0",
  "./loaders.js?v=0.1.0",
  "./app.js?v=0.1.0",
  "./manifest.json",
  "./favicon.svg",
  "../shared/nd-pwa.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) =>
        Promise.all(
          SHELL_ASSETS.map((u) =>
            cache.add(new Request(u, { cache: "reload" })).catch(() => null)
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith("lab-") && k !== CACHE_VERSION).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith("/lab/")) return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const net = fetch(event.request)
        .then((res) => {
          if (res.ok && event.request.method === "GET") {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((c) => c.put(event.request, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || net;
    })
  );
});