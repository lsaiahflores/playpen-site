/* Playpen away from home: keeps this small page on the phone, so it opens (and can say "your computer is off", with the
   game) even with no signal to playpen.site. Only this folder's own files; nothing else is touched or kept. */
'use strict';
var CACHE = 'playpen-phone-v4';
var FILES = ['./', './app.js?v=3', './game.js?v=2', './icon-180.png', './icon-192.png'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) { return Promise.all(keys.filter(function (k) { return k.indexOf('playpen-phone-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin || u.pathname.indexOf('/phone/') !== 0) return;
  // the newest copy when online, the kept one when not
  // (no-cache: always ask playpen.site for a newer copy first; the site once said "keep it 4 hours" and phones ran old code)
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(function (r) {
    if (r && r.ok) { var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put(e.request.mode === 'navigate' ? './' : e.request, copy); }); }
    return r;
  }).catch(function () { return caches.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true }); }));
});
