/* Kallubi BSV Explorer v2 · Block Detail View */
(function () {
  'use strict';
  var I = window.KallubiI18N;
  var st = { block: null, page: 1, perPage: 25 };

  function fmtTime(ts) {
    if (!ts) return '—';
    return new Date(Number(ts) * 1000).toLocaleString(I.locale(), { dateStyle: 'medium', timeStyle: 'medium' });
  }

  function copyBtn(val) {
    return '<button type="button" class="copy-pill" data-copy="' + I.esc(val) + '">' + I.esc(I.t('copy')) + '</button>';
  }

  function bindCopy(root) {
    root.querySelectorAll('[data-copy]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var v = btn.getAttribute('data-copy');
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(v).catch(function () {});
        btn.textContent = I.t('copied');
        setTimeout(function () { btn.textContent = I.t('copy'); }, 1400);
      });
    });
  }

  function render() {
    var root = document.getElementById('blockMount');
    if (!root || !st.block) return;
    var b = st.block;
    var txs = Array.isArray(b.tx) ? b.tx : [];
    var total = txs.length;
    var pages = Math.max(1, Math.ceil(total / st.perPage));
    if (st.page > pages) st.page = pages;
    var start = (st.page - 1) * st.perPage;
    var slice = txs.slice(start, start + st.perPage);

    var prevBtn = b.height > 0
      ? '<button type="button" class="mkt-btn mkt-btn-outline" data-nav-block="' + (b.height - 1) + '">' + I.esc(I.t('prevBlock')) + '</button>'
      : '';
    var nextBtn = b.nextblockhash
      ? '<button type="button" class="mkt-btn mkt-btn-outline" data-nav-block="' + (b.height + 1) + '">' + I.esc(I.t('nextBlock')) + '</button>'
      : '';

    var metaRows = [
      [I.t('blkHeight'), '#' + I.fmtNum(b.height, 0)],
      [I.t('blkTime'), fmtTime(b.time)],
      [I.t('blkTxCount'), I.fmtNum(b.txcount != null ? b.txcount : txs.length, 0)],
      [I.t('blkSize'), I.fmtBytes(b.size)],
      [I.t('blkMiner'), b.miner || 'Unknown'],
      [I.t('blkDiff'), b.difficulty != null ? I.fmtCompact(b.difficulty, 2) : '—'],
      [I.t('blkBits'), b.bits || '—'],
      [I.t('blkNonce'), b.nonce != null ? String(b.nonce) : '—'],
      [I.t('blkMerkle'), b.merkleroot || '—'],
      [I.t('blkPrevHash'), b.previousblockhash ? '<button type="button" class="hash-link" data-nav-block="' + I.esc(b.previousblockhash) + '">' + I.esc(b.previousblockhash.slice(0, 18) + '…' + b.previousblockhash.slice(-10)) + '</button>' : '—']
    ];
    if (b.nextblockhash) {
      metaRows.push([I.t('blkNextHash'), '<button type="button" class="hash-link" data-nav-block="' + I.esc(b.nextblockhash) + '">' + I.esc(b.nextblockhash.slice(0, 18) + '…' + b.nextblockhash.slice(-10)) + '</button>']);
    }

    root.innerHTML =
      '<div class="detail-wrap">' +
        '<div class="detail-head">' +
          '<div class="detail-top-bar">' +
            '<button type="button" class="mkt-btn mkt-btn-outline" data-view="home">' + I.esc(I.t('backExplorer')) + '</button>' +
            '<div class="detail-nav-btns">' + prevBtn + nextBtn + '</div>' +
          '</div>' +
          '<div class="detail-title-row">' +
            '<h1 class="detail-title">' + I.esc(I.t('blkTitle', { h: I.fmtNum(b.height, 0) })) +
              (b.confirmations ? '<span class="status-pill-ok">' + I.esc(I.t('blkConfirmed', { c: I.fmtNum(b.confirmations, 0) })) + '</span>' : '') +
              (b.miner ? '<span class="miner-pill">' + I.esc(b.miner) + '</span>' : '') +
            '</h1>' +
          '</div>' +
          '<div class="detail-hash-bar"><span>' + I.esc(b.hash) + '</span>' + copyBtn(b.hash) + '</div>' +
        '</div>' +

        '<div class="card"><div class="meta-grid">' +
          metaRows.map(function (r) {
            var valHtml = String(r[1]).indexOf('<button') === 0 ? r[1] : I.esc(r[1]);
            return '<div class="meta-row"><span class="meta-k">' + I.esc(r[0]) + '</span><span class="meta-v mono">' + valHtml + '</span></div>';
          }).join('') +
        '</div></div>' +

        '<div class="card">' +
          '<div class="card-head"><h2 class="card-title">' + I.esc(I.t('blkTxList')) + '</h2><span class="card-badge">' + I.esc(I.fmtNum(total, 0)) + ' Tx</span></div>' +
          '<div class="tbl-wrap"><table class="data-table"><thead><tr><th>#</th><th>TXID</th></tr></thead><tbody>' +
            slice.map(function (txid, i) {
              var idx = start + i;
              return '<tr><td class="mono" style="color:var(--dim);width:64px">' + idx + (idx === 0 ? ' · CB' : '') + '</td>' +
                '<td><button type="button" class="hash-link" data-nav-tx="' + I.esc(txid) + '">' + I.esc(txid) + '</button></td></tr>';
            }).join('') +
          '</tbody></table></div>' +
          (pages > 1 ? '<div class="mkt-pager"><span>' + (start + 1) + '–' + Math.min(total, start + st.perPage) + ' / ' + total + '</span>' +
            '<div class="mkt-controls">' +
              '<button type="button" class="mkt-btn mkt-btn-outline" id="blkPrevPg"' + (st.page <= 1 ? ' disabled' : '') + '>←</button>' +
              '<span>' + st.page + ' / ' + pages + '</span>' +
              '<button type="button" class="mkt-btn mkt-btn-outline" id="blkNextPg"' + (st.page >= pages ? ' disabled' : '') + '>→</button>' +
            '</div></div>' : '') +
        '</div>' +
      '</div>';

    bindCopy(root);
    root.querySelectorAll('[data-view]').forEach(function (el) {
      el.addEventListener('click', function () { window.KallubiApp.navigate('home'); });
    });
    root.querySelectorAll('[data-nav-block]').forEach(function (el) {
      el.addEventListener('click', function () { window.KallubiApp.navigate('block', el.getAttribute('data-nav-block')); });
    });
    root.querySelectorAll('[data-nav-tx]').forEach(function (el) {
      el.addEventListener('click', function () { window.KallubiApp.navigate('tx', el.getAttribute('data-nav-tx')); });
    });
    var pBtn = document.getElementById('blkPrevPg');
    var nBtn = document.getElementById('blkNextPg');
    if (pBtn) pBtn.addEventListener('click', function () { if (st.page > 1) { st.page--; render(); } });
    if (nBtn) nBtn.addEventListener('click', function () { if (st.page < pages) { st.page++; render(); } });
  }

  async function open(id) {
    var root = document.getElementById('blockMount');
    if (!root) return;
    st.page = 1;
    root.innerHTML = '<div class="card view-loading">' + I.esc(I.t('loadingData')) + '</div>';
    try {
      var isHash = /^[0-9a-fA-F]{64}$/.test(String(id));
      var url = isHash ? '/api/block/hash/' + encodeURIComponent(id) : '/api/block/height/' + encodeURIComponent(id);
      var r = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      st.block = await r.json();
      render();
    } catch (e) {
      root.innerHTML = '<div class="card view-error"><p>' + I.esc(I.t('notFound')) + '</p><button type="button" class="link-btn" id="blkErrHome">' + I.esc(I.t('backExplorer')) + '</button></div>';
      var b = document.getElementById('blkErrHome');
      if (b) b.addEventListener('click', function () { window.KallubiApp.navigate('home'); });
    }
  }

  window.KallubiBlock = { open: open, onLangChange: render };
})();
