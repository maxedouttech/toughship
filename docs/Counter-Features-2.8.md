# ShipSimple 2.8: less typing for everyday work

The shipping, inventory and mailbox agents reviewed repeated tasks in the actual app. This release adds small shortcuts where they remove repeated entry, and makes the time clock easier to recognize and use. Existing customer records, canonical prices/stock, the 20% default shipping markup and payment-before-label checks remain in place.

## Shipping

- **Standard box or envelope** includes 100 published UPS Store, FedEx Office, UPS, FedEx and USPS choices, grouped by supplier/packaging type. No setup or box pricing is required. Exact published outside sizes fill the dimensions; inside/unspecified sizes clear old dimensions and show a reference for measuring. Branded choices retain their required carrier/service and physical-package review. See [catalog sources and scope](Standard-Packaging-Catalog.md).
- Up to three saved box sizes appear as large named choices. A longer catalog keeps its complete dropdown.
- **Add same-size box** copies Box 1 dimensions in one click and focuses the new box's blank weight. It never copies weight or declared value.
- **Enter** moves through the visible sender, recipient and box fields. Apartments remain in sequence; closed optional fields stay out of the way. An open address chooser keeps its explicit selection behavior. Tab still works.

Saved sizes do not measure a package. Weigh every packed box, check each address and choose the actual shipping option. Quotes are still invalidated when measurements change; postage purchases still require their exact saved payment.

## Items and stock

- **Print barcode sticker** beside a saved item opens a focused 4 × 6 preview with its saved product/barcode and one explicit Print action. Generic label tools stay out of that product view. Back/Escape returns to items.
- **Store category** accepts a saved or new name while adding an item. Manage categories adds or renames groups; category names also filter the Register. The CSV template has a retail_category column, while older ten-column files still work. Store categories do not change tax settings.
- **Save & add another** saves the current new item and opens a blank one with only its category retained. It clears name, barcode, prices, cost and stock.
- An unknown barcode search offers **Add this barcode**, preserving its exact characters and starting zeros. A code hidden by a filter points to the existing item instead of offering a duplicate.
- Click the stock quantity to open the existing editor directly at the count. Price, cost and barcode retain their original safeguards.

An unconfirmed save stays on the current item with **Check saved items**. The app does not silently move ahead or create a duplicate. Imports, owner access, CSV templates and saved-item barcode label checks remain available.

## Mailboxes and incoming packages

- **Save & add another for this customer** starts the next package with the same customer, carrier and shelf. Tracking is always blank. The repeat screen shows who it is for, keeps the everyday fields visible and puts already-known contact details in a collapsible section.
- **Change customer** starts fresh. Ordinary Receive also starts fresh. Another person's pickup authorization must be confirmed again.
- Package search updates while typing, preserving the typing cursor and ignoring old delayed results. Find remains available for an explicit search or shelf-code scan.
- When a package has exactly one authorized pickup person, that name is already selected. Identity, any required signature, payment and **Record pickup** remain explicit.

These shortcuts do not purchase labels, contact a customer or release custody automatically. Rental payments, refund review, renewals and forwarding retain their existing protections.

## Time clock

- Time clock is visible even before the first staff name is added. **Set up staff names** leads through owner unlock directly to staff setup and back to the clock.
- The counter button says **Time clock** and shows the signed-in person's name and clock status.
- A small team gets visible name choices; a sole active name is preselected, and a large team uses a compact selector. Choosing a name focuses PIN entry. A PIN is still required.
- The clock clearly shows **clocked in**, **on a break** or **clocked out**, with one prominent next action. **Back to counter** leaves time records unchanged. **Change person** never clocks somebody out.
- Older time records stay collapsed and load only when requested. Owner setup and corrections remain separate.
- Double clicks and interrupted replies do not invent another shift. Every new clock action checks the exact person and shift shown, including a final check before saving. A stale tab cannot record time for a different signed-in person or end a newer shift. An explicit retry retains its original request identity.

Time records are local logs, not a payroll calculation. No automatic clock-in/out was added. Live carrier, card terminal, scanner and physical Zebra acceptance remain separate store checks.

## Two-register plan

The confirmed setup is two Windows PCs, each with its own drawer and Zebra printer. The recommended shared-hub design keeps store records together and separates register cash/printer context. [The setup plan](Two-Register-Plan.md) describes the changes and two-PC acceptance required. Shared-network pairing and separate tills are not enabled in this local release.
