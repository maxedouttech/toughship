# ShipSimple 2.14.1 — easier returns, checked from label to pickup

Open **More tools → Returns & drop-offs**. The familiar three choices remain: a shipping label, a QR/return code, or no return started yet.

## Easier corrections

- Missing information is explained beside the field that needs attention. Keyboard focus moves there after the form finishes checking.
- **Keep entering details** returns to the exact customer, note or scan field you were using.
- Editing a saved return says **Edit this saved return** and **Save return changes**. It cannot silently become a new return or overwrite the previous record when starting another.
- Opening label printing preserves the boxes and customer details. **Back to return** brings staff back to the same return. Printing clears the physical-label check so staff can inspect the actual output.
- Opening carrier pickup carries the operator's just-entered initials. Saved staff notes remain visible.

## Clear pickup and cancellation

A prepaid return shows **Waiting for carrier pickup**. Its record no longer offers irrelevant shipment pricing or payment steps. Count the actual boxes and confirm their handoff before recording carrier pickup.

**Cancel this received return** is tucked into a separate section and needs an explicit confirmation. It corrects the local receiving record; it does not cancel the supplied postage or request a retailer refund. Cancelled receipt copies are clearly marked, including their continuation pages.

## Labels and receipts

Staff can import and review portrait 4 × 6 PDF or PNG labels, then explicitly print the complete group on that register's approved Zebra. Multi-page labels retain their order. Another copy needs the existing Windows-queue check. No print retries happen automatically after an uncertain result.

Drop-off receipts support Letter/PDF and 4 × 6 layouts. Large returns may use more than one page. Tracking pages repeat the store and drop-off reference, without an unnecessary reference-only final page.

The current software tests use sample labels and simulated printers. They cover two-register routing, lost acknowledgments, partial print uncertainty, duplicate returns and interrupted saves. An independent decoder checked the actual rendered sample barcodes. Physical scanner, Zebra and paper acceptance still need the store's hardware.

QR instructions remain guidance for the named approved return network. This update does not redeem partner-only Amazon codes, create postage or issue retailer refunds. See [the original returns and setup guide](Counter-Features-2.14.0.md) for the complete supported scope and [current validation](Validation-Report-2.14.1.md) for evidence.
