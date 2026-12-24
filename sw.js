/* CollegeFit offline shell. Generated at build time from src/sw.template.js. */
const VERSION = 'collegefit-cb3c656510dc';
const PRECACHE = [
  "./.nojekyll",
  "./assets/colleges_MN-DopCeBDV.js",
  "./assets/index-BemoZKzR.js",
  "./assets/index-BhOCezAE.css",
  "./assets/plans-DzxspbCS.js",
  "./favicon.svg",
  "./"
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Never touch GradBuddy API calls or any other origin.
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.open(VERSION).then(async (cache) => {
      // ignoreVary matters: hosts may send "Vary: Origin" or "Vary: Accept-Encoding",
      // which would otherwise stop a precached asset from matching.
      const cached = await cache.match(request, { ignoreSearch: true, ignoreVary: true });
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response && response.ok) cache.put(request, response.clone());
        return response;
      } catch (error) {
        if (request.mode === 'navigate') {
          const shell = (await cache.match('./', { ignoreVary: true })) || (await cache.match('./index.html', { ignoreVary: true }));
          if (shell) return shell;
        }
        return new Response('Offline', { status: 503, statusText: 'Offline' });
      }
    })
  );
});
