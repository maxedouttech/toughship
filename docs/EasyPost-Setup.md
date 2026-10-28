# Automatic shipping setup

ShipSimple 2.3 uses the store's explicitly selected, eligible EasyPost carrier accounts. FedEx and UPS remain the daily defaults. USPS and DHL Express require separate owner opt-in. A carrier website sign-in alone does not provide this API connection; FASCnet's underlying FedEx shipping program still needs confirmation at the store.

## Set up once as the owner

1. Open **Store setup** and save the store's actual origin/contact details. Keep the customer's return address separate.
2. Open Register setup. Enter approved tax treatment for every category; enable checks only if accepted. Cards remain unconnected.
3. In EasyPost setup, start in **Test mode**. Save the provider key and the store's linked FedEx/UPS carrier account IDs. The IDs start with `ca_`; they are not a username or printed shipping-account number. Leave unused carriers blank.
4. Confirm that the chosen carrier/provider arrangements permit this store's resale shipping. ShipSimple does not enroll the owner, accept terms or substitute provider Wallet/default accounts.
5. For USPS/DHL, open **More carriers — optional**, choose the actual store-owned supported account and explicitly enable it. USPS in this implementation is one domestic mailpiece, while supported DHL shipments can use true multi-piece Orders. Do not multiply a one-box rate or duplicate one postage label.
6. Choose the installed Zebra ZD421 Windows queue, actual **203 DPI** resolution and **4 × 6 inch** stock. Print and inspect the setup test. DHL compact labels and plain untracked USPS postage require their separate physical acceptance checks. Check USB first; Bluetooth needs its own working Windows queue/output check.
7. Check that **Test mode returns prices**. Test prices stop before payment or label purchase. For a complete no-account rehearsal, use **Quick guide → Open practice workspace**. Later, arrange a controlled live check with the owner: compare the store's actual account prices, check every label/barcode and international document, and check original-result recovery before serving customers. A live label purchase incurs real charges.
8. Configure encrypted backups, keep a separate verified copy and retain the password separately.

The owner must confirm the provider's applicable plan, fees, carrier eligibility and resale terms. Postage, provider fees, optional address services, insurance or pickup services can have separate costs; this app does not promise free API access. Use the current official [plans](https://learn.easypost.com/choose-your-plan), [terms](https://legal.easypost.com/), [FedEx setup](https://docs.easypost.com/carriers/fedex-byoca-guide) and [UPS setup](https://docs.easypost.com/carriers/ups-byoca-guide).

Keys stay in protected local Windows settings. They are never returned in session data, put in browser storage or sent to the hosted preview. Backups include protected settings; do not paste keys into chat or screenshots.

## Daily use

Enter the sender, recipient and every packed box once. Choose the returned service with the store markup and packing included. Review all details, open the linked Register sale and save cash or an enabled check payment. Only the exact saved paid, unrefunded source authorizes postage. An unpaid invoice, checkbox, typed reference or unrelated sale cannot authorize a purchase. Return to the labels, buy once, check each physical output and save the checks.

Supported international shipments need actual per-box contents, quantities, values, weights, HS codes, manufacture countries, signer and applicable export statement before prices. Review returned carrier documents and recipient-paid import duties. The app does not classify goods, file exports or guarantee customs acceptance.

Plain USPS First-Class letter/large-envelope postage explicitly says **No tracking included**. Its postage reference is not a tracking number. Unsupported size/color/format responses stay on hold. Never make duplicate postage; owner reprints require queue and original-use review.

For unsupported services, insurance/declared-value purchase, freight, third-party billing or unaccepted hardware/account paths, use the store's established carrier process. Existing-login completion can be recorded after the exact ShipSimple payment is saved. Do not take that same payment again in Silver.

## Interrupted work

Open the original saved sale/shipment before another attempt. Check payment, original carrier results and the Windows queue. Recovering an original label does not repurchase it. A queued job does not prove physical printing. A register refund does not cancel carrier postage, and a requested carrier refund does not prove approval.

No production carrier account, real purchase/refund, negotiated price, card transaction or physical ZD421 output was accepted during implementation. See the [current feature guide](Counter-Features-2.3.md), [coverage inventory](PostalPoint-Feature-Coverage.md) and [software validation](Validation-Report-2.3.md).
