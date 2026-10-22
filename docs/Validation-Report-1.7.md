# ShipSimple 1.7 validation — October 21, 2026

Version 1.7 adds separate, prominent **1 CUSTOMER / SENDER** and **2 SHIP TO / RECIPIENT** sections. The sender has a name, phone and US return street/unit/city/state/ZIP. The recipient retains independent contact, delivery address, saved-recipient selection and international destination fields. Both headings remain at least 26px and bold at 320–1920px. The store shipping location is shown separately; it remains the protected physical origin used for prices.

Sender details are included in completed website shipment snapshots and separate customer-receipt sections. They survive protected storage reopen and portable backup recovery. They are excluded from shipment lists, report/CSV metadata and helper payloads. Changing sender details invalidates the reviewed quote; choosing a saved recipient cannot overwrite the return address. Starting a new shipment clears both people sections and service selections. Add customer in Today's packages fills the known sender name/phone and asks staff to finish the return address.

Each carrier has a destination-aware service dropdown, without a default selection or generated price. Staff must match a service actually offered by their carrier. **Other service / type it** retains custom names and exact helper-imported names. Official current service references and account/route limitations are documented in [Carrier-Service-Names.md](Carrier-Service-Names.md).

## Helper and label behavior

Helper 0.2.1 receives only `customReturnAddress: true`, not customer identity or return-address data. It leaves ambiguous from/sender/shipper/origin/return fields untouched while continuing supported destination/box work. Staff must fill and verify the store ship-from location and customer's return address separately on the carrier website. The screen explains this and provides a dedicated copy action for the customer's return details.

For these shipments, older extensions are refused the prepared packet unless they announce support for separate return addresses. This prevents the old helper from accidentally overwriting return fields. The new extension retains the same temporary active-tab and exact loopback permissions.

Current direct API adapters use the store origin for their label sender. A customer-return shipment therefore receives website completion instructions, with a server-side guard against unsupported direct purchasing. No return ZIP is substituted into carrier rate requests. Existing no-sender API shipping remains available under its existing printer/payment/account safeguards. Website saving records completion; it does not buy or print a label.

## Verification

- **329 Node tests passed** with no failures, cancellations or skips. Coverage includes strict sender validation, incomplete returns, immutable store origin, website persistence/idempotency, separate receipt projection, list/report privacy, protected reopen, portable recovery, and old-helper rejection.
- **307 browser checks passed:** 30 sender/recipient UI checks, 27 complete two-box website/helper-to-receipt/handoff checks, 47 existing API shipping and sender-fallback checks, 92 service-picker/direct-entry/packing checks, and 111 helper DOM/popup/race/extension checks.
- Desktop/mobile checks cover 320, 390, 768, 1024, 1280, 1366, 1440, 1536 and 1920px as applicable. Separate addresses, copy actions, missing sender phone, editing/recipient isolation, clear reset and fallback instructions were exercised. No browser exceptions were observed in the completed flows.
- The full website flow preserves a $32.35 combined carrier cost, $38.82 shipping after one 20% markup, $7.50 separate packing and a $46.32 customer total before Silver tax. Two distinct tracking numbers, sender return address, recipient, Silver ticket and retail packing remain on the saved receipt.
- Letter (612 × 792 points) and 4 × 6 (288 × 432 points) receipt PDFs with sender and recipient were rendered as one page for the two-box example and visually reviewed. Actual printing was intercepted. Larger receipts may need additional pages.

All tests used isolated memory stores, temporary encrypted stores, synthetic pages or separate Chromium profiles. No real carrier requests, postage purchases, Silver payments/refunds, physical prints, production customer records, backup configuration or recovery took place.

## Remaining store acceptance

The earlier deferred signed-in carrier trial and physical Zebra ZD421 test remain unperformed. Update/reload the included browser helper to 0.2.1 before trying customer-return shipments. Confirm the real carrier site's separate return/physical-origin fields, all-box final price, purchased labels, customs documents and printed barcode quality. Store backup setup and an off-PC copy remain manager tasks. See earlier validation reports for baseline scope and limits.
