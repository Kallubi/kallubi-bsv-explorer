/* Kallubi Live-Wall · c17s3 · Node Precision panel, whale alerts + record blocks, TV/stream mode, optional sound.
   Driven only by hooks from live.js (validated data from live-node.js). No network requests, no eval, no third-party scripts.
   Every text from data is written with textContent; no innerHTML. Nothing is drawn or shown that was not measured. */
(function () {
  'use strict';
  var T = {
    en: { whale1: 'Whale alert', whale2: 'Mega whale', big: 'Big move', record: 'Record block',
      amt: '{v} BSV', amtSub: 'moved in one transaction', note: 'Total of all outputs, change included.', meta: '{s} · {n} outputs · tx {id}',
      recTx: '{n} transactions', recSub: 'in block #{h}, the largest of the last {k} blocks', recMeta: '{s} · {r}× the median block',
      share: 'Share', copy: 'Copy link', copied: 'Link copied', close: 'Close', open: 'Open', more: '+{n} more',
      topT: 'Biggest moves · last 10 min', topNone: 'No big moves yet', cov: 'checked {a} of {b} new tx',
      shW: '{v} BSV just moved in one Bitcoin SV transaction. Seen live on the Kallubi Live-Wall.', shR: 'Record block #{h}: {n} transactions. Seen live on the Kallubi Live-Wall.',
      tv: 'TV mode', tvExit: 'Exit TV', soundOn: 'Sound on', soundOff: 'Sound off', attrMap: 'Map: Natural Earth',
      precT: 'Node precision', precSub: 'measured by the Kallubi node · {t}', precOff: 'Only available live from the Kallubi node (backup source active)',
      arrL: 'Block arrival at the node', delL: 'After the block\u2019s header time', intL: 'Block interval', srcL: 'Block delivered by', feeL: 'Fees (sat/byte)', mpL: 'Mempool', peerL: 'Peers', tpsL: 'Tx/s at the node',
      arrLog: 'node log · ±1 ms (node clock, NTP)', arrLogS: 'node log · ±1 s', arrPoll: 'first seen by the live snapshot · ±{a}', arrNone: 'not measured (arrived before measuring started)',
      delN: 'header time is set by the miner (whole seconds) and can even be negative', intMeas: 'between two arrivals measured at the node', intHdr: 'by header times (miner clocks, not measured here)',
      srcCmpct: 'compact block', srcFull: 'full block', srcUnk: 'peer with unknown country', srcNoLog: 'not measured (node log not enabled)', srcNone: 'not measured for this block',
      feeN: 'min {a} · max {b} · {n} sampled new tx, 30 min', feeWait: 'collecting sampled new tx \u2026', mpV: '{n} tx · {b}', mpN: 'node mempool right now',
      peerV: '{n} · {c} countries', peerN: '{o} out · {i} in · latency <50 ms: {a} · 50\u2013150 ms: {b} · >150 ms: {c}', peerUnk: ' · {u} without country', peerNone: 'not measured',
      tpsN: 'new mempool tx counted at the node, last {s} s', blk: '#{h}',
      netOff: 'Network data is measured only by the Kallubi node; the backup source has none, so no peers or routes are drawn.', netNoGeo: 'Peer countries unavailable (no GeoIP table on the node) \u2013 no routes drawn.', netWait: 'Tx shares per country are still being measured \u2026',
      netNone: 'The Kallubi node does not report network data yet, so no peers or routes are drawn.',
      howS: 'How this is measured',
      how: ['Arrival: the moment the node accepted the block as its new tip (UpdateTip in the node log, node clock synchronised by NTP). Without the log: the first live snapshot that saw it, with the accuracy shown.',
        'Delay after header time: the header timestamp is set by the miner in whole seconds and may be off, so the value can be negative.',
        'Delivered by: the peer that delivered the block first (node log, category blocksrc). Its country comes from a GeoIP table on the node itself; peer IP addresses never leave the node and are not stored by the live wall.',
        'Routes: share of transactions received from peers per country over the last 1.5\u20132 min (per-transaction source lines in the node log if enabled, otherwise the node\u2019s byte counters per peer). The origin of a single transaction is not measured; the lights of real new transactions are distributed by these shares.',
        'Fees: exact fee and size of sampled new transactions (getmempoolentry), up to 200 within 30 minutes \u2013 a sample, not the whole mempool.',
        'Whale values: sum of all outputs of the parsed raw transaction, change included; coverage is shown.',
        'Hub on the map: a symbolic point for Europe, not the location of the node. Country dots sit on the country\u2019s label point (Natural Earth).'] },
    de: { whale1: 'Wal-Alarm', whale2: 'Mega-Wal', big: 'Große Bewegung', record: 'Rekordblock',
      amt: '{v} BSV', amtSub: 'in einer Transaktion bewegt', note: 'Summe aller Ausgänge, inklusive Wechselgeld.', meta: '{s} · {n} Ausgänge · Tx {id}',
      recTx: '{n} Transaktionen', recSub: 'in Block #{h}, der größte der letzten {k} Blöcke', recMeta: '{s} · {r}× der Median-Block',
      share: 'Teilen', copy: 'Link kopieren', copied: 'Link kopiert', close: 'Schließen', open: 'Öffnen', more: '+{n} weitere',
      topT: 'Größte Bewegungen · letzte 10 Min.', topNone: 'Noch keine großen Bewegungen', cov: '{a} von {b} neuen Tx geprüft',
      shW: 'Gerade wurden {v} BSV in einer einzigen Bitcoin-SV-Transaktion bewegt. Live gesehen auf der Kallubi Live-Wall.', shR: 'Rekordblock #{h}: {n} Transaktionen. Live gesehen auf der Kallubi Live-Wall.',
      tv: 'TV-Modus', tvExit: 'TV beenden', soundOn: 'Ton an', soundOff: 'Ton aus', attrMap: 'Karte: Natural Earth',
      precT: 'Node-Präzision', precSub: 'gemessen vom Kallubi-Node · {t}', precOff: 'Nur live vom Kallubi-Node verfügbar (Backup-Quelle aktiv)',
      arrL: 'Block-Ankunft am Node', delL: 'Nach der Header-Zeit des Blocks', intL: 'Blockabstand', srcL: 'Block geliefert von', feeL: 'Gebühren (sat/Byte)', mpL: 'Mempool', peerL: 'Peers', tpsL: 'Tx/s am Node',
      arrLog: 'Node-Log · ±1 ms (Node-Uhr, NTP)', arrLogS: 'Node-Log · ±1 s', arrPoll: 'zuerst im Live-Snapshot gesehen · ±{a}', arrNone: 'nicht gemessen (kam vor Messbeginn)',
      delN: 'die Header-Zeit setzt der Miner (ganze Sekunden), sie kann sogar negativ sein', intMeas: 'zwischen zwei am Node gemessenen Ankünften', intHdr: 'nach Header-Zeiten (Miner-Uhren, hier nicht gemessen)',
      srcCmpct: 'Compact Block', srcFull: 'ganzer Block', srcUnk: 'Peer mit unbekanntem Land', srcNoLog: 'nicht gemessen (Node-Log nicht aktiv)', srcNone: 'für diesen Block nicht gemessen',
      feeN: 'min {a} · max {b} · {n} geprüfte neue Tx, 30 Min.', feeWait: 'sammle geprüfte neue Tx \u2026', mpV: '{n} Tx · {b}', mpN: 'Mempool des Nodes, jetzt',
      peerV: '{n} · {c} Länder', peerN: '{o} ausgehend · {i} eingehend · Latenz <50 ms: {a} · 50\u2013150 ms: {b} · >150 ms: {c}', peerUnk: ' · {u} ohne Land', peerNone: 'nicht gemessen',
      tpsN: 'neue Mempool-Tx am Node gezählt, letzte {s} s', blk: '#{h}',
      netOff: 'Netzwerkdaten misst nur der Kallubi-Node; die Backup-Quelle hat keine, daher werden keine Peers oder Linien gezeichnet.', netNoGeo: 'Peer-Länder nicht verfügbar (keine GeoIP-Tabelle auf dem Node) \u2013 keine Linien gezeichnet.', netWait: 'Tx-Anteile pro Land werden noch gemessen \u2026',
      netNone: 'Der Kallubi-Node liefert noch keine Netzwerkdaten, daher werden keine Peers oder Linien gezeichnet.',
      howS: 'So wird gemessen',
      how: ['Ankunft: der Moment, in dem der Node den Block als neue Spitze übernommen hat (UpdateTip im Node-Log, Node-Uhr per NTP synchronisiert). Ohne Log: der erste Live-Snapshot, der ihn gesehen hat, mit angezeigter Genauigkeit.',
        'Abstand zur Header-Zeit: den Zeitstempel im Header setzt der Miner in ganzen Sekunden, er kann abweichen \u2013 daher sind auch negative Werte möglich.',
        'Geliefert von: der Peer, der den Block zuerst geliefert hat (Node-Log, Kategorie blocksrc). Das Land kommt aus einer GeoIP-Tabelle auf dem Node selbst; IP-Adressen der Peers verlassen den Node nicht und werden von der Live-Wall nicht gespeichert.',
        'Linien: Anteil der Transaktionen, die in den letzten 1,5\u20132 Min. von Peers je Land empfangen wurden (Herkunftszeilen je Transaktion im Node-Log, falls aktiv, sonst die Byte-Zähler des Nodes je Peer). Die Herkunft einer einzelnen Transaktion wird nicht gemessen; die Lichter echter neuer Transaktionen werden nach diesen Anteilen verteilt.',
        'Gebühren: exakte Gebühr und Größe geprüfter neuer Transaktionen (getmempoolentry), bis zu 200 in 30 Minuten \u2013 eine Stichprobe, nicht der ganze Mempool.',
        'Wal-Werte: Summe aller Ausgänge der geparsten Roh-Transaktion, inklusive Wechselgeld; die Abdeckung wird angezeigt.',
        'Knoten auf der Karte: ein symbolischer Punkt für Europa, nicht der Standort des Nodes. Länderpunkte liegen auf dem Beschriftungspunkt des Landes (Natural Earth).'] }
  };
  var TIER = { big: 1e10, whale: 1e11, mega: 1e12 };   // satoshis; same bands as public BSV movement reports: 100 / 1,000 / 10,000 BSV
  var SCENE_MS = 9000, SCENE_GAP_MS = 60000, SCENE_MAX_H = 8, TOAST_GAP_MS = 20000;
  var lang = document.documentElement.lang === 'de' ? 'de' : 'en';
  function t(k, v) { var s = (T[lang][k] != null ? T[lang][k] : T.en[k]) || ''; if (v && typeof s === 'string') Object.keys(v).forEach(function (x) { s = s.split('{' + x + '}').join(v[x]); }); return s; }
  function $(id) { return document.getElementById(id); }
  function setText(id, s) { var e = $(id); if (e && e.textContent !== s) e.textContent = s; }
  function nf(n, d) { return new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en-US', { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 }).format(n); }
  function bsv(sats) { var v = sats / 1e8; return nf(v, v >= 100 ? 0 : 2); }
  function bytes(b) { if (b == null) return '–'; if (b >= 1e9) return nf(b / 1e9, 2) + ' GB'; if (b >= 1e6) return nf(b / 1e6, 1) + ' MB'; if (b >= 1e3) return nf(b / 1e3, 1) + ' kB'; return nf(b) + ' B'; }
  function shortId(id) { return id.slice(0, 6) + '\u2026' + id.slice(-6); }
  function ccName(cc) { var g = window.KallubiGeo && window.KallubiGeo.cc[cc]; return g ? (lang === 'de' ? g[3] : g[2]) : cc; }
  function secs(ms, d) { return (ms < 0 ? '\u2212' : '+') + nf(Math.abs(ms) / 1000, d == null ? 3 : d) + ' s'; }
  function span(ms) { var tenths = Math.round(Math.abs(ms) / 100); if (tenths < 600) return nf(tenths / 10, 1) + ' s'; var m = Math.floor(tenths / 600), rem = tenths - m * 600; return nf(m) + (lang === 'de' ? ' Min. ' : ' min ') + nf(rem / 10, 1) + ' s'; }   // 1208d: ab 60 s Minuten + Sekunden (vorher erst ab 120 s)
  function clock(ms, frac) { try { return new Intl.DateTimeFormat(lang === 'de' ? 'de-DE' : 'en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: frac ? 3 : undefined, hour12: false, timeZoneName: 'short' }).format(new Date(ms)); } catch (e) { return new Date(ms).toISOString().slice(11, 23) + ' UTC'; } }
  var Q = new URLSearchParams(location.search), RM = matchMedia('(prefers-reduced-motion: reduce)');
  if (!$('precCard')) return;

  /* ---------------- flash, toast, scenes ---------------- */
  function flash(kind) { if (RM.matches) return; var f = $('skyFlash'); f.setAttribute('data-k', kind); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); }
  var toastT = 0, toastTm = null;
  function toast(txt) { var now = Date.now(); if (now - toastT < TOAST_GAP_MS) return; toastT = now; setText('skyToast', txt); var e = $('skyToast'); e.classList.add('on'); clearTimeout(toastTm); toastTm = setTimeout(function () { e.classList.remove('on'); }, 4500); }
  var SC = { lastAt: 0, hour: [], cur: null, pend: null, tm: null };
  function sceneAllowed(now) { SC.hour = SC.hour.filter(function (x) { return now - x < 3600e3; }); return !SC.cur && now - SC.lastAt >= SCENE_GAP_MS && SC.hour.length < SCENE_MAX_H; }
  function offerScene(s) {   // never spam: one scene at a time, >= 60 s apart, <= 8 per hour; a waiting scene is replaced by a bigger one
    var now = Date.now(); s.at = now;
    if (sceneAllowed(now)) return showScene(s);
    if (!SC.pend || s.score > SC.pend.score) SC.pend = s;
  }
  setInterval(function () { var now = Date.now(); if (SC.pend && now - SC.pend.at > 180e3) SC.pend = null; if (SC.pend && sceneAllowed(now)) { var s = SC.pend; SC.pend = null; showScene(s); } }, 2000);
  function showScene(s) {
    var now = Date.now(); SC.lastAt = now; SC.hour.push(now); SC.cur = s; SC.count = (SC.count || 0) + 1;
    var el = $('scene'); el.setAttribute('data-k', s.kind); el.setAttribute('data-tier', String(s.tier || 0));
    if (s.kind === 'whale') {
      setText('scKick', t(s.tier > 1 ? 'whale2' : 'whale1')); setText('scBig', t('amt', { v: bsv(s.w.sats) })); setText('scSub', t('amtSub'));
      setText('scMeta', t('meta', { s: bytes(s.w.size), n: nf(s.w.nOut), id: shortId(s.w.id) })); setText('scNote', t('note'));
      s.url = location.origin + '/?tx=' + s.w.id; s.text = t('shW', { v: bsv(s.w.sats) });
      flash('whale'); sound(s.tier > 1 ? 'mega' : 'whale');
    } else {
      setText('scKick', t('record')); setText('scBig', t('recTx', { n: nf(s.b.tx) })); setText('scSub', t('recSub', { h: nf(s.b.height), k: nf(s.k) }));
      setText('scMeta', t('recMeta', { s: bytes(s.b.size), r: nf(s.ratio, 1) })); setText('scNote', '');
      s.url = location.origin + '/?height=' + s.b.height; s.text = t('shR', { h: nf(s.b.height), n: nf(s.b.tx) });
    }
    setText('scMore', s.more > 0 ? t('more', { n: nf(s.more) }) : '');
    var op = $('scOpen'); op.setAttribute('href', s.url.replace(location.origin, '') + '&lang=' + lang); setText('scOpen', t('open'));
    setText('scShare', t(navigator.share ? 'share' : 'copy')); $('scClose').setAttribute('aria-label', t('close')); setText('scUrl', s.url);
    el.hidden = false; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    clearTimeout(SC.tm); SC.tm = setTimeout(hideScene, SCENE_MS);
  }
  function hideScene() { clearTimeout(SC.tm); var el = $('scene'); el.classList.remove('on'); el.hidden = true; SC.cur = null; }
  $('scClose').addEventListener('click', hideScene);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && SC.cur) hideScene(); });
  $('scene').addEventListener('pointerenter', function () { clearTimeout(SC.tm); });
  $('scene').addEventListener('pointerleave', function () { if (SC.cur) SC.tm = setTimeout(hideScene, 4000); });
  $('scShare').addEventListener('click', function () {
    var s = SC.cur; if (!s) return;
    if (navigator.share) { navigator.share({ title: 'Kallubi Live-Wall', text: s.text, url: s.url }).catch(function () {}); return; }
    var done = function () { setText('scShare', t('copied')); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(s.url).then(done, function () { $('scUrl').hidden = false; });
    else $('scUrl').hidden = false;
  });

  /* ---------------- biggest moves (always visible, real values) ---------------- */
  var SEEN_W = {}, firstVal = true;
  function renderTop(v) {
    var box = $('topList'), card = $('topMoves'); if (!box) return;
    card.hidden = !v; if (!v) return;
    while (box.firstChild) box.removeChild(box.firstChild);
    var rows = v.top.slice(0, 3);
    if (!rows.length) { var e = document.createElement('span'); e.className = 'lw-top-none'; e.textContent = t('topNone'); box.appendChild(e); }
    rows.forEach(function (r) {
      var a = document.createElement('a'); a.className = 'lw-top-row' + (r.sats >= TIER.whale ? ' whale' : r.sats >= TIER.big ? ' big' : ''); a.href = '/?tx=' + r.id + '&lang=' + lang;
      var b = document.createElement('b'); b.textContent = t('amt', { v: bsv(r.sats) }); var s = document.createElement('span'); s.textContent = shortId(r.id);
      a.appendChild(b); a.appendChild(s); box.appendChild(a);
    });
    setText('topCov', v.seen ? t('cov', { a: nf(v.scanned), b: nf(v.seen) }) : '');
  }
  function onValue(v) {
    renderTop(v); if (!v) return;
    var fresh = v.whales.filter(function (w) { return !SEEN_W[w.id]; }); v.whales.forEach(function (w) { SEEN_W[w.id] = 1; });
    if (firstVal) { firstVal = false; return; }   // what was already listed when the page opened is not "new"
    var big = fresh.filter(function (w) { return w.sats >= TIER.whale; }).sort(function (a, b) { return b.sats - a.sats; });
    if (big.length) offerScene({ kind: 'whale', w: big[0], tier: big[0].sats >= TIER.mega ? 2 : 1, more: big.length - 1, score: 10 + big[0].sats / 1e8 });
    var mid = fresh.filter(function (w) { return w.sats >= TIER.big && w.sats < TIER.whale; });
    if (mid.length && !big.length) toast(t('big') + ': ' + t('amt', { v: bsv(mid[0].sats) }));
  }

  /* ---------------- record blocks ---------------- */
  function recordCheck(blocks) {
    if (blocks.length < 12) return; var tip = blocks[0], rest = blocks.slice(1);
    var max = Math.max.apply(null, rest.map(function (b) { return b.tx; })), med = rest.map(function (b) { return b.tx; }).sort(function (a, b) { return a - b; })[rest.length >> 1];
    if (tip.tx > max && tip.tx >= 1.5 * med) offerScene({ kind: 'record', b: tip, k: blocks.length, ratio: tip.tx / Math.max(1, med), more: 0, score: 5 });
  }

  /* ---------------- Node precision panel (measured values only) ---------------- */
  var LASTJ = null;
  function pm(id, v, n, state) { setText(id + 'V', v); setText(id + 'N', n || ''); var e = $(id); if (e) e.setAttribute('data-state', state || 'ok'); }
  function renderPrec(j) {
    LASTJ = j; var p = j && j.precise, net = j && j.net;
    if (!p) { setText('netNote', t('netOff')); setText('precSub', t('precOff')); ['pmArr', 'pmDel', 'pmInt', 'pmSrc', 'pmFee', 'pmMp', 'pmPeer', 'pmTps'].forEach(function (id) { pm(id, '–', '', 'off'); }); return; }
    setText('precSub', t('precSub', { t: clock(p.generated, false) }));
    var tip = j.blocks && j.blocks[0], nb = net && tip ? net.blocks.filter(function (b) { return b.height === tip.height; })[0] : null, pb = net && j.blocks && j.blocks[1] ? net.blocks.filter(function (b) { return b.height === j.blocks[1].height; })[0] : null;
    if (nb && nb.arrival != null) {
      pm('pmArr', clock(nb.arrival, true), t('blk', { h: nf(tip.height) }) + ' · ' + (nb.how === 'log' ? (nb.acc <= 1 ? t('arrLog') : t('arrLogS')) : t('arrPoll', { a: span(nb.acc) })), nb.how);
      pm('pmDel', secs(nb.hdrDelay, nb.how === 'log' && nb.acc <= 1 ? 3 : 0), t('delN'));
    } else { pm('pmArr', '–', tip ? t('blk', { h: nf(tip.height) }) + ' · ' + t('arrNone') : t('arrNone'), 'none'); pm('pmDel', '–', t('delN'), 'none'); }
    if (nb && pb && nb.arrival != null && pb.arrival != null) pm('pmInt', span(nb.arrival - pb.arrival), t('intMeas'), 'ok');
    else if (tip && j.blocks[1]) pm('pmInt', span((tip.time - j.blocks[1].time) * 1000), t('intHdr'), 'hdr');
    else pm('pmInt', '–', '', 'none');
    if (nb && nb.src) pm('pmSrc', nb.src === '??' ? t('srcUnk') : ccName(nb.src), (nb.via === 'cmpct' ? t('srcCmpct') : nb.via === 'full' ? t('srcFull') : ''), 'ok');
    else pm('pmSrc', '–', net && !net.blocksrc ? t('srcNoLog') : t('srcNone'), 'none');
    var r = p.fee && p.fee.rate;
    if (r) pm('pmFee', nf(r.med, 3), t('feeN', { a: nf(r.min, 3), b: nf(r.max, 3), n: nf(r.n) })); else pm('pmFee', '–', t('feeWait'), 'none');
    pm('pmMp', t('mpV', { n: nf(j.mempool && j.mempool.tx != null ? j.mempool.tx : 0), b: bytes(p.mempoolBytes) }), t('mpN'));
    if (net && net.peers) { var c = [0, 0, 0]; net.countries.forEach(function (x) { c[0] += x.rtt[0]; c[1] += x.rtt[1]; c[2] += x.rtt[2]; });
      pm('pmPeer', t('peerV', { n: nf(net.peers.n), c: nf(net.peers.countries) }), t('peerN', { o: nf(net.peers.outbound), i: nf(net.peers.inbound), a: nf(c[0]), b: nf(c[1]), c: nf(c[2]) }) + (net.peers.unknown ? t('peerUnk', { u: nf(net.peers.unknown) }) : '')); }
    else pm('pmPeer', '–', t('peerNone'), 'none');
    if (p.tps != null) pm('pmTps', nf(p.tps, p.tps < 10 ? 2 : 1), t('tpsN', { s: nf(p.tpsWindow) })); else pm('pmTps', '–', '', 'none');
    setText('netNote', !net ? t('netNone') : !net.geo ? t('netNoGeo') : !net.txSrc ? t('netWait') : '');
  }
  function renderHow() { var ul = $('precHowL'); if (!ul) return; while (ul.firstChild) ul.removeChild(ul.firstChild); t('how').forEach(function (s) { var li = document.createElement('li'); li.textContent = s; ul.appendChild(li); }); setText('precHowS', t('howS')); }

  /* ---------------- TV mode (fullscreen on the button), idle cursor ---------------- */
  var tvOn = false, root = document.documentElement;
  function setTV(on, fromUrl) {
    tvOn = !!on; document.body.classList.toggle('lw-tv', tvOn); setText('tvBtn', t(tvOn ? 'tvExit' : 'tv')); $('tvBtn').setAttribute('aria-pressed', String(tvOn));
    if (!fromUrl) { var u = new URL(location.href); if (tvOn) u.searchParams.set('tv', '1'); else u.searchParams.delete('tv'); history.replaceState(null, '', u.pathname + u.search); }
    setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 80);
  }
  $('tvBtn').addEventListener('click', function () {
    if (!tvOn) { setTV(true); if (root.requestFullscreen && !document.fullscreenElement) root.requestFullscreen().catch(function () {}); }
    else { setTV(false); if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {}); }
  });
  document.addEventListener('fullscreenchange', function () { if (!document.fullscreenElement && tvOn && TVFS) setTV(false); TVFS = !!document.fullscreenElement; });
  var TVFS = false;
  var idleTm = null; function wake() { document.body.classList.remove('lw-idle'); clearTimeout(idleTm); idleTm = setTimeout(function () { if (tvOn) document.body.classList.add('lw-idle'); }, 3000); }
  ['pointermove', 'pointerdown', 'keydown'].forEach(function (ev) { window.addEventListener(ev, wake, { passive: true }); });

  // sound: off by default; only after a click on the button (or ?sound=1, which still needs the browser to allow audio). Synthesized here, no audio files.
  var AU = { ctx: null, on: false, master: null };
  function audioInit() {
    var C = window.AudioContext || window.webkitAudioContext; if (!C) return false;
    if (!AU.ctx) { AU.ctx = new C(); var comp = AU.ctx.createDynamicsCompressor(); AU.master = AU.ctx.createGain(); AU.master.gain.value = 0.16; AU.master.connect(comp); comp.connect(AU.ctx.destination); }
    if (AU.ctx.state === 'suspended') AU.ctx.resume().catch(function () {});
    return true;
  }
  function tone(f, at, d, type, vol, f2) { var c = AU.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(f, at); if (f2) o.frequency.exponentialRampToValueAtTime(f2, at + d);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol || 0.5, at + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, at + d); o.connect(g); g.connect(AU.master); o.start(at); o.stop(at + d + 0.05); AU.n = (AU.n || 0) + 1; }
  function sound(kind) {
    if (!AU.on || !AU.ctx || AU.ctx.state !== 'running') return; var n = AU.ctx.currentTime + 0.02;
    if (kind === 'block') { [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { tone(f, n + i * 0.07, 1.6 - i * 0.2, 'sine', 0.35); });
      try { if (window.KallubiLiveMusic) window.KallubiLiveMusic.duck(1.9); } catch (e) {} }   // lwm1208: background music dips while the block sound plays
    else { tone(110, n, 1.8, 'sine', 0.6, 52); tone(220, n + 0.05, 1.2, 'triangle', 0.2, 110); [1046.5, 1318.5, 1568].forEach(function (f, i) { tone(f, n + 0.35 + i * 0.09, 1.4, 'sine', 0.18); });
      if (kind === 'mega') tone(55, n, 2.4, 'sine', 0.5, 40); }
  }
  function setSound(on) { AU.on = !!on && audioInit(); var b = $('soundBtn'); b.setAttribute('aria-pressed', String(AU.on)); setText('soundBtn', t(AU.on ? 'soundOff' : 'soundOn')); if (AU.on) sound('block'); }
  $('soundBtn').addEventListener('click', function () { setSound(!AU.on); });

  /* ---------------- hooks from live.js ---------------- */
  function applyLang(l) {
    lang = l === 'de' ? 'de' : 'en';
    [['topTitle', 'topT'], ['precTitle', 'precT'], ['pmArrL', 'arrL'], ['pmDelL', 'delL'], ['pmIntL', 'intL'], ['pmSrcL', 'srcL'], ['pmFeeL', 'feeL'], ['pmMpL', 'mpL'], ['pmPeerL', 'peerL'], ['pmTpsL', 'tpsL'], ['attrMap', 'attrMap']].forEach(function (p) { setText(p[0], t(p[1])); });
    setText('tvBtn', t(tvOn ? 'tvExit' : 'tv')); setText('soundBtn', t(AU.on ? 'soundOff' : 'soundOn')); renderHow();
    if (LASTV !== undefined) renderTop(LASTV); if (LASTJ) renderPrec(LASTJ); else renderPrec(null);
  }
  var LASTV;
  window.KallubiFX = {
    lang: applyLang,
    tx: function () {},
    snapshot: function (j, info) {
      renderPrec(j);
      if (info.newBlock && info.animate && j.tip) { flash('block'); sound('block'); if (j.blocks) recordCheck(j.blocks); }
      LASTV = j.value !== undefined ? j.value : null; onValue(LASTV);
    },
    stats: function () { return { scenes: SC.count || 0, sounds: AU.n || 0, audio: AU.ctx ? AU.ctx.state : 'none', tv: tvOn }; }
  };
  setInterval(function () { if (LASTJ) renderPrec(LASTJ); }, 5000);
  applyLang(lang);
  if (Q.get('tv') === '1') setTV(true, true);
  if (Q.get('sound') === '1') setSound(true);
  wake();
})();
