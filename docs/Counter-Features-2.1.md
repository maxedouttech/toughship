# ShipSimple 2.1 counter features

This guide describes ShipSimple 2.1.0. The release validation report records the exact packaged-build evidence. This guide does not claim full PostalPoint parity or live account/hardware acceptance.

## Everyday work

Use **New shipment**, **Register**, **Customers & invoices**, **Shipment history**, **Incoming packages & mailboxes**, or **Labels & product import** from the left navigation. Store setup belongs to the owner. Keep the current manual scale and Zebra ZD421; no new scale, scanner, terminal or receipt printer is required.

For a shipment:

1. Enter the sender and recipient separately.
2. Weigh and measure each packed box; add packing used.
3. Choose a service and review the customer's total.
4. Save payment in Register, return to the shipment, then buy/finish and print the labels.

Do not collect the same new payment in Silver. The exact paid shipment record authorizes postage; an unpaid invoice, checkbox, typed receipt or unrelated sale does not.

## Register and till

Find products by name or keyboard-entered barcode. Resume unfinished sales or find saved receipts. Cash shows change. Checks require owner setup; mixed check/cash payments return change only from cash. There is no connected card processor.

Authorized discounts apply per unit to independent product/service lines and require a reason. Shipping, packing and linked account charges retain their canonical price. Refunds use original receipt quantities/tax; an ordinary product return may explicitly restock. A register refund does not cancel a carrier label.

The owner may require an open till. Till records retain opening cash, cash in/out, refunds and the physical closing count/difference. They do not open a cash drawer or settle money with a bank.

## Customers, invoices and services

Ask permission before saving contact and billing details. Stopping permission prevents new saved work while keeping historical invoices and receipts. Customer profiles are separate from a shipment's sender/recipient fields.

Invoices use approved prices and freeze their tax. Enter the gross amount the customer will pay now; Register collects that exact total without taxing it again. Only saved register evidence reduces the balance. Lost callbacks recover from the paid sale. Refunding a full installment restores its exact portion of the balance. Statements use actual receipt/refund dates and can be printed.

Tracked invoice stock is deducted once at issue, not at each installment. Saved recovery actions check an existing stock record after interruptions. Work that never issued has no balance due. To cancel after payment, refund every installment first, then let the owner finish cancellation and return stock once. Postage remains in New shipment.

Print/copy/scan pricing uses explicit owner prices, pages × copies and approved tax. Take payment, do the work on the store's equipment, then record completion. Explicitly free jobs keep a no-charge state. The calculator does not operate a copier/scanner, receive files or send faxes.

## Shipping options

The default shipping markup is 20%; an owner can replace it with a carrier/service rule, flat fee and optional minimum shipping price. Packing is added once. Saved sizes and optional box codes supply dimensions only; actual packed weight stays manual. Type or scan a saved code and press Enter. The box-code integration passed 18 isolated browser checks; see `output/box-barcodes-browser-result.json`. No new scanner is required.

Automatic FedEx/UPS own-account rates/labels need an eligible EasyPost/carrier connection and live acceptance. Existing carrier website logins remain useful for the guided manual flow. FASCnet access alone is not established as a rate/label integration. DHL/USPS are not claimed as accepted automatic carriers in the active profile.

Optional delivery-address verification shows provider results for review. On-demand tracking works for supported saved EasyPost shipments. Both need the connected provider. Neither guarantees delivery, and no tracking notification is sent to the customer.

International shipments need actual itemized contents for every box before rates: checked HS code, manufacture country, quantity, unit value, net weight, signer and applicable export statement. These details remain with the quote/label request. Changes require fresh prices. This path uses recipient-paid import duties/taxes. The app does not classify goods, file exports or guarantee customs acceptance; staff must review carrier eligibility and required documents.

## Receiving and mailboxes

Receiving records the customer, tracking number, shelf and custody history. Storage charges use explicit owner prices. Charged pickup requires the exact linked paid sale, staff authorization/identity checks and one recorded handover. A shelf card is not postage.

Mailbox rentals use explicit plans and paid Register sources. A positive renewal extends the period only after payment. Document references/expiry checks help store procedures; they do not generate/submit Form 1583 or certify compliance.

Forwarding checks the current rental/authorization, written instructions, approved recipient/destination and held packages, then prepares the ordinary shipping flow. Completion must match the exact paid completed shipment and all boxes before a separate staff physical handoff closes custody. The renewal list shows due dates/manual-contact notes and owner CSV export. No reminder is sent and no card auto-renewal occurs. These integrations passed 43 Node cases and 23 isolated main-app browser checks, including two unequal boxes through the existing-login website workflow, plus five independent refund/void race scenarios. Evidence: `output/mail-services-extras-browser-result.json` and `output/forwarding-race-recheck.json`. These checks did not contact carriers or physical devices.

## Labels and existing equipment

Handling templates make labels such as FRAGILE. Existing-label import accepts supported original portrait 4 × 6 PDFs/PNGs/JPEGs, previews the prepared pixels and queues them through the tested Zebra path. It retains originals and attempt history. It never buys postage or proves the imported file is valid paid postage. Raw ZPL and automatic Letter-page cropping are unsupported. Check the Windows queue and every physical label before retrying.

Staff keep reading the current scale manually. Zebra setup still needs the correct Windows queue, resolution and 4 × 6 stock. Software tests do not establish store USB/Bluetooth connectivity, readable physical output or barcode scanning.

## Owner setup and records

The owner configures store address, approved taxes, prices, carrier connection, staff, printer and backups. Optional individual staff PINs separate Counter and Supervisor access. Staff can clock in/out and record breaks; owner corrections retain originals and a reason. Time reports are not payroll.

Check store readiness summarizes saved setup/unresolved work and opens the relevant screen. It does not test a live printer/carrier or certify the business. Keep a verified encrypted backup copy on a separate drive. The hosted preview does not open local protected customer/payment records.

Register history retains originals and uses bounded checkpoints. A synthetic Windows benchmark reopened 500 sales in 2.553 seconds and 5,000 sales / 15,242 events in 14.558 seconds. At 5,000 sales, ordinary payment measured 473 ms; a checkpoint-boundary payment measured 3,436 ms. These development-PC measurements do not promise store-PC speed or unlimited capacity.

Cards, delivered email/text alerts, bank/accounting/payroll posting, unattended kiosks, simultaneous networked registers, automatic scale/dimensioner drivers and non-Zebra hardware integrations remain unavailable. See [detailed coverage](PostalPoint-Feature-Coverage.md), [staff routine](Counter-Staff-Guide.txt), and the release validation report.
