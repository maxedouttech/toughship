# ShipSimple 1.11 validation

This release extends the optional automatic copying connection to **DHL, FedEx, UPS and USPS**, with Windows app **1.11.0** and helper **0.6.0**. It transports visible package measurements and supported raw USD shipment estimates. ShipSimple applies its saved markup and packing calculation. Existing carrier website logins remain on the carrier websites; no carrier API account is required for this helper flow.

## Completed backend checks

**63/63 targeted Node tests passed**, including **28 new tests**, using the bundled Windows Node runtime. The command covered `box-import`, `box-sync`, `dhl-quote-import`, `carrier-quote-import` and `counter-api` tests.

The checks include all four carrier identities, exact official HTTPS hosts, stripped URL queries/fragments, unequal multi-box measurements, explicit price consent, raw integer carrier cents, strict whole-shipment proof, service deduplication, conflicting prices, non-USD evidence and private/markup field rejection. Non-DHL quotes additionally require an explicit commercial/residential delivery type; missing proof revokes the pending price. The DHL proof schema remains unchanged. Tests also verify exact source-carrier binding, source replacement, ordered captures and acknowledgements, new-customer invalidation, orphan expiry, paid shipment holds, session isolation and CSRF.

HTTP tests recorded **zero carrier/address-provider requests and zero created shipment records**. The original manual DHL box-review endpoint remains DHL-only for compatibility; the new automatic transport supports all four carriers. Existing DHL proof tests passed through the shared validator.

Incomplete captures can carry one optional plain-text explanation, bounded to 240 characters. Tests reject non-string values, controls, markup, compatibility-normalized markup and oversized text; malformed new explanations revoke the pending automatic price. Unknown fields remain disallowed. Older incomplete captures without an explanation retain their existing behavior.

## Integration and release checks

The consolidated Node suite passed **462/462 tests**. Application browser checks passed **245/245 assertions**: 133 generalized carrier-price flow checks, 81 original DHL-price regression checks and 31 existing automatic box-copy checks. Desktop and mobile screenshots were independently reviewed. These use isolated fixtures and do not buy postage or access carrier accounts. The generalized flow also verifies that a waiting explanation clears the old price, preserves boxes and renders untrusted text literally.

Extension browser checks passed **186/186 assertions**: 92 generic reader checks, 29 native FedEx checks, 24 actual popup checks and 41 DHL-price regression checks. Two actual captured native-reader samples also passed the real backend normalizer. Generic tests include ambiguous quantities, base rates, mixed currencies, whole-shipment box counts, unsupported extras, incomplete data and source-proof changes through a temporarily unreadable page. Native FedEx tests include its actual DIV/fieldset dimension controls, transparent custom checkboxes with associated visible labels/indicators, uppercase summary text, `magr` visible price elements, date/count/weight proof, residential delivery, prohibited extras, quantities and unequal boxes. Popup checks cover all three new carriers and their acceptance notices. The final archive audit and installed-file parity are recorded separately in the release evidence.

The automatic price connection is bound to one carrier document, one local counter tab and one customer draft. Unsupported or incomplete visible proof remains paused. A copied website estimate is not automatically selected, purchased or printed. The complete-shipment schema requires matching countries, cities, postal codes, ship date, every box, goods value and supported options before importing a usable carrier quote. FedEx, UPS and USPS also require a matching explicit home/business delivery type.

## Real carrier acceptance boundaries

Real carrier checks are separate from synthetic fixtures. Fixture layouts demonstrate the reader's defined evidence boundary; they do not establish compatibility with every current carrier page, business-account layout, language or discount.

The prior **1.10 DHL guest Quick Quote acceptance on October 21, 2026** copied a visible **$104.73** shipment cost and displayed **$20.95** markup and **$125.68** customer estimate. It used the English MyDHL guest layout, ordinary own packaging, pounds/inches, USD and no shipment protection. It did not verify a signed-in business-account price. Release 1.11 regression checks and any new live carrier results must be recorded separately from that prior acceptance.

Live acceptance on the real English FedEx guest calculator succeeded through the installed helper **0.6.0** and local app **1.11.0**. It copied seven services and two unequal packages from Hilmar 95324 to Omaha 68134: **2.2 lb, 11 × 6 × 6 inches**, and **4 lb, 12 × 8 × 7 inches**. Selecting **FedEx Ground** copied the raw whole-shipment **$52.29**, applied **$10.46** markup once and showed **$62.75** as the selected two-box customer total. The package fields were inspected after importing and retained both distinct boxes. No packing charge was selected. This used Your Packaging, commercial delivery, drop-off and no additional declared value, liability, pickup, signature or non-standard options. Signed-in business pricing remains a separate acceptance check.

A separate live stale-result check changed the first box's length from **11 to 13 inches** while keeping weight, count and date unchanged: the native page immediately removed both its rate cards and rate heading and returned to its **Show Rates** action. This confirms that the inspected native edit removes old results before the helper is enabled. The reader still requires its exact visible date/count/weight proof and normal observer freshness checks. The live check exposed and fixed the popup's missing help element, native dimension-container selector, custom checkbox visibility, uppercase summary labels and USD-evidence normalization; regression fixtures now reproduce those boundaries.

The real UPS guest flow reached service selection and displayed **$18.24 UPS Ground** and **$67.44 UPS 2nd Day Air** estimates, with visible route and dimensions. Its visible countries/options were incomplete for the strict automatic proof contract, so this observation is not an accepted automatic import. USPS is behind its carrier login and has no authenticated automatic-price acceptance yet. No claim of live FedEx, UPS or USPS business-account price parity is made by the automated fixture results.

No release check buys a real label, collects payment in Silver or proves physical printer output. Signed-in carrier-account acceptance, multi-box account quotes, Silver reconciliation and physical Zebra ZD421 **4 × 6 inch** label/barcode checks remain store acceptance work unless separately recorded as completed.

## Operator fallback

Missing details, unsupported options or an unclear final USD total must leave automatic price copying paused. Staff can enter a checked final price manually or use the existing prepared-shipment **Fill → Read → Review** flow. For one-package carrier forms, review each box separately before using the combined price. Check the carrier's final account and charge before buying postage after Silver payment.
