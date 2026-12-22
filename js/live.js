/* Kallubi BSV Explorer v2 · Live Mempool Monitor */
(function () {
  'use strict';
  var I = window.KallubiI18N;
  var st = { live: null, paused: false, timer: null };

  function render() {
    var root = document.getElementById('liveMount');
    if (!root) return;
    var d = st.live || {};
    var win = d.window || {};
    var mp = d.mempool || {};
    var recents = Array.isArray(d.recent) ? d.recent : [];

    root.innerHTML =
      '<div class="detail-wrap">' +
        '<div class="live-ctrl-bar">' +
          '<div><h1 class="mkt-title">' + I.esc(I.t('liveTitle')) + '</h1><p class="mkt-sub">' + I.esc(I.t('liveSub')) + '</p></div>' +
          '<div class="mkt-controls">' +
            '<span class="live-pill"><span class="live-dot" style="' + (st.paused ? 'background:var(--dim);box-shadow:none' : '') + '"></span>' + I.esc(st.paused ? I.t('livePaused') : I.t('liveStreaming')) + '</span>' +
            '<button type="button" class="mkt-btn mkt-btn-outline" id="livePauseBtn">' + I.esc(st.paused ? I.t('liveResume') : I.t('livePause')) + '</button>' +
            '<a class="link-btn" style="margin-top:0" href="/live">' + I.esc(I.t('liveOpenWall')) + '</a>' +
          '</div>' +
        '</div>' +

        '<div class="mkt-kpis-4">' +
          '<div class="mkt-kpi featured"><span class="mkt-kpi-lbl">' + I.esc(I.t('liveTps')) + '</span><div class="mkt-kpi-val">' + I.esc(win.tps != null ? I.fmtNum(win.tps, 2) + ' TPS' : '—') + '</div><div class="mkt-kpi-sub">20-Block Window</div></div>' +
          '<div class="mkt-kpi"><span class="mkt-kpi-lbl">' + I.esc(I.t('livePeakTps')) + '</span><div class="mkt-kpi-val">' + I.esc(win.peak ? I.fmtNum(win.peak.tps, 2) + ' TPS' : '—') + '</div><div class="mkt-kpi-sub">' + I.esc(win.peak ? 'Block #' + I.fmtNum(win.peak.height, 0) : '—') + '</div></div>' +
          '<div class="mkt-kpi"><span class="mkt-kpi-lbl">' + I.esc(I.t('liveMempoolTx')) + '</span><div class="mkt-kpi-val">' + I.esc(I.fmtNum(mp.tx, 0)) + '</div><div class="mkt-kpi-sub">Unconfirmed</div></div>' +
          '<div class="mkt-kpi"><span class="mkt-kpi-lbl">' + I.esc(I.t('liveMempoolSize')) + '</span><div class="mkt-kpi-val">' + I.esc(I.fmtBytes(mp.bytes)) + '</div><div class="mkt-kpi-sub">Mainnet Mempool</div></div>' +
        '</div>' +

        '<div class="card">' +
          '<div class="card-head"><h2 class="card-title">' + I.esc(I.t('liveFeed')) + '</h2><span class="card-badge">' + recents.length + ' Tx</span></div>' +
          '<div class="tx-feed">' +
            (recents.length ? recents.map(function (tx) {
              var meta = tx.seen != null ? I.t('txSeen', { a: I.fmtAge(tx.seen) }) : I.t('txStatusMempool');
              var feeHtml = (tx.fee != null && Number.isFinite(Number(tx.fee))) ? '<span class="tx-badge-fee">' + I.esc(I.fmtNum(tx.fee, 0)) + ' sat</span>' : '';
              return '<div class="tx-item-rich">' +
                '<div class="tx-left"><div class="tx-top-row">' +
                  '<button type="button" class="tx-hash-btn" data-nav-tx="' + I.esc(tx.id) + '">' + I.esc(tx.id) + '</button>' +
                  '<button type="button" class="tx-copy-btn" data-copy="' + I.esc(tx.id) + '">' + I.esc(I.t('copy')) + '</button>' +
                '</div><span class="tx-meta">' + I.esc(meta) + '</span></div>' +
                '<div class="tx-badges"><span class="tx-badge-mp">' + I.esc(I.t('txStatusMempool')) + '</span>' + feeHtml + '<span class="tx-size-pill">' + I.esc(I.fmtBytes(tx.size)) + '</span></div>' +
              '</div>';
            }).join('') : '<div class="view-loading">' + I.esc(I.t('noRecentTx')) + '</div>') +
          '</div>' +
        '</div>' +
      '</div>';

    var pb = document.getElementById('livePauseBtn');
    if (pb) pb.addEventListener('click', function () { st.paused = !st.paused; render(); });
    root.querySelectorAll('[data-nav-tx]').forEach(function (el) {
      el.addEventListener('click', function () { window.KallubiApp.navigate('tx', el.getAttribute('data-nav-tx')); });
    });
    root.querySelectorAll('[data-copy]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var v = btn.getAttribute('data-copy');
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(v).catch(function () {});
        btn.textContent = I.t('copied');
        setTimeout(function () { btn.textContent = I.t('copy'); }, 1400);
      });
    });
  }

  async function poll() {
    if (st.paused) return;
    try {
      var r = await fetch('/api/live');
      if (r.ok) { st.live = await r.json(); render(); }
    } catch (e) {}
  }

  function open() {
    poll();
    if (!st.timer) st.timer = setInterval(poll, 10000);
  }

  function close() {
    if (st.timer) { clearInterval(st.timer); st.timer = null; }
  }

  window.KallubiLive = { open: open, close: close, onLangChange: render };
})();
