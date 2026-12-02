# ToughShip 3.7.0 — Open-Source MIT Release & Brand Identity (`toughship.io`)

> **Built Like a Tank. Easy as a Tap.** — Rugged counter software anyone can run on Day 1.

## Highlights
- **ToughShip Brand Identity & New Armored Cargo-Ship Logo:** Replaced all user-facing brand strings across the counter UI, Windows native tray app (`ShipSimpleTray.cs` GDI+ icon), Windows installer (`ToughShip-Setup-3.7.0`), Chrome/Edge Carrier Helper extension, and documentation with **ToughShip** ([www.toughship.io](https://www.toughship.io)).
- **MIT Open-Source Readiness:** Added standard `LICENSE` (MIT License), `THIRD-PARTY-NOTICES.md` covering all vendored offline dependencies, updated `package.json` metadata (`"license": "MIT"`, `"homepage": "https://www.toughship.io"`), and completed a full repository secret/PII audit (`0` real credentials or customer records in git).
- **100% Backwards-Compatible Upgrades:** Preserved internal storage paths (`%LOCALAPPDATA%\ShipSimple`), protocol headers (`X-ShipSimple-Browser-Release`), DOM event prefixes (`shipsimple:*`), and launcher filenames so existing stores upgrade seamlessly without migrating or losing a single record.
- **Refreshed Illustrated Guides:** Added high-resolution ToughShip hero banner (`docs/images/toughship-hero.jpg`), scalable vector emblem (`docs/images/toughship-logo.svg`), and refreshed all 22 live screenshots across `README.md`, `docs/USER-GUIDE.md`, and `docs/SETUP-AND-API-KEYS.md` directly from ToughShip `3.7.0`.
