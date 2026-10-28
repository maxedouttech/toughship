# ShipSimple 2.1 review build

Final automated evidence is complete: **841/841 Node tests** and **192/192 application browser assertions** passed. The final Node run used the included signed Windows runtime, Node v24.22.1. Browser checks cover 13 recorded suites; the count excludes earlier undocumented/repeated runs. Five independent refund/void handoff race checks also passed.

This verifies the bounded software behavior below. It does not establish full PostalPoint parity, negotiated account pricing, physical output or store acceptance. ShipSimple retains its own branding and independently implemented code.

## Daily workflow and features

- Daily shipping remains Addresses, Boxes, Shipping options, Payment & labels. The customer's return address, physical store origin and recipient stay distinct. Current manual weight entry and the Zebra ZD421 remain the hardware workflow.
- Default 20% markup is applied once; approved per-carrier/service rules replace the default rather than adding a second markup. Packing is charged once. Carrier/price/speed filters preserve the original quotes and never buy postage; unknown delivery estimates are not guessed.
- Two unequal boxes use one genuine provider group per selected carrier, with each entered weight/size and original label mapped separately. A completed exact register source is required before buying postage. Sandbox rates, invoices, checkboxes and unrelated receipts cannot establish that payment.
- International EasyPost requests contain the checked itemized goods of each box before rates, including quantity, actual line value/net weight, HS code, manufacture country, signer/export statement and recipient-paid duties. Returned customs/options must match the immutable request. Structural item edits invalidate the selection. Original required carrier PDF forms are saved; missing/unsupported required forms retain a recovery hold.
- Register work includes cash/change, enabled checks, split cash/check, reasoned discounts, original-sale refunds, till shifts/counts/cash movements, products, stock and receipts. Linked shipping/packing/account charges cannot be discounted or taxed again. Check entry does not confirm bank clearance.
- Consented customer profiles, frozen-tax invoices, gross partial payments, refund reconciliation and statements use the original register evidence. Issuing tracked-stock invoices deducts stock once; installments do not deduct again. Durable issuing/voiding intents, exact reservations/releases and recovery handle lost responses and local write failures. Pending or cancelled invoices do not become postage authority.
- Print/copy/scan pricing uses approved per-page prices and actual copies, with paid or explicit no-charge work records. The app does not operate the store's copier/scanner or send faxes.
- Optional staff PINs, roles, time clock/breaks and owner corrections have server authorization. Idle/revoked sign-in clears owner overrides; fresh permissions are checked before financial/custody commits. Time records are not payroll calculations.
- Mailbox renewal worklists, manual unsent follow-up notes and owner CSV exports remain local. Reviewed forwarding transfers parties but clears measurements/prices. Only the exact unrefunded completed label group can link; a separate all-box/actual-handoff step changes custody. Rental/storage sources are rechecked too. These are staff custody records, never carrier acceptance scans.
- Existing portrait 4 × 6 PDF/PNG/JPEG labels can be previewed and printed without buying postage. Originals and print attempts are protected. Raw commands, wrong-size/Letter files and malformed/oversized images are rejected. Interrupted/uncertain print jobs do not retry automatically. PDF.js, its worker/fonts and licenses are bundled locally.
- Optional saved-box barcodes apply approved outside dimensions to the chosen box, preserve actual weight/value and do not invent carrier packaging eligibility or stock usage. Unknown/stale scans retain the entered measurements.
- Owner readiness distinguishes saved setup from live/physical acceptance. Optional tools stay outside the daily shipping steps. Late private responses and expired roles cannot restore privileged controls.

## Recovery and concurrency

Protected original financial journal events are retained. Authenticated sharded checkpoints validate original prefix hashes and every later transition; they are derived caches, not permission to remove receipts. Portable backup includes original events and a compact seal, rebuilds encrypted caches last, and supports recovery under a different Windows user's test cipher.

Backup validation includes staff/time, invoice/stock/receipt crosslinks, imported originals/print history, forwarding/custody/shipment/register crosslinks and pricing/box-code preferences. Truthful lost-response prefixes remain recoverable; orphan payment/custody claims fail closed. Active counter writes block backup/restore, and staged recovery blocks new writes before their protected mutation begins.

Independent review reproduced refund and carrier-void overlaps during forwarding. The final path holds the existing per-shipment lock through the custody write and performs synchronous current staff/payment checks after every awaited operation. Queued postage/storage/rental refunds block handoff; a concurrent void and handoff cannot both win. No functions or sessions enter stored records.

## Evidence and isolation

The root aggregate is `output/validation-2.1-software.json`, with suite references and production source hashes. The final Node log is `output/shipsimple-2.1-final-node.log`. Recorded browser suites cover register recovery/roles, customer invoices/stock/privacy, label import, readiness, box codes, forwarding, domestic shipping, rate filters and international customs/labels. Independent race evidence is `output/forwarding-race-recheck.json`.

Browser origins/popups are intercepted to isolated memory-only local fixtures. People, addresses, rates, receipts, tracking and provider responses are synthetic. Queue calls/printing are fake. There were zero final uncaught browser errors or external network attempts in those recorded checks. No production customer data, live carrier purchase/refund, real card transaction, delivered notification or physical print was used.

Windows package identity and strict production-only/source parity checks are recorded separately in `output/windows-package-2.1.0-independent-audit.json`; installed parity is recorded in `output/installed-2.1.0-parity.json` after release checks. These output files and fixtures are not release payloads.

## Measured history and bounds

A real Windows CurrentUser-protected fixture with 5,000 sales/15,242 events reopened in **14.56 seconds**. An ordinary saved payment took **473 ms** and a checkpoint-boundary payment **3.44 seconds**. These are measured fixture results, not a universal startup/throughput guarantee. Evidence: `output/register-history-performance-sharded.json`.

Portable recovery remains bounded at 100,000 records, 64 MiB clear data and 96 MiB encrypted input across all modules. Individual modules have stricter count/byte limits and preserve originals on capacity failure. Never delete records to make a backup fit. Keep an encrypted copy off this PC and its passphrase separately; automatic daily backups run only while the service runs.

## Store acceptance still required

Connect the actual EasyPost/carrier accounts and confirm negotiated FASC/ASO rates and resale eligibility. Test supported domestic/international routes, original-label recovery/refunds and required international paperwork with those accounts. The automatic label path currently requires tested 203 DPI ZPL 4 × 6 output; extra declared-value/insurance and unsupported options retain the carrier-website path.

Physically inspect and scan representative labels on the store's Zebra using its actual USB/Bluetooth setup. A queue response is not physical output. Review the store origin, approved prices/tax treatment, receiving/rental policies, staff access and off-PC backup recovery before serving customers.

Card payments/automatic card renewals remain unconnected because the processor/terminal is unknown. No raw card fields or fake card-paid option are provided. Notifications remain unsent/unconnected. No additional scale, receipt printer, cash drawer, broad hardware driver, unattended kiosk or cloud/multi-store connection is required or claimed. The hosted Site is a layout/manual preview; private records and printing stay in the Windows app.
