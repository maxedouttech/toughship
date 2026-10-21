# ShipSimple 1.2 validation — October 21, 2026

The Windows software is ready for owner review. Live signed-in helper acceptance, carrier-account acceptance and physical Zebra acceptance remain required before customer use. No real postage was bought, Silver payment collected or physical label printed during development.

## Verified software behavior

- **201 automated tests passed**, with zero failures or skipped tests. They cover exact-cent pricing, the existing carrier integrations and purchase recovery, local customer/preset storage, optional address assistance, Silver ticket references, manual website records, complete-history reports, protected snapshots, CSV safety and browser-helper review.
- **142 counter and shipping browser checks passed**, including 86 counter/privacy/race/default-mode checks, 25 domestic/international shipping-flow checks, 9 manager/printer-policy checks, 13 complete UI-to-local-API reporting checks, and 9 uncertain-purchase/print checks. Carrier and printer dependencies were isolated fakes. Layout checks include 320, 390, 768 and 1440 pixels.
- **11 helper browser fixture checks passed**, including loading the unpacked MV3 service worker, safe field filling, explicit units, no credential/payment changes or submission, ambiguous-price rejection, package mismatch rejection, stale-response handling, expiry and interrupted-import recovery. The helper retains existing local Origin and CSRF protection.
- Actual Windows DPAPI roundtrips passed for settings, shipment records and report snapshots. Interrupted writes at each shipment/index phase were tested: complete originals repair the metadata index; unresolved records remain visible for review and cannot inflate confirmed report totals.
- A live Photon lookup of a public sample address returned suggestions with city/state/ZIP. This verifies the connection only; suggestions are not postal delivery validation. Online lookup is disabled by default and requires manager opt-in.

## Reporting and counter checks

An explicit-save customer with a separate suite line was selected through the keyboard-accessible chooser. Suggestions do not auto-select the first result. Saved boxes fill dimensions without inventing packed weight. A ticket edit does not invalidate the package price.

A counter with no API connections starts in the carrier-website workflow. Connecting the first API selects automatic rates before any staff mode choice; an explicit staff choice survives settings and session refreshes.

The complete browser-to-API flow imported a synthetic reviewed USPS price, applied the protected 20% markup, saved a staff-attested website completion, found its literal Silver reference in the complete journal, saved a local report and retrieved a CSV without recipient address data. The fixture has no route to a real carrier or printer. A ticket reference and payment checkbox do not verify a Silver sale.

Reports distinguish API-returned charges, staff-reported website costs, estimates, incomplete records, pending purchases and void/refund review. They examine all stored metadata, including records beyond the history display limit. A saved snapshot does not update after later corrections. Downloaded CSV is readable and must be kept private; local snapshots use Windows-user encryption.

Manager locking was tested with an interrupted request: the settings window stays open until the server confirms the lock. Report expiry clears visible data, and delayed history responses cannot replace the most recently opened shipment.

## Live browser trial and remaining acceptance

The UPS public calculator was tested with sample ZIPs and package dimensions. Its current result cards exposed delivery dates and dollar amounts without service names or explicit USD text. The helper rejects that ambiguous presentation; no account-rate or live-helper success is claimed from this trial. The user chose USPS for the first signed-in trial. Click-N-Ship reached its official sign-in page; signed-in quote results were not available during release verification.

The helper requires Fill and Read in the same carrier tab for the prepared package. A worker restart loses the temporary pairing and requires Fill again. Visible-field checks and staff confirmation are still necessary: a page binding does not prove the carrier recalculated its result. Unsupported layouts, units or currencies retain manual entry. No claim is made that all four live signed-in websites work before their individual trials.

The business must connect approved production APIs for direct automatic rates/purchases, compare account prices and complete carrier label requirements. Direct USPS purchases require matching CONTRACT pricing and approved EPS authorization; other USPS rates use the website. International duties, taxes, customs eligibility and declarations require the carrier's workflow and shipper review.

On the actual counter PC, select the correct ZD421 ZPL queue and resolution, confirm 4 × 6 stock, inspect the non-postage test, then inspect and scan actual carrier labels and verify required customs documents. USB is the initial setup path; Bluetooth requires a working Windows printing queue. A Windows queued status does not establish physical print completion. Reprints use saved labels and never buy postage again.

## Windows distribution

The package includes the official signed Node.js 24.22.1 LTS runtime, the local app, optional browser-helper folder, staff quick start, carrier notes and a SHA-256 file manifest. No QA fixtures or production credentials are included. Runtime provenance is in `runtime/provenance.json`; the bundle signature does not constitute malware certification of the complete application.

Reproduction: `npm test`; browser fixtures/scripts are under `tests/` and excluded from the Windows distribution. Local evidence is under `output/`, including `validation-1.2-*.txt`, counter/shipping screenshots and `playwright/helper/verification.json`.
