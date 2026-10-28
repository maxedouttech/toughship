# ShipSimple 2.4 counter features

The daily counter still uses **Addresses → Boxes → Shipping options → Payment & labels**. Friendly icons, large controls, separate sender and recipient sections, the default 20% shipping markup, and the payment-before-postage check remain.

## Find a past shipment

Open **Shipment history**. Type the customer's name, phone number, email, tracking number, receipt number or external ticket. Choose **Find shipments**. **Narrow by date, carrier or status** is optional. Dates use the store's time zone. Use **More shipments** to see further results, or **Clear search** to start over.

Search checks the protected original records, including older shipments. It does not refresh carrier tracking, buy postage, print a label or change a saved shipment. Names help identify a result; contact details, label files and owner costs are not included in the search result list. Open the original shipment to continue its existing recovery or reprint workflow.

## Shipping sales and costs

The owner opens **Store setup → Shipping sales & costs**, chooses paid-sale dates and selects **View shipping report**. The report separates shipping, packing and saved tax, including refunds. It shows carrier-purchase response costs separately from website costs entered by staff, and calls out missing or unresolved costs.

The date range selects original paid sales. Refunds for those sales include all saved refunds as of the capture time shown, even if they occurred after the selected dates. Use the Register daily report for money received or refunded on a particular day. A sale with multiple shipments is not counted twice as a whole receipt.

**Shipping less recorded carrier cost** uses only comparable shipments. It does not include packing materials, labor, overhead or final carrier invoice adjustments. Unresolved purchases, voids or missing costs require review; a void status does not prove a carrier financial credit. These figures are saved-record evidence, not a complete business-profit calculation.

**Download this report (CSV)** downloads the same checked records. If the sources change, view the updated report before downloading. Owner access must remain unlocked. Closing the report or losing access clears the displayed financial details. No payments or carrier records are changed.

## Incoming-package shelf labels

Incoming-package shelf labels identify an actual saved package with its local shelf reference. Their barcode contains an opaque local lookup code rather than customer contact details. Scanning or typing the code opens the existing package record with its current status; it never releases a package, collects payment or confirms identity.

These are store custody labels, not postage or proof of carrier acceptance. The staff member still checks the saved pickup authorization, any charges and the physical handover. Physical printing and barcode readability require the store's Zebra and scanner or keyboard checks.

## Optional saved-box charges

The owner can explicitly link an ordinary saved store box to a current packing-catalog item. A linked scan selects the measured box size and one box-specific packing charge. Repeated scans replace that box's selection rather than adding another charge. The counter displays the selected packing item and its current price before rates or payment.

Manual extra packing remains separate. Carrier-provided stock keeps its own reviewed packaging path. No flat-rate service, stock deduction or carrier eligibility is inferred from a local box charge. Existing dimension-only codes continue to fill size without adding a price.

## Safer saved records and printing

An incomplete shipment-record update stays visibly marked for review, including when an older copy was already cached. A report changes if a refund arrives while it is loading. Free packing with an unknown store cost stays unknown.

Label workflows recheck the saved source, staff access, recovery state and current printer resolution immediately before submitting a print job. An interrupted or late response keeps the saved print result for review; it does not silently send another copy. A restart preserves a queued custom-label attempt. These checks do not replace checking the physical printer and Windows queue.

## Existing tools and remaining connections

The [2.3 feature guide](Counter-Features-2.3.md) describes practice, offline locality lookup, customer messages, mailbox drafts/ID dates, label design, carrier paperwork and bookkeeper files. The [coverage inventory](PostalPoint-Feature-Coverage.md) records the exact supported paths and remaining gaps.

Live carrier/account eligibility, actual postage/recovery/refunds, final SMTP delivery, card processing and physical label/device acceptance remain separate store checks. Freight, third-party billing, restricted/military mailing, bulk postage, full offline street data, networked registers and general hardware drivers are not completed integrations. This release does not claim complete PostalPoint parity.
