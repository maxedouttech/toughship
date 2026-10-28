# ShipSimple 2.0 — Windows pack-and-ship counter

ShipSimple is a local Windows 11 shipping counter and cash/check register for a small pack-and-ship store. Its daily workflow is **Addresses → Boxes → Shipping options → Payment & labels**, with large controls and separate customer return and delivery addresses. **ShipSimple's saved paid receipt replaces Silver as the payment record for new shipments.** Old Silver ticket references remain historical.

FedEx and UPS are the active carriers. A manager can connect EasyPost to the store's explicitly selected, resale-approved carrier accounts for supported domestic rates and labels. Without that connection, staff use the existing FedEx/FASCnet and UPS websites and enter the actual carrier cost before markup. FASCnet's actual shipment program still needs to be identified. No website sign-in alone guarantees automatic rates.

The default 20% markup is applied once to carrier cost; selected packing charges are added once. The register applies the manager's approved tax settings. Multi-box shipments retain every box's own weight, dimensions, tracking number and label. Test prices cannot be sold. New postage purchases require an exact saved, paid and unrefunded register source line.

## Start on Windows

1. Extract the complete **ShipSimple-Windows-2.0.0.zip** into a permanent folder.
2. Double-click **Start ShipSimple.cmd** using the store's usual Windows account. The supplied runtime starts the local app; staff do not need to install Node or use a terminal.
3. Have the manager finish Store setup before the first sale: store contact/origin, manager access, packing prices, markup, register tax treatment and backups.
4. For automatic labels, complete [EasyPost setup](docs/EasyPost-Setup.md) and physically accept the store's Zebra ZD421 before serving customers.

Use [Windows quick start](docs/Windows-Quick-Start.txt) for installation and upgrade steps, and [the staff guide](docs/Counter-Staff-Guide.txt) for daily use. The app opens at `http://127.0.0.1:4173/` on this PC. Internet access is needed for online carrier services and optional address assistance. Local records are not a shared network register.

## Included workspaces

| Workspace | What it does | Important boundary |
| --- | --- | --- |
| New shipment | Separate sender/recipient, real box measurements, packing, FedEx/UPS comparison and payment-before-label flow | Automatic EasyPost shipping currently handles supported ordinary domestic US parcels in the store's own packaging. International and unsupported options use the carrier website. |
| Register | Products, service charges, cash/change or manager-enabled checks, saved receipts, draft recovery and stock deduction | Real card payments are not connected. Check entry records receipt of a check, not bank clearance. Split tender exists in the backend but is not offered in the current counter UI. |
| Manager register tools | Explicit tax/exempt rules, catalog/prices/costs, stock, cash refunds, date-range reports and saved cash counts | Tax is never guessed. A cash count is a comparison, not a shift lock or bank settlement. A register refund does not cancel postage. |
| Incoming packages & mailboxes | Receive/shelve packages, authorized pickup, optional consented signature, explicit storage fees, mailbox plans/occupants/manual renewals and document-reference checklists | Paid charges must match the register. Notifications are queued as not connected; no email/SMS is sent. Card renewals and automatic CMRA compliance are unavailable. |
| Labels & product import | Local 4 × 6 handling labels, optional Zebra Code 128, manager CSV export/preview/import | Handling labels are not postage. Browser previews are approximate. CSV import preserves omitted items and requires review before saving. |
| Customer display | Retail items, quantities, tax, total and paid receipt on a second browser window/monitor | A display only; no customer payment, kiosk, card or signature connection. |
| Shipment history & extra tools | Saved originals/reprints, tracking links, local shipment reports, custody/drop-off and follow-up records | Local notes do not prove carrier acceptance, an approved claim or a carrier refund. |

All store prices and charges use integer cents. Changes to quote-relevant shipment details require fresh rates. The [feature coverage inventory](docs/PostalPoint-Feature-Coverage.md) distinguishes implemented features, bounded features and missing integrations. ShipSimple uses its own branding and independently implemented code; it is not a PostalPoint copy or a claim of full feature parity.

## Protect records and recover safely

Protected settings, customer records, sales, mail records and label files remain under `%LOCALAPPDATA%\ShipSimple` for the current Windows user. Windows protection is tied to that user. Use encrypted portable backups for recovery/migration; keep a copy off this PC and keep its password separately. Optional daily backup runs only while ShipSimple is running. New register and mail-service data participate in backup and staged restore.

Before upgrading, finish or reconcile active sales/shipments, create a backup, retain the previous app folder and extract the new release into its own permanent folder. Restart Windows, then launch the new version under the same Windows account. Do not delete protected data to clear a stopped purchase or printing hold.

If payment, postage purchase or printing is interrupted, reopen the saved sale/shipment first. Verify the actual carrier purchase and Windows print queue before retrying. Recovery retrieves saved original labels; a reprint does not purchase postage again. A queued print is not proof that a physical label printed. Mailbox charges and pickup records must also be reconciled against their original saved sale.

## Setup and acceptance limits

The current connection requires separate EasyPost terms/fees and store-owned carrier eligibility. Automatic labels currently require accepted **203 DPI ZPL, 4 × 6 Zebra ZD421** output. Physical USB/Bluetooth behavior, real negotiated rates, actual postage purchases and barcode readability still need tests with this store's accounts and equipment. Automatic international/customs and extra declared-value/insurance purchase are not implemented in this provider path.

No live card processor, customer notification delivery, unattended kiosk, scale driver, broad printer support or multi-store sync is connected. The hosted link previews layout and manual calculations; it cannot use protected Windows records, production provider keys, carrier logins or local printing APIs.

A measured Windows startup with **500 saved sales and 1,501 protected journal events took 10.4 seconds**. Startup replays the growing register history; larger stores need further performance work and acceptance. This snapshot is not a general speed guarantee. See [2.0 verification and remaining acceptance](docs/Validation-Report-2.0.md).

## Development and history

Source use requires Node 22 or newer: `npm test` runs the automated checks and `npm start` starts the local app. No new package dependencies are needed. Isolated fixtures are not evidence of live account, payment, message or physical printer acceptance. Never put production keys or customer data in source, test fixtures, screenshots or chat.

Historical reports describe their own versions and may contain obsolete workflows. See the [1.16 checkpoint](docs/Validation-Report-1.16.md) and [current 2.0 verification](docs/Validation-Report-2.0.md). Older reports remain unchanged in the source history.
