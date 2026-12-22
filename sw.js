/* Kallubi Explorer service worker · minimal app-shell cache.
   - caches only same-origin shell files (page, manifest, icons)
   - never touches cross-origin requests (WhatsOnChain, CoinGecko, CoinPaprika, node status)
   - never touches /api/* (AI endpoint)
   - never caches query URLs (?tx= ?addr= …): navigations are network-first, offline fallback = cached "/"
   - phase1c15-3: /live (Live-Wall) is a normal network-first navigation, /live.js /live.css are not cached here
   - phase1c15-5: version bump only (new index.html: transaction fee)
   - c18: version bump only (new pages, CSP header, pretty links)
   - c17n2: version bump only (Live-Wall stage 2: live-node.js; /live stays network-first, live assets not cached here)
   - c17s3: version bump only (Live-Wall stage 3: live-geo.js, live-fx.js, Node precision; explorer.js legal/privacy text)
   - indexer1212: version bump only (address lookups ask the Kallubi address index first, public fallback stays; flags.js addressIndex on)
   - wallet104: version bump only (Kallubi Wallet 1.0.4 downloads live, wallet-version.json)
   - c17ws: version bump only (wallet section: new Kallubi Wallet coming soon)
   - c17r6: version bump only (R6-1 mainnet URLs always carry net=main; leftover soon CSS removed)
   - c17r6b: version bump only (clear stale tiles on net switch; sparklines skip invalid points)
   - c17r6c: version bump only (Pay Button 1.2.0: generator + FAQ for the EUR confirmation line)
   - c17r6d: version bump only (Pay Button 1.3.0: pinned /v/1.3.0 files + SRI in the generator)
   - fix1214: version bump only (1Sat viewer, network deep link, rich list order, address checks, text fixes) */
const VERSION = 'kallubi-shell-v46-2026-12-21-wallet105';
const SHELL = ['/', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;            // APIs: browser handles directly, never cached
  if (url.pathname.startsWith('/api/')) return;               // own API (/api/ai): never cached, never intercepted
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(res => {
      if (res.ok && url.pathname === '/' && !url.search) { const copy = res.clone(); caches.open(VERSION).then(c => c.put('/', copy)); }
      return res;
    }).catch(() => caches.match('/')));
    return;
  }
  if (SHELL.includes(url.pathname) && !url.search) {
    e.respondWith(caches.match(url.pathname).then(hit => hit || fetch(req)));
  }
});
