// Keeps the app working with no signal. Change VERSION whenever any app file changes.
const VERSION = 'grazing-v9';
const FILES = ['./', 'index.html', 'style.css', 'data.js', 'plants.js', 'field.js', 'app.js', 'map.jpg', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png',
  'img/bentgrass.jpg', 'img/bentgrass_v2.jpg', 'img/blackberry.jpg', 'img/blackberry_v2.jpg', 'img/bluegrass.jpg', 'img/bluegrass_v2.jpg', 'img/bluegrass_v3.jpg', 'img/buttercup.jpg', 'img/buttercup_v2.jpg', 'img/daisy.jpg', 'img/daisy_v2.jpg', 'img/dandelion.jpg', 'img/dandelion_v2.jpg', 'img/finefescue.jpg', 'img/finefescue_v2.jpg', 'img/hemlock.jpg', 'img/redclover.jpg', 'img/redclover_v2.jpg', 'img/rush.jpg', 'img/ryegrass.jpg', 'img/ryegrass_v2.jpg', 'img/ryegrass_v3.jpg', 'img/selfheal.jpg', 'img/selfheal_v2.jpg', 'img/subclover.jpg', 'img/subclover_v2.jpg', 'img/tallfescue.jpg', 'img/tallfescue_v2.jpg', 'img/tansy.jpg', 'img/tansy_v2.jpg', 'img/trefoil.jpg', 'img/trefoil_v2.jpg', 'img/trefoil_v3.jpg', 'img/vetch.jpg', 'img/vetch_v2.jpg', 'img/whiteclover.jpg', 'img/whiteclover_v2.jpg', 'img/wildcarrot.jpg', 'img/wildcarrot_v2.jpg', 'img/ref/sdung1.jpg', 'img/ref/sdung2.jpg', 'img/ref/sdung3.jpg', 'img/ref/sdung4.jpg', 'img/ref/sdung5.jpg', 'img/ref/stage5.jpg'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== VERSION).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)));
});
