// Opt-in navigation fallback. Never intercept API, audio or subscription calls.
const copyKey = "/saved-card";
const pages = new Set(["/", "/forecast/", "/advisories/", "/guide/"]);
const readCopy = async () => {
  const cache = await caches.open("frostshield-field-v1");
  return cache.match(copyKey);
};
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.mode !== "navigate" || req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === copyKey) {
    event.respondWith(
      readCopy().then(
        (copy) => copy || Response.redirect(self.location.origin),
      ),
    );
  } else if (pages.has(url.pathname.replace(/(?:\/index\.html|\/)?$/, "/"))) {
    event.respondWith(
      fetch(req).catch(async () => (await readCopy()) || Response.error()),
    );
  }
});
