/* Service worker: app bisa dibuka offline. Mesin di vendor/ dan font cache-first;
   file aplikasi network-first. Naikkan versi tiap rilis. */
var CACHE_NAME = 'amajing-video-v3';
var VENDOR = 'amajing-video-vendor-2';
var SHELL = ['./', 'index.html', 'panduan.html', 'style.css', 'worker.js', 'manifest.json', 'ikon.svg', 'ikon-192.png', 'ikon-512.png', 'fonts/fonts.css',
  'js/app.js', 'js/util.js', 'js/project.js', 'js/media.js', 'js/render.js', 'js/preview.js', 'js/timeline.js',
  'js/panels.js', 'js/actions.js', 'js/export.js', 'js/store.js', 'js/ffmpeg.js', 'vendor/mediabunny.min.mjs'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE_NAME).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE_NAME && k !== VENDOR; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (/\/(vendor|fonts)\//.test(url.pathname) && !/fonts\.css$/.test(url.pathname)) {
    e.respondWith(caches.open(VENDOR).then(function (c) {
      return c.match(req).then(function (hit) {
        return hit || fetch(req).then(function (res) { if (res.ok) c.put(req, res.clone()); return res; });
      });
    }));
    return;
  }
  if (url.pathname.slice(-12) === "version.json") return;
  var fresh = req.mode === 'navigate' ? fetch(req.url, { cache: 'no-cache' }) : fetch(req, { cache: 'no-cache' });
  e.respondWith(fresh.then(function (res) {
    if (res.ok) { var copy = res.clone(); caches.open(CACHE_NAME).then(function (c) { c.put(req, copy); }); }
    return res;
  }).catch(function () { return caches.match(req, { ignoreSearch: true }); }));
});
