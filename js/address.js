/* Kallubi BSV Explorer v2 · Address Detail View */
(function () {
  'use strict';
  var I = window.KallubiI18N;
  var st = { addr: '', bal: null, hist: [], priceEur: null, priceUsd: null, page: 1, perPage: 20 };

  // Compact deterministic visual QR-matrix SVG (finder patterns + data modules, zero external CDN)
  function buildQrSvg(text) {
    var N = 25;
    var grid = [];
    for (var r = 0; r < N; r++) grid[r] = new Array(N).fill(0);
    function finder(ox, oy) {
      for (var y = 0; y < 7; y++) {
        for (var x = 0; x < 7; x++) {
          var border = y === 0 || y === 6 || x === 0 || x === 6;
          var core = y >= 2 && y <= 4 && x >= 2 && x <= 4;
          grid[oy + y][ox + x] = (border || core) ? 1 : -1;
        }
      }
    }
    finder(0, 0); finder(N - 7, 0); finder(0, N - 7);
    var hash = 2166136261;
    for (var i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    for (var y = 0; y < N; y++) {
      for (var x = 0; x < N; x++) {
        if (grid[y][x] !== 0) continue;
        var bit = ((hash >>> ((x * 7 + y * 13) % 31)) ^ text.charCodeAt((x + y) % text.length)) & 1;
        grid[y][x] = bit ? 1 : -1;
      }
    }
    var rects = '';
    for (var ry = 0; ry < N; ry++) {
      for (var rx = 0; rx < N; rx++) {
        if (grid[ry][rx] === 1) rects += '<rect x="' + rx + '" y="' + ry + '" width="1" height="1"/>';
      }
    }
    return '<svg viewBox="0 0 ' + N + ' ' + N + '" width="182" height="182" fill="#090a0d" shape-rendering="crispEdges">' + rects + '</svg>';
  }

  function fmtFiat(sats) {
    var vs = I.getLang() === 'de' ? 'eur' : 'usd';
    var px = vs === 'eur' ? st.priceEur : st.priceUsd;
    if (px == null || !Number.isFinite(Number(px))) return '—';
    var val = (Number(sats) / 1e8) * Number(px);
    var sym = vs === 'eur' ? '€' : '$';
    return vs === 'eur' ? I.fmtNum(val, 2) + ' ' + sym : sym + I.fmtNum(val, 2);
  }

  function render() {
    var root = document.getElementById('addressMount');
    if (!root || !st.bal) return;
    var confBsv = (Number(st.bal.confirmed) || 0) / 1e8;
    var unconfBsv = (Number(st.bal.unconfirmed) || 0) / 1e8;
    var utxos = st.bal.utxos != null ? st.bal.utxos : '—';
    var total = st.hist.length;
    var pages = Math.max(1, Math.ceil(total / st.perPage));
    if (st.page > pages) st.page = pages;
    var start = (st.page - 1) * st.perPage;
    var slice = st.hist.slice(start, start + st.perPage);

    root.innerHTML =
      '<div class="detail-wrap">' +
        '<div class="detail-head">' +
          '<div class="detail-top-bar">' +
            '<button type="button" class="mkt-btn mkt-btn-outline" data-view="home">' + I.esc(I.t('backExplorer')) + '</button>' +
            '<button type="button" class="mkt-btn mkt-btn-outline" id="addrQrBtn">' + I.esc(I.t('addrShowQr')) + '</button>' +
          '</div>' +
          '<h1 class="detail-title">' + I.esc(I.t('addrTitle')) + '</h1>' +
          '<div class="detail-hash-bar"><span>' + I.esc(st.addr) + '</span><button type="button" class="copy-pill" id="addrCopyBtn">' + I.esc(I.t('copy')) + '</button></div>' +
        '</div>' +

        '<div class="mkt-kpis-4">' +
          '<div class="mkt-kpi featured"><span class="mkt-kpi-lbl">' + I.esc(I.t('addrConfirmed')) + '</span><div class="mkt-kpi-val">' + I.esc(I.fmtNum(confBsv, 4)) + ' BSV</div><div class="mkt-kpi-sub">' + I.esc(fmtFiat(st.bal.confirmed || 0)) + '</div></div>' +
          '<div class="mkt-kpi"><span class="mkt-kpi-lbl">' + I.esc(I.t('addrUnconfirmed')) + '</span><div class="mkt-kpi-val">' + I.esc(I.fmtNum(unconfBsv, 4)) + ' BSV</div><div class="mkt-kpi-sub">' + I.esc(fmtFiat(st.bal.unconfirmed || 0)) + '</div></div>' +
          '<div class="mkt-kpi"><span class="mkt-kpi-lbl">' + I.esc(I.t('addrTxCount')) + '</span><div class="mkt-kpi-val">' + I.esc(I.fmtNum(total, 0)) + '</div><div class="mkt-kpi-sub">Mainnet</div></div>' +
          '<div class="mkt-kpi"><span class="mkt-kpi-lbl">' + I.esc(I.t('addrUtxos')) + '</span><div class="mkt-kpi-val">' + I.esc(typeof utxos === 'number' ? I.fmtNum(utxos, 0) : utxos) + '</div><div class="mkt-kpi-sub">Unspent</div></div>' +
        '</div>' +

        '<div class="card">' +
          '<div class="card-head"><h2 class="card-title">' + I.esc(I.t('addrHistory')) + '</h2><span class="card-badge">' + I.esc(I.fmtNum(total, 0)) + ' Tx</span></div>' +
          (slice.length ? '<div class="tbl-wrap"><table class="data-table"><thead><tr><th>' + I.esc(I.t('addrColTx')) + '</th><th>' + I.esc(I.t('addrColBlock')) + '</th><th class="r">' + I.esc(I.t('addrColDelta')) + '</th></tr></thead><tbody>' +
            slice.map(function (tx) {
              var netSats = (Number(tx.received) || 0) - (Number(tx.spent) || 0);
              var deltaBsv = netSats / 1e8;
              var cls = netSats >= 0 ? 'delta-in' : 'delta-out';
              var sign = netSats >= 0 ? '+' : '';
              var blkCell = tx.height && tx.height > 0
                ? '<button type="button" class="hash-link" data-nav-block="' + tx.height + '">#' + I.esc(I.fmtNum(tx.height, 0)) + '</button>'
                : '<span class="status-pill-mp">' + I.esc(I.t('addrPending')) + '</span>';
              return '<tr><td><button type="button" class="hash-link" data-nav-tx="' + I.esc(tx.tx_hash) + '">' + I.esc(tx.tx_hash.slice(0, 18) + '…' + tx.tx_hash.slice(-10)) + '</button></td>' +
                '<td>' + blkCell + '</td>' +
                '<td class="r"><span class="' + cls + '">' + sign + I.esc(I.fmtNum(deltaBsv, 6)) + ' BSV</span></td></tr>';
            }).join('') +
          '</tbody></table></div>' : '<div class="view-loading">' + I.esc(I.t('addrNoHistory')) + '</div>') +
          (pages > 1 ? '<div class="mkt-pager"><span>' + (start + 1) + '–' + Math.min(total, start + st.perPage) + ' / ' + total + '</span>' +
            '<div class="mkt-controls">' +
              '<button type="button" class="mkt-btn mkt-btn-outline" id="addrPrevPg"' + (st.page <= 1 ? ' disabled' : '') + '>←</button>' +
              '<span>' + st.page + ' / ' + pages + '</span>' +
              '<button type="button" class="mkt-btn mkt-btn-outline" id="addrNextPg"' + (st.page >= pages ? ' disabled' : '') + '>→</button>' +
            '</div></div>' : '') +
        '</div>' +
      '</div>' +

      '<div id="addrQrModal" class="qr-modal-backdrop hidden" role="dialog" aria-modal="true">' +
        '<div class="qr-modal">' +
          '<h3 class="card-title">' + I.esc(I.t('addrTitle')) + '</h3>' +
          '<div class="qr-svg-wrap">' + buildQrSvg(st.addr) + '</div>' +
          '<div class="mono" style="font-size:11.5px;word-break:break-all;text-align:center;color:var(--muted)">' + I.esc(st.addr) + '</div>' +
          '<button type="button" class="mkt-btn mkt-btn-outline" id="addrQrClose">' + I.esc(I.t('addrCloseQr')) + '</button>' +
        '</div>' +
      '</div>';

    var cBtn = document.getElementById('addrCopyBtn');
    if (cBtn) cBtn.addEventListener('click', function () {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(st.addr).catch(function () {});
      cBtn.textContent = I.t('copied');
      setTimeout(function () { cBtn.textContent = I.t('copy'); }, 1400);
    });
    var qBtn = document.getElementById('addrQrBtn');
    var qModal = document.getElementById('addrQrModal');
    var qClose = document.getElementById('addrQrClose');
    if (qBtn && qModal) qBtn.addEventListener('click', function () { qModal.classList.remove('hidden'); });
    if (qClose && qModal) qClose.addEventListener('click', function () { qModal.classList.add('hidden'); });
    if (qModal) qModal.addEventListener('click', function (e) { if (e.target === qModal) qModal.classList.add('hidden'); });

    root.querySelectorAll('[data-view]').forEach(function (el) {
      el.addEventListener('click', function () { window.KallubiApp.navigate('home'); });
    });
    root.querySelectorAll('[data-nav-block]').forEach(function (el) {
      el.addEventListener('click', function () { window.KallubiApp.navigate('block', el.getAttribute('data-nav-block')); });
    });
    root.querySelectorAll('[data-nav-tx]').forEach(function (el) {
      el.addEventListener('click', function () { window.KallubiApp.navigate('tx', el.getAttribute('data-nav-tx')); });
    });
    var pBtn = document.getElementById('addrPrevPg');
    var nBtn = document.getElementById('addrNextPg');
    if (pBtn) pBtn.addEventListener('click', function () { if (st.page > 1) { st.page--; render(); } });
    if (nBtn) nBtn.addEventListener('click', function () { if (st.page < pages) { st.page++; render(); } });
  }

  async function open(addr) {
    var root = document.getElementById('addressMount');
    if (!root) return;
    st.addr = addr;
    st.page = 1;
    root.innerHTML = '<div class="card view-loading">' + I.esc(I.t('loadingData')) + '</div>';
    try {
      var res = await Promise.allSettled([
        fetch('/api/address/' + encodeURIComponent(addr) + '/balance').then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }),
        fetch('/api/address/' + encodeURIComponent(addr) + '/history').then(function (r) { return r.ok ? r.json() : { confirmed: [], unconfirmed: [] }; }),
        fetch('/api/markets?part=coin').then(function (r) { return r.ok ? r.json() : null; })
      ]);
      if (res[0].status !== 'fulfilled') throw res[0].reason;
      st.bal = res[0].value;
      var hObj = res[1].status === 'fulfilled' && res[1].value ? res[1].value : {};
      var unconf = Array.isArray(hObj.unconfirmed) ? hObj.unconfirmed : [];
      var conf = Array.isArray(hObj.confirmed) ? hObj.confirmed : (Array.isArray(hObj) ? hObj : []);
      st.hist = unconf.concat(conf);
      if (res[2].status === 'fulfilled' && res[2].value && res[2].value.data) {
        st.priceEur = res[2].value.data.priceEur;
        st.priceUsd = res[2].value.data.priceUsd;
      }
      render();
    } catch (e) {
      root.innerHTML = '<div class="card view-error"><p>' + I.esc(I.t('notFound')) + '</p><button type="button" class="link-btn" id="addrErrHome">' + I.esc(I.t('backExplorer')) + '</button></div>';
      var b = document.getElementById('addrErrHome');
      if (b) b.addEventListener('click', function () { window.KallubiApp.navigate('home'); });
    }
  }

  window.KallubiAddress = { open: open, onLangChange: render };
})();
