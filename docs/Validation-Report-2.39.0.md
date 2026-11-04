# ShipSimple 2.39.0 verification

Verified 2026-11-04T13:23:28.329Z. The unchanged 54-item baseline remains separate from implementation and live acceptance.

The UI release checks passed: **2552/2552 Node tests** and **1812/1812 browser assertions**. The main and controlled cohorts are itemized below.

2,552 Node tests passed with no failures, skips or cancellations. The complete browser matrix passed 1812 assertions across 43 newly executed suites: 1606 main assertions and 206 explicitly controlled boundary assertions. Each immutable proof binds the actual runtime, source, complete test tree, fresh raw summary, owned-resource cleanup and synthetic business-preservation checks.

| Workflow | Main | Controlled |
| --- | ---: | ---: |
| Scanner safety and recovery | 29 | 17 |
| Favorites and sale ownership | 35 | 3 |
| Favorites and payment regression | 57 | 5 |
| Register browse and payment | 153 | 0 |
| Whole app menus | 298 | 0 |
| Themes and keyboard pickup | 109 | 0 |
| Address units and return labels | 47 | 0 |
| Address regression | 38 | 4 |
| Capacity owner recovery | 11 | 0 |
| Find across three registers | 79 | 7 |
| Imports across three registers | 34 | 7 |
| Cash and discounts | 37 | 0 |
| Settings search and imports | 47 | 0 |
| Counter guidance | 29 | 1 |
| Find and store trial regression | 49 | 8 |
| Retired catalog owner workflow | 22 | 0 |
| Safe history owner recovery | 20 | 3 |
| Private import recovery | 23 | 14 |
| Private shipment recovery | 26 | 7 |
| Owner draft recovery | 16 | 2 |
| Owner PIN and recovery | 22 | 0 |
| Recovery kit and owner drill | 28 | 0 |
| Sealed rescue and saved files | 19 | 0 |
| Rescue activation and review | 23 | 0 |
| Strict browser release and update readiness | 13 | 0 |
| Station trial evidence | 18 | 0 |
| Original register renewal | 9 | 10 |
| Physical stock count and handover | 32 | 9 |
| Extra product codes and case quantities | 17 | 0 |
| Retailer CSV column matching | 27 | 2 |
| Protected history capacity component | 15 | 6 |
| Employee permissions and exact approvals | 20 | 3 |
| Employee clock status and original action recovery | 16 | 5 |
| Scan-first receiving and private save boundaries | 18 | 9 |
| Legacy stock, staff and mailbox workflows | 57 | 3 |
| Legacy stock reporting and exports | 23 | 0 |
| Consistent item availability and save scope | 15 | 5 |
| Private retail and staff screens during employee changes | 14 | 11 |
| Original staff mutation receipts and time corrections | 15 | 14 |
| Private accounting review and downloads | 18 | 10 |
| Private existing-label views and exact upload recovery | 5 | 16 |
| Protected retail price-tag batches and original queue recovery | 17 | 12 |
| Price-tag owner lease and policy boundaries | 6 | 13 |

The history capacity component is a component fixture using the protected backend; it is not a full-counter or paired-register workflow. Receiving and retail-tag suites use actual shipped interfaces with a protected disposable store and fake native printing; those particular suites do not establish paired TLS transport or physical output. Other explicitly identified multi-register suites exercise actual loopback TLS runtimes. No result is a live carrier rate, real payment, customer message or physical printer/scale/drawer/scanner acceptance.

Integration review caught and fixed delayed old-user item/staff/accounting/label results, a first-open owner-prompt state, outdated restored-item instructions, background notices overwriting current editor guidance, a populated tag-batch capacity counter and a backup batching regression. The current gates include actual accepted-response interruptions, original-ID recovery, same-person reauthentication, owner-lease/policy changes, saved invoices/refunds/stock/till invariants, and ordinary positive workflows. Import recovery remains available while unrelated import guidance is kept out of ordinary item editing.

Protected history generations and measured capacity are implemented. Financial cold-state pruning of the 64 MiB working projection remains unfinished; no persistence or event budget was raised to claim otherwise. The source archive, independently audited Windows package, extracted first-launch cohort and guarded installed-data comparison are separate release-delivery gates, reported with the final package evidence. The app remains unsigned; the OpenJS signature validates the bundled Node runtime only.

See [structured software verification](implementation/Software-Verification-2.39.0.json), [daily feature guide](Counter-Features-2.39.0.md) and [implementation plan](implementation/Implementation-Plan.md). Actual account setup, physical equipment, store-network/failover, publisher custody and novice-user acceptance remain explicit.
