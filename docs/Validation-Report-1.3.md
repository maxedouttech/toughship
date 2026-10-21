# ShipSimple 1.3 validation — October 21, 2026

The multi-box release is ready for owner review. No real postage was bought, Silver payment collected or physical label printed during development. Live carrier-account and Zebra acceptance remain required before customer use.

## Verified software behavior

- **232 automated tests passed**, with zero failures or skipped tests. These include legacy pricing/storage/security checks, per-box validation, USPS independent price requests and common-service intersection, native DHL/FedEx/UPS arrays, group purchase recovery, per-box print progress, website completion, reports and backwards-compatible single-box records.
- **101 browser checks passed for this release**: 49 new multi-box UI/saved-label/API checks, 14 additional full browser-to-API group purchase/report checks, and 38 existing single-box counter/shipping regression checks. Layout checks cover desktop and narrow/mobile widths. Carrier calls and printer operations used isolated fixtures.
- Six integration tests run the actual DHL/FedEx/UPS creation adapters through the purchase engine for one and two boxes. They verify original label/tracking mappings, one create request, saved per-box queue progress, no repeat purchase and DHL piece tracking distinct from its master reference.
- Missing, repeated, mismatched or ambiguous box labels/tracking keep a purchase on hold. Recovery does not invent a box assignment from response order. Candidate references remain explicitly unverified. Partial print outcomes require inspection before an explicit whole-group reprint; reprinting never buys postage again.

## Group behavior

Up to 20 boxes share a sender, recipient, service and shipping date. Every box requires its actual packed weight and outside dimensions. Copy size fills dimensions only. Any box edit invalidates the price; the Silver ticket reference does not change pricing.

DHL Express, FedEx and UPS use native multi-piece requests and the returned shipment total once. USPS independently prices each box and combines only a mail class and price basis returned for every box. A failed box does not produce a partial quote. The store's markup and handling fee are applied once to the combined carrier cost.

USPS multi-box purchases use the carrier website. Independent billable USPS label requests have not been implemented as an automatic batch. Staff may record website completion with one combined cost, one ticket and each box's tracking number. Recording this completion does not buy, print or retrieve labels. The optional browser helper supports one box only and rejects a multi-box preparation instead of silently dropping boxes.

One grouped shipment remains one financial report row and charge. Reports separately retain box count, mapped tracking references and unverified recovery candidates. Existing single-box records and saved reports remain readable.

## Distribution and reproduction

The Windows 1.3 package includes its official signed Node.js runtime, the local app, optional browser-helper folder, staff quick start, carrier notes and SHA-256 file manifest. QA fixtures and credentials are excluded. Runtime provenance is in `runtime/provenance.json`.

Run `npm test` for the automated suite. Browser scripts are in `tests/multi-box-*.js`, `tests/counter-integration-browser.js` and `tests/shipping-browser-flow.js`; use their isolated local fixture. Evidence is under `output/`, including `multi-box-node-tests.log`, `multi-api-results.log`, `playwright/multi-box-browser-results.json` and multi-box screenshots. None of these fixtures contacts a real carrier or Windows print queue.

## Remaining business acceptance

Compare representative one- and two-box shipments against each real business account, including international routes, pricing basis, extras, declared values, customs documents and final USD total. Complete any carrier production and label certification requirements. The native schema fixtures cannot establish carrier acceptance or account price parity.

On the actual Windows 11 counter and ZD421, verify the installed ZPL queue, resolution and 4 × 6 stock, then inspect and scan each carrier's original labels and required documents. A Windows queued status does not prove physical printing. UPS remains restricted to 203 DPI, and DHL's A6 template still requires its separate physical-fit approval. USB is the initial setup path; Bluetooth requires a working Windows printing queue.

The signed-in USPS browser-helper trial remains pending. No claim is made that all four live signed-in websites work before individual account trials. Address suggestions remain optional and off by default. The Silver ticket/payment checkbox is staff attestation; ShipSimple does not verify a Silver sale or alter the POS.
