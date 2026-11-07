# ShipSimple counter guide

ShipSimple runs on this Windows PC. Staff keep using the store’s existing DHL, FedEx, UPS and USPS website logins. Sign in directly on those sites; never put website passwords into ShipSimple. The optional browser helper assists with supported quote forms, including multiple boxes. Staff must review the carrier’s completed form, service and final price. Buying and printing on a carrier website remain staff actions. API accounts are optional.

For carrier websites, use **Buy & print labels** after choosing the price. Confirm payment in Silver before the guide releases label details. The guide saves each box purchase and asks staff to check every printed label; it uses the carrier website's own purchase and print buttons. See [the guided workflow](Guided-Buy-Print.md) for the Zebra, resuming, reprints and manager cancellation.

## Start a normal shipment

1. Choose **New shipment**. An optional customer intake records the sender bringing the item, phone number, contents, requested delivery date, who packed it and customer approval notes. Enter staff initials so later entries have a reference. A staff name is an audit label, not a separate secure login.
2. Enter the customer/sender and their US return address separately from the recipient's delivery details. With online address help on, enter the ZIP first to fill blank city/state fields. Choose the correct city if a ZIP lists several places. Then type the street number/name and choose a matching suggestion, if offered. Check the full address and unit yourself. Typed city/state values stay as entered; manual entry always works. Add every box and enter its actual packed weight and outside dimensions. Boxes in one group share the recipient, ship date and carrier service. Copying a box size never supplies its weight.
3. Expand **Add packing charges** if needed. Tap the supplies or labor being charged and choose quantities. A manager must set prices before those items can be sold. The app does not guess initial prices.
4. Get prices from the carrier websites and review them. For several boxes, use a final combined carrier total covering every box, or use the helper’s reviewed same-service box totals. The saved shipping markup and handling fee apply once to that combined shipping total. Packing charges are added separately and do not receive the postage markup.
5. Enter the charge in **NCR Voyix Silver**, with separate packing items as appropriate for the store’s tax/accounting setup. ShipSimple does not take payment, calculate POS tax, integrate with Silver or verify payment. Save the Silver ticket number and explicitly confirm payment was checked.
6. Complete the carrier shipment and print its label(s) on the carrier site. Save the completed website shipment in ShipSimple, including one tracking number per known box. Leave an unknown number blank rather than inventing one. If using optional API purchases, the app retains its separate printer setup, payment and purchase confirmation gates.
7. Open the saved shipment and choose **Customer receipt**. Print the customer copy or use Windows **Save as PDF**. It shows the recorded retail shipping and packing charges, all available tracking numbers, box count and Silver ticket. Store carrier costs and internal packing costs are omitted. Silver remains the final payment and tax record.

Reprinting a saved receipt does not buy postage or print another carrier label. Receipt printing uses the browser’s normal Windows print dialog. Choose the store’s receipt/document printer or Save as PDF; do not assume a customer receipt is a 4 × 6 Zebra shipping label.

## Today’s packages and prepaid drop-offs

**Today’s packages** keeps open work visible, including unfinished work from earlier days. **Find shipment** searches local intake and drop-off records; shipment history contains saved carrier jobs and labels.

For prepaid drop-offs, scan or type the supplied tracking number for every physical box and choose the carrier. The store custody receipt confirms only that the store received the listed boxes. It does not verify paid postage, insurance, a carrier acceptance scan or a delivery promise.

Mark physical labels ready only after checking them. When handing a group to the carrier, count every physical box and confirm the complete group. The local handoff log is a staff statement. Obtain official manifests, USPS SCAN forms, pickup records and carrier acceptance information from the carrier’s own website or staff.

When an intake is selected, a saved shipment can be linked to it. The box counts must match. Each saved carrier shipment can be linked to one intake; a closed handoff keeps its original history.

## Packing prices, stock and staff

Managers open **Store setup → Packing items & prices → Manage packing items**, or **Manager: edit items & prices** inside **Add packing charges**. Choose **Add item** above the list, edit the item name and customer price, or choose **Remove item** beside that item. **Undo** cancels a staged removal. **Save changes** applies the list; **Cancel** discards edits. Removing an item preserves past shipments, receipts and reports. Optional internal costs and the Show checkbox are under **More options**. Use the counter’s separate **Add / Remove** buttons to change only this customer’s quantities. Shipping markup and packing prices are distinct. Existing saved charges retain their original amounts when the catalog changes. ShipSimple does not configure Silver items or decide which charges are taxable.

Under **Today’s packages → More tools → Stock & staff settings**, a manager can record shelf counts, reorder points and reasons for stock adjustments. These are manual counts: recording a packing sale does not automatically subtract supplies. Staff display names help identify local entries and do not replace the manager PIN.

**Enter a scale reading** accepts a typed weight or a device that acts like a keyboard. Staff must check that it matches the scale display. It fills Box 1 after confirmation. Direct USB/Bluetooth scale drivers, automatic calibration and automatic reads from arbitrary scale models are not included.

## Problems, claims and carrier invoices

Use a package record’s **More details** to save a problem note, carrier case reference, follow-up date and status. Up to three supported evidence photos can be stored locally for an intake, with explicit customer consent and the app’s file-size limits. Manager access is required to view saved evidence images. Notes and photos do not submit a carrier claim or notify the carrier/customer.

A manager can record actual carrier invoice cost, packing cost and manually reported refunds for a linked shipment. Customer refunds need a Silver refund reference. These entries do not issue refunds, change Silver, retrieve carrier invoices or establish accounting profit. Review actual invoices, taxes and other business costs separately.

## Set up encrypted backups

1. Open **Backups & recovery** and unlock manager access.
2. Choose a normal absolute folder outside ShipSimple’s live data folder. The default is **ShipSimple Backups**, beside the local ShipSimple data folder. A connected backup drive is also suitable. Links, junctions and network-share paths are rejected.
3. Create a backup password with at least 12 characters and enter it twice. Keep the password somewhere safe, separately from this PC and the backup drive. It cannot be recovered for you. The backup password is different from the manager PIN.
4. Optionally enable daily automatic backups. They run while the local ShipSimple service is running, after setup; there is no separate Windows scheduled task or backup while the PC is off. The password needed for automation is stored encrypted for this Windows user.
5. Choose **Back up now**. Wait for the successful verification message and check the last successful backup time. Each completed backup is a new dated `.shipbackup` file. Older backup files are retained.
6. Copy the encrypted file to another drive. A backup stored only on this PC does not protect against loss of that PC. Keep backup drives private: the backup can contain customer records, saved labels, settings, optional API credentials, claims, reports and internal cost records.

Backups are encrypted and portable to another Windows PC using the backup password. Browser website sessions/passwords are not included, so sign into each carrier again on a replacement PC. Copying the ordinary `.protected.json` data files to another Windows user is not a portable recovery method.

Backups stop safely if a label purchase/hold is unresolved, records are still being saved, storage is unreadable or limits are exceeded. Fix the visible error and confirm a new successful timestamp. A previous successful backup is retained when a later attempt fails. The supported limits are 64 MB of decrypted record data and a 96 MB encrypted backup file; individual protected stores also retain their existing size limits. Ask the setup person to archive records if those limits are reached.

## Recover on this PC or a replacement PC

1. Install/open the local Windows counter. Set up manager access first if this is a new installation.
2. In **All tools → Store settings → Reports & backups → Backups & restore**, open **Restore store records from a backup**. Select the encrypted `.shipbackup` file and enter its backup password.
3. Choose **Check this backup** and review its date and shipment/report counts. Changing the selected file or phrase clears that inspection.
4. Explicitly confirm recovery, then choose **Use this backup after restart**. This stages and verifies an encrypted recovery copy. It does not immediately overwrite the running records.
5. Wait for the ready message. **Restart this Windows PC**, then open ShipSimple from its shortcut. Closing only the browser tab does not restart the local service.
6. After recovery, use the **manager PIN saved in the backup**. The manager PIN entered on a replacement PC before recovery is replaced by the backup’s original settings.
7. Review restored shipments against the carrier accounts, especially pending or uncertain purchases and print results. Do not buy the same postage again. Resolve existing holds/unknown purchases, record the manager recovery review and retest the Zebra before enabling optional API purchases.
8. Set up the backup folder, backup password and daily-backup choice again. Automatic-backup settings are deliberately excluded from the portable backup.

The previous live data folder is preserved with a **Previous** name beside the current data folder. Recovery re-protects restored records for the current Windows user. Carrier purchase permissions and printer acceptance are disabled, while uncertain original jobs and holds are preserved. The app does not silently retry a purchase or print after recovery.

## Before customer use

Test the helper with real signed-in carrier quote forms and verify every box/service against the website. Layouts the helper cannot safely identify stay manual. Check a real customer receipt on the intended document printer and a real carrier label on the Zebra ZD421’s 4 × 6 stock. Digital checks cannot establish physical print quality, barcode acceptance, a carrier purchase, actual delivery commitments or a live Silver reconciliation.

Keep using carrier websites for authoritative restrictions, hazardous/regulated contents, insurance and declared-value terms, customs, duties, carrier claims and pickup/acceptance records. The app records staff decisions and local work; it does not independently verify them.
