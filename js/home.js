/* Kallubi BSV Explorer v2 · Home View */
(function () {
  'use strict';

  var I = window.KallubiI18N;
  var state = {
    live: null,
    net: null,
    blocks: [],
    mkt: null,
    loading: false,
    timer: null
  };

  function $(id) { return document.getElementById(id); }

  function shortHash(h) {
    if (!h || h.length < 16) return h || '—';
    return h.slice(0, 10) + '…' + h.slice(-8);
  }

  function fmtCur(val, vs) {
    if (val == null || !Number.isFinite(Number(val))) return '—';
    var n = Number(val);
    var dec = n >= 100 ? 0 : (n >= 1 ? 2 : 4);
    var sym = vs === 'eur' ? '€' : '$';
    return I.getLang() === 'de'
      ? I.fmtNum(n, dec) + ' ' + sym
      : sym + I.fmtNum(n, dec);
  }

  function fmtCurCompact(val, vs) {
    if (val == null || !Number.isFinite(Number(val))) return '—';
    var sym = vs === 'eur' ? '€' : '$';
    var s = I.fmtCompact(val, 2);
    return I.getLang() === 'de' ? s + ' ' + sym : sym + s;
  }

  function renderMiniLineSvg(vals, gradId, strokeColor, opts) {
    if (!Array.isArray(vals) || vals.length < 2) return '';
    var clean = vals.map(Number).filter(Number.isFinite);
    if (clean.length < 2) return '';
    var o = opts || {};
    var w = o.w || 180, h = o.h || 26, pad = o.pad || 2, padR = o.dot ? 6 : pad;
    var max = Math.max.apply(null, clean);
    var min = Math.min.apply(null, clean);
    var span = Math.max(1e-9, max - min);
    var coords = clean.map(function (v, idx) {
      var x = pad + (idx / (clean.length - 1)) * (w - pad - padR);
      var y = pad + (1 - (v - min) / span) * (h - pad * 2);
      return [x, y];
    });
    var pts = coords.map(function (c) { return c[0].toFixed(1) + ',' + c[1].toFixed(1); });
    var last = coords[coords.length - 1];
    var area = pad + ',' + (h - pad) + ' ' + pts.join(' ') + ' ' + last[0].toFixed(1) + ',' + (h - pad);
    var col = strokeColor || 'var(--gold)';
    var dotSvg = o.dot
      ? '<circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="4.5" fill="' + col + '" opacity="0.28"/>' +
        '<circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="2.4" fill="' + col + '"/>'
      : '';
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' +
      '<defs><linearGradient id="' + gradId + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="' + col + '" stop-opacity="' + (o.fillOp || '0.30') + '"/>' +
      '<stop offset="100%" stop-color="' + col + '" stop-opacity="0"/>' +
      '</linearGradient></defs>' +
      '<polygon points="' + area + '" fill="url(#' + gradId + ')"/>' +
      '<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + col + '" stroke-width="' + (o.sw || '1.6') + '" stroke-linecap="round" stroke-linejoin="round"/>' +
      dotSvg +
      '</svg>';
  }

  function renderMiniBarsSvg(vals) {
    if (!Array.isArray(vals) || vals.length < 2) return '';
    var clean = vals.map(Number).filter(Number.isFinite);
    if (!clean.length) return '';
    var w = 180, h = 26, gap = 2;
    var max = Math.max.apply(null, clean.concat([1]));
    var bw = Math.max(2, (w - gap * (clean.length - 1)) / clean.length);
    var rects = clean.map(function (v, i) {
      var bh = Math.max(2, (v / max) * (h - 2));
      var x = i * (bw + gap);
      var y = h - bh;
      var op = (0.35 + 0.65 * (v / max)).toFixed(2);
      return '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="1.5" fill="var(--gold)" opacity="' + op + '"/>';
    }).join('');
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' + rects + '</svg>';
  }

  function renderSparkSvg(vals) {
    if (!Array.isArray(vals) || vals.length < 2) return '';
    var w = 240, h = 44, pad = 4;
    var max = Math.max.apply(null, vals.concat([1]));
    var min = Math.min.apply(null, vals.concat([0]));
    var span = Math.max(1, max - min);
    var pts = vals.map(function (v, idx) {
      var x = pad + (idx / (vals.length - 1)) * (w - pad * 2);
      var y = h - pad - ((v - min) / span) * (h - pad * 2);
      return x.toFixed(1) + ',' + y.toFixed(1);
    });
    var area = pad + ',' + (h - pad) + ' ' + pts.join(' ') + ' ' + (w - pad) + ',' + (h - pad);
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' +
      '<defs><linearGradient id="netGrad" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="var(--gold)" stop-opacity="0.32"/>' +
      '<stop offset="100%" stop-color="var(--gold)" stop-opacity="0"/>' +
      '</linearGradient></defs>' +
      '<polygon points="' + area + '" fill="url(#netGrad)"/>' +
      '<polyline points="' + pts.join(' ') + '" fill="none" stroke="var(--gold)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg>';
  }

  function renderBlockChainStrip() {
    var strip = $('blockChainStrip');
    if (!strip) return;
    var mp = state.live && state.live.mempool;
    var blks = state.blocks.slice(0, 6);
    var maxSz = blks.reduce(function (m, b) { return Math.max(m, Number(b.size) || 0); }, 1024);

    var mpTx = mp ? I.fmtNum(mp.tx, 0) + ' Tx' : '—';
    var mpSz = mp ? I.fmtBytes(mp.bytes) : '—';
    var mpFill = mp && mp.bytes ? Math.min(100, Math.max(18, Math.round((mp.bytes / (128 * 1024 * 1024)) * 100))) : 35;

    var html =
      '<div class="blk-card blk-mempool">' +
        '<div class="blk-c-top">' +
          '<span class="blk-c-height">' + I.esc(I.t('chainPending')) + '</span>' +
          '<span class="blk-mp-dot" aria-hidden="true"></span>' +
        '</div>' +
        '<div class="blk-fill-track"><div class="blk-fill-bar" style="width:' + mpFill + '%"></div></div>' +
        '<div class="blk-c-stats"><span>' + I.esc(mpTx) + '</span><span class="blk-c-size">' + I.esc(mpSz) + '</span></div>' +
        '<div class="blk-c-miner">' + I.esc(I.t('chainNextBlock')) + '</div>' +
      '</div>' +
      '<div class="chain-sep" aria-hidden="true">→</div>';

    html += blks.map(function (b) {
      var sz = Number(b.size) || 0;
      // Logarithmic-smoothed proportional bar so small blocks stay visible while large blocks pop
      var pct = Math.min(100, Math.max(8, Math.round((Math.log10(sz + 10) / Math.log10(maxSz + 10)) * 100)));
      return '<button type="button" class="blk-card" data-block-height="' + I.esc(b.height) + '">' +
        '<div class="blk-c-top">' +
          '<span class="blk-c-height">#' + I.esc(I.fmtNum(b.height, 0)) + '</span>' +
          '<span class="blk-c-age">' + I.esc(I.fmtAge(b.time)) + '</span>' +
        '</div>' +
        '<div class="blk-fill-track"><div class="blk-fill-bar" style="width:' + pct + '%"></div></div>' +
        '<div class="blk-c-stats"><span>' + I.esc(I.fmtNum(b.txcount, 0)) + ' Tx</span><span class="blk-c-size">' + I.esc(I.fmtBytes(sz)) + '</span></div>' +
        '<div class="blk-c-miner">' + I.esc(b.miner || 'Unknown') + '</div>' +
      '</button>';
    }).join('');

    strip.innerHTML = html;
    strip.querySelectorAll('[data-block-height]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (window.KallubiApp && window.KallubiApp.search) {
          window.KallubiApp.search(btn.getAttribute('data-block-height'));
        }
      });
    });
  }

  function render() {
    var vs = I.getLang() === 'de' ? 'eur' : 'usd';
    var live = state.live;
    var net = state.net;
    var mkt = state.mkt;

    var tipH = (live && live.tip && live.tip.height) || (net && net.chain && net.chain.height);
    if (tipH) {
      $('liveStatusText').textContent = I.t('liveConnected', { h: I.fmtNum(tipH, 0) });
      $('kpiHeightVal').textContent = I.fmtNum(tipH, 0);
      if ($('exBlockVal')) $('exBlockVal').textContent = String(tipH);
      if ($('exBlockPill')) $('exBlockPill').setAttribute('data-query', String(tipH));
    }
    if (live && live.tip) {
      $('kpiHeightSub').textContent = I.fmtAge(live.tip.time) + ' · ' + I.fmtNum(live.tip.tx, 0) + ' Tx';
    }
    if (live && Array.isArray(live.recent) && live.recent[0] && live.recent[0].id) {
      var rTx = live.recent[0].id;
      if ($('exTxVal')) $('exTxVal').textContent = rTx.slice(0, 8) + '…' + rTx.slice(-6);
      if ($('exTxPill')) $('exTxPill').setAttribute('data-query', rTx);
    }
    if ($('exAddrPill')) $('exAddrPill').setAttribute('data-query', '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa');

    var nowStr = new Date().toLocaleTimeString(I.locale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    $('homeUpdated').textContent = I.t('updatedAt', { t: nowStr });

    // Price KPI + Markets quick preview
    var priceVal = null, chg24 = null, hi24 = null, lo24 = null, mcap = null, vol24 = null, rank = null;
    if (mkt) {
      priceVal = vs === 'eur' ? mkt.priceEur : mkt.priceUsd;
      chg24 = vs === 'eur' ? mkt.change24hEur : mkt.change24hUsd;
      if (chg24 == null) chg24 = mkt.change24hUsd;
      hi24 = vs === 'eur' ? mkt.high24hEur : mkt.high24hUsd;
      lo24 = vs === 'eur' ? mkt.low24hEur : mkt.low24hUsd;
      mcap = vs === 'eur' ? mkt.marketCapEur : mkt.marketCapUsd;
      vol24 = vs === 'eur' ? mkt.volume24hEur : mkt.volume24hUsd;
      rank = mkt.rank;
    } else if (net && net.price && net.price.usd != null) {
      priceVal = net.price.usd;
      vs = 'usd';
    }

    if (priceVal != null) {
      $('kpiPriceVal').textContent = fmtCur(priceVal, vs);
    }
    if (mkt && $('kpiPriceAlt')) {
      var altVs = vs === 'eur' ? 'usd' : 'eur';
      var altVal = altVs === 'eur' ? mkt.priceEur : mkt.priceUsd;
      $('kpiPriceAlt').textContent = altVal != null ? fmtCur(altVal, altVs) : '';
    }
    var deltaEl = $('kpiPriceDelta');
    var priceUp = true;
    if (chg24 != null && Number.isFinite(Number(chg24))) {
      priceUp = Number(chg24) >= 0;
      deltaEl.className = 'kpi-delta ' + (priceUp ? 'up' : 'down');
      deltaEl.textContent = (priceUp ? '▲ +' : '▼ ') + I.fmtNum(chg24, 2) + ' %';
    } else {
      deltaEl.className = 'kpi-delta hidden';
    }
    if (hi24 != null && lo24 != null && priceVal != null) {
      var loLbl = I.getLang() === 'de' ? 'T ' : 'L ';
      var hiLbl = 'H ';
      if ($('kpiPriceLow')) $('kpiPriceLow').textContent = loLbl + fmtCur(lo24, vs);
      if ($('kpiPriceHigh')) $('kpiPriceHigh').textContent = hiLbl + fmtCur(hi24, vs);
      var spanHL = Math.max(1e-9, Number(hi24) - Number(lo24));
      var pctPos = Math.min(98, Math.max(2, ((Number(priceVal) - Number(lo24)) / spanHL) * 100));
      if ($('kpiPriceRangeFill')) $('kpiPriceRangeFill').style.width = pctPos.toFixed(1) + '%';
      if ($('kpiPriceRangeDot')) $('kpiPriceRangeDot').style.left = pctPos.toFixed(1) + '%';
    }
    if (rank) $('mktQuickRank').textContent = '#' + rank;
    if (mcap != null && $('mktQuickCapVal')) $('mktQuickCapVal').textContent = fmtCurCompact(mcap, vs);
    if (vol24 != null && $('mktQuickVolVal')) $('mktQuickVolVal').textContent = fmtCurCompact(vol24, vs);

    // Real 24h KPI Mini-Sparklines from /api/network ranges['24h']
    var r24 = net && net.ranges && net.ranges['24h'];
    if (r24) {
      if (Array.isArray(r24.rate) && r24.rate.length >= 2) {
        $('kpiPriceSpark').innerHTML = renderMiniLineSvg(r24.rate, 'gPrice', 'var(--gold)', { w: 220, h: 40, pad: 4, sw: '2', fillOp: '0.36', dot: true });
      }
      if (Array.isArray(r24.blocks) && r24.blocks.length >= 2) {
        $('kpiHeightSpark').innerHTML = renderMiniBarsSvg(r24.blocks);
      }
      if (Array.isArray(r24.size) && r24.size.length >= 2) {
        $('kpiHashSpark').innerHTML = renderMiniLineSvg(r24.size, 'gHash', 'var(--gold)');
      }
      if (Array.isArray(r24.tx) && r24.tx.length >= 2) {
        $('kpiTx24Spark').innerHTML = renderMiniLineSvg(r24.tx, 'gTx', 'var(--gold)');
      }
    }

    // Hashrate KPI
    if (net && net.chain) {
      $('kpiHashVal').textContent = I.fmtHashrate(net.chain.hashrate);
      $('kpiHashSub').textContent = I.t('kpiDifficulty', { d: I.fmtCompact(net.chain.difficulty, 2) });
    }

    // 24h TX KPI
    if (r24 && Array.isArray(r24.tx)) {
      var tx24 = r24.tx.reduce(function (a, b) { return a + (Number(b) || 0); }, 0);
      var blk24 = (r24.blocks || []).reduce(function (a, b) { return a + (Number(b) || 0); }, 0);
      $('kpiTx24Val').textContent = I.fmtNum(tx24, 0);
      $('kpiTx24Sub').textContent = I.t('kpiBlocksToday', { b: I.fmtNum(blk24, 0) });
    } else if (live && live.today) {
      $('kpiTx24Val').textContent = I.fmtNum(live.today.tx, 0);
      $('kpiTx24Sub').textContent = I.t('kpiBlocksToday', { b: I.fmtNum(live.today.blocks, 0) });
    }

    // Fee KPI + real median/avg efficiency meter
    if (live && live.fee) {
      $('kpiFeeVal').textContent = I.fmtNum(live.fee.avg_sats, 0) + ' sat';
      var usdFee = live.fee.median_usd_cents != null
        ? '$' + (Number(live.fee.median_usd_cents) / 100).toFixed(5)
        : '—';
      $('kpiFeeSub').textContent = I.t('kpiMedianFee', { s: I.fmtNum(live.fee.median_sats, 0), u: usdFee });
      var ratio = live.fee.avg_sats > 0 ? Math.min(100, Math.max(8, Math.round((live.fee.median_sats / live.fee.avg_sats) * 100))) : 20;
      if ($('kpiFeeMeterFill')) $('kpiFeeMeterFill').style.width = ratio + '%';
    }

    // Visual Block Chain Strip
    renderBlockChainStrip();

    // Latest Blocks table with relative size bars
    var tbody = $('blocksBody');
    if (state.blocks.length) {
      $('blocksCountBadge').textContent = '#' + I.fmtNum(state.blocks[0].height, 0);
      var maxBlkSz = state.blocks.reduce(function (m, b) { return Math.max(m, Number(b.size) || 0); }, 1024);
      tbody.innerHTML = state.blocks.map(function (b) {
        var sz = Number(b.size) || 0;
        var pct = Math.min(100, Math.max(6, Math.round((Math.log10(sz + 10) / Math.log10(maxBlkSz + 10)) * 100)));
        return '<tr class="blk-row-link" data-blk-row="' + I.esc(b.height) + '">' +
          '<td><span class="blk-height">' + I.esc(I.fmtNum(b.height, 0)) + '</span></td>' +
          '<td class="col-hide-sm"><span class="hash-chip">' + I.esc(shortHash(b.hash)) + '</span></td>' +
          '<td><span class="miner-pill">' + I.esc(b.miner || 'Unknown') + '</span></td>' +
          '<td class="r">' + I.esc(I.fmtNum(b.txcount, 0)) + '</td>' +
          '<td class="r col-hide-sm"><span class="size-cell"><span>' + I.esc(I.fmtBytes(sz)) + '</span><span class="size-bar-track"><span class="size-bar-fill" style="width:' + pct + '%"></span></span></span></td>' +
          '<td class="r" style="color:var(--muted)">' + I.esc(I.fmtAge(b.time)) + '</td>' +
          '</tr>';
      }).join('');
      tbody.querySelectorAll('[data-blk-row]').forEach(function (tr) {
        tr.addEventListener('click', function () {
          if (window.KallubiApp && window.KallubiApp.navigate) {
            window.KallubiApp.navigate('block', tr.getAttribute('data-blk-row'));
          }
        });
      });
    }

    // Richer Live TX Feed (all real fields from /api/live: id, size, fee if present, seen if present)
    if (live && live.mempool) {
      $('mempoolBadge').textContent = I.t('mempoolLbl', { tx: I.fmtNum(live.mempool.tx, 0) });
    }
    var txList = $('liveTxList');
    var recents = (live && Array.isArray(live.recent)) ? live.recent.slice(0, 6) : [];
    if (recents.length) {
      txList.innerHTML = recents.map(function (tx) {
        var metaText = tx.seen != null ? I.t('txSeen', { a: I.fmtAge(tx.seen) }) : I.t('txStatusMempool');
        var feeHtml = (tx.fee != null && Number.isFinite(Number(tx.fee)))
          ? '<span class="tx-badge-fee">' + I.esc(I.fmtNum(tx.fee, 0)) + ' sat</span>'
          : '';
        return '<div class="tx-item-rich">' +
          '<div class="tx-left">' +
            '<div class="tx-top-row">' +
              '<button type="button" class="tx-hash-btn" data-txid="' + I.esc(tx.id) + '">' + I.esc(shortHash(tx.id)) + '</button>' +
              '<button type="button" class="tx-copy-btn" data-copy="' + I.esc(tx.id) + '">' + I.esc(I.t('txCopyHint')) + '</button>' +
            '</div>' +
            '<span class="tx-meta">' + I.esc(metaText) + '</span>' +
          '</div>' +
          '<div class="tx-badges">' +
            '<span class="tx-badge-mp">' + I.esc(I.t('txStatusMempool')) + '</span>' +
            feeHtml +
            '<span class="tx-size-pill">' + I.esc(I.fmtBytes(tx.size)) + '</span>' +
          '</div>' +
        '</div>';
      }).join('');

      txList.querySelectorAll('[data-txid]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (window.KallubiApp && window.KallubiApp.search) {
            window.KallubiApp.search(btn.getAttribute('data-txid'));
          }
        });
      });
      txList.querySelectorAll('[data-copy]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var val = btn.getAttribute('data-copy');
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(val).catch(function () {});
          }
          btn.textContent = I.t('txCopied');
          setTimeout(function () { btn.textContent = I.t('txCopyHint'); }, 1400);
        });
      });
    } else if (live) {
      txList.innerHTML = '<div class="tx-item"><span class="tx-meta">' + I.esc(I.t('noRecentTx')) + '</span></div>';
    }

    // Network preview sparkline
    if (live && live.window) {
      $('netTpsVal').textContent = I.fmtNum(live.window.tps, 2) + ' TPS';
      var pk = live.window.peak ? I.fmtNum(live.window.peak.tps, 2) : '—';
      var mpSz = live.mempool ? I.fmtBytes(live.mempool.bytes) : '—';
      $('netMempoolVal').textContent = I.t('netPeak', { p: pk, m: mpSz });
    }
    if (live && live.spark && Array.isArray(live.spark.tx)) {
      $('netSparkWrap').innerHTML = renderSparkSvg(live.spark.tx);
    }
  }

  async function fetchJson(url) {
    var r = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  async function loadAll() {
    if (state.loading) return;
    state.loading = true;
    try {
      await Promise.allSettled([
        fetchJson('/api/live').then(function (v) { if (v && v.ok) { state.live = v; render(); } }),
        fetchJson('/api/network').then(function (v) { if (v && v.ok) { state.net = v; render(); } }),
        fetchJson('/api/blocks?count=8').then(function (v) { if (v && Array.isArray(v.blocks)) { state.blocks = v.blocks; render(); } }),
        fetchJson('/api/markets?part=coin').then(function (v) { if (v && v.ok) { state.mkt = v.data; render(); } })
      ]);
    } finally {
      state.loading = false;
    }
  }

  function init() {
    loadAll();
    if (!state.timer) {
      state.timer = setInterval(loadAll, 20000);
    }
  }

  window.KallubiHome = {
    init: init,
    refresh: loadAll,
    onLangChange: render
  };
})();
