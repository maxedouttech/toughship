# ShipSimple 2.7.0 validation

The final combined suite passed **1265/1265 Node tests** with the signed bundled Node v24.22.1 runtime. The current release passed **298/298 browser assertions**: 295 against the main app and three controlled client checks (two clipboard scenarios and one expired-staff-access event). All browser stores, carrier replies, funds and printers were isolated synthetic fixtures. No real carrier transaction, payment, email, barcode scan or physical print was performed.

| Current browser flow | Assertions |
| --- | ---: |
| Retail item corrections, CSV recovery, barcode return, supplier orders and receiving | 59 |
| Shipping address entry, domestic cash/recovery, international, Practice and settled layout | 94 |
| Mailbox setup/rental, receiving/pickup, payments/refunds, renewal/forwarding and layout | 82 |
| Combined Register payments, customer invoices/services, navigation and payment recovery | 63 |

Disjoint cohorts and exact evidence files are listed in output/validation-2.7-software.json. Earlier release totals and overlapping targeted reruns are not added to these counts. The final Node run includes nine source-cart context tests and eleven mailbox search/payment/privacy tests introduced during this review.

## Inventory and stock

Independent agents used the actual main-app item editor, template/import preview, barcode preview, Register and Stock & orders screens. Invalid optional cost/price/barcode fields now open and focus the correction. A read-only CSV error does not trigger a discard-edits question. Genuine edited drafts retain protection. Lost-successful-save and stale-stock recovery ask the operator to inspect saved items before retrying; no duplicate item was created. Barcode Close/Escape returns to the current inventory search. Partial and final supplier receiving retained canonical quantities, prices and stock. Existing backend import, barcode identity, owner privacy and concurrency safeguards remain covered by the full Node suite. Excel must keep barcode cells as Text. Physical scanner and printed barcode acceptance remain outstanding.

## Mailboxes, renewals and incoming packages

Mailbox Find clearing restores the list, phone and closed-rental search remain usable, and a large-list Node test checks history beyond 200 physical boxes. Setup/rental, intake, unpaid/zero-fee/paid pickup, renewal worklists, forwarding drafts, Keep editing/Discard and long-screen Close were exercised. Renewal notes and forwarding forms retain unsaved work until explicitly discarded. Long-screen headers cover scrolled content and retain the Close action.

Synthetic cash pays the exact mailbox source, recovers a deliberately lost HTTP reply once, returns to the same mailbox and preserves an unrelated $5 sale. A refunded rental/renewal source now enters payment review rather than silently funding another renewal. An already-prepared follow-on charge also refuses a refunded prerequisite. Canonical proofs are rechecked inside serialized writes; unknown or asynchronous witnesses fail closed, private proof functions are not stored or returned, and access is rechecked after awaited reconciliation. Paid dates/history remain for owner review rather than being guessed or rewound. Automatic card billing, reminders, real delivery and legal/postal eligibility were not asserted.

## Shipping

Saved sender keyboard choice no longer submits an incomplete shipment. Explicit saved/pasted addresses move to the next missing field; quote updates do not move focus or choose a service. Paste opens editable review and still requires Use. A saved recipient without an apartment clears the prior person's apartment. Rate-source switching preserves addresses/boxes while clearing previous quotes.

The actual compact checkout passed domestic cash, lost payment/buy replies, unequal boxes, Canadian Letter documents, Practice and final contrast checks. A synthetic carrier group applied the 20% markup once, then tax, creating one receipt and one purchase with two labels. Manual two-box completion saved only explicitly recorded labels and invoked no purchase/print. Controlled clipboard tests and injected expired access are reported separately. These are software checks, not live negotiated carrier-rate, label or printer acceptance, and do not guarantee a 15-second shipment including typing two new addresses and physical work.

## Register and secondary tools

A fresh actual-main fixture exercised mailbox payment, paid-source reopen, unfinished-sale resume, customer invoice creation, two partial payments, a counter service and completion. Separate source carts preserve an unrelated $5 draft. Stable context identity recovers an uncertain create result; exact anchors reject mismatched or contaminated carts. Reopened paid receipts call completion only after a fresh matching canonical payment proof; refunds and another sale's proof cannot fund the task. New sale clears the old return callback. Refunds of unrelated shop items do not invalidate a still-paid shipping source.

Help, theme/large-text settings, eight settings categories, readiness-to-Register setup, shipping overview, imported-label entry, staff and backup navigation were checked without a device or data write. Bookkeeper preview contains no live controls. These secondary checks cover entry points, permissions, draft preservation and exits; they are not a new end-to-end real backup restore, card, device or live-account acceptance run. Browser print was stubbed.

## Windows release

Release validation separately checks the exact production allowlist, manifest, production-source hashes, packaging-script hash, safe unique paths, exclusion of development/private payload, required modules/guides, unchanged helper permissions, vendor/license proofs and signed runtime. An independent audit, ZIP CRC check and bounded extracted-runtime/API smoke are recorded under output. Installation freshly checks the idle local counter, preserves the previous release and a private protected-data snapshot, and verifies protected records and every saved cart unchanged. The original approved unpaid $5 Subscription sale is preserved, never paid or discarded by the update.

Real carrier accounts, actual store cash/card hardware, the Zebra ZD421, physical scanners and business acceptance remain separate final store checks.
