/* Kallubi BSV Explorer · Integrated Tools & Ecosystem Panels
   Panels: wallet, paybutton, watch, batch, insc, qr, rich, kallubi, roadmap
   (scan routes to Explorer Home #home and focuses search) */
(function () {
  'use strict';

  var I = window.KallubiI18N;
  var WATCH_KEY = 'kscan-watch';
  var curPanel = null;
  var richPage = 0;
  var RICH_PAGE_SIZE = 25;
  var richPriceCache = null;

  var TEXTS = {
    de: {
      backTools: '← Alle Tools',
      walletKicker: 'Deine Wallet · deine Schlüssel',
      walletTitle: 'Kallubi BSV Wallet',
      walletSub: 'Non-custodial BSV-Wallet für Windows, Linux, macOS und Android. Alle Builds mit prüfbarer SHA-256-Prüfsumme.',
      walletPrimary: 'Empfohlen',
      walletAlt: 'Alternativ',
      walletSha: 'SHA-256',
      walletAllSums: 'Alle Prüfsummen (SHA256SUMS.txt)',
      walletGuide: 'Benutzeranleitung (DE/EN PDF)',
      walletRecovery: 'Alte Wallet wiederherstellen? → Recovery Guide',
      walletAiHubDesc: 'Lokales Cockpit für deinen eigenen KI-PC — Windows 11, Linux, macOS und Handy-PWA. Universal-Paket als ZIP im GitHub Release v1.0.0.',
      walletAiHubMeta: 'Universal · Windows 11, Linux, macOS & Handy-PWA · GitHub Release v1.0.0',
      walletAiHubDetails: 'Alle Downloads & Anleitung → AI Hub',
      pbKicker: 'Kallubi Pay Button',
      pbTitle: 'BSV auf jeder Website akzeptieren — mit einer Zeile Code.',
      pbSub: 'Konfiguriere deinen goldenen „Pay with BSV“-Button mit QR-Code und Zahlungserkennung. Keine Registrierung, keine Gebühren, direkt auf deine Adresse.',
      pbAddrLbl: 'Empfänger-BSV-Adresse',
      pbAmtLbl: 'Betrag (optional)',
      pbCurLbl: 'Währung',
      pbLabelLbl: 'Button-Text',
      pbThemeLbl: 'Design',
      pbSizeLbl: 'Größe',
      pbPreview: 'Live-Vorschau',
      pbSnippet: 'Einbettungs-Code (HTML)',
      pbCopy: 'Code kopieren',
      pbCopied: 'Kopiert!',
      pbNeedAddr: 'Bitte gib eine gültige BSV-Adresse (beginnt mit 1 oder 3) ein.',
      watchTitle: 'Watchlist',
      watchSub: 'Beobachte BSV-Adressen, Transaktionen oder Blockhöhen lokal in deinem Browser (kein Konto, kein Tracking).',
      watchTypeAddr: 'Adresse',
      watchTypeTx: 'Transaktion (TXID)',
      watchTypeHeight: 'Blockhöhe',
      watchAdd: 'Hinzufügen',
      watchCheck: 'Jetzt prüfen',
      watchClear: 'Alle löschen',
      watchEmpty: 'Noch keine Einträge in der Watchlist.',
      watchAdded: 'Eintrag gespeichert.',
      watchInvalid: 'Bitte gültige Adresse, 64-stellige TXID oder Blockhöhe eingeben.',
      watchColType: 'Typ',
      watchColVal: 'Wert',
      watchColStatus: 'Live-Status',
      watchRemove: 'Entfernen',
      batchTitle: 'Batch Lookup',
      batchSub: 'Bis zu 30 BSV-Adressen oder TXIDs auf einmal prüfen (eine pro Zeile).',
      batchLbl: 'Öffentliche Adressen oder Transaktions-IDs',
      batchRun: 'Alle prüfen',
      batchCsv: 'CSV exportieren',
      batchEmpty: 'Bitte mindestens eine Adresse oder TXID eingeben.',
      batchColIn: 'Eingabe',
      batchColType: 'Typ',
      batchColStatus: 'Status',
      batchColDetail: 'Detail',
      inscTitle: '1Sat / Inscription & OP_RETURN Viewer',
      inscSub: 'Prüft eine BSV-Transaktion auf OP_RETURN-Daten und 1Sat-Ordinals-Envelopes.',
      inscLbl: 'Transaktions-ID (TXID)',
      inscRun: 'Transaktion lesen',
      inscBad: 'Bitte eine gültige 64-stellige Hex-TXID eingeben.',
      inscNone: 'Keine OP_RETURN- oder Inscription-Daten in dieser Transaktion gefunden.',
      inscFound: 'Gefundene Daten-Outputs',
      qrTitle: 'Payment-QR Generator',
      qrSub: 'Erzeugt offline einen BSV-Zahlungs-QR-Code (BIP21). Nur Anzeige — keine Keys, keine Wallet.',
      qrAddr: 'BSV-Adresse',
      qrAmt: 'Betrag in BSV (optional)',
      qrMemo: 'Verwendungszweck / Hinweis (optional)',
      qrMake: 'QR-Code erzeugen',
      qrCopyUri: 'URI kopieren',
      qrDownload: 'PNG speichern',
      qrBadAddr: 'Bitte eine gültige BSV-Adresse eingeben.',
      richTitle: 'BSV Rich List',
      richSub: 'Kuratierte Top-BSV-Adressen mit Live-Salden direkt vom Kallubi Mainnet-Node.',
      richRefresh: 'Salden aktualisieren',
      richPrev: '← Zurück',
      richNext: 'Weiter →',
      richRank: '#',
      richAddr: 'Adresse',
      richBal: 'Saldo (BSV)',
      richFiat: 'Wert (USD)',
      richNote: 'Kuratierte Top-Adressen mit Live-Abfrage. Kein Anspruch auf Vollständigkeit.',
      kallubiTitle: 'Frag Kallubi',
      kallubiSub: 'Dein BSV-Assistent für Grundlagen, Gebühren, UTXOs, OP_RETURN und konkrete Transaktionen.',
      kallubiModeAsk: 'Frage stellen',
      kallubiModeTx: 'Transaktion erklären',
      kallubiPhAsk: 'z. B. Was ist ein UTXO oder wie hoch sind BSV-Gebühren?',
      kallubiPhTx: '64-stellige TXID einfügen…',
      kallubiSend: 'Senden',
      kallubiThinking: 'Kallubi denkt nach…',
      kallubiBadge: 'Automatisch generierte Antwort · bitte bei Bedarf gegenprüfen',
      kallubiErr: 'Antwort konnte gerade nicht abgerufen werden.',
      kallubiEx: ['Was ist ein UTXO?', 'Wie niedrig sind die Gebühren auf BSV?', 'Was macht OP_RETURN?', 'Was ist Teranode?'],
      rmTitle: 'Kallubi Roadmap',
      rmSub: 'Öffentliche Entwicklungs-Übersicht des Kallubi BSV-Ökosystems.',
      rmDone: 'Erledigt',
      rmNext: 'Aktuell',
      rmLater: 'Geplant',
      loading: 'Lade…'
    },
    en: {
      backTools: '← All Tools',
      walletKicker: 'Your wallet · your keys',
      walletTitle: 'Kallubi BSV Wallet',
      walletSub: 'Non-custodial BSV wallet for Windows, Linux, macOS, and Android. Every build ships with verifiable SHA-256 checksums.',
      walletPrimary: 'Recommended',
      walletAlt: 'Alternative',
      walletSha: 'SHA-256',
      walletAllSums: 'All Checksums (SHA256SUMS.txt)',
      walletGuide: 'User Guide (DE/EN PDF)',
      walletRecovery: 'Need to recover an old wallet? → Recovery Guide',
      walletAiHubDesc: 'Local cockpit for your own AI workstation — Windows 11, Linux, macOS, and Mobile PWA. Universal package as ZIP in the GitHub Release v1.0.0.',
      walletAiHubMeta: 'Universal · Windows 11, Linux, macOS & Mobile PWA · GitHub Release v1.0.0',
      walletAiHubDetails: 'All downloads & guide → AI Hub',
      pbKicker: 'Kallubi Pay Button',
      pbTitle: 'Accept BSV on any website — one line of code.',
      pbSub: 'Configure your gold “Pay with BSV” button with QR code and payment detection. No signup, zero fees, directly to your address.',
      pbAddrLbl: 'Recipient BSV Address',
      pbAmtLbl: 'Amount (optional)',
      pbCurLbl: 'Currency',
      pbLabelLbl: 'Button Label',
      pbThemeLbl: 'Theme',
      pbSizeLbl: 'Size',
      pbPreview: 'Live Preview',
      pbSnippet: 'Embed Code (HTML)',
      pbCopy: 'Copy Code',
      pbCopied: 'Copied!',
      pbNeedAddr: 'Please enter a valid BSV address (starts with 1 or 3).',
      watchTitle: 'Watchlist',
      watchSub: 'Track BSV addresses, transactions, or block heights locally in your browser (no account, no tracking).',
      watchTypeAddr: 'Address',
      watchTypeTx: 'Transaction (TXID)',
      watchTypeHeight: 'Block Height',
      watchAdd: 'Add',
      watchCheck: 'Check Now',
      watchClear: 'Clear All',
      watchEmpty: 'No items in your watchlist yet.',
      watchAdded: 'Entry saved.',
      watchInvalid: 'Please enter a valid address, 64-char TXID, or block height.',
      watchColType: 'Type',
      watchColVal: 'Value',
      watchColStatus: 'Live Status',
      watchRemove: 'Remove',
      batchTitle: 'Batch Lookup',
      batchSub: 'Check up to 30 BSV addresses or TXIDs at once (one per line).',
      batchLbl: 'Public addresses or transaction IDs',
      batchRun: 'Check All',
      batchCsv: 'Export CSV',
      batchEmpty: 'Please enter at least one address or TXID.',
      batchColIn: 'Input',
      batchColType: 'Type',
      batchColStatus: 'Status',
      batchColDetail: 'Detail',
      inscTitle: '1Sat / Inscription & OP_RETURN Viewer',
      inscSub: 'Inspects a BSV transaction for OP_RETURN payloads and 1Sat Ordinals envelopes.',
      inscLbl: 'Transaction ID (TXID)',
      inscRun: 'Inspect Transaction',
      inscBad: 'Please enter a valid 64-character hex TXID.',
      inscNone: 'No OP_RETURN or inscription payloads detected in this transaction.',
      inscFound: 'Detected Data Outputs',
      qrTitle: 'Payment QR Generator',
      qrSub: 'Generates an offline BSV payment QR code (BIP21). Display only — no keys, no wallet.',
      qrAddr: 'BSV Address',
      qrAmt: 'Amount in BSV (optional)',
      qrMemo: 'Memo / Label (optional)',
      qrMake: 'Generate QR Code',
      qrCopyUri: 'Copy URI',
      qrDownload: 'Save PNG',
      qrBadAddr: 'Please enter a valid BSV address.',
      richTitle: 'BSV Rich List',
      richSub: 'Curated top BSV addresses with live balances directly from the Kallubi Mainnet node.',
      richRefresh: 'Refresh Balances',
      richPrev: '← Previous',
      richNext: 'Next →',
      richRank: '#',
      richAddr: 'Address',
      richBal: 'Balance (BSV)',
      richFiat: 'Value (USD)',
      richNote: 'Curated top addresses with live balance lookup. Informational only.',
      kallubiTitle: 'Ask Kallubi',
      kallubiSub: 'Your BSV assistant for fundamentals, fees, UTXOs, OP_RETURN, and real transactions.',
      kallubiModeAsk: 'Ask a question',
      kallubiModeTx: 'Explain a transaction',
      kallubiPhAsk: 'e.g. What is a UTXO or how low are BSV fees?',
      kallubiPhTx: 'Paste 64-character TXID…',
      kallubiSend: 'Send',
      kallubiThinking: 'Kallubi is thinking…',
      kallubiBadge: 'Automated answer · please double-check critical details',
      kallubiErr: 'Could not reach the assistant right now.',
      kallubiEx: ['What is a UTXO?', 'How low are fees on BSV?', 'What does OP_RETURN do?', 'What is Teranode?'],
      rmTitle: 'Kallubi Roadmap',
      rmSub: 'Public development overview of the Kallubi BSV ecosystem.',
      rmDone: 'Done',
      rmNext: 'Active',
      rmLater: 'Planned',
      loading: 'Loading…'
    }
  };

  function L(key) {
    var lang = I.getLang() === 'en' ? 'en' : 'de';
    return (TEXTS[lang] && TEXTS[lang][key] !== undefined) ? TEXTS[lang][key] : (TEXTS.en[key] || key);
  }

  function isValidAddr(s) {
    return /^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$/.test(String(s || '').trim());
  }
  function isValidTxid(s) {
    return /^[0-9a-fA-F]{64}$/.test(String(s || '').trim());
  }
  function fmtBsv(sat) {
    return (Number(sat || 0) / 1e8).toLocaleString(I.getLang() === 'de' ? 'de-DE' : 'en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 8
    });
  }

  function panelShell(activeId, title, sub, bodyHtml) {
    var tabs = [
      ['wallet', 'Wallet'],
      ['aihub', 'AI Hub'],
      ['paybutton', 'Pay Button'],
      ['watch', 'Watchlist'],
      ['batch', 'Batch'],
      ['insc', '1Sat'],
      ['qr', 'QR'],
      ['rich', 'Rich List'],
      ['kallubi', 'Kallubi'],
      ['roadmap', 'Roadmap']
    ];
    return (
      '<div class="detail-wrap panel-wrap">' +
        '<div class="panel-nav-bar">' +
          '<button type="button" class="btn-chip" data-go-view="tools">' + I.esc(L('backTools')) + '</button>' +
          '<div class="panel-pills">' +
            tabs.map(function (t) {
              return '<button type="button" class="panel-pill' + (t[0] === activeId ? ' active' : '') + '" data-go-panel="' + t[0] + '">' + I.esc(t[1]) + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<div class="panel-head">' +
          '<h1 class="mkt-title">' + I.esc(title) + '</h1>' +
          '<p class="mkt-sub">' + I.esc(sub) + '</p>' +
        '</div>' +
        bodyHtml +
      '</div>'
    );
  }

  function bindNav(root) {
    root.querySelectorAll('[data-go-view]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (window.KallubiApp) window.KallubiApp.navigate(b.getAttribute('data-go-view'));
      });
    });
    root.querySelectorAll('[data-go-panel]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (window.KallubiApp) window.KallubiApp.navigate(b.getAttribute('data-go-panel'));
      });
    });
  }

  /* ==================== 1. WALLET ==================== */
  function renderWallet(root) {
    var rel = window.KallubiWalletRelease;
    var osNames = { win: 'Windows (x64)', linux: 'Linux (x64)', mac: 'macOS', android: 'Android' };
    var groups = { win: [], linux: [], mac: [], android: [] };
    if (rel && Array.isArray(rel.files)) {
      rel.files.forEach(function (f) {
        if (groups[f.os]) groups[f.os].push(f);
      });
    }
    var ver = rel ? rel.version : '1.0.4';
    var base = rel ? rel.base : 'https://files.kallubi-bsv-explorer.de/1.0.4/';
    var cards = Object.keys(groups).map(function (os) {
      var list = groups[os];
      return '<div class="p-card">' +
        '<div class="p-card-top"><strong class="p-card-title">' + I.esc(osNames[os]) + '</strong><span class="p-badge">v' + I.esc(ver) + '</span></div>' +
        '<div class="wallet-file-list">' +
          list.map(function (f) {
            var fname = f.file.split('/').pop();
            var mb = (f.size / (1024 * 1024)).toFixed(1) + ' MB';
            return '<div class="wallet-file-row">' +
              '<div class="wallet-file-info">' +
                '<a class="btn-gold-sm" href="' + I.esc(base + f.file) + '" rel="noopener">' + I.esc(fname) + '</a>' +
                '<span class="p-meta">' + I.esc(mb) + ' · ' + I.esc(f.role === 'primary' ? L('walletPrimary') : L('walletAlt')) + '</span>' +
              '</div>' +
              '<div class="mono p-sha" title="SHA-256">' + I.esc(L('walletSha')) + ': ' + I.esc(f.sha) + '</div>' +
            '</div>';
          }).join('') +
        '</div>' +
      '</div>';
    }).join('');

    var body =
      '<div class="p-grid-2">' + cards + '</div>' +
      '<div class="p-card p-links-row">' +
        '<a class="btn-chip" href="' + I.esc(rel ? rel.sums : '/downloads/SHA256SUMS.txt') + '" rel="noopener">' + I.esc(L('walletAllSums')) + '</a>' +
        '<a class="btn-chip" href="' + I.esc(rel && rel.guide ? rel.guide.url : '/downloads/Kallubi_BSV_Wallet_Benutzeranleitung_DE_EN.pdf') + '" rel="noopener">' + I.esc(L('walletGuide')) + '</a>' +
        '<a class="btn-chip" href="/recovery">' + I.esc(L('walletRecovery')) + '</a>' +
      '</div>' +
      '<div class="p-card" id="walletAiHubDownload">' +
        '<div class="p-card-top"><strong class="p-card-title">Kallubi AI Hub v1.0.0</strong><span class="p-badge">v1.0.0</span></div>' +
        '<p class="p-meta">' + I.esc(L('walletAiHubDesc')) + '</p>' +
        '<div class="wallet-file-list">' +
          '<div class="wallet-file-row">' +
            '<div class="wallet-file-info">' +
              '<a class="btn-gold-sm" href="https://github.com/Kallubi/kallubi-ai-hub/releases/download/v1.0.0/kallubi-ai-hub-v1.0.0-universal.zip" rel="noopener" target="_blank">kallubi-ai-hub-v1.0.0-universal.zip</a>' +
              '<span class="p-meta">' + I.esc(L('walletAiHubMeta')) + '</span>' +
            '</div>' +
            '<div class="mono p-sha" title="SHA-256">' + I.esc(L('walletSha')) + ': 458b86f61f297f1b4192b8ee2c7ebdb4f58e4d0b2b73fcc91da1d5eb6549082f</div>' +
          '</div>' +
        '</div>' +
        '<div class="p-links-row">' +
          '<button type="button" class="btn-chip" data-go-panel="aihub">' + I.esc(L('walletAiHubDetails')) + '</button>' +
          '<a class="btn-chip" href="https://github.com/Kallubi/kallubi-ai-hub/releases/tag/v1.0.0" rel="noopener" target="_blank">GitHub Release v1.0.0</a>' +
          '<a class="btn-chip" href="https://github.com/Kallubi/kallubi-ai-hub/releases/download/v1.0.0/SHA256SUMS.txt" rel="noopener" target="_blank">SHA256SUMS.txt</a>' +
        '</div>' +
      '</div>';

    root.innerHTML = panelShell('wallet', L('walletTitle') + ' v' + ver, L('walletSub'), body);
    bindNav(root);
  }


  /* ==================== 1B. KALLUBI AI HUB ==================== */
  function renderAiHub(root) {
    var de = I.getLang() !== 'en';
    var zipUrl = 'https://github.com/Kallubi/kallubi-ai-hub/releases/download/v1.0.0/kallubi-ai-hub-v1.0.0-universal.zip';
    var repoUrl = 'https://github.com/Kallubi/kallubi-ai-hub';
    var relUrl = 'https://github.com/Kallubi/kallubi-ai-hub/releases/tag/v1.0.0';
    var sumsUrl = 'https://github.com/Kallubi/kallubi-ai-hub/releases/download/v1.0.0/SHA256SUMS.txt';
    var sha = '458b86f61f297f1b4192b8ee2c7ebdb4f58e4d0b2b73fcc91da1d5eb6549082f';

    var body =
      '<div class="p-grid-2">' +
        '<div class="p-card">' +
          '<div class="p-card-top"><strong class="p-card-title">' + I.esc(de ? 'Universal-Paket (Windows 11, Linux, macOS & PWA)' : 'Universal Package (Windows 11, Linux, macOS & PWA)') + '</strong><span class="p-badge">v1.0.0</span></div>' +
          '<p class="p-meta">' + I.esc(de ? 'Reines Python (Standardbibliothek, keine externen Abhängigkeiten) mit Browser-Cockpit, Live-Hardware-Telemetrie, Service-Launcher, 10 Sprachen und Apache-2.0-Lizenz.' : 'Pure Python (standard library only, zero external dependencies) with browser cockpit, live hardware telemetry, service launcher, 10 languages, and Apache-2.0 license.') + '</p>' +
          '<div class="wallet-file-list">' +
            '<div class="wallet-file-row">' +
              '<div class="wallet-file-info">' +
                '<a class="btn-gold-sm" href="' + I.esc(zipUrl) + '" rel="noopener" target="_blank">kallubi-ai-hub-v1.0.0-universal.zip</a>' +
                '<span class="p-meta">' + I.esc(de ? 'Empfohlen · GitHub Release v1.0.0' : 'Recommended · GitHub Release v1.0.0') + '</span>' +
              '</div>' +
              '<div class="mono p-sha" title="SHA-256">SHA-256: ' + I.esc(sha) + '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="p-card">' +
          '<div class="p-card-top"><strong class="p-card-title">' + I.esc(de ? 'Schnellstart & Lokaler Zugriff' : 'Quick Start & Local Access') + '</strong><span class="p-badge">Apache-2.0</span></div>' +
          '<ul class="rm-list">' +
            '<li>' + I.esc(de ? 'Windows 11: ZIP entpacken und start-windows.bat starten' : 'Windows 11: Unzip and run start-windows.bat') + '</li>' +
            '<li>' + I.esc(de ? 'Linux: ZIP entpacken und ./start-linux.sh ausführen' : 'Linux: Unzip and run ./start-linux.sh') + '</li>' +
            '<li>' + I.esc(de ? 'macOS: ZIP entpacken und start-macos.command öffnen' : 'macOS: Unzip and open start-macos.command') + '</li>' +
            '<li>' + I.esc(de ? 'Lokal im Browser öffnen: http://127.0.0.1:3090 (Handy-PWA per lokalem QR-Code)' : 'Open locally in your browser: http://127.0.0.1:3090 (Mobile PWA via local QR code)') + '</li>' +
          '</ul>' +
        '</div>' +
      '</div>' +
      '<div class="p-card p-links-row">' +
        '<a class="btn-gold-sm" href="/downloads/Kallubi-AI-Hub-Anleitung-DE.pdf" rel="noopener" target="_blank">' + I.esc(de ? 'Handbuch Deutsch (PDF)' : 'German Handbook (PDF)') + '</a>' +
        '<a class="btn-gold-sm" href="/downloads/Kallubi-AI-Hub-Guide-EN.pdf" rel="noopener" target="_blank">' + I.esc(de ? 'Handbuch Englisch (PDF)' : 'English Guide (PDF)') + '</a>' +
        '<a class="btn-chip" href="' + I.esc(sumsUrl) + '" rel="noopener" target="_blank">SHA256SUMS.txt</a>' +
        '<a class="btn-chip" href="' + I.esc(relUrl) + '" rel="noopener" target="_blank">GitHub Release v1.0.0</a>' +
        '<a class="btn-chip" href="' + I.esc(repoUrl) + '" rel="noopener" target="_blank">GitHub Repository</a>' +
      '</div>';

    root.innerHTML = panelShell(
      'aihub',
      'Kallubi AI Hub v1.0.0 Universal',
      de ? 'Lokales Cockpit für deinen eigenen KI-PC — Windows 11, Linux, macOS und Handy-PWA inkl. Schritt-für-Schritt-Handbüchern (DE/EN).' : 'Local cockpit for your own AI workstation — Windows 11, Linux, macOS, and Mobile PWA with step-by-step handbooks (DE/EN).',
      body
    );
    bindNav(root);
  }

  /* ==================== 2. PAY BUTTON ==================== */
  function renderPayButton(root) {
    var body =
      '<div class="p-grid-2">' +
        '<div class="p-card p-form-col">' +
          '<label class="p-field"><span>' + I.esc(L('pbAddrLbl')) + '</span><input id="pbAddrIn" class="p-input mono" type="text" placeholder="1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa" value="1KallubiPayExampleAddr111111111111"/></label>' +
          '<div class="p-row-2">' +
            '<label class="p-field"><span>' + I.esc(L('pbAmtLbl')) + '</span><input id="pbAmtIn" class="p-input" type="number" step="any" min="0" placeholder="5.00" value="5"/></label>' +
            '<label class="p-field"><span>' + I.esc(L('pbCurLbl')) + '</span><select id="pbCurIn" class="p-input"><option value="EUR" selected>EUR</option><option value="USD">USD</option><option value="BSV">BSV</option></select></label>' +
          '</div>' +
          '<label class="p-field"><span>' + I.esc(L('pbLabelLbl')) + '</span><input id="pbLabelIn" class="p-input" type="text" value="Pay with BSV"/></label>' +
          '<div class="p-row-2">' +
            '<label class="p-field"><span>' + I.esc(L('pbThemeLbl')) + '</span><select id="pbThemeIn" class="p-input"><option value="dark" selected>Obsidian Dark</option><option value="light">Light</option></select></label>' +
            '<label class="p-field"><span>' + I.esc(L('pbSizeLbl')) + '</span><select id="pbSizeIn" class="p-input"><option value="sm">Small</option><option value="md" selected>Medium</option><option value="lg">Large</option></select></label>' +
          '</div>' +
          '<div id="pbErr" class="p-msg-err hidden"></div>' +
        '</div>' +
        '<div class="p-card p-form-col">' +
          '<strong class="p-card-title">' + I.esc(L('pbPreview')) + '</strong>' +
          '<div id="pbPreviewBox" class="pb-preview-box">' +
            '<button type="button" id="pbPreviewBtn" class="pb-demo-btn"><span class="pb-demo-k">K</span><span id="pbPreviewTxt">Pay with BSV · 5 EUR</span></button>' +
          '</div>' +
          '<strong class="p-card-title">' + I.esc(L('pbSnippet')) + '</strong>' +
          '<pre id="pbCodeOut" class="p-code mono"></pre>' +
          '<div class="p-actions"><button type="button" id="pbCopyBtn" class="btn-gold-sm">' + I.esc(L('pbCopy')) + '</button></div>' +
        '</div>' +
      '</div>';

    root.innerHTML = panelShell('paybutton', L('pbTitle'), L('pbSub'), body);
    bindNav(root);

    function escAttr(v) { return String(v || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
    function update() {
      var addr = (document.getElementById('pbAddrIn').value || '').trim();
      var amt = (document.getElementById('pbAmtIn').value || '').trim();
      var cur = document.getElementById('pbCurIn').value;
      var lbl = (document.getElementById('pbLabelIn').value || 'Pay with BSV').trim();
      var theme = document.getElementById('pbThemeIn').value;
      var size = document.getElementById('pbSizeIn').value;
      var err = document.getElementById('pbErr');
      var okAddr = isValidAddr(addr);
      err.textContent = okAddr ? '' : L('pbNeedAddr');
      err.classList.toggle('hidden', okAddr);

      var btn = document.getElementById('pbPreviewBtn');
      btn.className = 'pb-demo-btn pb-demo-' + theme + ' pb-demo-' + size;
      document.getElementById('pbPreviewTxt').textContent = lbl + (amt ? ' · ' + amt + ' ' + cur : '');

      var attrs = ['src="https://kallubi-bsv-explorer.de/button.js"', 'data-address="' + escAttr(addr) + '"'];
      if (amt && Number(amt) > 0) {
        attrs.push('data-amount="' + escAttr(amt) + '"');
        attrs.push('data-currency="' + escAttr(cur) + '"');
      }
      if (lbl && lbl !== 'Pay with BSV') attrs.push('data-label="' + escAttr(lbl) + '"');
      if (theme !== 'dark') attrs.push('data-theme="' + escAttr(theme) + '"');
      if (size !== 'md') attrs.push('data-size="' + escAttr(size) + '"');
      document.getElementById('pbCodeOut').textContent = '<script ' + attrs.join(' ') + ' defer></script>';
    }

    ['pbAddrIn', 'pbAmtIn', 'pbCurIn', 'pbLabelIn', 'pbThemeIn', 'pbSizeIn'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) { el.addEventListener('input', update); el.addEventListener('change', update); }
    });
    var cp = document.getElementById('pbCopyBtn');
    cp.addEventListener('click', function () {
      var txt = document.getElementById('pbCodeOut').textContent || '';
      if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(function () {});
      cp.textContent = L('pbCopied');
      setTimeout(function () { cp.textContent = L('pbCopy'); }, 1500);
    });
    update();
  }

  /* ==================== 3. WATCHLIST ==================== */
  function loadWatch() {
    try {
      var raw = JSON.parse(localStorage.getItem(WATCH_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch (e) { return []; }
  }
  function saveWatch(list) {
    try { localStorage.setItem(WATCH_KEY, JSON.stringify(list)); } catch (e) {}
  }

  function renderWatch(root) {
    var body =
      '<div class="p-card p-form-col">' +
        '<form id="wForm" class="p-inline-form">' +
          '<select id="wType" class="p-input p-select-sm">' +
            '<option value="addr">' + I.esc(L('watchTypeAddr')) + '</option>' +
            '<option value="tx">' + I.esc(L('watchTypeTx')) + '</option>' +
            '<option value="height">' + I.esc(L('watchTypeHeight')) + '</option>' +
          '</select>' +
          '<input id="wVal" class="p-input mono" type="text" placeholder="1…" autocomplete="off" spellcheck="false"/>' +
          '<button type="submit" class="btn-gold-sm">' + I.esc(L('watchAdd')) + '</button>' +
        '</form>' +
        '<div id="wMsg" class="p-meta"></div>' +
        '<div class="p-actions">' +
          '<button type="button" id="wCheckBtn" class="btn-chip">' + I.esc(L('watchCheck')) + '</button>' +
          '<button type="button" id="wClearBtn" class="btn-chip">' + I.esc(L('watchClear')) + '</button>' +
        '</div>' +
        '<div id="wTableWrap"></div>' +
      '</div>';

    root.innerHTML = panelShell('watch', L('watchTitle'), L('watchSub'), body);
    bindNav(root);

    function drawTable(statuses) {
      var list = loadWatch();
      var wrap = document.getElementById('wTableWrap');
      if (!list.length) {
        wrap.innerHTML = '<p class="p-empty">' + I.esc(L('watchEmpty')) + '</p>';
        return;
      }
      wrap.innerHTML =
        '<div class="tbl-scroll"><table class="data-tbl"><thead><tr>' +
          '<th>' + I.esc(L('watchColType')) + '</th>' +
          '<th>' + I.esc(L('watchColVal')) + '</th>' +
          '<th>' + I.esc(L('watchColStatus')) + '</th>' +
          '<th></th>' +
        '</tr></thead><tbody>' +
        list.map(function (item, idx) {
          var st = (statuses && statuses[idx]) || item.lastStatus || '—';
          var targetView = item.type === 'addr' ? 'address' : (item.type === 'tx' ? 'tx' : 'block');
          return '<tr>' +
            '<td><span class="p-badge">' + I.esc(item.type.toUpperCase()) + '</span></td>' +
            '<td class="mono"><a class="tbl-link" href="#' + targetView + '/' + encodeURIComponent(item.value) + '">' + I.esc(item.value) + '</a></td>' +
            '<td class="mono">' + I.esc(st) + '</td>' +
            '<td class="r"><button type="button" class="btn-chip" data-wdel="' + idx + '">' + I.esc(L('watchRemove')) + '</button></td>' +
          '</tr>';
        }).join('') +
        '</tbody></table></div>';
      wrap.querySelectorAll('[data-wdel]').forEach(function (b) {
        b.addEventListener('click', function () {
          var cur = loadWatch();
          cur.splice(Number(b.getAttribute('data-wdel')), 1);
          saveWatch(cur);
          drawTable();
        });
      });
    }

    async function checkAll() {
      var list = loadWatch();
      if (!list.length) return;
      var statuses = list.map(function () { return L('loading'); });
      drawTable(statuses);
      await Promise.all(list.map(async function (item, idx) {
        try {
          if (item.type === 'addr') {
            var r = await fetch('/api/address/' + encodeURIComponent(item.value) + '/balance');
            if (!r.ok) { statuses[idx] = 'HTTP ' + r.status; return; }
            var j = await r.json();
            var tot = Number(j.confirmed || 0) + Number(j.unconfirmed || 0);
            statuses[idx] = fmtBsv(tot) + ' BSV';
          } else if (item.type === 'tx') {
            var r2 = await fetch('/api/tx/' + encodeURIComponent(item.value));
            if (!r2.ok) { statuses[idx] = r2.status === 404 ? 'Not found' : 'HTTP ' + r2.status; return; }
            var j2 = await r2.json();
            statuses[idx] = (j2.confirmations || 0) + ' conf';
          } else {
            var r3 = await fetch('/api/block/height/' + encodeURIComponent(item.value));
            if (!r3.ok) { statuses[idx] = r3.status === 404 ? 'Not mined yet' : 'HTTP ' + r3.status; return; }
            var j3 = await r3.json();
            statuses[idx] = '#' + j3.height + ' (' + (j3.txcount || j3.num_tx || 0) + ' tx)';
          }
          item.lastStatus = statuses[idx];
        } catch (e) {
          statuses[idx] = 'Error';
        }
      }));
      saveWatch(list);
      drawTable(statuses);
    }

    document.getElementById('wForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var type = document.getElementById('wType').value;
      var val = (document.getElementById('wVal').value || '').trim();
      var ok = (type === 'addr' && isValidAddr(val)) || (type === 'tx' && isValidTxid(val)) || (type === 'height' && /^[0-9]{1,8}$/.test(val));
      var msg = document.getElementById('wMsg');
      if (!ok) { msg.textContent = L('watchInvalid'); return; }
      var list = loadWatch();
      if (!list.some(function (x) { return x.type === type && x.value === val; })) {
        list.unshift({ type: type, value: val, added: Date.now() });
        saveWatch(list.slice(0, 50));
      }
      document.getElementById('wVal').value = '';
      msg.textContent = L('watchAdded');
      checkAll();
    });
    document.getElementById('wCheckBtn').addEventListener('click', checkAll);
    document.getElementById('wClearBtn').addEventListener('click', function () {
      saveWatch([]);
      drawTable();
    });

    drawTable();
  }

  /* ==================== 4. BATCH LOOKUP ==================== */
  function renderBatch(root) {
    var lastRows = [];
    var body =
      '<div class="p-card p-form-col">' +
        '<label class="p-field"><span>' + I.esc(L('batchLbl')) + '</span><textarea id="bInput" class="p-textarea mono" rows="6" placeholder="1A6ud3LrKkPqkwrbGmxu84YTsaJX51SmW"></textarea></label>' +
        '<div class="p-actions">' +
          '<button type="button" id="bRunBtn" class="btn-gold-sm">' + I.esc(L('batchRun')) + '</button>' +
          '<button type="button" id="bCsvBtn" class="btn-chip hidden">' + I.esc(L('batchCsv')) + '</button>' +
        '</div>' +
        '<div id="bOut"></div>' +
      '</div>';

    root.innerHTML = panelShell('batch', L('batchTitle'), L('batchSub'), body);
    bindNav(root);

    document.getElementById('bRunBtn').addEventListener('click', async function () {
      var raw = document.getElementById('bInput').value || '';
      var lines = raw.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 30);
      var out = document.getElementById('bOut');
      var csvBtn = document.getElementById('bCsvBtn');
      if (!lines.length) {
        out.innerHTML = '<div class="p-msg-err">' + I.esc(L('batchEmpty')) + '</div>';
        csvBtn.classList.add('hidden');
        return;
      }
      out.innerHTML = '<p class="p-meta">' + I.esc(L('loading')) + '</p>';
      lastRows = await Promise.all(lines.map(async function (line) {
        if (isValidAddr(line)) {
          try {
            var r = await fetch('/api/address/' + encodeURIComponent(line) + '/balance');
            if (!r.ok) return { input: line, type: 'Address', status: 'HTTP ' + r.status, detail: '—', link: '#address/' + encodeURIComponent(line) };
            var j = await r.json();
            var tot = Number(j.confirmed || 0) + Number(j.unconfirmed || 0);
            return { input: line, type: 'Address', status: 'OK', detail: fmtBsv(tot) + ' BSV', link: '#address/' + encodeURIComponent(line) };
          } catch (e) { return { input: line, type: 'Address', status: 'Error', detail: '—', link: '' }; }
        }
        if (isValidTxid(line)) {
          try {
            var r2 = await fetch('/api/tx/' + encodeURIComponent(line.toLowerCase()));
            if (!r2.ok) return { input: line, type: 'TX', status: r2.status === 404 ? 'Not found' : 'HTTP ' + r2.status, detail: '—', link: '#tx/' + encodeURIComponent(line.toLowerCase()) };
            var j2 = await r2.json();
            return { input: line, type: 'TX', status: 'OK', detail: (j2.confirmations || 0) + ' conf · ' + (j2.size || 0) + ' B', link: '#tx/' + encodeURIComponent(line.toLowerCase()) };
          } catch (e) { return { input: line, type: 'TX', status: 'Error', detail: '—', link: '' }; }
        }
        return { input: line, type: '?', status: 'Invalid', detail: '—', link: '' };
      }));

      out.innerHTML =
        '<div class="tbl-scroll"><table class="data-tbl"><thead><tr>' +
          '<th>' + I.esc(L('batchColIn')) + '</th><th>' + I.esc(L('batchColType')) + '</th><th>' + I.esc(L('batchColStatus')) + '</th><th class="r">' + I.esc(L('batchColDetail')) + '</th>' +
        '</tr></thead><tbody>' +
        lastRows.map(function (r) {
          var cell = r.link ? '<a class="tbl-link" href="' + r.link + '">' + I.esc(r.input) + '</a>' : I.esc(r.input);
          return '<tr><td class="mono">' + cell + '</td><td>' + I.esc(r.type) + '</td><td>' + I.esc(r.status) + '</td><td class="r mono">' + I.esc(r.detail) + '</td></tr>';
        }).join('') +
        '</tbody></table></div>';
      csvBtn.classList.remove('hidden');
    });

    document.getElementById('bCsvBtn').addEventListener('click', function () {
      if (!lastRows.length) return;
      var csv = 'input,type,status,detail\n' + lastRows.map(function (r) {
        return [r.input, r.type, r.status, r.detail].map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(',');
      }).join('\n');
      var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'kallubi-batch-lookup.csv';
      a.click();
    });
  }

  /* ==================== 5. 1SAT / INSCRIPTION VIEWER ==================== */
  function hexToUtf8(hex) {
    try {
      var bytes = new Uint8Array(hex.length / 2);
      for (var i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    } catch (e) { return ''; }
  }

  function renderInsc(root) {
    var body =
      '<div class="p-card p-form-col">' +
        '<form id="iForm" class="p-inline-form">' +
          '<input id="iTxIn" class="p-input mono" type="text" placeholder="64-char TXID…" autocomplete="off" spellcheck="false"/>' +
          '<button type="submit" class="btn-gold-sm">' + I.esc(L('inscRun')) + '</button>' +
        '</form>' +
        '<div id="iOut"></div>' +
      '</div>';

    root.innerHTML = panelShell('insc', L('inscTitle'), L('inscSub'), body);
    bindNav(root);

    document.getElementById('iForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      var txid = (document.getElementById('iTxIn').value || '').trim().toLowerCase();
      var out = document.getElementById('iOut');
      if (!isValidTxid(txid)) {
        out.innerHTML = '<div class="p-msg-err">' + I.esc(L('inscBad')) + '</div>';
        return;
      }
      out.innerHTML = '<p class="p-meta">' + I.esc(L('loading')) + '</p>';
      try {
        var r = await fetch('/api/tx/' + encodeURIComponent(txid));
        if (!r.ok) throw new Error('HTTP ' + r.status);
        var tx = await r.json();
        var vouts = Array.isArray(tx.vout) ? tx.vout : [];
        var found = [];
        vouts.forEach(function (v, idx) {
          var spk = v.scriptPubKey || {};
          var asm = String(spk.asm || '');
          var hex = String(spk.hex || '');
          var isOpRet = spk.type === 'nulldata' || /\bOP_RETURN\b/.test(asm) || hex.startsWith('6a') || hex.startsWith('006a');
          var isOrd = hex.includes('0063036f7264');
          if (isOpRet || isOrd) {
            var pushes = asm.split(/\s+/).filter(function (tok) { return /^[0-9a-fA-F]{4,}$/.test(tok); });
            var decoded = pushes.map(function (h) { return hexToUtf8(h); }).join(' ').replace(/[ --]/g, ' ').trim();
            found.push({
              n: v.n != null ? v.n : idx,
              kind: isOrd ? '1Sat Ordinal Envelope' : 'OP_RETURN',
              bytes: Math.floor(hex.length / 2),
              text: decoded.slice(0, 1200),
              hex: hex.slice(0, 400)
            });
          }
        });
        if (!found.length) {
          out.innerHTML = '<p class="p-empty">' + I.esc(L('inscNone')) + '</p>';
          return;
        }
        out.innerHTML =
          '<h3 class="p-subhead">' + I.esc(L('inscFound')) + ' (' + found.length + ')</h3>' +
          found.map(function (f) {
            return '<div class="p-subcard">' +
              '<div class="p-card-top"><span class="p-badge">' + I.esc(f.kind) + '</span><span class="p-meta">vout #' + f.n + ' · ' + f.bytes + ' B</span></div>' +
              (f.text ? '<pre class="p-code">' + I.esc(f.text) + '</pre>' : '') +
              '<div class="mono p-sha">' + I.esc(f.hex) + (f.bytes * 2 > 400 ? '…' : '') + '</div>' +
            '</div>';
          }).join('');
      } catch (err) {
        out.innerHTML = '<div class="p-msg-err">' + I.esc(String(err.message || err)) + '</div>';
      }
    });
  }

  /* ==================== 6. PAYMENT QR GENERATOR ==================== */
  function renderQr(root) {
    var body =
      '<div class="p-grid-2">' +
        '<div class="p-card p-form-col">' +
          '<label class="p-field"><span>' + I.esc(L('qrAddr')) + '</span><input id="qAddr" class="p-input mono" type="text" placeholder="1…" autocomplete="off" spellcheck="false"/></label>' +
          '<label class="p-field"><span>' + I.esc(L('qrAmt')) + '</span><input id="qAmt" class="p-input" type="number" min="0" step="0.00000001" placeholder="0.01"/></label>' +
          '<label class="p-field"><span>' + I.esc(L('qrMemo')) + '</span><input id="qMemo" class="p-input" type="text" placeholder="Invoice #1042"/></label>' +
          '<div class="p-actions"><button type="button" id="qMakeBtn" class="btn-gold-sm">' + I.esc(L('qrMake')) + '</button></div>' +
          '<div id="qErr" class="p-msg-err hidden"></div>' +
        '</div>' +
        '<div class="p-card p-qr-out" id="qOut">' +
          '<p class="p-empty">' + I.esc(L('qrSub')) + '</p>' +
        '</div>' +
      '</div>';

    root.innerHTML = panelShell('qr', L('qrTitle'), L('qrSub'), body);
    bindNav(root);

    document.getElementById('qMakeBtn').addEventListener('click', function () {
      var addr = (document.getElementById('qAddr').value || '').trim();
      var amt = (document.getElementById('qAmt').value || '').trim();
      var memo = (document.getElementById('qMemo').value || '').trim();
      var err = document.getElementById('qErr');
      if (!isValidAddr(addr)) {
        err.textContent = L('qrBadAddr');
        err.classList.remove('hidden');
        return;
      }
      err.classList.add('hidden');
      var uri = addr;
      if (amt || memo) {
        uri = 'bitcoin:' + addr;
        var ps = [];
        if (amt && Number(amt) > 0) ps.push('amount=' + encodeURIComponent(amt));
        if (memo) ps.push('message=' + encodeURIComponent(memo));
        if (ps.length) uri += '?' + ps.join('&');
      }
      var dataUrl = typeof window.kqrDataUrl === 'function' ? window.kqrDataUrl(uri, 6) : '';
      var out = document.getElementById('qOut');
      out.innerHTML =
        (dataUrl ? '<img class="p-qr-img" alt="Payment QR" src="' + dataUrl + '"/>' : '') +
        '<div class="mono p-sha">' + I.esc(uri) + '</div>' +
        '<div class="p-actions">' +
          '<button type="button" id="qCopyUri" class="btn-chip">' + I.esc(L('qrCopyUri')) + '</button>' +
          (dataUrl ? '<a class="btn-chip" download="bsv-payment-qr.gif" href="' + dataUrl + '">' + I.esc(L('qrDownload')) + '</a>' : '') +
        '</div>';
      var cBtn = document.getElementById('qCopyUri');
      if (cBtn) cBtn.addEventListener('click', function () {
        if (navigator.clipboard) navigator.clipboard.writeText(uri).catch(function () {});
        cBtn.textContent = L('pbCopied');
        setTimeout(function () { cBtn.textContent = L('qrCopyUri'); }, 1400);
      });
    });
  }

  /* ==================== 7. RICH LIST ==================== */
  async function renderRich(root) {
    var seed = Array.isArray(window.KALLUBI_RICH_SEED) ? window.KALLUBI_RICH_SEED : [];
    var totalPages = Math.max(1, Math.ceil(seed.length / RICH_PAGE_SIZE));
    var body =
      '<div class="p-card p-form-col">' +
        '<div class="p-actions-between">' +
          '<div class="p-actions">' +
            '<button type="button" id="rPrev" class="btn-chip">' + I.esc(L('richPrev')) + '</button>' +
            '<span id="rPageInfo" class="p-meta mono"></span>' +
            '<button type="button" id="rNext" class="btn-chip">' + I.esc(L('richNext')) + '</button>' +
          '</div>' +
          '<button type="button" id="rRefresh" class="btn-gold-sm">' + I.esc(L('richRefresh')) + '</button>' +
        '</div>' +
        '<div id="rTableWrap"></div>' +
        '<p class="p-meta">' + I.esc(L('richNote')) + '</p>' +
      '</div>';

    root.innerHTML = panelShell('rich', L('richTitle'), L('richSub'), body);
    bindNav(root);

    async function loadPage(p) {
      richPage = Math.max(0, Math.min(p, totalPages - 1));
      var pi = document.getElementById('rPageInfo');
      if (pi) pi.textContent = (richPage + 1) + ' / ' + totalPages;
      var start = richPage * RICH_PAGE_SIZE;
      var slice = seed.slice(start, start + RICH_PAGE_SIZE);
      var wrap = document.getElementById('rTableWrap');
      if (!wrap) return;

      wrap.innerHTML =
        '<div class="tbl-scroll"><table class="data-tbl"><thead><tr>' +
          '<th>' + I.esc(L('richRank')) + '</th><th>' + I.esc(L('richAddr')) + '</th><th class="r">' + I.esc(L('richBal')) + '</th><th class="r col-hide-sm">' + I.esc(L('richFiat')) + '</th>' +
        '</tr></thead><tbody id="rTbody">' +
        slice.map(function (addr, i) {
          return '<tr><td class="mono">' + (start + i + 1) + '</td><td class="mono"><a class="tbl-link" href="#address/' + encodeURIComponent(addr) + '">' + I.esc(addr) + '</a></td><td class="r mono" id="rb-' + i + '">…</td><td class="r mono col-hide-sm" id="rf-' + i + '">…</td></tr>';
        }).join('') +
        '</tbody></table></div>';

      if (richPriceCache == null) {
        try {
          var mr = await fetch('/api/markets?part=coin');
          if (mr.ok) {
            var mj = await mr.json();
            if (mj && mj.data && mj.data.price_usd) richPriceCache = Number(mj.data.price_usd);
          }
        } catch (e) {}
      }

      // Fetch balances in small batches of 5 so we stay fast and polite
      for (var i = 0; i < slice.length; i += 5) {
        if (curPanel !== 'rich') return;
        var batch = slice.slice(i, i + 5);
        await Promise.all(batch.map(async function (addr, j) {
          var idx = i + j;
          try {
            var r = await fetch('/api/address/' + encodeURIComponent(addr) + '/balance');
            var bEl = document.getElementById('rb-' + idx);
            var fEl = document.getElementById('rf-' + idx);
            if (!bEl) return;
            if (!r.ok) { bEl.textContent = '—'; if (fEl) fEl.textContent = '—'; return; }
            var d = await r.json();
            var bsv = (Number(d.confirmed || 0) + Number(d.unconfirmed || 0)) / 1e8;
            bEl.textContent = bsv.toLocaleString(I.getLang() === 'de' ? 'de-DE' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            if (fEl) {
              fEl.textContent = richPriceCache ? '$' + Math.round(bsv * richPriceCache).toLocaleString('en-US') : '—';
            }
          } catch (e) {}
        }));
      }
    }

    document.getElementById('rPrev').addEventListener('click', function () { loadPage(richPage - 1); });
    document.getElementById('rNext').addEventListener('click', function () { loadPage(richPage + 1); });
    document.getElementById('rRefresh').addEventListener('click', function () { loadPage(richPage); });
    loadPage(richPage);
  }

  /* ==================== 8. ASK KALLUBI ==================== */
  function renderKallubi(root) {
    var mode = 'ask';
    var examples = L('kallubiEx');
    var body =
      '<div class="p-card p-form-col">' +
        '<div class="p-actions">' +
          '<button type="button" id="kModeAsk" class="panel-pill active">' + I.esc(L('kallubiModeAsk')) + '</button>' +
          '<button type="button" id="kModeTx" class="panel-pill">' + I.esc(L('kallubiModeTx')) + '</button>' +
          '<span id="kQuota" class="p-meta"></span>' +
        '</div>' +
        '<div class="p-ex-row" id="kExamples">' +
          examples.map(function (q) {
            return '<button type="button" class="btn-chip" data-kq="' + I.esc(q) + '">' + I.esc(q) + '</button>';
          }).join('') +
        '</div>' +
        '<form id="kForm" class="p-inline-form">' +
          '<input id="kInput" class="p-input" type="text" placeholder="' + I.esc(L('kallubiPhAsk')) + '" autocomplete="off"/>' +
          '<button type="submit" id="kSend" class="btn-gold-sm">' + I.esc(L('kallubiSend')) + '</button>' +
        '</form>' +
        '<div id="kOut" class="p-chat-out"></div>' +
        '<p class="p-meta">' + I.esc(L('kallubiBadge')) + '</p>' +
      '</div>';

    root.innerHTML = panelShell('kallubi', L('kallubiTitle'), L('kallubiSub'), body);
    bindNav(root);

    function setMode(m) {
      mode = m;
      document.getElementById('kModeAsk').classList.toggle('active', m === 'ask');
      document.getElementById('kModeTx').classList.toggle('active', m === 'tx');
      var inp = document.getElementById('kInput');
      inp.placeholder = m === 'ask' ? L('kallubiPhAsk') : L('kallubiPhTx');
      document.getElementById('kExamples').classList.toggle('hidden', m !== 'ask');
    }

    document.getElementById('kModeAsk').addEventListener('click', function () { setMode('ask'); });
    document.getElementById('kModeTx').addEventListener('click', function () { setMode('tx'); });
    root.querySelectorAll('[data-kq]').forEach(function (b) {
      b.addEventListener('click', function () {
        document.getElementById('kInput').value = b.getAttribute('data-kq');
        document.getElementById('kForm').dispatchEvent(new Event('submit', { cancelable: true }));
      });
    });

    // Fetch quota silently
    fetch('/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'quota', lang: I.getLang() === 'de' ? 'de' : 'en' })
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      var qEl = document.getElementById('kQuota');
      if (qEl && j && j.ok && typeof j.remaining === 'number') {
        qEl.textContent = j.remaining + ' / ' + j.limit;
      }
    }).catch(function () {});

    document.getElementById('kForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      var val = (document.getElementById('kInput').value || '').trim();
      var out = document.getElementById('kOut');
      if (!val) return;
      out.textContent = L('kallubiThinking');
      try {
        var payload = mode === 'tx'
          ? { mode: 'tx', txid: val, lang: I.getLang() === 'de' ? 'de' : 'en' }
          : { mode: 'ask', question: val, lang: I.getLang() === 'de' ? 'de' : 'en' };
        var r = await fetch('/api/ai', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        var j = await r.json().catch(function () { return null; });
        if (r.ok && j && (j.answer || j.text)) {
          out.textContent = String(j.answer || j.text);
        } else {
          out.textContent = (j && (j.message || j.error)) ? String(j.message || j.error) : L('kallubiErr');
        }
      } catch (err) {
        out.textContent = L('kallubiErr');
      }
    });
  }

  /* ==================== 9. ROADMAP ==================== */
  function renderRoadmap(root) {
    var de = I.getLang() !== 'en';
    var cols = [
      {
        badge: L('rmDone'),
        cls: 'rm-done',
        items: de ? [
          'Eigener BSV Mainnet Full-Node & Adress-Indexer',
          'Kallubi BSV Explorer v2 mit Live-Blöcken, Netzwerk & Märkten',
          'Kallubi BSV Wallet 1.0.4 (Windows, Linux, macOS, Android)',
          'Kallubi Pay Button (1-Zeilen-Integration für Websites)',
          'Live-Wall, Recovery Guide, Watchlist, Batch Lookup & 1Sat Viewer'
        ] : [
          'Dedicated BSV Mainnet Full Node & Address Indexer',
          'Kallubi BSV Explorer v2 with Live Blocks, Network & Markets',
          'Kallubi BSV Wallet 1.0.4 (Windows, Linux, macOS, Android)',
          'Kallubi Pay Button (1-line website checkout widget)',
          'Live-Wall, Recovery Guide, Watchlist, Batch Lookup & 1Sat Viewer'
        ]
      },
      {
        badge: L('rmNext'),
        cls: 'rm-next',
        items: de ? [
          'Kallubi Wallet 1.0.5 (Verbesserungen bei Sync & UX)',
          'Erweiterte Markt- und Börsendaten über eigenen Upstream-Proxy',
          'Kallubi Linux (BSV-optimierte Live- & Offline-Signer-Edition)'
        ] : [
          'Kallubi Wallet 1.0.5 (Sync & UX improvements)',
          'Dedicated upstream market data proxy for high availability',
          'Kallubi Linux (BSV-focused Live & Offline Signer edition)'
        ]
      },
      {
        badge: L('rmLater'),
        cls: 'rm-later',
        items: de ? [
          'Hardware-/Air-Gapped-Signer-Workflows per QR-Code',
          'Erweiterte Entwickler-APIs & Webhooks für Händler',
          'Weitere Community-Tools rund um Bitcoin SV'
        ] : [
          'Air-gapped QR code signing workflows',
          'Extended developer APIs & merchant webhooks',
          'Additional community tools for Bitcoin SV'
        ]
      }
    ];

    var body =
      '<div class="p-grid-3">' +
        cols.map(function (c) {
          return '<div class="p-card">' +
            '<div class="p-card-top"><span class="p-badge ' + c.cls + '">' + I.esc(c.badge) + '</span></div>' +
            '<ul class="rm-list">' + c.items.map(function (it) { return '<li>' + I.esc(it) + '</li>'; }).join('') + '</ul>' +
          '</div>';
        }).join('') +
      '</div>';

    root.innerHTML = panelShell('roadmap', L('rmTitle'), L('rmSub'), body);
    bindNav(root);
  }

  function open(panelId) {
    var root = document.getElementById('panelMount');
    if (!root) return;
    curPanel = panelId;
    if (panelId === 'wallet') renderWallet(root);
    else if (panelId === 'aihub') renderAiHub(root);
    else if (panelId === 'paybutton') renderPayButton(root);
    else if (panelId === 'watch') renderWatch(root);
    else if (panelId === 'batch') renderBatch(root);
    else if (panelId === 'insc') renderInsc(root);
    else if (panelId === 'qr') renderQr(root);
    else if (panelId === 'rich') renderRich(root);
    else if (panelId === 'kallubi') renderKallubi(root);
    else if (panelId === 'roadmap') renderRoadmap(root);
  }

  function onLangChange() {
    if (curPanel) open(curPanel);
  }

  window.KallubiPanels = {
    IDS: ['wallet', 'aihub', 'paybutton', 'watch', 'batch', 'insc', 'qr', 'rich', 'kallubi', 'roadmap'],
    open: open,
    onLangChange: onLangChange
  };
})();
