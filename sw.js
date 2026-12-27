'use strict';
/* What lets the page be installed as an app and open with no network (Fishy's way). A browser only: js/app.js registers it, never inside
   Wallpaper Engine. A file asked for with ?v=N never changes under that name: once kept it is given from here, so one start never mixes
   two versions of the scripts. Everything else, the page above all, comes from the network first, and from the kept copy when there is
   none or it does not answer in WAIT ms. One copy a file: a new ?v=N puts the old one out. What the page loaded before this worker was
   there it hands over (`warm`), so one visit is enough. The recordings and the cities' names are kept as they are asked for. The flight
   and the logbook are not here: they are in localStorage, as ever. */
const CACHE = 'flightlevel',
  WAIT = 4000;
/* what a request is kept under: the page by its folder, whatever its address says, a file by its whole address */
const key = (url, page) => {
  if (!page) return url;
  const u = new URL(url);
  u.search = u.hash = '';
  u.pathname = u.pathname.replace(/index\.html$/, '');
  return u.href;
};
const skip = r => r.method !== 'GET' || new URL(r.url).origin !== location.origin || r.headers.has('range');
/* keep a response, and drop every other copy of the same file */
async function keep(c, k, res) {
  await c.put(k, res);
  const u = new URL(k);
  for (const q of await c.keys()) {
    const v = new URL(q.url);
    if (v.pathname === u.pathname && v.search !== u.search) await c.delete(q);
  }
}
self.addEventListener('install', () => self.skipWaiting());
/* (the recordings lay in js/data till v=75: their old copies, up to 20 MB, go) */
const MOVED = /\/js\/data\/(cabin|calls|voices|cities\/\d+)\.js$/;
self.addEventListener('activate', e =>
  e.waitUntil(
    (async () => {
      await self.clients.claim();
      const c = await caches.open(CACHE);
      for (const q of await c.keys()) if (MOVED.test(new URL(q.url).pathname)) await c.delete(q);
    })()
  )
);
self.addEventListener('fetch', e => {
  const r = e.request;
  if (skip(r)) return;
  e.respondWith(
    (async () => {
      const c = await caches.open(CACHE),
        k = key(r.url, r.mode === 'navigate'),
        hit = await c.match(k);
      if (hit && /[?&]v=\d+/.test(new URL(r.url).search)) return hit;
      const net = fetch(r).then(res => {
        if (res.ok && !res.redirected) e.waitUntil(keep(c, k, res.clone()).catch(() => {}));
        return res;
      });
      if (!hit) return net.catch(() => Response.error());
      // (it may lose the race below and fail later: nobody's error)
      net.catch(() => {});
      return Promise.race([net, new Promise(ok => setTimeout(() => ok(hit), WAIT))]).catch(() => hit);
    })()
  );
});
/* [address, is it the page]: fetched again (the browser's own cache has them) and kept */
self.addEventListener('message', e => {
  const urls = e.data && e.data.warm;
  if (!Array.isArray(urls)) return;
  e.waitUntil(
    caches.open(CACHE).then(c =>
      Promise.all(
        urls.map(async ([url, page]) => {
          const r = new Request(url),
            k = key(r.url, page);
          if (skip(r) || (!page && (await c.match(k)))) return;
          const res = await fetch(r).catch(() => null);
          if (res && res.ok && !res.redirected) await keep(c, k, res);
        })
      ).catch(() => {})
    )
  );
});
