(function(){'use strict';var R=window.KallubiWalletRelease;
function el(t,cl,txt){var e=document.createElement(t);if(cl)e.className=cl;if(txt)e.textContent=txt;return e}
function mb(n){return Math.round(n/1e6)+' MB'}
function F(id){return R.files.filter(function(f){return f.id===id})[0]}
var T={
en:{title:'Kallubi Wallet',lead:'Free, non-custodial wallet for Bitcoin SV (BSV) on Windows, macOS, Linux and Android. Your keys stay on your device.',start:'Start with a small amount. Write your recovery words on paper and test a restore before you trust the wallet with more. Kallubi never asks for your recovery words, PIN or private key.',
 whatsNew:'What’s new in 1.0.5: Savings Vault (Timelock, an app-level lock inside the wallet, not an on-chain lock), 12 languages (selectable on the start screen and in Settings), improved recovery & sync, security hardening, and a streamlined UI.',
 updateNote:'Updating from 1.0.4: Existing installations on Desktop and Android can be updated directly in place to 1.0.5 without recreating your wallet — your wallet data stays intact (a written seed backup is still recommended).',
 win:'Windows',winHint:'Double-click the installer. SmartScreen may warn (no paid certificate yet): check the SHA-256 first, then More info → Run anyway.',
 linux:'Linux',linuxHint:'Double-click the .deb file and choose Install. No terminal needed. The AppImage runs on other Linux systems.',
 mac:'macOS',macHint:'Double-click the .zip and drag Kallubi into Applications. Not notarized by Apple yet: the first time, right-click → Open.',
 android:'Android',androidHint:'Download with Google Chrome (works reliably). Allow “Install unknown apps” once. If Play Protect warns, check the SHA-256 first.',
 ctaWin:'Download for Windows',ctaLinux:'Download for Linux (.deb)',ctaMac:'Download for macOS (Apple Silicon)',ctaAndroid:'Download for Android (.apk)',
 other:'Other version: ',altWin:'Portable (.exe, ',altLinux:'AppImage (',altMac:'Intel Mac (.zip, ',macGuide:'How to open on macOS',
 guide:'Open user guide (PDF · DE/EN)',sums:'SHA256SUMS.txt',src:'Open source (GitHub · Apache-2.0)',verify:'Verify downloads · SHA-256',fpTitle:'Android signing fingerprints',fpApk:'APK signing certificate SHA-256 (Kallubi BSV Wallet, v2/v3 signature): ',fpKey:'Update manifest Ed25519 public key: ',fpKeyFp:'SHA-256 fingerprint of this Ed25519 key: ',fpNote:'The installed app only accepts updates signed with the same APK certificate, and it only accepts an update manifest signed with this Ed25519 key. Check: apksigner verify --print-certs Kallubi-BSV-Wallet-1.0.5-android-arm64.apk',verifyP:'After downloading, compute the SHA-256 of the file on your computer and compare all 64 characters. Windows (PowerShell): Get-FileHash .\\FILENAME -Algorithm SHA256 · macOS: shasum -a 256 FILENAME · Linux: sha256sum FILENAME. The checksum detects a different file; it does not replace checking the download source. Official downloads are published only on kallubi-bsv-explorer.de.',guideName:'User guide PDF',
 note:'Keys stay on your device. Keep old access and backups. Operating systems may warn about apps outside their store.'},
de:{title:'Kallubi Wallet',lead:'Kostenlose Non-Custodial-Wallet für Bitcoin SV (BSV) für Windows, macOS, Linux und Android. Deine Schlüssel bleiben auf deinem Gerät.',start:'Fang mit einem kleinen Betrag an. Schreibe deine Wiederherstellungswörter auf Papier und teste eine Wiederherstellung, bevor du der Wallet mehr anvertraust. Kallubi fragt niemals nach Wiederherstellungswörtern, PIN oder privatem Schlüssel.',
 whatsNew:'Neu in 1.0.5: Spar-Tresor (Timelock, eine Sperre in der App, keine Sperre auf der Blockchain), 12 Sprachen (direkt am Startbildschirm und in den Einstellungen wählbar), verbesserte Wiederherstellung & Synchronisation, Sicherheits-Härtung und aufgeräumte Oberfläche.',
 updateNote:'Update von 1.0.4: Bestehende Installationen auf Desktop und Android können direkt auf 1.0.5 aktualisiert werden, ohne die Wallet neu anzulegen — deine Wallet-Daten bleiben erhalten (ein schriftliches Seed-Backup wird dennoch empfohlen).',
 win:'Windows',winHint:'Installer doppelklicken. SmartScreen kann warnen (noch kein bezahltes Zertifikat): erst die SHA-256 prüfen, dann Weitere Informationen → Trotzdem ausführen.',
 linux:'Linux',linuxHint:'Doppelklick auf die .deb-Datei und Installieren wählen. Kein Terminal nötig. Das AppImage läuft auf anderen Linux-Systemen.',
 mac:'macOS',macHint:'ZIP doppelklicken und Kallubi in „Programme“ ziehen. Von Apple noch nicht beglaubigt: beim ersten Start Rechtsklick → Öffnen.',
 android:'Android',androidHint:'Lade mit Google Chrome herunter (funktioniert zuverlässig). Erlaube einmal „Unbekannte Apps installieren“. Warnt Play Protect, prüfe zuerst die SHA-256.',
 ctaWin:'Windows laden (Installer)',ctaLinux:'Linux laden (.deb)',ctaMac:'macOS laden (Apple Silicon)',ctaAndroid:'Android laden (.apk)',
 other:'Andere Version: ',altWin:'Portable (.exe, ',altLinux:'AppImage (',altMac:'Intel-Mac (.zip, ',macGuide:'So öffnest du die App auf macOS',
 guide:'Benutzeranleitung öffnen (PDF · DE/EN)',sums:'SHA256SUMS.txt',src:'Quellcode (GitHub · Apache-2.0)',verify:'Downloads prüfen · SHA-256',fpTitle:'Android-Signatur-Fingerabdrücke',fpApk:'SHA-256 des APK-Signaturzertifikats (Kallubi BSV Wallet, v2/v3-Signatur): ',fpKey:'Öffentlicher Ed25519-Schlüssel des Update-Manifests: ',fpKeyFp:'SHA-256-Fingerabdruck dieses Ed25519-Schlüssels: ',fpNote:'Die installierte App nimmt nur Updates mit demselben APK-Zertifikat an und nur ein Update-Manifest, das mit diesem Ed25519-Schlüssel signiert ist. Prüfen: apksigner verify --print-certs Kallubi-BSV-Wallet-1.0.5-android-arm64.apk',verifyP:'Berechne nach dem Download, SHA-256 der Datei auf deinem Computer und vergleiche alle 64 Zeichen. Windows (PowerShell): Get-FileHash .\\DATEINAME -Algorithm SHA256 · macOS: shasum -a 256 DATEINAME · Linux: sha256sum DATEINAME. Die Prüfsumme erkennt eine abweichende Datei, ersetzt aber keine Prüfung der Downloadquelle. Offizielle Downloads gibt es nur auf kallubi-bsv-explorer.de.',guideName:'Benutzeranleitung PDF',
 note:'Schlüssel bleiben auf deinem Gerät. Bewahre alte Zugänge und Backups auf. Betriebssysteme können bei Apps außerhalb ihres Stores eine Warnung zeigen.'}};
function render(lang){var de=lang==='de';var L=T[de?'de':'en'];
document.querySelectorAll('[data-wallet-downloads]').forEach(function(root){var wasOpen=!!root.querySelector('details[open]');root.replaceChildren();
var logo=el('img','ks-page-lockup');logo.src=document.documentElement.dataset.theme==='light'?(window.KALLUBI_LOCKUP_LIGHT||'/media/kallubi-horizontal-light.svg'):(window.KALLUBI_LOCKUP_DARK||'/media/kallubi-horizontal.svg');logo.alt='Kallubi';logo.width=180;logo.height=60;logo.dataset.kBrand='lockup';root.appendChild(logo);
root.appendChild(el('h2','ks-title',L.title+' '+R.version));
root.appendChild(el('p','ks-lead',L.lead));
root.appendChild(el('p','ks-field-note ks-start',L.start));
root.appendChild(el('p','ks-field-note ks-whatsnew',L.whatsNew));
root.appendChild(el('p','ks-field-note ks-updatenote',L.updateNote));
var grid=el('div','ks-wallet-grid ks-wg4');
function link(f,label,cls){var a=el('a',cls||null,label);a.href=R.base+f.file;a.setAttribute('data-release',f.id);a.rel='noopener';a.setAttribute('download','');return a}
function alt(prefix,f,label,suffix){var p=el('p','ks-alt-row',prefix);p.appendChild(link(f,label+mb(f.size)+suffix,'ks-alt'));return p}
function card(name,hint,pid,cta,altNode,extraNode){var c=el('article','ks-download-card');c.appendChild(el('h3',null,name));c.appendChild(el('p','ks-hint',hint));var p=F(pid);var box=el('div','ks-cta-box');box.appendChild(link(p,cta+' · '+mb(p.size),'ks-cta'));box.appendChild(el('p','ks-size',p.file.split('/').pop()));c.appendChild(box);var alts=el('div','ks-alts');if(altNode)alts.appendChild(altNode);if(extraNode)alts.appendChild(extraNode);c.appendChild(alts);return c}
grid.appendChild(card(L.win,L.winHint,'win-setup',L.ctaWin,alt(L.other,F('win-portable'),L.altWin,')')));
grid.appendChild(card(L.linux,L.linuxHint,'linux-deb',L.ctaLinux,alt(L.other,F('linux-appimage'),L.altLinux,')')));
var mg=el('p','ks-alt-row');var ma=el('a','ks-alt',L.macGuide);ma.href=R.base+R.macGuide;ma.rel='noopener';ma.setAttribute('data-release','mac-guide');mg.appendChild(ma);
grid.appendChild(card(L.mac,L.macHint,'mac-arm64',L.ctaMac,alt(L.other,F('mac-x64'),L.altMac,')'),mg));
grid.appendChild(card(L.android,L.androidHint,'android-apk',L.ctaAndroid,null));
root.appendChild(grid);
var secondary=el('div','ks-download-secondary');var guide=el('a',null,L.guide);guide.href=R.guide.url?(location.protocol==='file:'?R.guide.url.replace(/^\//,''):R.guide.url):R.base+R.guide.file;guide.rel='noopener';guide.dataset.release='guide';secondary.appendChild(guide);
var sums=el('a',null,L.sums);sums.href=R.sums;sums.rel='noopener';sums.dataset.release='sums';secondary.appendChild(sums);var src=el('a',null,L.src);src.href='https://github.com/Kallubi';src.target='_blank';src.rel='noopener noreferrer';src.dataset.release='source';secondary.appendChild(src);root.appendChild(secondary);
var d=el('details','ks-hashes');d.open=wasOpen;d.id=root.id?root.id+'-hashes':'';d.appendChild(el('summary',null,L.verify));d.appendChild(el('p',null,L.verifyP));
var ul=el('ul');R.files.concat([{file:L.guideName,sha:R.guide.sha}]).forEach(function(f){var li=el('li',null,f.file.split('/').pop());li.appendChild(el('code',null,f.sha));ul.appendChild(li)});d.appendChild(ul);root.appendChild(d);var fd=el('details','ks-hashes ks-android-fp');fd.id=root.id?root.id+'-android-fp':'';fd.appendChild(el('summary',null,L.fpTitle));var fu=el('ul');[['fpApk','84c20351bcb594a5e8a1dbd88fca9e047c411aed1d355a879b3aa1aa9ce64194'],['fpKey','28af908d308ff87f03a6f7b00a325ef3f2a066493a80e0c6781cadf4e564215e'],['fpKeyFp','7c1c3e456595b1ece266b5fa60eb8de9fc903ae34ebf41e9d3687080365112e0']].forEach(function(x){var li=el('li',null,L[x[0]]);li.appendChild(el('code',null,x[1]));fu.appendChild(li)});fd.appendChild(fu);fd.appendChild(el('p',null,L.fpNote));root.appendChild(fd);
root.appendChild(el('p','ks-field-note',L.note))})}
window.KallubiWalletUI={render:render};})();
