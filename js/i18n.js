/* Kallubi BSV Explorer v2 · i18n (DE / EN) & Formatters */
(function () {
  'use strict';

  var STORAGE_KEY = 'kallubi_v2_lang';
  var lang = 'de';

  var dict = {
    de: {
      navExplorer: 'Explorer',
      navMarkets: 'Märkte',
      navNetwork: 'Netzwerk',
      navLive: 'Live',
      navTools: 'Tools',
      navMore: 'Mehr',

      searchPh: 'Blockhöhe, TXID oder BSV-Adresse suchen…',
      searchEmpty: 'Bitte eine Blockhöhe, 64-stellige TXID oder BSV-Adresse eingeben.',
      searchBlockHint: 'Block #{q} erkannt — Detailansicht folgt in Etappe 2 von Explorer v2.',
      searchTxHint: 'Transaktion {q} erkannt — Detailansicht folgt in Etappe 2 von Explorer v2.',
      searchAddrHint: 'BSV-Adresse {q} erkannt — Detailansicht folgt in Etappe 2 von Explorer v2.',
      searchUnknown: 'Eingabe „{q}“ ist weder Blockhöhe, TXID noch BSV-Adresse.',

      liveConnected: 'Mainnet live · Block #{h}',
      liveLoading: 'Verbinde mit BSV Mainnet…',
      heroTitle: 'Bitcoin SV Mainnet Explorer',
      heroSub: 'Echtzeit-Blöcke, Netzwerk-Kennzahlen, Mempool und Marktdaten direkt vom eigenen Full-Node.',
      updatedAt: 'Aktualisiert {t}',

      kpiPrice: 'BSV Kurs',
      kpiHeight: 'Blockhöhe',
      kpiHash: 'Hashrate',
      kpiTx24: 'Transaktionen (24h)',
      kpiFee: 'Ø Gebühr / Tx',
      kpi24hRange: '24h H {h} · T {l}',
      kpiDifficulty: 'Schwierigkeit {d}',
      kpiMempool: 'Mempool {tx} Tx · {sz}',
      kpiMedianFee: 'Median {s} sat ({u})',
      kpiBlocksToday: '{b} Blöcke in 24h',

      latestBlocks: 'Neueste Blöcke',
      colHeight: 'Höhe',
      colHash: 'Hash',
      colMiner: 'Miner',
      colTx: 'Tx',
      colSize: 'Größe',
      colAge: 'Alter',

      liveFeed: 'Live-Transaktionen',
      mempoolLbl: 'Mempool {tx} Tx',
      noRecentTx: 'Aktuell keine neuen Mempool-Transaktionen im Fenster.',
      txSeen: 'Gesehen {a}',

      netPreviewTitle: 'Netzwerk-Aktivität',
      netPreviewSub: 'Letzte 20 Blöcke',
      netPeak: 'Peak {p} TPS · {m} im Mempool',
      mktPreviewTitle: 'BSV Märkte',
      mktQuickCap: 'Marktkap. {c} · 24h Vol. {v}',
      kpiCapShort: 'Marktkap.',
      backExplorer: '← Zurück zum Explorer',
      loadingData: 'Lade Live-Daten…',
      notFound: 'Eintrag nicht gefunden.',
      retry: 'Erneut versuchen',
      copy: 'Kopieren',
      copied: 'Kopiert',
      prevBlock: '← Vorheriger Block',
      nextBlock: 'Nächster Block →',
      blkTitle: 'Block #{h}',
      blkConfirmed: '{c} Bestätigungen',
      blkHeight: 'Blockhöhe',
      blkTime: 'Zeitstempel',
      blkTxCount: 'Transaktionen',
      blkSize: 'Blockgröße',
      blkMiner: 'Miner',
      blkHash: 'Block-Hash',
      blkMerkle: 'Merkle Root',
      blkDiff: 'Schwierigkeit',
      blkBits: 'Bits',
      blkNonce: 'Nonce',
      blkPrevHash: 'Vorheriger Block',
      blkNextHash: 'Nächster Block',
      blkTxList: 'Transaktionen in diesem Block',
      txTitle: 'Transaktion',
      txStatusConfirmed: 'Bestätigt ({c} Best.)',
      txStatusMempool: 'Unbestätigt (Mempool)',
      txBlock: 'Block',
      txTime: 'Zeitstempel',
      txSize: 'Größe',
      txTotalOut: 'Ausgangssumme',
      txFee: 'Gebühr',
      txInputs: 'Eingänge (Inputs)',
      txOutputs: 'Ausgänge (Outputs)',
      txCoinbase: 'Coinbase (Block-Belohnung)',
      txOpReturn: 'OP_RETURN Daten',
      txFromPrev: 'Ausgang #{v} von {t}',
      txNonStandard: 'Skript-Ausgang',
      addrTitle: 'BSV-Adresse',
      addrShowQr: 'QR-Code',
      addrCloseQr: 'Schließen',
      addrConfirmed: 'Bestätigtes Guthaben',
      addrUnconfirmed: 'Unbestätigt',
      addrUtxos: 'UTXOs',
      addrTxCount: 'Transaktionen',
      addrHistory: 'Transaktionsverlauf',
      addrColTx: 'TXID',
      addrColBlock: 'Block',
      addrColDelta: 'Betrag',
      addrPending: 'Mempool',
      addrNoHistory: 'Keine Transaktionen für diese Adresse gefunden.',
      netTitle: 'Netzwerk & Node-Status',
      netSub: 'Echtzeit-Kennzahlen des eigenen BSV Mainnet Full-Nodes und Netzwerk-Historie',
      netNodeOnline: 'Eigener Full-Node online',
      netNodeOffline: 'Node-Status prüfen',
      netPeers: 'Peers',
      netSync: 'Synchronisation',
      netUptime: 'Laufzeit',
      netChartTx: 'Transaktionen',
      netChartBlocks: 'Blöcke',
      netChartSize: 'Blockvolumen (MB)',
      netChartRate: 'BSV Kurs (USD)',
      netRange24h: '24H',
      netRange7d: '7D',
      netRange30d: '30D',
      netRange90d: '90D',
      liveTitle: 'Live Mempool-Monitor',
      liveSub: 'Echtzeit-Überblick über eingehende Transaktionen, Durchsatz und Mempool-Auslastung',
      livePause: 'Pausieren',
      liveResume: 'Fortsetzen',
      livePaused: 'Pausiert',
      liveStreaming: 'Live (10 s Takt)',
      liveOpenWall: 'TV Live-Wall öffnen →',
      liveTps: 'Aktuelle TPS',
      livePeakTps: 'Peak TPS (20 Blöcke)',
      liveMempoolTx: 'Mempool Transaktionen',
      liveMempoolSize: 'Mempool Größe',
      toolsTitle: 'Kallubi Tools & Ressourcen',
      toolsSub: 'Alle selbst gehosteten BSV-Werkzeuge, Schnittstellen und rechtlichen Hinweise im Überblick',
      toolApiTitle: 'API-Dokumentation',
      toolApiDesc: 'REST-Schnittstellen für Blöcke, Transaktionen, Adressen und Netzwerk-Metriken.',
      toolStatusTitle: 'System- & Node-Status',
      toolStatusDesc: 'Aktuelle Verfügbarkeit von Mainnet Full-Node, Indexer und Explorer-Diensten.',
      toolLegalTitle: 'Impressum & Datenschutz',
      toolLegalDesc: 'Rechtliche Angaben, Kontakt und transparente Datenschutzerklärung ohne Tracking.',
      kpiVolShort: '24h Volumen',
      openMarkets: 'Märkte öffnen →',

      phNetworkTitle: 'Netzwerk-Statistiken (Etappe 2)',
      phNetworkDesc: 'Die vollständige Netzwerk-Ansicht mit 24h/7d/30d-Charts und Mempool-Historie zieht in Etappe 2 in das neue Designsystem um.',
      phLiveTitle: 'Live-Wall (Etappe 2)',
      phLiveDesc: 'Die Vollbild-Live-Wall mit Block-Stream und Echtzeit-TPS zieht in Etappe 2 in das neue Designsystem um.',
      phToolsTitle: 'Tools & Pay Button (Etappe 2)',
      phToolsDesc: 'Pay Button, Wallet-Downloads, Richlist und Recovery-Tools ziehen in Etappe 2 sauber modularisiert um.',
      backHome: 'Zurück zum Explorer',

      footerNote: 'Kallubi BSV Explorer · Nicht-kommerzieller Bitcoin SV Mainnet Explorer · Keine Cookies, kein Tracking',
      footerApi: 'API-Doku',
      footerStatus: 'Status',
      footerLegal: 'Impressum',
      footerPrivacy: 'Datenschutz',

      themeLight: 'Helles Design',
      themeDark: 'Dunkles Design',
      langSwitch: 'Sprache',
      heroSearchPh: 'Blockhöhe, TXID oder BSV-Adresse eingeben…',
      heroSearchBtn: 'Suchen',
      exBlockLbl: 'Block',
      exTxLbl: 'TXID',
      exAddrLbl: 'Adresse',
      chainPending: 'Mempool',
      chainNextBlock: 'Nächster Block',
      txStatusMempool: 'Mempool',
      txCopied: 'Kopiert',
      txCopyHint: 'Kopieren',
      ecoTitle: 'Kallubi Ökosystem',
      ecoSub: 'Offene, selbst gehostete Werkzeuge rund um Bitcoin SV — ohne Cookies, ohne Tracking.',
      ecoWalletTitle: 'Kallubi Wallet',
      ecoWalletDesc: 'Non-Custodial BSV Wallet für Desktop & Android mit lokaler Schlüsselverwaltung.',
      ecoSignerTitle: 'Kallubi Offline-Signer · In Entwicklung',
      ecoSignerDesc: 'Air-Gapped QR-Transaktionssignatur für maximale Cold-Storage-Sicherheit.',
      ecoPayTitle: 'Kallubi Pay Button',
      ecoPayDesc: 'Direkter BSV-Checkout für jede Website mit einer Zeile Code — ohne Gebühren.',
      ecoLiveTitle: 'Live-Wall & Node-Status',
      ecoLiveDesc: 'Eigener Mainnet Full-Node, Adress-Indexer und Echtzeit-Netzwerkmonitor.',
      ecoAiHubTitle: 'Kallubi AI Hub v1.0.0',
      ecoAiHubDesc: 'Lokales Cockpit für Windows 11, Linux, macOS & Handy-PWA inkl. DE/EN-Handbüchern.',
      justNow: 'gerade eben',
      secAgo: 'vor {n} s',
      minAgo: 'vor {n} Min.',
      hrAgo: 'vor {n} Std.'
    },
    en: {
      navExplorer: 'Explorer',
      navMarkets: 'Markets',
      navNetwork: 'Network',
      navLive: 'Live',
      navTools: 'Tools',
      navMore: 'More',

      searchPh: 'Search block height, TXID or BSV address…',
      searchEmpty: 'Enter a block height, 64-char TXID, or BSV address.',
      searchBlockHint: 'Block #{q} detected — full block view arrives in Explorer v2 Stage 2.',
      searchTxHint: 'Transaction {q} detected — full TX view arrives in Explorer v2 Stage 2.',
      searchAddrHint: 'BSV address {q} detected — full address view arrives in Explorer v2 Stage 2.',
      searchUnknown: 'Query "{q}" is not a valid block height, TXID, or BSV address.',

      liveConnected: 'Mainnet live · Block #{h}',
      liveLoading: 'Connecting to BSV Mainnet…',
      heroTitle: 'Bitcoin SV Mainnet Explorer',
      heroSub: 'Real-time blocks, network metrics, mempool, and market data straight from our own full node.',
      updatedAt: 'Updated {t}',

      kpiPrice: 'BSV Price',
      kpiHeight: 'Block Height',
      kpiHash: 'Hashrate',
      kpiTx24: 'Transactions (24h)',
      kpiFee: 'Avg Fee / Tx',
      kpi24hRange: '24h H {h} · L {l}',
      kpiDifficulty: 'Difficulty {d}',
      kpiMempool: 'Mempool {tx} Tx · {sz}',
      kpiMedianFee: 'Median {s} sat ({u})',
      kpiBlocksToday: '{b} blocks in 24h',

      latestBlocks: 'Latest Blocks',
      colHeight: 'Height',
      colHash: 'Hash',
      colMiner: 'Miner',
      colTx: 'Tx',
      colSize: 'Size',
      colAge: 'Age',

      liveFeed: 'Live Transactions',
      mempoolLbl: 'Mempool {tx} Tx',
      noRecentTx: 'No recent mempool transactions in the current window.',
      txSeen: 'Seen {a}',

      netPreviewTitle: 'Network Activity',
      netPreviewSub: 'Last 20 blocks',
      netPeak: 'Peak {p} TPS · {m} in mempool',
      mktPreviewTitle: 'BSV Markets',
      mktQuickCap: 'MCap {c} · 24h Vol {v}',
      kpiCapShort: 'Market Cap',
      backExplorer: '← Back to Explorer',
      loadingData: 'Loading live data…',
      notFound: 'Entry not found.',
      retry: 'Retry',
      copy: 'Copy',
      copied: 'Copied',
      prevBlock: '← Prev Block',
      nextBlock: 'Next Block →',
      blkTitle: 'Block #{h}',
      blkConfirmed: '{c} confirmations',
      blkHeight: 'Block Height',
      blkTime: 'Timestamp',
      blkTxCount: 'Transactions',
      blkSize: 'Block Size',
      blkMiner: 'Miner',
      blkHash: 'Block Hash',
      blkMerkle: 'Merkle Root',
      blkDiff: 'Difficulty',
      blkBits: 'Bits',
      blkNonce: 'Nonce',
      blkPrevHash: 'Previous Block',
      blkNextHash: 'Next Block',
      blkTxList: 'Transactions in this Block',
      txTitle: 'Transaction',
      txStatusConfirmed: 'Confirmed ({c} conf.)',
      txStatusMempool: 'Unconfirmed (Mempool)',
      txBlock: 'Block',
      txTime: 'Timestamp',
      txSize: 'Size',
      txTotalOut: 'Total Output',
      txFee: 'Fee',
      txInputs: 'Inputs',
      txOutputs: 'Outputs',
      txCoinbase: 'Coinbase (Block Reward)',
      txOpReturn: 'OP_RETURN Data',
      txFromPrev: 'Output #{v} of {t}',
      txNonStandard: 'Script Output',
      addrTitle: 'BSV Address',
      addrShowQr: 'QR Code',
      addrCloseQr: 'Close',
      addrConfirmed: 'Confirmed Balance',
      addrUnconfirmed: 'Unconfirmed',
      addrUtxos: 'UTXOs',
      addrTxCount: 'Transactions',
      addrHistory: 'Transaction History',
      addrColTx: 'TXID',
      addrColBlock: 'Block',
      addrColDelta: 'Delta',
      addrPending: 'Mempool',
      addrNoHistory: 'No transactions found for this address.',
      netTitle: 'Network & Node Status',
      netSub: 'Real-time metrics from our dedicated BSV mainnet full node and network history',
      netNodeOnline: 'Dedicated Full Node Online',
      netNodeOffline: 'Check Node Status',
      netPeers: 'Peers',
      netSync: 'Sync',
      netUptime: 'Uptime',
      netChartTx: 'Transactions',
      netChartBlocks: 'Blocks',
      netChartSize: 'Block Volume (MB)',
      netChartRate: 'BSV Price (USD)',
      netRange24h: '24H',
      netRange7d: '7D',
      netRange30d: '30D',
      netRange90d: '90D',
      liveTitle: 'Live Mempool Monitor',
      liveSub: 'Real-time feed of incoming transactions, throughput, and mempool load',
      livePause: 'Pause',
      liveResume: 'Resume',
      livePaused: 'Paused',
      liveStreaming: 'Live (10s poll)',
      liveOpenWall: 'Open TV Live Wall →',
      liveTps: 'Current TPS',
      livePeakTps: 'Peak TPS (20 blocks)',
      liveMempoolTx: 'Mempool Transactions',
      liveMempoolSize: 'Mempool Size',
      toolsTitle: 'Kallubi Tools & Resources',
      toolsSub: 'All self-hosted BSV tools, APIs, and legal resources in one place',
      toolApiTitle: 'API Documentation',
      toolApiDesc: 'REST endpoints for blocks, transactions, addresses, and network metrics.',
      toolStatusTitle: 'System & Node Status',
      toolStatusDesc: 'Live availability of the mainnet full node, address indexer, and explorer.',
      toolLegalTitle: 'Legal & Privacy',
      toolLegalDesc: 'Imprint, contact details, and transparent zero-tracking privacy notice.',
      kpiVolShort: '24h Volume',
      openMarkets: 'Open Markets →',

      phNetworkTitle: 'Network Analytics (Stage 2)',
      phNetworkDesc: 'The full network analytics view with 24h/7d/30d charts and mempool history moves into the new design system in Stage 2.',
      phLiveTitle: 'Live Wall (Stage 2)',
      phLiveDesc: 'The full-screen live wall with block stream and real-time TPS moves into the new design system in Stage 2.',
      phToolsTitle: 'Tools & Pay Button (Stage 2)',
      phToolsDesc: 'Pay Button, wallet downloads, richlist, and recovery tools will migrate cleanly in Stage 2.',
      backHome: 'Back to Explorer',

      footerNote: 'Kallubi BSV Explorer · Non-commercial Bitcoin SV Mainnet Explorer · No cookies, no tracking',
      footerApi: 'API Docs',
      footerStatus: 'Status',
      footerLegal: 'Legal',
      footerPrivacy: 'Privacy',

      themeLight: 'Light Theme',
      themeDark: 'Dark Theme',
      langSwitch: 'Language',
      heroSearchPh: 'Enter block height, TXID, or BSV address…',
      heroSearchBtn: 'Search',
      exBlockLbl: 'Block',
      exTxLbl: 'TXID',
      exAddrLbl: 'Address',
      chainPending: 'Mempool',
      chainNextBlock: 'Next Block',
      txStatusMempool: 'Mempool',
      txCopied: 'Copied',
      txCopyHint: 'Copy',
      ecoTitle: 'Kallubi Ecosystem',
      ecoSub: 'Open, self-hosted Bitcoin SV tools — no cookies, no tracking.',
      ecoWalletTitle: 'Kallubi Wallet',
      ecoWalletDesc: 'Non-custodial BSV wallet for Desktop & Android with local key control.',
      ecoSignerTitle: 'Kallubi Offline Signer · Coming soon',
      ecoSignerDesc: 'Air-gapped QR transaction signing for maximum cold-storage security.',
      ecoPayTitle: 'Kallubi Pay Button',
      ecoPayDesc: 'Direct BSV checkout for any website in one line of code — zero fees.',
      ecoLiveTitle: 'Live Wall & Node Status',
      ecoLiveDesc: 'Dedicated mainnet full node, address indexer, and real-time network monitor.',
      ecoAiHubTitle: 'Kallubi AI Hub v1.0.0',
      ecoAiHubDesc: 'Local cockpit for Windows 11, Linux, macOS & Mobile PWA with DE/EN handbooks.',
      justNow: 'just now',
      secAgo: '{n}s ago',
      minAgo: '{n}m ago',
      hrAgo: '{n}h ago'
    }
  };

  function initLang() {
    try {
      var sp = new URLSearchParams(window.location.search);
      var q = sp.get('lang');
      if (q === 'en' || q === 'de') {
        lang = q;
        return;
      }
      var saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'de') {
        lang = saved;
        return;
      }
    } catch (e) {}
    lang = 'de';
  }

  function getLang() {
    return lang;
  }

  function setLang(next) {
    if (next !== 'de' && next !== 'en') return;
    lang = next;
    document.documentElement.lang = lang;
    try { localStorage.setItem(STORAGE_KEY, lang); } catch (e) {}
    applyI18N(document);
  }

  function t(key, vars) {
    var table = dict[lang] || dict.de;
    var s = table[key] != null ? table[key] : (dict.de[key] || key);
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        s = s.split('{' + k + '}').join(String(vars[k]));
      });
    }
    return s;
  }

  function applyI18N(root) {
    var scope = root || document;
    scope.querySelectorAll('[data-i18n]').forEach(function (el) {
      var k = el.getAttribute('data-i18n');
      if (k) el.textContent = t(k);
    });
    scope.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
      var k = el.getAttribute('data-i18n-placeholder');
      if (k) el.setAttribute('placeholder', t(k));
    });
  }

  function locale() {
    return lang === 'de' ? 'de-DE' : 'en-US';
  }

  function fmtNum(n, dec) {
    if (n == null || !Number.isFinite(Number(n))) return '—';
    var d = dec == null ? 0 : dec;
    return Number(n).toLocaleString(locale(), {
      minimumFractionDigits: d,
      maximumFractionDigits: d
    });
  }

  function fmtCompact(n, dec) {
    if (n == null || !Number.isFinite(Number(n))) return '—';
    var v = Number(n);
    var abs = Math.abs(v);
    var d = dec == null ? 2 : dec;
    if (abs >= 1e12) return fmtNum(v / 1e12, d) + (lang === 'de' ? ' Bio.' : 'T');
    if (abs >= 1e9) return fmtNum(v / 1e9, d) + (lang === 'de' ? ' Mrd.' : 'B');
    if (abs >= 1e6) return fmtNum(v / 1e6, d) + (lang === 'de' ? ' Mio.' : 'M');
    if (abs >= 1e3) return fmtNum(v / 1e3, 1) + 'k';
    return fmtNum(v, d);
  }

  function fmtHashrate(hps) {
    if (hps == null || !Number.isFinite(Number(hps)) || hps <= 0) return '—';
    var v = Number(hps);
    var units = ['H/s', 'KH/s', 'MH/s', 'GH/s', 'TH/s', 'PH/s', 'EH/s'];
    var i = 0;
    while (v >= 1000 && i < units.length - 1) {
      v /= 1000;
      i++;
    }
    return fmtNum(v, 2) + ' ' + units[i];
  }

  function fmtBytes(b) {
    if (b == null || !Number.isFinite(Number(b))) return '—';
    var v = Number(b);
    var units = ['B', 'KB', 'MB', 'GB'];
    var i = 0;
    while (v >= 1024 && i < units.length - 1) {
      v /= 1024;
      i++;
    }
    return fmtNum(v, i === 0 ? 0 : (v >= 100 ? 1 : 2)) + ' ' + units[i];
  }

  function fmtAge(unixSec) {
    if (unixSec == null || !Number.isFinite(Number(unixSec))) return '—';
    var now = Math.floor(Date.now() / 1000);
    var diff = Math.max(0, now - Number(unixSec));
    if (diff < 20) return t('justNow');
    if (diff < 60) return t('secAgo', { n: diff });
    if (diff < 3600) return t('minAgo', { n: Math.floor(diff / 60) });
    return t('hrAgo', { n: Math.floor(diff / 3600) });
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  initLang();

  window.KallubiI18N = {
    getLang: getLang,
    setLang: setLang,
    t: t,
    applyI18N: applyI18N,
    locale: locale,
    fmtNum: fmtNum,
    fmtCompact: fmtCompact,
    fmtHashrate: fmtHashrate,
    fmtBytes: fmtBytes,
    fmtAge: fmtAge,
    esc: esc
  };
})();
