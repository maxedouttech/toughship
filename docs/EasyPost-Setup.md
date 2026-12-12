# EasyPost rates and labels

Use the store’s approved EasyPost carrier accounts to get rates and buy labels in ToughShip. If the store buys postage on carrier websites instead, follow the [website shipping guide](Guided-Buy-Print.md).

## Try a sample without buying postage

1. Sign in with owner access and open **Store settings → Shipping → Test rates & print a label**.
2. Paste the key from **Test API Keys** in the EasyPost dashboard. Select **Get test rates**. The sample is a 1 lb box from San Francisco to Redondo Beach. Compare the carrier rate, store markup and customer total.
3. Pick a service, then choose **Create test label**.
4. Load 4 × 6 stock in the selected Zebra. Choose **Print one test label** and inspect the physical output. If the printer is missing, open **Zebra label printer** in Shipping settings and select this PC’s Windows queue.

The test uses sample addresses and a temporary test key. It creates no store sale, payment or live postage. Supported test prints use a 203 or 300 DPI Zebra. Use a live account only when the owner intends to buy postage.

## Connect a live account

1. Save the store’s physical shipping origin and contact information in **Store settings → Your store**.
2. Open **Store settings → Shipping → Automatic shipping rates & labels**. Enter the EasyPost **Production** key and the eligible account IDs for the store’s carriers. The IDs start with `ca_`. Leave unused carriers blank. Confirm the store’s account and resale terms with its provider.
3. Review the optional USPS and DHL Express settings before enabling them. The EasyPost adapter handles a single domestic USPS mailpiece. For a supported multi-box shipment with other carriers, enter each box separately and confirm the quoted total covers them all.
4. Set up the label printer and inspect its physical test label. For automatic **ZPL** labels, this EasyPost adapter supports UPS at 203 or 300 DPI and other supported carriers at 203 DPI. A Windows image-printing queue uses a separate format. Check the selected service, format and queue together. DHL compact labels and untracked USPS postage require additional acceptance checks. [Printer setup](zebra-printing.md) · [UPS at 300 DPI](UPS-300-DPI.md)
5. Check account rates, markup, barcode readability and required customs documents using the store’s actual configuration before serving customers. A sample label cannot be used for shipping.

## At the counter

Enter sender, recipient and every packed box. For international destinations, complete the required contents, values, weights, countries of manufacture and customs details. Select the service and review the marked-up customer price and packing charges. Complete the **linked sale** in Register using an enabled payment method. Continue from the saved paid receipt to buy and print the labels.

If a payment, purchase or print is interrupted, reopen the original record and check its status and the Windows queue. Reprint the existing label for a misprint. A customer refund and a carrier postage void are separate actions. Plain USPS postage marked **No tracking included** has no tracking number.

See the [store setup guide](https://github.com/maxedouttech/toughship/blob/v1.0.3/docs/SETUP-AND-API-KEYS.md) for payment terminals and backups.
