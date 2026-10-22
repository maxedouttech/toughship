# Buy & print with existing carrier logins

ShipSimple 1.8 guides DHL Express, FedEx, UPS and USPS website shipments without new API accounts. The carrier website creates and charges for postage. Staff keep control of its final purchase and print buttons. ShipSimple records the payment check, purchased tracking numbers and physical label checks locally.

## Staff: follow the large next button

1. Enter the sender, recipient and every box. For international parcels, finish the required contents and customs fields. Get and select the carrier's final quote for all boxes.
2. Choose **Buy & print labels**. Enter the charge in Silver, collect payment, then confirm the exact displayed amount. Add the Silver receipt / ticket number if available. Silver is not connected; this is a staff confirmation.
3. Use the carrier tab already open. Sign in directly there if needed. With helper **0.3.0**, choose **Buy & print**, select the correct box / group and **Fill label details**. Enter any unsupported fields yourself. Check the store's physical shipping location, the customer's separate return address, recipient, every box, service, date, extras and international declarations.
4. Confirm how the labels will be bought and check the carrier total. For USPS multiple boxes, this guide uses one purchased label per box. For other carriers, choose the same grouped or separate method used on their website. The guide does not turn a first-box quote into a group total.
5. Check for any existing carrier confirmation before buying. Click the carrier's final Buy / Pay / Ship button **once**. After success, return to the guide and record the real tracking number and final carrier charge. The helper can read clearly labeled confirmation candidates; refresh its results in the guide and check them yourself. When buying separately, save each box's purchase before moving to the next box.
6. On the carrier website, print the **existing** labels. Choose a supported thermal format and the installed Zebra ZD421 with its matching 4 × 6 stock. Print and check every required customs / invoice document separately. In ShipSimple, check each physical label against its box's tracking number, then save the finished shipment. A checkbox does not print a label.
7. Open the saved shipment / customer receipt. Silver remains the official payment and tax receipt. Give the boxes to the carrier using the store's normal acceptance process.

The guide saves paid progress on this Windows account. Closing the guide or reopening the app does not erase it. **Continue buy & print** resumes the same record. A resumed purchase step requires checking carrier history first, because a missing local confirmation does not mean a purchase failed.

## Printer setup — manager

Install the correct official Windows ZD421 driver, load and calibrate the real stock, and test the physical output. USB is the initial setup path. Bluetooth requires a printing-capable printer configuration and a working Windows queue; seeing a BLE device alone is insufficient. Set the correct printer, paper size and orientation in the carrier's print screen. No driver installation or Windows default-printer change is performed by the guide.

USPS documents **Label Printer Compatible (4 × 6)**. FedEx Ship Manager supports thermal printing; UPS documents 4 × 6 thermal labels. The precise available format depends on the carrier screen/account. MyDHL+ can offer formats that differ from 4 × 6: use the carrier's complete native format on suitable stock / another printer if required. **Never crop, stretch or shrink a barcode to force a label onto the wrong stock.** Ask the manager if the full original label does not fit.

The guide prints through the **carrier's own print screen**. It does not silently print PDFs, download website labels, install a browser print plugin or submit Windows print jobs. Website labels are not automatically archived in ShipSimple; use the carrier's saved original for reprinting. The separate API shipping path retains its existing original-ZPL storage and printer setup requirements.

## If a purchase or print result is unclear

- Choose **I cannot tell whether the purchase worked**. Check the carrier account / shipping history before doing anything else. If a label exists, record that existing purchase; do not buy again. For separate boxes, recover only the box matched to the confirmation and continue with the remaining boxes.
- If paper did not come out, check the printer queue, media and physical output. Reprint the **same** label from carrier history. **Ship Again / create another shipment** can create another purchase; it is not a reprint.
- The stored Silver charge stays fixed after payment. A different actual carrier charge is recorded separately and highlighted; a manager handles any needed customer payment correction in Silver.
- If the customer cancels or a shipment cannot proceed, open **Customer cancelled / cannot continue — manager**. The manager checks / reconciles every carrier label and charge, handles the customer payment in Silver, and records the reason before closing the local workflow. This does not submit a carrier void or refund. Follow up on pending carrier credits separately.

Only one paid guide is active at a time. It blocks another purchase, duplicate manual completion and protected backup creation while unresolved. The frozen paid snapshot cannot be changed by editing the main form. Complete or reconcile the active guide before beginning another customer. Do not remove protected records or holds to work around a problem.

## Helper and verification limits

The extension retains only temporary `activeTab`, `scripting` and exact loopback access. It has no download permission or broad carrier-host access. Paid label data is released only for the selected carrier after payment confirmation. Names / addresses are filled only into clearly identified roles; ambiguous sender fields stay manual. Sign-in, payment-card fields and final purchase / print buttons remain staff actions. Confirmation capture sends bounded tracking / USD candidates and minimal evidence for review, never an automatic purchase assertion.

Carrier pages, account features and printer formats vary. Unsupported layouts remain manual. Synthetic browser fixtures and local tests do not establish live carrier account compatibility, actual account charges, customs acceptance or physical barcode quality. The store's previously deferred signed-in carrier and Zebra trials remain required before counter acceptance.

Official references: [USPS label history and printing](https://www.usps.com/c360/images/ClickNShip/Click-N-Ship%20-%20Shipping%20History.pdf), [FedEx Ship Manager](https://www.fedex.com/en-us/shipping/ship-manager/online.html), [FedEx labels and reprinting](https://www.fedex.com/en-us/shipping/create-shipping-label.html), [UPS thermal printing](https://www.ups.com/us/en/support/shipping-support/print-shipping-labels/thermal-printing-of-labels), [MyDHL+ help](https://mydhl.express.dhl/us/en/help-and-support.html), [Zebra ZD421 support](https://www.zebra.com/us/en/support-downloads/printers/desktop/zd421.html).
