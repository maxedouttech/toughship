# Contributing to ToughShip Counter

Thank you for your interest in improving **ToughShip Counter** ([www.toughship.io](https://www.toughship.io))! This project is built for real independent pack-and-ship counters where reliability, offline safety, and clear UX matter every minute of the day.

---

## Core Engineering Principles

1. **Zero External Runtime Dependencies**
   - `package.json` must keep zero `dependencies`. Use built-in Node.js APIs (`node:http`, `node:crypto`, `node:fs`, `node:sqlite`, `node:test`) and pure browser ES modules (`dist/*.mjs`).
2. **Strict Offline Content Security Policy (CSP)**
   - Never reference external CDNs, fonts, scripts, or remote images (`default-src 'self'`, `img-src 'self' data:`).
   - Never use `URL.createObjectURL` (`blob:`) for rendered images — use `FileReader.readAsDataURL` with strict MIME/byte validation.
3. **Integer-Cent Money Discipline**
   - Store and calculate all currency amounts in integer cents. Never use floating-point math for totals, markups, tax, or drawer counts.
4. **Pure-White Printouts (`@media print`)**
   - Keep screen-only layout, dark-mode, backdrop, and navigation chrome inside `@media screen`.
   - Hide interactive dialogs, toolbars, and navigation bars under `@media print` so receipts, thermal labels, manifests, and reports always print cleanly on white paper.
5. **Icon Integrity**
   - Every call to `icon(name, size)` or `iconName` in `dist/*.mjs` must reference a valid exported icon in `COUNTER_ICON_NAMES` (`dist/counter-icons.mjs`).
6. **Backup & Storage Safety**
   - Financial and core store records stay inside the protected DPAPI store with atomic write/rename semantics.
   - New non-financial sidecar files must live in an ancillary sibling directory (e.g., `ancillarySibling(...)`) so `lib/backups.mjs` backup validation is never disrupted.
7. **Privacy & No Real Secrets**
   - Never commit API keys, Stripe/Square credentials, customer PII, tracking numbers from real shipments, or store backups in code, fixtures, screenshots, or PR descriptions.

---

## Local Development Workflow

Requires **Node.js 22+**:

```bash
# 1. Start the local counter app
npm start

# 2. Run the full test suite (always use the isolated test storage launcher)
npm test

# 3. Run targeted unit tests
node --test tests/quick-jump-362.test.mjs tests/dialog-history-363.test.mjs

# 4. Run release preflight checks (version, syntax, docs, policy)
npm run preflight
```

---

## Pull Request Checklist

- [ ] Code uses zero external npm dependencies and passes `npm run preflight`.
- [ ] All relevant automated tests pass (and new behavior includes unit tests under `tests/`).
- [ ] Any UI changes are verified at `1366×768` in both **Light** and **Dark** themes, with readable tap targets and no print regressions.
- [ ] Mutating HTTP API routes enforce `Origin`, `X-CSRF-Token`, `X-ShipSimple-Browser-Release`, and appropriate staff/owner authorization.
- [ ] CSV exports sanitize formula prefixes (`=`, `+`, `-`, `@`) to prevent spreadsheet formula injection.
