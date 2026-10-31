# ShipSimple 2.20.0 — clear equipment checks and fewer lost drafts

## Printers & equipment

Open **More tools → Printers & equipment**, or find the same name in Store settings. Choose one of four clear jobs:

- **Barcode scanner:** scan a product, compare the displayed number and confirm that it matches. Enter never adds the product to a sale from this test. A failed check clears the old number before retrying.
- **Shipping label printer:** see the Zebra saved for this PC and open its existing setup to print and inspect a 4 × 6 test label. The owner PIN may be required. A saved printer name is not a live connection check.
- **Receipt printer:** open a short, clearly marked test receipt in the normal print window. Choose the printer and check the actual paper before confirming success. No receipt printed disables confirmation until a fresh attempt.
- **Cash drawer:** use the key or manual release and confirm that the drawer opens and closes. A supervisor can continue to the existing cash-count screen. The test does not open a drawer automatically or start a financial shift.

The overview uses short instructions and icons, with one focused check at a time. Past confirmations stay labelled with their date and PC. They do not claim that equipment is connected today. The separate technical Windows-printer-list card is removed; printer choice remains in the proper Zebra setup flow.

## Unfinished forms are easier to keep

Customers & invoices and prepaid drop-offs now ask before leaving a changed form. **Keep editing** returns to the entered fields; the explicit discard choice leaves without saving. Ordinary customer, invoice, service-calculator and incoming prepaid-label details stay in this browser window when the register is locked or employees change.

The next employee enters their own PIN before continuing. Restored invoices require a fresh review; no quote, payment or save is replayed automatically. Owner price/setup fields are excluded from restoration. A save still in progress blocks a manual employee switch, and an uncertain result needs the original saved record checked before retrying.

The prepaid drop-off view uses the current employee instead of the older free-text initials editor. Existing saved custody and staff history remain intact.

## Practice works with employee sign-in

The separate practice workspace has its own clearly labelled **Practice employee** and visible practice PIN. It uses the same required sign-in screen, without needing staff setup first. Its sample rates, pretend cash receipt and labels remain isolated from the real store, with no live carrier or physical-printer connection.

## Remaining setup and integration limits

- Card payments still need a supported processor/terminal connection. The working register records cash and checks; it cannot charge a card.
- Cash drawers open by key/manual release. Automatic opening is not connected.
- Read the package scale and enter the weight. Automatic scale reading is not connected.
- Receipt printer choice is made in the normal print window. Each physical printer and paper size still needs a test on the store PC.
- Automatic shipping rates and purchases need the store's approved carrier connection and a live acceptance test. Retailer QR-return networks may require separate approval.
- Automatic backups require ShipSimple to be running. The owner still needs a separate copy on another drive and a checked recovery process.
- The older Packing stock shelf-count ledger is manual. Charging packing fees does not deduct those supply counts. Tracked retail items use the register's stock controls.
- Unsubmitted form fields are kept in the current browser window, not transferred to another PC. Save a record before closing the browser; saved unpaid register sales can move through Unfinished sales.

These limits are shown without labelling a disconnected or untested device as working. See [validation](Validation-Report-2.20.0.md) for this release's test scope.
