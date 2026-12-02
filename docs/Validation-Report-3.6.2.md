# ShipSimple 3.6.2 Validation Report

## Automated Checks
- `quick-jump-362.test.mjs` + `easypost-services.test.mjs` + `shipsimple-350.test.mjs` + `catalog-visuals.test.mjs` + `shipsimple-330.test.mjs` + `shipsimple-320.test.mjs` + `shipsimple-310.test.mjs` + `shipsimple-300.test.mjs` + `print-and-icons-254.test.mjs` + `ui-design-pass.test.mjs`: **39/39 passed** (`0` failures).
- Verified all `iconName` references in `dist/command-palette-ui.mjs` belong to `COUNTER_ICON_NAMES`.
- Verified `kiosk`, `kiosk mode`, `kiosk-mode`, `wifi qr`, `full screen`, `fullscreen`, `notary`, and `passport photo` search scoring and live controller wiring in `dist/counter.mjs`.
- Verified Windows deployment preflight checks, production syntax across all source files, and archive SHA-256 integrity.
