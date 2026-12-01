# ShipSimple 3.3.1 Validation Report

## Automated Test Verification
- **Targeted Launch-Readiness Suite (`73/73` passed, `0` failures):**
  - `tests/shipsimple-330.test.mjs`
  - `tests/shipsimple-320.test.mjs`
  - `tests/shipsimple-310.test.mjs`
  - `tests/shipsimple-300.test.mjs`
  - `tests/print-and-icons-254.test.mjs`
  - `tests/ui-design-pass.test.mjs`
  - `tests/security.test.mjs`
  - `tests/dpapi-session.test.mjs`
  - `tests/register.test.mjs`
- **Full-Repo Sweep:** `4,029/4,095` passed inside the restricted Windows sandbox (`54` failures were Windows sandbox `EPERM` on `link`/`symlink`; `4` required optional PowerShell 7 `pwsh`; `2` required optional external Playwright QA npm pin; `2` were pre-existing `backups-extra-copy` `.sha256` sidecar file-count assertions).

## Live Browser Click-Through Verification (`1366×768`)
- Verified all 11 screens (`Ship Package`, `How Do I…?`, `Register` + Split Tender, `Drop-Offs`, `All Shipments`, `Mailboxes`, `Walk-In Line` + `/kiosk.html`, `Check Carrier Bills`, `Mailbox IDs & Monthly Renewals`, `Sales & Store Reports`, `Shredding, Notary & Quick Services`, and `/customer-display.html`).
- Confirmed **0 JS console errors**, **0 uncaught page exceptions**, **0 premature HTTP 401 requests** when opening Sales & Store Reports while locked, **0px right-side gap** on Full-Frame workspaces, single-row top dock with active cart badges, right-aligned numeric CMRA headers, single-line `How Do I…?` buttons, and above-the-fold `Add Service to Register` fit at `1366×768`.
