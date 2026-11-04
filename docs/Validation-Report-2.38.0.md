# ShipSimple 2.38.0 validation report

The UI release checks passed: **2419/2419 Node tests** and **1464/1464 browser assertions**, including **1365 application assertions and 99 controlled boundary assertions** across 30 actual-application suites. Only the final passing source-bound executions are counted. Failed and superseded preparation runs are excluded.

The [software verification](implementation/Software-Verification-2.38.0.json) records exact runner, runtime, result and proof hashes. The [feature guide](Counter-Features-2.38.0.md) explains the inventory workflows. The [implementation plan](implementation/Implementation-Plan.md) retains every original audit item and separates implementation from external acceptance.

## Verified behavior

- Physical counts save and resume under explicit employee/register ownership, with optional blind review, conflict recounts and one canonical posting receipt. A reviewed case code finds the product while the count remains individual units physically counted.
- Unit/case aliases retain original product claims; stopping an alias does not silently reassign it. Separate extra-code CSV imports support private draft recovery and reviewed row editing/removal. Supplier references cannot act as scan commands or change prices/taxes.
- Retailer CSV column matching preserves leading zeros and explicit price units. Saved mappings can be reused across registers without storing uploaded rows in the mapping. Mapping changes require review; accepted imports use their original request/receipt. Partial files preserve unrelated existing values.
- A register request retains the original employee and owner approval before waiting for its body or encryption. Employee switches and new sign-in generations reject stale requests. Valid paired-register operations remain valid inside narrower internal station contexts; the original authenticated device is still checked for expiry/revocation.
- Existing scanner/payment intent, favorites, Find, imports, discounts, settings/themes, addresses, returns, history, drafts, owner recovery, rescue, connection renewal, version fencing and commissioning regressions run on this same final executable source.

Tests used synthetic memory or independently checked encrypted temporary stores, ephemeral loopback connections and fake carrier/device adapters. No real customer data, payment, postage purchase, customer message or physical print was used for these automated tests. Browser cohorts verify source stability, unrelated business-state preservation and owned-resource cleanup.

## Release and remaining acceptance

The Windows ZIP receives an independent exact-source audit. A separate extracted-package native first-launch/setup cohort and any guarded developer installation are recorded in final machine evidence; neither is added to the browser total above. This avoids circular hashes in the ZIP.

Actual BCA-222/Zebra/Bixolon/drawer/scanner tests, real accounts and resale approval, a cold replacement PC, offsite retrieval, store Wi-Fi/failover, unattended startup and observed novice acceptance remain separate. Financial cold-state pruning, the rest of the all-domain lifecycle roadmap and production cluster update commissioning remain unfinished. The OpenJS signature covers the bundled runtime, not ShipSimple. This release does not complete the whole 54-item roadmap.
