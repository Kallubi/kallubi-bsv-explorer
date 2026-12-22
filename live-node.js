/* Kallubi Live-Wall · c17s3 (stage 3: optional `value` = whale/top moves, optional `net` = measured network precision, optional fee.rate) · strict parser for the Kallubi node live snapshot (GET /v1/bsv/main/live)
   Everything from the network is untrusted: only known fields with the right type, length and range are copied into a
   NEW object; anything else makes the whole snapshot invalid (the page then stays on / switches to the backup source).
   Pure function, no DOM. Also loadable in Node for the fuzz tests (module.exports). */
(function (root) {
  'use strict';
  var HEX64 = /^[0-9a-f]{64}$/;
  function isInt(v, lo, hi) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v && v >= lo && v <= hi; }
  function isNum(v, lo, hi) { return typeof v === 'number' && isFinite(v) && v >= lo && v <= hi; }
  function isHex(v) { return typeof v === 'string' && v.length === 64 && HEX64.test(v); }
  function isObj(v) { if (v === null || typeof v !== 'object' || Array.isArray(v)) return false; var p = Object.getPrototypeOf(v); return p === Object.prototype || p === null; }
  var GENESIS_T = 1231006505, MAX_SATS = 21e14;
  function valRows(a, max, genMs, maxAgeMs) {   // whale / top rows: strict, unique txids, values within the BSV supply
    if (!Array.isArray(a) || a.length > max) return null; var out = [], seen = {};
    for (var i = 0; i < a.length; i++) { var r = a[i];
      if (!isObj(r) || !isHex(r.txid) || seen[r.txid] || !isInt(r.sats, 0, MAX_SATS) || !isInt(r.max_out, 0, r.sats) || !isInt(r.n_out, 1, 1e5) ||
          !isInt(r.size, 60, 4e9) || !isInt(r.t, genMs - maxAgeMs, genMs)) return null;
      seen[r.txid] = 1; out.push({ id: r.txid, sats: r.sats, maxOut: r.max_out, nOut: r.n_out, size: r.size, t: r.t }); }
    return out;
  }
  var CC = /^(?:[A-Z]{2}|\?\?)$/;
  var ACC_MAX_MS = 600000;   // arrivals less exact than +-10 min are shown as not measured
  function parseNet(x, genMs, tipH) {   // optional; odd peers/countries -> null (no network data drawn); odd block rows -> only blocks [] (18.11.2026 fix)
    if (!isObj(x) || !isInt(x.measured_ms, genMs - 60e3, genMs + 5e3) || typeof x.geo !== 'boolean' || typeof x.log !== 'boolean' || typeof x.blocksrc !== 'boolean') return null;
    var peers = null;
    if (x.peers !== null) { var p = x.peers; if (!isObj(p) || !isInt(p.n, 0, 5000) || !isInt(p.inbound, 0, p.n) || p.outbound !== p.n - p.inbound || !isInt(p.countries, 0, 300) || !isInt(p.unknown, 0, p.n)) return null;
      peers = { n: p.n, inbound: p.inbound, outbound: p.outbound, countries: p.countries, unknown: p.unknown }; }
    if (!Array.isArray(x.countries) || x.countries.length > 60) return null;
    var cs = [], seen = {}, sum = 0;
    for (var i = 0; i < x.countries.length; i++) { var c = x.countries[i];
      if (!isObj(c) || typeof c.cc !== 'string' || !CC.test(c.cc) || seen[c.cc] || !isInt(c.peers, 0, 5000) || !isInt(c.inbound, 0, c.peers) || !Array.isArray(c.rtt) || c.rtt.length !== 4) return null;
      for (var k = 0; k < 4; k++) if (!isInt(c.rtt[k], 0, 5000)) return null;
      if (!(c.tx_bps === null || isInt(c.tx_bps, 0, 1e11)) || !(c.tx_ps === null || isNum(c.tx_ps, 0, 1e7))) return null;
      seen[c.cc] = 1; sum += c.peers; cs.push({ cc: c.cc, peers: c.peers, inbound: c.inbound, rtt: c.rtt.slice(), txBps: c.tx_bps, txPs: c.tx_ps }); }
    if (peers && sum > peers.n) return null;
    if (!(x.tx_src === null || x.tx_src === 'log' || x.tx_src === 'bytes') || !isInt(x.tx_window_s, 0, 3600)) return null;
    var bs = netBlocks(x.blocks, genMs, tipH);   // a bad block row drops only the block timing (empty list), never peers/countries
    return { measured: x.measured_ms, geo: x.geo, log: x.log, blocksrc: x.blocksrc, peers: peers, countries: cs, txSrc: x.tx_src, txWindowS: x.tx_window_s, blocks: bs || [] };
  }
  function netBlocks(a, genMs, tipH) {
    if (!Array.isArray(a) || a.length > 12) return null;
    var bs = [], i;
    for (i = 0; i < a.length; i++) { var b = a[i];
      if (!isObj(b) || !isInt(b.height, 0, 1e8) || b.height > tipH || !isHex(b.hash)) return null;
      var hasA = b.arrival_ms !== null;
      // acc_ms: a poll arrival is only as exact as the gap between two live builds. If nobody had the page open when the block came,
      // that gap can be many minutes or hours (18.11.2026: #976013 with +-22.8 min). That is valid data, not an attack: the row is kept,
      // but such an arrival is shown as "not measured" (never as a precise time). Only types/ranges that are impossible reject `net`.
      if (hasA && (!isInt(b.arrival_ms, genMs - 30 * 86400e3, genMs + 5e3) || !isInt(b.acc_ms, 1, 30 * 86400e3) || (b.how !== 'log' && b.how !== 'poll') || !isInt(b.hdr_delay_ms, -1e9, 1e9))) return null;
      if (!hasA && (b.acc_ms !== null || b.how !== null || b.hdr_delay_ms !== null)) return null;
      if (!(b.src === null || (typeof b.src === 'string' && CC.test(b.src))) || !(b.via === null || b.via === 'cmpct' || b.via === 'full')) return null;
      var exact = hasA && b.acc_ms <= ACC_MAX_MS;
      bs.push({ height: b.height, hash: b.hash, arrival: exact ? b.arrival_ms : null, acc: exact ? b.acc_ms : null, how: exact ? b.how : null, hdrDelay: exact ? b.hdr_delay_ms : null, src: b.src, via: b.via }); }
    return bs;
  }
  function parseRate(r) { if (!isObj(r) || !isNum(r.med, 0, 1e6) || !isNum(r.min, 0, r.med) || !isNum(r.max, r.med, 1e7) || !isInt(r.n, 1, 1e5) || !isInt(r.window_s, 1, 86400)) return null; return { med: r.med, min: r.min, max: r.max, n: r.n, windowS: r.window_s }; }
  function parse(j) {
    try {
      if (!isObj(j) || j.v !== 1 || j.ok !== true || j.kind !== 'kallubi-live' || j.network !== 'main') return null;
      if (!isInt(j.generated_ms, 1.6e12, 4.1e12) || !isInt(j.refresh_ms, 1000, 30000)) return null;
      var genS = Math.floor(j.generated_ms / 1000), tMax = genS + 7200;
      var n = j.node; if (!isObj(n) || !isInt(n.blocks, 0, 1e8) || !isInt(n.headers, n.blocks, n.blocks + 1e6) || typeof n.synced !== 'boolean') return null;
      if (!(n.vp === null || isNum(n.vp, 0, 1))) return null;
      var tp = j.tip; if (!isObj(tp) || !isInt(tp.height, 0, 1e8) || tp.height !== n.blocks || !isHex(tp.hash) || !isInt(tp.time, GENESIS_T, tMax)) return null;
      var mp = j.mempool; if (!isObj(mp) || !isInt(mp.tx, 0, 1e9) || !(mp.bytes === null || isInt(mp.bytes, 0, 1e13))) return null;
      var st = j.stream; if (!isObj(st) || !isInt(st.seq, 0, 9e15) || !Array.isArray(st.ids) || st.ids.length > 500 || typeof st.warm !== 'boolean' || typeof st.list !== 'boolean') return null;
      if (st.ids.length > st.seq) return null;
      var seen = {}, ids = [];
      for (var i = 0; i < st.ids.length; i++) { var id = st.ids[i]; if (!isHex(id) || seen[id]) return null; seen[id] = 1; ids.push(id); }
      var rt = j.rate; if (!isObj(rt) || !(rt.tps === null || isNum(rt.tps, 0, 1e6)) || !isInt(rt.window_s, 0, 86400)) return null;
      if (!Array.isArray(j.sample) || j.sample.length > 50) return null;
      var sample = [];
      for (i = 0; i < j.sample.length; i++) { var s = j.sample[i];
        if (!isObj(s) || !isHex(s.txid) || !isInt(s.size, 1, 4e9) || !(s.fee === null || isInt(s.fee, 0, 1e11))) return null;
        sample.push({ id: s.txid, size: s.size, fee: s.fee }); }
      var fee = null;
      if (j.fee !== null) { if (!isObj(j.fee) || !isInt(j.fee.median_sats, 0, 1e11) || !isInt(j.fee.n, 1, 1e5)) return null; fee = { median_sats: j.fee.median_sats, n: j.fee.n, rate: j.fee.rate !== undefined && j.fee.rate !== null ? parseRate(j.fee.rate) : null }; }
      var bl = j.blocks; if (!Array.isArray(bl) || bl.length < 1 || bl.length > 50) return null;
      var blocks = [];
      for (i = 0; i < bl.length; i++) { var b = bl[i];
        if (!isObj(b) || !isInt(b.height, 0, 1e8) || !isHex(b.hash) || !(b.prev === null || isHex(b.prev)) || !isInt(b.time, GENESIS_T, tMax) ||
            !isInt(b.tx, 1, 1e10) || !(b.size === null || isInt(b.size, 80, 1e12))) return null;
        if (i === 0 && (b.height !== tp.height || b.hash !== tp.hash || b.time !== tp.time)) return null;
        if (i > 0 && (b.height !== blocks[i - 1].height - 1 || blocks[i - 1].prev !== b.hash)) return null;   // must be one linked chain
        blocks.push({ height: b.height, hash: b.hash, prev: b.prev, time: b.time, tx: b.tx, size: b.size }); }
      var td = j.today; if (!isObj(td) || !isInt(td.since, GENESIS_T, tMax) || td.since % 86400 !== 0 || !isInt(td.tx, 0, 1e12) || !isInt(td.blocks, 0, 2000) || typeof td.complete !== 'boolean') return null;
      var value = null;   // optional: absent on a stage-2 node (site must keep working); present = strictly checked
      if (j.value !== undefined) { var v = j.value;   // like net: an odd value block is dropped (null), it never takes the core page down
        if (isObj(v) && isInt(v.seen, 0, 1e9) && isInt(v.scanned, 0, v.seen) && isInt(v.window_s, 1, 86400)) {
          var top = valRows(v.top, 10, j.generated_ms, 3600e3), wh = valRows(v.whales, 20, j.generated_ms, 7200e3);
          if (top && wh) value = { seen: v.seen, scanned: v.scanned, windowS: v.window_s, top: top, whales: wh }; } }
      var net = j.net !== undefined ? parseNet(j.net, j.generated_ms, tp.height) : null;   // optional, own fallback (null), never blocks the page
      return { net: net, value: value, generated_ms: j.generated_ms, refresh_ms: j.refresh_ms,
        node: { blocks: n.blocks, headers: n.headers, vp: n.vp, synced: n.synced },
        tip: { height: tp.height, hash: tp.hash, time: tp.time }, mempool: { tx: mp.tx, bytes: mp.bytes },
        stream: { seq: st.seq, ids: ids, warm: st.warm, list: st.list }, rate: { tps: rt.tps, window_s: rt.window_s },
        sample: sample, fee: fee, blocks: blocks, today: { since: td.since, tx: td.tx, blocks: td.blocks, complete: td.complete } };
    } catch (e) { return null; }
  }
  var api = { parse: parse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.KallubiLiveNode = api;
})(typeof self !== 'undefined' ? self : this);
