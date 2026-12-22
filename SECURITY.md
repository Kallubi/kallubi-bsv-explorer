# Security Policy — Kallubi BSV Explorer

**Kallubi BSV Explorer** is a self-hosted, privacy-respecting Bitcoin SV (BSV) block explorer. It does **not** hold user accounts, seeds, or private keys.

## Reporting a Vulnerability

### Preferred: GitHub Private Vulnerability Reporting

1. Go to the **Security** tab of this repository.
2. Click **Report a vulnerability**.
3. Describe the issue, reproduction steps, and potential impact.

### Alternative: Email

Send your report to `Kallubi@proton.me` with the subject line `Kallubi BSV Explorer security`.

- **Security contact file:** `https://kallubi-bsv-explorer.de/.well-known/security.txt`
- **Preferred languages:** German and English

Do not attach private keys, recovery phrases, or sensitive screenshots.

## In Scope

- Cross-site scripting (XSS), injection, or unsafe rendering in the explorer frontend
- API or proxy handling issues (input validation, SSRF, cache poisoning, DoS)
- Misleading display of transaction, address, or block data

## License & Disclaimer

Kallubi BSV Explorer is released under the **Apache License 2.0**. This software is provided **"as is", without warranty of any kind**. See [LICENSE](LICENSE) for details.
