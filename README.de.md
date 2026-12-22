# Kallubi BSV Explorer

[English](README.md)

---

## Überblick

**Kallubi BSV Explorer** ist ein selbst gehosteter, datenschutzfreundlicher Block-Explorer für Bitcoin SV. Er betreibt einen eigenen Full Node und Address Indexer, liefert ein reaktionsschnelles, zweisprachiges (DE/EN) Frontend ohne externe Abhängigkeiten und leitet optional Marktdaten über die eigene Infrastruktur des Betreibers weiter.

**Website:** [https://kallubi-bsv-explorer.de](https://kallubi-bsv-explorer.de)

---

## Architektur

```
┌─────────────────────────────────────────────────────────────┐
│                    Self-Hosted Infrastructure               │
│                                                             │
│  ┌──────────────────┐    ┌────────────────────────┐         │
│  │  Bitcoin SV       │───▶│  Kallubi Address       │         │
│  │  Full Node        │    │  Indexer               │         │
│  │  (bitcoind)       │    │  (kallubi-master)      │         │
│  └──────────────────┘    └───────────┬────────────┘         │
│                                      │                       │
│  ┌───────────────────────────────────┴────────────┐         │
│  │  Optional: kallubi-markets-proxy               │         │
│  │  Python 3 · 127.0.0.1:8788 · Bearer auth       │         │
│  └───────────────────────────────────┬────────────┘         │
│                                      │                       │
└──────────────────────────────────────┼───────────────────────┘
                                       │
                              Cloudflare Tunnel
                                       │
┌──────────────────────────────────────┼───────────────────────┐
│              Cloudflare Worker API   │                       │
│                                      ▼                       │
│  ┌───────────────────────────────────────────────────┐       │
│  │  Explorer endpoints · /api/markets                │       │
│  │  Per-isolate memory cache · Cache API             │       │
│  │  24-hour stale fallback cache                     │       │
│  │  No visitor tracking · No IP logging              │       │
│  └───────────────────────────────────────────────────┘       │
│                                                              │
│  ┌───────────────────────────────────────────────────┐       │
│  │  Static Frontend (site/)                          │       │
│  │  Pure HTML / CSS / vanilla JS · zero CDNs         │       │
│  │  Self-hosted Inter fonts                          │       │
│  │  Obsidian-Gold Dark · Alabaster-Gold Light        │       │
│  │  Responsive (Desktop / Tablet / Mobile 390 px)    │       │
│  │  Bilingual DE / EN                                │       │
│  └───────────────────────────────────────────────────┘       │
└──────────────────────────────────────────────────────────────┘
```

### Komponenten

| Ebene | Beschreibung |
|---|---|
| **Full Node + Address Indexer** | Eine dedizierte Bitcoin SV `bitcoind`-Instanz in Kombination mit dem Kallubi Address Indexer auf selbst gehörter Infrastruktur (`kallubi-master`), erreichbar über einen Cloudflare Tunnel. |
| **Cloudflare Worker API** | Stellt alle Explorer-Endpunkte und `/api/markets` bereit. Verwendet einen Per-Isolate-Memory-Cache, die Cloudflare Cache API und einen 24-Stunden-Fallback-Cache mit veralteten Daten. Liefert ausschließlich öffentliche Blockchain- und Marktdaten — ohne Besucher-Tracking, ohne IP-Protokollierung. |
| **Optionaler Markt-Proxy** | Ein Cache-Proxy auf Basis von Python 3 ohne Abhängigkeiten (`master-markets-proxy/kallubi-markets-proxy.py`), der öffentliche BSV-Marktdaten von CoinPaprika und CoinGecko über die eigene Host-IP des Betreibers abruft, im RAM und in einer atomischen JSON-Datei zwischenspeichert (`/var/lib/kallubi-markets/cache.json`) und auf `127.0.0.1:8788` mit Bearer-Token-Authentifizierung bereitstellt. |
| **Statisches Frontend** | Reines HTML/CSS/vanilla JS in `site/` ohne externe CDNs, selbst gehostete Inter-Schriften, reaktionsschnelles Layout, Dark- und Light-Theme sowie zweisprachige deutsche/englische Oberfläche. |

---

## Ansichten & Funktionen

### Explorer-Startseite (`site/js/home.js`)
Live-Suche nach Blockhöhe, Block-Hash, Transaktions-ID oder BSV-Adresse. Zeigt Netzwerk-KPIs und die neuesten Blöcke an.

### Blockdetails (`site/js/block.js`)
Vollständige Block-Metadaten, Navigation zum vorherigen/nächsten Block und Transaktionsliste.

### Transaktionsdetails (`site/js/tx.js`)
Aufschlüsselung Inputs → Outputs, Coinbase-Erkennung, Decodierung und Anzeige von OP_RETURN-Payloads sowie Gebühren- und Größenmetriken.

### Adressdetails (`site/js/address.js`)
Guthaben, UTXOs, Transaktionsverlauf und ein reines SVG-QR-Code-Modal.

### Märkte (`site/js/markets.js` + `worker/markets.js`)
BSV-KPIs (EUR/USD/BTC, Marktkapitalisierung, Volumen, Rang, Umlaufmenge, ATH/ATL), interaktive Kursverlaufs-Charts (24h/7d/30d/1y), BSV-Börsen und Handelspaare sowie eine Top-100-Coins-Tabelle mit angepinntem BSV-Eintrag und 7-Tage-Sparklines.

### Netzwerk- und Node-Status (`site/js/network.js`)
Live-Node-Status und Netzwerk-Charts für Zeiträume von 24H, 7D, 30D und 90D.

### Live-Mempool-Monitor (`site/js/live.js`)
Mempool-Aktivität in Echtzeit.

### Tools-Hub (`site/js/tools.js`)
Werkzeuge aus dem Kallubi-Ökosystem, darunter Wallet, Pay Button, API-Dokumentation sowie Gebühren-/Decode-Tools.

---

## Einrichtung des optionalen Markts-Proxys

Der Markts-Proxy läuft auf demselben Host wie der Full Node und ruft öffentliche Marktdaten (CoinPaprika + CoinGecko) über die eigene IP des Betreibers ab, wodurch Besucher-IPs vollständig aus Drittanbieter-Anfragen herausgehalten bleiben.

### Dateien

| Pfad | Zweck |
|---|---|
| `master-markets-proxy/kallubi-markets-proxy.py` | Cache-Proxy auf Basis von Python 3 ohne Abhängigkeiten |
| `master-markets-proxy/kallubi-markets-proxy.service` | systemd-Unit-Datei |

### Proxy-Endpunkte (`127.0.0.1:8788`)

| Endpunkt | Beschreibung |
|---|---|
| `GET /health` | Lokaler Health-Check |
| `GET /api/markets?part=coin` | BSV-Coin-Daten |
| `GET /api/markets?part=chart&range=24h\|7d\|30d\|1y&vs=eur\|usd` | Chart des Kursverlaufs |
| `GET /api/markets?part=exchanges` | BSV-Börsen und Handelspaare |
| `GET /api/markets?part=top&vs=eur\|usd` | Top 100 Coins |

### Einrichtung

1. **Den systemd-Dienst installieren:**

   ```bash
   sudo cp master-markets-proxy/kallubi-markets-proxy.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now kallubi-markets-proxy
   ```

2. **Die Cloudflare-Worker-Secrets konfigurieren:**

   | Secret | Wert |
   |---|---|
   | `MARKETS_UPSTREAM_URL` | Cloudflare-Tunnel-URL, die auf `http://127.0.0.1:8788` zeigt (z. B. `https://markets.example.com`) |
   | `MARKETS_UPSTREAM_TOKEN` | Ein gemeinsames Secret, das mit `MARKETS_UPSTREAM_TOKEN` in der Umgebung des Proxys übereinstimmt |

3. **Überprüfen:**

   ```bash
   curl -s http://127.0.0.1:8788/health
   ```

Der Proxy speichert Antworten im RAM und schreibt atomar nach `/var/lib/kallubi-markets/cache.json`. Ist der Proxy nicht verfügbar, greift der Cloudflare Worker automatisch auf seinen 24-Stunden-Fallback-Cache mit veralteten Daten zurück.

---

## Lokale Entwicklung

`dev-server.mjs` liefert das statische Frontend lokal aus und leitet API-Aufrufe weiter, sodass sich straightforward ohne ein Deployment auf Cloudflare entwickeln und testen lässt.

```bash
node dev-server.mjs
```

---

## Datenschutz- und Tracking-freies Design

- **Kein Besucher-Tracking.** Keine Cookies, keine Analytik, kein Fingerprinting.
- **Keine IP-Protokollierung.** Der Cloudflare Worker protokolliert oder speichert die IP-Adressen von Besuchern nicht.
- **Selbst gehostete Daten-Pipeline.** Alle Blockchain-Daten stammen aus dem eigenen Full Node des Betreibers. Marktdaten werden serverseitig vom optionalen Markts-Proxy über die eigene Host-IP des Betreibers abgerufen — Besucher-IPs erreichen niemals Drittanbieter-APIs.
- **Keine externen CDNs.** Alle Schriften und Assets werden selbst gehostet. Keine Skripte oder Stylesheets von Drittanbietern werden geladen.

---

## Sicherheitskontakt

Sicherheitsprobleme melden an:

- **E-Mail:** [Kallubi@proton.me](mailto:Kallubi@proton.me)
- **security.txt:** [https://kallubi-bsv-explorer.de/.well-known/security.txt](https://kallubi-bsv-explorer.de/.well-known/security.txt)

---

## Lizenz

Dieses Projekt steht unter der **Apache License 2.0**.

Diese Software wird "wie besehen" bereitgestellt, ohne Gewährleistung aller Art, ausdrücklich oder stillschweigend. Den vollständigen Lizenztext finden Sie in der Datei [LICENSE](LICENSE).
