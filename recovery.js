/* Kallubi Explorer · Recovery Guide (/recovery + /rockwallet-recovery) · static guidance, no network, no input fields, no innerHTML. */
(function () {
  'use strict';
  var initialHash=location.hash;
  var ORIGIN = 'https://kallubi-bsv-explorer.de';
  var IS_ROCK_ALIAS = /(?:^|\/)rockwallet-recovery(?:\.html)?\/?$/.test(location.pathname) && (!new URLSearchParams(location.search).get('wallet') || new URLSearchParams(location.search).get('wallet')==='rock');
  var BASE_PATH = IS_ROCK_ALIAS ? '/rockwallet-recovery' : '/recovery';
  var HASHES = Object.fromEntries(window.KallubiWalletRelease.files.map(f=>[f.id,f.sha]).concat([['pdf',window.KallubiWalletRelease.guide.sha]]));

  var I18N = {
    en: {
      skip: 'Skip to the guide', brandSub: 'Recovery Guide', navGuide: 'Recovery Guide', navAbout: 'About',
      eyebrow: 'Explorer tool · Wallet recovery',
      heroH1a: 'Your old BSV wallet.', heroH1b: 'Your next safe step.',
      rockEyebrow: 'Kallubi guide',
      rockH1a: 'RockWallet is closing?', rockH1b: 'Your BSV is still yours.',
      lead: 'Tell us which wallet you used and what you still have. You get the next suitable step: restore, transfer or clarify your backup. Not every wallet or backup is supported.',
      rockLead: 'An app closing does not itself delete coins on the blockchain. Your access matters. Keep your old device and backups. This guide explains your next safe step; it cannot guarantee recovery.',
      privacyStrong: 'Guidance only.',
      privacyRest: 'This page has no input fields and sends nothing. Never type recovery words, a PIN, a password or a private key into any website.',
      prog1: 'Your wallet', prog2: 'What you have', prog3: 'Your plan',
      asideH: 'Your coins aren’t tied to one app.',
      asideP: 'Different wallets may use different derivation routes. The Kallubi Wallet can run supported Auto-Scan paths and, for RockWallet, Scan HD. Always compare found addresses with your own notes.',
      asideL1: 'Supported Auto-Scan paths in the Kallubi Wallet',
      asideL2: 'Separate Scan HD option for RockWallet',
      asideL3: 'Recovery words are entered only in the wallet app on your own device',
      asideL4: 'The search only looks up public addresses (via a public BSV block explorer API) and never sends a payment',
      factNc: 'Non-custodial wallet', factGuide: 'Guidance only · no secrets here',
      asideCta: 'Kallubi Wallet 1.0.5 · download',
      tourH: 'Your 3-step walkthrough', tourLead: 'Based on your answers — real steps only, no simulated wallet screen.',
      dlH: 'Kallubi Wallet 1.0.5 · download',
      dlP: 'We are preparing the next Kallubi Wallet release for desktop and Android. Downloads will be available again shortly with the next version update.',
      dlGuide: 'User guide',
      trustH: 'Verify the download (SHA-256)',
      trustP: 'Verification details are published together with the next Kallubi Wallet release.',
      faqH: 'Good to know',
      faqQ1: 'Will anyone from Kallubi ask for my recovery words?',
      faqA1: 'No. Nobody from Kallubi will ever ask for your words, PIN, password or private key by chat, email, DM or phone. Anyone who asks is trying to steal your coins.',
      faqQ2: 'Can I recover a wallet from a public address?',
      faqA2: 'No. A public address or transaction ID only shows the balance and history. You can check it in the Explorer. To control the coins you need recovery words, a private key or an encrypted backup.',
      faqQ3: 'Does this page restore my coins?',
      faqA3: 'No. This page only explains the steps. Recovery happens inside the Kallubi Wallet on your own device.',
      foot: 'Kallubi BSV Explorer · Recovery Guide · Guidance only, no data leaves this page',
      footBack: 'Back to the Explorer',
      disclaimer: 'Kallubi guide. Not affiliated with or endorsed by the wallet providers mentioned. Their names belong to their respective owners.',
      stepOf: 'Step {n} of 3', stepOfW: 'Step {n} of 3 · {w}',
      pickH: 'Which wallet did you use?', pickSub: 'Choose the app where your BSV was stored.',
      sitH: 'What can you use to recover?', sitSub: 'Choose what applies to you. Never type secret words or keys here.',
      continue: 'Continue →', showPlan: 'Show my recovery plan →', changeWallet: '← Change wallet',
      changeAnswers: '← Change my answers', startOver: 'Start over ↻',
      share: 'Copy plan link', shareOk: 'Link copied', shareFail: 'Copy this link:',
      ctaDl: 'Kallubi Wallet 1.0.5 · download', ctaEx: 'Check an address in the Explorer',
      pathLabel: 'Possible derivation route for orientation',
      pathHint: 'Shown only for orientation. Prefer the supported Auto-Scan paths in the Kallubi Wallet. For RockWallet also use Scan HD. You do not need to type a path.',
      deepSum: 'Can’t find everything? What to check next',
      deep1: 'Check every word, its spelling and order. Keep your old access and every backup; do not delete them. Broader search options from a later wallet version are not described here because they are not part of the currently published download. Supported scans do not cover every possible wallet path. Missing words cannot be recovered by scanning.',
      deep2: 'Good to know: ',
      condWords: 'My recovery words', condWordsSub: 'Usually 12 or 24 words, sometimes called a seed phrase',
      condApp: 'My old app can still send BSV', condAppSub: 'Send your coins to a new Kallubi address',
      condWif: 'A private key or paper wallet', condWifSub: 'One private key (WIF) restores one address',
      condBackup: 'An encrypted Kallubi backup file', condBackupSub: 'I have the backup file and its password',
      condNothing: 'I’m unsure / I have no usable access', condNothingSub: 'Only a public address, no backup, or an unknown wallet or seed type',
      labWords: 'Recovery words', labApp: 'Old app can still send', labWif: 'Private key / paper wallet',
      labBackup: 'Encrypted Kallubi backup', labNothing: 'Public address only',
      hcQ: 'Which HandCash version did you use?', elQ: 'What kind of recovery words do you have?',
      hcR1: 'HandCash 1.x / recovery words', hcR1s: 'The app gave me recovery words',
      hcR2: 'HandCash 2.0 / Paymail', hcR2s: 'No exportable recovery words',
      elR1: 'BIP39 seed or a BIP39-imported seed', elR1s: 'Kallubi can scan these known wallet paths',
      elR2: 'ElectrumSV “Standard” seed', elR2s: 'An Electrum-specific phrase, not BIP39',
      install0: 'Install the Kallubi Wallet on your own device',
      install1: 'Use only the official download links on this page.',
      titleDoc: 'BSV Wallet Recovery Guide · RockWallet, Centbee, HandCash, ElectrumSV, RelayX · Kallubi',
      titleRock: 'RockWallet recovery · Your BSV is still yours · Kallubi',
      descDoc: 'Free step-by-step guide to get back to your Bitcoin SV coins from RockWallet, Centbee, HandCash 1.x, ElectrumSV, RelayX and other wallets. Guidance only: this page never asks for recovery words or keys.',
      descRock: 'RockWallet is closing? Your BSV is still yours. Kallubi guide with next steps for RockWallet. Guidance only: no recovery words or keys are collected on this page.',
      wallets: {
        rock: { name: 'RockWallet', tag: 'BSV wallet', path: "m/0'/0/0",
          extra: 'Use Auto-Scan paths and Scan HD in the Kallubi Wallet. Compare any found addresses with your own notes. Keep old access and backups; do not delete them.',
          note: 'Kallubi guide for RockWallet. Restore with your recovery words only in the wallet app, run the supported scans, and match addresses yourself. There is no guarantee that every wallet can be recovered.' },
        centbee: { name: 'Centbee', tag: 'Extra word required', path: "m/44'/0/0/0",
          extra: 'For Centbee, your four-digit PIN is the extra word. Enter it only in the “Extra word / PIN” field inside Kallubi Wallet on your own device, never on a website.',
          note: 'Start with Auto-Scan paths, then compare addresses with your own notes. Keep old access and backups; do not delete them. There is no guarantee that every wallet can be recovered.' },
        electrum: { name: 'ElectrumSV', tag: 'Your seed type matters', path: 'Use BIP39, or transfer from a Standard seed',
          extra: 'If you have a BIP39 seed, restore it in Kallubi Wallet and use Auto-Scan paths. If you have an ElectrumSV “Standard” seed, open it in ElectrumSV and transfer to a new Kallubi address.',
          note: 'An ElectrumSV “Standard” seed is not BIP39. Choose the matching option in step 2. Keep old access and backups; do not delete them.' },
        handcash: { name: 'HandCash', tag: 'Version 1.x', path: "m/0'/0/0",
          extra: 'For HandCash 1.x with recovery words: restore in Kallubi Wallet and use Auto-Scan paths. Compare found addresses with your own notes.',
          note: 'This route is for HandCash 1.x with recovery words. HandCash 2.0 / Paymail has no exportable recovery words—use a transfer instead. Keep old access and backups; do not delete them.' },
        relayx: { name: 'RelayX', tag: 'Orientation route', path: "m/44'/236'/0'/0/0",
          extra: 'Treat the path above as orientation only. Restore with your recovery words, run Auto-Scan paths, and match addresses yourself.',
          note: 'Start with Auto-Scan paths. Keep old access and backups; do not delete them. There is no guarantee that every wallet can be recovered.' },
        other: { name: 'Other wallet', tag: 'Search supported paths', path: 'Auto-Scan paths (supported types)',
          extra: 'Use Auto-Scan paths for types supported in the Kallubi Wallet. Compare results with your old addresses; an empty scan does not prove every possible address is empty.',
          note: 'Do not copy a path from another old wallet unless you know it is correct. Keep old access and backups; do not delete them.' }
      }
    },
    de: {
      skip: 'Zum Guide springen', brandSub: 'Recovery Guide', navGuide: 'Recovery Guide', navAbout: 'Über',
      eyebrow: 'Explorer-Werkzeug · Wallet-Wiederherstellung',
      heroH1a: 'Deine alte BSV-Wallet.', heroH1b: 'Dein nächster sicherer Schritt.',
      rockEyebrow: 'Kallubi-Guide',
      rockH1a: 'RockWallet schließt?', rockH1b: 'Deine BSV gehören weiterhin dir.',
      lead: 'Wähle deine alte Wallet und deinen verbliebenen Zugang. Du bekommst den passenden nächsten Schritt: wiederherstellen, transferieren oder das Backup klären. Nicht jede Wallet oder jedes Backup wird unterstützt.',
      rockLead: 'Eine App-Schließung allein löscht keine Coins auf der Blockchain. Entscheidend ist dein Zugang. Bewahre dein altes Gerät und deine Backups auf. Dieser Guide zeigt den nächsten sicheren Schritt, ohne Wiederherstellungsgarantie.',
      privacyStrong: 'Nur Orientierung.',
      privacyRest: 'Diese Seite hat keine Eingabefelder und sendet nichts. Tippe niemals Wiederherstellungswörter, PIN, Passwort oder privaten Schlüssel in eine Website.',
      prog1: 'Deine Wallet', prog2: 'Was du hast', prog3: 'Dein Plan',
      asideH: 'Deine Coins hängen nicht an einer App.',
      asideP: 'Verschiedene Wallets können unterschiedliche Ableitungswege nutzen. Die Kallubi Wallet kann unterstützte Auto-Scan paths und für RockWallet Scan HD ausführen. Gefundene Adressen immer mit eigenen Notizen vergleichen.',
      asideL1: 'Unterstützte Auto-Scan paths in der Kallubi Wallet',
      asideL2: 'Eigene Scan-HD-Option für RockWallet',
      asideL3: 'Wiederherstellungswörter nur in der Wallet-App auf deinem Gerät',
      asideL4: 'Die Suche prüft nur öffentliche Adressen (über eine öffentliche BSV-Block-Explorer-API) und sendet keine Zahlung',
      factNc: 'Non-custodial Wallet', factGuide: 'Nur Orientierung · keine Geheimnisse hier',
      asideCta: 'Kallubi Wallet 1.0.5 · Download',
      tourH: 'Dein 3-Schritte-Ablauf', tourLead: 'Basierend auf deinen Antworten — echte Schritte, kein simuliertes Wallet-Fenster.',
      dlH: 'Kallubi Wallet 1.0.5 · Download',
      dlP: 'Wir bereiten das nächste Release der Kallubi Wallet für Desktop und Android vor. Die Downloads stehen mit dem nächsten Versions-Update in Kürze wieder zur Verfügung.',
      dlGuide: 'Benutzeranleitung',
      trustH: 'Download prüfen (SHA-256)',
      trustP: 'Prüfdetails erscheinen zusammen mit dem nächsten Release der Kallubi Wallet.',
      faqH: 'Gut zu wissen',
      faqQ1: 'Fragt jemand von Kallubi nach meinen Wiederherstellungswörtern?',
      faqA1: 'Nein. Niemand von Kallubi fragt jemals nach Wörtern, PIN, Passwort oder privatem Schlüssel per Chat, E-Mail, DM oder Telefon. Wer danach fragt, will deine Coins stehlen.',
      faqQ2: 'Kann ich eine Wallet nur aus einer öffentlichen Adresse wiederherstellen?',
      faqA2: 'Nein. Eine öffentliche Adresse oder Transaktions-ID zeigt nur Saldo und Verlauf. Das kannst du im Explorer prüfen. Zum Verfügen über die Coins brauchst du Wiederherstellungswörter, einen privaten Schlüssel oder ein verschlüsseltes Backup.',
      faqQ3: 'Stellt diese Seite meine Coins wieder her?',
      faqA3: 'Nein. Diese Seite erklärt nur die Schritte. Die Wiederherstellung läuft in der Kallubi Wallet auf deinem eigenen Gerät.',
      foot: 'Kallubi BSV Explorer · Recovery Guide · Nur Orientierung, keine Daten verlassen diese Seite',
      footBack: 'Zurück zum Explorer',
      disclaimer: 'Kallubi-Guide. Keine Partnerschaft oder Empfehlung durch die genannten Anbieter. Deren Namen gehören den jeweiligen Eigentümern.',
      stepOf: 'Schritt {n} von 3', stepOfW: 'Schritt {n} von 3 · {w}',
      pickH: 'Welche Wallet hast du genutzt?', pickSub: 'Wähle die App, in der deine BSV lagen.',
      sitH: 'Womit kannst du wiederherstellen?', sitSub: 'Wähle, was auf dich zutrifft. Tippe hier keine Geheimnisse ein.',
      continue: 'Weiter →', showPlan: 'Meinen Plan zeigen →', changeWallet: '← Wallet ändern',
      changeAnswers: '← Antworten ändern', startOver: 'Von vorn ↻',
      share: 'Plan-Link kopieren', shareOk: 'Link kopiert', shareFail: 'Diesen Link kopieren:',
      ctaDl: 'Kallubi Wallet 1.0.5 · Download', ctaEx: 'Adresse im Explorer prüfen',
      pathLabel: 'Möglicher Ableitungsweg zur Orientierung',
      pathHint: 'Nur zur Orientierung. Nutze die unterstützten „Auto-Scan paths“ in der Kallubi Wallet. Für RockWallet zusätzlich „Scan HD“. Du musst keinen Pfad eintippen.',
      deepSum: 'Nicht alles gefunden? Was als Nächstes prüfen',
      deep1: 'Prüfe jedes Wort, Schreibweise und Reihenfolge. Behalte deinen alten Zugang und jedes Backup; lösche nichts. Breitere Suchoptionen einer späteren Wallet-Version stehen hier nicht, weil sie nicht Teil des aktuell veröffentlichten Downloads sind. Unterstützte Scans decken nicht jeden möglichen Wallet-Pfad ab. Fehlende Wörter lassen sich nicht durch Scannen wiederherstellen.',
      deep2: 'Gut zu wissen: ',
      condWords: 'Meine Wiederherstellungswörter', condWordsSub: 'Meist 12 oder 24 Wörter, oft Seed Phrase genannt',
      condApp: 'Meine alte App kann noch BSV senden', condAppSub: 'Sende deine Coins an eine neue Kallubi-Adresse',
      condWif: 'Ein privater Schlüssel oder Paper Wallet', condWifSub: 'Ein privater Schlüssel (WIF) stellt eine Adresse wieder her',
      condBackup: 'Eine verschlüsselte Kallubi-Backup-Datei', condBackupSub: 'Ich habe die Backup-Datei und ihr Passwort',
      condNothing: 'Ich bin unsicher / habe keinen nutzbaren Zugang', condNothingSub: 'Nur öffentliche Adresse, kein Backup oder Wallet-/Seed-Typ unklar',
      labWords: 'Wiederherstellungswörter', labApp: 'Alte App kann noch senden', labWif: 'Privater Schlüssel / Paper Wallet',
      labBackup: 'Verschlüsseltes Kallubi-Backup', labNothing: 'Nur öffentliche Adresse',
      hcQ: 'Welche HandCash-Version hast du genutzt?', elQ: 'Welche Art Wiederherstellungswörter hast du?',
      hcR1: 'HandCash 1.x / Wiederherstellungswörter', hcR1s: 'Die App gab mir Wiederherstellungswörter',
      hcR2: 'HandCash 2.0 / Paymail', hcR2s: 'Keine exportierbaren Wiederherstellungswörter',
      elR1: 'BIP39-Seed oder BIP39-importierter Seed', elR1s: 'In der Kallubi Wallet wiederherstellen und Auto-Scan paths nutzen',
      elR2: 'ElectrumSV-„Standard“-Seed', elR2s: 'Eine Electrum-eigene Phrase, kein BIP39',
      install0: 'Kallubi Wallet auf deinem eigenen Gerät installieren',
      install1: 'Nutze nur die offiziellen Download-Links auf dieser Seite.',
      titleDoc: 'BSV-Wallet Recovery Guide · RockWallet, Centbee, HandCash, ElectrumSV, RelayX · Kallubi',
      titleRock: 'RockWallet-Wiederherstellung · Deine BSV gehören dir · Kallubi',
      descDoc: 'Kostenloser Schritt-für-Schritt-Guide zurück zu deinen Bitcoin-SV-Coins aus RockWallet, Centbee, HandCash 1.x, ElectrumSV, RelayX und anderen Wallets. Nur Orientierung: diese Seite fragt nie nach Wiederherstellungswörtern oder Schlüsseln.',
      descRock: 'RockWallet schließt? Deine BSV gehören weiterhin dir. Kallubi-Guide mit den nächsten Schritten für RockWallet. Nur Orientierung: keine Wiederherstellungswörter oder Schlüssel auf dieser Seite.'
      ,
      wallets: {
        rock: { name: 'RockWallet', tag: 'BSV-Wallet', path: "m/0'/0/0",
          extra: 'Nutze Auto-Scan paths und Scan HD in der Kallubi Wallet. Vergleiche gefundene Adressen mit eigenen Notizen. Alten Zugang und Backups behalten; nichts löschen.',
          note: 'Kallubi-Guide für RockWallet. Stelle mit deinen Wiederherstellungswörtern nur in der Wallet-App wieder her, nutze die unterstützten Scans und vergleiche Adressen selbst. Keine Garantie, jede Wallet wiederherzustellen.' },
        centbee: { name: 'Centbee', tag: 'Extra-Wort nötig', path: "m/44'/0/0/0",
          extra: 'Bei Centbee ist deine vierstellige PIN das Extra-Wort. Gib sie nur im Feld „Extra word / PIN“ in der Kallubi Wallet auf deinem Gerät ein, nie auf einer Website.',
          note: 'Starte mit Auto-Scan paths und vergleiche Adressen mit eigenen Notizen. Alten Zugang und Backups behalten; nichts löschen. Keine Garantie, jede Wallet wiederherzustellen.' },
        electrum: { name: 'ElectrumSV', tag: 'Seed-Typ ist wichtig', path: 'BIP39 nutzen oder von einem Standard-Seed transferieren',
          extra: 'Bei einem BIP39-Seed: in der Kallubi Wallet wiederherstellen und Auto-Scan paths nutzen. Bei einem ElectrumSV-„Standard“-Seed: in ElectrumSV öffnen und an eine neue Kallubi-Adresse senden.',
          note: 'Ein ElectrumSV-„Standard“-Seed ist kein BIP39. Wähle in Schritt 2 die passende Option. Alten Zugang und Backups behalten; nichts löschen.' },
        handcash: { name: 'HandCash', tag: 'Version 1.x', path: "m/0'/0/0",
          extra: 'Für HandCash 1.x mit Wiederherstellungswörtern: in der Kallubi Wallet wiederherstellen und Auto-Scan paths nutzen. Gefundene Adressen mit eigenen Notizen vergleichen.',
          note: 'Dieser Weg gilt für HandCash 1.x mit Wiederherstellungswörtern. HandCash 2.0 / Paymail hat keine exportierbaren Wiederherstellungswörter — dann per Transfer. Alten Zugang und Backups behalten; nichts löschen.' },
        relayx: { name: 'RelayX', tag: 'Orientierungsweg', path: "m/44'/236'/0'/0/0",
          extra: 'Den Pfad oben nur zur Orientierung nutzen. Mit Wiederherstellungswörtern wiederherstellen, Auto-Scan paths ausführen und Adressen selbst abgleichen.',
          note: 'Starte mit Auto-Scan paths. Alten Zugang und Backups behalten; nichts löschen. Keine Garantie, jede Wallet wiederherzustellen.' },
        other: { name: 'Andere Wallet', tag: 'Unterstützte Pfade suchen', path: 'Auto-Scan paths (unterstützte Typen)',
          extra: 'Nutze Auto-Scan paths für Typen, die die Kallubi Wallet unterstützt. Vergleiche Ergebnisse mit alten Adressen; ein leerer Scan beweist nicht, dass jede mögliche Adresse leer ist.',
          note: 'Kopiere keinen Pfad aus einer anderen alten Wallet, außer du weißt, dass er stimmt. Alten Zugang und Backups behalten; nichts löschen.' }
      }
    }
  };

  var ICONS = { rock: 'R', centbee: '◉', electrum: 'ϟ', handcash: '$', relayx: '↗', other: '+' };
  var COND_IDS = ['words', 'app', 'wif', 'backup', 'nothing'];
  var COND_ICON = { words: '▤', app: '▣', wif: '⌁', backup: '▥', nothing: '?' };
  var DL = '#rcDownload';

  function t(key) {
    var pack = I18N[lang] || I18N.en;
    return pack[key] != null ? pack[key] : (I18N.en[key] != null ? I18N.en[key] : key);
  }
  function tw(id) {
    var pack = I18N[lang] || I18N.en;
    return (pack.wallets && pack.wallets[id]) || I18N.en.wallets[id];
  }
  function fill(tpl, map) {
    return String(tpl).replace(/\{(\w+)\}/g, function (_, k) { return map[k] != null ? map[k] : ''; });
  }

  var lang = 'en';
  var q0 = new URLSearchParams(location.search);
  if (q0.get('lang') === 'de' || q0.get('lang') === 'en') lang = q0.get('lang');
  else {
    try {
      var stored = localStorage.getItem('kscan-lang');
      if (stored === 'de' || stored === 'en') lang = stored;
    } catch (e) {}
  }

  var answerCache=Object.create(null);
  function readState() {
    var p = new URLSearchParams(location.search), w = p.get('wallet');
    var valid = Object.prototype.hasOwnProperty.call(I18N.en.wallets, w);
    var wallet = valid ? w : (IS_ROCK_ALIAS && !w ? 'rock' : null);
    var condition = COND_IDS.indexOf(p.get('condition')) >= 0 ? p.get('condition') : null;
    var route = ['words','standard','unsure'].includes(p.get('route')) ? p.get('route') : null;
    var step = ['1','2','3'].includes(p.get('step')) ? Number(p.get('step')) : (IS_ROCK_ALIAS ? 2 : 1);
    if(wallet&&!p.has('condition')&&answerCache[wallet]){condition=answerCache[wallet].condition;route=answerCache[wallet].route}
    if(!['handcash','electrum'].includes(wallet))route=null;
    if(route==='unsure')condition='nothing';
    if (!wallet) step = 1;
    if (step === 3 && !condition) step = 2;
    if (step === 3 && condition === 'words' && ['handcash','electrum'].includes(wallet) && !route) step = 2;
    if (wallet === 'handcash' && route === 'standard' && condition === 'words') {condition=null;step=2;}
    return {wallet:wallet,condition:condition,route:route,step:step};
  }
  var st = readState();

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'onclick') n.addEventListener('click', attrs[k]);
      else n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function special() { return st.wallet === 'handcash' || st.wallet === 'electrum'; }

  function stateParams() {
    var p = new URLSearchParams(); p.set('lang',lang);if(location.protocol==='file:'){var theme=new URLSearchParams(location.search).get('theme');if(theme==='light'||theme==='dark')p.set('theme',theme)}
    if (st.wallet) p.set('wallet',st.wallet);
    if (st.step>1) p.set('step',String(st.step));
    if (st.condition) p.set('condition',st.condition);
    if (st.route) p.set('route',st.route);
    return p;
  }
  function statePath(){return location.protocol==='file:'?location.pathname:BASE_PATH;}
  function shareUrl() {
    var u = new URL(location.href); u.search=stateParams().toString();u.hash='';return u.href;
  }
  function syncUrl(mode, from) {
    var u = new URL(location.href);u.pathname=statePath();u.search=stateParams().toString();u.hash='';
    var state={kallubiGuide:true,step:st.step};if(from)state.guideFrom=from;
    try { if(mode==='push')history.pushState(state,'',u.href);else history.replaceState(Object.assign({},history.state||{},state),'',u.href); } catch(e){}
  }

  function applyStaticI18n() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i]').forEach(function (n) {
      var k = n.getAttribute('data-i');
      if (!k) return;
      n.textContent = t(k);
    });
    var guide = document.getElementById('rcDlGuide');
    if (guide) {
      while (guide.firstChild) guide.removeChild(guide.firstChild);
      guide.appendChild(document.createTextNode(t('dlGuide') + ' '));
      var sm = document.createElement('small');
      sm.textContent = 'PDF · German + English';
      guide.appendChild(sm);
    }
    var enBtn = document.getElementById('rcLangEn');
    var deBtn = document.getElementById('rcLangDe');
    if (enBtn) { enBtn.setAttribute('aria-pressed', String(lang === 'en')); enBtn.classList.toggle('sel', lang === 'en'); }
    if (deBtn) { deBtn.setAttribute('aria-pressed', String(lang === 'de')); deBtn.classList.toggle('sel', lang === 'de'); }
    var nav = document.getElementById('rcNavGuide');
    if (nav) nav.setAttribute('href', BASE_PATH);

    var rockMode = IS_ROCK_ALIAS || (st.wallet === 'rock' && st.step === 1 && location.pathname.indexOf('rockwallet') >= 0);
    rockMode = IS_ROCK_ALIAS;
    var h = document.getElementById('rcHeroH');
    var eye = document.getElementById('rcEyebrow');
    var lead = document.getElementById('rcLead');
    if (rockMode) {
      if (eye) eye.textContent = t('rockEyebrow');
      if (h) { while (h.firstChild) h.removeChild(h.firstChild); h.appendChild(document.createTextNode(t('rockH1a'))); h.appendChild(document.createElement('br')); var sp = document.createElement('span'); sp.textContent = t('rockH1b'); h.appendChild(sp); }
      if (lead) lead.textContent = t('rockLead');
    } else {
      if (eye) eye.textContent = t('eyebrow');
      if (h) { while (h.firstChild) h.removeChild(h.firstChild); h.appendChild(document.createTextNode(t('heroH1a'))); h.appendChild(document.createElement('br')); var sp2 = document.createElement('span'); sp2.textContent = t('heroH1b'); h.appendChild(sp2); }
      if (lead) lead.textContent = t('lead');
    }
    var priv = document.getElementById('rcPrivacy');
    if (priv) {
      while (priv.firstChild) priv.removeChild(priv.firstChild);
      var strong = document.createElement('strong'); strong.textContent = t('privacyStrong');
      priv.appendChild(strong); priv.appendChild(document.createTextNode(' ' + t('privacyRest')));
    }

    var title = rockMode ? t('titleRock') : t('titleDoc');
    var desc = rockMode ? t('descRock') : t('descDoc');
    document.title = title;
    var md = document.querySelector('meta[name="description"]');
    if (md) md.setAttribute('content', desc);
    var can = document.querySelector('link[rel="canonical"]');
    if (can) can.setAttribute('href', ORIGIN + BASE_PATH);
    var ogU = document.querySelector('meta[property="og:url"]');
    if (ogU) ogU.setAttribute('content', ORIGIN + BASE_PATH);
    var ogT = document.querySelector('meta[property="og:title"]');
    if (ogT) ogT.setAttribute('content', title);
    var ogD = document.querySelector('meta[property="og:description"]');
    if (ogD) ogD.setAttribute('content', desc);
    document.querySelectorAll('link[rel="alternate"][hreflang]').forEach(function (lnk) {
      var hl = lnk.getAttribute('hreflang');
      if (hl === 'de') lnk.setAttribute('href', ORIGIN + BASE_PATH + '?lang=de');
      else if (hl === 'en' || hl === 'x-default') lnk.setAttribute('href', ORIGIN + BASE_PATH + (hl === 'en' ? '?lang=en' : ''));
    });
    var ld = document.getElementById('rcLd');
    if (ld) {
      try {
        var obj = {
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          name: title,
          url: ORIGIN + BASE_PATH,
          inLanguage: ['en', 'de'],
          description: desc,
          isAccessibleForFree: true,
          publisher: { '@type': 'Organization', name: 'Kallubi', url: ORIGIN + '/' }
        };
        ld.textContent = JSON.stringify(obj);
      } catch (e) {}
    }
  }

  function go(step) {
    var old=st.step;st.step=step;render('push',old);var c=document.getElementById('rcCard');c.focus({preventScroll:true});c.scrollIntoView({block:'start',behavior:'instant'});
  }
  function backTo(step){if(history.state&&history.state.kallubiGuide&&history.state.guideFrom===step){history.back()}else{st.step=step;render('replace');document.getElementById('rcCard').focus()}}

  function choice(name, val, cur, icon, title, sub, onPick) {
    var on = val === cur;
    return el('button', { type: 'button', 'class': 'rc-choice' + (on ? ' sel' : ''), 'aria-pressed': String(on), ['data-' + name]: val, onclick: onPick },
      [el('span', { 'class': 'rc-ico', 'aria-hidden': 'true', text: icon }), el('span', { 'class': 'rc-ct' }, [el('b', { text: title }), el('small', { text: sub })]), el('span', { 'class': 'rc-radio', 'aria-hidden': 'true' })]);
  }
  function nav(backTxt, backFn, nextTxt, nextFn, nextId) {
    return el('div', { 'class': 'rc-actions' }, [
      backFn ? el('button', { type: 'button', 'class': 'rc-btn rc-btn-ghost', id: 'rcBack', text: backTxt, onclick: backFn }) : null,
      el('button', { type: 'button', 'class': 'rc-btn', id: nextId, text: nextTxt, onclick: nextFn })]);
  }

  function picker() {
    var grid = el('div', { 'class': 'rc-wallets', role: 'group', 'aria-labelledby': 'rcH' });
    Object.keys(I18N.en.wallets).forEach(function (id) {
      var w = tw(id), on = st.wallet === id;
      grid.appendChild(el('button', { type: 'button', 'class': 'rc-wallet' + (on ? ' sel' : ''), 'aria-pressed': String(on), 'data-wallet': id,
        onclick: function () { if(IS_ROCK_ALIAS&&id!=='rock'){IS_ROCK_ALIAS=false;BASE_PATH='/recovery'} if(st.wallet!==id){st.wallet=id;st.condition=null;st.route=null;delete answerCache[id]}render(); } },
        [el('span', { 'class': 'rc-ico', 'aria-hidden': 'true', text: ICONS[id] }), el('b', { text: w.name }), el('small', { text: w.tag })]));
    });
    return [el('p', { 'class': 'rc-label', text: fill(t('stepOf'), { n: 1 }) }), el('h2', { id: 'rcH', text: t('pickH') }),
      el('p', { 'class': 'rc-subt', text: t('pickSub') }), grid,
      nav(null, null, t('continue'), function () { if(st.wallet)go(2); }, 'rcNext')];
  }

  function situation() {
    var w=tw(st.wallet), out=[el('p',{'class':'rc-label',text:fill(t('stepOfW'),{n:2,w:w.name})}),el('h2',{id:'rcH',text:t('sitH')}),el('p',{'class':'rc-subt',text:t('sitSub')})];
    function versionChoice(title,options){var group=el('div',{'class':'rc-choices',role:'group','aria-labelledby':'rcSubQ'});options.forEach(function(r){group.appendChild(choice('route',r[0],st.route,r[1],r[2],r[3],function(){st.route=r[0];if(st.wallet==='handcash')st.condition=null;if(r[0]==='unsure')st.condition='nothing';render()}))});return el('div',{'class':'rc-subq'},[el('p',{'class':'rc-label',id:'rcSubQ',text:title}),group]);}
    if(st.wallet==='handcash'){
      out.push(versionChoice(t('hcQ'),[['words','1',t('hcR1'),t('hcR1s')],['standard','2',t('hcR2'),t('hcR2s')],['unsure','?',lang==='de'?'Ich weiß es nicht':'I’m not sure',lang==='de'?'Erst den alten Zugang klären, nicht blind importieren':'Identify old access first; do not import blindly']]));
    }
    var labels=[['app',t('condApp'),t('condAppSub')],['words',t('condWords'),t('condWordsSub')],['wif',t('condWif'),t('condWifSub')],['backup',t('condBackup'),t('condBackupSub')],['nothing',lang==='de'?'Ich bin unsicher / habe keinen nutzbaren Zugang':'I’m unsure / I have no usable access',lang==='de'?'Nur öffentliche Adresse, kein Backup oder Wallet-/Seed-Typ unklar':'Only a public address, no backup, or an unknown wallet or seed type']];
    if(st.wallet==='handcash'&&st.route!=='words')labels=labels.filter(c=>['app','nothing'].includes(c[0]));
    var list=el('div',{'class':'rc-choices',role:'group','aria-labelledby':'rcH'});labels.forEach(function(c){list.appendChild(choice('condition',c[0],st.condition,COND_ICON[c[0]],c[1],c[2],function(){st.condition=c[0];if(st.wallet!=='handcash'&&c[0]!=='words')st.route=null;render()}))});out.push(list);
    if(st.wallet==='electrum'&&st.condition==='words')out.push(versionChoice(t('elQ'),[['words','1',t('elR1'),t('elR1s')],['standard','2',t('elR2'),t('elR2s')],['unsure','?',lang==='de'?'Ich weiß es nicht':'I’m not sure',lang==='de'?'Erst den Seed-Typ sicher klären':'Identify the seed type safely first']]));
    out.push(nav(t('changeWallet'),function(){backTo(1)},t('showPlan'),function(){if(canPlan())go(3)},'rcShow'));return out;
  }
  function canPlan(){return !!st.condition&&(!(st.condition==='words'&&special())||!!st.route);}

  function transferPlan(w) {
    var p = { title: lang === 'de' ? ('Von ' + w.name + ' zu Kallubi wechseln') : ('Move from ' + w.name + ' to Kallubi'),
      path: lang === 'de' ? 'Neue Wallet anlegen, dann kleinen Test senden' : 'Create a new wallet, then test a small transfer',
      note: lang === 'de'
        ? 'Nutze diesen Weg nur, wenn deine alte App noch BSV an eine normale BSV-Adresse senden kann. Überweisungen sind endgültig und kosten eine kleine Netzwerkgebühr.'
        : 'Only use this route if your old app can still send BSV to an ordinary BSV address. Transfers cannot be undone and include a small network fee.',
      steps: [[t('install0'), t('install1')],
        [lang === 'de' ? 'Neue Wallet anlegen und sichern' : 'Create and secure a new wallet',
          lang === 'de' ? 'Wähle „Ich bin neu“, schreibe die neuen Wiederherstellungswörter offline auf Papier und schütze die Wallet mit einem Passwort.' : 'Choose “I’m new”, write down the new recovery words on paper, offline, and protect the wallet with a password.'],
        [lang === 'de' ? 'Kallubi-Empfangsadresse kopieren' : 'Copy your Kallubi receive address',
          lang === 'de' ? 'Öffne den Empfangsbildschirm für eine normale BSV-Adresse. Lass das niemand anderes für dich machen.' : 'Open the receive screen to get an ordinary BSV address. Never let someone else do this for you.'],
        [lang === 'de' ? 'Kleinen Testbetrag senden' : 'Send a small test amount',
          lang === 'de' ? 'Sende aus der alten App einen kleinen BSV-Betrag an die neue Kallubi-Adresse.' : 'From your old app, send a small amount of BSV to the new Kallubi address.'],
        [lang === 'de' ? 'Bestätigen, dann den Rest senden' : 'Confirm, then move the rest',
          lang === 'de' ? 'Warte, bis die Testzahlung in Kallubi erscheint. Erst dann den Rest aus der alten App senden.' : 'Wait until the test payment appears in Kallubi. Only then send the remaining balance from the old app.']],
      tour: [
        [lang === 'de' ? 'Neue Kallubi-Wallet sichern' : 'Secure a new Kallubi wallet', lang === 'de' ? 'Offline aufschreiben, Passwort setzen.' : 'Write words offline, set a password.'],
        [lang === 'de' ? 'Kleine Testzahlung' : 'Small test transfer', lang === 'de' ? 'Aus der alten App an deine Kallubi-Adresse.' : 'From the old app to your Kallubi address.'],
        [lang === 'de' ? 'Rest erst danach' : 'Move the rest after', lang === 'de' ? 'Erst wenn der Test sichtbar ist.' : 'Only after the test is visible.']]
    };
    if (st.condition === 'words' && st.route === 'standard') {
      p.title = lang === 'de' ? 'Coins mit kleinem Test transferieren' : 'Move your coins with a small test transfer';
      p.steps.unshift(st.wallet === 'handcash'
        ? [lang === 'de' ? 'HandCash-2.0-Konto öffnen' : 'Open your HandCash 2.0 account',
            lang === 'de' ? 'HandCash 2.0 / Paymail hat keine exportierbaren Wiederherstellungswörter. Kallubi kann es nicht importieren. Nutze deinen HandCash-Zugang zum Senden.' : 'HandCash 2.0 / Paymail has no exportable recovery words, so Kallubi cannot import it. Use your existing HandCash access to send the coins.']
        : [lang === 'de' ? 'Standard-Seed in ElectrumSV öffnen' : 'Open your Standard seed in ElectrumSV',
            lang === 'de' ? 'Ein ElectrumSV-„Standard“-Seed ist kein BIP39. Öffne ihn in der offiziellen ElectrumSV-App und sende von dort an deine neue Kallubi-Adresse.' : 'An ElectrumSV “Standard” seed is not a BIP39 phrase. Open it in the official ElectrumSV app, then send from there to your new Kallubi address.']);
    }
    return p;
  }

  function plan() {
    var w = tw(st.wallet), c = st.condition;
    if (c === 'app' || (c === 'words' && st.route === 'standard')) return transferPlan(w);
    if (c === 'nothing') return {
      title: lang === 'de' ? 'Schauen, was noch gerettet werden kann' : 'Let’s see what can still be recovered',
      path: lang === 'de' ? 'Eine Adresse allein stellt keine Wallet wieder her' : 'An address alone cannot restore a wallet',
      note: lang === 'de'
        ? 'Eine öffentliche Adresse oder Transaktions-ID stellt keine Wallet wieder her. Du brauchst Wiederherstellungswörter, einen privaten Schlüssel oder ein verschlüsseltes Backup. Kallubi kann fehlende Wörter nicht raten und kein vergessenes Passwort neu bauen.'
        : 'A public address or transaction ID cannot restore a wallet. You need recovery words, a private key or an encrypted backup. Kallubi cannot guess missing words or rebuild a forgotten password.',
      steps: [
        [lang === 'de' ? 'Alte Backups suchen' : 'Look for old backups', lang === 'de' ? 'Passwortmanager, alte Handys und Computer sowie Notizen auf Wörter, privaten Schlüssel oder Kallubi-Backup prüfen.' : 'Check your password manager, old phones and computers, and personal notes for recovery words, a private key or a Kallubi backup file.'],
        [lang === 'de' ? 'Altes Gerät nicht zurücksetzen' : 'Do not reset your old device', lang === 'de' ? 'Wenn die alte Wallet noch installiert ist, diesen Zugang behalten. Nicht mit einer neuen Wallet überschreiben.' : 'If the old wallet is still installed, keep that access. Do not overwrite it with a new wallet.'],
        [lang === 'de' ? 'Saldo im Explorer prüfen' : 'Check your balance in the Explorer', lang === 'de' ? 'Öffentliche Adresse im Kallubi Explorer einfügen. Niemals Wiederherstellungswörter oder private Schlüssel teilen.' : 'You can paste your public address into the Kallubi Explorer to see its balance. Never share recovery words or private keys.']],
      explorer: true,
      tour: [
        [lang === 'de' ? 'Backups suchen' : 'Search backups', lang === 'de' ? 'Wörter, Schlüssel oder Datei finden.' : 'Find words, a key or a file.'],
        [lang === 'de' ? 'Alten Zugang behalten' : 'Keep old access', lang === 'de' ? 'Gerät nicht zurücksetzen.' : 'Do not reset the device.'],
        [lang === 'de' ? 'Nur öffentlich prüfen' : 'Check publicly only', lang === 'de' ? 'Adresse im Explorer, keine Geheimnisse.' : 'Address in Explorer, no secrets.']]
    };
    if (c === 'wif') return {
      title: lang === 'de' ? 'Privaten Schlüssel oder Paper Wallet wiederherstellen' : 'Restore a private key or paper wallet',
      path: lang === 'de' ? 'Ein privater Schlüssel stellt eine Adresse wieder her' : 'One private key restores one address',
      note: lang === 'de' ? 'Dein privater Schlüssel steuert deine Coins. Niemals in Website, Chat oder Support einfügen.' : 'Your private key controls your coins. Never paste it into a website, a chat or a support message.',
      steps: [[t('install0'), t('install1')],
        [lang === 'de' ? '„Ich habe einen privaten Schlüssel“ wählen' : 'Choose “I have a private key”',
          lang === 'de' ? 'Privaten Schlüssel (WIF) nur in der Wallet-App eingeben. Das stellt eine einzelne Adresse wieder her, keine volle Wallet mit vielen Adressen.' : 'Enter your private key (WIF) only in the wallet app. This restores a single address, not a full wallet with many addresses.'],
        [lang === 'de' ? 'Lokales Passwort setzen' : 'Set your local password',
          lang === 'de' ? 'Wallet auf dem Gerät sichern. Adresse und öffentlichen Verlauf prüfen, bevor du sie nutzt.' : 'Secure the wallet on your device. Check the address and its public history before you use it.'],
        [lang === 'de' ? 'Weitere Schlüssel prüfen' : 'Look for other keys',
          lang === 'de' ? 'Ein Paper Wallet kann mehrere Schlüssel haben. Für jede weitere Adresse wiederholen.' : 'A paper wallet may come with more than one key. Repeat these steps for every other address you own.']],
      tour: [
        [lang === 'de' ? 'Wallet installieren' : 'Install the wallet', t('install1')],
        [lang === 'de' ? 'WIF nur in der App' : 'WIF only in the app', lang === 'de' ? 'Nie auf einer Website.' : 'Never on a website.'],
        [lang === 'de' ? 'Adresse prüfen' : 'Check the address', lang === 'de' ? 'Öffentliche Historie vergleichen.' : 'Compare the public history.']]
    };
    if (c === 'backup') return {
      title: lang === 'de' ? 'Verschlüsseltes Kallubi-Backup öffnen' : 'Open your encrypted Kallubi backup',
      path: lang === 'de' ? 'Backup-Datei + Backup-Passwort' : 'Backup file + your backup password',
      note: lang === 'de' ? 'Verschlüsselte Datei sicher aufbewahren. Nie auf eine Website hochladen oder an Support senden.' : 'Keep your encrypted file somewhere safe. Never upload it to a website or send it to support.',
      steps: [[t('install0'), t('install1')],
        [lang === 'de' ? 'Wallet benennen und Passwort eingeben' : 'Name your wallet and enter your password',
          lang === 'de' ? '„Verschlüsselte Backup-Datei importieren“ starten, Namen wählen und Backup-Passwort eingeben.' : 'Start “Import encrypted backup file”, choose a wallet name and enter the password of your backup.'],
        [lang === 'de' ? '„Datei wählen & importieren“' : 'Choose “Choose file & import”',
          lang === 'de' ? 'Backup-Datei wählen. Kallubi entschlüsselt und prüft lokal. Der neue Name gilt erst nach erfolgreichem Import.' : 'Select the backup file. Kallubi decrypts and checks it on your device. The new name is used only after a successful import.'],
        [lang === 'de' ? 'Wiederherstellungswörter sichern' : 'Keep your recovery words backed up',
          lang === 'de' ? 'Falls die Wörter noch nicht separat gesichert sind, danach sicher notieren.' : 'If you have not saved the recovery words separately, back them up safely after restoring.']],
      tour: [
        [lang === 'de' ? 'Wallet installieren' : 'Install the wallet', t('install1')],
        [lang === 'de' ? 'Backup lokal importieren' : 'Import the backup locally', lang === 'de' ? 'Datei und Passwort nur in der App.' : 'File and password only in the app.'],
        [lang === 'de' ? 'Wörter sichern' : 'Back up the words', lang === 'de' ? 'Offline und getrennt vom Gerät.' : 'Offline and apart from the device.']]
    };
    return {
      title: lang === 'de'
        ? (st.wallet === 'other' ? 'Dein Weg von einer anderen Wallet zu Kallubi' : ('Dein Weg von ' + w.name + ' zu Kallubi'))
        : (st.wallet === 'other' ? 'Your path from another wallet to Kallubi' : ('Your path from ' + w.name + ' to Kallubi')),
      path: w.path, isPath: /^m\//.test(w.path),
      note: w.note + (lang === 'de' ? ' Dieselben Wörter in zwei Apps geben beiden Apps Kontrolle über dieselben Coins.' : ' Restoring the same words in two apps gives both apps control over the same coins.'),
      steps: [
        [t('install0'), lang === 'de'
          ? 'Nutze nur die offiziellen Download-Links auf dieser Seite. Deine Wiederherstellungswörter verlassen die App nie. Die Suche prüft nur öffentliche Adressen auf der BSV-Blockchain (über eine öffentliche BSV-Block-Explorer-API) und sendet keine Zahlung.'
          : 'Use only the official download links on this page. Your recovery words never leave the app. The search only looks up public addresses on the BSV blockchain (via a public BSV block explorer API) and never sends a payment.'],
        [lang === 'de' ? 'Wallet-Wiederherstellung wählen' : 'Choose the wallet recovery screen',
          (function () {
            if (st.wallet === 'centbee') {
              return lang === 'de'
                ? 'Suche „Ich habe schon eine Wallet“ oder „Bestehende Wallet wiederherstellen“. Gib die Wörter nur in der Kallubi Wallet ein. Bei Centbee ist die vierstellige PIN das Extra-Wort — nur im Feld „Extra word / PIN“ in der App, nie auf einer Website.'
                : 'Look for “I already have a wallet” or “Restore existing wallet”. Enter your recovery words only in the Kallubi Wallet. For Centbee, the four-digit PIN is the extra word — only in the “Extra word / PIN” field in the app, never on a website.';
            }
            return lang === 'de'
              ? 'Suche „Ich habe schon eine Wallet“ oder „Bestehende Wallet wiederherstellen“. Gib die Wiederherstellungswörter nur in der Kallubi Wallet ein, nie auf einer Website.'
              : 'Look for “I already have a wallet” or “Restore existing wallet”. Enter your recovery words only in the Kallubi Wallet, never on a website.';
          })()],
        [lang === 'de' ? 'Unterstützte Pfade scannen' : 'Scan supported paths',
          lang === 'de'
            ? (st.wallet === 'rock'
              ? 'Wähle „Auto-Scan paths“ und zusätzlich „Scan HD“. Diese Prüfungen brauchen eine öffentliche Adressabfrage; sie senden keine Zahlung und garantieren keine vollständige Pfad-Abdeckung.'
              : 'Wähle „Auto-Scan paths“. Diese Prüfung braucht eine öffentliche Adressabfrage; sie sendet keine Zahlung und garantiert keine vollständige Pfad-Abdeckung.')
            : (st.wallet === 'rock'
              ? 'Choose “Auto-Scan paths” and also “Scan HD”. These checks need a public address lookup; they do not send a payment and do not guarantee full path coverage.'
              : 'Choose “Auto-Scan paths”. This check needs a public address lookup; it does not send a payment and does not guarantee full path coverage.')],
        [lang === 'de' ? 'Vergleichen, dann wiederherstellen' : 'Compare, then restore',
          lang === 'de'
            ? 'Vergleiche angezeigte Adressen mit Adressen aus der alten App oder Notizen. Erst dann die Wiederherstellung abschließen und die Wallet sichern. Alten Zugang und jedes Backup behalten — nichts löschen.'
            : 'Compare any displayed addresses with addresses from your old app or notes. Only then complete the restore and secure the resulting wallet. Keep old access and every backup — do not delete them.']],
      deep: true,
      tour: [
        [lang === 'de' ? 'Offizielle Wallet laden' : 'Download the official wallet', lang === 'de' ? 'SHA-256 prüfen, lokal installieren.' : 'Check SHA-256, install locally.'],
        [lang === 'de' ? 'Wörter nur in der App' : 'Words only in the app', lang === 'de' ? 'Nie auf dieser Website.' : 'Never on this website.'],
        [st.wallet === 'rock'
          ? (lang === 'de' ? 'Auto-Scan + Scan HD' : 'Auto-Scan paths + Scan HD')
          : (lang === 'de' ? 'Auto-Scan paths' : 'Auto-Scan paths'),
          lang === 'de' ? 'Adressen vergleichen, dann sichern.' : 'Compare addresses, then secure.']]
    };
  }

  function copyShare(btn) {
    var url = shareUrl();
    function fallback() {
      var box = document.getElementById('rcShareBox');
      if (!box) {
        box = el('p', { id: 'rcShareBox', 'class': 'rc-share-box', role: 'status' });
        btn.parentNode.appendChild(box);
      }
      while (box.firstChild) box.removeChild(box.firstChild);
      box.appendChild(document.createTextNode(t('shareFail') + ' '));
      var code = el('code', { text: url });
      box.appendChild(code);
      try {
        var range = document.createRange(); range.selectNodeContents(code);
        var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
      } catch (e) {}
      btn.textContent = t('shareFail');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () {
        btn.textContent = t('shareOk');
        var box = document.getElementById('rcShareBox');
        if (box && box.parentNode) box.parentNode.removeChild(box);
        setTimeout(function () { btn.textContent = t('share'); }, 1600);
      }).catch(fallback);
    } else fallback();
  }

  function result() {
    var r = plan(), w = tw(st.wallet);
    var labelMap = { words: t('labWords'), app: t('labApp'), wif: t('labWif'), backup: t('labBackup'), nothing: t('labNothing') };
    var label = labelMap[st.condition];
    var steps = el('ol', { 'class': 'rc-steps' });
    r.steps.forEach(function(s,i){var li=el('li',null,[el('b',{text:s[0]}),el('p',{text:s[1]})]);if(i===0&&!r.explorer){li.appendChild(el('a',{'class':'rc-btn',href:DL,id:'rcCta',text:t('ctaDl')}));li.appendChild(document.createTextNode(' · '));li.appendChild(el('a',{href:'#guideDownloads-hashes',text:lang==='de'?'Download prüfen':'Verify download'}))}steps.appendChild(li)});
    var pathBox = el('div', { 'class': 'rc-path' }, [el('small', { text: t('pathLabel') }), el(r.isPath ? 'code' : 'strong', { text: r.path }),
      r.isPath ? el('p', { text: t('pathHint') }) : null]);
    var out = [el('p', { 'class': 'rc-label', text: fill(t('stepOfW'), { n: 3, w: w.name }) + ' · ' + label }), el('h1', { id: 'rcH', text: r.title }), steps,
      el('p', { 'class': 'rc-note', role: 'note', text: r.note })];
    if(r.isPath)out.push(el('details',{'class':'rc-deep'},[el('summary',{text:lang==='de'?'Technische Details · optional':'Technical details · optional'}),pathBox]));
    if (r.deep) out.push(el('details', { 'class': 'rc-deep' }, [el('summary', { text: t('deepSum') }),
      el('p', { text: t('deep1') }),
      el('p', { text: t('deep2') + w.extra })]));
    var shareBtn = el('button', { type: 'button', 'class': 'rc-btn rc-btn-ghost', id: 'rcShare', text: t('share'), onclick: function () { copyShare(shareBtn); } });
    out.push(el('div', { 'class': 'rc-cta' }, [
      r.explorer ? el('a', { 'class': 'rc-btn', href: location.protocol==='file:'?'index.html':'/', text: t('ctaEx') }) : null,
      shareBtn
    ]));
    out.push(nav(t('changeAnswers'), function () { backTo(2); }, t('startOver'), function () { answerCache=Object.create(null);st={wallet:IS_ROCK_ALIAS?'rock':null,condition:null,route:null,step:IS_ROCK_ALIAS?2:1};render('push');document.getElementById('rcCard').focus(); }, 'rcRestart'));
    return { nodes: out, plan: r };
  }

  function render(mode,from) {
    if(st.wallet&&st.condition)answerCache[st.wallet]={condition:st.condition,route:st.route};
    var active=document.activeElement, focusType=null, focusValue=null;['wallet','condition','route'].forEach(function(k){if(active&&active.hasAttribute('data-'+k)){focusType=k;focusValue=active.getAttribute('data-'+k)}});
    applyStaticI18n();document.getElementById('rcHero').classList.toggle('rc-hero-plan',st.step===3);
    var card = document.getElementById('rcCard');
    while (card.firstChild) card.removeChild(card.firstChild);
    var planRef = null;
    if (st.step === 1) picker().forEach(function (n) { if (n) card.appendChild(n); });
    else if (st.step === 2) situation().forEach(function (n) { if (n) card.appendChild(n); });
    else {
      var res = result();
      planRef = res.plan;
      res.nodes.forEach(function (n) { if (n) card.appendChild(n); });
    }

    var items = document.querySelectorAll('#rcProgress li');
    for (var i = 0; i < items.length; i++) {
      var n = i + 1;
      items[i].className = n < st.step ? 'done' : n === st.step ? 'active' : '';
      items[i].querySelector('b').textContent = n < st.step ? '✓' : String(n);
      if (n === st.step) items[i].setAttribute('aria-current', 'step'); else items[i].removeAttribute('aria-current');
    }
    syncUrl(mode||'replace',from);
    var next=document.getElementById('rcNext');if(next)next.disabled=!st.wallet;
    var restart=document.getElementById('rcRestart');if(restart)restart.classList.add('rc-btn-ghost');
    var show=document.getElementById('rcShow');if(show)show.disabled=!canPlan();
    if(focusType){var restore=document.querySelector('[data-'+focusType+'="'+focusValue+'"]');if(restore)restore.focus({preventScroll:true})}
    if(window.KallubiWalletUI)window.KallubiWalletUI.render(lang);
    var known=document.getElementById('rcKnown');if(!known){known=el('p',{'class':'ks-known',id:'rcKnown'});document.getElementById('rcHero').appendChild(known)}
    known.replaceChildren();if(st.wallet){known.appendChild(document.createTextNode(tw(st.wallet).name+' · '));var change=el('button',{type:'button',text:st.step===3?(lang==='de'?'Angaben ändern':'Change answers'):(lang==='de'?'Wallet ändern':'Change wallet'),onclick:function(){if(st.step===3)backTo(2);else go(1)}});known.appendChild(change)}

  }

  function setLang(next) {
    if (next !== 'en' && next !== 'de') return;
    lang = next;
    try { localStorage.setItem('kscan-lang', lang); } catch (e) {}
    render();
  }
  window.KallubiPage={setLanguage:setLang};
  window.addEventListener('popstate',function(){var p=new URLSearchParams(location.search),l=p.get('lang');if(l==='de'||l==='en')lang=l;IS_ROCK_ALIAS=/(?:^|\/)rockwallet-recovery(?:\.html)?\/?$/.test(location.pathname)&&(!p.get('wallet')||p.get('wallet')==='rock');BASE_PATH=IS_ROCK_ALIAS?'/rockwallet-recovery':'/recovery';st=readState();render('replace')});
  var enB = document.getElementById('rcLangEn');
  var deB = document.getElementById('rcLangDe');
  if (enB) enB.addEventListener('click', function () { setLang('en'); });
  if (deB) deB.addEventListener('click', function () { setLang('de'); });

  // expose hashes for tests
  window.__kallubiRecoveryHashes = HASHES;
  function openDownloads(hash){var detail=document.getElementById('rcDownloadsDetails');if(detail)detail.open=true;if(hash==='#guideDownloads-hashes'){var h=document.getElementById('guideDownloads-hashes');if(h)h.open=true}}
  document.addEventListener('click',function(e){var a=e.target.closest('a');if(a&&['#rcDownload','#guideDownloads-hashes'].includes(a.getAttribute('href')))openDownloads(a.getAttribute('href'))});
  render();if(['#rcDownload','#guideDownloads-hashes'].includes(initialHash))openDownloads(initialHash);
})();
