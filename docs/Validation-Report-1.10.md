# ShipSimple 1.10 validation

This release adds an explicit optional automatic DHL price connection in helper **0.5.0** with local app **1.10.0**. It reads supported visible MyDHL shipment estimates and proof, transports raw USD carrier cost, and uses ShipSimple's saved markup/packing calculation. The existing box-only and manually reviewed helper flows remain available. Browser permissions are unchanged.

## Completed source checks

- **423/423 Node tests passed** on the bundled Windows runtime. These cover quote evidence and currency validation, integer-cent arithmetic, explicit price consent, session/CSRF isolation, complete box coverage, latest-only acknowledgements, source replacement, customer reset, paid holds and expiry.
- **203/203 helper browser checks passed**: 41 new DHL price/observer/popup checks, 14 existing automatic-box checks, 33 manual DHL extraction checks, 22 legacy popup checks, 37 grouped DOM checks, 25 guided workflow checks, 29 recovery/race checks and 2 actual MV3 worker load checks.
- **81/81 independent app browser checks passed**: 61 complete workflow assertions and 20 loaded proof-matcher boundaries. Tests verified $100 + 20% = $120; $132.76 + 20% = $159.31; packing added once; repeated capture/selection stability; unequal boxes; multiple-service choices; mismatched route/date/value/options; incomplete/expired/stopped connections; manual overrides; delayed acknowledgement/reset races; paid holds; unchanged field blur; and desktop/mobile layout.
- Browser fixtures recorded zero external requests, carrier purchases or physical prints. Agent-owned fixture servers and browsers were closed after verification.

The Windows archive is independently checked against the source allowlist, every SHA256 manifest entry, safe unique paths, production-only contents and the signed bundled runtime before installation. Archive audit evidence is retained in local output artifacts.

## Installed live acceptance — October 21, 2026

Windows app **1.10.0** was installed, with matching health/session version responses, an updated desktop shortcut and helper **0.5.0** reloaded from its existing folder. Installed files were compared with the audited release. Saved data and the manager lock remained intact.

On the real English MyDHL Quick Quote page in Chrome, a fresh ordinary-box quote from Hilmar **95324** to Omaha **68134**, with **2.2 lb**, **10.08 × 5.55 × 5.47 inches**, **$50 goods value** and no shipment protection, displayed a **$104.73** whole-shipment estimate. With the separate automatic-price checkbox enabled and popup closed, ShipSimple copied the raw **$104.73**, showed **$20.95** markup at the saved **20%** rate, and showed **$125.68** customer estimate. Selecting that quote in ShipSimple produced the same normal customer total. The separate **$146.81 Transportation Charges** figure was not used or added.

This was the guest Quick Quote layout, not a signed-in business-account price-parity check. It did not buy a label, collect payment in Silver, save a completed shipment or print anything. Earlier background-tab attempts produced empty DHL results; a fresh quote submitted in the foreground returned the result used for this acceptance.

## Acceptance boundaries

Fixture tests use isolated settings and synthetic carrier responses. They do not make real carrier purchases, Silver transactions or physical print jobs. The real DHL package-measurement acceptance from release 1.9 does not establish live price copying for 1.10; record the new price check separately when performed.

Supported copied prices are labeled website estimates. The app requires matching route, cities, ship date, every box, goods value and supported basic options before importing a usable quote. Mismatches remain unselectable previews. Staff choose among multiple services and still select the quote themselves. Unsupported layouts/extras require manual review/entry.

When a DHL shipping-day click leaves the displayed amount unchanged, the observer conservatively waits rather than attaching an old price to a new day. Staff can check the refreshed visible quote and explicitly restart the price option. The adapter supports the observed English MyDHL rate-and-quote layout with pounds, inches and USD, not every DHL product, language, account layout or international option.

The helper does not automatically buy postage, confirm a Silver payment, choose a carrier service, print a label or verify physical output. Signed-in account price parity and Zebra ZD421 physical label/barcode acceptance remain separate store checks. Existing-logins support for the other carriers is not proof that their live pages support automatic DHL-style price copying.
