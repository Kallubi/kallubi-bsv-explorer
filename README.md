# Kallubi BSV Explorer

[Deutsch](README.de.md)

---

## Overview

**Kallubi BSV Explorer** is a self-hosted, privacy-respecting block explorer for Bitcoin SV. It runs on its own full node and address indexer, serves a responsive bilingual (DE/EN) frontend with zero external dependencies, and optionally proxies market data through the operator's own infrastructure.

**Website:** [https://kallubi-bsv-explorer.de](https://kallubi-bsv-explorer.de)

---

## Architecture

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

### Components

| Layer | Description |
|---|---|
| **Full Node + Address Indexer** | A dedicated Bitcoin SV `bitcoind` instance paired with the Kallubi Address Indexer on self-hosted infrastructure (`kallubi-master`), exposed via Cloudflare Tunnel. |
| **Cloudflare Worker API** | Serves all explorer endpoints and `/api/markets`. Uses per-isolate memory cache, Cloudflare Cache API, and a 24-hour stale fallback cache. Serves only public blockchain and market data — no visitor tracking, no IP logging. |
| **Optional Markets Proxy** | A zero-dependency Python 3 caching proxy (`master-markets-proxy/kallubi-markets-proxy.py`) that fetches public BSV market data from CoinPaprika and CoinGecko on the operator's own host IP, caches in RAM and an atomic JSON file (`/var/lib/kallubi-markets/cache.json`), and serves on `127.0.0.1:8788` with Bearer token authentication. |
| **Static Frontend** | Pure HTML/CSS/vanilla JS in `site/` with zero external CDNs, self-hosted Inter fonts, responsive layout, dark and light themes, and bilingual German/English UI. |

---

## Views & Features

### Explorer Home (`site/js/home.js`)
Live search by block height, block hash, transaction ID, or BSV address. Displays network KPIs and the latest blocks.

### Block Detail (`site/js/block.js`)
Full block metadata, previous/next block navigation, and transaction list.

### Transaction Detail (`site/js/tx.js`)
Inputs → Outputs breakdown, coinbase detection, OP_RETURN payload decoding and display, fee and size metrics.

### Address Detail (`site/js/address.js`)
Balance, UTXOs, transaction history, and a pure SVG QR code modal.

### Markets (`site/js/markets.js` + `worker/markets.js`)
BSV KPIs (EUR/USD/BTC, market cap, volume, rank, supply, ATH/ATL), interactive price history charts (24h/7d/30d/1y), BSV exchanges and trading pairs, and a Top 100 coins table with a pinned BSV entry and 7-day sparklines.

### Network & Node Status (`site/js/network.js`)
Live node status and network charts for 24H, 7D, 30D, and 90D windows.

### Live Mempool Monitor (`site/js/live.js`)
Real-time mempool activity.

### Tools Hub (`site/js/tools.js`)
Kallubi ecosystem utilities including Wallet, Pay Button, API docs, and fee/decode tools.

---

## Optional Markets Proxy Setup

The markets proxy runs on the same host as the full node and fetches public market data (CoinPaprika + CoinGecko) from the operator's own IP, keeping visitor IPs completely out of third-party requests.

### Files

| Path | Purpose |
|---|---|
| `master-markets-proxy/kallubi-markets-proxy.py` | Zero-dependency Python 3 caching proxy |
| `master-markets-proxy/kallubi-markets-proxy.service` | systemd unit file |

### Proxy Endpoints (`127.0.0.1:8788`)

| Endpoint | Description |
|---|---|
| `GET /health` | Local health check |
| `GET /api/markets?part=coin` | BSV coin data |
| `GET /api/markets?part=chart&range=24h\|7d\|30d\|1y&vs=eur\|usd` | Price history chart |
| `GET /api/markets?part=exchanges` | BSV exchanges and trading pairs |
| `GET /api/markets?part=top&vs=eur\|usd` | Top 100 coins |

### Setup

1. **Install the systemd service:**

   ```bash
   sudo cp master-markets-proxy/kallubi-markets-proxy.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now kallubi-markets-proxy
   ```

2. **Configure the Cloudflare Worker secrets:**

   | Secret | Value |
   |---|---|
   | `MARKETS_UPSTREAM_URL` | Cloudflare Tunnel URL routing to `http://127.0.0.1:8788` (e.g. `https://markets.example.com`) |
   | `MARKETS_UPSTREAM_TOKEN` | A shared secret matching `MARKETS_UPSTREAM_TOKEN` in the proxy's environment |

3. **Verify:**

   ```bash
   curl -s http://127.0.0.1:8788/health
   ```

The proxy caches responses in RAM and writes atomically to `/var/lib/kallubi-markets/cache.json`. If the proxy is unavailable, the Cloudflare Worker falls back to its 24-hour stale cache automatically.

---

## Local Development

`dev-server.mjs` serves the static frontend locally and proxies API calls, making it straightforward to develop and test without deploying to Cloudflare.

```bash
node dev-server.mjs
```

---

## Privacy & No-Tracking Design

- **No visitor tracking.** No cookies, no analytics, no fingerprinting.
- **No IP logging.** The Cloudflare Worker does not log or store visitor IP addresses.
- **Self-hosted data pipeline.** All blockchain data originates from the operator's own full node. Market data is fetched server-side by the optional markets proxy on the operator's own host IP — visitor IPs never reach third-party APIs.
- **Zero external CDNs.** All fonts and assets are self-hosted. No third-party script or stylesheet loads.

---

## Security Contact

Report security issues to:

- **Email:** [Kallubi@proton.me](mailto:Kallubi@proton.me)
- **security.txt:** [https://kallubi-bsv-explorer.de/.well-known/security.txt](https://kallubi-bsv-explorer.de/.well-known/security.txt)

---

## License

This project is licensed under the **Apache License 2.0**.

This software is provided "as is", without warranty of any kind, express or implied. See the [LICENSE](LICENSE) file for the full license text.
