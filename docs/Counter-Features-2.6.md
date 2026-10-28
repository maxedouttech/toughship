# ShipSimple 2.6: items, clearer settings and simpler mailboxes

## Items & stock

Open **More tools → Items & stock**. Unlock owner access to change the store's prices or quantities. Search by name or barcode, and filter retail products, packing supplies, stopped items or low stock. Edit one item at a time; existing receipts keep their original amounts.

Choose **Import inventory → Download inventory template**. Fill in the CSV in Excel or another spreadsheet, save it as CSV, then choose the file and review the changes before saving. The column guide explains names, prices, categories, stock and optional private cost. There can be up to 500 saved items; a file can be up to 384 KB.

For updates, **Export current inventory** first and keep the Item IDs. The importer can also match an exact existing barcode. It preserves existing items omitted from the file. Blank optional cells preserve an existing item's values; use its editor to deliberately clear a barcode or private cost. A sale or delivery changing inventory after review requires a fresh review. A review expires after 15 minutes or an app restart. Reimporting a new-item file with neither IDs nor barcodes can add those rows again; export after the first import to retain their assigned IDs.

Barcode cells must stay **Text** in Excel, especially codes starting with zero. ShipSimple preserves the text it receives, but cannot restore zeros removed by a spreadsheet before upload. Scan/type an existing code or choose **Create a store barcode**, then save the item. Generated SS codes are internal store identifiers, not registered UPCs.

A saved item's **Make barcode label** action opens the existing reviewed 4 × 6 Code128 label utility with its exact saved code. Printing remains explicit and uses the configured printer checks. Unsupported characters or codes beyond that utility's 24-character limit are refused without truncation. Physical label readability and scanner behavior still need store testing.

## Store settings

**More tools → Store settings** has a home screen and eight clear categories: Store & prices; Carriers & label printer; Items, stock & register; Mailboxes & receiving; Customers & messages; Staff & access; Backups & reports; Screen & help.

Switching categories keeps unfinished form values. Existing forms and owner checks remain in use. Close and the return/lock action stay visible while settings contents scroll. Other long app windows retain visible close headings too. A first-time store opens the required store form. Help, screen preferences and Practice stay available to staff without owner access.

## Mailboxes and rental periods

Open **More tools → Mailboxes** for daily rentals. The owner chooses **Mailbox setup**:

1. Add the numbers on the physical mailboxes. A reviewed range such as 101–120 or a comma-separated list can add up to 100 numbers at once, all the same size. Different sizes are added separately. Leading zeros are preserved; duplicates refuse the entire batch.
2. Enter rental prices for every active size. Choose every month, every 3 months, every 6 months, every year or another exact period. Enter the actual full-period price explicitly.
3. Rent a mailbox, enter the customer and continue to the saved charge in Register. The mailbox remains reserved until its exact payment is linked. Customer/authorized-person details stay available in an expandable panel, with payment actions above them.

Search by mailbox, name, phone or email. Use **Payment needed**, **Renewals due** or **Available** to narrow the list. The only compatible plan is displayed automatically when there is one. Additional people and a shorter first period are optional. An unpaid rental does not offer renewal; an already-prepared renewal points to its pending payment instead of preparing another.

**Renewals due** opens the existing local follow-up list. Renewal starts at the saved paid end date. Preparing a renewal never advances the paid period; the matching Register payment must complete first. Plan edits affect future charges, while already-prepared charges and old receipts keep their original amounts. The screen distinguishes the future renewal plan from the current payment.

Agreement and identity document review remain separate owner actions. A payment does not mark paperwork reviewed. This update does not establish legal or postal compliance, send automatic reminders or set up automatic card billing. Rentals renew through explicit local Register payments; no new payment provider was added.

The one-screen shipping flow, 20% default markup, protected local storage, backups and payment-before-label rules from 2.5 remain in use. Real carrier, cash, barcode scanner and Zebra printer acceptance are still separate from isolated software checks.
