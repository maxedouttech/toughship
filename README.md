# ShipSimple 2.44.3 — Windows pack-and-ship counter

ShipSimple runs locally on Windows 11. Shared registers use one store record while each keeps its own printer and cash drawer. Check the version-specific validation report for tested behavior and remaining real-store acceptance.

The 2.44.3 preview adds Stripe Terminal refunds from saved receipts, masked card receipt details, and a way to start a separate sale while an uncertain card payment stays held for review. **Reports → Close the day** brings together drawer differences, saved card refunds, Square deposits and carrier bills. See the [2.44.3 feature guide](docs/Counter-Features-2.44.3.md) and [Square Terminal setup](docs/Square-Terminal.md).

Version 2.43.0 introduced Square Terminal payments and a separate Square Sandbox sample.

Version 2.42.2 adds an EasyPost test inside Shipping settings. Try a sample box, review rates with the store markup, and send a clearly marked 4 × 6 test label to this register’s Zebra. See the [feature guide](docs/Counter-Features-2.42.2.md) and [version-specific validation](docs/Validation-Report-2.42.2.md).

Customer cards now open their original account history. Carrier pickups offer a saved checklist for scanning every box before a deliberate handover. Reports compare completed days across the store or one register, with matching spreadsheet downloads. These tools preserve unfinished sales and keep each register's drawer and printer separate.

ShipSimple is a local Windows 11 shipping counter and register for a small pack-and-ship store. Its daily counter shows **sender, recipient, boxes and shipping options together**, with large controls and separate customer return and delivery addresses. **ShipSimple's saved paid receipt replaces Silver as the payment record for new shipments.** Old Silver ticket references remain historical.

FedEx and UPS are the daily defaults; the owner can explicitly enable supported USPS/DHL accounts. A manager can connect EasyPost to explicitly selected, resale-approved store carrier accounts for supported domestic and international rates and labels. Without that connection, staff use existing FedEx/FASCnet and UPS shipping websites and enter the actual carrier cost before markup. FASCnet's underlying shipping program still needs store confirmation. Website sign-in alone does not guarantee automatic rates.

The default 20% markup is applied once to carrier cost; selected packing charges are added once. The register applies the manager's approved tax settings. Multi-box shipments retain every box's own weight, dimensions, tracking number and label. Test prices cannot be sold. New postage purchases require an exact saved, paid and unrefunded register source line.

This version retains the earlier service-payment safeguards during fee waivers, price corrections and rental closure. Store health & support, bounded original receipt and report reads, and the direct path back to a saved shipping sale after a PIN lock remain available. Other existing tools include measured history capacity, optional employee permissions and exact refund/discount approvals, direct clock actions, scan-first stock receiving, consistent Stop selling / Restore item controls, and reviewed batches of retail price tags. Quick-shipping payment requires deliberate button activation; scanning or pressing Enter in the cash field cannot complete payment. Private owner, report, customer and label results remain bound to the original employee and approval. Mail pickup and rental saves recheck the original payment through the final protected save; an old settings submission cannot adopt a newer employee's approval. Reopening a tool checks current access; accepted work stays saved. Restoring unfinished work never takes payment, buys postage or prints. The [54-item implementation plan](docs/implementation/Implementation-Plan.md) distinguishes these delivered tools from work still being built or verified.

Version 2.35.0 adds protected history archiving and a safe retired-item list. Owner settings include Saved history & space; stopped zero-stock items can free working catalog slots without losing their original receipts, barcodes or stock history.

Version 2.26.2 makes **employee setup continue directly to sign-in and Prices & tax**, restores a clear way back after Finish later, and fixes the hidden store-check window. USB HIDPOS scale readings and automatic Windows printer discovery are included. Physical scale and printer acceptance still require the store equipment. See the [current feature guide](docs/Counter-Features-2.26.2.md).

Version 2.25.3 adds a clearer **color-coded mailbox wall**: green available, blue occupied, amber renewal soon, red overdue or payment attention, and gray not in use. Text labels and a matching legend explain the colors. See the [current feature guide](docs/Counter-Features-2.25.3.md).

Version 2.25.2 fills **standard box and envelope measurements** when selected. Known dimensions fill for the selected package without changing its actual weight; envelopes still need their packed thickness. See the [current feature guide](docs/Counter-Features-2.25.2.md).

Version 2.25.1 makes **Save recipient for next time** one visible checkbox. Checking it saves the entered name and address immediately and shows confirmation. See the [current feature guide](docs/Counter-Features-2.25.1.md).

Version 2.25.0 adds clear **item discounts in dollars or percent**, exact savings previews and receipts, plus a calmer **employee sign-in screen** with an on-screen PIN pad and a separate owner setup link. See the [current feature guide](docs/Counter-Features-2.25.0.md).

Version 2.20.0 replaces the confusing device checklist with **Printers & equipment**: four clear choices with one guided check at a time. Unfinished customer/invoice and prepaid drop-off forms gain clear leave/discard choices and resume after employee PIN entry. The practice workspace now has a working sample employee sign-in. See the [current feature guide](docs/Counter-Features-2.20.0.md).

Version 2.19.0 refines daily ease of use: the top cart opens its sale directly, Help retains all four working task cards, saved-address choices are clearly optional, and blank shipping no longer suggests an unnecessary printer setup. Return receipts and item Save/Cancel are easier to reach. Mailbox pricing stays in setup and item reports accept exact barcodes or unique full names. See the [current feature guide](docs/Counter-Features-2.19.0.md).

Version 2.18.0 keeps unfinished shipping, return, retail and mailbox work through an employee switch or lock, with controls inside the working screen and a direct return after PIN entry. Entered cash stays with the same unchanged sale on this register. Moved mailbox rent is matched to its existing paid receipt automatically, and interrupted return saves recover the original request before any retry. See the [current feature guide](docs/Counter-Features-2.18.0.md).

Version 2.17.0 improves **Register** with visible employee/register/drawer context, a clearer cart and payment area, and direct **Unfinished sales** and **Saved sales** actions. Moving an unpaid sale preserves its items, tax, total and valid task links; payment belongs to the employee and register that complete it. Separate drawer totals and Zebra destinations remain protected. New strict PIN, paired TLS and browser tests exercise competing moves, interrupted replies and real return-fee links. See the [current feature guide](docs/Counter-Features-2.17.0.md).

Version 2.16.0 finished the shared theme and added the employee PIN screen, visible employee name, Switch employee and Lock register. Sales and returns retain authenticated identities through delayed saves. Sign-in stays separate from the time clock. See the [2.16 feature guide](docs/Counter-Features-2.16.0.md).

Version 2.15.0 added the visible Current sale cart and direct printing/packing charges on received returns, without retyping or mixing unrelated sales. See the [2.15 feature guide](docs/Counter-Features-2.15.0.md).

Version 2.14.1 refined returns with field-level help, clear edit mode, direct label-print return navigation, simpler carrier pickup and receipts with repeated references. The illustrated first-time setup guide supports a new main PC or another register joining the store. **Returns** separates prepaid labels from partner-only QR codes; receiving a package does not create postage or a retailer refund. See the [2.14.1 feature guide](docs/Counter-Features-2.14.1.md).

Version 2.13.0 refines the interface after a full workspace walkthrough: optional floating hints, clearer register field focus and item controls, protected unfinished supplier/order/mailbox-paperwork forms, stable order-line labels, better settings search and wrapping tool tabs. Hints do not change the size of the form or perform an action. See the [2.13 feature guide](docs/Counter-Features-2.13.0.md).

Version 2.12.0 adds a **Mailbox wall**: each saved mailbox appears as a numbered door showing rental status, the current customer and recorded waiting packages. Owners can arrange the rows, move boxes and add gaps to match their real wall. The same layout is shared by connected registers and included in encrypted backups. Choose a door to open the existing rental flow, or switch to List. See the [current feature guide](docs/Counter-Features-2.13.0.md).

Version 2.11.0 adds **Reports** in More tools, with sales by day, item, category, register and payment type, refund details, current stock and stock history. **View item report** in Items & stock opens one product’s saved history. Reports support dates, all or one register, spreadsheet downloads and print previews. **Ready-made emails & receipt messages** in Store settings offers five useful email examples and three receipt messages; owners can use the supplied wording, preview it, customize the safe text or restore defaults. Email delivery still needs the store’s configured email connection. See the [current feature guide](docs/Counter-Features-2.13.0.md).

Version 2.10.0 adds **self-service register names and connection files for up to 16 registers**, shared **Unfinished sales** with an explicit **Continue here**, clear **starting cash** for each counted drawer, a running **break timer**, and **Check devices** for the scanner, printers and drawer beside this PC. An unpaid sale moves with one owner; payment and physical printing stay bound to the register that performs them. Prepared shipping requires its original valid price and an approved destination Zebra. See the [current feature guide](docs/Counter-Features-2.13.0.md).

Version 2.9.5 replaces the repeated settings menus with **six clear groups**, **Find a setting** search and one focused task at a time. Search for a familiar word such as logo, printer, tax, mailbox or backup. **Back** keeps unfinished fields while settings stays open; the form's **Save** button keeps changes. **Back to counter** stays visible and uses the existing owner lock. First-time store and PIN setup remain one required save. See the [current feature guide](docs/Counter-Features-2.13.0.md).

Version 2.9.4 adds an optional **Receipt logo** in **Store settings → Store details → Receipt logo**. Choose a PNG or JPG image, check its preview and choose **Save logo**. The saved logo appears above the store name on register receipts and shipment summaries, including Letter/PDF and 4 × 6 receipt layouts. It is shared by both registers and included in encrypted store backups. **Remove logo** returns to plain receipts. Shipping labels and retail barcode stickers keep their existing formats. See the [current feature guide](docs/Counter-Features-2.13.0.md).

Version 2.9.3 adds **Number of stickers** beside the retail sticker size. Choose 1–100 copies for the saved item, confirm the matching label stock, then use the button showing that exact quantity. One Windows print job carries the whole batch; the app does not send a separate print request for every sticker. Each newly opened item starts at one copy. The printed sticker includes the actual barcode bars and its readable number; the browser preview remains approximate. See the [current feature guide](docs/Counter-Features-2.13.0.md).

Version 2.9.2 adds smaller retail barcode stickers: **2 × 1**, **2¼ × 1¼**, **3 × 2** and **4 × 6 inches**. In **Items & stock**, choose **Print barcode sticker**, match the sticker size to the roll loaded in this register's Zebra, confirm the stock and print the reviewed quantity. The browser remembers the selected size on that PC. A barcode that cannot fit asks for a wider sticker; its saved value is never shortened. Shipping labels remain 4 × 6; reload that stock before shipping. See the [current feature guide](docs/Counter-Features-2.13.0.md).

Version 2.9.1 simplifies the shared hub for two Windows PCs. Choose **Store settings → Staff & registers** on the main PC, add staff names/PINs, then choose **Create connection file**. One action downloads the small file to copy to a USB drive and open on the second PC. Inventory, mailboxes, customers and reports stay together; carts, counted tills and Zebra approval stay separate. Shared lists update without clearing unfinished typing, changed totals require review before payment, and stale mailbox payment buttons recover the original receipt. Reconnecting never replays a sale or uncertain print. See the [two-register setup guide](docs/Two-Register-Plan.md) and [current features](docs/Counter-Features-2.13.0.md).

Version 2.8 reduces repeated entry: named box-size choices, Add same-size box, Enter-to-next-field, Save & add another inventory entry, unknown-barcode entry, direct stock editing and repeat package receiving. Saved items have a focused barcode-sticker action; custom store categories work in inventory, CSV and Register. A built-in 100-choice packaging catalog includes official source/basis notes and carrier-aware branded selections. Package search works while typing. The time clock shows a clear person/status/action and guards each clock write against stale person or shift context. See the [current feature guide](docs/Counter-Features-2.8.md).

Version 2.7 refines the counter after independent inventory, mailbox, shipping and cross-workflow walkthroughs. Saved-address keyboard entry, error focus, CSV corrections and returning from labels take fewer steps. Source-linked payments keep unrelated unfinished sales separate; paid/refunded receipts are rechecked before a task can treat them as funded. Mailbox search, pickup, unsaved drafts and refund review are clearer. See the [current feature guide](docs/Counter-Features-2.8.md).

Version 2.6 adds a direct **Items & stock** manager with a downloadable inventory template, reviewed CSV imports, barcode assignment and guided label previews. **Store settings** now groups related controls and keeps Close visible. Mailbox setup has numbered steps, batch mailbox numbers, friendly rental periods, payment-needed filters and simpler renewal handling. See the [current feature guide](docs/Counter-Features-2.8.md).

Version 2.5 removes the wizard navigation, starts valid automatic pricing after a short pause, shows each carrier as it finishes, and opens compact cash checkout from an explicit service choice. Reviewed address paste and consented saved-sender lookup reduce entry. One clearly labeled cash action saves the exact paid receipt before buying and printing; other payments still use the full Register. The Windows DPAPI helper is reused over private pipes, preserving encryption and durable original writes. A first-time shipment from a blank screen is not guaranteed in 15 seconds: typing, weighing, real cash handling, carrier and physical-printer time remain. See the [current feature guide](docs/Counter-Features-2.8.md).

## Start on Windows

1. Extract the complete **ShipSimple-Windows-2.44.3.zip** into a permanent folder.
2. Double-click **Start ShipSimple.cmd** using the store's usual Windows account. The supplied runtime starts the local app; staff do not need to install Node or use a terminal.
3. On a new PC, follow the illustrated setup guide. Choose **Set up our first register**, or **This PC joins an existing store** when the store already has a main PC. On the first register, save the store details and owner PIN, then add employees and sign in. Review prices and approved tax choices. Backups are under Store settings. Reopen **Setup guide** from **All tools** to continue later.
4. For automatic labels, complete [EasyPost setup](docs/EasyPost-Setup.md) and physically accept the store's Zebra ZD421 before serving customers.

Use [Windows quick start](docs/Windows-Quick-Start.txt) for installation and upgrade steps, and [the staff guide](docs/Counter-Staff-Guide.txt) for daily use. The app opens at `http://127.0.0.1:4173/` on each PC. Internet access is needed for online carrier services and optional address assistance. Sharing starts only after the owner configures the main PC and pairs the second PC.

For automatic takeover when the main PC stops, use [automatic store backup setup](docs/Automatic-Store-Backup.md). This needs two designated Windows register PCs and a separate Windows backup device kept on during store hours. Additional registers can follow the active store. Reserve the devices' private network addresses and commission the actual PCs, drawers and printers before relying on this arrangement.

## Included workspaces

| Workspace | What it does | Important boundary |
| --- | --- | --- |
| New shipment | Separate parties, unequal boxes, packing, own-account comparison, carrier/speed/price filters, pricing rules and paid-linked labels | Supported parcel/mailing and packaging paths only; carrier eligibility and live acceptance remain necessary. |
| International shipping | Per-box itemized goods before rates, checked values/weights/HS codes/origin, explicit export statement, recipient-paid duties and original carrier documents | No guessed classification/exemption or extra insurance purchase. Missing required forms retain a review hold. |
| Register | Products/services, cash/change, enabled checks, split cash/check, audited discounts, saved receipts, draft recovery and stock | An assigned Square Terminal or Stripe smart reader handles one full card payment. Authorized staff can refund eligible items to the original card from the saved receipt. |
| Customers & invoices | Consented profiles, frozen taxes, partial payments, statements, refund reconciliation and tracked-stock issue/void recovery | An invoice is not postage payment. Stock deducts at issue once, not at every installment. |
| Print/copy/scan prices | Owner-approved per-page prices, copies, tax and paid/no-charge work records | Uses existing store equipment; does not operate a copier/scanner or send faxes. |
| Staff & owner tools | Employee PIN sign-in/roles, time clock/breaks/corrections, till shifts/counts/cash movements, readiness and reports | Time records are not payroll calculations. Each register keeps its own drawer and Square Terminal pairing. |
| Incoming packages & mailboxes | Receiving/shelves, authorized pickup, storage fees, rentals, renewal follow-up/CSV, reviewed forwarding and document-reference checklists | Paid sources must match the register. Forwarding needs a separate actual outgoing handoff; drafting/printing alone keeps custody. Email requires explicit SMTP setup, reviewed templates and permission; SMS, automatic card renewal and CMRA certification are unavailable. |
| Returns | Prepaid-label scanning, multiple boxes for one carrier, shared custody records, drop-off receipts and linked printing/packing charges | Staff check the attached labels. Partner QR redemption requires the named approved system; a store receipt does not prove carrier acceptance or a retailer refund. |
| Labels & tools / Items & stock | Handling labels, retail inventory CSV preview/import/export, existing 4 × 6 PDF/PNG/JPEG label preview and Zebra printing | Import buys no postage. Raw ZPL and wrong-size/Letter files are rejected. Interrupted printing requires a queue check before another copy. |
| Customer display | Retail items, quantities, tax, total and paid receipt on a second browser window/monitor | A display only; no customer payment, kiosk, card or signature connection. |
| Shipment history & extra tools | Saved originals/reprints, tracking links, local shipment reports, custody/drop-off and follow-up records | Local notes do not prove carrier acceptance, an approved claim or a carrier refund. |

All store prices and charges use integer cents. Changes to quote-relevant shipment details require fresh rates. The [feature coverage inventory](docs/PostalPoint-Feature-Coverage.md) distinguishes implemented features, bounded features and missing integrations. ShipSimple uses its own branding and independently implemented code; it is not a PostalPoint copy or a claim of full feature parity.

## Protect records and recover safely

Protected records remain under `%LOCALAPPDATA%\ShipSimple` for the current Windows user. Keep encrypted portable backups off this PC and retain their passphrase separately. Optional daily backup runs only while the service runs. Register history, staff/time, invoices, mail custody/forwarding, return charge links, imported labels and settings participate in verified staged recovery. Enter weights by hand or use a compatible [USB scale](docs/Mettler-USB-Scale.md). Optional box barcodes supply dimensions only.

Before upgrading, finish or reconcile active sales/shipments, create a backup, retain the previous app folder and extract the new release into its own permanent folder. Restart Windows, then launch the new version under the same Windows account. Do not delete protected data to clear a stopped purchase or printing hold.

If payment, postage purchase or printing is interrupted, reopen the saved sale/shipment first. Verify the actual carrier purchase and Windows print queue before retrying. Recovery retrieves saved original labels; a reprint does not purchase postage again. A queued print is not proof that a physical label printed. Mailbox charges and pickup records must also be reconciled against their original saved sale.

## Setup and acceptance limits

The connection requires EasyPost terms/fees and store-owned carrier eligibility. Automatic labels use a tested **4 × 6 Zebra ZD421** setup and a supported carrier format. The default ZPL path uses 203 DPI. See [UPS 300 DPI setup](docs/UPS-300-DPI.md) for the supported 300 DPI path. Physical USB/Bluetooth behavior, negotiated rates, actual postage/refunds, international paperwork and barcode readability need store acceptance. Automatic extra declared-value/insurance purchase remains unavailable.

Square Terminal and Stripe Terminal need Internet access to take card payments. Customer notifications require the store’s SMTP configuration. The hosted link previews layout and manual calculations; it cannot use protected Windows records, production provider keys, carrier logins or local printing APIs.

To set up Stripe, open **Store settings → Items & payments → Stripe Terminal** with the owner PIN. Select **Test**, enter a test key from Stripe, and choose a US Terminal location to run a simulated $1.00 payment. For customer payments, first [register a supported smart reader in Stripe](https://docs.stripe.com/terminal/payments/connect-reader?terminal-sdk-platform=server-driven&reader-type=internet). Select **Live** in ShipSimple, enter the live key, choose the location, and assign the reader from the register it will serve. The register will then offer **Pay with Stripe Terminal**. Stripe's smart-reader integration supports the S700/S710, T600, and BBPOS WisePOS E. Mobile Bluetooth readers such as the Stripe Reader M2 require a mobile integration. [See Stripe reader compatibility](https://docs.stripe.com/terminal/payments/setup-reader).

Original financial events are retained. Authenticated sharded checkpoints speed replay without deleting receipts. A measured Windows fixture with **5,000 sales reopened in 14.56 seconds**; an ordinary payment took 473 ms and a checkpoint-boundary payment 3.44 seconds. These are finite-capacity measurements, not a general speed guarantee. Portable recovery permits 100,000 records, 64 MiB clear data and 96 MiB encrypted input across modules. Never delete records to make a backup fit. See the [historical 2.13 validation](docs/Validation-Report-2.13.0.md).

## Development and history

Source use requires Node 22 or newer: `npm test` runs checks and `npm start` starts the app. Windows needs no separate package installation; PDF.js and its licenses are bundled locally. Isolated fixtures do not establish live account, payment, message or physical printer acceptance. Never put production keys or customer data in source, test fixtures, screenshots or chat.

Historical reports describe their own versions and may contain superseded workflows. See the [1.16 checkpoint](docs/Validation-Report-1.16.md), [2.0 checkpoint](docs/Validation-Report-2.0.md) and [current validation](docs/Validation-Report-2.44.3.md).

## Connected Windows registers

One main store can connect up to 16 named registers, including the main PC. Inventory, mailboxes and reports are shared; each register keeps its own drawer and printer settings. Use the [register setup guide](docs/Two-Register-Plan.md). Test the real store network and each physical device before customer use. Automatic drawer opening requires a compatible, tested connection.
