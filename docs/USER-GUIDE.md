# ToughShip Counter operator guide

**Windows v1.0.1 · build 3.7.1.** Use this guide at the counter. The screenshots show the fictional Maple & Main store in build 3.7.0. Your store name, equipment, permissions and available services may differ. [View the pictures on GitHub](https://github.com/maxedouttech/toughship/blob/main/docs/USER-GUIDE.md). For the first installation or a new register, start with the [Windows quick start](Windows-Quick-Start.txt) and [owner setup guide](SETUP-AND-API-KEYS.md).

[Ship a package](#ship-a-package) · [Ring up a sale](#ring-up-a-sale) · [Switch registers or reprint](#switch-registers-or-reprint) · [Take a return](#take-a-return) · [Mailboxes and pickups](#mailboxes-and-pickups) · [Close the day](#close-the-day)

## Start your shift

1. Open **ToughShip Counter** on this PC. Choose your name, enter your own employee PIN and sign in. Check that the header shows your name and the correct register.
2. If the store tracks hours, select **Clock in**. Signing in identifies who handles transactions. Clocking in starts your time record.
3. If the store counts starting cash, an authorized employee opens **Register → Start cash drawer shift**, counts the money already in this drawer, and records it.

![Employee choosing a name and entering a PIN](images/01-sign-in.png)

The top bar has **Ship**, **Register**, **Drop-Offs**, **All Shipments** and **Mailboxes**. **Tools & setup** opens tools such as inventory, reports and equipment. If you know the job but can't find the button, press **Ctrl+K** or **F2** and type a word such as `printer`, `forwarding` or `stock`. **How Do I…?** opens counter help.

![Counter home and main navigation](images/02-ship-counter.png)

[View the tools menu](images/03-tools-and-setup.png) · [View a Quick Jump search](images/04-quick-jump-kiosk.png) · [View the Back button between workspaces](images/12-back-nav-customer-messages.png)

## Ship a package

1. Open **Ship**. Under **Addresses**, enter the sender’s name, phone and return address, then the recipient’s name and delivery address. Check the street, apartment or suite, city, state and postal code with the customer. Use **Save recipient for next time** if the customer wants that address saved.
2. Under **Boxes**, enter the weight and outside dimensions of the packed box. For two or more packages, select **+ Add another box** for each one. Read the scale only after it settles. Add any packing materials or labor for this shipment.
3. Under **Prices & payment**, select a service that covers the shipment. For carrier website pricing, enter the carrier’s total cost for **all** boxes. ToughShip applies the store’s pricing rules. For automatic pricing, review the rates returned by the connected carrier accounts. Confirm the service and customer total before taking payment.
4. Save the shipment and follow its payment prompt. If **Open saved sale** appears, open that sale in **Register**. Add any retail items there, check the final tax and total, and collect payment once.
5. Return to the saved shipment. For automatic shipping, review the paid shipment and use its label purchase and print controls. For carrier website shipping, finish the purchase on the carrier’s site and record the tracking details in ToughShip. Match one label to each physical box before handing it over.

![Prices and payment for a shipment](images/05-prices-and-payment.png)

If a customer steps aside **before checkout**, select **Hold Customer & Help Next** and wait for the confirmation. Choose **Resume customer** when they return. On a restored draft, choose **Check details & get current prices**. If the draft points to a saved shipment, open that record to continue.

The owner can change which services appear under **Add / Remove Services**. That list filters services. Availability and pricing still depend on the carrier account and shipment. [View the service settings](images/06-easypost-services.png)

## Ring up a sale

1. Open **Register**. Scan a product barcode, type the item name, or select an item tile. Check its quantity and price in the cart. Add counter services such as copies or shredding from **Quick counter services**.
2. Review the total, tax and any authorized discount. Choose the payment the customer is giving you.

   | Payment | What to do |
   | --- | --- |
   | Cash | Enter the amount received, check the change, then choose **Finish cash sale**. |
   | Check | If enabled, enter the check details and finish the check payment. |
   | Cash and check | If enabled, enter the check amount, check number and cash received, then choose **Finish split payment**. The separate **Cash + Card** calculator only previews a balance. |
   | Card | Use **Pay by card**, or the named provider when both are available. Use the assigned reader and wait for the saved payment result. |

3. On the paid receipt, check the total and receipt number. Choose the receipt paper and **Print receipt** to open the Windows print dialog, or **Thermal receipt** when a receipt printer is configured.

![Register with item search, cart and payment controls](images/07-register-pos.png)

[View the quick services screen](images/08-notary-quick-services.png)

## Switch registers or reprint

| Situation | What to do |
| --- | --- |
| Another employee takes over here | Finish any waiting barcode scans and confirm the cart items are saved. Choose **Switch employee**. The next cashier signs in with their own PIN, checks the cart and takes payment. Choose **Lock register** if you are leaving it unattended. |
| Move an unpaid sale to another PC | At the destination register, sign in and open **Register → Unfinished sales**. Find the matching items, total and original register. Choose **Move here**, then review the cart. The original register stops editing that sale. Each PC keeps its own drawer and printer. |
| Move an unfinished shipment before it has a sale | Wait for the shipment draft to save. Sign in as the same employee at the other paired register, find the draft and choose **Continue here**. Review the restored details and get current prices. |
| Payment outcome is unclear | Keep the original sale. If a card request is waiting, open **Unfinished sales → Check card payment** and follow the result. Also check **Saved sales** for the original receipt before collecting money again. |
| Customer needs a receipt copy | Open **Register → Saved sales**, find the paid sale, choose **Open receipt**, then print. This reads the original paid sale. The reprint creates no new charge. |
| A shipping label misprinted | Reopen the original shipment and check the existing label and print status. Reprint the saved label for that box. If the carrier purchase is still uncertain, resolve that purchase first. |

**All Shipments** helps you find a shipment by customer or tracking number and see its saved stage. Record a carrier handoff after counting the boxes and handing them over. [View All Shipments](images/09-shipment-hub.png)

## Take a return

1. Open **Drop-Offs**. With a prepaid shipping label, choose **A shipping label** and scan or type **each box’s own tracking number**. If the customer needs a copy printed, choose **Print the customer’s label from a file**, then match the pages to the physical boxes. **Batch drop-off (mixed carriers)** handles labeled boxes from more than one carrier.
2. With a retailer code, choose **A QR code or return code**. Read the drop-off network named in the customer’s instructions and follow the guidance for that network. A participating location must process the code in its authorized system. If the customer hasn't started the return, choose **No return started yet**.
3. For boxes you actually receive, check the labels, confirm the count, save the return and print the **drop-off receipt**. The receipt records what your store received. The retailer determines the refund.
4. To charge for printing or packing, use the charges on the saved return, select the work done, and choose **Add fees to sale → Add items or take payment**. Add retail items to that same cart and finish one checkout. The paid receipt shows the store charges.

![Drop-off choices for shipping labels and return codes](images/10-dropoffs-returns.png)

## Mailboxes and pickups

- **Receive an incoming package.** Open **Mailboxes**, choose **Receive a package**, and scan or enter its tracking number. Confirm the customer or mailbox and save the package. To release it, find the saved package, verify the authorized recipient, then record collection.
- **Rent or renew a box.** Open the mailbox wall or list, select the box, confirm the renter, and follow the rent or renewal payment shown. Read the written status to distinguish available, occupied, due and overdue boxes.
- **Find a forwarding request.** Open **Mailbox renewals & forwarding**, then **Forwarding**. Under **Saved forwarding requests**, search by name, mailbox or tracking number. Use **All requests** to include completed and cancelled requests. Open the matching record before creating another.
- **Find a customer invoice.** Open **Tools & setup → Customers & invoices**. Select the customer and the issued invoice before recording or checking a payment.

![Mailboxes and incoming packages](images/11-mailboxes.png)

## Customer screens

**Walk-In Line** lets staff load a customer’s check-in into the shipping form. Finish or hold the current shipment first. Select **Load into Ship Form** on the matching ticket, then check the customer’s details. A phone QR code needs the owner to enable the store’s phone kiosk and test it on the customer Wi-Fi. [View the walk-in line](images/14-walk-in-kiosk.png) · [View customer check-in](images/15-kiosk-tablet.png)

**Customer Display (Monitor 2)** shows the cart and customer total on a second screen. Use **Show rate options on customer display** when you want the customer to compare shipping prices. You can also request address confirmation on that display. [View the customer display](images/16-customer-display.png)

## Close the day

Open **More → Close the Store (End-of-Day)**. Review packages awaiting pickup, unfinished sales and pending payments. Count the cash in **each physical drawer** and record its closing count. Review the day’s sales in the Z-report, then check the latest backup and extra-copy status. An employee with the required access can complete the restricted steps.

![End-of-day checklist](images/13-closing-checklist.png)

If a paired register cannot reach the main PC, restore the store connection before continuing a sale or buying postage there. A separately configured and tested backup register can take over according to the store’s recovery procedure. [Shared register setup](Two-Register-Plan.md) · [Automatic recovery](Automatic-Store-Backup.md)
