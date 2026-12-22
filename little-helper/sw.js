// Online: always fetch the newest version. Offline: use the saved copy.
const CACHE = 'little-helper';
const FILES = ['./', 'index.html', 'style.css', 'levels.js', 'world.js', 'people.js', 'scene.js', 'voice.js', 'voices/index.json', 'main.js', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(async c => {
  await c.addAll(FILES);
  const list = await (await c.match('voices/index.json')).json();
  await c.addAll(list.map(f => 'voices/' + f));
})); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});
