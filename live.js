/* Kallubi Live-Wall · c17n2 (stage 2: live from the Kallubi node) · client
   c17n2: primary source = the Kallubi node snapshot GET https://node.kallubi-bsv-explorer.de/v1/bsv/main/live (one shared,
   server-cached snapshot, polled every ~2 s only while the tab is visible). Every node answer goes through the strict
   parser in live-node.js; a timeout (3.5 s), HTTP error, invalid or frozen snapshot switches to the backup source
   (GET /api/live, 15 s) without page errors, and the node is probed again with backoff (20 s .. 5 min).
   New: mempool stream (one light tile per new tx, live tx/s), block moment (collected tiles fall into the block; missed
   blocks collapse into ONE moment, reduced motion = no movement), proof badge (source, height, sync, response time).
   c15-5: 'Transactions today' never goes down within one UTC day (today.since): shown = max(highest shown today,
   min(real total, start + fired pulses)). Leftover pulses of the previous cycle no longer count twice, the counter
   uses the server's race-corrected today.live. Fee tile: hidden when the fee is unknown (0/0 from a coinbase-only
   block of an old server), shows 'block #h' when the fee comes from an older block than the tip.
   c15-4: pulses capped at PULSE_MAX_PER_S (40/s); above that one pulse stands for N real tx (note '1 pulse ≈ N tx' in the
   legend), counters stay exact. new_count from the server also works when the mempool id list is skipped (spikes).
   Tx/s tile shows the peak of a single block among the last 20 blocks.
   - polls GET /api/live (same origin) every 15 s, stops while the tab is hidden, exponential backoff on errors,
     saver mode (60 s) after 60 min without any input
   - every number comes from the snapshot; nothing is simulated. Pulses = new mempool tx seen by the data source since the
     previous snapshot, spread over the refresh interval. The region of a pulse is derived from the txid (arbitrary),
     sender locations are not known and not tracked.
   - all external data is written with textContent / attributes only (no innerHTML). */
(function () {
  'use strict';
  // c17s3: map data comes from /live-geo.js (Natural Earth, public domain). No invented regions: only measured peer countries are drawn.

  var T = {
    en: { sub: 'Bitcoin SV network, right now', pulse: 'Network pulse', refresh: 'Refreshes every {n} s', saver: 'Saver mode · refreshes every {n} s',
      lgNodes: 'Peer countries of the Kallubi node (measured)', lgPulse: 'Light = real new tx \u00b7 route width = measured share of tx data', lgNote: 'Origin of a single tx is not measured \u00b7 hub = Europe (symbolic position)', hub: 'Kallubi node \u00b7 Europe', pulseNote: '1 pulse \u2248 {n} tx', peak: 'peak {v}/s \u00b7 #{h}',
      today: 'Transactions today (UTC)', todaySub: '{b} since 00:00 UTC + {m} unconfirmed', newBlock: 'NEW BLOCK', lastN: 'Transactions · last {b}', counting: 'Counting today\u2019s blocks \u2026',
      mempool: '{n} waiting in mempool', block1: '{n} block', blockN: '{n} blocks',
      tps: 'Tx / second', tpsSub: 'avg. last {n} blocks', fee: 'Median fee', feeAvg: 'Avg. fee', feeC: '\u2248 {c} US\u00a2', avg: 'avg. {m} sats', inBlock: 'block #{h}', feeFrom: 'block #{h}', seen: 'new tx seen live',
      height: 'Block height', ago: '{t} ago', lastBlock: 'Last block', txs: '{n} tx',
      spark: 'Tx per block \u00b7 last {n} blocks', max: 'max. {n} tx / block', latest: 'Latest tx', waiting: 'Waiting for new transactions \u2026', satsFee: 'sats fee',
      live: 'LIVE', reconnecting: 'RECONNECTING', connecting: 'CONNECTING', paused: 'PAUSED', disabled: 'The Live-Wall is paused right now.',
      built: 'Built on', explorer: 'Explorer', langBtn: 'DE', txTitle: 'Open transaction {id}',
      stream: 'Mempool stream', liveTps: 'tx/s live', streamNote: '1 light = 1 transaction waiting for the next block', streamCap: 'newest {n} shown', feeWait: 'collecting recent tx \u2026', bmTitle: 'Latest block', bmTx: '{n} tx', bmGap: '{t} after the previous block',
      bmMore1: '+1 more block while you were away', bmMoreN: '+{n} more blocks while you were away', bmFound: 'found {t}',
      proofNode: 'Live from the Kallubi node', proofBackup: 'Backup source', proofConn: 'Connecting to the Kallubi node \u2026', proofBlock: 'Block #{h}',
      proofSynced: 'Synced', proofSyncing: 'Syncing {p} %', proofEvery: 'every {n} s', proofMs: '{n} ms',
      proofTitleNode: 'Data comes straight from Kallubi\u2019s own Bitcoin SV full node. The time is the round trip of the last update.',
      proofTitleBackup: 'The Kallubi node is not reachable right now. Data comes from a backup source and refreshes every {n} s.',
      feeRecent: 'median of {n} new tx', refreshLive: 'Updates every {n} s' },
    de: { sub: 'Das Bitcoin-SV-Netzwerk, jetzt gerade', pulse: 'Netzwerk-Puls', refresh: 'Aktualisiert alle {n} s', saver: 'Sparmodus \u00b7 aktualisiert alle {n} s',
      lgNodes: 'Peer-L\u00e4nder des Kallubi-Nodes (gemessen)', lgPulse: 'Licht = echte neue Tx \u00b7 Linienbreite = gemessener Anteil der Tx-Daten', lgNote: 'Herkunft einer einzelnen Tx wird nicht gemessen \u00b7 Knoten = Europa (symbolische Position)', hub: 'Kallubi-Node \u00b7 Europa', pulseNote: '1 Puls \u2248 {n} Tx', peak: 'Spitze {v}/s \u00b7 #{h}',
      today: 'Transaktionen heute (UTC)', todaySub: '{b} seit 00:00 UTC + {m} unbest\u00e4tigt', newBlock: 'NEUER BLOCK', lastN: 'Transaktionen \u00b7 letzte {b}', counting: 'Heutige Bl\u00f6cke werden gez\u00e4hlt \u2026',
      mempool: '{n} warten im Mempool', block1: '{n} Block', blockN: '{n} Bl\u00f6cken', blockNnom: '{n} Bl\u00f6cke',
      tps: 'Tx / Sekunde', tpsSub: '\u00d8 letzte {n} Bl\u00f6cke', fee: 'Median-Geb\u00fchr', feeAvg: '\u00d8 Geb\u00fchr', feeC: '\u2248 {c} US-Cent', avg: '\u00d8 {m} sats', inBlock: 'Block #{h}', feeFrom: 'Block #{h}', seen: 'neue Tx live gesehen',
      height: 'Blockh\u00f6he', ago: 'vor {t}', lastBlock: 'Letzter Block', txs: '{n} Tx',
      spark: 'Tx pro Block \u00b7 letzte {n} Bl\u00f6cke', max: 'max. {n} Tx / Block', latest: 'Neueste Tx', waiting: 'Warte auf neue Transaktionen \u2026', satsFee: 'sats Geb\u00fchr',
      live: 'LIVE', reconnecting: 'VERBINDE NEU', connecting: 'VERBINDE', paused: 'PAUSIERT', disabled: 'Die Live-Wall ist gerade pausiert.',
      built: 'Gebaut auf', explorer: 'Explorer', langBtn: 'EN', txTitle: 'Transaktion {id} \u00f6ffnen',
      stream: 'Mempool-Strom', liveTps: 'Tx/s live', streamNote: '1 Licht = 1 Transaktion, die auf den n\u00e4chsten Block wartet', streamCap: 'die neuesten {n} gezeigt', feeWait: 'sammle neue Tx \u2026', bmTitle: 'Neuester Block', bmTx: '{n} Tx', bmGap: '{t} nach dem vorherigen Block',
      bmMore1: '+1 weiterer Block, w\u00e4hrend du weg warst', bmMoreN: '+{n} weitere Bl\u00f6cke, w\u00e4hrend du weg warst', bmFound: 'gefunden {t}',
      proofNode: 'Live von der Kallubi-Node', proofBackup: 'Ausweichquelle', proofConn: 'Verbinde mit der Kallubi-Node \u2026', proofBlock: 'Block #{h}',
      proofSynced: 'Synchron', proofSyncing: 'Synchronisiert {p} %', proofEvery: 'alle {n} s', proofMs: '{n} ms',
      proofTitleNode: 'Die Daten kommen direkt von Kallubis eigener Bitcoin-SV-Full-Node. Die Zeit ist die Antwortzeit der letzten Aktualisierung.',
      proofTitleBackup: 'Die Kallubi-Node ist gerade nicht erreichbar. Die Daten kommen aus einer Ausweichquelle und werden alle {n} s aktualisiert.',
      feeRecent: 'Median aus {n} neuen Tx', refreshLive: 'Aktualisiert alle {n} s' }
  };
  var LANG_KEY = 'kscan-lang';   // same key as the explorer, so the language follows the site switch
  var lang = 'en';
  try { var qp = new URLSearchParams(location.search).get('lang'); if (qp === 'de' || qp === 'en') { lang = qp; localStorage.setItem(LANG_KEY, qp); } else { var st = localStorage.getItem(LANG_KEY); if (st === 'de' || st === 'en') lang = st; } } catch (e) {}
  function t(k, v) { var s = (T[lang][k] != null ? T[lang][k] : T.en[k]) || ''; if (v) Object.keys(v).forEach(function (x) { s = s.split('{' + x + '}').join(String(v[x])); }); return s; }
  function $(id) { return document.getElementById(id); }
  function setText(id, s) { var e = $(id); if (e && e.textContent !== s) e.textContent = s; }
  var nf = function (n, d) { return new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en-US', { maximumFractionDigits: d == null ? 0 : d, minimumFractionDigits: d == null ? 0 : d }).format(n); };
  function bytes(b) {
    if (b == null) return null;
    if (b < 1000) return { v: nf(b), u: 'B' };
    if (b < 1e6) return { v: nf(b / 1e3, b < 1e4 ? 1 : 0), u: 'kB' };
    if (b < 1e9) return { v: nf(b / 1e6, b < 1e8 ? 1 : 0), u: 'MB' };
    return { v: nf(b / 1e9, 2), u: 'GB' };
  }
  function blocksTxt(n, nom) { return n === 1 ? t('block1', { n: nf(n) }) : t(nom && lang === 'de' ? 'blockNnom' : 'blockN', { n: nf(n) }); }
  function ago(sec) {
    sec = Math.max(0, Math.floor(sec));
    var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    var mi = lang === 'de' ? 'Min.' : 'min';
    var txt = h ? h + ' h ' + m + ' ' + mi : m ? m + ' ' + mi + ' ' + s + ' s' : s + ' s';
    return t('ago', { t: txt });
  }
  function dur(sec) {   // plain duration text (no "ago")
    sec = Math.max(0, Math.floor(sec));
    var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60, mi = lang === 'de' ? 'Min.' : 'min';
    return h ? h + ' h ' + m + ' ' + mi : m ? m + ' ' + mi + ' ' + s + ' s' : s + ' s';
  }
  function shortId(id) { return id.slice(0, 4) + '\u2026' + id.slice(-4); }
  function txHref(id) { return '/?tx=' + id + '&lang=' + lang; }

  /* ---------- static texts ---------- */
  function applyLang() {
    NETKEY = null; setTimeout(function () { setNet(NET); }, 0);   // country names + hub label in the new language
    document.documentElement.lang = lang;
    if (window.KallubiFX) window.KallubiFX.lang(lang);
    Array.prototype.forEach.call(document.querySelectorAll('[data-i]'), function (e) { e.textContent = t(e.getAttribute('data-i')); });
    setText('langBtn', t('langBtn'));
    $('brandLink').setAttribute('href', '/?lang=' + lang);
    $('explorerLink').setAttribute('href', '/?lang=' + lang);
    setRefreshTxt();
    if (SNAP) render(SNAP, false);
    setStatus(STATUS);
    renderChipsFromState();
    showPulseNote(PER); poolNote(); renderProof(); renderBlockBox(); renderStreamStats(); setText('poolEmpty', POOL.n ? '' : t('waiting'));
    if(window.KALLUBI_OFFLINE)offlineStatus();
  }

  /* ---------- map (c17s3): Natural Earth land grid in true Web Mercator; only MEASURED network data is drawn ----------
     - peer countries: from the node's own peer list (country only, from a local GeoIP table on the node; no addresses reach the browser)
     - route width: measured share of tx data received from peers in that country (bytes from getpeerinfo, or per-tx source counts from the log)
     - the hub is a SYMBOLIC point for "Kallubi node, Europe" (geographic centre of Europe), not the node's location
     - new block: if the node logged which peer delivered it, a golden light flies from that peer's country; otherwise only the shockwave
     - tx lights: each light is a real new tx; its route is picked in proportion to the measured shares (single-tx origin is not measured) */
  var GEO = window.KallubiGeo || null;
  var HUB = { lat: 54.9, lon: 25.3 };
  var mapEl = $('map'), cv = $('mapDots'), svg = $('mapSvg'), fx = $('mapFx'), fc = fx ? fx.getContext('2d') : null, NS = 'http://www.w3.org/2000/svg';
  var bits = (function () { if (!GEO) return new Uint8Array(0); var s = atob(GEO.b64), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; })();
  function land(r, c) { var i = r * GEO.cols + c; return (bits[i >> 3] >> (7 - (i & 7))) & 1; }
  function my(lat) { return Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)); }
  var Y0 = GEO ? my(GEO.latN) : 0, STEP = GEO ? 2 * Math.PI / GEO.cols : 1;
  var G = { cell: 1, ox: 0, oy: 0, w: 0, h: 0 }, HUBP = null, NETC = [], NETKEY = null, NET = null, hubEl = null, ccEls = {};
  function proj(lat, lon) { return { x: G.ox + (lon + 180) / 360 * GEO.cols * G.cell, y: G.oy + (Y0 - my(Math.max(GEO.latS, Math.min(GEO.latN, lat)))) / STEP * G.cell }; }
  function el(name, attrs, parent) { var e = document.createElementNS(NS, name); for (var k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
  function ccName(cc) { var r = GEO && GEO.cc[cc]; return r ? (lang === 'de' ? r[3] : r[2]) : cc; }
  function shares(net) {   // measured share of tx data per country (null if not measured)
    if (!net || !net.txSrc) return null; var key = net.txSrc === 'log' ? 'txPs' : 'txBps', sum = 0, out = {};
    net.countries.forEach(function (c) { if (c[key] != null) sum += c[key]; });
    if (!(sum > 0)) return null; net.countries.forEach(function (c) { out[c.cc] = (c[key] || 0) / sum; }); return out;
  }
  function setNet(net) {
    NET = net || null; var sh = shares(NET);
    var key = NET ? NET.countries.map(function (c) { return c.cc + c.peers + ':' + (sh ? Math.round((sh[c.cc] || 0) * 20) : '-'); }).join(',') : '';
    if (key !== NETKEY) { NETKEY = key; drawMap(); }
  }
  function ctrl(a, b) { var d = Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y)); return { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - d * 0.22 }; }
  function drawMap() {
    var w = mapEl.clientWidth, h = mapEl.clientHeight; if (!w || !h || !GEO) return;
    var cell = Math.min(w / GEO.cols, h / GEO.rows);
    G = { cell: cell, ox: (w - cell * GEO.cols) / 2, oy: (h - cell * GEO.rows) / 2, w: w, h: h };
    var dpr = Math.min(3, window.devicePixelRatio || 1);
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    var c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    if (fc) { fx.width = Math.round(w * dpr); fx.height = Math.round(h * dpr); fc.setTransform(dpr, 0, 0, dpr, 0, 0); }
    HUBP = proj(HUB.lat, HUB.lon);
    var sh = shares(NET); NETC = [];
    if (NET) NET.countries.forEach(function (x) { var g = GEO.cc[x.cc]; if (!g || x.peers < 1) return; NETC.push({ cc: x.cc, p: proj(g[0], g[1]), peers: x.peers, share: sh ? (sh[x.cc] || 0) : null }); });
    var rad = Math.max(0.6, cell * 0.32);
    for (var r = 0; r < GEO.rows; r++) for (var col = 0; col < GEO.cols; col++) {
      if (!land(r, col)) continue;
      var x = G.ox + (col + 0.5) * cell, y = G.oy + (r + 0.5) * cell, near = 0;
      for (var i = 0; i < NETC.length; i++) { var dx = NETC[i].p.x - x, dy = NETC[i].p.y - y, d2 = (dx * dx + dy * dy) / (cell * cell); if (d2 < 40) near = Math.max(near, (1 - d2 / 40) * Math.min(1, 0.45 + NETC[i].peers / 6)); }
      c.fillStyle = near > 0.05 ? 'rgba(240,193,75,' + (0.2 + 0.45 * near).toFixed(3) + ')' : 'rgba(205,195,170,0.18)';
      c.beginPath(); c.arc(x, y, rad, 0, 6.2832); c.fill();
    }
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    var defs = el('defs', {}, svg), gr = el('radialGradient', { id: 'lwGlow' }, defs);
    el('stop', { offset: '0', 'stop-color': '#ffd76e', 'stop-opacity': '0.55' }, gr); el('stop', { offset: '1', 'stop-color': '#f0c14b', 'stop-opacity': '0' }, gr);
    var u = Math.max(2, cell * 0.85); ccEls = {};
    NETC.forEach(function (n) {
      var q = ctrl(n.p, HUBP), sw = n.share == null ? 0.8 : 0.6 + 3.4 * Math.sqrt(n.share);
      el('path', { d: 'M' + n.p.x.toFixed(1) + ' ' + n.p.y.toFixed(1) + ' Q' + q.x.toFixed(1) + ' ' + q.y.toFixed(1) + ' ' + HUBP.x.toFixed(1) + ' ' + HUBP.y.toFixed(1), class: 'rt-arc' + (n.share == null ? ' rt-nodata' : ''), 'data-cc': n.cc, 'stroke-width': sw.toFixed(2) }, svg);
    });
    var top = NETC.slice().sort(function (a, b) { return b.peers - a.peers || (b.share || 0) - (a.share || 0); }), lbl = {};
    // 1208d: alle Peer-Laender sind Kandidaten (frueher nur die Top 6 – Laender nahe am Hub belegten Plaetze, obwohl ihr Label unterdrueckt wird, z. B. Singapur fiel raus).
    top.forEach(function (n) { var dx = n.p.x - HUBP.x, dy = n.p.y - HUBP.y; if (dx * dx + dy * dy > Math.pow(G.w * 0.075, 2)) lbl[n.cc] = 1; });   // labels near the hub would collide
    NETC.forEach(function (n) {
      var g = el('g', {}, svg);
      el('circle', { cx: n.p.x, cy: n.p.y, r: u * (2.2 + 1.2 * Math.sqrt(n.peers)), class: 'rg-glow' }, g);
      ccEls[n.cc] = el('circle', { cx: n.p.x, cy: n.p.y, r: u * (0.75 + 0.35 * Math.sqrt(n.peers)), class: 'rg-dot' }, g);
      if (lbl[n.cc]) { var east = n.p.x > HUBP.x + G.w * 0.25, fs = Math.max(8, Math.min(12.5, cell * 1.9));
        var ls = (document.body.classList.contains('lw-tv') && window.innerWidth >= 1280) ? window.innerWidth / 1280 : 1;
        var tx = el('text', { x: n.p.x + (east ? -1 : 1) * u * 2.2 * ls, y: n.p.y - u * 1.6 * ls, 'text-anchor': east ? 'end' : 'start', 'font-size': fs.toFixed(1), class: 'rg-lbl' }, g);
        var nm = ccName(n.cc); tx.textContent = (nm.length <= 13 ? nm : n.cc) + ' \u00b7 ' + nf(n.peers); }
    });
    var hg = el('g', {}, svg);
    el('circle', { cx: HUBP.x, cy: HUBP.y, r: u * 7, class: 'rg-glow hub-glow' }, hg);
    el('circle', { cx: HUBP.x, cy: HUBP.y, r: u * 3.6, class: 'rg-halo' }, hg);
    hubEl = el('circle', { cx: HUBP.x, cy: HUBP.y, r: u * 1.5, class: 'rg-dot hub-dot' }, hg);
    var lsHub = (document.body.classList.contains('lw-tv') && window.innerWidth >= 1280) ? window.innerWidth / 1280 : 1;
    var ht = el('text', { x: HUBP.x + u * 3 * lsHub, y: HUBP.y + u * 4.6 * lsHub, 'font-size': Math.max(8.5, Math.min(13, cell * 2.1)).toFixed(1), class: 'rg-lbl hub-lbl' }, hg); ht.textContent = t('hub');
    mapEl.setAttribute('data-net', NET ? (NETC.length ? 'peers' : 'nopeers') : 'none');
  }
  function pickRoute(id) {   // weighted by the measured shares; null = no measured route (only the hub pulses)
    if (!NETC.length || NETC[0].share == null) return null;
    var x = (h32(id, 0) % 100000) / 100000;
    for (var i = 0; i < NETC.length; i++) { x -= NETC[i].share; if (x < 0) return NETC[i]; }
    return null;   // the rest is the share of peers with unknown country: no line is drawn for it
  }
  /* ---------- fx engine: one rAF loop, one canvas; every particle stands for a real tx / block ---------- */
  var SEEN = 0, FIRED = 0, HB = null, HT = null, HMAX = 0, HDAY = null, P = [], Q = [], running = false, DIRTY = false, MAXP = 3000;
  function h32(id, off) { return id ? parseInt(id.slice(off, off + 8), 16) >>> 0 : Math.floor(Math.random() * 4294967295); }
  function arcPt(a, b, k) { var m = ctrl(a, b), u = 1 - k; return { x: u * u * a.x + 2 * u * k * m.x + k * k * b.x, y: u * u * a.y + 2 * u * k * m.y + k * k * b.y }; }
  function kick() { if (!running) { running = true; requestAnimationFrame(frame); } }
  function push(o) { P.push(o); if (P.length > MAXP) P.splice(0, P.length - MAXP); }
  function hot(e) { if (e) { e.classList.remove('hot'); e.getBoundingClientRect(); e.classList.add('hot'); } }
  function fire(x, w) {   // one real mempool tx (w > 1: one pulse stands for w real tx, see PULSE_MAX_PER_S)
    var id = x ? x.id : null; w = w > 1 ? w : 1;
    SEEN += w; FIRED += w; DIRTY = true; poolAdd(id, w);
    if (window.KallubiFX) window.KallubiFX.tx(w, x);
    if (x && x.size != null) addChip(x);   // ticker: only tx with known size (node: the sampled ones)
    if (RM.matches || !G.w || !HUBP) { hot(hubEl); return; }
    var r = pickRoute(id), now = performance.now(), d = 1100 + h32(id, 24) % 700;
    if (r) { push({ k: 1, t0: now, d: d, a: r.p, b: HUBP }); hot(ccEls[r.cc]); push({ k: 0, t0: now + d * 0.92, d: 1500, a: HUBP }); }
    else push({ k: 0, t0: now, d: 1700, a: HUBP });
    kick();
  }
  function banner(h, n, sz) {
    setText('bbK', t('newBlock')); setText('bbH', '#' + nf(h)); setText('bbN', n != null ? '\u00b7 ' + t('txs', { n: nf(n) }) : ''); setText('bbS', sz != null ? '\u00b7 ' + fmtBytes(sz) : '');
    var b = $('blockBanner'); b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
    clearTimeout(banner.tm); banner.tm = setTimeout(function () { b.classList.remove('show'); }, 7000);
  }
  function fmtBytes(b) { return b >= 1e9 ? nf(b / 1e9, 2) + ' GB' : b >= 1e6 ? nf(b / 1e6, 1) + ' MB' : b >= 1e3 ? nf(b / 1e3, 0) + ' kB' : nf(b) + ' B'; }
  function blockFx(h, n, sz, src) {   // a new block: (measured source ->) shockwave from the hub + one particle per tx (visually capped at 300)
    banner(h, n, sz); flash('tileHeight'); flash('tileBlock'); hot(hubEl);
    mapEl.setAttribute('data-blk-src', src && GEO && GEO.cc[src] ? src : '');   // measured source country of the last block ('' = not measured); validated ISO code only
    if (RM.matches || !G.w || !HUBP) return;
    var now = performance.now(), c = HUBP, g = src && GEO && GEO.cc[src] ? GEO.cc[src] : null, lead = 0;
    if (g) { var sp = proj(g[0], g[1]); lead = 1200; push({ k: 5, t0: now, d: lead, a: sp, b: c }); push({ k: 3, t0: now, d: 1200, a: sp }); }
    push({ k: 2, t0: now + lead, d: 2600, a: c }); push({ k: 2, t0: now + lead + 380, d: 2800, a: c });
    NETC.forEach(function (p) { var dd = Math.sqrt((p.p.x - c.x) * (p.p.x - c.x) + (p.p.y - c.y) * (p.p.y - c.y)) / Math.max(G.w, G.h) * 2600 / 0.8; push({ k: 3, t0: now + lead + dd, d: 1500, a: p.p }); });
    var m = Math.min(300, n || 0);
    for (var q = 0; q < m; q++) { var ang = Math.random() * 6.2832, dist = (0.05 + 0.3 * Math.random()) * G.w;
      push({ k: 4, t0: now + lead + 250 + q / Math.max(1, m) * 3800 + Math.random() * 250, d: 1300 + Math.random() * 1100, a: c, vx: Math.cos(ang) * dist, vy: Math.sin(ang) * dist * 0.6 }); }
    kick();
  }
  // hero value: never below what was already shown today, never above the real total of the latest snapshot
  function heroNow() { var v = HB + FIRED; if (HT != null && v > HT) v = HT; if (v < HMAX) v = HMAX; HMAX = v; return v; }
  function ease(k) { return 1 - Math.pow(1 - k, 3); }
  function frame(now) {
    while (Q.length && Q[0].at <= now) { var qe = Q.shift(); fire(qe.x, qe.w); }
    if (DIRTY) { DIRTY = false; setText('seenVal', nf(SEEN)); if (HB != null) { SHOWN.heroVal = null; setText('heroVal', nf(heroNow())); } }
    if (fc && G.w) {
      fc.clearRect(0, 0, G.w, G.h); fc.globalCompositeOperation = 'lighter';
      var u = Math.max(2.2, G.cell * 0.9), keep = [], R = Math.max(G.w, G.h) * 0.8;
      for (var n = 0; n < P.length; n++) {
        var p = P[n], k = (now - p.t0) / p.d;
        if (k >= 1) continue; keep.push(p); if (k < 0) continue;
        var e = ease(k), al = 1 - k;
        if (p.k === 0) {            // tx ring at its region
          fc.strokeStyle = 'rgba(255,215,110,' + (al * 0.9).toFixed(3) + ')'; fc.lineWidth = 1.6;
          fc.beginPath(); fc.arc(p.a.x, p.a.y, u * (0.5 + 5 * e), 0, 6.2832); fc.stroke();
          if (k < 0.25) { fc.fillStyle = 'rgba(255,240,200,' + ((0.25 - k) * 3).toFixed(3) + ')'; fc.beginPath(); fc.arc(p.a.x, p.a.y, u * 0.9, 0, 6.2832); fc.fill(); }
        } else if (p.k === 1) {     // short light trail along the arc to a 2nd region
          var kk = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2, prev = arcPt(p.a, p.b, Math.max(0, kk - 0.16)), hd;
          fc.lineCap = 'round';
          for (var s = 1; s <= 4; s++) { hd = arcPt(p.a, p.b, Math.max(0, kk - 0.16 + 0.04 * s)); fc.strokeStyle = 'rgba(255,215,110,' + (0.16 * s * Math.min(1, al * 2.2)).toFixed(3) + ')'; fc.lineWidth = 0.6 + 0.45 * s; fc.beginPath(); fc.moveTo(prev.x, prev.y); fc.lineTo(hd.x, hd.y); fc.stroke(); prev = hd; }
          fc.fillStyle = 'rgba(255,246,216,' + Math.min(1, al * 2).toFixed(3) + ')'; fc.beginPath(); fc.arc(hd.x, hd.y, 1.8, 0, 6.2832); fc.fill();
        } else if (p.k === 5) {     // the new block flying in from the country of the peer that delivered it (measured)
          var k5 = 1 - Math.pow(1 - k, 2.2), pv = arcPt(p.a, p.b, Math.max(0, k5 - 0.2)), hd5; fc.lineCap = 'round';
          for (var s5 = 1; s5 <= 6; s5++) { hd5 = arcPt(p.a, p.b, Math.max(0, k5 - 0.2 + 0.0333 * s5)); fc.strokeStyle = 'rgba(255,224,138,' + (0.14 * s5).toFixed(3) + ')'; fc.lineWidth = 1 + 0.9 * s5; fc.beginPath(); fc.moveTo(pv.x, pv.y); fc.lineTo(hd5.x, hd5.y); fc.stroke(); pv = hd5; }
          var g5 = fc.createRadialGradient(hd5.x, hd5.y, 0, hd5.x, hd5.y, u * 4); g5.addColorStop(0, 'rgba(255,248,225,1)'); g5.addColorStop(1, 'rgba(255,214,110,0)'); fc.fillStyle = g5; fc.beginPath(); fc.arc(hd5.x, hd5.y, u * 4, 0, 6.2832); fc.fill();
        } else if (p.k === 2) {     // block shockwave across the map
          var r = 8 + e * R; fc.lineWidth = 2 + 10 * al;
          fc.strokeStyle = 'rgba(255,205,90,' + (al * 0.75).toFixed(3) + ')'; fc.beginPath(); fc.arc(p.a.x, p.a.y, r, 0, 6.2832); fc.stroke();
          fc.strokeStyle = 'rgba(255,245,215,' + (al * 0.5).toFixed(3) + ')'; fc.lineWidth = 1.5; fc.beginPath(); fc.arc(p.a.x, p.a.y, Math.max(1, r - 10), 0, 6.2832); fc.stroke();
        } else if (p.k === 3) {     // region flash
          var g = fc.createRadialGradient(p.a.x, p.a.y, 0, p.a.x, p.a.y, u * (2 + 9 * e)); g.addColorStop(0, 'rgba(255,225,140,' + (al * 0.8).toFixed(3) + ')'); g.addColorStop(1, 'rgba(240,193,75,0)');
          fc.fillStyle = g; fc.beginPath(); fc.arc(p.a.x, p.a.y, u * (2 + 9 * e), 0, 6.2832); fc.fill();
        } else {                    // block tx particle streaming out
          var x = p.a.x + p.vx * e, y = p.a.y + p.vy * e, e0 = ease(Math.max(0, k - 0.07));
          fc.strokeStyle = 'rgba(255,215,110,' + (al * 0.55).toFixed(3) + ')'; fc.lineWidth = 1.2; fc.beginPath(); fc.moveTo(p.a.x + p.vx * e0, p.a.y + p.vy * e0); fc.lineTo(x, y); fc.stroke();
          fc.fillStyle = 'rgba(255,240,200,' + al.toFixed(3) + ')'; fc.fillRect(x - 1.1, y - 1.1, 2.2, 2.2);
        }
      }
      P = keep; fc.globalCompositeOperation = 'source-over';
    }
    if (P.length || Q.length) requestAnimationFrame(frame); else { running = false; if (fc) fc.clearRect(0, 0, G.w, G.h); }
  }

  /* ---------- tiles ---------- */
  var SNAP = null, SNAP_AT = 0, SHOWN = {}, RM = window.matchMedia('(prefers-reduced-motion: reduce)');
  // smooth counter: eases from the shown value to the new REAL value (requestAnimationFrame, ~60 fps)
  function tween(id, to, dec, dur) {
    var e = $(id); if (!e) return;
    var cur = SHOWN[id], from = cur ? cur.v : null, tok = {};
    if (from == null || from === to || document.hidden || RM.matches) { SHOWN[id] = { v: to, tok: tok }; e.textContent = nf(to, dec); return; }
    SHOWN[id] = { v: to, tok: tok, from: from };
    var t0 = performance.now(); dur = dur || 1400;
    (function step(now) {
      if (SHOWN[id].tok !== tok) return;
      var k = Math.min(1, (now - t0) / dur), v = from + (to - from) * (1 - Math.pow(1 - k, 3));
      e.textContent = nf(k < 1 ? (dec ? v : Math.round(v)) : to, dec);
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }
  function flash(id) { var e = $(id); if (!e) return; e.classList.remove('flash'); void e.offsetWidth; e.classList.add('flash'); }
  function render(j, animate) {
    // hero: today's total only when every block since 00:00 UTC is counted; otherwise honestly "last N blocks"
    var td = j.today || {};
    if (td.complete) {
      setText('heroLbl', t('today'));
      var mp = j.mempool && j.mempool.tx != null ? j.mempool.tx : 0;
      // honest live counter: real total now = confirmed today + unconfirmed. The new tx of this snapshot are replayed over the
      // next interval, so the counter starts (total - new) and reaches the real total when the replay ends.
      var pend = animate ? Math.max(0, j.new_count || 0) : 0, target = td.live != null ? td.live : td.tx + mp;
      if (td.since !== HDAY) { HDAY = td.since; HMAX = 0; }   // new UTC day: the count starts again
      while (Q.length) { var lq = Q.shift(); fire(lq.x, lq.w); }   // pulses left from the last cycle are already in `target`
      HB = target - pend; HT = target; FIRED = 0; SHOWN.heroVal = null; setText('heroVal', nf(heroNow()));
      setText('heroSub', t('todaySub', { b: blocksTxt(td.blocks, true), m: nf(mp) }));
    } else if (td.blocks > 0) {
      setText('heroLbl', t('lastN', { b: blocksTxt(td.blocks, true) }));
      tween('heroVal', td.tx, 0, 1800);
      setText('heroSub', t('counting')); HB = null;
    } else { HB = null; setText('heroLbl', t('today')); SHOWN.heroVal = null; setText('heroVal', '\u2013'); setText('heroSub', t('counting')); }
    // tx/s
    var w = j.window || {};
    $('tileTps').classList.toggle('lw-hidden', w.tps == null);
    if (w.tps != null) { tween('tpsVal', w.tps, w.tps < 10 ? 2 : 1); setText('tpsSub', t('tpsSub', { n: w.blocks })); }
    var pk = w.peak;
    setText('tpsPeak', pk && pk.tps != null && pk.height != null ? t('peak', { v: nf(pk.tps, pk.tps < 10 ? 2 : pk.tps < 1000 ? 1 : 0), h: nf(pk.height) }) : '');
    // fee (only when the block stats were available)
    var f = j.fee;
    if (f && !(f.median_sats > 0) && !(f.avg_sats > 0)) f = null;   // 0/0 = coinbase-only block (no fee data), not "0 sats"
    if (!f && j.fee_pending) { $('tileFee').classList.remove('lw-hidden'); setText('feeLbl', t('fee')); SHOWN.feeVal = null; setText('feeVal', '\u2013'); setText('feeSub', t('feeWait')); $('tileFee').removeAttribute('title'); }
    if (!j.fee_pending || f) $('tileFee').classList.toggle('lw-hidden', !f);
    if (f) {
      // median = typical tx (the average is pulled up by a few very large data tx)
      var big = f.median_sats != null ? f.median_sats : f.avg_sats, cents = f.median_sats != null ? f.median_usd_cents : f.avg_usd_cents;
      setText('feeLbl', t(f.median_sats != null ? 'fee' : 'feeAvg'));
      tween('feeVal', big);
      var parts = [];
      if (cents != null) parts.push(t('feeC', { c: cents >= 0.01 ? nf(cents, 2) : new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en-US', { maximumSignificantDigits: 2 }).format(cents) }));
      if (f.median_sats != null && f.avg_sats != null) parts.push(t('avg', { m: nf(f.avg_sats) }));
      if (f.recent_n) parts = [t('feeRecent', { n: nf(f.recent_n) })];
      else if (j.tip && j.tip.height != null && f.height !== j.tip.height) parts.push(t('feeFrom', { h: nf(f.height) }));
      setText('feeSub', parts.join(' \u00b7 '));
      if (f.recent_n) $('tileFee').removeAttribute('title'); else $('tileFee').setAttribute('title', t('inBlock', { h: nf(f.height) }));
    }
    // height + last block
    var tip = j.tip || {};
    // c17n2 block moment: new block(s) -> exactly ONE moment for the newest block; missed blocks (tab in background,
    // several blocks in one update) are only counted ("+N more"), never replayed one by one
    var isNewBlock = SNAP && SNAP.tip && tip.height > SNAP.tip.height && animate;
    BM = { height: tip.height, tx: tip.tx, size: tip.size, time: tip.time, gap: j.tip_gap_s != null ? j.tip_gap_s : null,
      more: isNewBlock ? Math.max(0, tip.height - SNAP.tip.height - 1) : (BM && BM.height === tip.height ? BM.more : 0) };
    renderBlockBox();
    setNet(j.net || null);   // c17s3: only measured peer data (none on the backup source)
    if (window.KallubiFX) window.KallubiFX.snapshot(j, { animate: animate, newBlock: !!isNewBlock, more: BM.more, tps: SRC.mode === 'node' ? LIVE_TPS : (j.window && j.window.tps != null ? j.window.tps : null) });
    if (isNewBlock) { var nb = j.net && j.net.blocks ? j.net.blocks.filter(function (b) { return b.height === tip.height; })[0] : null; blockFx(tip.height, tip.tx, tip.size, nb && nb.src !== '??' ? nb.src : null); poolFall(j.mempool && j.mempool.tx != null ? Math.max(0, j.mempool.tx - (j.new_count || 0)) : null); }
    else if (!animate && j !== SNAP && j.mempool && j.mempool.tx != null) poolSeed(j.mempool.tx);   // first data / source switch: pool = current mempool
    if (tip.height != null) tween('heightVal', tip.height, 0, 900); else setText('heightVal', '\u2013');
    var bs = bytes(tip.size); setText('blockVal', bs ? bs.v : '\u2013'); setText('blockUnit', bs ? bs.u : '');
    setText('blockSub', tip.tx != null ? t('txs', { n: nf(tip.tx) }) : '');
    tick(); renderStreamStats();
    // sparkline
    var sp = j.spark || {}; $('sparkCard').classList.toggle('lw-hidden', !(sp.tx && sp.tx.length > 2));
    if (sp.tx && sp.tx.length > 2) {
      setText('sparkLbl', t('spark', { n: sp.tx.length }));
      setText('sparkFrom', '#' + nf(sp.heights[0])); setText('sparkMax', t('max', { n: nf(Math.max.apply(null, sp.tx)) })); setText('sparkTo', '#' + nf(sp.heights[sp.heights.length - 1]));
      drawSpark(sp.tx);
    }
  }
  function tick() {   // "x min ago" from the block time (miner timestamp)
    if (!SNAP || !SNAP.tip || SNAP.tip.time == null) { setText('heightSub', ''); return; }
    setText('heightSub', ago(Date.now() / 1000 - SNAP.tip.time));
    if (BM && BM.time != null) setText('bmFound', t('bmFound', { t: ago(Date.now() / 1000 - BM.time) }));
  }
  function drawSpark(vals) {
    var box = $('spark'), w = box.clientWidth || 300, h = box.clientHeight || 90; if (!w || !h) return;
    var max = Math.max.apply(null, vals) || 1, n = vals.length, pad = 6;
    var pts = vals.map(function (v, i) { return [pad + i * (w - 2 * pad) / (n - 1), pad + (h - 2 * pad) * (1 - v / max)]; });
    var d = '';   // smooth curve (Catmull-Rom -> Bezier)
    for (var i = 0; i < n; i++) {
      var p = pts[i];
      if (!i) { d = 'M' + p[0].toFixed(1) + ' ' + p[1].toFixed(1); continue; }
      var p0 = pts[i - 2] || pts[i - 1], p1 = pts[i - 1], p3 = pts[i + 1] || p;
      var c1 = [p1[0] + (p[0] - p0[0]) / 6, p1[1] + (p[1] - p0[1]) / 6], c2 = [p[0] - (p3[0] - p1[0]) / 6, p[1] - (p3[1] - p1[1]) / 6];
      c1[1] = Math.min(h - pad, Math.max(pad, c1[1])); c2[1] = Math.min(h - pad, Math.max(pad, c2[1]));
      d += ' C' + c1[0].toFixed(1) + ' ' + c1[1].toFixed(1) + ' ' + c2[0].toFixed(1) + ' ' + c2[1].toFixed(1) + ' ' + p[0].toFixed(1) + ' ' + p[1].toFixed(1);
    }
    while (box.firstChild) box.removeChild(box.firstChild);
    var s = el('svg', { viewBox: '0 0 ' + w + ' ' + h, preserveAspectRatio: 'none', 'aria-hidden': 'true' }, box);
    var defs = el('defs', {}, s), g = el('linearGradient', { id: 'lwSpGrad', x1: '0', y1: '0', x2: '0', y2: '1' }, defs);
    el('stop', { offset: '0', 'stop-color': '#f0c14b', 'stop-opacity': '0.38' }, g); el('stop', { offset: '1', 'stop-color': '#f0c14b', 'stop-opacity': '0' }, g);
    for (var k = 1; k < 4; k++) el('line', { x1: 0, x2: w, y1: (h * k / 4).toFixed(1), y2: (h * k / 4).toFixed(1), class: 'sp-grid' }, s);
    el('path', { d: d + ' L' + pts[n - 1][0].toFixed(1) + ' ' + h + ' L' + pts[0][0].toFixed(1) + ' ' + h + ' Z', class: 'sp-area' }, s);
    el('path', { d: d, class: 'sp-line' }, s);
    el('circle', { cx: pts[n - 1][0], cy: pts[n - 1][1], r: 4.5, class: 'sp-end' }, s);
  }

  /* ---------- ticker ---------- */
  var CHIPS = [], KNOWN = {}, KNOWN_N = 0, MAXCHIPS = 12;
  function chipEl(x, isNew) {
    var a = document.createElement('a');
    a.className = 'lw-chip' + (isNew ? ' in' : '');
    a.href = txHref(x.id);
    a.title = t('txTitle', { id: x.id });
    var s1 = document.createElement('span'); s1.className = 'id'; s1.textContent = shortId(x.id); a.appendChild(s1);
    var b = bytes(x.size), s2 = document.createElement('span'); s2.textContent = b ? b.v + ' ' + b.u : ''; a.appendChild(s2);
    var s3 = document.createElement('span'); s3.textContent = x.fee != null ? nf(x.fee) + ' ' + t('satsFee') : ''; a.appendChild(s3);
    return a;
  }
  function renderChipsFromState() {
    var box = $('chips'); while (box.firstChild) box.removeChild(box.firstChild);
    if (!CHIPS.length) { var e = document.createElement('span'); e.className = 'lw-empty'; e.textContent = t('waiting'); box.appendChild(e); return; }
    CHIPS.forEach(function (x) { box.appendChild(chipEl(x, false)); });
  }
  function addChip(x) {
    CHIPS = [x].concat(CHIPS.filter(function (c) { return c.id !== x.id; })).slice(0, MAXCHIPS);
    var box = $('chips'), em = box.querySelector('.lw-empty'); if (em) box.removeChild(em);
    var c = chipEl(x, true); box.insertBefore(c, box.firstChild);
    if (!RM.matches && getComputedStyle(box).display === 'flex') {     // desktop strip: slide right by one chip (GPU transform)
      var dx = c.getBoundingClientRect().width + 12;
      box.classList.remove('slide'); box.style.setProperty('transform', 'translate3d(' + (-dx) + 'px,0,0)');
      void box.offsetWidth; box.classList.add('slide'); box.style.setProperty('transform', 'translate3d(0,0,0)');
    }
    while (box.children.length > MAXCHIPS + 2) box.removeChild(box.lastChild);
  }

  /* ---------- pulses spread over the refresh interval ---------- */
  // c15-4: at most PULSE_MAX_PER_S pulses per second. Up to that every tx gets its own pulse; above it the tx WITHOUT
  // details are grouped: `extra` pulses of weight w (+1 for the first `rem`), so the sum of all weights == total (exact).
  var PULSE_MAX_PER_S = 40;
  function pulsePlan(total, nFresh, spanMs) {
    var max = Math.max(nFresh + 1, Math.floor(PULSE_MAX_PER_S * spanMs / 1000)), rest = Math.max(0, total - nFresh);
    if (total <= max) return { extra: rest, w: 1, rem: 0, per: 1 };
    var extra = max - nFresh, w = Math.floor(rest / extra);
    return { extra: extra, w: w, rem: rest - w * extra, per: Math.round(total / max) };
  }
  function showPulseNote(per) {
    var e = $('pulseNote'); if (!e) return;
    PER = per > 1 ? per : 1;
    e.classList.toggle('lw-hidden', PER <= 1);
    setText('pulseNote', PER > 1 ? t('pulseNote', { n: nf(PER) }) : '');
  }
  var PER = 1;
  function clearPulses() { while (Q.length) { var e = Q.shift(), ew = e.w > 1 ? e.w : 1; SEEN += ew; FIRED += ew; if (e.x) addChip(e.x); } P = []; if (fc && G.w) fc.clearRect(0, 0, G.w, G.h); setText('seenVal', nf(SEEN)); if (HB != null) setText('heroVal', nf(heroNow())); }
  function schedule(j, first) {
    var rec = (j.recent || []).filter(function (x) { return typeof x.id === 'string' && /^[0-9a-f]{64}$/.test(x.id); });
    if (first) {   // first load: show the list, no pulses (they were not "just seen")
      CHIPS = rec.slice(0, MAXCHIPS); rec.forEach(function (x) { KNOWN[x.id] = 1; }); renderChipsFromState(); return;
    }
    if (KNOWN_N > 50000) { KNOWN = {}; KNOWN_N = 0; }
    var fresh = rec.filter(function (x) { return !KNOWN[x.id] && x.seen; }).reverse();   // oldest first
    KNOWN_N += fresh.length;
    fresh.forEach(function (x) { KNOWN[x.id] = 1; });
    var total = Math.max(fresh.length, Math.floor(Number(j.new_count) || 0));   // every new tx is counted (exact)
    var span = j.span_ms ? Math.min(10000, Math.max(1200, j.span_ms)) * 0.94   // node: ~2 s between updates
      : Math.min(40000, Math.max(4000, (j.interval_s || base) * 1000)) * 0.94;   // replay at the real arrival pace
    var plan = pulsePlan(total, fresh.length, span);
    var events = fresh.map(function (x) { return { x: x, w: 1 }; });
    for (var i = 0; i < plan.extra; i++) events.splice(Math.floor(Math.random() * (events.length + 1)), 0, { x: null, w: plan.w + (i < plan.rem ? 1 : 0) });
    showPulseNote(plan.per);
    var n = events.length;
    var t0 = performance.now(); while (Q.length) { var qe = Q.shift(); fire(qe.x, qe.w); }   // anything left from the last cycle fires now (counts stay exact)
    events.forEach(function (e, k) { Q.push({ at: t0 + Math.max(0, (k + 0.5) / n * span + (Math.random() - 0.5) * span / n * 0.6), x: e.x, w: e.w }); });
    if (Q.length) kick();
  }

  /* ---------- c17n2: mempool stream pool (canvas): one light tile per new tx, collected until the next block ---------- */
  var POOL = { cv: $('poolCv'), box: $('pool'), c: null, w: 0, h: 0, cell: 12, cols: 0, rows: 0, tiles: [], n: 0, fall: [], raf: 0 };
  function poolSize() {
    var b = POOL.box; if (!b || !POOL.cv) return;
    var w = b.clientWidth, h = b.clientHeight; if (!w || !h) return;
    var dpr = Math.min(3, window.devicePixelRatio || 1);
    POOL.w = w; POOL.h = h; POOL.cv.width = Math.round(w * dpr); POOL.cv.height = Math.round(h * dpr);
    POOL.c = POOL.cv.getContext('2d'); POOL.c.setTransform(dpr, 0, 0, dpr, 0, 0);
    POOL.cell = w < 500 ? 10 : 12; POOL.cols = Math.max(4, Math.floor((w - 8) / POOL.cell)); POOL.rows = Math.max(3, Math.floor((h - 8) / POOL.cell));
    POOL.tiles.forEach(function (tl, i) { poolPlace(tl, i); });
    if (POOL.seedLater != null) { var sl = POOL.seedLater; POOL.seedLater = null; poolSeed(sl); }
    poolKick();
  }
  function poolPlace(tl, i) {   // column-major: the pool fills from left to right like a growing bar
    var cap = POOL.cols * POOL.rows, k = i % cap, col = Math.floor(k / POOL.rows), row = k % POOL.rows;
    tl.x = 4 + col * POOL.cell + POOL.cell / 2; tl.y = 4 + row * POOL.cell + POOL.cell / 2;
  }
  function poolAdd(id, w) {
    if (!POOL.c) return;
    var cap = POOL.cols * POOL.rows;
    if (POOL.tiles.length >= cap) { POOL.tiles.shift(); POOL.tiles.forEach(function (tl, i) { poolPlace(tl, i); }); }
    var tl = { t0: performance.now(), w: w > 1 ? w : 1, s: id ? 0.62 + (parseInt(id.slice(8, 10), 16) % 5) * 0.06 : 0.72 };
    POOL.tiles.push(tl); poolPlace(tl, POOL.tiles.length - 1); POOL.n += tl.w;
    if (POOL.n === tl.w) setText('poolEmpty', '');
    if (POOL.tiles.length >= cap) poolNote();
    poolKick();
  }
  function poolSeed(n) {   // the pool starts with the tx already waiting in the mempool (static, no glow; capped to the grid)
    if (!POOL.c) { POOL.seedLater = n; return; }
    var cap = POOL.cols * POOL.rows, k = Math.max(0, Math.min(cap, Math.floor(n || 0)));
    POOL.tiles = []; POOL.n = 0;
    for (var i = 0; i < k; i++) { var tl = { t0: -1e9, w: 1, s: 0.62 + (i * 7 % 5) * 0.06 }; POOL.tiles.push(tl); poolPlace(tl, i); }
    POOL.n = k; setText('poolEmpty', k ? '' : t('waiting')); poolNote(); poolKick();
  }
  function poolNote() { var cap = POOL.cols * POOL.rows; setText('streamNote', t('streamNote') + (POOL.tiles.length >= cap && cap ? ' \u00b7 ' + t('streamCap', { n: nf(cap) }) : '')); }
  function poolFall(after) {   // block moment: every collected tile falls into the block (max. 400 animated, the rest fade)
    if (!POOL.c) return;
    var bb = $('blockBox'), pr = POOL.box.getBoundingClientRect(), r = bb ? bb.getBoundingClientRect() : null;
    var tx = r ? r.left + r.width / 2 - pr.left : POOL.w + 40, ty = r ? r.top + r.height / 2 - pr.top : POOL.h / 2;
    var now = performance.now(), list = POOL.tiles.slice(-400), m = list.length;
    POOL.tiles = []; POOL.n = 0;   // 'waiting' text only via poolSeed, after the fall
    if (RM.matches || document.hidden) { POOL.fall = []; poolDraw(now); hitBlock(); if (after != null) poolSeed(after); return; }
    POOL.fall = list.map(function (tl, i) { return { x0: tl.x, y0: tl.y, x1: tx + (Math.random() - 0.5) * 18, y1: ty + (Math.random() - 0.5) * 18, t0: now + (m > 1 ? (1 - i / (m - 1)) * 420 : 0) + Math.random() * 120, d: 760 + Math.random() * 220, s: tl.s }; });
    clearTimeout(poolFall.tm); poolFall.tm = setTimeout(function () { hitBlock(); if (after != null) poolSeed(after); }, 1250);
    poolKick();
  }
  function hitBlock() { var bb = $('blockBox'); if (!bb) return; bb.classList.remove('hit'); void bb.offsetWidth; bb.classList.add('hit'); }
  function poolKick() { if (!POOL.raf && POOL.c) POOL.raf = requestAnimationFrame(poolFrame); }
  function poolFrame(now) { POOL.raf = 0; if (poolDraw(now)) poolKick(); }
  function poolDraw(now) {
    var c = POOL.c; if (!c) return false;
    c.clearRect(0, 0, POOL.w, POOL.h);
    var busy = false, cs = POOL.cell, rm = RM.matches;
    for (var i = 0; i < POOL.tiles.length; i++) {
      var tl = POOL.tiles[i], age = now - tl.t0, k = rm ? 1 : Math.min(1, age / 700), glow = rm ? 0 : Math.max(0, 1 - age / 1600);
      if (k < 1 || glow > 0) busy = true;
      var sz = cs * tl.s * (0.6 + 0.4 * k);
      if (glow > 0) { c.fillStyle = 'rgba(255,215,110,' + (0.28 * glow).toFixed(3) + ')'; c.beginPath(); c.arc(tl.x, tl.y, sz * 1.3, 0, 6.2832); c.fill(); }
      c.fillStyle = tl.w > 1 ? 'rgba(255,224,138,' + (0.5 + 0.45 * k).toFixed(3) + ')' : 'rgba(240,193,75,' + (0.35 + 0.3 * k + 0.35 * glow).toFixed(3) + ')';
      c.fillRect(tl.x - sz / 2, tl.y - sz / 2, sz, sz);
    }
    var keep = [];
    for (var q = 0; q < POOL.fall.length; q++) {
      var f = POOL.fall[q], kf = (now - f.t0) / f.d;
      if (kf >= 1) continue; keep.push(f); busy = true; if (kf < 0) kf = 0;
      var e = kf * kf, x = f.x0 + (f.x1 - f.x0) * e, y = f.y0 + (f.y1 - f.y0) * e - Math.sin(kf * Math.PI) * 26, s2 = cs * f.s * (1 - 0.55 * kf);
      c.fillStyle = 'rgba(255,224,138,' + (0.9 - 0.5 * kf).toFixed(3) + ')'; c.fillRect(x - s2 / 2, y - s2 / 2, s2, s2);
    }
    POOL.fall = keep;
    return busy;
  }
  /* ---------- c17n2: latest block panel, stream stats, proof badge ---------- */
  var BM = null, LIVE_TPS = null, MP_TX = null;
  function renderBlockBox() {
    if (!BM) { setText('bmH', '\u2013'); setText('bmTx', ''); setText('bmGap', ''); setText('bmMore', ''); return; }
    setText('bmH', '#' + nf(BM.height));
    var bs = bytes(BM.size), parts = [];
    if (BM.tx != null) parts.push(t('bmTx', { n: nf(BM.tx) })); if (bs) parts.push(bs.v + ' ' + bs.u);
    setText('bmTx', parts.join(' \u00b7 '));
    setText('bmGap', BM.gap != null ? t('bmGap', { t: dur(BM.gap) }) : '');
    setText('bmMore', BM.more > 0 ? (BM.more === 1 ? t('bmMore1') : t('bmMoreN', { n: nf(BM.more) })) : '');
    if (BM.time != null) setText('bmFound', t('bmFound', { t: ago(Date.now() / 1000 - BM.time) }));
  }
  function renderStreamStats() {
    setText('liveTpsVal', LIVE_TPS != null ? nf(LIVE_TPS, LIVE_TPS < 10 ? 2 : 1) : '\u2013');
    setText('mpTxt', MP_TX != null ? t('mempool', { n: nf(MP_TX) }) : '');
  }
  var SRC = { mode: 'connecting', fails: 0, probeFails: 0, probeTimer: null, probePending: false, lastSeq: null, lastAt: 0, ms: [], gen: 0, genAt: 0, fresh: true, prev: null, busy: false };
  function medianMs() { if (!SRC.ms.length) return null; var a = SRC.ms.slice().sort(function (x, y) { return x - y; }); return a[Math.floor(a.length / 2)]; }
  function renderProof() {
    var e = $('proof'); if (!e) return;
    e.setAttribute('data-src', SRC.mode);
    var h = SNAP && SNAP.tip && SNAP.tip.height != null ? t('proofBlock', { h: nf(SNAP.tip.height) }) : '';
    if (SRC.mode === 'node') {
      var nd = SNAP && SNAP.node, ms = medianMs();
      setText('proofSrc', t('proofNode')); setText('proofH', h);
      setText('proofSync', nd ? (nd.synced ? t('proofSynced') : t('proofSyncing', { p: nf(Math.floor((nd.vp != null ? nd.vp : nd.blocks / Math.max(1, nd.headers)) * 1000) / 10, 1) })) : '');
      setText('proofMs', ms != null ? t('proofMs', { n: nf(ms) }) : '');
      e.setAttribute('title', t('proofTitleNode'));
    } else if (SRC.mode === 'backup') {
      setText('proofSrc', t('proofBackup')); setText('proofH', h); setText('proofSync', t('proofEvery', { n: base })); setText('proofMs', '');
      e.setAttribute('title', t('proofTitleBackup', { n: base }));
    } else { setText('proofSrc', t('proofConn')); setText('proofH', ''); setText('proofSync', ''); setText('proofMs', ''); e.removeAttribute('title'); }
  }
  /* node snapshot (already validated by live-node.js) -> the snapshot shape render()/schedule() know */
  function adaptNode(s, first) {
    var b = s.blocks, tip = b[0], n = b.length, now = performance.now();
    var win = null, peak = null;
    if (n >= 3 && tip.time > b[n - 1].time) { var sum = 0; for (var i = 0; i < n - 1; i++) sum += b[i].tx; win = Math.round(sum / (tip.time - b[n - 1].time) * 100) / 100; }
    for (i = 0; i < n - 1; i++) { var dt = Math.max(60, b[i].time - b[i + 1].time), v = Math.round(b[i].tx / dt * 100) / 100; if (!peak || v > peak.tps) peak = { tps: v, height: b[i].height }; }
    var sp = b.slice().reverse();
    var smap = {}; s.sample.forEach(function (x) { smap[x.id] = x; });
    var total = 0, fresh = [], gap = SRC.lastAt ? now - SRC.lastAt : 0;
    var cont = !first && SRC.lastSeq != null && s.stream.warm && s.stream.seq >= SRC.lastSeq && gap < 20000;
    if (cont) {
      total = s.stream.seq - SRC.lastSeq;
      var k = Math.min(total, s.stream.ids.length), cap = Math.max(4, Math.floor(PULSE_MAX_PER_S * Math.max(1.2, gap / 1000) * 0.9));
      fresh = s.stream.ids.slice(s.stream.ids.length - Math.min(k, cap));
    } else if (SRC.lastSeq != null && s.stream.seq > SRC.lastSeq && gap >= 20000) { SEEN += s.stream.seq - SRC.lastSeq; setText('seenVal', nf(SEEN)); }   // back from the background: count, don't replay
    SRC.lastSeq = s.stream.warm ? s.stream.seq : null;
    var recent;
    if (first) recent = s.sample.map(function (x) { return { id: x.id, size: x.size, fee: x.fee }; });
    else recent = fresh.slice().reverse().map(function (id) { var d = smap[id]; return d ? { id: id, size: d.size, fee: d.fee, seen: 1 } : { id: id, seen: 1 }; });
    var td = s.today;
    LIVE_TPS = s.rate.tps; MP_TX = s.mempool.tx;
    return { ok: true, generated: s.generated_ms, node: s.node,
      tip: { height: tip.height, time: tip.time, tx: tip.tx, size: tip.size }, tip_gap_s: n > 1 ? Math.max(0, tip.time - b[1].time) : null,
      fee_pending: !s.fee, fee: s.fee ? { height: tip.height, median_sats: s.fee.median_sats, avg_sats: null, median_usd_cents: null, avg_usd_cents: null, recent_n: s.fee.n } : null,
      today: { complete: td.complete, tx: td.tx, blocks: td.blocks, since: td.since, live: td.complete ? td.tx + s.mempool.tx : null },
      window: win != null ? { blocks: n, tps: win, peak: peak } : {},
      spark: { heights: sp.map(function (x) { return x.height; }), tx: sp.map(function (x) { return x.tx; }) },
      mempool: { tx: s.mempool.tx, bytes: s.mempool.bytes },
      recent: recent, new_count: total, span_ms: gap || 2000,
      blocks: b, value: s.value, net: s.net, precise: { mempoolBytes: s.mempool.bytes, fee: s.fee, tps: s.rate.tps, tpsWindow: s.rate.window_s, generated: s.generated_ms } };   // c17s3: whale data + measured network data (null on a stage-2 node)
  }
  /* ---------- status + polling ---------- */
  var NODE_URL = 'https://node.kallubi-bsv-explorer.de/v1/bsv/main/live', NODE_TIMEOUT = 3500, NODE_STALE_MS = 20000;
  var QUICK = false, STATUS = 'connecting', base = 15, fails = 0, timer = null, lastInput = Date.now(), lastPoll = 0, saver = false;
  var SAVER_AFTER = 60 * 60 * 1000, SAVER_S = 60;
  function setStatus(s) { STATUS = s; $('pill').setAttribute('data-state', s); setText('pillTxt', t(s)); }
  function nodeSecs() { return Math.max(1.5, Math.min(10, (SRC.refreshMs || 2000) / 1000)); }
  function setRefreshTxt() { setText('refreshTxt', saver ? t('saver', { n: SAVER_S }) : SRC.mode === 'node' ? t('refreshLive', { n: nf(nodeSecs(), nodeSecs() % 1 ? 1 : 0) }) : t('refresh', { n: base })); }
  function next(sec) { clearTimeout(timer); timer = setTimeout(poll, Math.max(1, sec) * 1000); }
  function interval() { saver = Date.now() - lastInput > SAVER_AFTER; setRefreshTxt(); return saver ? SAVER_S : base; }
  function offlineStatus(){setStatus('paused');setText('pillTxt',lang==='de'?'Vorschau ohne Live-Daten':'Preview without live data');setText('seenVal','—');setText('refreshTxt',lang==='de'?'Offline-Dateivorschau':'Offline file preview');setText('heroSub',lang==='de'?'Live-Daten sind in dieser Vorschau deaktiviert.':'Live data is disabled in this preview.')}
  function fetchNode() {   // resolves { s, ms } with a VALIDATED snapshot, rejects on anything else
    var ac = typeof AbortController === 'function' ? new AbortController() : null, t0 = performance.now();
    var tm = setTimeout(function () { if (ac) ac.abort(); }, NODE_TIMEOUT);
    var slow = new Promise(function (_, rej) { setTimeout(function () { rej(new Error('timeout')); }, NODE_TIMEOUT + 200); });
    var req = fetch(NODE_URL, { headers: { Accept: 'application/json' }, credentials: 'omit', cache: 'no-store', mode: 'cors', redirect: 'error', signal: ac ? ac.signal : undefined }).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      if (!/^application\/json/i.test(r.headers.get('Content-Type') || '')) throw new Error('type');
      return r.text();
    }).then(function (txt) {
      if (txt.length > 262144) throw new Error('size');
      var s = window.KallubiLiveNode ? window.KallubiLiveNode.parse(JSON.parse(txt)) : null;
      if (!s) throw new Error('invalid');
      var ms = Math.round(performance.now() - t0);
      if (s.generated_ms !== SRC.gen) { SRC.gen = s.generated_ms; SRC.genAt = Date.now(); }
      else if (Date.now() - SRC.genAt > NODE_STALE_MS) throw new Error('stale');   // frozen snapshot = node stuck
      return { s: s, ms: ms };
    });
    return Promise.race([req, slow]).then(function (o) { clearTimeout(tm); return o; }, function (e) { clearTimeout(tm); throw e; });
  }
  function useNode(o) {
    var switching = SRC.mode !== 'node';
    if (switching) { SRC.mode = 'node'; SRC.fresh = true; SRC.lastSeq = null; clearTimeout(SRC.probeTimer); SRC.probeTimer = null; SRC.probeFails = 0; }
    SRC.fails = 0; SRC.refreshMs = o.s.refresh_ms;
    SRC.ms.push(o.ms); if (SRC.ms.length > 5) SRC.ms.shift();
    var first = !SNAP || SRC.fresh, j = adaptNode(o.s, first);
    SRC.lastAt = performance.now(); SRC.fresh = false;
    render(j, !first); schedule(j, first); SNAP = j; SNAP_AT = Date.now();
    fails = 0; setStatus('live'); renderProof(); setRefreshTxt();
  }
  function pollNode() {
    fetchNode().then(function (o) {
      if (SRC.mode === 'backup') return;   // a late answer after the switch: ignore
      useNode(o); next(saver ? SAVER_S : nodeSecs());
    }).catch(function (e) {
      if (window.KALLUBI_DEBUG && window.console) console.error('live node:', e && e.stack || e);   // tests only (off unless set)
      SRC.fails++;
      if (SRC.mode === 'node' && SRC.fails < 2) { next(2); return; }   // one quick retry before switching
      toBackup();
    });
  }
  function toBackup() {
    SRC.mode = 'backup'; SRC.fresh = true; SRC.lastSeq = null; SRC.ms = []; LIVE_TPS = null; renderStreamStats();
    renderProof(); setRefreshTxt(); scheduleProbe(); pollWorker();
  }
  function scheduleProbe() {
    clearTimeout(SRC.probeTimer);
    var d = Math.min(300, 20 * Math.pow(2, SRC.probeFails)) * (0.8 + Math.random() * 0.4);   // 20, 40, 80 ... 300 s
    SRC.probeTimer = setTimeout(probe, d * 1000);
  }
  function probe() {
    SRC.probeTimer = null;
    if (document.hidden) { SRC.probePending = true; return; }
    fetchNode().then(function (o) {
      if (SRC.mode !== 'backup') return;
      clearTimeout(timer); timer = null; useNode(o); next(nodeSecs());
    }).catch(function () { SRC.probeFails++; if (SRC.mode === 'backup') scheduleProbe(); });
  }
  function poll() {
    if(window.KALLUBI_OFFLINE){offlineStatus();return}
    clearTimeout(timer); timer = null;
    if (document.hidden) return;
    lastPoll = Date.now();
    if (SRC.mode === 'backup') { interval(); pollWorker(); } else { saver = Date.now() - lastInput > SAVER_AFTER; pollNode(); }
  }
  function pollWorker() {
    var quick = QUICK; QUICK = false;
    fetch('/api/live', { headers: { Accept: 'application/json' }, credentials: 'same-origin', cache: quick ? 'no-store' : 'default' }).then(function (r) {
      var age = Number(r.headers.get('X-Snapshot-Age') || 0);
      return r.json().catch(function () { return null; }).then(function (j) { return { r: r, j: j, age: age }; });
    }).then(function (o) {
      if (SRC.mode !== 'backup') return;   // switched back to the node meanwhile
      if (o.r.status === 503 && o.j && o.j.error === 'disabled') { setStatus('paused'); setText('heroSub', t('disabled')); fails = 0; next(300); return; }
      if (!o.r.ok || !o.j || o.j.ok !== true || !o.j.tip || typeof o.j.generated !== 'number') throw new Error('bad');
      var j = o.j, first = !SNAP || SRC.fresh;
      if (j.refresh) base = Math.max(10, Math.min(300, Number(j.refresh) || 15));
      if (first || j.generated !== SNAP.generated) { MP_TX = j.mempool && j.mempool.tx != null ? j.mempool.tx : null; render(j, !first); schedule(j, first); SNAP = j; SNAP_AT = Date.now(); SRC.fresh = false; }
      fails = 0;
      setStatus(o.age > 90 ? 'reconnecting' : 'live'); renderProof();
      if (o.age >= base && !quick && !saver) { QUICK = true; next(4); return; }   // max. 1 extra request per cycle
      next(interval());
    }).catch(function () {
      if (SRC.mode !== 'backup') return;
      fails++;
      setStatus(SNAP ? 'reconnecting' : 'connecting');
      next(Math.min(300, base * Math.pow(2, fails - 1)) * (0.8 + Math.random() * 0.4));   // 15, 30, 60 ... 300 s (+-20 %)
    });
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { clearTimeout(timer); timer = null; clearPulses(); POOL.fall = []; }
    else {
      if (SRC.probePending) { SRC.probePending = false; probe(); }
      if (Date.now() - lastPoll > (SRC.mode === 'node' ? 1500 : 5000)) poll(); else next(SRC.mode === 'node' ? 1.5 : 5);
    }
  });
  ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'wheel'].forEach(function (ev) {
    window.addEventListener(ev, function () { var was = saver; lastInput = Date.now(); if (was) { saver = false; setRefreshTxt(); poll(); } }, { passive: true });
  });
  $('langBtn').addEventListener('click', function () { lang = lang === 'de' ? 'en' : 'de'; try { localStorage.setItem(LANG_KEY, lang); } catch (e) {} var u = new URL(location.href); u.searchParams.delete('lang'); history.replaceState(null, '', u.pathname + u.search); applyLang(); });
  var rz = null; window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { drawMap(); poolSize(); if (SNAP && SNAP.spark && SNAP.spark.tx) drawSpark(SNAP.spark.tx); }, 120); });
  setInterval(tick, 1000);
  window.KallubiPage={setLanguage:function(v){lang=v;try{localStorage.setItem(LANG_KEY,v)}catch(e){}applyLang()}};
  applyLang();
  drawMap(); poolSize();   // land only until the first snapshot with measured peers
  if(!window.KALLUBI_OFFLINE)poll();
})();
