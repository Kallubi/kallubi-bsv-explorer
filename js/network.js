/* Kallubi BSV Explorer v2 · Network & Node Status View */
(function () {
  'use strict';
  var I = window.KallubiI18N;
  var st = { node: null, net: null, range: '24h', loaded: false };

  function fmtUptime(sec) {
    if (!sec || !Number.isFinite(Number(sec))) return '—';
    var s = Number(sec);
    var d = Math.floor(s / 86400);
    var h = Math.floor((s % 86400) / 3600);
    var m = Math.floor((s % 3600) / 60);
    return (d > 0 ? d + 'd ' : '') + h + 'h ' + m + 'm';
  }

  function renderChartSvg(arr, id, isBars, scaleDiv) {
    if (!Array.isArray(arr) || arr.length < 2) return '';
    var div = scaleDiv || 1;
    var vals = arr.map(function (v) { return (Number(v) || 0) / div; });
    var w = 480, h = 160, padL = 8, padR = 54, padT = 12, padB = 14;
    var plotW = w - padL - padR, plotH = h - padT - padB;
    var min = isBars ? 0 : Math.min.apply(null, vals);
    var max = Math.max.apply(null, vals.concat([0.001]));
    var span = Math.max(1e-9, max - min);

    var grid = '';
    for (var ti = 0; ti < 3; ti++) {
      var frac = ti / 2;
      var y = padT + frac * plotH;
      var tv = max - frac * span;
      grid += '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (padL + plotW) + '" y2="' + y.toFixed(1) + '" stroke="var(--border-subtle)" stroke-dasharray="3 4"/>' +
        '<text x="' + (padL + plotW + 6) + '" y="' + (y + 4).toFixed(1) + '" fill="var(--dim)" font-size="10.5" font-family="var(--font-mono)">' + I.esc(I.fmtCompact(tv, 1)) + '</text>';
    }

    if (isBars) {
      var gap = 2;
      var bw = Math.max(2, (plotW - gap * (vals.length - 1)) / vals.length);
      var bars = vals.map(function (v, i) {
        var bh = Math.max(2, (v / max) * plotH);
        var x = padL + i * (bw + gap);
        var y = padT + plotH - bh;
        return '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="2" fill="var(--gold)" opacity="0.85"/>';
      }).join('');
      return '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' + grid + bars + '</svg>';
    }

    var pts = vals.map(function (v, i) {
      var x = padL + (i / (vals.length - 1)) * plotW;
      var y = padT + (1 - (v - min) / span) * plotH;
      return x.toFixed(1) + ',' + y.toFixed(1);
    });
    var area = padL + ',' + (padT + plotH) + ' ' + pts.join(' ') + ' ' + (padL + plotW) + ',' + (padT + plotH);
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' +
      '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="var(--gold)" stop-opacity="0.32"/><stop offset="100%" stop-color="var(--gold)" stop-opacity="0"/>' +
      '</linearGradient></defs>' + grid +
      '<polygon points="' + area + '" fill="url(#' + id + ')"/>' +
      '<polyline points="' + pts.join(' ') + '" fill="none" stroke="var(--gold)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg>';
  }

  function render() {
    var root = document.getElementById('networkMount');
    if (!root) return;
    var n = st.node || {};
    var net = st.net || {};
    var ch = net.chain || {};
    var mp = net.mempool || {};
    var rng = (net.ranges && net.ranges[st.range]) || (net.ranges && net.ranges['24h']) || {};

    var ranges = [
      { k: '24h', lbl: I.t('netRange24h') },
      { k: '1w', lbl: I.t('netRange7d') },
      { k: '1m', lbl: I.t('netRange30d') },
      { k: '3m', lbl: I.t('netRange90d') }
    ];

    root.innerHTML =
      '<div class="detail-wrap">' +
        '<div class="mkt-head">' +
          '<div><h1 class="mkt-title">' + I.esc(I.t('netTitle')) + '</h1><p class="mkt-sub">' + I.esc(I.t('netSub')) + '</p></div>' +
          '<div class="mkt-seg">' +
            ranges.map(function (r) {
              return '<button type="button" class="mkt-btn' + (st.range === r.k ? ' active' : '') + '" data-net-range="' + r.k + '">' + I.esc(r.lbl) + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +

        '<div class="node-banner">' +
          '<div class="live-pill"><span class="live-dot"></span><span>' + I.esc(n.node_ok ? I.t('netNodeOnline') : I.t('netNodeOffline')) + '</span></div>' +
          '<div class="mkt-controls">' +
            '<span class="card-badge">' + I.esc(I.t('blkHeight')) + ' #' + I.esc(I.fmtNum(n.blockheight || ch.height, 0)) + '</span>' +
            '<span class="card-badge">' + I.esc(I.t('netSync')) + ' ' + I.esc(n.sync_progress != null ? n.sync_progress + ' %' : '100 %') + '</span>' +
            '<span class="card-badge">' + I.esc(I.t('netPeers')) + ' ' + I.esc(n.peers != null ? String(n.peers) : '—') + '</span>' +
            '<span class="card-badge">' + I.esc(I.t('netUptime')) + ' ' + I.esc(fmtUptime(n.uptime_seconds)) + '</span>' +
          '</div>' +
        '</div>' +

        '<div class="mkt-kpis-4">' +
          '<div class="mkt-kpi"><span class="mkt-kpi-lbl">' + I.esc(I.t('kpiHeight')) + '</span><div class="mkt-kpi-val mono">' + I.esc(I.fmtNum(ch.height || n.blockheight, 0)) + '</div><div class="mkt-kpi-sub">Mainnet</div></div>' +
          '<div class="mkt-kpi"><span class="mkt-kpi-lbl">' + I.esc(I.t('kpiHash')) + '</span><div class="mkt-kpi-val">' + I.esc(I.fmtHashrate(ch.hashrate)) + '</div><div class="mkt-kpi-sub">' + I.esc(I.t('kpiDifficulty', { d: I.fmtCompact(ch.difficulty, 2) })) + '</div></div>' +
          '<div class="mkt-kpi"><span class="mkt-kpi-lbl">' + I.esc(I.t('liveMempoolTx')) + '</span><div class="mkt-kpi-val">' + I.esc(I.fmtNum(mp.tx, 0)) + '</div><div class="mkt-kpi-sub">' + I.esc(I.fmtBytes(mp.bytes)) + '</div></div>' +
          '<div class="mkt-kpi"><span class="mkt-kpi-lbl">' + I.esc(I.t('netChartRate')) + '</span><div class="mkt-kpi-val">' + I.esc(net.price && net.price.usd ? '$' + I.fmtNum(net.price.usd, 2) : '—') + '</div><div class="mkt-kpi-sub">Live Feed</div></div>' +
        '</div>' +

        '<div class="net-chart-grid">' +
          '<div class="card"><div class="card-head"><h2 class="card-title">' + I.esc(I.t('netChartTx')) + '</h2><span class="card-badge">' + I.esc(st.range.toUpperCase()) + '</span></div><div class="net-chart-box">' + renderChartSvg(rng.tx, 'ngTx', false, 1) + '</div></div>' +
          '<div class="card"><div class="card-head"><h2 class="card-title">' + I.esc(I.t('netChartBlocks')) + '</h2><span class="card-badge">' + I.esc(st.range.toUpperCase()) + '</span></div><div class="net-chart-box">' + renderChartSvg(rng.blocks, 'ngBlk', true, 1) + '</div></div>' +
          '<div class="card"><div class="card-head"><h2 class="card-title">' + I.esc(I.t('netChartSize')) + '</h2><span class="card-badge">' + I.esc(st.range.toUpperCase()) + '</span></div><div class="net-chart-box">' + renderChartSvg(rng.size, 'ngSz', false, 1024 * 1024) + '</div></div>' +
          '<div class="card"><div class="card-head"><h2 class="card-title">' + I.esc(I.t('netChartRate')) + '</h2><span class="card-badge">' + I.esc(st.range.toUpperCase()) + '</span></div><div class="net-chart-box">' + renderChartSvg(rng.rate, 'ngRt', false, 1) + '</div></div>' +
        '</div>' +
      '</div>';

    root.querySelectorAll('[data-net-range]').forEach(function (b) {
      b.addEventListener('click', function () {
        st.range = b.getAttribute('data-net-range');
        render();
      });
    });
  }

  async function open() {
    var root = document.getElementById('networkMount');
    if (!root) return;
    if (!st.loaded) root.innerHTML = '<div class="card view-loading">' + I.esc(I.t('loadingData')) + '</div>';
    var res = await Promise.allSettled([
      fetch('/api/node-status').then(function (r) { return r.ok ? r.json() : null; }),
      fetch('/api/network').then(function (r) { return r.ok ? r.json() : null; })
    ]);
    if (res[0].status === 'fulfilled' && res[0].value) st.node = res[0].value;
    if (res[1].status === 'fulfilled' && res[1].value) st.net = res[1].value;
    st.loaded = true;
    render();
  }

  window.KallubiNetwork = { open: open, onLangChange: render };
})();
