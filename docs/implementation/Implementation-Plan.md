# ShipSimple implementation plan

Baseline: [54-item deep audit](../audits/2026-11-03/ShipSimple-Deep-Audit.md), version 2.33.0, November 3, 2026. The baseline remains unchanged. [progress.json](progress.json) records implementation, acceptance and evidence separately.

Work proceeds in tested groups: checkout safety; storage and recovery; store connections; faster everyday work; owner reporting; shipping follow-through. Dependencies can move a small foundation earlier. Each group reuses the existing theme, plain labels, keyboard controls, and local/shared-store boundaries.

For every group: reproduce in an isolated store; implement; check employee changes, uncertain saves and register ownership where relevant; record evidence and remaining limits; package only after the affected regressions pass. Real store data and unfinished transactions must be preserved.

Implementation is separate from acceptance. A provider setup field does not establish an integration. A simulated printer does not establish a physical print. A capacity warning is not a finished archival lifecycle. Live account, hardware, store-network and novice-user checks stay explicit.

Current status: 9 implemented, 2 partial, 1 in progress, 42 queued. This is progress through the roadmap, not completion of the whole project.

## 1. Fix safety and remove dead ends

| ID | Improvement | Implementation | Acceptance |
| --- | --- | --- | --- |
| A01 | A barcode can submit the cash-payment form instead of adding an item | implemented | software verified |
| A02 | A second scan can disappear while the first item is saving | implemented | software verified |
| A03 | Finish contrast and keyboard-scroll accessibility across the shared theme | implemented | software verified |
| A05 | Make the verified release pipeline reproducible and sign application releases | partial | software verified |
| R01 | Supported record lifecycle and capacity forecasting before a valid employee is locked out | partial | software verified |
| E03 | Catalog capacity advice reaches a dead end at 500 saved items | implemented | software verified |
| E17 | Provide an accessible alternative to the mandatory pointer-only pickup signature | implemented | needs live acceptance |
| S01 | An old apartment survives choosing a different street | implemented | software verified |
| S02 | Full carrier barcode payloads can hit the returns dead end | implemented | needs live acceptance |

## 2. Prove a small store pilot

| ID | Improvement | Implementation | Acceptance |
| --- | --- | --- | --- |
| R02 | Independent offsite backup and cold replacement-PC recovery | queued | not tested |
| R03 | Unattended restart and startup recovery beyond Windows user sign-in | queued | not tested |
| R04 | Coordinated cluster updates, compatibility checks and rollback | queued | not tested |
| R05 | Guided renewal of register credentials, certificates and changed network addresses | queued | not tested |
| R14 | Owner credential rotation and documented emergency access recovery | queued | not tested |
| R15 | Persist commissioning evidence per station, version and hardware | queued | not tested |
| E15 | Turn Practice into short guided operator rehearsals | queued | not tested |
| E16 | Replace the stale feature matrix and staff guide with a current source-backed guide | implemented | software verified |
| E19 | Validate novice task success and time with real users, not just synthetic checks | queued | not tested |
| S03 | Save each store’s actual FedEx/FASC operating path and approvals | queued | not tested |
| S09 | Turn hazardous or uncertain contents into a clear referral task | queued | not tested |
| S13 | Show and extend printer/carrier compatibility as tested profiles | queued | not tested |

## 3. Make repeated counter tasks faster

| ID | Improvement | Implementation | Acceptance |
| --- | --- | --- | --- |
| A04 | Set store-PC performance budgets and load infrequent workspaces on demand | queued | not tested |
| R07 | Granular employee permissions and approval policies | queued | not tested |
| R11 | Avoid treating read-only protected searches as continuity mutations | implemented | needs live acceptance |
| R12 | Durable recoverable drafts with explicit station and employee ownership | in progress | not tested |
| E04 | Use one accurate vocabulary for shared store versus this register | queued | not tested |
| E05 | Add a guided physical stocktake and cycle-count session | queued | not tested |
| E06 | Support multiple retail barcodes and supplier identifiers per product | queued | not tested |
| E07 | Add a migration import mapper for real retailer exports | queued | not tested |
| E09 | Collect several held packages for one customer in one reviewed pickup | queued | not tested |
| E12 | Show clock and break status beside the employee name | queued | not tested |
| E14 | Make supplier ordering and receiving scan-first and searchable | queued | not tested |
| E18 | Offer a simpler daily workspace tailored to the employee’s actual jobs | queued | not tested |
| E20 | Print a reviewed batch of price tags across multiple products | queued | not tested |
| E21 | Use the same stop-selling action before and after product imports | queued | not tested |

## 4. Connect payments and trusted owner insight

| ID | Improvement | Implementation | Acceptance |
| --- | --- | --- | --- |
| A06 | Give the owner one privacy-safe health and support report | queued | not tested |
| A07 | Record cost evidence at sale before offering historical item margin | queued | not tested |
| R06 | Real processor/terminal integration and tender reconciliation | queued | not tested |
| R08 | Drawer custody, blind count, variance review and deposit tracking | queued | not tested |
| R09 | Integrate reconciled carrier bills into bookkeeper exports and margin analysis | queued | not tested |
| R10 | House-account credit limits and overdue collection workflow | queued | not tested |
| R13 | Sealed rescue capture when an unresolved purchase hold blocks normal backups | queued | not tested |
| E13 | Add comparative reports and saved report views before more report menus | queued | not tested |
| S14 | Make carrier-bill import easier and connect adjustments to follow-up | queued | not tested |

## 5. Automate customer and shipping follow-through

| ID | Improvement | Implementation | Acceptance |
| --- | --- | --- | --- |
| E10 | Add a read-only customer timeline without automatically merging people | queued | not tested |
| E22 | Add automatic mailbox billing only after a real tokenized payment connection | queued | not tested |
| S05 | Resolve pending postage voids through read-only carrier status checks | queued | not tested |
| S06 | Persist tracking and surface a small actionable exception inbox | queued | not tested |
| S07 | Scan boxes out and reconcile staff handover with carrier acceptance | queued | not tested |
| S08 | Add a saved customs commodity library and supported-route checklist | queued | not tested |
| S10 | Offer explicit declared-value/insurance and a claims evidence case | queued | not tested |
| S11 | Add a requested-delivery-date helper tied to local pickup cutoffs | queued | not tested |
| S12 | Link imported return-label pages to boxes and printing fees | queued | not tested |
| S15 | Keep the current USPS guide connected to reviewed stamp catalog changes | queued | not tested |

## Implemented work and remaining limits

### A01 — A barcode can submit the cash-payment form instead of adding an item

Explicit operator activation is required by the current register UI. Numeric/alphanumeric scans in financial and identity fields cannot finish payment; keyboard button activation remains supported.

Evidence: `docs/implementation/Software-Verification-2.34.0.json`.

Remaining: Physical scanner profile acceptance remains a store check.

### A02 — A second scan can disappear while the first item is saving

A visible, bounded serial queue retains original request IDs, pauses on uncertain saves and employee/ownership changes, and blocks checkout until resolved.

Evidence: `docs/implementation/Software-Verification-2.34.0.json`.

Remaining: The waiting queue is window memory, not a restart-safe journal. It does not move with a sale. Durable draft work remains R12.

### A03 — Finish contrast and keyboard-scroll accessibility across the shared theme

The six original contrast targets use shared theme tokens. The automated walkthrough covers all five palettes, light/dark and normal/large text, plus the original menu set. Long sale lists have labelled keyboard scrolling.

Evidence: `docs/implementation/Software-Verification-2.34.0.json`.

Remaining: Assistive-technology and observed novice acceptance are separate from automated axe and keyboard-shaped input.

### A05 — Make the verified release pipeline reproducible and sign application releases

Tracked source/test-bound runners, immutable browser execution proofs, an independent ZIP audit, curated package policy and a guarded standalone updater replace developer-output-only templates.

Evidence: `docs/implementation/Software-Verification-2.34.0.json`, `scripts/release/README.md`.

Remaining: Application signing, clean-clone runtime/tool provisioning, pinned browser tooling, coordinated cluster upgrades, stale-client protection and automatic post-stop rollback remain open.

### R01 — Supported record lifecycle and capacity forecasting before a valid employee is locked out

Protected employee and register history generations retain original IDs, event hashes, retry deduplication and correction overlays. Full-PIN maintenance leads to owner archiving; non-auth employee saves can roll over automatically. A single atomic checkpoint/state pointer commits prepared groups only after fresh owner/employee/station checks inside continuity locks. Portable and signed independent-key continuity promotion preserve original receipts, refunds, stock, saved sales and local drawer/printer boundaries; 100,000 archived events include real synthetic paid receipts and refund links.

Evidence: `docs/implementation/Software-Verification-2.34.0.json`, `tests/capacity234.test.mjs`, `tests/staff-archive235.test.mjs`, `tests/register-archive235.test.mjs`, `tests/lifecycle235.test.mjs`, `tests/lifecycle235-api.test.mjs`, `tests/history-care235-run.mjs`, `docs/History-and-Catalog-Recovery.md`, `docs/implementation/Software-Verification-2.35.0.json`.

Remaining: The 64 MiB derived financial state remains a separate supported bound: financial cold-record pruning is not implemented. Archive generations are bounded at 128 groups, 32 MiB compressed and 128 MiB opened per family; portable total budgets remain unchanged. Growth-rate forecasting and lifecycle policies/rollover for the other protected domains remain open. Real independent Windows-PC recovery and store failover acceptance remain separate.

### R11 — Avoid treating read-only protected searches as continuity mutations

One exact route-effects policy covers shared refresh and continuity. Successful and rejected read-only searches avoid snapshots/intents, keep leadership fencing, and cannot obtain an external-effect permit.

Evidence: `docs/implementation/Software-Verification-2.34.0.json`.

Remaining: Large-history (20,000/100,000) and real Wi-Fi/background-backup latency measurements remain to be performed.

### E03 — Catalog capacity advice reaches a dead end at 500 saved items

A stopped zero-stock product can retire from the bounded working catalog, retaining immutable identity/barcode history and a separate refund-stock balance. Owner search/restore, stale import checks and shared reference-save serialization preserve receipts, invoice/delivery links and local drawer/printer boundaries across three TLS registers.

Evidence: `docs/implementation/Software-Verification-2.34.0.json`, `tests/capacity234.test.mjs`, `tests/catalog-archive235.test.mjs`, `tests/catalog-archive235-multiregister.test.mjs`, `tests/catalog-archive235-reference-race.test.mjs`, `tests/lifecycle235.test.mjs`, `tests/catalog-archive235-run.mjs`, `docs/implementation/Software-Verification-2.35.0.json`.

### E16 — Replace the stale feature matrix and staff guide with a current source-backed guide

Current feature map, staff guide and Windows quick start replace the stale current-facing descriptions. Versioned historical reports remain historical.

Evidence: `docs/implementation/Software-Verification-2.34.0.json`.

### E17 — Provide an accessible alternative to the mandatory pointer-only pickup signature

An owner-approved typed-name signature is available alongside drawing. Fresh policy, consent, authorized identity and paid custody are enforced on save; each typed pickup snapshots the approving actor and policy.

Evidence: `docs/implementation/Software-Verification-2.34.0.json`.

Remaining: A real screen-reader/operator check is still required. Existing stores keep typed signatures off until owner approval.

### S01 — An old apartment survives choosing a different street

Units are associated with the base address. Same-address completion retains manual suites; changed bases or conflicting units require an inline choice and block quote/recipient-save readiness.

Evidence: `docs/implementation/Software-Verification-2.34.0.json`.

Remaining: Carrier deliverability and the store address dataset still need real operational review.

### S02 — Full carrier barcode payloads can hit the returns dead end

A strict documented numeric FedEx FDX1D envelope and Code 128 AIM prefix whitelist normalize to the existing tracking identity. No substring guessing or retailer QR authorization is added.

Evidence: `docs/implementation/Software-Verification-2.34.0.json`.

Remaining: Check each physical scanner profile and the supported/unsupported label modes in the real store. Other full formats retain a typed tracking-number fallback.

