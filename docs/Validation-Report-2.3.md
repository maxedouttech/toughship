# ShipSimple 2.3 software validation

Final automated evidence is complete: **1086/1086 Node tests**, **455/455 application browser assertions**, and 11 additional independent practice HTTP/lifecycle assertions passed. The browser count comprises 447 actual-main UI assertions and 8 controlled checks of the actual address-help module. Counts exclude replay runs and older release-only evidence. All financial/carrier/email/device actions used isolated synthetic providers or memory stores.

## Combined verification

The final complete Node suite passed with the Windows package's signed Node v24.22.1 runtime in `output/final-2.3-node-tests-bundled.log`. Earlier development-runtime passes and focused utility tests are also retained. Runtime, source identity and package/installed parity are recorded separately in the release audit outputs; this document does not contain its own archive hash.

| Browser area | Passing assertions |
| --- | ---: |
| Combined display, mailbox changes, domestic two-box cash/labels, price rules, filters, international customs/documents, numeric-entry privacy | 63 |
| Store-label designer | 25 |
| Official Form 1583 draft helper | 22 |
| Earlier staff-expiry checks in both private tools | 2 |
| Carrier closeout and pickup inquiries | 22 |
| Consented notifications, interrupted send recovery and privacy | 41 |
| Bookkeeper export and independently verified ZIP | 24 |
| Mailbox ID date report and exact-rental shortcut | 23 |
| Optional USPS/DHL accounts and mailing/packaging paths | 22 |
| Ordinary packaging with optional carriers disabled | 22 |
| Plain untracked USPS postage, recovery/reprint and customer receipt | 24 |
| Separate practice counter, unequal boxes, canonical cash/change and sample labels | 20 |
| Bundled US/Canadian locality lookup | 12 |
| Controlled delayed unchanged/changed/stale address responses | 8 |
| Identifying icons, accessibility names, keyboard behavior, packaging shapes and dark contrast | 41 |
| Checked retail postage / attached stamps calculator | 39 |
| Reviewed carrier-stock barcode aliases | 27 |
| Legacy dimension-only box barcode flow | 18 |
| **Total** | **455** |

## Significant checks

- The real canonical register requires the exact saved, paid and unrefunded source before buying postage. Price/packing rules apply once in integer cents. Duplicate requests, expired paid prices, interrupted callbacks and changed sources cannot collect another payment or buy another label silently.
- Plain First-Class postage has a private verified quote marker and persisted kind before payment. Ordinary missing tracking cannot be reclassified as plain postage. One piece keeps its original PNG/reference and exact monochrome pixels. CRC/bounds/size checks, independent compressed-graphic decoding, encrypted reopen, backup validation, protected reprint requests and final refund/owner-expiry checks before the print runner passed. No tracking/acceptance/postmark is invented.
- Original decorative icons preserve visible/accessibility names, values, option lists, disabled state, keyboard order and actions. Exact stock shapes update without replacing box numbers. Dark packing/secondary controls passed measured contrast checks. Carrier-stock scans preserve actual weight and require a fresh physical-stock check; unaccepted optional carriers refuse without partial changes. The stamp calculator stays separate from payments and purchases and requires current retail/value review.
- Designer jobs keep immutable layout revisions, logos/raster proof and print attempts. Form drafts keep the exact official source and PDF hashes; actual sample PDFs were rendered and checked, including ID checkmarks and unchanged second-page pixels. No signature/notary or compliance status is fabricated.
- Closeout eligibility was verified against the actual metadata-only shipment index and full original records. Interrupted remote creation retrieves the original object; it does not repeat a POST or book a pickup.
- SMTP transport is injected in tests. Actual settings verification/send were not used. Durable outbox deduplication, uncertain acceptance, current consent/source checks and restoration with sending disabled passed. Expired staff responses preserve committed provider evidence but return no protected detail.
- Bookkeeper ZIP files were independently opened with Python's ZIP reader. Every CRC/manifest hash, exact source-linked installment/refund, collection control and accepted-stock cost passed. Export writes no business records and cannot post to accounting or calculate payroll.
- Practice has a separate temporary memory store, cookie and loopback port. Reopening after explicit closure resets its sales/carts. Carrier/helper/SMTP/restore connection mutations and real printer fallback are blocked. The original counter's settings/records remain byte-for-byte equivalent. Closing a browser tab alone does not end practice; use **Close practice** or stop the service.
- A delayed locality response that preserves entered city/state now leaves the selected price valid. A real locality change still invalidates exactly once, and stale responses cannot overwrite newer address input. Bundled locality data is hash-pinned and attributed to GeoNames; it is not a street-delivery database.
- New protected records participate in bounded portable recovery with original business/source links. Restored printing/purchases/email need owner review. Original history is retained; finite storage/backup limits still apply.

## Evidence

`output/validation-2.3-software.json` identifies the final source files and suite results. Focused results include `label-designer-browser-result.json`, `mailbox-forms-browser-result.json`, `private-tools-expiry-browser-result.json`, `carrier-closeout-browser-result.json`, `notifications-browser-final.json`, `accounting-export-browser-final.json`, `accounting-export-independent-zip.json`, `mailbox-id-report-browser-result.json`, `optional-carriers-browser-result.json`, `optional-carriers-default-regression.json`, `usps-postage-browser-result.json`, `practice-browser-result.json`, `practice-isolation-review.json` and the offline/delayed-response logs. Screenshots and rendered sample PDFs remain under ignored `output/`; synthetic QA data is excluded from the Windows release.

## What this does not establish

No real carrier account, negotiated/FASC rate, postage purchase/refund, pickup booking, email delivery, payment-card transaction or physical USB/Bluetooth/Zebra output was accepted. The store still needs those checks with its own accounts, approved resale terms and equipment. Cash/check records do not establish bank settlement. Form drafts/reminders do not complete notarization, submission or CMRA compliance. Insurance purchase, freight, third-party billing, bulk postage, Label Broker, military/territory/HAZMAT workflows, full offline streets, multi-store/networked registers and general hardware drivers remain outside complete integration. See the [feature guide](Counter-Features-2.3.md) and [coverage inventory](PostalPoint-Feature-Coverage.md).
