# ShipSimple 2.0 review build

This independently implemented Windows pack-and-ship counter adds a standalone ShipSimple register, incoming packages and mailbox rentals, handling labels, product CSV import and a customer display. New shipments use a saved paid register receipt before postage purchase. Historical Silver references retain their original meaning.

Final automated evidence is complete: **643/643 Node tests** and **150/150 application browser assertions** passed. The browser assertions cover **120 distinct checks** across three isolated runs, with 30 deliberate regression repeats. There were zero failed final assertions, uncaught browser exceptions or external network attempts. These results establish the review build's tested software behavior, not store acceptance or full feature parity.

Evidence is retained in `output/register-backend-source-recovery-regression.log`, `output/register-qa-final-result.json` and `output/register-qa-final-report.md`, with per-suite results, phase telemetry, 18 source hashes and 13 inspected screenshots under `output/playwright/register2-*`. Final source/package identity and Windows installation checks are retained separately in `output/windows-package-2.0.0-independent-audit.json` and `output/installed-2.0.0-parity.json` when those checks finish; these output records are not release payloads.

## Verified boundaries

- The main shipping flow remains Addresses, Boxes, Shipping options, then Payment & labels. The physical store origin, customer return address and delivery address are separate.
- Money uses integer cents. A synthetic $100.00 carrier total, 20% markup and $3.50 packing yields $123.50 before register tax. Packing and markup are not added again in the register.
- The register calculates configured tax, records cash or enabled checks, saves immutable sale/refund records and adjusts tracked stock. Tax treatment must be explicitly configured by a manager. A check record does not verify bank clearance. Split tender is supported by the backend, not the current counter UI.
- Client checkboxes and typed receipt numbers cannot authorize a label purchase. The server requires the exact paid, unrefunded shipment lines and frozen quote/packing details. Interrupted purchase/recovery and original-label reprints do not automatically repeat a purchase.
- A changed carrier-website quote cannot take another payment for the same unfinished shipment until its earlier payment has been reconciled. Exact-match recovery opens the original receipt. Partially refunded shipment charges require review.
- Incoming-package storage charges and mailbox activation/renewal use verified register charge lines. Receiving, shelf/bin and authorized pickup remain local custody records; they are not carrier acceptance proof. Queued notifications remain visibly unconnected.
- A lost mail-payment callback recovers the original saved receipt before another cart/payment is offered, then rechecks the canonical charge. An exact printed receipt number provides a fallback without requiring an internal record ID. Refunded sources require review.
- Local handling labels are clearly marked as not postage. ZPL text is escaped; the tested Windows queue gate applies to direct printing. Browser previews are approximate. Product CSV imports require manager access, preview and confirmation, and reject concurrent catalog/stock changes.
- Manager expiry clears privileged costs/reports/refund controls, including late responses. Older receipts can be found by their receipt number. Reprints use the business details saved with the sale.
- The hosted page is a layout/manual-calculation preview. Protected registers, mail records, reports, provider keys and printing remain in the Windows app. No new runtime packages or browser-helper permissions were added.

## Test isolation

Browser QA uses an isolated memory-only server, invented people/addresses/rates/tracking numbers, fake provider responses, intercepted browser origins and a fake print queue. Customer-display popups are intercepted too. Printing invokes a test stub; no actual printer or purchase is used. Test processes are distinct from the installed counter.

Two representative isolated phases each made one synthetic two-box purchase and four mock queue calls, including original-label reprinting; the paid-mail recovery phase made none. No real provider, printer, installed counter or POS was contacted. The browser receipt-search dataset had six sales; retrieval beyond 100 newer sales is covered by backend source-recovery tests, not that browser dataset. Owned QA browsers and the port-4208 fixture were closed, and connection refusal was verified.

Automated tests cover protected journal replay, corrupt/missing records, canonical totals, duplicate payment attempts, interrupted responses, exact quote linkage, refund/stock behavior, manager/CSRF protection, backups/staged restore, provider group mapping and unavailable account/mode/option guards. The existing shipping checkpoint is documented separately in [1.16 evidence](Validation-Report-1.16.md).

## Windows history performance

Using actual Windows CurrentUser protection with the existing encryption scope, reopening 25 synthetic journal events improved from 7,474 ms using 25 decryption processes to 395 ms using one bounded batch. A 500-sale, 1,501-event fixture reopened in 10,431 ms using 12 batches; unchanged full-state replay alone took 4,884 ms. No store data was used and the synthetic protected fixture was removed.

Batching preserves every journal hash, sequence and state check. Register history still grows and replay is not constant time. Further history/storage work is required for larger-volume stores. Portable backups currently permit at most 10,000 protected records and 64 MiB of clear data (96 MiB maximum encrypted file), including all modules. These are recovery limits, not a retention policy; records must never be deleted to make a backup pass.

## Required before store use

Real card payments are unconnected because the processor and terminal are unknown. No raw card fields, stored card credentials, live charge/refund or automatic card renewal is implemented.

Live EasyPost/carrier accounts, retail-resale eligibility, negotiated FASC/ASO rates, actual postage purchase/refund and provider reliability remain unverified. Automatic EasyPost labels currently cover supported ordinary domestic US parcels in own packaging with accepted 203 DPI 4 × 6 ZPL output. International customs, extra declared value/insurance, unsupported packaging and 300 DPI labels use the carrier website. FASCnet's actual shipping application is still unidentified.

The store must physically inspect and scan representative Zebra labels and test its actual USB/Bluetooth connection, receipt output and any barcode scanner. A print-queue response is not proof of physical output. No real carrier purchase, physical print, card payment or customer notification occurred in development QA.

This is a reviewable local implementation, not full PostalPoint feature parity. [Feature coverage](PostalPoint-Feature-Coverage.md) explicitly lists missing modules and integrations, including scale drivers, staff authentication/time clock, native receipt/cash-drawer hardware, customer accounts, certified mailing, freight, networked registers and cloud sync. Independent code and branding do not reproduce PostalPoint source or assets.
