# Automatic shipping setup

ShipSimple 2.3 uses the store's explicitly selected, eligible EasyPost carrier accounts. FedEx and UPS remain the daily defaults. USPS and DHL Express require separate owner opt-in. A carrier website sign-in alone does not provide this API connection; FASCnet's underlying FedEx shipping program still needs confirmation at the store.

## Try a sample shipment first

1. Open **Store settings → Shipping → Test rates & print a label** with your owner PIN.
2. Paste a **Test API Key** from your EasyPost dashboard and choose **Get test rates**. ShipSimple uses a sample 1 lb box and applies the store’s shipping markup. You can see the carrier rate, markup, and sample customer total for each service.
3. Pick a service and create one test label. The carriers and services available in Test mode can differ from your live accounts. EasyPost generates test labels that are invalid for shipping. [EasyPost Test Environment](https://support.easypost.com/hc/en-us/articles/360044353331-Test-Environment)
4. Load **4 × 6 inch** stock in this register’s selected Zebra ZD421. Choose **Print one test label**, then check the printer for a complete label marked **TEST ONLY – NOT POSTAGE**. A Windows queue confirmation means the job was sent to Windows. Look for the actual label before running another test.

This test uses no customer details and creates no sale, payment, or live postage. The test key is held in memory for the test and kept separate from the saved live shipping connection. If Windows has no selected Zebra queue, open **Zebra label printer** in Shipping settings to choose it. The sample print supports both 203 and 300 DPI. ShipSimple fits UPS test images onto 4 × 6 stock when EasyPost supplies a 4 × 7 PNG.

## Set up live shipping as the owner

1. Open **Store setup** and save the store's actual origin/contact details. Keep the customer's return address separate.
2. Open Register setup. Enter approved tax treatment for every category; enable checks only if accepted. Cards remain unconnected.
3. In **Automatic shipping**, save the EasyPost Production key and the store’s linked FedEx/UPS carrier account IDs. IDs start with `ca_`. Leave unused carriers blank.
4. Confirm that the chosen carrier/provider arrangements permit this store's resale shipping. ShipSimple does not enroll the owner, accept terms or substitute provider Wallet/default accounts.
5. For USPS/DHL, open **More carriers — optional**, choose the actual store-owned supported account and explicitly enable it. USPS in this implementation is one domestic mailpiece, while supported DHL shipments can use true multi-piece Orders. Do not multiply a one-box rate or duplicate one postage label.
6. Choose the installed Zebra ZD421 Windows queue, actual **203 DPI** resolution and **4 × 6 inch** stock. Print and inspect the setup test. DHL compact labels and plain untracked USPS postage require their separate physical acceptance checks. Check USB first; Bluetooth needs its own working Windows queue/output check.
7. Arrange a controlled live check with the owner. Compare the store's account prices, check every label, barcode and international document, and check original-result recovery before serving customers. A live label purchase incurs real charges. For a rehearsal without any account, use **Quick guide → Open practice workspace**.
8. Configure encrypted backups, keep a separate verified copy and retain the password separately.

The owner must confirm the provider's applicable plan, fees, carrier eligibility and resale terms. Postage, provider fees, optional address services, insurance or pickup services can have separate costs; this app does not promise free API access. Use the current official [plans](https://learn.easypost.com/choose-your-plan), [terms](https://legal.easypost.com/), [FedEx setup](https://docs.easypost.com/carriers/fedex-byoca-guide) and [UPS setup](https://docs.easypost.com/carriers/ups-byoca-guide).

Saved live keys stay in protected local Windows settings and are included in protected backups. ShipSimple never returns keys in session data or puts them in browser storage. Use the local Windows app for entering keys.

## Daily use

Enter the sender, recipient and every packed box once. Choose the returned service with the store markup and packing included. Review all details, open the linked Register sale and save cash or an enabled check payment. Only the exact saved paid, unrefunded source authorizes postage. An unpaid invoice, checkbox, typed reference or unrelated sale cannot authorize a purchase. Return to the labels, buy once, check each physical output and save the checks.

Supported international shipments need actual per-box contents, quantities, values, weights, HS codes, manufacture countries, signer and applicable export statement before prices. Review returned carrier documents and recipient-paid import duties. The app does not classify goods, file exports or guarantee customs acceptance.

Plain USPS First-Class letter/large-envelope postage explicitly says **No tracking included**. Its postage reference is not a tracking number. Unsupported size/color/format responses stay on hold. Never make duplicate postage; owner reprints require queue and original-use review.

For unsupported services, insurance/declared-value purchase, freight, third-party billing or unaccepted hardware/account paths, use the store's established carrier process. Existing-login completion can be recorded after the exact ShipSimple payment is saved. Do not take that same payment again in Silver.

## Interrupted work

Open the original saved sale/shipment before another attempt. Check payment, original carrier results and the Windows queue. Recovering an original label does not repurchase it. A queued job does not prove physical printing. A register refund does not cancel carrier postage, and a requested carrier refund does not prove approval.

No production carrier account, real purchase/refund, negotiated price, card transaction or physical ZD421 output was accepted during implementation. See the [current feature guide](Counter-Features-2.3.md), [coverage inventory](PostalPoint-Feature-Coverage.md) and [software validation](Validation-Report-2.3.md).
