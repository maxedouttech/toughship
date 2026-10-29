# ShipSimple 2.7: fewer detours at the counter

Independent agents walked the actual app with sample inventory, mailboxes and shipments. This release fixes the delays, confusing paths and payment-state problems they observed. The existing local records, 20% default shipping markup and payment-before-label rules remain in use.

## Shipping

- **Returning customer** supports arrow keys and Enter. Enter chooses a saved match instead of submitting an unfinished shipment. Explicit saved or pasted addresses move to the next missing field; rate updates do not move focus.
- Pasting a copied address opens its editable review automatically. **Use this address** is still required before it changes the shipment.
- Choosing a saved recipient without an apartment clears the previous recipient's apartment. Missing saved contact fields are not copied from the last customer.
- Completed addresses use reassuring check-before-shipping wording rather than an empty-search message. An entered or suggested address is not a delivery verification.
- The top rate-source button switches between **Use carrier website prices** and **Use automatic prices** when accounts are connected. It preserves the addresses and boxes and clears the previous quotes.

## Items and stock

- Correcting an invalid CSV or leaving its read-only review no longer asks to discard changes that were never saved. Real edited item drafts still ask before being discarded.
- Saving an invalid price, cost or barcode opens and focuses the exact field that needs correction.
- A changed stock snapshot or an unconfirmed save offers **Check saved items**, with clear instructions to inspect the original item before saving again.
- A retail barcode preview offers **Back to items**, including Escape. Ordinary custom-label tools keep their existing Close behavior. Saved-item identity checks still guard the final print.
- Supplier orders and counted partial/final deliveries retain the original quantities, prices and stock safeguards.

The inventory template, reviewed CSV import/export, leading-zero barcode text, single-item editing and optional stock tracking from 2.6 remain available under **More tools → Items & stock**. Keep barcode cells as Text in Excel. Physical barcode/scanner acceptance is still separate from software checks.

## Mailboxes and incoming packages

- Clearing a mailbox search restores the other mailboxes instead of leaving a hidden filtered subset. Closed rentals stay searchable even with a large mailbox list.
- Package pickup shows the next needed action. A zero-fee or already-paid package does not require an extra charge-preparation step; missing storage-price setup is easier to find.
- Leaving a changed rental, setup or receiving form asks whether to keep editing or discard the draft. Renewal/forwarding notes use the same protection.
- A known refund of a rental or renewal charge is shown as payment needing owner review. It cannot silently fund another renewal or an already-prepared follow-on charge. Existing dates and historical charges are preserved for review; the app does not guess a replacement payment or rewind paid periods.

Mailbox rentals still use explicit Register payments. Automatic card billing and automatic customer reminders are not connected. Agreement and identity review remain separate owner actions.

## Payments and the rest of the app

- A mailbox, invoice or shipment payment opens its original matching sale or a separate sale for that task. An unrelated unfinished Register sale is preserved and does not silently become part of another customer's bill.
- Reopening a paid checkout cart shows its original receipt and returns the verified payment to the original task. A changed cart or refunded source cannot falsely mark it funded. Refunds of unrelated shop items do not invalidate a still-paid shipping source.
- **Resume a sale** shows the item descriptions, date and total, while empty carts stay out of the list. Starting a new sale clears the old task's return/payment callback.
- Store readiness opens the actual Register settings form directly. The help, settings, staff, label, backup and report entry points were also reviewed. The web preview no longer displays an obsolete version number.

Live carrier accounts, actual funds/card terminals, physical label output and barcode scanning still need store acceptance. These refinements shorten software interactions; they do not guarantee a 15-second shipment that includes typing two new addresses and physical work.
