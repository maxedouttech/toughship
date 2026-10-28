# Automatic FedEx and UPS shipping

ShipSimple 1.16 adds a connection to EasyPost alongside the existing carrier-website option. This is an independent ShipSimple implementation inspired by a simpler shipping workflow; it does not contain PostalPoint code, branding or services.

## Before connecting

The store must have its own approved carrier accounts connected in EasyPost. Confirm that EasyPost and the carrier agreements permit this pack-and-ship business to resell shipping using those accounts. Never substitute EasyPost's default discount or Wallet accounts when marking up shipping for customers.

EasyPost currently publishes a bring-your-own-account baseline of $20 per month plus $0.08 per label, with postage separate. A store's resale arrangement can require different terms. Confirm eligibility and the applicable price directly before enabling live use. ShipSimple does not create an account, enroll in a plan or accept an agreement on the owner's behalf.

Sources checked October 27, 2026: [EasyPost plans](https://learn.easypost.com/choose-your-plan), [API terms](https://legal.easypost.com/), [FedEx account setup](https://docs.easypost.com/carriers/fedex-byoca-guide), [UPS account setup](https://docs.easypost.com/carriers/ups-byoca-guide).

## One-time manager setup

Use the Windows app's Store setup. Save the store's actual shipping location and contact details. Connect EasyPost using the store's API key and explicitly choose the store's FedEx and/or UPS carrier account IDs. These IDs identify linked accounts; they are not the carrier's website username or shipping account number.

Use a test connection first. Test results are marked and cannot be used to charge a customer or buy postage. FedEx and UPS negotiated account pricing requires production access, so passing simulated or test checks does not establish live FASC/ASO price parity.

Keys remain in the local Windows protected settings. They are never returned in the public session response, placed in browser storage or sent to the hosted preview. Encrypted backups include protected settings; keep the backup password safe.

Select the Zebra's Windows print queue, its actual resolution and 4 by 6 inch stock. Print and inspect the existing setup test before enabling purchases. Initial EasyPost label support is for 203 DPI ZPL. Bluetooth operation and physical ZD421 acceptance require a store test.

## Daily use

Enter the sender, recipient and every box. When automatic shipping is connected, ShipSimple requests eligible FedEx/UPS prices using only the chosen store accounts. The customer price adds the saved markup once and packing once. Select the service, check details, collect payment in Silver, then confirm payment to buy and print. Save the Silver ticket number for reporting.

A multi-box quote uses a real grouped EasyPost Order and each box's own weight and dimensions. It does not multiply the first box's rate. Each purchased box must have its own tracking number and saved label. See [EasyPost Orders](https://docs.easypost.com/docs/orders).

This first connection handles ordinary domestic parcels in your own packaging. Declared value or extra insurance, international customs and 300 DPI labels currently use the carrier website. International shipments require itemized customs per box before EasyPost creates its immutable quote object. Unsupported services or options show a clear explanation rather than quietly omitting them.

If a purchase is interrupted, check the saved shipment and the carrier account before creating another label. A manager can retrieve the original EasyPost labels for the exact saved shipment without buying postage or printing again. Only a complete, checked label group clears its hold. Original labels are saved locally for reprinting. A sent print job does not prove a physical label printed, and a submitted refund does not prove the carrier approved it.

## Verification limits

No production EasyPost key, linked store account, real purchase or physical printer test was available during this implementation. Automated fixtures prove application behavior under controlled responses. They do not establish account eligibility, actual negotiated prices, carrier acceptance or successful physical printing. The hosted link is a layout/price-entry preview; protected records and provider connections use the Windows app.
