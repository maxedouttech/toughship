# ShipSimple 2.27.1 — easier setup, longer settings access and USB scale status

## Settings stay open while you work

Owner settings now lock after **30 minutes without activity**. Typing or clicking in an open tool renews an already-valid owner session. Background status checks do not keep it unlocked. Closing owner settings or locking/switching employees still ends owner access. An expired or old request cannot silently unlock settings again. Employee sign-in also respects its separately configured idle limit.

Renewing access does not reload the form or clear its draft. Child tools follow the current deadline, including mailbox prices, staff edits, customer service prices, shipping price rules, backups and discount approval. A discount retains the same approval while its owner lease is renewed; a new unlock or employee change remains a different approval.

## Save and return to the setup guide

Successful single-task saves return directly to the guide: register prices/tax, shipping markup, automatic shipping connection, a verified first backup and a confirmed physical printer test. Saving a printer choice alone does not claim a physical test passed.

Each setup tool has a persistent **Done — back to setup** control. It uses the existing Close action and its busy/draft protections. Register and backup setup changes get a Keep/Discard choice when leaving unfinished. Multi-item tools let you finish several edits before returning. Optional steps can remain pending, with their actual status shown in the guide.

## UPS on a 300 DPI Zebra

The actual **300 DPI ZPL** Windows queue can be used for supported UPS labels on 4 × 6 stock. ShipSimple retains the carrier image and prepares checked native-resolution Zebra graphics. It does not buy replacement postage to reprint an existing label. Existing 203 DPI labels retain their original resolution requirements.

Direct UPS uses its documented GIF format; EasyPost UPS uses an image format selected before rating. Unexpected image geometry or content stops automatic printing and retains purchase recovery. See [UPS 300 DPI guide](UPS-300-DPI.md) for exact format limits and physical acceptance. Inspect and scan a real label on the store printer before relying on it.

## A scale connection you can see

After sign-in, ShipSimple checks for one scale already approved in this browser. It can reconnect even if an older app did not save its own preference. An explicit Disconnect stays off until you choose to connect again.

While Chrome's chooser is open, the app says **Choose scale in browser** and explains the blue Connect button. Once the device opens, the app says **USB scale connected**. That connection is shown separately from receiving a usable weight. The box action explains whether to finish connecting, put a box on the scale, wait for it to settle or weigh again. Only a fresh positive steady weight can be applied to the chosen box.

Use **Test scale** beside the USB controls, or **More tools → Printers & equipment → Package scale → Test USB scale**, to compare a live weight with the scale display. The test never changes shipment weights. Only a fresh, steady reading enables the explicit display-match confirmation, which saves a local human check for this PC. Cancelling or closing makes no shipment change.

If a real scale still fails, open **Scale connection help → Copy scale connection details**. This copies its connection/report description for support; it does not include customer details, addresses, employee PINs or raw weight values. The hardware report must be confirmed on the store's individual scale; a browser permission marked Paired is not proof of a received reading.

The [validation report](Validation-Report-2.27.1.md) separates local software tests from physical scale, printer and live carrier acceptance. The existing download link is updated in place for this release.

## Carrier prices stay while you edit

Entered prices, services and rate types remain visible when you change addresses or boxes. Shipment changes remove the old selection and show that the price needs checking. After checking the carrier, choose **I checked this price again**, or the clearly named all-box total action for a multi-box shipment. An unchanged valid quote needs no additional confirmation. Changing only service wording or rate type does not extend an expired price. The 20% markup is applied once.

## Clearer scrolling and menus

Postage prices keep their title and Back control separate from the scrolling price list. More tools uses aligned icons, titles and descriptions, and Reports stays together as a whole word.
