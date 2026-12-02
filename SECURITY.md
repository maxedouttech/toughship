# Security Policy

## Security Architecture

ToughShip Counter ([www.toughship.io](https://www.toughship.io), formerly ShipSimple Counter) is built as a **local-first Windows application** with defense-in-depth protections for small-business financial and customer records:

- **Encrypted at Rest:** Store data, settings, customer accounts, notary records, and claims are stored locally under `%LOCALAPPDATA%\ShipSimple` (preserved for seamless upgrades) and encrypted per Windows user via DPAPI with atomic writes.
- **No Cloud Telemetry or Hidden Exfiltration:** ToughShip enforces a strict offline Content Security Policy (`default-src 'self'`). External network traffic only occurs for owner-configured integrations (EasyPost, Stripe Terminal, Square Terminal, carrier tracking/SMTP, or opt-in address suggestions).
- **Session & CSRF Protection:** Mutating endpoints require valid `Origin`, `Cookie`, `X-CSRF-Token`, and `X-ShipSimple-Browser-Release` headers, plus staff/owner PIN authorization where required.
- **Isolated Walk-In Kiosk Server:** When the owner enables Phone Wi-Fi QR check-in, the customer kiosk runs on a dedicated isolated LAN listener that serves only kiosk check-in routes and returns `404` for every main-app route, exposing zero store records.
- **Paid-Linked Postage Guards:** New label purchases require an authoritative saved, paid, and unrefunded register source line.
- **CSV Formula Injection Protection:** Exported spreadsheets sanitize leading formula characters (`=`, `+`, `-`, `@`).

---

## Reporting a Vulnerability

If you discover a security issue in ToughShip Counter:

1. **Do not** open a public GitHub issue containing exploit details, live store data, or credentials.
2. Report it privately via GitHub Security Advisories (once public) or directly to the repository maintainer at [maxedouttech/shipsimple-counter](https://github.com/maxedouttech/shipsimple-counter).
3. Include a clear description of the issue, affected version, reproduction steps, and potential impact.

---

## Operational Security Reminders for Store Owners

- Use a dedicated Windows user account for the store counter and keep Windows updated.
- Never share your Owner PIN or carrier/payment API keys.
- Maintain regular encrypted backups on an external USB drive or cloud-synced folder and store the backup passphrase separately.
- Never paste production API keys or real customer data into bug reports or public discussions.
