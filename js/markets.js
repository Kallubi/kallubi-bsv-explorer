/* Kallubi BSV Explorer v2 · Markets View (Bloomberg / CoinMarketCap-grade) */
(function () {
  'use strict';

  var I = window.KallubiI18N;
  var TEXT = {
    de: {
      title: 'BSV Märkte',
      sub: 'Live Bitcoin SV Marktdaten, Börsen & Handelspaare sowie Top-100-Vergleich',
      rank: 'Rang #{r}',
      refresh: 'Aktualisieren',
      loading: 'Lade Marktdaten…',
      err: 'Marktdaten vorübergehend nicht erreichbar.',
      kpiCap: 'Marktkapitalisierung',
      kpiVol: '24h Volumen',
      kpiSupply: 'Umlaufmenge',
      kpiAth: 'Allzeithoch / -tief',
      low24: '24h Tief',
      high24: '24h Hoch',
      maxSup: '{p} % von 21 Mio.',
      atlLbl: 'ATL',
      chartTitle: 'BSV Kursverlauf',
      chartLow: 'Tief',
      chartHigh: 'Hoch',
      chartChg: 'Änderung',
      exTitle: 'BSV Börsen & Handelspaare',
      exCount: '{e} Börsen · {p} Paare',
      exSearch: 'Börse oder Paar filtern…',
      colEx: 'Börse',
      colPair: 'Paar',
      colPrice: 'Preis',
      colVol: '24h Volumen',
      colShare: 'Anteil',
      topTitle: 'Top-100-Marktvergleich',
      topSearch: 'Coin suchen (Name oder Symbol)…',
      colRank: '#',
      colCoin: 'Coin',
      colChg24: '24h %',
      colChg7d: '7d %',
      colCap: 'Marktkap.',
      colSpark: '7d Verlauf',
      pinned: 'BSV',
      showAll: 'Alle {n} anzeigen',
      showLess: 'Weniger anzeigen',
      showing: '{a}–{b} von {n}',
      prev: '← Zurück',
      next: 'Weiter →',
      note: 'Marktdaten über CoinGecko & CoinPaprika · Automatisch zwischengespeichert · Keine Anlageberatung.'
    },
    en: {
      title: 'BSV Markets',
      sub: 'Live Bitcoin SV market overview, exchanges & trading pairs, and Top 100 comparison',
      rank: 'Rank #{r}',
      refresh: 'Refresh',
      loading: 'Loading market data…',
      err: 'Market data temporarily unavailable.',
      kpiCap: 'Market Cap',
      kpiVol: '24h Volume',
      kpiSupply: 'Circulating Supply',
      kpiAth: 'All-Time High / Low',
      low24: '24h Low',
      high24: '24h High',
      maxSup: '{p}% of 21M',
      atlLbl: 'ATL',
      chartTitle: 'BSV Price Chart',
      chartLow: 'Low',
      chartHigh: 'High',
      chartChg: 'Change',
      exTitle: 'BSV Exchanges & Trading Pairs',
      exCount: '{e} exchanges · {p} pairs',
      exSearch: 'Filter exchange or pair…',
      colEx: 'Exchange',
      colPair: 'Pair',
      colPrice: 'Price',
      colVol: '24h Volume',
      colShare: 'Share',
      topTitle: 'Top 100 Market Comparison',
      topSearch: 'Search coin (name or symbol)…',
      colRank: '#',
      colCoin: 'Coin',
      colChg24: '24h %',
      colChg7d: '7d %',
      colCap: 'Market Cap',
      colSpark: '7d Trend',
      pinned: 'BSV',
      showAll: 'Show all {n}',
      showLess: 'Show fewer',
      showing: '{a}–{b} of {n}',
      prev: '← Prev',
      next: 'Next →',
      note: 'Market data via CoinGecko & CoinPaprika · Edge-cached · Not financial advice.'
    }
  };

  var st = {
    mounted: false,
    loaded: false,
    vs: I.getLang() === 'de' ? 'eur' : 'usd',
    vsUserSet: false,
    range: '7d',
    summary: null,
    chart: null,
    exchanges: null,
    top: null,
    exQuery: '',
    exShowAll: false,
    topQuery: '',
    topSortKey: 'rank',
    topSortDir: 1,
    topPerPage: 25,
    topPage: 1
  };

  function mt(k, vars) {
    var lang = I.getLang();
    var s = (TEXT[lang] && TEXT[lang][k]) || TEXT.de[k] || k;
    if (vars) {
      Object.keys(vars).forEach(function (key) {
        s = s.split('{' + key + '}').join(String(vars[key]));
      });
    }
    return s;
  }

  function fmtCur(v, vs) {
    if (v == null || !Number.isFinite(Number(v))) return '—';
    var n = Number(v);
    var dec = n >= 1000 ? 0 : (n >= 1 ? 2 : (n >= 0.01 ? 4 : 6));
    var sym = (vs || st.vs) === 'eur' ? '€' : '$';
    return I.getLang() === 'de' ? I.fmtNum(n, dec) + ' ' + sym : sym + I.fmtNum(n, dec);
  }

  function fmtCurCompact(v, vs) {
    if (v == null || !Number.isFinite(Number(v))) return '—';
    var sym = (vs || st.vs) === 'eur' ? '€' : '$';
    var s = I.fmtCompact(v, 2);
    return I.getLang() === 'de' ? s + ' ' + sym : sym + s;
  }

  function fmtPct(v) {
    if (v == null || !Number.isFinite(Number(v))) return '<span class="mkt-chg">—</span>';
    var n = Number(v);
    var cls = n >= 0 ? 'up' : 'down';
    return '<span class="mkt-chg ' + cls + '">' + (n >= 0 ? '+' : '') + I.fmtNum(n, 2) + '%</span>';
  }

  function fmtAxisTime(tsMs, range) {
    var d = new Date(Number(tsMs));
    var loc = I.locale();
    if (range === '24h') {
      return d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' });
    }
    if (range === '1y') {
      return d.toLocaleDateString(loc, { month: 'short', year: '2-digit' });
    }
    return d.toLocaleDateString(loc, { day: '2-digit', month: '2-digit' });
  }

  function fmtFullTime(tsMs) {
    var d = new Date(Number(tsMs));
    return d.toLocaleString(I.locale(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function sparkSvg(arr, up) {
    if (!Array.isArray(arr) || arr.length < 2) return '';
    var w = 96, h = 28, p = 2;
    var min = Math.min.apply(null, arr);
    var max = Math.max.apply(null, arr);
    var span = Math.max(1e-9, max - min);
    var pts = arr.map(function (v, idx) {
      var x = p + (idx / (arr.length - 1)) * (w - p * 2);
      var y = h - p - ((v - min) / span) * (h - p * 2);
      return x.toFixed(1) + ',' + y.toFixed(1);
    }).join(' ');
    var col = up ? 'var(--green)' : 'var(--red)';
    return '<svg class="mkt-spark" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true">' +
      '<polyline points="' + pts + '" fill="none" stroke="' + col + '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  function mount() {
    var root = document.getElementById('marketsMount');
    if (!root) return;
    st.mounted = true;
    root.innerHTML =
      '<div class="mkt-wrap">' +
        '<div class="mkt-hero-card">' +
          '<div class="mkt-hero-left">' +
            '<div class="mkt-title-row"><h1 class="mkt-title" id="mktTitle"></h1><span class="mkt-rank-badge" id="mktRankBadge">—</span></div>' +
            '<p class="mkt-sub" id="mktSub"></p>' +
            '<div class="mkt-hero-price-row">' +
              '<span class="mkt-hero-price" id="mktHeroPrice">—</span>' +
              '<span class="mkt-hero-delta hidden" id="mktHeroDelta"></span>' +
              '<span class="mkt-hero-alt" id="mktHeroAlt"></span>' +
            '</div>' +
          '</div>' +
          '<div class="mkt-hero-right">' +
            '<div class="mkt-controls">' +
              '<div class="mkt-seg" role="group" aria-label="Currency">' +
                '<button type="button" class="mkt-btn" data-vs="eur">EUR</button>' +
                '<button type="button" class="mkt-btn" data-vs="usd">USD</button>' +
              '</div>' +
              '<button type="button" class="mkt-btn mkt-btn-outline" id="mktRefreshBtn"></button>' +
            '</div>' +
            '<div class="mkt-hero-range">' +
              '<div class="range-bar-wrap">' +
                '<div class="range-bar-labels">' +
                  '<span id="mktLowLbl">24h Tief <strong>—</strong></span>' +
                  '<span id="mktHighLbl">24h Hoch <strong>—</strong></span>' +
                '</div>' +
                '<div class="range-track">' +
                  '<div class="range-fill" id="mktRangeFill" style="width:50%"></div>' +
                  '<div class="range-dot" id="mktRangeDot" style="left:50%"></div>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div class="mkt-kpis-4" id="mktKpis"></div>' +

        '<div class="mkt-panel">' +
          '<div class="mkt-panel-head">' +
            '<h2 class="mkt-panel-title" id="mktChartTitle"></h2>' +
            '<div class="mkt-seg" role="group" aria-label="Timeframe">' +
              '<button type="button" class="mkt-btn" data-range="24h">24H</button>' +
              '<button type="button" class="mkt-btn" data-range="7d">7D</button>' +
              '<button type="button" class="mkt-btn" data-range="30d">30D</button>' +
              '<button type="button" class="mkt-btn" data-range="1y">1Y</button>' +
            '</div>' +
          '</div>' +
          '<div class="mkt-chart-body">' +
            '<div class="mkt-chart-box" id="mktChartBox"></div>' +
            '<div class="mkt-chart-stats" id="mktChartStats"></div>' +
          '</div>' +
        '</div>' +

        '<div class="mkt-panel">' +
          '<div class="mkt-panel-head">' +
            '<div><h2 class="mkt-panel-title" id="mktExTitle"></h2><span class="tx-meta" id="mktExCount"></span></div>' +
            '<input type="search" id="mktExSearch" class="mkt-search" autocomplete="off">' +
          '</div>' +
          '<div class="tbl-wrap"><table class="data-table mkt-table"><thead id="mktExHead"></thead><tbody id="mktExBody"></tbody></table></div>' +
          '<div class="mkt-pager" id="mktExFoot"></div>' +
        '</div>' +

        '<div class="mkt-panel">' +
          '<div class="mkt-panel-head">' +
            '<h2 class="mkt-panel-title" id="mktTopTitle"></h2>' +
            '<div class="mkt-controls">' +
              '<input type="search" id="mktTopSearch" class="mkt-search" autocomplete="off">' +
              '<div class="mkt-seg" role="group" aria-label="Rows">' +
                '<button type="button" class="mkt-btn" data-per="25">25</button>' +
                '<button type="button" class="mkt-btn" data-per="50">50</button>' +
                '<button type="button" class="mkt-btn" data-per="100">100</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="tbl-wrap"><table class="data-table mkt-table"><thead id="mktTopHead"></thead><tbody id="mktTopBody"></tbody></table></div>' +
          '<div class="mkt-pager" id="mktTopPager"></div>' +
          '<div class="mkt-note" id="mktNote"></div>' +
        '</div>' +
      '</div>';

    root.querySelectorAll('[data-vs]').forEach(function (b) {
      b.addEventListener('click', function () {
        st.vs = b.getAttribute('data-vs');
        st.vsUserSet = true;
        syncBtns();
        renderKpis();
        loadChart();
        loadTop();
      });
    });
    root.querySelectorAll('[data-range]').forEach(function (b) {
      b.addEventListener('click', function () {
        st.range = b.getAttribute('data-range');
        syncBtns();
        loadChart();
      });
    });
    root.querySelectorAll('[data-per]').forEach(function (b) {
      b.addEventListener('click', function () {
        st.topPerPage = Number(b.getAttribute('data-per')) || 25;
        st.topPage = 1;
        syncBtns();
        renderTop();
      });
    });
    document.getElementById('mktRefreshBtn').addEventListener('click', function () {
      loadAll(true);
    });
    document.getElementById('mktExSearch').addEventListener('input', function (e) {
      st.exQuery = e.target.value.trim().toLowerCase();
      renderExchanges();
    });
    document.getElementById('mktTopSearch').addEventListener('input', function (e) {
      st.topQuery = e.target.value.trim().toLowerCase();
      st.topPage = 1;
      renderTop();
    });

    renderLabels();
    syncBtns();
  }

  function syncBtns() {
    var root = document.getElementById('marketsMount');
    if (!root) return;
    root.querySelectorAll('[data-vs]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-vs') === st.vs);
    });
    root.querySelectorAll('[data-range]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-range') === st.range);
    });
    root.querySelectorAll('[data-per]').forEach(function (b) {
      b.classList.toggle('active', Number(b.getAttribute('data-per')) === st.topPerPage);
    });
  }

  function renderLabels() {
    if (!st.mounted) return;
    document.getElementById('mktTitle').textContent = mt('title');
    document.getElementById('mktSub').textContent = mt('sub');
    document.getElementById('mktRefreshBtn').textContent = mt('refresh');
    document.getElementById('mktChartTitle').textContent = mt('chartTitle');
    document.getElementById('mktExTitle').textContent = mt('exTitle');
    document.getElementById('mktExSearch').setAttribute('placeholder', mt('exSearch'));
    document.getElementById('mktTopTitle').textContent = mt('topTitle');
    document.getElementById('mktTopSearch').setAttribute('placeholder', mt('topSearch'));
    document.getElementById('mktNote').textContent = mt('note');
  }

  function renderKpis() {
    var box = document.getElementById('mktKpis');
    if (!box) return;
    var d = st.summary;
    if (!d) {
      box.innerHTML = '<div class="mkt-kpi"><span class="mkt-kpi-lbl">' + I.esc(mt('loading')) + '</span></div>';
      return;
    }
    var vs = st.vs;
    var altVs = vs === 'eur' ? 'usd' : 'eur';
    var price = vs === 'eur' ? d.priceEur : d.priceUsd;
    var altPrice = altVs === 'eur' ? d.priceEur : d.priceUsd;
    var chg = vs === 'eur' ? (d.change24hEur != null ? d.change24hEur : d.change24hUsd) : d.change24hUsd;
    var hi = vs === 'eur' ? d.high24hEur : d.high24hUsd;
    var lo = vs === 'eur' ? d.low24hEur : d.low24hUsd;
    var cap = vs === 'eur' ? d.marketCapEur : d.marketCapUsd;
    var vol = vs === 'eur' ? d.volume24hEur : d.volume24hUsd;
    var ath = vs === 'eur' ? d.athEur : d.athUsd;
    var atl = vs === 'eur' ? d.atlEur : d.atlUsd;
    var circ = Number(d.circulatingSupply || 0);
    var maxS = Number(d.maxSupply || 21000000);
    var pctSup = maxS > 0 ? (circ / maxS) * 100 : 0;

    // Hero Price Banner
    if (d.rank) document.getElementById('mktRankBadge').textContent = mt('rank', { r: d.rank });
    document.getElementById('mktHeroPrice').textContent = fmtCur(price, vs);
    var deltaEl = document.getElementById('mktHeroDelta');
    if (chg != null && Number.isFinite(Number(chg))) {
      var up = Number(chg) >= 0;
      deltaEl.className = 'mkt-hero-delta ' + (up ? 'up' : 'down');
      deltaEl.textContent = (up ? '▲ +' : '▼ ') + I.fmtNum(chg, 2) + ' %';
    } else {
      deltaEl.className = 'mkt-hero-delta hidden';
    }
    document.getElementById('mktHeroAlt').textContent = altPrice != null ? '≈ ' + fmtCur(altPrice, altVs) : '';

    // 24h Low-High Range Slider
    if (lo != null && hi != null && price != null) {
      document.getElementById('mktLowLbl').innerHTML = I.esc(mt('low24')) + ' <strong>' + I.esc(fmtCur(lo, vs)) + '</strong>';
      document.getElementById('mktHighLbl').innerHTML = I.esc(mt('high24')) + ' <strong>' + I.esc(fmtCur(hi, vs)) + '</strong>';
      var spanHL = Math.max(1e-9, Number(hi) - Number(lo));
      var pctPos = Math.min(98, Math.max(2, ((Number(price) - Number(lo)) / spanHL) * 100));
      document.getElementById('mktRangeFill').style.width = pctPos.toFixed(1) + '%';
      document.getElementById('mktRangeDot').style.left = pctPos.toFixed(1) + '%';
    }

    // 4 Balanced Metric Cards (keeping polished single-line Circulating Supply!)
    var supplyCompact = I.fmtCompact(circ, 2) + ' BSV';
    var supplySub = mt('maxSup', { p: I.fmtNum(pctSup, 1) });

    box.innerHTML =
      '<div class="mkt-kpi">' +
        '<span class="mkt-kpi-lbl">' + I.esc(mt('kpiCap')) + '</span>' +
        '<div class="mkt-kpi-val">' + I.esc(fmtCurCompact(cap, vs)) + '</div>' +
        '<div class="mkt-kpi-sub">' + I.esc(d.rank ? mt('rank', { r: d.rank }) : 'BSV') + '</div>' +
      '</div>' +
      '<div class="mkt-kpi">' +
        '<span class="mkt-kpi-lbl">' + I.esc(mt('kpiVol')) + '</span>' +
        '<div class="mkt-kpi-val">' + I.esc(fmtCurCompact(vol, vs)) + '</div>' +
        '<div class="mkt-kpi-sub">' + I.esc(cap ? I.fmtNum((vol / cap) * 100, 2) + '% Vol/MCap' : '24h') + '</div>' +
      '</div>' +
      '<div class="mkt-kpi">' +
        '<span class="mkt-kpi-lbl">' + I.esc(mt('kpiSupply')) + '</span>' +
        '<div class="mkt-kpi-val">' + I.esc(supplyCompact) + '</div>' +
        '<div class="mkt-kpi-sub">' + I.esc(supplySub) + '</div>' +
      '</div>' +
      '<div class="mkt-kpi">' +
        '<span class="mkt-kpi-lbl">' + I.esc(mt('kpiAth')) + '</span>' +
        '<div class="mkt-kpi-val">' + I.esc(fmtCur(ath, vs)) + '</div>' +
        '<div class="mkt-kpi-sub">' + I.esc(mt('atlLbl') + ' ' + fmtCur(atl, vs)) + '</div>' +
      '</div>';
  }

  function renderChart() {
    var box = document.getElementById('mktChartBox');
    var stats = document.getElementById('mktChartStats');
    if (!box || !stats) return;
    var pts = st.chart && Array.isArray(st.chart.points) ? st.chart.points : [];
    if (pts.length < 2) {
      box.innerHTML = '<div class="mkt-err">' + I.esc(mt('loading')) + '</div>';
      stats.innerHTML = '';
      return;
    }

    var vals = pts.map(function (p) { return Number(p[1]); });
    var min = Math.min.apply(null, vals);
    var max = Math.max.apply(null, vals);
    var first = vals[0];
    var last = vals[vals.length - 1];
    var chg = first > 0 ? ((last - first) / first) * 100 : 0;

    // Pro-grade chart geometry with right Y-axis & bottom X-axis
    var w = 960, h = 280;
    var padL = 10, padR = 78, padT = 16, padB = 30;
    var plotW = w - padL - padR;
    var plotH = h - padT - padB;
    var span = Math.max(1e-9, max - min);

    var coords = pts.map(function (p, i) {
      var x = padL + (i / (pts.length - 1)) * plotW;
      var y = padT + (1 - (Number(p[1]) - min) / span) * plotH;
      return { x: x, y: y, t: p[0], v: Number(p[1]) };
    });

    var polyStr = coords.map(function (c) { return c.x.toFixed(1) + ',' + c.y.toFixed(1); }).join(' ');
    var areaStr = padL + ',' + (padT + plotH) + ' ' + polyStr + ' ' + (padL + plotW) + ',' + (padT + plotH);

    // 5 Y-axis ticks
    var yTicks = '';
    for (var ti = 0; ti < 5; ti++) {
      var frac = ti / 4;
      var ty = padT + frac * plotH;
      var tv = max - frac * span;
      yTicks +=
        '<line x1="' + padL + '" y1="' + ty.toFixed(1) + '" x2="' + (padL + plotW) + '" y2="' + ty.toFixed(1) + '" stroke="var(--border-subtle)" stroke-dasharray="3 4"/>' +
        '<text x="' + (padL + plotW + 8) + '" y="' + (ty + 4).toFixed(1) + '" fill="var(--dim)" font-size="11" font-family="var(--font-mono)">' + I.esc(fmtCur(tv, st.vs)) + '</text>';
    }

    // 6 X-axis time ticks
    var xTicks = '';
    var xCount = 6;
    for (var xi = 0; xi < xCount; xi++) {
      var idx = Math.round((xi / (xCount - 1)) * (coords.length - 1));
      var c = coords[idx];
      var anchor = xi === 0 ? 'start' : (xi === xCount - 1 ? 'end' : 'middle');
      xTicks += '<text x="' + c.x.toFixed(1) + '" y="' + (h - 8) + '" text-anchor="' + anchor + '" fill="var(--dim)" font-size="11" font-family="var(--font-mono)">' + I.esc(fmtAxisTime(c.t, st.range)) + '</text>';
    }

    // Current-price dashed reference line + gold Y-axis pill + glowing latest dot
    var lastC = coords[coords.length - 1];
    var pillY = Math.max(padT + 9, Math.min(padT + plotH - 9, lastC.y));
    var curRef =
      '<line x1="' + padL + '" y1="' + lastC.y.toFixed(1) + '" x2="' + (padL + plotW) + '" y2="' + lastC.y.toFixed(1) + '" stroke="var(--gold)" stroke-opacity="0.55" stroke-dasharray="4 3"/>' +
      '<rect x="' + (padL + plotW + 4) + '" y="' + (pillY - 10).toFixed(1) + '" width="70" height="20" rx="5" fill="var(--gold)"/>' +
      '<text x="' + (padL + plotW + 39) + '" y="' + (pillY + 4).toFixed(1) + '" text-anchor="middle" fill="#090a0d" font-size="10.5" font-weight="800" font-family="var(--font-mono)">' + I.esc(fmtCur(last, st.vs)) + '</text>' +
      '<circle cx="' + lastC.x.toFixed(1) + '" cy="' + lastC.y.toFixed(1) + '" r="7" fill="var(--gold)" opacity="0.25"/>' +
      '<circle cx="' + lastC.x.toFixed(1) + '" cy="' + lastC.y.toFixed(1) + '" r="3.4" fill="var(--gold)"/>';

    box.innerHTML =
      '<div id="mktChartTip" class="mkt-chart-tooltip hidden"></div>' +
      '<svg id="mktChartSvg" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' +
        '<defs><linearGradient id="bsvChartGrad" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0%" stop-color="var(--gold)" stop-opacity="0.34"/>' +
          '<stop offset="100%" stop-color="var(--gold)" stop-opacity="0"/>' +
        '</linearGradient></defs>' +
        yTicks + xTicks +
        '<polygon points="' + areaStr + '" fill="url(#bsvChartGrad)"/>' +
        '<polyline points="' + polyStr + '" fill="none" stroke="var(--gold)" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>' +
        curRef +
        '<line id="mktHoverLine" x1="0" y1="' + padT + '" x2="0" y2="' + (padT + plotH) + '" stroke="var(--muted)" stroke-dasharray="2 3" opacity="0"/>' +
        '<circle id="mktHoverDot" cx="0" cy="0" r="4.5" fill="var(--gold)" stroke="var(--card)" stroke-width="2" opacity="0"/>' +
      '</svg>';

    var svg = document.getElementById('mktChartSvg');
    var tip = document.getElementById('mktChartTip');
    var hLine = document.getElementById('mktHoverLine');
    var hDot = document.getElementById('mktHoverDot');

    svg.addEventListener('mousemove', function (ev) {
      var rect = svg.getBoundingClientRect();
      if (!rect.width) return;
      var svgX = ((ev.clientX - rect.left) / rect.width) * w;
      var rel = Math.max(0, Math.min(1, (svgX - padL) / plotW));
      var idx = Math.round(rel * (coords.length - 1));
      var pt = coords[idx];
      if (!pt) return;
      hLine.setAttribute('x1', pt.x.toFixed(1));
      hLine.setAttribute('x2', pt.x.toFixed(1));
      hLine.setAttribute('opacity', '0.75');
      hDot.setAttribute('cx', pt.x.toFixed(1));
      hDot.setAttribute('cy', pt.y.toFixed(1));
      hDot.setAttribute('opacity', '1');
      tip.innerHTML = '<strong>' + I.esc(fmtCur(pt.v, st.vs)) + '</strong><span>' + I.esc(fmtFullTime(pt.t)) + '</span>';
      tip.classList.remove('hidden');
    });
    svg.addEventListener('mouseleave', function () {
      hLine.setAttribute('opacity', '0');
      hDot.setAttribute('opacity', '0');
      tip.classList.add('hidden');
    });

    stats.innerHTML =
      '<span>' + I.esc(mt('chartLow')) + '<strong>' + I.esc(fmtCur(min, st.vs)) + '</strong></span>' +
      '<span>' + I.esc(mt('chartHigh')) + '<strong>' + I.esc(fmtCur(max, st.vs)) + '</strong></span>' +
      '<span>' + I.esc(mt('chartChg')) + '<strong>' + fmtPct(chg) + '</strong></span>';
  }

  function renderExchanges() {
    var head = document.getElementById('mktExHead');
    var body = document.getElementById('mktExBody');
    var foot = document.getElementById('mktExFoot');
    var cnt = document.getElementById('mktExCount');
    if (!head || !body || !foot) return;

    head.innerHTML = '<tr>' +
      '<th>' + I.esc(mt('colEx')) + '</th>' +
      '<th>' + I.esc(mt('colPair')) + '</th>' +
      '<th class="r">' + I.esc(mt('colPrice')) + '</th>' +
      '<th class="r">' + I.esc(mt('colVol')) + '</th>' +
      '<th class="r col-hide-sm">' + I.esc(mt('colShare')) + '</th>' +
      '</tr>';

    var list = (st.exchanges && Array.isArray(st.exchanges.markets)) ? st.exchanges.markets : [];
    var uniqEx = (st.exchanges && st.exchanges.exchangeCount) || new Set(list.map(function (x) { return x.exchange; })).size;
    if (cnt) cnt.textContent = mt('exCount', { e: uniqEx, p: list.length });

    var filtered = st.exQuery
      ? list.filter(function (x) {
          return (x.exchange || '').toLowerCase().indexOf(st.exQuery) !== -1 ||
                 (x.pair || '').toLowerCase().indexOf(st.exQuery) !== -1;
        })
      : list;

    var shown = st.exShowAll ? filtered : filtered.slice(0, 12);
    body.innerHTML = shown.map(function (x) {
      return '<tr>' +
        '<td><strong>' + I.esc(x.exchange) + '</strong></td>' +
        '<td class="mono">' + I.esc(x.pair) + '</td>' +
        '<td class="r">' + I.esc(fmtCur(x.priceUsd, 'usd')) + '</td>' +
        '<td class="r">' + I.esc(fmtCurCompact(x.volume24hUsd, 'usd')) + '</td>' +
        '<td class="r col-hide-sm">' + (x.sharePct != null ? I.esc(I.fmtNum(x.sharePct, 2) + '%') : '—') + '</td>' +
        '</tr>';
    }).join('');

    if (filtered.length > 12) {
      foot.innerHTML = '<span>' + I.esc(mt('showing', { a: 1, b: shown.length, n: filtered.length })) + '</span>' +
        '<button type="button" class="mkt-btn mkt-btn-outline" id="mktExToggle">' +
        I.esc(st.exShowAll ? mt('showLess') : mt('showAll', { n: filtered.length })) + '</button>';
      document.getElementById('mktExToggle').addEventListener('click', function () {
        st.exShowAll = !st.exShowAll;
        renderExchanges();
      });
    } else {
      foot.innerHTML = '<span>' + I.esc(mt('showing', { a: filtered.length ? 1 : 0, b: filtered.length, n: filtered.length })) + '</span>';
    }
  }

  function renderTop() {
    var head = document.getElementById('mktTopHead');
    var body = document.getElementById('mktTopBody');
    var pager = document.getElementById('mktTopPager');
    if (!head || !body || !pager) return;

    var cols = [
      { k: 'rank', lbl: mt('colRank'), cls: '' },
      { k: 'name', lbl: mt('colCoin'), cls: '' },
      { k: 'price', lbl: mt('colPrice'), cls: 'r' },
      { k: 'change24h', lbl: mt('colChg24'), cls: 'r' },
      { k: 'change7d', lbl: mt('colChg7d'), cls: 'r col-hide-sm' },
      { k: 'marketCap', lbl: mt('colCap'), cls: 'r' },
      { k: 'volume24h', lbl: mt('colVol'), cls: 'r col-hide-sm' },
      { k: null, lbl: mt('colSpark'), cls: 'r col-hide-sm' }
    ];
    head.innerHTML = '<tr>' + cols.map(function (c) {
      var arrow = c.k && st.topSortKey === c.k ? (st.topSortDir > 0 ? ' ↑' : ' ↓') : '';
      return '<th class="' + c.cls + (c.k ? ' sortable' : '') + '"' + (c.k ? ' data-sort="' + c.k + '"' : '') + '>' +
        I.esc(c.lbl + arrow) + '</th>';
    }).join('') + '</tr>';

    head.querySelectorAll('[data-sort]').forEach(function (th) {
      th.addEventListener('click', function () {
        var k = th.getAttribute('data-sort');
        if (st.topSortKey === k) st.topSortDir *= -1;
        else { st.topSortKey = k; st.topSortDir = k === 'rank' || k === 'name' ? 1 : -1; }
        renderTop();
      });
    });

    var coins = (st.top && Array.isArray(st.top.coins)) ? st.top.coins.slice() : [];
    var bsvPin = st.top && st.top.bsv ? st.top.bsv : null;

    if (st.topQuery) {
      coins = coins.filter(function (c) {
        return (c.name || '').toLowerCase().indexOf(st.topQuery) !== -1 ||
               (c.symbol || '').toLowerCase().indexOf(st.topQuery) !== -1;
      });
    }

    coins.sort(function (a, b) {
      var k = st.topSortKey;
      var va = a[k], vb = b[k];
      if (typeof va === 'string') return va.localeCompare(vb) * st.topSortDir;
      va = va == null ? -Infinity : Number(va);
      vb = vb == null ? -Infinity : Number(vb);
      return (va - vb) * st.topSortDir;
    });

    var total = coins.length;
    var pages = Math.max(1, Math.ceil(total / st.topPerPage));
    if (st.topPage > pages) st.topPage = pages;
    var start = (st.topPage - 1) * st.topPerPage;
    var slice = coins.slice(start, start + st.topPerPage);

    function rowHtml(c, pinned) {
      return '<tr class="' + (pinned ? 'mkt-bsv-pin' : '') + '">' +
        '<td>' + I.esc(c.rank || '—') + '</td>' +
        '<td><span class="mkt-coin-cell"><strong>' + I.esc(c.name) + '</strong><span class="mkt-coin-sym">' + I.esc(c.symbol) + '</span>' +
          (pinned ? '<span class="mkt-pin-tag">' + I.esc(mt('pinned')) + '</span>' : '') + '</span></td>' +
        '<td class="r">' + I.esc(fmtCur(c.price, st.vs)) + '</td>' +
        '<td class="r">' + fmtPct(c.change24h) + '</td>' +
        '<td class="r col-hide-sm">' + fmtPct(c.change7d) + '</td>' +
        '<td class="r">' + I.esc(fmtCurCompact(c.marketCap, st.vs)) + '</td>' +
        '<td class="r col-hide-sm">' + I.esc(fmtCurCompact(c.volume24h, st.vs)) + '</td>' +
        '<td class="r col-hide-sm">' + sparkSvg(c.sparkline, (c.change7d != null ? c.change7d : c.change24h) >= 0) + '</td>' +
        '</tr>';
    }

    var rows = [];
    if (bsvPin && !st.topQuery) rows.push(rowHtml(bsvPin, true));
    slice.forEach(function (c) {
      if (bsvPin && !st.topQuery && c.id === 'bitcoin-cash-sv') return;
      rows.push(rowHtml(c, c.id === 'bitcoin-cash-sv'));
    });
    body.innerHTML = rows.join('');

    pager.innerHTML =
      '<span>' + I.esc(mt('showing', { a: total ? start + 1 : 0, b: Math.min(total, start + st.topPerPage), n: total })) + '</span>' +
      '<div class="mkt-controls">' +
        '<button type="button" class="mkt-btn mkt-btn-outline" id="mktPrevBtn"' + (st.topPage <= 1 ? ' disabled' : '') + '>' + I.esc(mt('prev')) + '</button>' +
        '<span>' + st.topPage + ' / ' + pages + '</span>' +
        '<button type="button" class="mkt-btn mkt-btn-outline" id="mktNextBtn"' + (st.topPage >= pages ? ' disabled' : '') + '>' + I.esc(mt('next')) + '</button>' +
      '</div>';

    document.getElementById('mktPrevBtn').addEventListener('click', function () {
      if (st.topPage > 1) { st.topPage--; renderTop(); }
    });
    document.getElementById('mktNextBtn').addEventListener('click', function () {
      if (st.topPage < pages) { st.topPage++; renderTop(); }
    });
  }

  async function api(qs) {
    var r = await fetch('/api/markets?' + qs, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    var j = await r.json();
    if (!j || !j.ok) throw new Error('API error');
    return j.data;
  }

  async function loadChart() {
    try {
      st.chart = await api('part=chart&vs=' + st.vs + '&range=' + st.range);
      renderChart();
    } catch (e) {}
  }

  async function loadTop() {
    try {
      st.top = await api('part=top&vs=' + st.vs);
      renderTop();
    } catch (e) {}
  }

  async function loadAll(force) {
    if (st.loaded && !force) return;
    st.loaded = true;
    var res = await Promise.allSettled([
      api('part=coin'),
      api('part=chart&vs=' + st.vs + '&range=' + st.range),
      api('part=exchanges'),
      api('part=top&vs=' + st.vs)
    ]);
    if (res[0].status === 'fulfilled') st.summary = res[0].value;
    if (res[1].status === 'fulfilled') st.chart = res[1].value;
    if (res[2].status === 'fulfilled') st.exchanges = res[2].value;
    if (res[3].status === 'fulfilled') st.top = res[3].value;
    renderKpis();
    renderChart();
    renderExchanges();
    renderTop();
  }

  function open() {
    if (!st.mounted) mount();
    loadAll(false);
  }

  function onLangChange() {
    if (!st.vsUserSet) {
      var pref = I.getLang() === 'de' ? 'eur' : 'usd';
      if (st.vs !== pref) {
        st.vs = pref;
        if (st.mounted && st.loaded) {
          syncBtns();
          loadChart();
          loadTop();
        }
      }
    }
    if (st.mounted) {
      renderLabels();
      syncBtns();
      renderKpis();
      renderChart();
      renderExchanges();
      renderTop();
    }
  }

  window.KallubiMarkets = {
    open: open,
    onLangChange: onLangChange
  };
})();
