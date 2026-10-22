# ShipSimple 1.14 validation

Windows app **1.14.0** and Carrier Helper **0.9.0** add a single-carrier choice to **Enter once. Get carrier quotes.** Staff can choose **DHL** and use **Fill DHL form & get quote**, with permission limited to DHL for that trial. Choosing **All four carriers** retains the existing comparison workflow. Changing the carrier choice during work stops the previous request; it does not automatically start a different carrier.

## Release evidence

Application browser verification passed **177/177 assertions**: **96/96** current enter-once checks, preserving all 84 earlier assertions and adding 12 carrier-choice/scope checks, plus **81/81** existing parallel-comparison regressions. Evidence is retained in `output/playwright/dhl-scoped-entry-flow-browser.log` and `output/playwright/dhl-scoped-comparison-regression.log`. The only browser resource errors were expected rejected stale/revoked requests; no JavaScript exceptions occurred. Desktop and narrow-screen screenshots were visually reviewed for clear controls, readable progress and horizontal overflow.

Final automated evidence is complete: **546/546 Node tests**, **177/177 application browser assertions**, **116/116 extension browser assertions** and **32/32 form-adapter browser assertions**. Node evidence is in `output/dhl-1.14-node-tests.log`; extension results are in `output/dhl-1.14-extension-report.json`. Earlier 1.13 results remain historical evidence and do not demonstrate the new DHL form workflow. The release archive identity, independent content audit and installed-file parity are recorded externally in `output/windows-package-1.14-independent-audit.json` and `output/installed-1.14-parity.json` so the archive does not contain a circular hash of itself.

The native MyDHL QuickQuote adapter passed **2/2 Node checks** and **32/32 offline browser assertions**. Evidence is retained in `output/playwright/dhl-native-stage-node.txt` and `output/playwright/dhl-native-stage-result.txt`. Its reconstructed public controls cover route editing, exact city/postal suggestions, physical origin versus customer return, destination street and home/business selection, unequal boxes, own packaging and lb/in units, complete goods value, guarded quote submission, visible shipping-date selection, strict reader acceptance, cancellation, changed fields, unsupported routes/units/dates and rejecting quote-looking purchase actions. It preserves the visible account-rate choice. These are controlled DOM fixtures, not a completed current live DHL trial.

The updated application browser suite uses the real application and session-bound backend with an invented helper peer. Every browser request for the counter's expected loopback origin is intercepted and forwarded to a separate **memory-only port 4196 fixture**. It exercises all four carriers, two unequal boxes, trusted physical store origin, private recipient-contact plans, 20% markup and packing once, permission/version failures before existing quotes change, delayed start and Stop replies, cancelled preparation, payment protection, DHL-only ping/start/status messages, unscoped Stop and cancellation when switching the carrier choice. It makes no request to the installed counter, real carrier websites, Silver or a printer.

Evidence paths for the current release are retained under `output/playwright/`. Isolated screenshots are marked as tests with invented rates. Passing these fixtures proves the tested local behavior; it does not prove acceptance on a carrier's current signed-in business-account layout.

## DHL quote entry and safety boundaries

The DHL adapter uses supported visible quote fields and recognized quote controls. Shipment entry must preserve the physical store origin, destination, shipping date, delivery type, goods value, supported options and each box's actual weight and dimensions. A form that cannot prove the expected shipment pauses with **Needs attention**. It must not silently substitute a customer return address as the physical shipping origin, multiply the first-box price, accept a stale quote or click purchase/payment controls.

MyDHL QuickQuote requires a positive complete goods value. The adapter sums each box's actual declared USD value for the whole shipment, or uses the separately confirmed international customs value where applicable. It does not invent a value. It fills the address fields present on the quote screen; recipient names and phone numbers remain prepared for the later label workflow rather than being represented as fields completed by QuickQuote.

The helper and counter must be in the same Chrome or Edge profile. The store owner approves the selected website permission using the helper's **Enable enter-once quotes** action and signs in directly when asked. The helper does not collect passwords. A sign-in, CAPTCHA, missing field or unsupported layout remains a manual step. Prepared plans remain bound to the current draft and snapshot, expire within ten minutes, and stop being usable after relevant changes or payment protection.

Returned complete carrier costs remain distinct from customer prices. The store's saved **20% markup** applies once to complete postage, then packing and any flat handling charge are added once. For example, **$100.00** complete postage becomes **$120.00** before packing; with **$3.50** packing, the displayed customer total is **$123.50**. This is an arithmetic example, not an actual DHL quotation.

Quote collection does not purchase postage, confirm a customer payment or print a label. Staff still collect payment in Silver, enter the ticket reference and confirm the exact customer total before starting the guided buy-and-print workflow. No real payment, label purchase or Zebra output is part of isolated UI verification.

## Outstanding store and physical acceptance

A successful current live DHL trial, if completed, is recorded with its exact guest/account scope, box count, carrier total and displayed customer total. It must not be generalized to every DHL account, international route or other carrier. FedEx, UPS and USPS business-account form layouts, account pricing, negotiated discounts and final purchase charges require their own acceptance checks.

Windows Zebra ZD421 queue output and physical **4 × 6 inch** label alignment, barcode readability and package acceptance remain store/device checks. Historical successful guest price-reader checks are documented in earlier reports and are separate from current automatic shipment-entry acceptance.

## Current live DHL attempt

The real localhost counter reached Carrier Helper 0.9.0 with DHL selected. The helper reported that DHL website access was not enabled and the counter displayed **One-time manager setup needed**. It stopped before starting a carrier worker. The automatic fill, quote request, import and displayed 20% markup round trip therefore remain **unverified live**.

The counter contains an unsaved trial shipment from Hilmar, CA 95324 to Omaha, NE 68134 for October 22, 2026: two unequal boxes (2.2 lb, 11 x 6 x 6 in and 4 lb, 12 x 8 x 7 in), each with USD 25 goods value. The public MyDHL QuickQuote form was inspected to identify its real route, package and delivery-date controls. Its existing package fields differ from this sample, providing a correction check once access is enabled. This is a guest QuickQuote screen; negotiated business-account pricing has not been checked.

The owner was asked to choose DHL in the helper's **Allow automatic quotes for** control, click **Enable enter-once quotes**, and approve DHL access directly in Chrome. Browser security rejected opening the internal extension popup through automation, and computer-use rules prohibit accepting website permission requests for the user. No workaround or permission approval was performed. The live test resumes only after that human action.

Evidence: `output/playwright/dhl-live-permission-needed.png`. No customer payment, label purchase or physical print occurred.