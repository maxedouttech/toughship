# ShipSimple 1.13 validation

Windows app **1.13.0** and Carrier Helper **0.8.0** add **Fill carrier forms & get quotes** using existing carrier browser sign-ins. The feature uses optional access to six exact DHL/FedEx/UPS/USPS website origins, local plan checks, guarded visible form entry and supported quote buttons. It does not purchase postage or print labels.

## Focused completed evidence

At preparation of this report, the focused checks supplied by the implementation agents were:

- **Backend: 25 Node tests passed.** Plan validation, session/origin/CSRF protection, exact prepared snapshot/draft matching, permitted recipient name/phone fields, bounded expiry and payment/change invalidation.
- **Form adapter: 2 Node tests and 85 browser assertions passed.** Offline all-four labelled forms; native inspected FedEx controls; native DHL package controls and scoped Update; unequal boxes; adding exactly required rows; separate Box 2 coverage; lb/oz handling; explicit physical origin; retained-value checks; unsafe pages, fields, units, duplicate controls and buying-control rejection. The final 17 assertions add cancellation before/after row creation, between address fields, during Box 1, before submission, missing runtime replies, changed control visibility and a current approved complete run.
- **Runner: 21 Node tests passed.** Concurrent carrier orchestration, exact tab/document/run authority, fresh approval before each mutation, delayed-start cancellation and conservative supported-page/permission/plan checks. Accepted quote receipts are also checked in the existing automatic-copy suite.

Adapter evidence is retained in `output/playwright/quote-form-adapter-result.json`, `output/playwright/quote-form-adapter-result.txt` and `output/playwright/quote-form-adapter-node.txt`. These are isolated fixtures with no real carrier network, customer records, financial transactions or printing. The 85-assertion rerun includes the final per-mutation live-run guard, its five-second fail-closed timeout, and control-binding checks after each awaited approval. Earlier 68-assertion evidence is superseded by that rerun.

## Final release verification

Final automated evidence is complete: **536/536 Node tests**, **165/165 application browser assertions**, **109/109 extension browser assertions**, and **85/85 form-adapter browser assertions** passed. There were no Node failures, skips or cancellations. The full Node log is `output/quote-entry-all-node.log`.

Application checks comprise 84 new enter-once checks and 81 existing parallel-comparison regressions. They run through the real isolated backend and prepared-shipment plan, using invented carrier replies. They cover missing/old helpers and permissions before any quote changes, recipient-contact privacy, trusted physical origin, unequal boxes, all four matching costs, 20% markup and packing once, manual fallback, delayed preparation/start/Stop replies, rejected-start cleanup, expiry and payment holds. The browser's exact-loopback requests were intercepted and routed to a separate memory-only test service; the installed counter and its protected records were not used. Evidence: `output/playwright/quote-entry-flow-browser.log` and `output/playwright/quote-entry-comparison-regression.log`.

Extension checks comprise 12 setup/permission assertions, 62 parallel-popup regressions, 22 manual-popup regressions, 5 checks loading the actual unpacked MV3 extension, and 8 checks of its real content-script/background bridge against an inert offline counter page. Optional carrier origins were never granted during these tests. Evidence: `output/playwright/quote-entry-extension-results.json`. Desktop, narrow-screen and helper setup screenshots were visually reviewed; test screenshots are marked as invented-rate fixtures.

The release process separately records final Windows archive byte/hash identity, independent production allowlist/source parity, safe extraction paths, exact required/optional browser permissions and bridge configuration, signed OpenJS runtime, and installed version/parity in `output/windows-package-1.13-independent-audit.json` and `output/installed-1.13-parity.json`. These external records avoid putting an archive's own hash inside its payload. The private preview deployment is recorded separately; it demonstrates the interface and cannot operate the local helper.

The packaging script now explicitly includes `counter-bridge.js`, `quote-entry-protocol.mjs`, `quote-runner.mjs` and `quote-form-tools.mjs`, plus the new enter-once guide and this validation report. Test fixtures remain excluded by the production extension allowlist. Historical validation reports are preserved.

## Intended quote and safety behavior

Staff grant optional access through **Enable enter-once quotes** in Chrome/Edge. Required `activeTab`/`scripting` and exact `http://127.0.0.1:4173/*` access remain, with a local content-script bridge. The optional HTTPS origins are `mydhl.express.dhl`, `www.fedex.com`, `www.ups.com`, `wwwapps.ups.com`, `cns.usps.com` and `cnsb.usps.com`. No all-websites, passwords/cookies, downloads or printer permission is requested.

One counter tab and all carrier tabs must share the same browser profile. Plans bind the current draft/prepared snapshot and expire within ten minutes. Every automatic mutation must recheck the live run/plan and bound carrier document. Shipment edits, a new customer, payment protection, stopped work, revoked permissions, lost local connection or unsafe navigation stop stale work. The helper requests only supported quote actions and conservatively pauses for sign-in, CAPTCHA, unsupported controls or missing proof. It does not follow generic Next/Continue steps.

Supported numbered forms use every selected box's actual packed weight and dimensions. Ambiguous/extra rows and mixed or unsupported units stay manual. A first-box rate is never multiplied. Unsupported one-box-only forms use the retained reviewed per-box/manual workflow. Comparison requires matching route/date/options/value and all-box proof; the saved **20% markup** applies once to complete postage, with packing and any handling added once. Staff choose a service and verify the final carrier account/charge before purchasing.

The existing Silver gate is unchanged: staff collect payment in Silver, supply the ticket reference and confirm the exact customer total before **Buy & print labels**. Quote automation does not read Silver, confirm payment, buy labels or print. Customer return address remains distinct from the physical store origin; quote plans carry only the return-address flag, the configured physical origin and optionally supplied recipient name/phone.

## Unperformed business and physical acceptance

The new enter-once form workflow has **not** been accepted on the store's signed-in DHL, FedEx, UPS or USPS account layouts. Prior guest DHL/FedEx price-reader acceptance is documented in earlier reports and is not a new automatic form-entry trial. Native DHL route/date/options may need manual attention; UPS/USPS signed-in layouts remain unverified. Native FedEx basic estimates require supported own-packaging/no-extras controls and declared value $0.00; positive value remains a manual check.

No focused fixture proves account pricing, international route coverage, shipping permissions, negotiated discounts or the final label purchase total. The owner previously chose to test business logins later. No real label purchase, Silver transaction, Windows Zebra queue output or physical **4 × 6 inch** label/barcode acceptance has been performed for this release. Those store-account and device checks remain explicit acceptance work.
