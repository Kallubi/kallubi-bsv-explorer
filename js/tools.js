/* Kallubi BSV Explorer v2 · Complete Tools & Ecosystem Hub */
(function () {
  'use strict';
  var I = window.KallubiI18N;

  function render() {
    var root = document.getElementById('toolsMount');
    if (!root) return;
    var de = I.getLang() !== 'en';

    var integrated = [
      { id: 'wallet', badge: 'v1.0.5', t: de ? 'Kallubi Wallet' : 'Kallubi Wallet', d: de ? 'Non-custodial BSV-Wallet für Windows, Linux, macOS und Android inkl. SHA-256-Prüfsummen.' : 'Non-custodial BSV wallet for Windows, Linux, macOS, and Android with SHA-256 checksums.' },
      { id: 'aihub', badge: 'v1.0.0', t: 'Kallubi AI Hub', d: de ? 'Lokales Cockpit für deinen KI-PC (Windows 11, Linux, macOS & Handy-PWA) inkl. DE/EN-Handbüchern und SHA-256.' : 'Local AI workstation cockpit for Windows 11, Linux, macOS & Mobile PWA with DE/EN handbooks and SHA-256.' },
      { id: 'paybutton', badge: '1-Line', t: 'Pay Button', d: de ? 'Interaktiver Generator für den goldenen „Pay with BSV“-Checkout-Button.' : 'Interactive builder for the gold “Pay with BSV” website checkout button.' },
      { id: 'watch', badge: 'Local', t: 'Watchlist', d: de ? 'BSV-Adressen, Transaktionen und Blockhöhen lokal im Browser beobachten.' : 'Track BSV addresses, transactions, and block heights locally in your browser.' },
      { id: 'batch', badge: '30x', t: 'Batch Lookup', d: de ? 'Bis zu 30 Adressen oder TXIDs gleichzeitig prüfen und als CSV exportieren.' : 'Check up to 30 addresses or TXIDs at once and export results as CSV.' },
      { id: 'insc', badge: 'OP_RETURN', t: de ? '1Sat / Inscription Viewer' : '1Sat / Inscription Viewer', d: de ? 'OP_RETURN-Daten und 1Sat-Ordinals-Envelopes direkt aus Transaktionen auslesen.' : 'Inspect OP_RETURN payloads and 1Sat Ordinals envelopes directly from transactions.' },
      { id: 'qr', badge: 'Offline', t: de ? 'Payment-QR Generator' : 'Payment QR Generator', d: de ? 'Offline-BIP21-Zahlungs-QR-Codes für BSV-Adressen erzeugen (ohne Keys).' : 'Generate offline BIP21 payment QR codes for BSV addresses (no keys).' },
      { id: 'rich', badge: 'Live', t: 'Rich List', d: de ? 'Kuratierte Top-BSV-Adressen mit Live-Salden direkt vom Mainnet-Node.' : 'Curated top BSV addresses with live balances directly from the Mainnet node.' },
      { id: 'kallubi', badge: 'Q&A', t: de ? 'Frag Kallubi' : 'Ask Kallubi', d: de ? 'BSV-Assistent für Grundlagen, Gebühren, UTXOs und Transaktions-Erklärungen.' : 'BSV assistant for fundamentals, fees, UTXOs, and transaction explanations.' },
      { id: 'roadmap', badge: 'Public', t: 'Roadmap', d: de ? 'Aktuelle Meilensteine und nächste Schritte des Kallubi BSV-Ökosystems.' : 'Current milestones and upcoming steps of the Kallubi BSV ecosystem.' }
    ];

    var standalone = [
      { href: '/decode', t: de ? 'TX-Decoder' : 'TX Decoder', d: de ? 'Rohe BSV-Transaktionen (Hex) lokal dekodieren und prüfen.' : 'Decode and inspect raw BSV transaction hex locally.' },
      { href: '/fees', t: de ? 'Gebühren-Übersicht' : 'Fee Estimator', d: de ? 'Aktuelle Mainnet-Transaktionsgebühren in sat/Byte.' : 'Current Mainnet transaction fee rates in sat/byte.' },
      { href: '/mempool', t: 'Mempool', d: de ? 'Unbestätigte Transaktionen und aktueller Mempool-Überblick.' : 'Unconfirmed transactions and live mempool overview.' },
      { href: '/recovery', t: 'Recovery Guide', d: de ? 'Schritt-für-Schritt-Hilfe zur Wiederherstellung alter BSV-Wallets.' : 'Step-by-step guidance for recovering legacy BSV wallets.' },
      { href: '/live', t: 'Live-Wall', d: de ? 'Vollbild-Echtzeit-Visualisierung von Blöcken und Transaktionen.' : 'Fullscreen real-time visualization of blocks and transactions.' },
      { href: '/api-docs.html', t: I.t('toolApiTitle'), d: I.t('toolApiDesc') },
      { href: '/status.html', t: I.t('toolStatusTitle'), d: I.t('toolStatusDesc') },
      { href: '/rechtliches.html', t: I.t('toolLegalTitle'), d: I.t('toolLegalDesc') }
    ];

    root.innerHTML =
      '<div class="detail-wrap">' +
        '<div><h1 class="mkt-title">' + I.esc(I.t('toolsTitle')) + '</h1><p class="mkt-sub">' + I.esc(I.t('toolsSub')) + '</p></div>' +
        '<div class="tools-grid">' +
          integrated.map(function (c) {
            return '<a class="tool-card" href="#' + I.esc(c.id) + '" data-tool-panel="' + I.esc(c.id) + '">' +
              '<div class="eco-card-top"><strong class="eco-title">' + I.esc(c.t) + '</strong><span class="p-badge">' + I.esc(c.badge) + '</span></div>' +
              '<p class="eco-desc">' + I.esc(c.d) + '</p>' +
            '</a>';
          }).join('') +
        '</div>' +
        '<h2 class="p-section-h2">' + I.esc(de ? 'Weitere Werkzeuge & Seiten' : 'More Utilities & Pages') + '</h2>' +
        '<div class="tools-grid">' +
          standalone.map(function (c) {
            return '<a class="tool-card" href="' + I.esc(c.href) + '">' +
              '<div class="eco-card-top"><strong class="eco-title">' + I.esc(c.t) + '</strong><span class="eco-arrow">→</span></div>' +
              '<p class="eco-desc">' + I.esc(c.d) + '</p>' +
            '</a>';
          }).join('') +
        '</div>' +
      '</div>';

    root.querySelectorAll('[data-tool-panel]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        if (window.KallubiApp) window.KallubiApp.navigate(a.getAttribute('data-tool-panel'));
      });
    });
  }

  window.KallubiTools = { open: render, onLangChange: render };
})();
