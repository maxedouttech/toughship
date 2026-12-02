# ShipSimple 3.6.3 Validation Report

## Automated Checks
- `dialog-history-363.test.mjs`, `quick-jump-362.test.mjs`, `easypost-services.test.mjs`, `shipsimple-350.test.mjs`, `catalog-visuals.test.mjs`, `shipsimple-330.test.mjs`, `shipsimple-320.test.mjs`, `shipsimple-310.test.mjs`, `shipsimple-300.test.mjs`, `print-and-icons-254.test.mjs`, and `ui-design-pass.test.mjs`: **42/42 passed** (`0` failures).
- Verified `Customers, invoices & services -> Customer messages -> Back` and multi-step chains (`Store Setup -> Labels & tools -> Make a Store Label -> Back -> Back`) unwind cleanly with zero back-looping.
- Verified `dialog-history-ui.css` balanced braces, offline safety, dark mode, and `@media print` isolation.
- Verified Windows deployment preflight checks, production syntax across all source files, and archive SHA-256 integrity.
