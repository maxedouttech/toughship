# Copy carrier prices into ShipSimple

Use **ShipSimple 1.11.0** and **Carrier Helper 0.6.0** on the Windows counter computer. The helper can copy supported visible **DHL, FedEx, UPS and USPS** quotes using the carrier website you already use. No new API account is needed.

## Start with one customer

1. Open **one ShipSimple tab** at `http://127.0.0.1:4173` in Chrome or Edge. Open the carrier in the **same browser profile**. The preview inside a different app/browser has a separate connection.
2. Enter the customer and recipient in ShipSimple. Check the store shipping ZIP, destination city and postal code, ship date, declared value and boxes.
3. On the carrier website, enter the shipment and get its quote as usual. Check every box. Leave the shipment details and final **USD** prices visible.
4. Click the ShipSimple helper beside the browser address bar. Turn on **Also copy [carrier] prices and show our 20% markup**. This also starts automatic box copying for that tab.
5. Return to ShipSimple. Look for **Prices copied from [carrier]**. If several services appear, click **Use [service]** for the service the customer wants. Click **Select quote** when the details and price are correct.

The helper connects one carrier tab to the current customer. To change carriers, turn automatic copying off in the first carrier tab, then turn it on in the next carrier tab.

## Know what the numbers mean

The carrier cost stays separate from the store's charges. At the current **20% markup**, a **$100.00 carrier cost becomes $120.00**. A **$104.73 cost becomes $125.68** after rounding once to cents. Packing and a saved handling fee are added separately, once. Copy the resulting customer total to Silver; do not add the packing charge again there.

These are **website estimates**. A public website price does not establish a business-account discount. Check the carrier account, service, extras and final purchase total before buying the label. A manager can change the saved markup; the customer price uses the saved setting.

## If ShipSimple is waiting

The helper needs visible proof of the route, both cities and postal codes, ship date, every box, whole-shipment goods value and a clear final USD price. FedEx, UPS and USPS also need clearly labelled visible packaging, insurance, signature and **home or business delivery** options. The home/business choice must match ShipSimple so a residential charge cannot be missed. These automatic prices cover customer/own packaging with no requested signature or extra shipment protection. Unsupported pages or missing details stay paused.

If ShipSimple shows **Check shipment**, correct the difference and get a fresh carrier quote. An estimate for different details cannot become the usable quote. Names, phone numbers, street addresses and declared values in ShipSimple stay as entered; only box measurements and a matching shipping estimate are copied automatically.

When copying pauses, ShipSimple shows a short explanation of the missing carrier details. Follow that message, then get fresh carrier results. If the page cannot show the requested proof, enter the checked final price manually.

When the carrier recalculates after a change, the old automatic price is cleared. If the refreshed amount is identical and ShipSimple keeps waiting, check the new shipment and total on the carrier website, then switch automatic prices off and on to read it again.

If the carrier keeps important details on a different page, or the layout is unsupported, use its displayed final USD total and enter the price in ShipSimple. The existing **Browser helper → Prepare this shipment → Fill → Read → Review** flow also remains available. Do not use a base rate, subtotal, first-box price or an amount shown before extra charges as the complete shipping cost.

The inspected **FedEx guest rate calculator** supports **Your Packaging**, pounds/inches, drop-off and no pickup, signature, non-standard packaging or added liability options. Its baseline quote has **no additional declared value**; leave ShipSimple's declared value blank or zero for that baseline. A requested declared value or extra needs a checked manual price. The visible FedEx result must confirm the selected shipping day, package count and combined weight. Changing the native form removes its old rates until fresh results are requested.

## More than one box

Use one recipient, service and shipping date for a shipment of **1–20 boxes**. Enter each box's full packed weight and outside dimensions in **lb/oz** and **inches** on the carrier website. A quantity of two means two boxes, each with the row's full weight and dimensions; different rows retain their own measurements.

Automatic price copying requires a visible **whole-shipment total covering every box**. It never multiplies a first-box price by the number of boxes. If a carrier quotes only one box at a time, use the existing separate-box **Read → Review** flow, or enter the checked combined price manually. This is particularly useful for one-package USPS forms.

## Stop copying

Click **Stop automatic updates** in ShipSimple, or switch copying off in the helper. Changing the customer, shipment details or a manual price stops copying. Reloading or closing either connected page, losing the connection, starting paid shipping work or reaching ten minutes also stops it. It never restarts by itself.

## Buy and print after Silver payment

Select the checked quote, copy the customer total to **Silver**, collect payment and enter the Silver ticket number. Follow **Buy & print labels** and confirm payment before buying postage. Use the carrier's own purchase button once, then print its original label on the **Zebra ZD421** with the supported **4 × 6 inch** stock/format. Check every physical label and tracking number.

Automatic price copying does not collect payment, enter a Silver sale, purchase postage or print labels. If a purchase is uncertain, check the carrier's shipment history before buying again. For a printing problem, reprint the existing label.
