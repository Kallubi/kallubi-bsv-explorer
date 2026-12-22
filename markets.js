/* Kallubi BSV Explorer · Markets Tab (CoinMarketCap-style)
   Lazy-loaded on first open of panel-markets. Zero XSS, DE/EN live i18n, Dark/Light via tokens.css. */
(function () {
  'use strict';

  var MKT_I18N = {
    en: {
      tabMarkets: 'Markets',
      mktTitle: 'BSV Markets',
      mktSub: 'Live Bitcoin SV market overview, exchanges, and Top 100 comparison',
      mktRank: 'Rank #{r}',
      mktRefresh: 'Refresh',
      mktLoading: 'Loading market data…',
      mktUpdated: 'Updated {t}',
      mktStale: 'Cached',
      mktErr: 'Market data temporarily unavailable.',
      mktRetry: 'Retry',
      mktKpiPrice: 'BSV Price',
      mktKpiCap: 'Market Cap',
      mktKpiVol: '24h Volume',
      mktKpiSupply: 'Circulating Supply',
      mktKpiAth: 'All-Time High / Low',
      mktHighLow: '24h H {h} · L {l}',
      mktMaxSup: '{p}% of {m}',
      mktAthLbl: 'ATH',
      mktAtlLbl: 'ATL',
      mktChartTitle: 'BSV Price Chart',
      mktChartLow: 'Low',
      mktChartHigh: 'High',
      mktChartChg: 'Change',
      mktExTitle: 'BSV Exchanges & Trading Pairs',
      mktExCount: '{e} exchanges · {p} pairs',
      mktExSearch: 'Filter exchange or pair…',
      mktExColEx: 'Exchange',
      mktExColPair: 'Pair',
      mktExColPx: 'Price (USD)',
      mktExColVol: '24h Volume',
      mktExColShare: 'Share',
      mktExColLink: 'Market',
      mktExOpen: 'Trade ↗',
      mktExShowAll: 'Show all ({n})',
      mktExShowLess: 'Show top 12',
      mktTopTitle: 'Top 100 Cryptocurrencies',
      mktTopPinned: 'BSV pinned',
      mktTopSearch: 'Search coin or symbol…',
      mktTopColRank: '#',
      mktTopColCoin: 'Coin',
      mktTopColPx: 'Price',
      mktTopCol24h: '24h %',
      mktTopCol7d: '7d %',
      mktTopColCap: 'Market Cap',
      mktTopColVol: '24h Volume',
      mktTopColSpark: '7d Chart',
      mktPinBadge: 'BSV',
      mktNoMatch: 'No matching entries found.',
      mktAttr: 'Market data: CoinGecko & CoinPaprika',
      mktVolCapRatio: 'Vol/Cap {p}%',
    },
    de: {
      tabMarkets: 'Märkte',
      mktTitle: 'BSV Märkte',
      mktSub: 'Live-Marktübersicht für Bitcoin SV, Börsen und Top-100-Vergleich',
      mktRank: 'Rang #{r}',
      mktRefresh: 'Aktualisieren',
      mktLoading: 'Marktdaten werden geladen…',
      mktUpdated: 'Stand {t}',
      mktStale: 'Zwischenstand',
      mktErr: 'Marktdaten vorübergehend nicht verfügbar.',
      mktRetry: 'Erneut versuchen',
      mktKpiPrice: 'BSV-Kurs',
      mktKpiCap: 'Marktkapitalisierung',
      mktKpiVol: '24h-Volumen',
      mktKpiSupply: 'Umlaufmenge',
      mktKpiAth: 'Allzeithoch / -tief',
      mktHighLow: '24h H {h} · T {l}',
      mktMaxSup: '{p} % von {m}',
      mktAthLbl: 'ATH',
      mktAtlLbl: 'ATL',
      mktChartTitle: 'BSV-Kursverlauf',
      mktChartLow: 'Tief',
      mktChartHigh: 'Hoch',
      mktChartChg: 'Veränderung',
      mktExTitle: 'BSV-Börsen & Handelspaare',
      mktExCount: '{e} Börsen · {p} Paare',
      mktExSearch: 'Börse oder Paar filtern…',
      mktExColEx: 'Börse',
      mktExColPair: 'Paar',
      mktExColPx: 'Kurs (USD)',
      mktExColVol: '24h-Volumen',
      mktExColShare: 'Anteil',
      mktExColLink: 'Börse',
      mktExOpen: 'Handeln ↗',
      mktExShowAll: 'Alle anzeigen ({n})',
      mktExShowLess: 'Top 12 anzeigen',
      mktTopTitle: 'Top-100-Kryptowährungen',
      mktTopPinned: 'BSV angeheftet',
      mktTopSearch: 'Coin oder Kürzel suchen…',
      mktTopColRank: '#',
      mktTopColCoin: 'Coin',
      mktTopColPx: 'Kurs',
      mktTopCol24h: '24h %',
      mktTopCol7d: '7T %',
      mktTopColCap: 'Marktkap.',
      mktTopColVol: '24h-Volumen',
      mktTopColSpark: '7T-Trend',
      mktPinBadge: 'BSV',
      mktNoMatch: 'Keine passenden Einträge gefunden.',
      mktAttr: 'Marktdaten: CoinGecko & CoinPaprika',
      mktVolCapRatio: 'Vol/Kap {p} %',
    },
  };

  if (typeof I18N !== 'undefined' && I18N.en && I18N.de) {
    Object.assign(I18N.en, MKT_I18N.en);
    Object.assign(I18N.de, MKT_I18N.de);
  }

  function curLang() {
    var l = (typeof lang === 'string' ? lang : document.documentElement.lang) || 'en';
    return l.toLowerCase().indexOf('de') === 0 ? 'de' : 'en';
  }
  function locTag() { return curLang() === 'de' ? 'de-DE' : 'en-US'; }
  function mt(key, vars) {
    var dict = MKT_I18N[curLang()] || MKT_I18N.en;
    var s = dict[key] || MKT_I18N.en[key] || key;
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        s = s.split('{' + k + '}').join(String(vars[k]));
      });
    }
    return s;
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function safeUrl(u) {
    if (typeof u !== 'string') return '';
    var s = u.trim();
    if (!/^https:\/\//i.test(s) || s.length > 500) return '';
    try {
      var parsed = new URL(s);
      return parsed.protocol === 'https:' ? parsed.toString() : '';
    } catch (e) { return ''; }
  }
  function isFin(v) { return v !== null && v !== undefined && v !== '' && isFinite(Number(v)); }

  function fmtCur(val, vs, maxFrac) {
    if (!isFin(val)) return '–';
    var n = Number(val);
    var cur = (vs || state.vs).toUpperCase();
    var abs = Math.abs(n);
    var minD = 2, maxD = maxFrac != null ? maxFrac : (abs >= 100 ? 2 : abs >= 1 ? 2 : abs >= 0.01 ? 4 : 6);
    if (maxD < minD) minD = maxD;
    try {
      return new Intl.NumberFormat(locTag(), {
        style: 'currency', currency: cur, minimumFractionDigits: minD, maximumFractionDigits: maxD
      }).format(n);
    } catch (e) {
      return (cur === 'EUR' ? '€' : '$') + n.toFixed(maxD);
    }
  }
  function fmtCompactCur(val, vs) {
    if (!isFin(val)) return '–';
    var n = Number(val);
    var cur = (vs || state.vs).toUpperCase();
    var sym = cur === 'EUR' ? '€' : '$';
    var abs = Math.abs(n);
    var isDe = curLang() === 'de';
    var div = 1, suf = '';
    if (abs >= 1e12) { div = 1e12; suf = isDe ? ' Bio.' : 'T'; }
    else if (abs >= 1e9) { div = 1e9; suf = isDe ? ' Mrd.' : 'B'; }
    else if (abs >= 1e6) { div = 1e6; suf = isDe ? ' Mio.' : 'M'; }
    else if (abs >= 1e3) { div = 1e3; suf = 'K'; }
    var numStr = (n / div).toLocaleString(locTag(), { maximumFractionDigits: div > 1 ? 2 : 0 });
    return isDe ? (numStr + suf + ' ' + sym) : (sym + numStr + suf);
  }
  function fmtSupply(val) {
    var n = Number(val), de = curLang() === 'de';
    if (n >= 1e6) { var v = n / 1e6; var str = v.toLocaleString(locTag(), { maximumFractionDigits: v % 1 === 0 ? 0 : 2 }); return de ? str + ' Mio.' : str + 'M'; }
    return fmtNum(n, 0);
  }
  function fmtNum(val, dec) {
    if (!isFin(val)) return '–';
    return Number(val).toLocaleString(locTag(), { maximumFractionDigits: dec == null ? 0 : dec });
  }
  function fmtPct(val) {
    if (!isFin(val)) return '–';
    var n = Number(val);
    var sign = n > 0 ? '+' : '';
    return sign + n.toLocaleString(locTag(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' %';
  }
  function pctClass(val) {
    if (!isFin(val)) return 'flat';
    var n = Number(val);
    return n > 0 ? 'up' : n < 0 ? 'dn' : 'flat';
  }
  function chgSpan(val) {
    if (!isFin(val)) return '<span class="mkt-chg-flat">–</span>';
    var n = Number(val);
    var cls = n > 0 ? 'mkt-chg-up' : n < 0 ? 'mkt-chg-dn' : 'mkt-chg-flat';
    var arrow = n > 0 ? '▲ ' : n < 0 ? '▼ ' : '';
    return '<span class="' + cls + '">' + arrow + esc(fmtPct(n)) + '</span>';
  }
  function fmtDateShort(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString(locTag(), { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function fmtTime(epochSec) {
    if (!isFin(epochSec)) return '';
    var d = new Date(Number(epochSec) * 1000);
    return d.toLocaleTimeString(locTag(), { hour: '2-digit', minute: '2-digit' });
  }

  function fetchWithTimeout(url, ms) {
    var ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ac ? setTimeout(function () { ac.abort(); }, ms || 10000) : null;
    return fetch(url, ac ? { signal: ac.signal, headers: { Accept: 'application/json' } } : { headers: { Accept: 'application/json' } })
      .then(function (r) {
        if (timer) clearTimeout(timer);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }, function (err) {
        if (timer) clearTimeout(timer);
        throw err;
      });
  }

  var state = {
    mounted: false,
    loaded: false,
    loading: false,
    vs: curLang() === 'de' ? 'eur' : 'usd',
    vsUserSet: false,
    range: '7d',
    coin: null,
    chart: null,
    exchanges: null,
    top: null,
    updated: null,
    stale: false,
    errCoin: false,
    errChart: false,
    errEx: false,
    errTop: false,
    exSearch: '',
    exSort: { col: 'sharePct', dir: -1 },
    exShowAll: false,
    topSearch: '',
    topSort: { col: 'rank', dir: 1 },
    topLimit: 25,
    chartCache: {},
  };

  function panelEl() { return document.getElementById('panel-markets'); }
  function isOpen() { var p = panelEl(); return !!p && !p.classList.contains('hidden'); }

  function ensureShell() {
    var p = panelEl();
    if (!p || state.mounted) return;
    state.mounted = true;
    p.innerHTML =
      '<div class="mkt-head">' +
        '<div class="mkt-head-left">' +
          '<div class="mkt-title-row"><h2 class="mkt-title" id="mktTitle"></h2><span class="mkt-rank-pill hidden" id="mktRankPill"></span></div>' +
          '<p class="mkt-sub" id="mktSub"></p>' +
        '</div>' +
        '<div class="mkt-controls">' +
          '<div class="mkt-seg" role="group" aria-label="Currency">' +
            '<button type="button" class="mkt-seg-btn" data-vs="eur" id="mktVsEur">EUR</button>' +
            '<button type="button" class="mkt-seg-btn" data-vs="usd" id="mktVsUsd">USD</button>' +
          '</div>' +
          '<button type="button" class="mkt-refresh" id="mktRefreshBtn">↻ <span id="mktRefreshTxt"></span></button>' +
          '<div class="mkt-meta" id="mktMeta"></div>' +
        '</div>' +
      '</div>' +
      '<div class="mkt-kpis" id="mktKpis"></div>' +
      '<div class="mkt-card">' +
        '<div class="mkt-card-head">' +
          '<h3 class="mkt-card-title" id="mktChartTitle"></h3>' +
          '<div class="mkt-seg" role="group" aria-label="Chart range" id="mktRangeSeg">' +
            '<button type="button" class="mkt-seg-btn" data-range="24h">24H</button>' +
            '<button type="button" class="mkt-seg-btn" data-range="7d">7D</button>' +
            '<button type="button" class="mkt-seg-btn" data-range="30d">30D</button>' +
            '<button type="button" class="mkt-seg-btn" data-range="1y">1Y</button>' +
          '</div>' +
        '</div>' +
        '<div class="mkt-chart-wrap" id="mktChartWrap"></div>' +
        '<div class="mkt-chart-stats hidden" id="mktChartStats"></div>' +
      '</div>' +
      '<div class="mkt-card">' +
        '<div class="mkt-card-head">' +
          '<h3 class="mkt-card-title"><span id="mktExTitle"></span><span class="mkt-count-chip hidden" id="mktExChip"></span></h3>' +
          '<div class="mkt-card-tools">' +
            '<input type="search" class="mkt-search" id="mktExSearch" autocomplete="off"/>' +
          '</div>' +
        '</div>' +
        '<div class="mkt-tbl-wrap" id="mktExWrap"></div>' +
        '<div class="mkt-foot-btn-row hidden" id="mktExMoreRow"><button type="button" class="mkt-more-btn" id="mktExMoreBtn"></button></div>' +
      '</div>' +
      '<div class="mkt-card">' +
        '<div class="mkt-card-head">' +
          '<h3 class="mkt-card-title"><span id="mktTopTitle"></span><span class="mkt-count-chip" id="mktTopChip"></span></h3>' +
          '<div class="mkt-card-tools">' +
            '<input type="search" class="mkt-search" id="mktTopSearch" autocomplete="off"/>' +
            '<div class="mkt-seg" role="group" aria-label="Rows" id="mktLimitSeg">' +
              '<button type="button" class="mkt-seg-btn" data-limit="25">25</button>' +
              '<button type="button" class="mkt-seg-btn" data-limit="50">50</button>' +
              '<button type="button" class="mkt-seg-btn" data-limit="100">100</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="mkt-tbl-wrap" id="mktTopWrap"></div>' +
      '</div>' +
      '<p class="mkt-attr" id="mktAttr"></p>';

    // Bind controls
    document.getElementById('mktVsEur').addEventListener('click', function () { setCurrency('eur', true); });
    document.getElementById('mktVsUsd').addEventListener('click', function () { setCurrency('usd', true); });
    document.getElementById('mktRefreshBtn').addEventListener('click', function () { loadAll(true); });

    document.querySelectorAll('#mktRangeSeg .mkt-seg-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var r = btn.getAttribute('data-range');
        if (r && r !== state.range) {
          state.range = r;
          syncButtons();
          loadChart(false);
        }
      });
    });

    document.querySelectorAll('#mktLimitSeg .mkt-seg-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var lim = Number(btn.getAttribute('data-limit')) || 25;
        state.topLimit = lim;
        syncButtons();
        renderTop();
      });
    });

    var exS = document.getElementById('mktExSearch');
    exS.addEventListener('input', function () { state.exSearch = exS.value.trim().toLowerCase(); renderExchanges(); });

    var exMore = document.getElementById('mktExMoreBtn');
    exMore.addEventListener('click', function () { state.exShowAll = !state.exShowAll; renderExchanges(); });

    var topS = document.getElementById('mktTopSearch');
    topS.addEventListener('input', function () { state.topSearch = topS.value.trim().toLowerCase(); renderTop(); });

    renderLabels();
    syncButtons();
  }

  function syncButtons() {
    var eur = document.getElementById('mktVsEur');
    var usd = document.getElementById('mktVsUsd');
    if (eur) eur.classList.toggle('active', state.vs === 'eur');
    if (usd) usd.classList.toggle('active', state.vs === 'usd');
    document.querySelectorAll('#mktRangeSeg .mkt-seg-btn').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-range') === state.range);
    });
    document.querySelectorAll('#mktLimitSeg .mkt-seg-btn').forEach(function (b) {
      b.classList.toggle('active', Number(b.getAttribute('data-limit')) === state.topLimit);
    });
  }

  function renderLabels() {
    if (!state.mounted) return;
    var set = function (id, txt) { var el = document.getElementById(id); if (el) el.textContent = txt; };
    set('mktTitle', mt('mktTitle'));
    set('mktSub', mt('mktSub'));
    set('mktRefreshTxt', mt('mktRefresh'));
    set('mktChartTitle', mt('mktChartTitle'));
    set('mktExTitle', mt('mktExTitle'));
    set('mktTopTitle', mt('mktTopTitle'));
    set('mktTopChip', mt('mktTopPinned'));
    set('mktAttr', mt('mktAttr'));
    var exS = document.getElementById('mktExSearch');
    if (exS) exS.placeholder = mt('mktExSearch');
    var topS = document.getElementById('mktTopSearch');
    if (topS) topS.placeholder = mt('mktTopSearch');
    renderMeta();
  }

  function renderMeta() {
    var meta = document.getElementById('mktMeta');
    if (!meta) return;
    var parts = [];
    if (state.updated) parts.push('<span>' + esc(mt('mktUpdated', { t: fmtTime(state.updated) })) + '</span>');
    if (state.stale) parts.push('<span class="mkt-stale-badge">' + esc(mt('mktStale')) + '</span>');
    meta.innerHTML = parts.join('');
  }

  function setCurrency(vs, userInitiated) {
    if (userInitiated) state.vsUserSet = true;
    if (state.vs === vs) return;
    state.vs = vs;
    syncButtons();
    renderKpis();
    loadChart(false);
    loadTop(false);
  }

  /* ==================== Renderers ==================== */

  function renderKpis() {
    var box = document.getElementById('mktKpis');
    if (!box) return;
    var pill = document.getElementById('mktRankPill');
    if (!state.coin) {
      if (pill) pill.classList.add('hidden');
      box.innerHTML = state.errCoin
        ? '<div class="mkt-kpi mkt-kpi-hero"><div class="mkt-err">' + esc(mt('mktErr')) + '</div></div>'
        : '<div class="mkt-kpi mkt-kpi-hero"><div class="mkt-loading">' + esc(mt('mktLoading')) + '</div></div>';
      return;
    }
    var c = state.coin;
    var isEur = state.vs === 'eur';
    var px = isEur ? c.priceEur : c.priceUsd;
    var chg24 = isEur ? c.change24hEur : c.change24hUsd;
    var chg7 = isEur ? c.change7dEur : c.change7dUsd;
    var mcap = isEur ? c.marketCapEur : c.marketCapUsd;
    var vol = isEur ? c.volume24hEur : c.volume24hUsd;
    var hi = isEur ? c.high24hEur : c.high24hUsd;
    var lo = isEur ? c.low24hEur : c.low24hUsd;
    var ath = isEur ? c.athEur : c.athUsd;
    var atl = isEur ? c.atlEur : c.atlUsd;

    if (pill) {
      if (isFin(c.rank)) {
        pill.textContent = mt('mktRank', { r: fmtNum(c.rank) });
        pill.classList.remove('hidden');
      } else {
        pill.classList.add('hidden');
      }
    }

    var supPct = (isFin(c.circulatingSupply) && isFin(c.maxSupply) && c.maxSupply > 0)
      ? Math.min(100, Math.max(0, (c.circulatingSupply / c.maxSupply) * 100))
      : null;
    var volCap = (isFin(vol) && isFin(mcap) && mcap > 0) ? ((vol / mcap) * 100).toFixed(2) : null;

    var heroSub = [];
    if (isFin(c.priceBtc)) heroSub.push('<span>' + esc(Number(c.priceBtc).toFixed(6)) + ' BTC</span>');
    if (isFin(hi) && isFin(lo)) heroSub.push('<span>' + esc(mt('mktHighLow', { h: fmtCur(hi, state.vs, 2), l: fmtCur(lo, state.vs, 2) })) + '</span>');

    box.innerHTML =
      '<div class="mkt-kpi mkt-kpi-hero">' +
        '<div class="mkt-kpi-lbl">' + esc(mt('mktKpiPrice')) + '</div>' +
        '<div class="mkt-kpi-price">' + esc(fmtCur(px, state.vs, 2)) + '</div>' +
        '<div class="mkt-pills">' +
          '<span class="mkt-pill ' + pctClass(chg24) + '">24h ' + esc(fmtPct(chg24)) + '</span>' +
          (isFin(chg7) ? '<span class="mkt-pill ' + pctClass(chg7) + '">7d ' + esc(fmtPct(chg7)) + '</span>' : '') +
        '</div>' +
        (heroSub.length ? '<div class="mkt-kpi-sub">' + heroSub.join('') + '</div>' : '') +
      '</div>' +
      '<div class="mkt-kpi">' +
        '<div class="mkt-kpi-lbl">' + esc(mt('mktKpiCap')) + '</div>' +
        '<div class="mkt-kpi-val">' + esc(fmtCompactCur(mcap, state.vs)) + '</div>' +
        '<div class="mkt-kpi-sub">' + (isFin(c.rank) ? esc(mt('mktRank', { r: fmtNum(c.rank) })) : '–') + '</div>' +
      '</div>' +
      '<div class="mkt-kpi">' +
        '<div class="mkt-kpi-lbl">' + esc(mt('mktKpiVol')) + '</div>' +
        '<div class="mkt-kpi-val">' + esc(fmtCompactCur(vol, state.vs)) + '</div>' +
        '<div class="mkt-kpi-sub">' + (volCap ? esc(mt('mktVolCapRatio', { p: volCap })) : '–') + '</div>' +
      '</div>' +
      '<div class="mkt-kpi">' +
        '<div class="mkt-kpi-lbl">' + esc(mt('mktKpiSupply')) + '</div>' +
        '<div class="mkt-kpi-val mkt-nowrap"' + (isFin(c.circulatingSupply) ? ' title="' + esc(fmtNum(c.circulatingSupply, 0) + ' BSV') + '"' : '') + '>' + esc(isFin(c.circulatingSupply) ? fmtSupply(c.circulatingSupply) + ' BSV' : '–') + '</div>' +
        (supPct !== null
          ? '<div class="mkt-bar"><div class="mkt-bar-fill" style="width:' + supPct.toFixed(1) + '%"></div></div>' +
            '<div class="mkt-kpi-sub mkt-nowrap">' + esc(mt('mktMaxSup', { m: fmtSupply(c.maxSupply), p: supPct.toLocaleString(locTag(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) })) + '</div>'
          : '<div class="mkt-kpi-sub">–</div>') +
      '</div>' +
      '<div class="mkt-kpi">' +
        '<div class="mkt-kpi-lbl">' + esc(mt('mktKpiAth')) + '</div>' +
        '<div class="mkt-kpi-val">' + esc(fmtCur(ath, state.vs, 2)) + '</div>' +
        '<div class="mkt-kpi-sub">' +
          '<span>' + esc(mt('mktAthLbl')) + (c.athDate ? ' · ' + esc(fmtDateShort(c.athDate)) : '') + '</span>' +
          (isFin(atl) ? '<span>' + esc(mt('mktAtlLbl')) + ': ' + esc(fmtCur(atl, state.vs, 2)) + '</span>' : '') +
        '</div>' +
      '</div>';
  }

  function renderChart() {
    var wrap = document.getElementById('mktChartWrap');
    var stats = document.getElementById('mktChartStats');
    if (!wrap) return;
    var ch = state.chart;
    if (!ch || !Array.isArray(ch.points) || ch.points.length < 2) {
      if (stats) stats.classList.add('hidden');
      wrap.innerHTML = state.errChart
        ? '<div class="mkt-err">' + esc(mt('mktErr')) + '</div>'
        : '<div class="mkt-loading">' + esc(mt('mktLoading')) + '</div>';
      return;
    }

    var pts = ch.points;
    var W = 920, H = 250, pl = 68, pr = 16, pt = 14, pb = 28;
    var cw = W - pl - pr, chH = H - pt - pb;
    var mn = ch.min, mx = ch.max;
    var pad = (mx - mn) * 0.1 || Math.abs(mx) * 0.02 || 0.5;
    var lo = Math.max(0, mn - pad), hi = mx + pad;
    if (hi <= lo) hi = lo + 1;

    var xOf = function (i) { return pl + (i / (pts.length - 1)) * cw; };
    var yOf = function (v) { return pt + (1 - (v - lo) / (hi - lo)) * chH; };

    var grid = '';
    var yTicks = 4;
    for (var g = 0; g <= yTicks; g++) {
      var val = lo + ((hi - lo) * g) / yTicks;
      var yy = yOf(val).toFixed(1);
      grid += '<line class="mkt-chart-grid" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + yy + '" y2="' + yy + '"/>';
      grid += '<text class="mkt-chart-ax" x="' + (pl - 8) + '" y="' + (+yy + 4) + '" text-anchor="end">' + esc(fmtCur(val, state.vs, 2)) + '</text>';
    }

    var xTicks = 5;
    for (var k = 0; k <= xTicks; k++) {
      var idx = Math.round((k * (pts.length - 1)) / xTicks);
      var xx = xOf(idx).toFixed(1);
      var d = new Date(pts[idx][0]);
      var lbl = state.range === '24h'
        ? d.toLocaleTimeString(locTag(), { hour: '2-digit', minute: '2-digit' })
        : state.range === '1y'
          ? d.toLocaleDateString(locTag(), { month: 'short', year: '2-digit' })
          : d.toLocaleDateString(locTag(), { day: '2-digit', month: '2-digit' });
      var anchor = k === 0 ? 'start' : k === xTicks ? 'end' : 'middle';
      grid += '<text class="mkt-chart-ax" x="' + xx + '" y="' + (H - 6) + '" text-anchor="' + anchor + '">' + esc(lbl) + '</text>';
    }

    var pathParts = [];
    for (var i = 0; i < pts.length; i++) {
      pathParts.push((i === 0 ? 'M' : 'L') + xOf(i).toFixed(1) + ',' + yOf(pts[i][1]).toFixed(1));
    }
    var lineD = pathParts.join(' ');
    var areaD = lineD + ' L' + xOf(pts.length - 1).toFixed(1) + ',' + (pt + chH).toFixed(1) + ' L' + xOf(0).toFixed(1) + ',' + (pt + chH).toFixed(1) + ' Z';

    wrap.innerHTML =
      '<div class="mkt-chart-tip hidden" id="mktChartTip"></div>' +
      '<svg class="mkt-chart-svg" id="mktChartSvg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(mt('mktChartTitle')) + '">' +
        '<defs><linearGradient id="mktGoldGrad" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0%" style="stop-color:var(--gold);stop-opacity:.32"/>' +
          '<stop offset="100%" style="stop-color:var(--gold);stop-opacity:0"/>' +
        '</linearGradient></defs>' +
        grid +
        '<path d="' + areaD + '" fill="url(#mktGoldGrad)"/>' +
        '<path class="mkt-chart-line" d="' + lineD + '"/>' +
        '<line class="mkt-chart-xhair hidden" id="mktXhair" x1="0" x2="0" y1="' + pt + '" y2="' + (pt + chH) + '"/>' +
        '<circle class="mkt-chart-dot hidden" id="mktDot" cx="0" cy="0" r="4.5"/>' +
        '<rect id="mktHit" x="' + pl + '" y="' + pt + '" width="' + cw + '" height="' + chH + '" fill="transparent"/>' +
      '</svg>';

    if (stats) {
      stats.classList.remove('hidden');
      stats.innerHTML =
        '<span>' + esc(mt('mktChartLow')) + ': <b>' + esc(fmtCur(ch.min, state.vs, 2)) + '</b></span>' +
        '<span>' + esc(mt('mktChartHigh')) + ': <b>' + esc(fmtCur(ch.max, state.vs, 2)) + '</b></span>' +
        '<span>' + esc(mt('mktChartChg')) + ' (' + esc(state.range.toUpperCase()) + '): ' + chgSpan(ch.changePct) + '</span>';
    }

    // Bind interactive hover/touch crosshair
    var svg = document.getElementById('mktChartSvg');
    var hit = document.getElementById('mktHit');
    var xh = document.getElementById('mktXhair');
    var dot = document.getElementById('mktDot');
    var tip = document.getElementById('mktChartTip');

    function showAt(clientX) {
      var rect = svg.getBoundingClientRect();
      if (!rect.width) return;
      var sx = ((clientX - rect.left) / rect.width) * W;
      var frac = Math.max(0, Math.min(1, (sx - pl) / cw));
      var idx = Math.round(frac * (pts.length - 1));
      var ptData = pts[idx];
      var cx = xOf(idx);
      var cy = yOf(ptData[1]);
      xh.setAttribute('x1', cx.toFixed(1));
      xh.setAttribute('x2', cx.toFixed(1));
      xh.classList.remove('hidden');
      dot.setAttribute('cx', cx.toFixed(1));
      dot.setAttribute('cy', cy.toFixed(1));
      dot.classList.remove('hidden');
      var dt = new Date(ptData[0]).toLocaleString(locTag(), {
        day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
      });
      tip.innerHTML = '<b>' + esc(fmtCur(ptData[1], state.vs, 2)) + '</b><span>' + esc(dt) + '</span>';
      tip.classList.remove('hidden');
      var tipLeft = ((cx / W) * rect.width);
      tip.style.left = Math.max(8, Math.min(rect.width - 165, tipLeft > rect.width * 0.65 ? tipLeft - 160 : tipLeft + 12)) + 'px';
    }
    function hideTip() {
      xh.classList.add('hidden');
      dot.classList.add('hidden');
      tip.classList.add('hidden');
    }
    hit.addEventListener('mousemove', function (e) { showAt(e.clientX); });
    hit.addEventListener('mouseleave', hideTip);
    hit.addEventListener('touchstart', function (e) { if (e.touches && e.touches[0]) showAt(e.touches[0].clientX); }, { passive: true });
    hit.addEventListener('touchmove', function (e) { if (e.touches && e.touches[0]) showAt(e.touches[0].clientX); }, { passive: true });
    hit.addEventListener('touchend', hideTip);
  }

  function sortIcon(sortState, col) {
    if (sortState.col !== col) return '';
    return sortState.dir > 0 ? ' ▲' : ' ▼';
  }

  function renderExchanges() {
    var wrap = document.getElementById('mktExWrap');
    var chip = document.getElementById('mktExChip');
    var moreRow = document.getElementById('mktExMoreRow');
    var moreBtn = document.getElementById('mktExMoreBtn');
    if (!wrap) return;
    if (!state.exchanges || !Array.isArray(state.exchanges.markets)) {
      if (chip) chip.classList.add('hidden');
      if (moreRow) moreRow.classList.add('hidden');
      wrap.innerHTML = state.errEx
        ? '<div class="mkt-err">' + esc(mt('mktErr')) + '</div>'
        : '<div class="mkt-loading">' + esc(mt('mktLoading')) + '</div>';
      return;
    }

    var ex = state.exchanges;
    if (chip) {
      chip.textContent = mt('mktExCount', { e: fmtNum(ex.exchangeCount), p: fmtNum(ex.pairCount) });
      chip.classList.remove('hidden');
    }

    var rows = ex.markets.slice();
    if (state.exSearch) {
      rows = rows.filter(function (m) {
        return m.exchange.toLowerCase().indexOf(state.exSearch) >= 0 || m.pair.toLowerCase().indexOf(state.exSearch) >= 0;
      });
    }

    var sCol = state.exSort.col, sDir = state.exSort.dir;
    rows.sort(function (a, b) {
      var av = a[sCol], bv = b[sCol];
      if (typeof av === 'string' || typeof bv === 'string') return String(av || '').localeCompare(String(bv || '')) * sDir;
      return ((Number(av) || 0) - (Number(bv) || 0)) * sDir;
    });

    var totalFiltered = rows.length;
    var visible = (state.exShowAll || state.exSearch) ? rows : rows.slice(0, 12);

    if (moreRow && moreBtn) {
      if (!state.exSearch && totalFiltered > 12) {
        moreRow.classList.remove('hidden');
        moreBtn.textContent = state.exShowAll ? mt('mktExShowLess') : mt('mktExShowAll', { n: totalFiltered });
      } else {
        moreRow.classList.add('hidden');
      }
    }

    if (!visible.length) {
      wrap.innerHTML = '<div class="mkt-loading">' + esc(mt('mktNoMatch')) + '</div>';
      return;
    }

    var th = function (col, lbl, isNum) {
      return '<th class="sortable' + (isNum ? ' num' : '') + (sCol === col ? ' sorted' : '') + '" data-ex-sort="' + col + '">' +
        esc(lbl) + sortIcon(state.exSort, col) + '</th>';
    };

    var html = '<table class="mkt-tbl mkt-mob-cards"><thead><tr>' +
      th('exchange', mt('mktExColEx'), false) +
      th('pair', mt('mktExColPair'), false) +
      th('priceUsd', mt('mktExColPx'), true) +
      th('volume24hUsd', mt('mktExColVol'), true) +
      th('sharePct', mt('mktExColShare'), true) +
      '<th class="num">' + esc(mt('mktExColLink')) + '</th>' +
      '</tr></thead><tbody>';

    for (var i = 0; i < visible.length; i++) {
      var m = visible[i];
      var abbr = m.exchange.replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || 'EX';
      var link = safeUrl(m.url);
      var shareW = Math.min(100, Math.max(0, Number(m.sharePct) || 0));
      html += '<tr>' +
        '<td><div class="mkt-ex-name"><span class="mkt-ex-ico">' + esc(abbr) + '</span><span>' + esc(m.exchange) + '</span></div></td>' +
        '<td class="mkt-pair">' + esc(m.pair) + '</td>' +
        '<td class="num">' + esc(fmtCur(m.priceUsd, 'usd', 2)) + '</td>' +
        '<td class="num">' + esc(fmtCompactCur(m.volume24hUsd, 'usd')) + '</td>' +
        '<td class="num mkt-m-hide"><span class="mkt-share-wrap"><span class="mkt-share-bar"><span class="mkt-share-fill" style="width:' + shareW.toFixed(1) + '%"></span></span><span>' + esc((Number(m.sharePct) || 0).toFixed(2)) + ' %</span></span></td>' +
        '<td class="num mkt-m-full"><span class="mkt-sub mkt-m-only">' + esc((Number(m.sharePct) || 0).toFixed(2)) + ' %</span>' +
          (link ? '<a class="mkt-link" href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">' + esc(mt('mktExOpen')) + '</a>' : '<span class="mkt-chg-flat">–</span>') +
        '</td>' +
      '</tr>';
    }
    html += '</tbody></table>';
    wrap.innerHTML = html;

    wrap.querySelectorAll('th[data-ex-sort]').forEach(function (el) {
      el.addEventListener('click', function () {
        var col = el.getAttribute('data-ex-sort');
        if (state.exSort.col === col) state.exSort.dir *= -1;
        else { state.exSort.col = col; state.exSort.dir = (col === 'exchange' || col === 'pair') ? 1 : -1; }
        renderExchanges();
      });
    });
  }

  function sparkSvg(arr, chg7d) {
    if (!Array.isArray(arr) || arr.length < 2) return '<span class="mkt-chg-flat">–</span>';
    var mn = Infinity, mx = -Infinity;
    for (var i = 0; i < arr.length; i++) {
      var v = Number(arr[i]);
      if (v < mn) mn = v;
      if (v > mx) mx = v;
    }
    var span = mx - mn || 1;
    var W = 92, H = 28, p = 2;
    var pts = [];
    for (var j = 0; j < arr.length; j++) {
      var x = p + (j / (arr.length - 1)) * (W - p * 2);
      var y = p + (1 - (Number(arr[j]) - mn) / span) * (H - p * 2);
      pts.push(x.toFixed(1) + ',' + y.toFixed(1));
    }
    var up = isFin(chg7d) ? Number(chg7d) >= 0 : arr[arr.length - 1] >= arr[0];
    var stroke = up ? 'var(--ok)' : 'var(--err)';
    return '<svg class="mkt-spark" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><polyline fill="none" stroke="' + stroke + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" points="' + pts.join(' ') + '"/></svg>';
  }

  function coinRowHtml(c, isPinned) {
    var sym = esc(c.symbol || '?');
    var badgeCls = isPinned || c.symbol === 'BSV' ? 'mkt-badge mkt-badge-bsv' : 'mkt-badge';
    var rowCls = isPinned ? ' class="mkt-bsv-pin"' : '';
    var pinTag = isPinned ? '<span class="mkt-pin-tag">' + esc(mt('mktPinBadge')) + '</span>' : '';
    return '<tr' + rowCls + '>' +
      '<td class="mkt-m-hide">' + esc(isFin(c.rank) ? c.rank : '–') + '</td>' +
      '<td><div class="mkt-coin-cell"><span class="' + badgeCls + '">' + sym.slice(0, 4) + '</span>' +
        '<div class="mkt-coin-name"><b>' + esc(c.name) + '</b><span>#' + esc(isFin(c.rank) ? c.rank : '–') + ' · ' + sym + ' ' + pinTag + '</span></div></div></td>' +
      '<td class="num">' + esc(fmtCur(c.price, state.vs)) + '</td>' +
      '<td class="num">' + chgSpan(c.change24h) + '</td>' +
      '<td class="num mkt-m-hide">' + chgSpan(c.change7d) + '</td>' +
      '<td class="num mkt-m-hide">' + esc(fmtCompactCur(c.marketCap, state.vs)) + '</td>' +
      '<td class="num mkt-m-hide">' + esc(fmtCompactCur(c.volume24h, state.vs)) + '</td>' +
      '<td class="num mkt-m-full"><span class="mkt-sub mkt-m-only">' + esc(fmtCompactCur(c.marketCap, state.vs)) + '</span>' + sparkSvg(c.sparkline, c.change7d) + '</td>' +
    '</tr>';
  }

  function renderTop() {
    var wrap = document.getElementById('mktTopWrap');
    if (!wrap) return;
    if (!state.top || !Array.isArray(state.top.coins)) {
      wrap.innerHTML = state.errTop
        ? '<div class="mkt-err">' + esc(mt('mktErr')) + '</div>'
        : '<div class="mkt-loading">' + esc(mt('mktLoading')) + '</div>';
      return;
    }

    var coins = state.top.coins.slice();
    var q = state.topSearch;
    if (q) {
      coins = coins.filter(function (c) {
        return c.name.toLowerCase().indexOf(q) >= 0 || c.symbol.toLowerCase().indexOf(q) >= 0;
      });
    }

    var sCol = state.topSort.col, sDir = state.topSort.dir;
    coins.sort(function (a, b) {
      var av = a[sCol], bv = b[sCol];
      if (sCol === 'name') return String(av || '').localeCompare(String(bv || '')) * sDir;
      var an = isFin(av) ? Number(av) : (sDir > 0 ? Infinity : -Infinity);
      var bn = isFin(bv) ? Number(bv) : (sDir > 0 ? Infinity : -Infinity);
      return (an - bn) * sDir;
    });

    var visible = q ? coins : coins.slice(0, state.topLimit);
    var bsv = state.top.bsv;
    var showPin = !!bsv && (!q || bsv.name.toLowerCase().indexOf(q) >= 0 || bsv.symbol.toLowerCase().indexOf(q) >= 0);

    var th = function (col, lbl, isNum) {
      return '<th class="sortable' + (isNum ? ' num' : '') + (sCol === col ? ' sorted' : '') + '" data-top-sort="' + col + '">' +
        esc(lbl) + sortIcon(state.topSort, col) + '</th>';
    };

    var html = '<table class="mkt-tbl mkt-mob-cards"><thead><tr>' +
      th('rank', mt('mktTopColRank'), false) +
      th('name', mt('mktTopColCoin'), false) +
      th('price', mt('mktTopColPx'), true) +
      th('change24h', mt('mktTopCol24h'), true) +
      th('change7d', mt('mktTopCol7d'), true) +
      th('marketCap', mt('mktTopColCap'), true) +
      th('volume24h', mt('mktTopColVol'), true) +
      '<th class="num">' + esc(mt('mktTopColSpark')) + '</th>' +
      '</tr></thead><tbody>';

    if (showPin) html += coinRowHtml(bsv, true);
    if (!visible.length && !showPin) {
      html += '<tr><td colspan="8" class="mkt-loading">' + esc(mt('mktNoMatch')) + '</td></tr>';
    } else {
      for (var i = 0; i < visible.length; i++) {
        if (showPin && visible[i].symbol === 'BSV') continue;
        html += coinRowHtml(visible[i], false);
      }
    }
    html += '</tbody></table>';
    wrap.innerHTML = html;

    wrap.querySelectorAll('th[data-top-sort]').forEach(function (el) {
      el.addEventListener('click', function () {
        var col = el.getAttribute('data-top-sort');
        if (state.topSort.col === col) state.topSort.dir *= -1;
        else { state.topSort.col = col; state.topSort.dir = (col === 'rank' || col === 'name') ? 1 : -1; }
        renderTop();
      });
    });
  }

  /* ==================== Data Fetching ==================== */

  function noteMeta(res) {
    if (!res) return;
    if (isFin(res.updated)) state.updated = Math.max(state.updated || 0, Number(res.updated));
    if (res.stale) state.stale = true;
    renderMeta();
  }

  function loadCoin() {
    state.errCoin = false;
    return fetchWithTimeout('/api/markets?part=coin', 11000)
      .then(function (j) {
        if (!j || !j.ok || !j.data) throw new Error('bad_coin');
        state.coin = j.data;
        noteMeta(j);
        renderKpis();
      })
      .catch(function () {
        state.errCoin = true;
        renderKpis();
      });
  }

  function loadChart(force) {
    var key = state.range + ':' + state.vs;
    if (!force && state.chartCache[key] && (Date.now() - state.chartCache[key].at) < 120000) {
      state.chart = state.chartCache[key].data;
      state.errChart = false;
      renderChart();
      return Promise.resolve();
    }
    state.errChart = false;
    state.chart = null;
    renderChart();
    return fetchWithTimeout('/api/markets?part=chart&range=' + encodeURIComponent(state.range) + '&vs=' + encodeURIComponent(state.vs), 11000)
      .then(function (j) {
        if (!j || !j.ok || !j.data) throw new Error('bad_chart');
        state.chart = j.data;
        state.chartCache[key] = { at: Date.now(), data: j.data };
        noteMeta(j);
        renderChart();
      })
      .catch(function () {
        state.errChart = true;
        renderChart();
      });
  }

  function loadExchanges() {
    state.errEx = false;
    return fetchWithTimeout('/api/markets?part=exchanges', 11000)
      .then(function (j) {
        if (!j || !j.ok || !j.data) throw new Error('bad_ex');
        state.exchanges = j.data;
        noteMeta(j);
        renderExchanges();
      })
      .catch(function () {
        state.errEx = true;
        renderExchanges();
      });
  }

  function loadTop(force) {
    if (!force && state.top && state.top.vs === state.vs) {
      renderTop();
      return Promise.resolve();
    }
    state.errTop = false;
    state.top = null;
    renderTop();
    return fetchWithTimeout('/api/markets?part=top&vs=' + encodeURIComponent(state.vs), 12000)
      .then(function (j) {
        if (!j || !j.ok || !j.data) throw new Error('bad_top');
        state.top = j.data;
        noteMeta(j);
        renderTop();
      })
      .catch(function () {
        state.errTop = true;
        renderTop();
      });
  }

  function loadAll(force) {
    if (state.loading) return;
    state.loading = true;
    state.stale = false;
    if (force) state.chartCache = {};
    var btn = document.getElementById('mktRefreshBtn');
    if (btn) btn.disabled = true;
    renderKpis();
    renderChart();
    renderExchanges();
    renderTop();
    Promise.all([loadCoin(), loadChart(force), loadExchanges(), loadTop(force)]).then(function () {
      state.loading = false;
      state.loaded = true;
      if (btn) btn.disabled = false;
    });
  }

  function mktOpen() {
    ensureShell();
    if (!state.loaded) loadAll(false);
    else { renderLabels(); renderKpis(); renderChart(); renderExchanges(); renderTop(); }
  }

  /* ==================== Explorer Integration Hooks ==================== */

  if (typeof KX_PANELS !== 'undefined' && KX_PANELS.indexOf('panel-markets') < 0) {
    KX_PANELS.push('panel-markets');
  }

  if (typeof setPanel === 'function') {
    var prevSetPanel = setPanel;
    setPanel = function (name) {
      prevSetPanel(name);
      var pm = panelEl();
      if (pm) pm.classList.toggle('hidden', name !== 'markets');
      var mb = document.getElementById('moreBtn');
      if (mb && name === 'markets') mb.classList.add('active');
      if (name === 'markets') {
        if (typeof setUrlParams === 'function') setUrlParams({ tool: 'markets' });
        mktOpen();
      }
    };
  }

  if (typeof showHome === 'function') {
    var prevShowHome = showHome;
    showHome = function (c) {
      prevShowHome(c);
      var pm = panelEl();
      if (pm) pm.classList.add('hidden');
    };
  }

  if (typeof applyLang === 'function') {
    var prevApplyLang = applyLang;
    applyLang = function () {
      prevApplyLang();
      if (!state.vsUserSet) {
        var pref = curLang() === 'de' ? 'eur' : 'usd';
        if (state.vs !== pref) {
          state.vs = pref;
          if (state.mounted && state.loaded) {
            syncButtons();
            loadChart(false);
            loadTop(false);
          }
        }
      }
      if (state.mounted) {
        renderLabels();
        syncButtons();
        if (isOpen()) {
          renderKpis();
          renderChart();
          renderExchanges();
          renderTop();
        }
      }
    };
  }

  // Update tab text on initial load for current language
  document.querySelectorAll('[data-i18n="tabMarkets"]').forEach(function (el) {
    el.textContent = mt('tabMarkets');
  });

  // Handle direct deep-link ?tool=markets
  try {
    var sp = new URLSearchParams(window.location.search);
    if (sp.get('tool') === 'markets' && typeof setPanel === 'function') {
      setPanel('markets');
    }
  } catch (e) {}
})();
