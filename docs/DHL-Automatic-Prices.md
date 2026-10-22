# Automatically copy DHL shipping prices

For **ShipSimple 1.12.0 / helper 0.7.0**, use [the four-carrier comparison guide](Automatic-Carrier-Prices.md). Enter or copy the boxes into ShipSimple first, then enable price copying. Comparison checks each carrier against the existing ShipSimple boxes and does not replace them. To copy measurements from DHL first, use box-only copying before turning on prices. The instructions below describe the original DHL release.

Use local **ShipSimple 1.10.0** and **Carrier Helper 0.5.0**. Your existing DHL website login is enough. You do not need a new account or an API key for this feature.

## Start copying

1. Open **one ShipSimple tab** at `http://127.0.0.1:4173` in the same Chrome or Edge profile as DHL. The preview inside a separate app/browser is a different session.
2. Enter the customer and recipient in ShipSimple. Check the store shipping ZIP, destination city/postal code, ship date, box measurements and declared/customs value.
3. On DHL, enter the shipment as usual. Use **lb** and **in** for every box. Get the quote using DHL's own button. Leave **Delivery options** and the complete shipment summary visible.
4. Click the ShipSimple helper beside the browser address bar. In **Get prices**, turn on **Automatically fill ShipSimple from this DHL tab**. Then turn on the separate **Also copy DHL prices and show our 20% markup** option.
5. Return to ShipSimple. **Prices copied from DHL** shows the DHL cost and customer estimate. If several services appear, choose the service the customer wants. Click **Select quote** to use it.

The price option also needs complete visible DHL route, ship date, box count/measurements, goods value and USD totals. If required details are missing, ShipSimple clears earlier automatic prices and waits. It does not guess a hidden total or multiply one box's price by the box count.

## Check the price

ShipSimple keeps DHL's carrier cost separate from the store's charges. With the current **20% markup**, a **$100.00 DHL cost becomes $120.00** before packing and any Silver tax. **$132.76 becomes $159.31** after the percentage is rounded once to cents. Packing is added separately, once; do not add it again in Silver. A manager's saved markup or handling-fee change affects the displayed calculation.

The price is a **DHL website estimate**. A visible public price does not prove a business/account discount. Check the final total, extras and account on DHL before buying the label.

If DHL is quoting a different route, city, date, box or goods value, ShipSimple shows **Check shipment**. You can read the estimate, but it cannot become the usable carrier quote until the details match. Correct the shipment, request a fresh DHL quote, then turn automatic copying on again if it stopped.

Automatic prices currently cover supported ordinary goods in customer/store boxes. Extra shipment protection, requested signatures, documents, PO Boxes and carrier packaging need a checked price entered manually. International shipments also need the customs confirmation and matching complete-shipment customs value. Complete all required customs and label details on the carrier website.

After changing the shipping day on DHL, automatic copying waits for refreshed price evidence. If DHL finishes with the identical displayed amount and ShipSimple stays waiting, check the new day and total on DHL, then switch the price option off and on to read that current estimate again.

## More than one box

Enter each box's packed weight and outside size on DHL. A quantity of two creates two boxes with that row's full per-box weight and size; different rows keep their own measurements. ShipSimple supports **1–20 boxes** for one recipient, service and shipping date. It uses a visible **whole-shipment total**, not the first box's price. Check that DHL includes every box before charging the customer.

## Stop or enter a price yourself

Click **Stop automatic updates** in ShipSimple, or switch the option off in the helper. Starting another customer, editing shipment details or the DHL price/service in ShipSimple, reloading/closing either bound page, a lost connection, payment protection or expiry stops the connection. It lasts at most ten minutes and never restarts itself. Turn it on again for the current customer only when wanted.

For an unsupported page or extra, use the carrier's displayed final USD total: choose its service and type that total in ShipSimple, or use the existing **Browser helper → Prepare this shipment → Fill → Read → Review** flow. Manual **Copy DHL box details to ShipSimple** still copies only measurements and asks you to review them; box-only copying needs app 1.9.0/helper 0.4.0 or later.

## Buy and print after payment

Select the checked quote, copy the customer price to **Silver**, collect payment, and enter the Silver ticket number. Then follow **Buy & print labels** and confirm payment. Staff use the carrier's purchase button once and print the original carrier labels on the installed **Zebra ZD421** using supported **4 × 6 inch** stock/format. Check each physical label and tracking number before saving completion.

Automatic copying does not pay for postage, enter a sale in Silver, click a purchase/print button, or prove that a physical label printed. If a purchase is uncertain, check carrier history before buying again. Reprint an existing label to fix a printing problem.
