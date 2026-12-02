# ToughShip 3.7.0 Validation Report

## Automated Checks
- `universal-printers.test.mjs` + full printer, station-print, guard, retail-label, and shipping regression suite: **228/228 passed** (`0` failures), verifying Star Micronics (Graphic Mode TSP100, Star Line/StarPRNT, Star Raster, BEL/SUB drawer kick), Epson (ESC/POS, TM-L90/TM-L100 `GS v 0` + `FF`, ColorWorks Windows GDI & ZPL), all Zebra ZPL models, Rollo, DYMO, Brother, MUNBYN, carrier-native PNG shipping labels, and live PowerShell compilation of both Win32 RAW (`ShipSimpleRawPrinter`) and Win32 GDI (`ShipSimpleGdiPrinter`) C# interop structs.
- `dialog-history-363.test.mjs`, `quick-jump-362.test.mjs`, `easypost-services.test.mjs`, `shipsimple-350.test.mjs`, `catalog-visuals.test.mjs`, `shipsimple-330.test.mjs`, `shipsimple-320.test.mjs`, `shipsimple-310.test.mjs`, `shipsimple-300.test.mjs`, `print-and-icons-254.test.mjs`, and `ui-design-pass.test.mjs`: **42/42 passed** (`0` failures).
- Verified `dist/mark.svg`, `docs/images/toughship-logo.svg`, and `docs/images/toughship-hero.jpg` maintain offline CSP compliance (`default-src 'self'`, `img-src 'self' data:`) and strict `@media print` isolation.
- Verified Windows native tray (`windows/ShipSimple.exe`) compiles cleanly with the updated ToughShip GDI+ cargo-ship prow icon and ToughShip context menu labels.
- Verified open-source secret/PII scan (`0` real secrets or live store data), MIT `LICENSE`, `THIRD-PARTY-NOTICES.md`, Windows deployment preflight checks, and archive SHA-256 integrity.
- Recaptured all 22 live screenshots in `docs/images/` against `Test Profile 3.7.0` (`http://127.0.0.1:4215`) and verified ToughShip visual branding at `1366×768`.
