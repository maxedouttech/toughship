# Automatic FedEx and UPS shipping

ShipSimple 2.0 connects EasyPost to the store's explicitly selected FedEx and/or UPS accounts. The daily counter stays four steps, and its local cash/check register replaces Silver for new sales. This implementation uses ShipSimple branding and code; it does not contain PostalPoint software or services.

## Before connecting

The store must have its own carrier accounts linked in EasyPost, and its carrier/provider arrangements must permit this pack-and-ship business to resell shipping. Confirm eligibility directly. ShipSimple does not substitute default discount/Wallet accounts for a selected store account, create an account, enroll in a plan or accept terms for the owner.

EasyPost publishes a bring-your-own-account baseline of **$20 per month plus $0.08 per label**, with postage separate. A resale arrangement may require different terms. Confirm the applicable price and approval before enabling production use.

Primary sources checked October 27, 2026: [EasyPost plans](https://learn.easypost.com/choose-your-plan), [terms](https://legal.easypost.com/), [FedEx account setup](https://docs.easypost.com/carriers/fedex-byoca-guide), [UPS account setup](https://docs.easypost.com/carriers/ups-byoca-guide).

## One-time manager setup

1. Open the **Windows app → Store setup**. Save the actual store shipping location and business contact details. The customer's return address remains separate.
2. Choose **Open register setup**. For products, packing, postage and services, enter the store's approved tax percentage or explicitly choose **No tax / exempt**. Save the register settings. Checks are optional; card payments are not connected.
3. In the EasyPost section, choose test mode first and enter the store's EasyPost API key. Choose the linked store-owned FedEx/UPS carrier accounts, or enter their EasyPost carrier account IDs. These IDs are not a carrier website username or the printed shipping account number. Complete the provider's current carrier-linking steps, including FedEx verification where required.
4. Confirm that the selected accounts are approved for resale, then save. Only the selected supported carriers are used. A manager can disconnect the provider to return to the carrier-website workflow.
5. Test a complete shipment and compare the returned service, package count and cost. Test results are marked and cannot be used for customer payment or postage purchase. Production negotiated rates require a later check against the store's actual accounts; a simulated/test result does not prove FASC/ASO price parity.
6. Select the Zebra's Windows print queue, actual resolution and **4 × 6 inch** stock. Print and inspect the setup test. Automatic EasyPost labels initially require **203 DPI ZPL**. Check physical output and barcode readability before enabling purchases. Begin with USB; Bluetooth needs its own successful installed Windows queue and physical test.
7. Set encrypted backups and retain an off-PC copy. Switch to production only after the account/printer acceptance checks are complete.

Keys are saved in local Windows-protected settings. The app does not return them in public session data, store them in browser storage or send them to the hosted preview. Protected backups include settings; keep the backup password separately. Never paste keys into chat, source files or screenshots.

## Daily use

1. **Addresses:** enter the sender's name, phone and return address, then the separate recipient's name, phone and delivery address. Complete the contacts before requesting rates.
2. **Boxes:** enter every packed box's own weight and outside dimensions, then any packing charges.
3. **Shipping options:** choose a returned service. ShipSimple applies the saved markup once and packing once. A relevant shipment change invalidates old prices and requires fresh rates.
4. **Payment & labels:** review the shipment, open its linked ShipSimple register sale and collect cash or a manager-enabled check. The register applies the saved approved tax rules. Wait for the durable **PAID** receipt, then return to buy and print the reviewed labels. A checkbox, typed transaction number or unrelated sale cannot authorize postage purchase. A refunded source charge cannot authorize a new purchase.
5. Check the correct physical label for every box, attach it to the matching box and save the finished shipment. Print the saved register receipt for the customer when needed.

The register receives canonical shipment/packing charges, so they are not marked up again there. Silver ticket numbers on old records remain historical. Do not collect a second payment in Silver for a new ShipSimple sale.

A multi-box request uses a real grouped EasyPost Order with each box's measurements; it does not multiply the first box's price. Each purchased box needs its own tracking number and original label. See [EasyPost Orders](https://docs.easypost.com/docs/orders).

## Supported boundaries and website fallback

This connection currently handles supported ordinary domestic US parcels in the store's own packaging. International/customs, extra declared-value/insurance purchase, unsupported services and automatic 300 DPI labels are blocked in this provider path. A complete per-box customs and value contract is required before adding international automation.

Use the carrier website for those shipments. The FedEx button opens FASCnet, whose actual shipping program still needs to be identified; UPS opens its website. Enter the actual carrier cost before store markup for all boxes, collect the linked ShipSimple register payment, then complete the carrier purchase/labels there and save the tracking here. Existing website logins do not by themselves provide automatic account access in this connection.

## Interrupted payment, purchase or printing

Open the original saved sale/shipment before retrying. Check whether the sale is already paid, whether the carrier already purchased the shipment, and what remains in the Windows print queue. Never delete protected records to clear a hold.

A manager can retrieve original EasyPost labels for the exact saved shipment without buying or printing again. Only a complete checked label group clears a recovery hold. Saved originals can then be reprinted deliberately. A queued print does not prove physical output. A register cash refund does not cancel a carrier label, and a requested carrier refund does not establish approval.

## Verification limits

No production EasyPost account purchase or physical ZD421 acceptance was performed during implementation. Isolated fixtures verify controlled application behavior, not eligibility, actual negotiated rates, carrier acceptance, barcode scanning or physical printing. Card processing and delivered email/SMS are not connected. The hosted link previews the layout and manual calculations; provider connections, saved sales, protected records and printing require the Windows app. See [2.0 verification](Validation-Report-2.0.md).
