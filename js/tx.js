/* Kallubi BSV Explorer v2 · Transaction Detail View */
(function () {
  'use strict';
  var I = window.KallubiI18N;
  var st = { tx: null, priceEur: null, priceUsd: null };

  function fmtTime(ts) {
    if (!ts) return '—';
    return new Date(Number(ts) * 1000).toLocaleString(I.locale(), { dateStyle: 'medium', timeStyle: 'medium' });
  }

  function hexToSafeUtf8(hex) {
    if (!hex || hex.length < 4) return '';
    try {
      var clean = hex.replace(/[^0-9a-fA-F]/g, '').slice(0, 240);
      var bytes = new Uint8Array(Math.floor(clean.length / 2));
      for (var i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.substr(i * 2, 2), 16);
      var str = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      var printable = str.replace(/[^ -~ -ÿ]/g, '·').trim();
      return printable.length >= 3 ? printable : '';
    } catch (e) { return ''; }
  }

  function fmtFiat(bsv) {
    var vs = I.getLang() === 'de' ? 'eur' : 'usd';
    var px = vs === 'eur' ? st.priceEur : st.priceUsd;
    if (px == null || !Number.isFinite(Number(px))) return '';
    var val = Number(bsv) * Number(px);
    var sym = vs === 'eur' ? '€' : '$';
    return vs === 'eur' ? '≈ ' + I.fmtNum(val, 2) + ' ' + sym : '≈ ' + sym + I.fmtNum(val, 2);
  }

  function render() {
    var root = document.getElementById('txMount');
    if (!root || !st.tx) return;
    var tx = st.tx;
    var vins = Array.isArray(tx.vin) ? tx.vin : [];
    var vouts = Array.isArray(tx.vout) ? tx.vout : [];
    var totalOut = vouts.reduce(function (s, o) { return s + (Number(o.value) || 0); }, 0);
    var conf = Number(tx.confirmations) || 0;

    var statusPill = conf > 0
      ? '<span class="status-pill-ok">' + I.esc(I.t('txStatusConfirmed', { c: I.fmtNum(conf, 0) })) + '</span>'
      : '<span class="status-pill-mp">' + I.esc(I.t('txStatusMempool')) + '</span>';

    var metaRows = [
      [I.t('txSize'), I.fmtBytes(tx.size)],
      [I.t('txTime'), fmtTime(tx.time || tx.blocktime)],
      [I.t('txTotalOut'), I.fmtNum(totalOut, 8) + ' BSV ' + fmtFiat(totalOut)]
    ];
    if (tx.blockhash) {
      metaRows.unshift([I.t('txBlock'), '<button type="button" class="hash-link" data-nav-block="' + I.esc(tx.blockhash) + '">' + I.esc(tx.blockhash.slice(0, 18) + '…' + tx.blockhash.slice(-10)) + '</button>']);
    }
    if (tx.fee != null && Number.isFinite(Number(tx.fee))) {
      metaRows.push([I.t('txFee'), I.fmtNum(tx.fee, 0) + ' sat']);
    }

    var inHtml = vins.map(function (vi) {
      if (vi.coinbase) {
        return '<div class="io-item"><div class="io-row"><span class="io-badge-cb">' + I.esc(I.t('txCoinbase')) + '</span></div>' +
          '<div class="op-return-box">' + I.esc(vi.coinbase.slice(0, 120)) + '</div></div>';
      }
      var refTx = vi.txid || '';
      return '<div class="io-item"><div class="io-row">' +
        '<button type="button" class="io-addr" data-nav-tx="' + I.esc(refTx) + '">' + I.esc(I.t('txFromPrev', { v: vi.vout != null ? vi.vout : 0, t: refTx.slice(0, 12) + '…' + refTx.slice(-8) })) + '</button>' +
      '</div></div>';
    }).join('');

    var outHtml = vouts.map(function (vo) {
      var spk = vo.scriptPubKey || {};
      var asm = spk.asm || '';
      var isOp = spk.type === 'nulldata' || asm.indexOf('OP_RETURN') !== -1 || asm.indexOf('0 OP_RETURN') === 0;
      var addr = (Array.isArray(spk.addresses) && spk.addresses[0]) || spk.address || null;
      var valStr = I.fmtNum(vo.value, 8) + ' BSV';
      if (isOp) {
        var preview = hexToSafeUtf8(spk.hex || '');
        return '<div class="io-item"><div class="io-row"><span class="io-badge-op">' + I.esc(I.t('txOpReturn')) + '</span><span class="io-val">' + I.esc(valStr) + '</span></div>' +
          '<div class="op-return-box">' + I.esc(preview || (spk.hex || asm).slice(0, 180)) + '</div></div>';
      }
      if (addr) {
        return '<div class="io-item"><div class="io-row">' +
          '<button type="button" class="io-addr" data-nav-addr="' + I.esc(addr) + '">' + I.esc(addr) + '</button>' +
          '<span class="io-val">' + I.esc(valStr) + '</span>' +
        '</div></div>';
      }
      return '<div class="io-item"><div class="io-row"><span class="io-badge-op">' + I.esc(I.t('txNonStandard')) + '</span><span class="io-val">' + I.esc(valStr) + '</span></div></div>';
    }).join('');

    root.innerHTML =
      '<div class="detail-wrap">' +
        '<div class="detail-head">' +
          '<div class="detail-top-bar"><button type="button" class="mkt-btn mkt-btn-outline" data-view="home">' + I.esc(I.t('backExplorer')) + '</button>' + statusPill + '</div>' +
          '<h1 class="detail-title">' + I.esc(I.t('txTitle')) + '</h1>' +
          '<div class="detail-hash-bar"><span>' + I.esc(tx.txid) + '</span><button type="button" class="copy-pill" id="txCopyBtn">' + I.esc(I.t('copy')) + '</button></div>' +
        '</div>' +

        '<div class="card"><div class="meta-grid">' +
          metaRows.map(function (r) {
            var v = String(r[1]).indexOf('<button') === 0 ? r[1] : I.esc(r[1]);
            return '<div class="meta-row"><span class="meta-k">' + I.esc(r[0]) + '</span><span class="meta-v mono">' + v + '</span></div>';
          }).join('') +
        '</div></div>' +

        '<div class="io-grid">' +
          '<div class="card"><div class="card-head"><h2 class="card-title">' + I.esc(I.t('txInputs')) + '</h2><span class="card-badge">' + vins.length + '</span></div><div class="io-list">' + inHtml + '</div></div>' +
          '<div class="io-arrow" aria-hidden="true">→</div>' +
          '<div class="card"><div class="card-head"><h2 class="card-title">' + I.esc(I.t('txOutputs')) + '</h2><span class="card-badge">' + vouts.length + '</span></div><div class="io-list">' + outHtml + '</div></div>' +
        '</div>' +
      '</div>';

    var cBtn = document.getElementById('txCopyBtn');
    if (cBtn) cBtn.addEventListener('click', function () {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(tx.txid).catch(function () {});
      cBtn.textContent = I.t('copied');
      setTimeout(function () { cBtn.textContent = I.t('copy'); }, 1400);
    });
    root.querySelectorAll('[data-view]').forEach(function (el) {
      el.addEventListener('click', function () { window.KallubiApp.navigate('home'); });
    });
    root.querySelectorAll('[data-nav-block]').forEach(function (el) {
      el.addEventListener('click', function () { window.KallubiApp.navigate('block', el.getAttribute('data-nav-block')); });
    });
    root.querySelectorAll('[data-nav-tx]').forEach(function (el) {
      el.addEventListener('click', function () { window.KallubiApp.navigate('tx', el.getAttribute('data-nav-tx')); });
    });
    root.querySelectorAll('[data-nav-addr]').forEach(function (el) {
      el.addEventListener('click', function () { window.KallubiApp.navigate('address', el.getAttribute('data-nav-addr')); });
    });
  }

  async function open(txid) {
    var root = document.getElementById('txMount');
    if (!root) return;
    root.innerHTML = '<div class="card view-loading">' + I.esc(I.t('loadingData')) + '</div>';
    try {
      var res = await Promise.allSettled([
        fetch('/api/tx/' + encodeURIComponent(txid), { headers: { Accept: 'application/json' } }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }),
        fetch('/api/markets?part=coin', { headers: { Accept: 'application/json' } }).then(function (r) { return r.ok ? r.json() : null; })
      ]);
      if (res[0].status !== 'fulfilled') throw res[0].reason;
      st.tx = res[0].value;
      if (res[1].status === 'fulfilled' && res[1].value && res[1].value.data) {
        st.priceEur = res[1].value.data.priceEur;
        st.priceUsd = res[1].value.data.priceUsd;
      }
      render();
    } catch (e) {
      root.innerHTML = '<div class="card view-error"><p>' + I.esc(I.t('notFound')) + '</p><button type="button" class="link-btn" id="txErrHome">' + I.esc(I.t('backExplorer')) + '</button></div>';
      var b = document.getElementById('txErrHome');
      if (b) b.addEventListener('click', function () { window.KallubiApp.navigate('home'); });
    }
  }

  window.KallubiTx = { open: open, onLangChange: render };
})();
