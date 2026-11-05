# ShipSimple implementation plan

Baseline: [54-item deep audit](../audits/2026-11-03/ShipSimple-Deep-Audit.md), version 2.33.0, November 3, 2026. The baseline remains unchanged. [progress.json](progress.json) records implementation, acceptance and evidence separately.

Work proceeds in tested groups: checkout safety; storage and recovery; store connections; faster everyday work; owner reporting; shipping follow-through. Dependencies can move a small foundation earlier. Each group reuses the existing theme, plain labels, keyboard controls, and local/shared-store boundaries.

For every group: reproduce in an isolated store; implement; check employee changes, uncertain saves and register ownership where relevant; record evidence and remaining limits; package only after the affected regressions pass. Real store data and unfinished transactions must be preserved.

Implementation is separate from acceptance. A provider setup field does not establish an integration. A simulated printer does not establish a physical print. A capacity warning is not a finished archival lifecycle. Live account, hardware, store-network and novice-user checks stay explicit.

Current status: 28 implemented, 10 partial, 3 in progress, 13 queued. This is progress through the roadmap, not completion of the whole project.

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
| R02 | Independent offsite backup and cold replacement-PC recovery | partial | needs live acceptance |
| R03 | Unattended restart and startup recovery beyond Windows user sign-in | implemented | needs live acceptance |
| R04 | Coordinated cluster updates, compatibility checks and rollback | partial | software verified |
| R05 | Guided renewal of register credentials, certificates and changed network addresses | partial | software verified |
| R14 | Owner credential rotation and documented emergency access recovery | implemented | software verified |
| R15 | Persist commissioning evidence per station, version and hardware | implemented | needs live acceptance |
| E15 | Turn Practice into short guided operator rehearsals | implemented | needs live acceptance |
| E16 | Replace the stale feature matrix and staff guide with a current source-backed guide | implemented | software verified |
| E19 | Validate novice task success and time with real users, not just synthetic checks | queued | not tested |
| S03 | Save each store’s actual FedEx/FASC operating path and approvals | implemented | needs live acceptance |
| S09 | Turn hazardous or uncertain contents into a clear referral task | implemented | needs live acceptance |
| S13 | Show and extend printer/carrier compatibility as tested profiles | queued | not tested |

## 3. Make repeated counter tasks faster

| ID | Improvement | Implementation | Acceptance |
| --- | --- | --- | --- |
| A04 | Set store-PC performance budgets and load infrequent workspaces on demand | in progress | not tested |
| R07 | Granular employee permissions and approval policies | implemented | software verified |
| R11 | Avoid treating read-only protected searches as continuity mutations | implemented | needs live acceptance |
| R12 | Durable recoverable drafts with explicit station and employee ownership | implemented | software verified |
| E04 | Use one accurate vocabulary for shared store versus this register | implemented | software verified |
| E05 | Add a guided physical stocktake and cycle-count session | implemented | software verified |
| E06 | Support multiple retail barcodes and supplier identifiers per product | implemented | software verified |
| E07 | Add a migration import mapper for real retailer exports | implemented | software verified |
| E09 | Collect several held packages for one customer in one reviewed pickup | implemented | needs live acceptance |
| E12 | Show clock and break status beside the employee name | implemented | software verified |
| E14 | Make supplier ordering and receiving scan-first and searchable | implemented | software verified |
| E18 | Offer a simpler daily workspace tailored to the employee’s actual jobs | in progress | not tested |
| E20 | Print a reviewed batch of price tags across multiple products | implemented | needs live acceptance |
| E21 | Use the same stop-selling action before and after product imports | implemented | software verified |

## 4. Connect payments and trusted owner insight

| ID | Improvement | Implementation | Acceptance |
| --- | --- | --- | --- |
| A06 | Give the owner one privacy-safe health and support report | implemented | software verified |
| A07 | Record cost evidence at sale before offering historical item margin | queued | not tested |
| R06 | Real processor/terminal integration and tender reconciliation | queued | not tested |
| R08 | Drawer custody, blind count, variance review and deposit tracking | partial | software verified |
| R09 | Integrate reconciled carrier bills into bookkeeper exports and margin analysis | queued | not tested |
| R10 | House-account credit limits and overdue collection workflow | queued | not tested |
| R13 | Sealed rescue capture when an unresolved purchase hold blocks normal backups | implemented | needs live acceptance |
| E13 | Add comparative reports and saved report views before more report menus | partial | needs live acceptance |
| S14 | Make carrier-bill import easier and connect adjustments to follow-up | queued | not tested |

## 5. Automate customer and shipping follow-through

| ID | Improvement | Implementation | Acceptance |
| --- | --- | --- | --- |
| E10 | Add a read-only customer timeline without automatically merging people | partial | needs live acceptance |
| E22 | Add automatic mailbox billing only after a real tokenized payment connection | queued | not tested |
| S05 | Resolve pending postage voids through read-only carrier status checks | partial | software verified |
| S06 | Persist tracking and surface a small actionable exception inbox | in progress | not tested |
| S07 | Scan boxes out and reconcile staff handover with carrier acceptance | partial | needs live acceptance |
| S08 | Add a saved customs commodity library and supported-route checklist | queued | not tested |
| S10 | Offer explicit declared-value/insurance and a claims evidence case | queued | not tested |
| S11 | Add a requested-delivery-date helper tied to local pickup cutoffs | queued | not tested |
| S12 | Link imported return-label pages to boxes and printing fees | queued | not tested |
| S15 | Keep the current USPS guide connected to reviewed stamp catalog changes | queued | not tested |

## Implementation details and remaining work

### A01 — A barcode can submit the cash-payment form instead of adding an item

Register cash/check controls and quick shipping require deliberate payment-button activation. A quick-shipping numeric/text barcode or typed cash followed by Enter cannot implicitly submit payment. The focused payment button retains native keyboard activation. Original monetary, actor, source and request checks remain in place.

Evidence: `docs/implementation/Software-Verification-2.34.0.json`, `docs/implementation/A01-Quick-Shipping-Cash-Intent.md`, `docs/implementation/Software-Verification-2.40.0.json`.

Remaining: Physical scanner profile acceptance remains a store check.

### A02 — A second scan can disappear while the first item is saving

A visible, bounded serial queue retains original request IDs, pauses on uncertain saves and employee/ownership changes, and blocks checkout until resolved.

Evidence: `docs/implementation/Software-Verification-2.34.0.json`.

Remaining: The waiting queue is window memory, not a restart-safe journal. It does not move with a sale. Durable draft work remains R12.

### A03 — Finish contrast and keyboard-scroll accessibility across the shared theme

The six original contrast targets use shared theme tokens. The automated walkthrough covers all five palettes, light/dark and normal/large text, plus the original menu set. Long sale lists have labelled keyboard scrolling.

Evidence: `docs/implementation/Software-Verification-2.34.0.json`.

Remaining: Assistive-technology and observed novice acceptance are separate from automated axe and keyboard-shaped input.

### A04 — Set store-PC performance budgets and load infrequent workspaces on demand

An isolated on-demand workspace prototype has passed its functional protected-browser pilot. Final exact-union source binding, before/after performance measurements and store-PC budgets remain pending; no speed improvement is accepted yet.

### A05 — Make the verified release pipeline reproducible and sign application releases

Tracked source/test-bound runners, immutable browser execution proofs, an independent ZIP audit, curated package policy and a guarded standalone updater replace developer-output-only templates. Version 2.37 adds exact original-browser/peer release checks, a strict signed-manifest verifier, truthful disk-fixture evidence and a Windows Git checkout byte-preservation regression. No production signing identity is claimed. Version 2.40 pins the exact QA packages and managed browser, provisions through a reviewed npm entrypoint under the exact bundled Node, and binds package/browser/helper/runtime identities in v2 execution proofs. Fresh source installation and malformed/changed proof refusal are tested. Native-dialog walkthroughs must finish before their counts are accepted. Version 2.40.1 pins the exact accessibility fixture assets, matching source and licenses in the tracked QA tree; a fresh checkout no longer depends on ignored audit output. The customer Windows archive excludes these developer assets.

Evidence: `docs/implementation/Software-Verification-2.34.0.json`, `scripts/release/README.md`, `tests/vendor-checkout237.test.mjs`, `tests/browser-isolation237.test.mjs`, `tests/source-text237.test.mjs`, `docs/implementation/Software-Verification-2.37.0.json`, `docs/implementation/Software-Verification-2.40.0.json`, `docs/implementation/Software-Verification-2.40.1.json`.

Remaining: Production application signing identity and publisher trust/custody are not configured. Commission coordinated store-register upgrades, managed host/broker and rollback with the actual equipment/network.

### A06 — Give the owner one privacy-safe health and support report

Store health & support, opening/closing exception review, bounded native original-payment totals, anonymous export and original employee/owner/head privacy guards are implemented. The complete 2.40 software matrix includes genuine protected three-register TLS, exact original monetary records and independent-key recovery. Saved equipment tests remain distinct from measured connections; checking never retries, buys, pays or prints.

Evidence: `docs/implementation/A06-Owner-Health-Design.md`, `docs/implementation/A06-Owner-Health-Verification.json`, `docs/implementation/Software-Verification-2.40.0.json`.

Remaining: Commission actual equipment, carrier/payment accounts, network/recovery and observed novice use in the store.

### R01 — Supported record lifecycle and capacity forecasting before a valid employee is locked out

Protected employee and register history generations retain original IDs, event hashes, retry deduplication and correction overlays. Full-PIN maintenance leads to owner archiving; non-auth employee saves can roll over automatically. A single atomic checkpoint/state pointer commits prepared groups only after fresh owner/employee/station checks inside continuity locks. Portable and signed independent-key continuity promotion preserve original receipts, refunds, stock, saved sales and local drawer/printer boundaries; 100,000 archived events include real synthetic paid receipts and refund links. R01 foundation adds a committed all-family count/byte registry, explicit POST-only anonymous measurements with bounded CAS and honest growth estimates, owner/emergency reserved working capacity, immutable owner/passive restore/recovery/commissioning generations, original receipt lookup, independent-key portable graph validation and owner-friendly supported navigation. Logical-limit recovery preserves all original owner rows and consumed-key proof; it does not bypass physical storage or exhausted total recovery budgets. Delivered 2.40 adds bounded original receipt, drawer, retail report and cart readers. These changes retain the full v3 journal and limits; cold-source activation and smaller working state remain unfinished.

Evidence: `docs/implementation/Software-Verification-2.34.0.json`, `tests/capacity234.test.mjs`, `tests/staff-archive235.test.mjs`, `tests/register-archive235.test.mjs`, `tests/lifecycle235.test.mjs`, `tests/lifecycle235-api.test.mjs`, `tests/history-care235-run.mjs`, `docs/History-and-Catalog-Recovery.md`, `docs/implementation/Software-Verification-2.35.0.json`, `docs/implementation/R01-Record-Lifecycle-Foundation.md`, `tests/record-history-r01.test.mjs`, `tests/owner-history-r01.test.mjs`, `tests/evidence-generations-r01.test.mjs`, `tests/capacity-r01.test.mjs`, `tests/capacity-r01-browser-run.mjs`, `docs/implementation/Software-Verification-2.39.0.json`, `docs/implementation/R01-Financial-Cold-StageA.md`, `docs/implementation/R01-Financial-Reader-Link-Validators.md`, `docs/implementation/R01-Accounting-Reader-Closure.md`, `docs/implementation/R01-Cart-Reader-Closure.md`, `docs/implementation/StageA-2.40-Verification.json`, `docs/implementation/Software-Verification-2.40.0.json`, `docs/implementation/R01-Shipment-Payment-GET-Focused-Results.md`, `docs/implementation/R01-Shipment-Payment-GET-Verification.json`, `docs/implementation/R01-Shipment-Payment-GET-Combined-Verification.json`.

Remaining: The64MiB derived financial projection still needs the authenticated cold reader/index, original UUID lookup, pinned live crosslinks and immutable refund/invoice overlays described in the R01 design. No financial pruning is implemented. The upcoming shipment-payment GET uses bounded original financial evidence and a fresh complete shipment guard. Its59 focused checks cover memory/HTTP, synthetic encrypted native files, existing archives and independent-key portable restore on the documented source. Full integrated release gates and store acceptance remain pending. No measured speed improvement is claimed. Original-record families without a supported lifecycle action still have their existing finite limits and explicit verified-backup/capacity-review guidance; there is no generic deletion. Device-local authority and real independent Windows-PC recovery/failover acceptance are separate.

### R02 — Independent offsite backup and cold replacement-PC recovery

A recovery kit preserves the exact verified encrypted backup and offline instructions; protected owner drill records bind backup identity, recovery point and full outage-to-resume time. Independent copies and rehearsals have honest labels.

Evidence: `tests/recovery-kit-r02.test.mjs`, `docs/Recovery-Kit-and-Test.md`, `docs/implementation/Software-Verification-2.37.0.json`.

Remaining: A commissioned independent/offsite destination with verified upload/download identity is still needed. The kit intentionally excludes the installer and passphrase; keep them separately. Actual empty different-PC/user recovery while original hosts are unavailable has not been performed.

### R03 — Unattended restart and startup recovery beyond Windows user sign-in

Optional same-SID Password-logon BootTrigger supervisor verifies original roots, DPAPI, launch release and owned child health. Missing/replaced profiles cannot create a blank independent store; durable stopped/maintenance states and bounded watchdog recovery are retained.

Evidence: `tests/managed-host-r03.test.mjs`, `docs/Unattended-Windows-Host.md`, `docs/implementation/Software-Verification-2.37.0.json`.

Remaining: No real scheduled task was registered. Commission logged-out boots, password policy and Windows encrypted-profile access on each actual host. Use the documented manual sign-in requirement if unsupported. Production remote update/maintenance broker commissioning remains R04 work.

### R04 — Coordinated cluster updates, compatibility checks and rollback

Exact loaded-browser and installed-peer release fencing rejects incompatible changes without erasing current entries. Strict signed-manifest verification, durable staged update intents and code-only interruption recovery are implemented with explicit production commissioning stops.

Evidence: `tests/cluster-updates-r04.test.mjs`, `tests/release-compatibility-r04.test.mjs`, `tests/update-maintenance-r04.test.mjs`, `tests/update-node-r04.test.mjs`, `docs/App-Updates.md`, `docs/implementation/Software-Verification-2.37.0.json`.

Remaining: Production publisher custody/trust and the fresh-owner Windows broker, every-browser drain, durable authority no-promotion barrier and verified all-node resume wiring are not commissioned. Apply remains unavailable until those providers are supplied and verified. Actual cluster update/rollback and physical-device acceptance remain separate.

### R05 — Guided renewal of register credentials, certificates and changed network addresses

Previously pinned-hub signatures and original-device encrypted grants renew expired connections without changing register identity, drawer or Zebra settings. Original issue/accepted renewal receipts recover lost replies; late UI callbacks are fenced. Wrong-account shipment lookups cannot clear old purchase holds.

Evidence: `docs/implementation/Software-Verification-2.37.0.json`.

Remaining: Certificate activation and continuity-managed identity distribution remain blocked until commissioned authority maintenance and stopped-supervisor profile approval are supplied. Actual network-address and multi-host renewal acceptance remains separate.

### R07 — Granular employee permissions and approval policies

Optional job presets, explicit task permissions and distinct-employee one-use refund/discount approvals are implemented. Exact actor, station, amount, request, source and approval proofs survive original-result recovery. Owner/private cost boundaries and changed-employee delayed requests are covered by the combined release gates. Version 2.40 retains original employee, PIN/policy, owner and station scope through delayed private outputs and local configuration writes. Mail-service pickup, payment confirmation, renewal and refund review retain their exact original payment through native publication; already completed outcomes remain saved.

Evidence: `docs/implementation/Software-Verification-2.39.0.json`, `docs/implementation/P1-Shipment-Reports-Private-Scope-2.40.md`, `docs/implementation/Private-Output-Original-Scope-240.md`, `docs/implementation/Private-Output-Mail-Carrier-240.md`, `docs/implementation/Private-Output-Tools-240.md`, `docs/implementation/Owner-Configuration-Original-Scope-240.md`, `docs/implementation/Mail-Payment-Custody-Fences-240.md`.

### R08 — Drawer custody, blind count, variance review and deposit tracking

The unreleased closing-count form now has an optional Bills & coins calculator. Explicit Use this total fills only the existing counted-cash amount; notes, pending request identity and deliberate saving remain unchanged. The current combined source passed 31 managed-browser assertions across three synthetic TLS registers, including a lost closing reply, original UUID retry, employee/PIN changes, owner locking, light/dark/narrow layout and preservation of the unfinished sale, other drawer and local devices. Twelve pure arithmetic checks also passed, with their separate outer evidence-parser failure documented honestly. No custody, blind-count policy, variance approval or bank-deposit ledger is activated.

Evidence: `docs/implementation/R08-Calculator-Source-Plan.md`, `docs/implementation/R08-Calculator-Pure-Verification.json`, `docs/implementation/R08-Calculator-Verification.md`.

Remaining: Implement and prove optional atomic count/continue, named custody, explicit variance/approval rules and cash-only deposit source allocation with full request/Reader/native/backup/continuity closure. Preserve the current fast shared-shift default. An enforced blind-count permission needs redacted endpoints/results; exclusive custody needs reviewed cash-context binding on every cash action. Neither is claimed by a local calculator. Complete final combined release gates, physical store drawer/printer checks and observed novice use before store acceptance.

### R11 — Avoid treating read-only protected searches as continuity mutations

One exact route-effects policy covers shared refresh and continuity. Successful and rejected read-only searches avoid snapshots/intents, keep leadership fencing, and cannot obtain an external-effect permit.

Evidence: `docs/implementation/Software-Verification-2.34.0.json`.

Remaining: Large-history (20,000/100,000) and real Wi-Fi/background-backup latency measurements remain to be performed.

### R12 — Durable recoverable drafts with explicit station and employee ownership

Private protected shipment and import drafts preserve acknowledged typing with staff generation, station ownership, leases and exact original-result recovery. Owner metadata-only handover and explicit finished-note cleanup retain unfinished work and business receipts.

Evidence: `docs/implementation/R12-Draft-Recovery-Design.md`, `tests/work-drafts236.test.mjs`, `tests/work-drafts236-audit.test.mjs`, `tests/work-draft-integration236.test.mjs`, `docs/implementation/Software-Verification-2.37.0.json`.

Remaining: Fresh Windows-PC/user recovery and real store handover remain acceptance work. Keystrokes after the last acknowledged save can still be lost; volatile scan queues are not a durable shipping/import draft.

### R13 — Sealed rescue capture when an unresolved purchase hold blocks normal backups

Read-only owner-encrypted captures preserve unresolved purchase and print evidence. Stage/restart uses the existing recovery controller, retains current target owner access and pauses new work until original-result reconciliation and a separate owner review. Saved-file discovery retains earlier captures.

Evidence: `tests/sealed-rescue-r13.test.mjs`, `tests/sealed-rescue-activation.test.mjs`, `tests/sealed-rescue-review-safety.test.mjs`, `docs/Sealed-Rescue.md`, `docs/implementation/Software-Verification-2.37.0.json`.

Remaining: Actual original carrier-account and physical print-queue review is required. A sealed rescue does not establish an independent/offsite copy or clear an unknown external outcome automatically.

### R14 — Owner credential rotation and documented emergency access recovery

Current-credential rotation revokes owner approvals, and a previously confirmed one-use offline key supports audited emergency access. Request identity is checked across awaited work; target owner credentials survive restore and source history stays passive.

Evidence: `tests/owner-security-r14.test.mjs`, `tests/owner-security-r14-backup.test.mjs`, `docs/Owner-Access-and-Recovery.md`, `docs/implementation/Software-Verification-2.37.0.json`.

Remaining: Real owner recovery-key custody, store-wide acceptance and independently protected witness/device credentials remain separate. Bounded owner audit/request lifecycle is part of the remaining R01 domain work.

### R15 — Persist commissioning evidence per station, version and hardware

The existing short Store trial records protected named observations tied to station, device profile, app release and configuration. Rehearsals remain rehearsals; changed or restored identities request review while retaining earlier evidence.

Evidence: `docs/implementation/Software-Verification-2.37.0.json`.

Remaining: Actual scale reference loads, labels, receipts, sales, network partition, witness and Windows restart checks have not been performed. Missing trusted remote-process/device readbacks stay Needs review. Bounded commissioning-history lifecycle remains R01 work.

### E03 — Catalog capacity advice reaches a dead end at 500 saved items

A stopped zero-stock product can retire from the bounded working catalog, retaining immutable identity/barcode history and a separate refund-stock balance. Owner search/restore, stale import checks and shared reference-save serialization preserve receipts, invoice/delivery links and local drawer/printer boundaries across three TLS registers.

Evidence: `docs/implementation/Software-Verification-2.34.0.json`, `tests/capacity234.test.mjs`, `tests/catalog-archive235.test.mjs`, `tests/catalog-archive235-multiregister.test.mjs`, `tests/catalog-archive235-reference-race.test.mjs`, `tests/lifecycle235.test.mjs`, `tests/catalog-archive235-run.mjs`, `docs/implementation/Software-Verification-2.35.0.json`.

### E04 — Use one accurate vocabulary for shared store versus this register

Reviewed save notices use actual standalone/shared/practice/preview connection context. Register-only settings and unsaved-window instructions retain their distinct scope. This changes wording, not record storage or synchronization.

Evidence: `docs/implementation/Software-Verification-2.39.0.json`.

### E05 — Add a guided physical stocktake and cycle-count session

Guided physical counts retain individual-unit quantities, optional blind review, employee/station leases and explicit handover. Posting checks stock fingerprints, stores one canonical adjustment receipt and recovers the original result after a lost reply. Owner-reviewed cleanup removes only eligible discarded notes; unfinished and posted records remain.

Evidence: `docs/implementation/Software-Verification-2.38.0.json`.

Remaining: Actual scanner and observed store count acceptance remain separate. Financial cold-state pruning is not supplied by stock-count note cleanup.

### E06 — Support multiple retail barcodes and supplier identifiers per product

An owner can add reviewed unit/case codes and supplier references without changing product prices or tax treatment. Original code claims remain reserved across stopping and retirement. Separate CSV review uses private recoverable drafts and exact original import-result recovery. Case scans add reviewed individual units to sales; a stock count still asks for the physical individual-unit quantity.

Evidence: `docs/implementation/Software-Verification-2.38.0.json`.

Remaining: Physical scanner acceptance is separate. Supplier references are identifiers, not a supplier-connection or purchasing automation.

### E07 — Add a migration import mapper for real retailer exports

Retailer CSV column matching retains leading zeros, explicit dollars/cents and reviewed stock/tax choices. Reusable shared mappings contain headers/options rather than uploaded rows. Private drafts retain the chosen mapping identity and exact original import receipts; changed mappings require review. Partial price files preserve existing blank cost, stock, category, reorder and stopped values.

Evidence: `docs/implementation/Software-Verification-2.38.0.json`.

Remaining: Real supplier export acceptance and observed novice task testing remain separate. Unknown tax and account-balance columns are ignored visibly rather than treated as approved financial input.

### E09 — Collect several held packages for one customer in one reviewed pickup

Unreleased 2.41 source supports one reviewed pickup for 2-20 held packages linked to the same customer, one signature and receipt, original fee/payment admission through the native save, and explicit original-receipt recovery. The combined protected three-register cohort passed 33 assertions. No second payment cart, silent partial release or duplicate pickup is used to resolve an uncertain reply.

Evidence: `docs/implementation/E09-Grouped-Package-Pickup.md`, `docs/implementation/E09-Grouped-Package-Pickup-Verification.json`, `docs/implementation/Mail-Charge-Admission-2401.md`.

Remaining: Complete final combined release/package gates. Observe a real clerk, signature device and physical package handover at the store.

### E10 — Add a read-only customer timeline without automatically merging people

Unreleased 2.41 source adds Customers & invoices > History with explicit account-customer, invoice, service-charge, original receipt-line and refund links. Shared names, phone numbers and addresses do not merge people or identify other items on a mixed receipt. The separate focused source passed 30 Node and 60 browser checks, including three TLS registers, employee/PIN changes, paging, original records and unfinished cart/typing preservation. Full current integration and release acceptance remain pending.

Evidence: `docs/implementation/E10-Account-History-Validation.md`, `docs/implementation/E10-Account-History-Current-Validation.json`.

Remaining: Complete the fresh combined-source software, package and extracted-app checks. Other retail, shipping and mailbox links still need explicit reviewed source-linking; they remain in their existing tools. Observe real staff using the history and verify store-specific permissions and consent.

### E12 — Show clock and break status beside the employee name

The top bar reflects actual saved clock state and offers direct clock-in/end-break actions. Unknown replies resolve their original clock request before any explicit same-request retry; signing in and moving registers never invent clock records.

Evidence: `docs/implementation/Software-Verification-2.39.0.json`.

### E13 — Add comparative reports and saved report views before more report menus

Unreleased 2.41 source adds Compare completed days inside Reports: the last 1, 7 or 30 completed store-calendar days against the preceding period, all registers or one original register. Both periods use one bounded financial snapshot and reconcile exact cents, tax, refunds and collected money with the CSV. Partial Today remains separate and nonpositive previous amounts are not presented as a percentage. Separate focused proofs passed a qualified 31 Node controls and 50 browser assertions (23 controlled), including actual employee/PIN/policy changes, delayed replies, private URL ownership, narrow layouts and unchanged cart/typing/device records. Full current-union and release acceptance remain pending.

Evidence: `docs/implementation/E13-Completed-Comparison-Node-Verification.md`, `docs/implementation/E13-Completed-Comparison-Verification.md`, `docs/implementation/E13-Completed-Comparison-Verification.json`.

Remaining: Complete the fresh combined-source software, package and extracted-app checks. Saved views, aligned intraday Today comparisons and custom date ranges remain unimplemented. Profit requires historical cost-at-sale evidence; current stock cost is not substituted. Verify store calendar settings and observe real staff using the comparison.

### E14 — Make supplier ordering and receiving scan-first and searchable

Searchable suppliers/orders, scan/typeahead, case/loose/damaged receiving and original delivery recovery are implemented. Ten reviewed 12-unit cases with two damaged items add 118 usable units. No supplier transmission or payment occurs; costs mask immediately on access changes.

Evidence: `docs/implementation/E14-Scan-First-Receiving.md`, `docs/implementation/E14-Receiving-Verification.json`, `docs/implementation/Software-Verification-2.39.0.json`.

Remaining: Run the combined source-bound release gates and independent package acceptance. Actual novice-operator receiving and physical scanner commissioning remain R15 acceptance.

### E15 — Turn Practice into short guided operator rehearsals

Unreleased 2.41 source provides guided practice lessons and an explicit isolated practice launch from paired registers. Practice retains clear banners and its own synthetic records; it does not spend postage, send messages or use a physical drawer/printer. Ordinary and interrupted launch paths are covered by source-bound browser proofs.

Evidence: `docs/implementation/E15-Guided-Practice-Lessons.md`, `docs/implementation/E15-Paired-Practice-Launch.md`.

Remaining: Complete final combined release/package gates. Real novice task success and timing remain E19 and physical commissioning remains R15.

### E16 — Replace the stale feature matrix and staff guide with a current source-backed guide

Current feature map, staff guide and Windows quick start replace the stale current-facing descriptions. Versioned historical reports remain historical.

Evidence: `docs/implementation/Software-Verification-2.34.0.json`.

### E17 — Provide an accessible alternative to the mandatory pointer-only pickup signature

An owner-approved typed-name signature is available alongside drawing. Fresh policy, consent, authorized identity and paid custody are enforced on save; each typed pickup snapshots the approving actor and policy.

Evidence: `docs/implementation/Software-Verification-2.34.0.json`.

Remaining: A real screen-reader/operator check is still required. Existing stores keep typed signatures off until owner approval.

### E18 — Offer a simpler daily workspace tailored to the employee’s actual jobs

Unreleased source integrates Standard, Shipping, Retail and Mailboxes layouts with permanent All tools and owner-assigned employee choices. Current-union 109 backend checks passed on f8c68b9. After the common session-reply fix, actual three-register workspace browser flow passed 58 assertions on fd83e3c with protected unrelated business and local devices intact. Later pure cancellation foundation source changes retain those as historical component results. Fresh complete final-union release verification remains pending; workspace choices do not grant permissions.

Evidence: `docs/implementation/E18-Daily-Workspace-Preferences.md`, `docs/implementation/E18-Daily-Workspaces-UI-Source.md`, `docs/implementation/E18-Daily-Workspaces-Verification.json`, `docs/implementation/E18-Integration-Source-Review.md`.

Remaining: Complete current combined-source backend/browser and affected legacy flows, then the full release/package gates. Observe actual inexperienced staff using the layouts; layouts do not grant permissions.

### E20 — Print a reviewed batch of price tags across multiple products

Reviewed multi-product copy counts, immutable sources, original queue/device binding, explicit pause/remainder/full-original review and safe unknown-result recovery are implemented. Populated tag batches participate in capacity and backup scans. Employee, owner-lease and policy changes invalidate old views. Evidence uses fake native printing, not physical output.

Evidence: `docs/implementation/E20-Batch-Retail-Tags.md`, `docs/implementation/E20-Batch-Retail-Tags-Verification.json`, `docs/implementation/Software-Verification-2.39.0.json`.

Remaining: Commission actual Windows Zebra media/203 or 300 DPI, barcode scanning and interruption behavior at each physical register. Paired TLS transport acceptance is not part of the synthetic E20 browser proof. A dedicated retail printer override remains outside this existing-queue integration.

### E21 — Use the same stop-selling action before and after product imports

Manual and imported items use the same Edit, Stop selling and Restore item controls with confirmation. Dirty edits, stale source reviews and uncertain replies keep their original stock, barcode claims and saved receipts.

Evidence: `docs/implementation/Software-Verification-2.39.0.json`.

### S01 — An old apartment survives choosing a different street

Units are associated with the base address. Same-address completion retains manual suites; changed bases or conflicting units require an inline choice and block quote/recipient-save readiness.

Evidence: `docs/implementation/Software-Verification-2.34.0.json`.

Remaining: Carrier deliverability and the store address dataset still need real operational review.

### S02 — Full carrier barcode payloads can hit the returns dead end

A strict documented numeric FedEx FDX1D envelope and Code 128 AIM prefix whitelist normalize to the existing tracking identity. No substring guessing or retailer QR authorization is added.

Evidence: `docs/implementation/Software-Verification-2.34.0.json`.

Remaining: Check each physical scanner profile and the supported/unsupported label modes in the real store. Other full formats retain a typed tracking-number fallback.

### S03 — Save each store’s actual FedEx/FASC operating path and approvals

Unreleased 2.41 source records the actual carrier-program operating path and reviewed approvals, with source-bound owner review and read-only employee/owner prerequisite return. FASCnet is not assumed to be a shipping API. The complete feature cohort covers 96 actual/controlled browser assertions; the common owner-PIN foundation is independently covered on maintenance source.

Evidence: `docs/implementation/S03-Employee-and-Owner-Handoff.md`, `docs/implementation/S03-Employee-and-Owner-Handoff-Verification.json`, `docs/implementation/S03-Prerequisite-Request-Scope.md`, `docs/implementation/S03-Prerequisite-Unlock-Verification.json`.

Remaining: Complete final combined release/package gates. Confirm this store's carrier programs, accounts, approval scope and supported automation with the actual provider; a saved configuration is not approval.

### S05 — Resolve pending postage voids through read-only carrier status checks

Unreleased 2.41 source saves exact original EasyPost cancellation observations using explicit GET checks for the original order and every child. Accepted results, native authorization and whole-record capacity remain protected. The terminal owner-follow-up model is an UNACTIVATED pure foundation: modern/legacy original recipes, strict receipts, separate follow-up/provider-credit state and permanent label exclusion. Its independent V1 extraction passed 87 pure checks on 5b81a27; the central production validator still accepts only V1. No owner-review route, native V2 writer, source-hold release or owner-review UI is activated. Customer refunds and settled carrier invoice credit remain separate. The higher operational policy and same-job typed request reservation passed 125 pure checks on 8cf1380, including the earlier 87 controls. New tracked printing now consumes the label-use policy and a fresh complete-original guard, refreshed after its own durable print-intent writes and retained through the native callback. Exact original print intent returns saved state without spooling again; accepted queue outcomes are retained after later failure. That slice passed 147 component checks on edd1a54 and a separate24 existing compatibility checks on e927f53, with their original identities and teardown limits recorded. Other current-use callers, native V2 persistence, print reconciliation and hold release remain unfinished; no physical printer acceptance is claimed.

Evidence: `docs/implementation/S05-Cancellation-Native-Guard.md`, `docs/implementation/S05-Cancellation-Recheck-Design.md`, `docs/implementation/S05-Cancellation-Rechecks-Verification.json`, `docs/implementation/S05-Whole-Record-Capacity-Followup.md`, `docs/implementation/S05-Whole-Record-Capacity-Verification.json`, `docs/implementation/S05-Cancellation-Owner-Pure-Model.md`, `docs/implementation/S05-Cancellation-Owner-Legacy-Pure-Model.md`, `docs/implementation/S05-V1-Validator-Extraction-Verification.json`, `docs/implementation/S05-Pure-Operational-Policy-Verification.json`, `docs/implementation/S05-Tracked-Print-Guard-Verification.json`, `docs/implementation/S05-Tracked-Print-Compatibility-Verification.json`, `docs/implementation/S05-Tracked-Print-Source-Error-Verification.json`.

Remaining: Implement and prove terminal owner follow-up through all native/index/readback, backup/employee links, source holds and every label/custody eligibility consumer before enabling an API or UI. The integrated pure model is not activation. Complete final combined release/package gates and real provider/account credit acceptance. No cancellation POST retry or automatic customer credit is added.

### S06 — Persist tracking and surface a small actionable exception inbox

Unreleased source integrates bounded saved tracking observations and a local exception inbox. Current-union 100 backend checks passed on f8c68b9; after the common session-reply fix, actual protected three-register browser flow passed 35 assertions on fd83e3c. Provider checks are explicit and read-only. Original all-box facts, employee attribution, record/index bounds, unrelated business and local device profiles remain protected. An acknowledgment does not establish carrier custody, delivery, payment or refund. Later source changes and the complete final-union release gate remain unverified.

Evidence: `docs/implementation/S06-Saved-Tracking-Verification.md`, `docs/implementation/S06-Saved-Tracking-Verification.json`.

Remaining: Complete the fresh current-union tracking and full software/package/extracted-app gates. A bounded scheduled hub polling worker remains unimplemented; current checks are explicit read-only requests. Verify actual approved carrier accounts and real package tracking in the store.

### S07 — Scan boxes out and reconcile staff handover with carrier acceptance

Unreleased 2.41 source adds Scan each box inside Carrier pickups, fresh customer/box headings, whole-group checks, deliberate collection confirmation and an original pickup receipt. Duplicate, foreign and unsupported scans cannot advance custody. R12 checklists can resume with explicit ownership and fresh physical checks; lost replies recover the original receipt without another handover. Separate focused proofs passed 43 Node checks and 27 browser checks on their documented source identities. Existing saved carrier reports remain distinct from staff handover.

Evidence: `docs/implementation/S07-Scan-Out-Verification.md`, `docs/implementation/S07-Scan-Out-Verification.json`.

Remaining: Complete the fresh combined-source software, package and extracted-app checks. A dedicated carrier-acceptance reconciliation task remains unimplemented; saved tracking does not certify acceptance. Check actual scanner profiles and carrier collection procedures in the store.

### S09 — Turn hazardous or uncertain contents into a clear referral task

Unreleased 2.41 source gives uncertain or restricted contents a bounded, employee-attributed referral case and owner-appended outcome. The instruction sheet says PACKAGE NOT ACCEPTED and NO POSTAGE BOUGHT. Restrictions cannot be cleared into ordinary shipping; clarification requires a new reviewed shipment. Protected backup/continuity and three-register browser controls preserve the original case.

Evidence: `docs/implementation/S09-Contents-Review-Notes.md`, `docs/implementation/S09-Contents-Review-Notes-Verification.json`.

Remaining: Complete final combined release/package gates. This is referral support, not dangerous-goods certification or legal permission; verify actual carrier training and operating policy at the store.

