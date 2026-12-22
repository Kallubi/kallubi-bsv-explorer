/* Kallubi Live-Wall · BSV-Kurs EUR/USD + 24h in der oberen Leiste (1208).
   Gleiche Quelle und Logik wie der Explorer (explorer.js, kxLoadPx): CoinGecko, gemeinsamer Cache 'kscan-px-cg'
   (5 min frisch, bis 24 h alt als "Stand"), CoinPaprika nur als Fallback. Ohne Daten: "–", nie 0 oder NaN.
   Nur textContent, kein innerHTML. */
(function () {
  'use strict';
  var box = document.getElementById('lwPx'); if (!box) return;
  var KEY = 'kscan-px-cg', TTL = 300000, MAXSTALE = 24 * 3600e3, EVERY = 300000;
  var PX = null, busy = false;
  function lang() { var l = document.documentElement.lang; if (l === 'de' || l === 'en') return l; try { var s = localStorage.getItem('kscan-lang'); if (s === 'de' || s === 'en') return s; } catch (e) {} return 'en'; }
  function num(v, d) { return new Intl.NumberFormat(lang() === 'de' ? 'de-DE' : 'en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).format(v); }
  function cache() { try { var o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && o.d && o.d.src === 'cg' && isFinite(o.t)) return o; } catch (e) {} return null; }
  function ok(v) { return typeof v === 'number' && Number.isFinite(v) && v > 0; }
  function numOrNaN(v) { return v == null || v === '' ? NaN : Number(v); }
  function timeoutSig(ms) { try { if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms); var c = new AbortController(); setTimeout(function () { c.abort(); }, ms); return c.signal; } catch (e) { return undefined; } }
  async function cg() {
    var r = await fetch('https://api.coingecko.com/api/v3/coins/bitcoin-cash-sv?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false', { signal: timeoutSig(10000) });
    if (!r.ok) throw 0; var m = (await r.json()).market_data; if (!m || !m.current_price) throw 0;
    var d = { src: 'cg' };
    ['eur', 'usd'].forEach(function (c) { var p = numOrNaN(m.current_price[c]); if (!ok(p)) return;
      d[c] = { p: p, pct: numOrNaN((m.price_change_percentage_24h_in_currency || {})[c]), abs: numOrNaN((m.price_change_24h_in_currency || {})[c]), hi: numOrNaN((m.high_24h || {})[c]), lo: numOrNaN((m.low_24h || {})[c]) }; });
    if (!d.eur && !d.usd) throw 0; return d;
  }
  async function pap() {
    var p = await fetch('https://api.coinpaprika.com/v1/tickers/bsv-bitcoin-sv?quotes=EUR,USD', { signal: timeoutSig(10000) });
    if (!p.ok) throw 0; var q = (await p.json()).quotes || {}, d = { src: 'pap' };
    [['eur', 'EUR'], ['usd', 'USD']].forEach(function (x) { var o = q[x[1]], pr = o ? numOrNaN(o.price) : NaN; if (ok(pr)) { var pc = numOrNaN(o.percent_change_24h); d[x[0]] = { p: pr, pct: pc, abs: Number.isFinite(pc) ? pr - pr / (1 + pc / 100) : NaN }; } });
    if (!d.eur && !d.usd) throw 0; return d;
  }
  async function load() {
    if (busy) return; busy = true;
    var c = cache(), now = Date.now();
    try {
      if (c && now - c.t < TTL) PX = { d: c.d, t: c.t };
      else {
        try { var d = await cg(); if (c && c.d) ['eur', 'usd'].forEach(function (k) { if (d[k] && c.d[k] && c.d[k].curve && !d[k].curve) d[k].curve = c.d[k].curve; });
          try { localStorage.setItem(KEY, JSON.stringify({ t: now, d: d })); } catch (e) {} PX = { d: d, t: now }; }
        catch (e) {
          if (c && now - c.t < MAXSTALE) PX = { d: c.d, t: c.t, stale: true };
          else { try { PX = { d: await pap(), t: now }; } catch (e2) { PX = { d: null, t: now }; } }
        }
      }
    } finally { busy = false; }
    render();
  }
  function render() {
    var de = lang() === 'de', any = false, srcs = [];
    [['eur', 'pxEurV', 'pxEurD'], ['usd', 'pxUsdV', 'pxUsdD']].forEach(function (x) {
      var d = PX && PX.d ? PX.d[x[0]] : null, v = document.getElementById(x[1]), ch = document.getElementById(x[2]);
      if (d && ok(d.p)) {
        any = true;
        /* 1208 Symbolstellung: DE Zeichen hinter der Zahl (12,92 \u20ac / 14,02 $), EN Zeichen vor der Zahl (\u20ac12.93 / $14.03) */
        var sym = x[0] === 'usd' ? '$' : '\u20ac';
        v.textContent = de ? num(d.p, 2) + ' ' + sym : sym + num(d.p, 2);
        if (typeof d.pct === 'number' && isFinite(d.pct)) {
          var up = d.pct >= 0; ch.textContent = (up ? '\u25b2 +' : '\u25bc \u2212') + num(Math.abs(d.pct), 2) + ' %';
          ch.className = 'lw-px-d ' + (up ? 'up' : 'dn');
        } else { ch.textContent = ''; ch.className = 'lw-px-d'; }
      } else { v.textContent = '\u2013'; ch.textContent = ''; ch.className = 'lw-px-d'; }
    });
    var src = PX && PX.d ? PX.d.src : null;
    var lbl = !any ? (de ? 'Kursdaten gerade nicht verf\u00fcgbar' : 'Price data currently unavailable')
      : src === 'pap' ? (de ? 'Preisdaten: CoinPaprika (Fallback)' : 'Price data: CoinPaprika (fallback)') : (de ? 'Preisdaten: CoinGecko' : 'Price data: CoinGecko');
    if (any && src === 'cg' && PX.stale) lbl += ' \u00b7 ' + (de ? 'Stand ' : 'as of ') + new Date(PX.t).toLocaleTimeString(de ? 'de-DE' : 'en-US', { hour: '2-digit', minute: '2-digit' }) + (de ? ' (CoinGecko gerade nicht erreichbar)' : ' (CoinGecko currently unreachable)');
    var title = (de ? 'BSV-Kurs \u00b7 24 h \u00b7 ' : 'BSV price \u00b7 24h \u00b7 ') + lbl;
    box.title = title; box.setAttribute('aria-label', title);
    box.setAttribute('data-state', any ? (PX.stale ? 'stale' : 'ok') : 'none');
  }
  render();
  if (!window.KALLUBI_OFFLINE) {
    load();
    setInterval(function () { if (!document.hidden) load(); }, EVERY);
    document.addEventListener('visibilitychange', function () { if (!document.hidden && (!PX || Date.now() - PX.t > TTL)) load(); });
  }
  new MutationObserver(render).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
})();
