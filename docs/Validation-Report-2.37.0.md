# ShipSimple 2.37.0 validation report

The UI release checks passed: **2349/2349 Node tests** and **1377/1377 browser assertions**, including **1289 application assertions and 88 controlled boundary assertions** across 27 actual-application suites. Only the final passing source-bound executions are counted. Failed and superseded preparation runs are excluded.

The [software verification](implementation/Software-Verification-2.37.0.json) records exact runner, runtime, raw-result and proof hashes. The [implementation plan](implementation/Implementation-Plan.md) separates completed software from external acceptance and remaining work. This release does not complete the whole 54-item roadmap.

## Verified behavior

- Private shipment/import typing survives controlled browser reload and protected-store restart; switching employees hides details, approved handover is explicit, and recovery clears old prices/approvals. Accepted imports are found by their original immutable receipt before rebuilding.
- Owner PIN changes revoke other owner approvals. One-use offline recovery requires prior enrollment, and restores retain configured target credentials without reactivating source receipts or keys. Scanner Enter cannot submit owner credential forms.
- Recovery kits contain exact encrypted backup bytes and offline instructions. Measured recovery-drill records retain their source identity and distinguish owner observations from rehearsals.
- Sealed rescue leaves normal consistency gates intact, keeps original unknown purchases/prints, supports owner-only earlier-file downloads and stages recovery through the existing controller. New work stays paused until separate original-result review.
- Original carrier-account fingerprints prevent a replacement key or unrelated404 from proving an older purchase absent. Stable staff identity checks ignore changing verification timestamps, yet real generation changes during a delayed request are rejected before mutation.
- Expired-register renewal preserves original device identity and local equipment. Controlled late replies cannot reopen private controls or download grants after lock/employee change. A fresh owner explicitly recovers the original issued file without creating a second grant.
- Browser/peer release checks refuse stale writes while retaining on-screen entries. The supervised Windows host validates original roots and CurrentUser DPAPI, and boots held releases into health-only mode. Production automatic update/certificate activation remains unavailable without commissioned maintenance providers.
- Store trial evidence stays tied to release, station, equipment and durable restore provenance. Missing or changed readbacks need review. Rehearsal records never become proof of an actual scale, print, payment or outage test.
- Fresh Windows-style Git checkout preserves pinned vendor bytes. First-party scripts/messages pass UTF-8 checks. All browser cohorts verify owned-resource cleanup, stable sources and unrelated business-state preservation; encrypted temporary stores also verify their original path identity and removal.

The older regression suites repeat scanning/payment intent, favorites, cash and discounts, settings, themes, keyboard use, addresses, returns, catalog/history maintenance, Find, imports and employee changes on this same final source.

## Release and store acceptance

Tests used synthetic memory or independently checked encrypted temporary stores, ephemeral loopback ports and fake carrier/device adapters. No real customer payment, carrier purchase, customer message or physical print occurred.

The Windows ZIP receives an independent exact-source audit. A separate extracted-package native first-launch/setup cohort and any guarded developer installation are recorded in final machine evidence; neither is added to the browser total above. This avoids circular hashes inside the ZIP.

Live accounts, actual BCA-222/Zebra/Bixolon/drawer tests, real unattended Windows startup, independent offsite/cold-PC recovery, Wi-Fi/failover and novice-user acceptance remain separate. Financial cold-state pruning and all-domain growth forecasting/rollover remain incomplete. Production publisher trust and cluster maintenance/drain/resume providers are not configured. The OpenJS signature covers the bundled runtime, not ShipSimple.
