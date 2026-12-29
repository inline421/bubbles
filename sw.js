/* Playtime service worker.

   Why this exists. Asset URLs carry ?v=<version> so a fresh index.html can
   never pair with a stale script. That works for everything index.html
   REFERENCES - but not for index.html itself. iOS caches the page hard,
   especially once it is saved to the Home Screen, and a stale index.html
   asks for stale scripts by their old ?v=. The result is an app that looks
   updated (the server has the new files) but runs last week's code, which is
   exactly what happened: fixes that were live for hours still were not there.

   The rule here is simple:

     - the page, and anything that is CODE, is fetched from the network first
       and only falls back to the cache when there is no network;
     - images and audio are cache-first, because they already carry ?v= and
       never change under a given URL.

   That makes a reload always correct, and as a side effect the app now works
   with no signal at all - useful on a plane.

   Escape hatch: loading the app with ?sw=off unregisters this worker and
   clears its caches. If this file is ever the problem, that is the way out.
*/
var VERSION = "3.59.0";
var CACHE   = "playtime-" + VERSION;

self.addEventListener("install", function () {
  self.skipWaiting();
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k !== CACHE) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function isCode(url) {
  return /\.(?:js|json|css|webmanifest)$/.test(url.pathname);
}
function isPage(req, url) {
  return req.mode === "navigate" ||
         url.pathname === "/" || /\/$|\.html$/.test(url.pathname);
}

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;

  if (isPage(req, url) || isCode(url)) {
    e.respondWith(
      fetch(req, { cache: "no-store" }).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () {
        return caches.match(req).then(function (hit) {
          if (hit) return hit;
          /* a page asked for offline that was never cached: give it the app */
          if (isPage(req, url)) return caches.match("index.html");
          return Response.error();
        });
      })
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.ok && res.type === "basic") {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      });
    })
  );
});
