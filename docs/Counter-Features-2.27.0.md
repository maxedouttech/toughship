# ShipSimple 2.27.0 — clearer recovery throughout the counter

This release checks the everyday counter and the places where an interrupted action can leave an employee unsure what to do next. Saved sales, original labels and shared inventory remain the source of truth. The detailed findings and test boundaries are in [Workflow audit](Workflow-Audit-2.27.0.md); final release evidence is in [Validation report](Validation-Report-2.27.0.md).

## Keep working after an interruption

An unavailable local connection offers **Try connection again**. Incomplete replies no longer replace a valid store session. If a payment reply cannot be confirmed, open **Saved sales** and the original receipt before taking another payment. A matching paid receipt releases the next sale without charging again. A definite rejected cash/check attempt can be corrected after its cause is fixed.

Expired owner access clears protected details. The signed-in employee keeps their own access after the store session is checked. An expired register report has **Back to sale**, returning to the same unfinished cart. Fully refunded receipts explain that every item quantity has already been refunded.

## Settings that keep your place

Settings links that need an employee PIN open the regular sign-in screen, then continue to the chosen task. **Back to settings** returns without performing that task. Unsaved store details and carrier connection fields stay while valid owner access remains. Leaving unfinished settings offers **Keep entering details** or **Leave without saving**. Actual lock or expiry clears sensitive drafts.

Overlapping tool windows open in a consistent order, including returns charges that continue into Register. Controls remain reachable in narrow windows, and Help opens above the current workspace.

## Inventory, stock and receipts

**Items & stock → Import & organize → Download template** provides the inventory spreadsheet. Unavailable, incorrect or oversized downloads show a clear message and do not save a file. Unlocking Store setup returns to the inventory list, where the download can be tried again. Export preserves readable leading-zero barcodes.

Duplicate barcodes point to the field that needs correcting. A stock count that conflicts with a newer saved change offers **Check saved items**. Reviewed CSV files can be corrected and uploaded again; a repeated unchanged file does not add the same barcode-backed items again.

**Receive a delivery** opens Stock & orders directly. Orders remain local plans; saving or approving one does not change stock or pay a supplier. Counted usable goods add to stock. Damaged goods stay separate and replacement quantities remain outstanding. A fully received order removes the extra receiving action. **View item report** opens the selected product's history and current quantity without another search.

## Mailboxes, employees and shipping

Interrupted employee creation and mailbox-price creation recover their original requests. Retrying the same action does not create another employee or rental price. A changed action with an uncertain earlier result asks for the saved record to be checked first. Employee PINs clear after a save attempt. Unsaved employee/time corrections, email setup and message templates have clear Keep/Discard choices.

Time clock follows the employee who is actually signed in when employees switch. Mailbox prices can use a custom number of days; the form explains its supported range. Reopening the same package note keeps the text being entered. Forwarding and owner-only cancellation forms protect unfinished work and clear protected details when access expires.

Shipping can continue directly from already confirmed ordinary contents into cash payment. If preparation fails, the shipment details remain visible for correction. A definitely rejected cash attempt can be corrected; an uncertain result retains its saved-payment check. Reprinting a saved original label supports another deliberately confirmed copy without buying new postage. Entered carrier-pickup counts and notes survive employee lock/switch, while uncertain pickup handovers require the original saved result to be checked.

The audit also includes rentals, renewals, package receiving and pickup, saved customer balances, return fees and multi-box shipping. These use the same required employee identity and existing payment, authorization and original-request safeguards. See the workflow audit for the individual fixes and the exact evidence.

## Before using store equipment

The existing Mettler Toledo USB HIDPOS scale and Windows printer discovery remain included. Connect the store's scale in Edge or Chrome and compare a real steady reading with its display. Choose the installed Zebra queue, actual resolution and 4 × 6 stock; print and inspect a physical sample before enabling label purchases. Separate registers keep their own drawers, scales and printer approvals.

Software checks do not prove physical weighing, barcode scanning, Bluetooth printing, card-terminal support or live carrier account acceptance. Card payments and automatic card subscriptions remain unconnected. FedEx/FASCnet's actual store shipping program still needs confirmation. Existing carrier website logins do not guarantee automatic account rates or label purchases.
