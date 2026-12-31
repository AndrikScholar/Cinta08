// Una caché por versión. El audio del visitante nunca pasa por aquí.
const version = "cinta08-v3";
const assets = [
  "/",
  "/icon192.png",
  "/icon512.png",
  "/app.webmanifest",
  "/demo.mp3",
  "/app.js",
  "/style.css",
  "/encode.js",
  "/vendor/lame.min.js",
];
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(version)
      .then((c) => c.addAll(assets))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("cinta08-") && k !== version)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener("fetch", (event) => {
  const u = new URL(event.request.url);
  if (
    u.origin !== location.origin ||
    event.request.method !== "GET" ||
    !assets.includes(u.pathname)
  )
    return;
  event.respondWith(
    (async () => {
      const c = await caches.open(version);
      try {
        const response = await fetch(event.request);
        if (response.ok && !response.redirected) {
          await c.put(u.pathname, response.clone());
          return response;
        }
        return (await c.match(u.pathname)) || response;
      } catch {
        return (await c.match(u.pathname)) || Response.error();
      }
    })(),
  );
});
