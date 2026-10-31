# ShipSimple 2.18.0 validation

The final combined suite passed **1647/1647 Node tests** and **222/222 browser assertions**, with no skipped Node tests. Browser evidence contains **214 actual workflow assertions and 8 controlled boundary assertions**. The release checks use the current 2.18 source rather than reusing earlier release totals.

## What was checked

The disposable browser journeys exercise required personal PIN entry and two or three register identities sharing canonical in-memory services. Station identities are trusted test inputs; these browser fixtures do not claim to test real store pairing or Wi-Fi. Six tests in the combined Node suite separately exercise actual loopback counters and the paired, pinned TLS/API transport, including destination print routing and lost acknowledgements.

- **Shipping: 17 workflow and 2 controlled assertions.** Two unequal boxes receive one $100 carrier cost and $120 customer shipping price. Entered addresses survive a switch. The same prepared job, cart and $150 cash entry resume after lock or controlled expiry only when their saved state matches. A moved job stops the former register's payment controls. The completing employee and destination register appear on the $120 paid receipt with $30 change. One simulated grouped purchase produces two simulated destination Zebra jobs. The third register reads the same receipt; drawer totals stay independent.
- **Returns: 34 workflow and 1 controlled assertion.** Two boxes, a partial scan, customer and notes survive lock and employee changes. Printing and packing entries survive another switch. A $10 dedicated fees sale moves to another register and records its completing employee, with the original return receiver unchanged. An employee switch inside the nested fees Register resumes that Register; Back to return restores the original return. A deliberately held accepted receive reply recovers the exact saved request, preserving the receiver without repeating receipt. Digital custody receipts include both boxes. All twelve width/theme/text-size combinations fit after the narrow fee buttons were stacked.
- **Retail: 27 workflow and 2 controlled assertions.** Scans create one $12 sale. An incorrect PIN keeps it locked. Correct sign-in resumes the same sale, cash entry and unsubmitted service fields. Moving preserves the saved items and total while asking for cash received at the destination. A deliberately lost successful payment reply recovers one receipt and one stock deduction. The drawer at the destination alone gains $12. Two real browser cashiers then compete for the last item: one sale succeeds, stock reaches zero, and the losing cashier keeps an unpaid sale and a clear stock message. Controlled server expiry during a submit requires PIN entry without accepting the expired charge. Changed or different sales clear earlier cash entries.
- **Mailboxes: 32 workflow assertions.** Rental, renewal, receive and pickup fields survive employee changes. Saved rental and payment records are shared across three register identities. A moved paid rental links its exact existing paid receipt directly, without a second Pay step. A pickup signature and consent remain while the replacement employee must check identity again. Owner paperwork drafts are excluded. Twelve width/theme/text-size combinations show legible controls and current employee names.
- **Daily counter regression: 104 workflow and 3 controlled assertions.** Existing shipping, Register and layout journeys pass unchanged assertions. All five paid receipts name the authenticated employee. Controlled checks cover clipboard integration and an intercepted print surface, rather than claiming physical clipboard or printer acceptance.

The eight new Node tests additionally cover exact return-request lookup, anonymous and late-expired authorization, original receiver and edit attribution, unchanged unrelated records, multi-register rents and renewals, competing mailbox reservations, pickup attribution, simultaneous payment linking, refunded sources and a charge closed between proof lookup and confirmation.

## Observed fixes

Staff can switch or lock inside the working window and return after successful PIN entry. Ordinary entries remain in this browser window; owner/private setup fields do not resume. The topmost task resumes first, while a retained underlying return is available through Back to return. Register cash fields are scoped to the same unchanged saved cart and revision. They do not move to another PC or another customer's sale.

Interrupted return receipt checks an exact accepted request before retrying. Mailbox rental views match existing canonical paid source proof and rely on the service to recheck the current, unrefunded charge before linking it. Neither recovery creates a payment or infers payment from displayed text. Paid multi-box shipments have one explicit Buy & print paid labels action in the saved paid view.

## Evidence and release gates

- `output/final-2.18.0-node-tests-bundled.log`
- `output/playwright/register218-shipping-frozen-summary.json`
- `output/playwright/register218-returns-final-summary.json`
- `output/playwright/register218-retail-final-summary.json`
- `output/playwright/register218-mailbox-summary.json`
- `output/playwright/release-2.18.0-daily-summary.json`
- `output/release-2.18.0-counts.json` and individually labelled browser evidence files

Each browser run closed only its owned browser/process and ephemeral ports. Captured source hashes matched the final source. Tests block outside requests and native writes, preserve unrelated draft records, and distinguish intercepted browser printing and synthetic printer adapters from actual devices.

The independently audited Windows ZIP contains **624 production files plus its checksum manifest**. The signed OpenJS Node runtime is v24.22.1. Release gates require exact archive bytes and SHA-256, a separate production allowlist, source parity, **76 extracted-runtime smoke assertions**, and **351 extracted-module tests**, including the eight new regressions. No tests, credentials, browser profiles, protected store records or private output belong in the staff ZIP.

The guarded local updater checks fresh public session and station metadata without bypassing employee PINs, snapshots protected records with owner-only permissions, and compares every protected byte before and after launch. It preserves current carts and the recorded drawer shift and refuses an active shared-hub update, purchase hold, recovery state or unfinished paid shipment requiring review. The previous installed release remains available.

Actual store PCs and Wi-Fi, carrier-account rates and purchases, printer output, physical drawers, scanners and retailer QR redemption remain store acceptance checks. No live carrier purchase, real retailer return redemption, email delivery or physical print was performed during this QA pass.
