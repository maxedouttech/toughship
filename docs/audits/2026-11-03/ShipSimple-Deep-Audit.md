# ShipSimple deep audit and improvement roadmap

Audit date: November 3, 2026 · America/Los_Angeles. Reviewed release: **2.33.0**, commit `66662915f6a7850108072761b2669df8a5c688b8`.

ShipSimple already has a broad pack-and-ship feature set. Its best next investment is safe input handling, sustainable records and proven store connections, followed by fewer steps for repeated counter work. Adding more unrelated screens would increase complexity before those foundations are settled.

This audit maps **54 distinct improvements** across eight workstreams. They are not 54 broken features: four issues were reproduced, other items are code-confirmed limitations, conditional integrations or new opportunities. Four duplicate specialist recommendations were merged. Application code and real store data were left unchanged.

## Read these four findings first

| Finding | What was actually reproduced | First action |
| --- | --- | --- |
| A01 | Barcode-shaped keyboard input in Cash received completed an unintended synthetic cash sale. | Prevent scanner/Enter input from authorizing payment. |
| A02 | A second scan during a deliberately delayed item save was lost and the search cleared. | Add a visible, bounded, recoverable scan queue. |
| S01 | Changing from one street/unit to a different street without a unit retained the old apartment. | Bind the unit to its base address and review changes. |
| R01 | A correct employee PIN failed at 25,000 valid staff audit entries; original records stayed intact. | Add all-domain capacity warnings and a safe owner path, then design supported archives. |

Until A01/A02 are fixed, keep scanner focus in item search and wait for each item to appear. A01 changed a synthetic cash record; this audit did not charge a card, buy postage, open a physical drawer or use a physical scanner. Capacity findings are threshold-dependent, not a claim that the current store has reached those limits.

## Evidence and confidence

- Three specialist reviews produced 51 raw findings; seven additional root findings and four duplicate merges produce the 54-item portfolio.
- 176 source anchors were checked for file existence and valid line numbers. Four operational issues have saved reproduction evidence.
- The audit ran 54 reliability and 133 shipping focused test executions. These are selected regression runs, not 187 new independent features or a rerun of the full release cohort.
- axe-core 4.14.0 inspected 12 actual UI states. Fourteen capture/isolation steps completed, with no uncaught script errors or outside service calls. Six unique contrast targets failed the selected automated rule; one register scroll region needs manual keyboard review. This is not WCAG certification.
- The existing 2.33 release evidence contains 2,073 Node tests, 848 browser assertions and a separate 45-check exact-ZIP first-launch run. New scanner/address/capacity scenarios expose gaps that those earlier checks did not cover.
- The npm bulk advisory endpoint returned HTTP 200 and no advisories for eight queried pinned dependency versions at check time. This does not cover every dependency, the operating system, drivers or all security risks.
- No production records, actual customer data, live carrier/processor credentials or physical equipment were used. Synthetic browser fixtures preserved their control records and verified cleanup.

## What already exists

| Area | Existing capability | Important boundary |
| --- | --- | --- |
| Shipping counter | Separate sender/recipient, reviewed address paste/suggestions, multi-box dimensions and weight, packing charges, current/manual price provenance and one-time 20% markup. | Live carrier/account eligibility and physical device results remain conditional. |
| Paid labels and recovery | Canonical payment-before-purchase, original labels, box tracking, reprint history, unsafe/unknown purchase holds and explicit unused-postage void requests. | Pending carrier refund reconciliation and broader certified carrier/DPI profiles are gaps. |
| Returns and held packages | Multi-box prepaid/partner QR guidance, print/packing charges into the register, receipts, custody board, receiving/pickup records and carrier paperwork. | Partner approval, full scanner payloads, grouped customer pickup and carrier acceptance reconciliation need attention. |
| Retail and inventory | Favorites, barcode assignment, category management, reviewed CSV templates/imports, stock changes, supplier orders/receiving, multiple sticker sizes/copies and price tags. | Rapid scan safety, 500-item retirement, alias barcodes, stocktake sessions and real export mapping are next steps. |
| Mailboxes and customers | Color-coded wall, box layout, price plans, rentals/renewals, payment links, official form drafts, consented customer contacts, invoices and forwarding. | Customer timeline, collections policies and later tokenized auto-billing can extend the current system. |
| People and registers | Required employee PIN, lock/switch with work retained, clock/breaks, counted drawers, up to 16 configured registers, TLS pairing and explicit sale ownership/transfer. | Roles are coarse; actual store commissioning, renewal and coordinated release compatibility are prerequisites for reliance. |
| Owner reports | Ten retail report kinds plus shipping/carrier-bill/accounting tools, original IDs and exact-cent control totals, CSV/print and ready-written messages. | Historical item COGS, comparison views and carrier adjustments linked to bookkeeper exports are incomplete. |
| Recovery and support | Encrypted writes/history, verified backups and extra-drive copies, restore rehearsal, independent-witness continuity, readiness, practice and guided first setup. | Cold replacement/offsite recovery, lifecycle rollover and persistent commissioning evidence still need work. |

Do not rebuild backups, the mailbox wall, ordinary CSV imports, multi-register sales, barcode labels, pickup records or reports as if they were absent. Extend their existing state and permission contracts. The older PostalPoint parity sheet still describes superseded limits; E16 replaces that planning trap.

## Priority is different from a launch requirement

**P0** is an immediate financial-intent defect. **P1** is high priority for its affected scenario, not necessarily a blocker for every store. **P2** is a planned operational or architectural improvement. **P3** is an optional or dependency-blocked expansion. Severity, evidence strength and the affected operating gate remain separate in the backlog.

Examples: cards block replacing the register for card customers, but not an explicitly cash-only trial. A full-payload barcode decoder is conditional on the scanner profile; a tested profile emitting human-readable tracking can be an interim path. Record capacity must be handled before the measured thresholds; a monitored small pilot does not demonstrate long-term capacity.

## Recommended sequence

### 1. Fix safety and remove dead ends

Patch the scanner and address reproductions first. Add truthful capacity warnings and an owner recovery route while the full archive design is built.

Included work: `A01`, `A02`, `S01`, `S02`, `R01`, `E03`, `A03`, `E17`, `A05`.

### 2. Prove a small store pilot

Use the actual accounts, approved portals, devices, staff and store network. Record commissioning instead of treating configured settings as proof.

Included work: `S03`, `R15`, `S13`, `R02`, `R03`, `R04`, `R05`, `R14`, `E15`, `E16`, `E19`, `S09`.

### 3. Make repeated counter tasks faster

Prioritize measured operator bottlenecks. Preserve the familiar counter and extend existing tools instead of adding more menu destinations.

Included work: `R07`, `E05`, `E07`, `R12`, `E09`, `E14`, `E06`, `E20`, `E21`, `E18`, `E04`, `E12`, `A04`, `R11`.

### 4. Connect payments and trusted owner insight

Choose the real card processor first. Tie margin to immutable cost evidence and actual carrier credits; keep unknown amounts explicit.

Included work: `R06`, `R08`, `R09`, `S14`, `A07`, `E13`, `R10`, `A06`, `R13`.

### 5. Automate customer and shipping follow-through

Build durable status and exception handling before optional customer-facing automation or recurring charges.

Included work: `S05`, `S06`, `S07`, `S08`, `S10`, `S11`, `S12`, `S15`, `E10`, `E22`.

### Phase exit conditions

1. **Safety:** scanner payment/queue and address-unit reproductions are fixed with regressions; capacity ceilings have visible warnings and a non-destructive owner path.
2. **Store pilot:** the actual carrier/FASC route is confirmed, each printer/scale/scanner/drawer is checked, a backup is restored on spare equipment, and actual PCs/witness survive the agreed restart and partition tests. Card use needs its selected provider integration.
3. **Daily speed:** novice staff complete repeat tasks with fewer detours, exact scan acknowledgements and no lost drafts. Measure new-customer address entry separately from saved-customer or pasted-address work.
4. **Owner insight:** settlement, cash counts, credits and cost basis reconcile to original IDs. Unknown costs and pending refunds remain explicit.
5. **Automation:** status histories and retries are durable and idempotent before unattended notifications, recurring billing or customer-facing workflows are enabled.

## Dependencies that matter

```mermaid
flowchart LR
  A01[Scanner intent] --> A02[Recoverable scan queue]
  R01[Record lifecycle] --> E03[Catalog retirement]
  A05[Repeatable release gates] --> R04[Coordinated updates]
  R15[Store commissioning] --> S13[Tested device profiles]
  S03[FedEx approved operating path] --> S13
  R06[Selected card processor] --> E22[Mailbox auto billing]
  E05[Stocktake] --> A07[Cost evidence at sale]
  E14[Receiving cost evidence] --> A07
  A07 --> E13[Trusted comparisons and margin]
  S06[Durable tracking] --> E10[Customer timeline]
  S06 --> S10[Claims evidence]
```

## Daily workflow changes worth designing together

**Retail:** start/continue a named saved sale, accept scans into a visible queue, adjust the reviewed cart, and deliberately finish payment. Keep a short sale nickname or resume code so multiple parked sales are distinguishable. A moved sale carries items and evidence, while cash entry and hardware remain at the receiving register.

**Shipping:** identify the approved carrier path, enter/paste or select addresses, review an apartment when its base address changes, read stable weight for each box, and use the current price. Preserve one paid source through label purchase, print/reprint, pickup acceptance, tracking exceptions and any carrier credit.

**Mailboxes and pickup:** select one customer, review all selected held packages, verify authority once where policy permits, collect combined fees and produce one custody receipt retaining each package’s history. Keep rental obligations separate from recurring payment authority.

**Owner opening and closing:** extend the existing attention surfaces into one small actionable exception list: unfulfilled paid labels, unresolved prints/purchases, cash variances, pending carrier credits, expiring connections and overdue accounts. Link to original records rather than creating another set of duplicate records or menus.

## Measured UI and engineering findings

At the sampled PIN screen, the development-PC fixture had 209 requests, 2.52 MB decoded resources, 123 script requests, 70 link-loaded resources, 48 dialogs and 4,179 DOM nodes. DOM content loaded in roughly 234 ms. That is a good local load measurement, not evidence of current slowness. It reveals a sizable eager initialization footprint that should be measured on store PCs before refactoring.

The repository has 128 browser modules and 75 CSS files, with 69 static imports from the main counter module. The largest maintained financial/UI files are dense and cross-cut several workflows. Proposed improvements are measurable budgets, shared contracts, versioned route-effect metadata and lazy owner workspaces—not a wholesale rewrite while critical workflows are still settling.

For accessibility, review the six contrast targets and manually check scrolling, focus, zoom, errors and announcements on the actual supported Windows browser. A pointer-only mandatory signature needs a properly audited accessible alternative; it should not be replaced by an unrecorded bypass.

## Store acceptance and decisions still needed

| Decision or check | Why it matters | Safe work possible before it |
| --- | --- | --- |
| FedEx/FASC approved product and program permissions | Login, resale rights, approved shipping automation, QR returns and hold-location approval are separate. | Configurable approved portal, capability records and guided handoff. |
| Card provider and terminal model | Determines tokenized payment, refunds, reconciliation and subscriptions. | Adapter contracts, clear disconnected setup and cash/check tests. |
| Actual Zebra resolution/media, Bixolon/drawer/scanner/scale modes | Windows visibility alone does not prove correct output, barcode reading or drawer targeting. | Profiles, diagnostics and isolated protocol tests. |
| Main/backup/witness devices and real network | A loopback TLS proof does not establish Wi-Fi, restart, user sign-in or power-loss behavior. | Commissioning workflow, supported recovery targets and rehearsals. |
| Separate backup destination and recovery custody | An extra folder on the same disk is not independent disaster recovery. | Encrypted offsite/cold-recovery design and restore rehearsal. |
| Record retention, volume and inventory valuation policy | Needed for archives, costs, refunds and reliable margin terminology. | Capacity instrumentation and explicit unknown-cost records. |
| Novice staff pilot and task baseline | Automated checks cannot prove a new employee learns the counter in 5–10 minutes. | Guided practice and an observed, measurable task script. |

## External feature benchmark and expansion policy

PostalPoint’s public materials suggest useful ideas such as carrier-package scanning, connected payment plugins, electronic customs, customer notifications and supported hardware profiles. Those are reference capabilities, not proof of current parity or a reason to copy every screen. ShipSimple should favor scanner safety, record durability, approved operating paths and the store’s repeated tasks first. [Feature reference](https://postalpoint.app/features), [FAQ](https://postalpoint.app/faq), [hardware manual](https://docs.postalpoint.app/setup/supported_hardware/).

Freight/LTL, certified mailing, unattended kiosks, unrestricted plugins, multi-store cloud synchronization and a public customer portal should follow validated demand and the required payment, carrier, privacy and support foundations. They are discovery candidates, not promised support in this release. No plan should claim support for every terminal or device through one generic connection.

A local Windows app should normally consume carrier status through controlled outbound polling or an intentionally secured relay. Do not expose the local counter API to the Internet merely to accept webhooks. Tracking data and carrier-refund credits are separate from a customer refund or physical carrier acceptance. [EasyPost Tracker documentation](https://docs.easypost.com/docs/trackers).

## Full improvement backlog

Effort labels are relative planning sizes: S is localized, M spans a small workflow, L is a substantial durable workflow or migration, and XL is cross-cutting integration/valuation work. They are not calendar estimates or quotes; external approval time is separate.

### Safe and fast checkout

Every scan and payment follows the operator’s deliberate intent.

#### A01 · A barcode can submit the cash-payment form instead of adding an item

**P0 · Reproduced issue · effort M**

Evidence strength: Reproduced in the actual isolated application with scanner-shaped keyboard input; no physical scanner used. Operating gate: Before live checkout.

Already present: Barcode plus Enter adds a saved product when item search has focus. Cash/check receipts use exact cents, authenticated employees and station-local drawers.

Impact: With Cash received focused, typing saved barcode 000233001 followed by Enter completed a synthetic $6 sale with $233,001 tendered and $232,995 change, without clicking Finish cash sale. This corrupts the payment record; it was not a card debit, carrier purchase or physical drawer operation.

Proposed change: Create one scanner-aware input boundary and require a deliberate payment-control action. Barcode input must never authorize a cash/check payment, clock action or other financial mutation. Do not rely on typing speed alone to identify or authorize scanning. Support explicit scanner prefixes/profiles and ordinary keyboard access to the payment button.

Depends on: Explicit input-intent model; Scanner profile and focused-field acceptance.

Acceptance:
- Scanning numeric and alphanumeric product codes while cash, check, price, PIN, address or search fields are focused cannot finish payment.
- Typing a legitimate amount and activating the payment button with mouse or keyboard still completes exactly one reviewed sale.
- Holding or changing employee identity while scan/payment work is pending cannot run the previous employee's task.
- Canonical receipt, stock and drawer totals stay unchanged in every rejected scan case.

Code: [dist/register-ui.mjs:275](../../../dist/register-ui.mjs#L275), [dist/register-ui.mjs:291](../../../dist/register-ui.mjs#L291), [lib/register.mjs:34](../../../lib/register.mjs#L34).
Reproduction/evidence: `output/deep-audit-2026-11-03/browser/scanner-audit-summary.json`.
Primary references: [www.w3.org](https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html).

#### A02 · A second scan can disappear while the first item is saving

**P1 · Reproduced issue · effort M**

Evidence strength: Reproduced through actual browser and register APIs while deliberately holding the first save; real-store frequency unmeasured. Operating gate: Before relying on scan-first sales.

Already present: The register serializes its UI actions and uses canonical saved cart revisions.

Impact: Two different product scans were entered while the first item request was held. After it completed, the cart contained only the first item and the search box was empty. The operator received no retained second item to resolve.

Proposed change: Use a bounded, visible scan queue with accepted/pending/failed counts and a distinct acknowledgement after each canonical save. Preserve the same request identifier during uncertain-save recovery. Pause on lock, ownership change or lost connection; never silently drop, auto-pay or blindly replay an uncertain scan.

Depends on: A01 scanner intent boundary; Canonical request recovery and bounded queue ownership.

Acceptance:
- A burst of at least 100 configured test scans is either saved exactly once per accepted scan or explicitly retained as pending/failed.
- Interleave slow saves, repeats, unknown codes, employee switches and register transfers without losing or duplicating a scanned item.
- Queue overflow and disconnected states show an actionable stop message before accepting more scans.
- The customer total and scan confirmation follow the canonical saved cart.

Code: [dist/register-ui.mjs:81](../../../dist/register-ui.mjs#L81), [dist/register-ui.mjs:275](../../../dist/register-ui.mjs#L275).
Reproduction/evidence: `output/deep-audit-2026-11-03/browser/scanner-audit-summary.json`.

#### S01 · An old apartment survives choosing a different street

**P1 · Reproduced issue · effort M**

Evidence strength: high. Operating gate: Before new-address shipping.

Impact: A novice can change the delivery street and unknowingly keep the old apartment, producing an incorrectly addressed label or correction charge.

Proposed change: Track the base address associated with the unit. Preserve manually typed units during completion of that same address. When the base street/locality changes, require an explicit keep-or-clear unit choice or visibly flag it for review before payment.

Acceptance:
- Select synthetic 123 MAIN ST/APT 1, then select 99 RETURN AVE without a unit: old APT 1 cannot silently remain approved.
- Typing Suite 9 then choosing the completion of the same street keeps Suite 9.
- Same protections apply to sender and recipient, saved address changes, delayed results and employee switches.

Code: [dist/address-fields.mjs:38](../../../dist/address-fields.mjs#L38), [dist/address-fields.mjs:40](../../../dist/address-fields.mjs#L40), [tests/address-fields-browser.js:47](../../../tests/address-fields-browser.js#L47).

#### S02 · Full carrier barcode payloads can hit the returns dead end

**P1 · Feature or improvement · effort M**

Evidence strength: high; physical scanner output remains unknown. Operating gate: Before using a scanner profile that emits full carrier payloads.

Impact: A legitimate label can scan as an unsupported code when the scanner transmits the full carrier barcode rather than only the human tracking number. The novice has to retype or misidentify it as a retailer QR.

Proposed change: Add strict, carrier-specific normalization for documented barcode payloads and supported scanner prefixes. Decode only known structures, show the extracted number and carrier for physical comparison, and preserve ambiguity. Do not accept arbitrary substring matches as valid postage.

Depends on: R15.

Acceptance:
- Documented synthetic full FedEx payload extracts the correct tracking number and matches the human-readable number.
- Configured AIM-prefix scans, CR/LF suffixes and normal 1D tracking values work; unknown GS1 or unrelated QR payloads remain blocked.
- The scanner test exercises product, shipping, returns and shelf-label modes without adding anything to a real sale.

Code: [dist/return-labels-core.mjs:4](../../../dist/return-labels-core.mjs#L4), [dist/return-labels-core.mjs:8](../../../dist/return-labels-core.mjs#L8), [dist/returns-ui.mjs:44](../../../dist/returns-ui.mjs#L44).
Primary references: [www.fedex.com](https://www.fedex.com/us/developer/downloads/pdf/2025/FedEx_Ship_Manager_Server_20.09_Transaction_and_Coding_Reference_Guide.pdf), [developer.fedex.com](https://developer.fedex.com/api/en-mz/catalog/ship/docs.html).

#### A03 · Finish contrast and keyboard-scroll accessibility across the shared theme

**P1 · Feature or improvement · effort S-M**

Evidence strength: axe-core 4.14.0 checked 12 actual UI states; this is not a WCAG certification. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: The app has native dialogs, labelled controls, large targets, PIN keypad, dark/large display preferences and a skip link. Eight of the sampled states had no findings under the selected axe rules.

Impact: Six unique visible contrast targets failed the automated AA rule: lb/oz suffixes (4.15:1), cart state (3.41:1), empty-cart text (3.54:1), and two footer spans (3.52:1). A register scroll area was also flagged for keyboard review, with the rule specifically mentioning Safari; this is not a proven Windows keyboard trap.

Proposed change: Adjust shared color tokens for secondary text and validate each supported theme. Review scrollable sale lines using keyboard and assistive technology on the supported Windows browser. Add automated axe checks plus a short manual keyboard/zoom checklist to release verification.

Depends on: Supported browser/theme matrix; E17 accessible signature handling.

Acceptance:
- The six reproduced contrast targets meet the applicable contrast requirement in light, dark and large-text states.
- A keyboard user can reach, read and operate long sale lists without a pointer.
- Repeat the 12-screen axe set after changes, then manually check focus order, errors and announcements.
- No accessibility fix reduces financial intent checks or removes accessible payment-button activation.

Code: [dist/index.html:32](../../../dist/index.html#L32), [dist/counter-shell.mjs:83](../../../dist/counter-shell.mjs#L83), [dist/register-ui.mjs:280](../../../dist/register-ui.mjs#L280).
Reproduction/evidence: `output/deep-audit-2026-11-03/browser/quality-audit-summary.json`.
Primary references: [github.com](https://github.com/dequelabs/axe-core), [www.w3.org](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html).

#### E17 · Provide an accessible alternative to the mandatory pointer-only pickup signature

**P1 · Code-confirmed issue · effort M**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Signature canvas has a name, focusability, consent and safe bounded strokes; signature can be optional.

Impact: A paid authorized pickup can become impossible for a customer unable to draw with the pointer.

Proposed change: Provide a reviewed accessible signing method or a separately authorized exception workflow with a reason and audit record. Have the owner confirm their acceptance policy; do not silently fabricate a signature or claim legal equivalence.

Depends on: owner pickup policy; custody/audit model; accessibility validation.

Acceptance:
- Complete the permitted alternative by keyboard with a screen reader.
- Every exceptional release records the chosen policy, approving actor, reason and original package IDs.
- Signature and consent are never asserted when none was captured.

Code: [dist/mail-services-ui.mjs:165](../../../dist/mail-services-ui.mjs#L165), [dist/mail-services-ui.mjs:170](../../../dist/mail-services-ui.mjs#L170), [dist/mail-services-ui.mjs:181](../../../dist/mail-services-ui.mjs#L181).

### Durable store records

Saved work survives growth, interruption and replacement hardware.

#### R01 · Supported record lifecycle and capacity forecasting before a valid employee is locked out

**P1 · Reproduced issue · effort XL**

Evidence strength: Verified code and synthetic execution. Operating gate: Before capacity limits; monitored trials do not prove indefinite operation.

Already present: Register has validated append-only history, checkpoints, capacity warnings and backups. Staff storage preserves every audit and time record.

Impact: At 25,000 staff audit entries a correct employee PIN fails with STAFF_CAPACITY413; clock records also have finite limits. The owner-facing storage health covers register/backup/disk capacity but does not forecast staff counters. Register100,000 actions and64MiB derived state are separate ceilings. No supported archive rollover was found in the reviewed API surface.

Proposed change: Design verified archive generations with searchable original receipts and stable cross-record links, smaller active projections, all-domain capacity metrics, growth forecasts and a guided owner rollover. Do not simply lift constants or delete journals. Ensure valid sign-in remains possible for safe archive/recovery at limits.

Depends on: Business retention policy and supported archive format; Backup and restoration format compatibility.

Acceptance:
- A synthetic store crossing 25,000 staff audit entries still offers a supported owner recovery path without editing protected files.
- Archiving and restoring 100,000 register events preserves sale, refund, invoice and stock links and original hashes.
- Capacity alerts cover staff audits, requests, shifts, customer imports, notifications, labels and backup budgets.
- Original receipts remain searchable and refundable according to store policy after rollover.

Code: [lib/staff.mjs:11](../../../lib/staff.mjs#L11), [lib/staff.mjs:51](../../../lib/staff.mjs#L51), [lib/staff.mjs:60](../../../lib/staff.mjs#L60), [lib/register-store.mjs:86](../../../lib/register-store.mjs#L86), [lib/storage-health.mjs:12](../../../lib/storage-health.mjs#L12), [lib/backups.mjs:37](../../../lib/backups.mjs#L37).
Reproduction/evidence: `output/deep-audit-2026-11-03/reliability-capacity-probe.json`.

#### E03 · Catalog capacity advice reaches a dead end at 500 saved items

**P1 · Code-confirmed issue · effort L**

Evidence strength: high. Operating gate: Before the saved catalog reaches 500 items.

Already present: Items have a visible saved-items count; stopped products retain historical links.

Impact: A store that retires seasonal products can permanently stop adding products despite following the displayed advice.

Proposed change: Give actionable capacity warnings before the limit and implement a reviewed retired-catalog archive that keeps immutable receipt/stock references. Do not simply raise limits without storage and startup benchmarks.

Depends on: history-safe catalog version/archive design; capacity and restored-backup tests.

Acceptance:
- At 500 items with inactive history, the app offers a route that actually permits a new product.
- Historical receipts/refunds/barcodes and stock reports still resolve archived products.
- Warn at documented thresholds; current counts and supported capacity appear in readiness.

Code: [lib/register.mjs:86](../../../lib/register.mjs#L86), [lib/counter-utilities.mjs:179](../../../lib/counter-utilities.mjs#L179), [dist/retail-inventory-ui.mjs:74](../../../dist/retail-inventory-ui.mjs#L74).

#### R12 · Durable recoverable drafts with explicit station and employee ownership

**P1 · Feature or improvement · effort L**

Evidence strength: Verified published behavior. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Saved unpaid carts can move between registers. The UI preserves local per-cart entry fields across employee changes, and import drafts are hidden in memory for their original employee.

Impact: Closingbrowser/restartingPC loses unsubmittedaddress/import/editorfields evenwhilesavedcartitemsremain. A novicecaninterpret keptdrafts as crash-safe or transfer-safe.

Proposed change: Add encrypted autosaved drafts with a limited retention period, employee and station ownership, conflict versions, and clear resume or discard actions. Keep private contact files out of public counter state. Never persist PINs or automatically apply an old quote, payment or purchase after recovery.

Depends on: Encrypted draft schema and retention R01; Privacy and consent policy; Common navigation and suspension lifecycle; private per-employee draft storage; retention policy and backup/restore behavior; schema migration and stale-preview rebuild.

Acceptance:
- A browser crash and PC restart restore typed shipment and import corrections to the authorized employee.
- Another employee cannot read private drafts without an explicit approved handover.
- Resuming checks the current catalog and quote, clears old approvals, and performs no automatic payment or purchase.
- A corrected import resumes after a controlled restart for the original authorized employee.
- Other employees see no filenames, contacts or costs.
- Restore requires fresh review; uncertain accepted saves recover the original request before any rebuild.

Code: [docs/Counter-Features-2.33.0.md:21](../../../docs/Counter-Features-2.33.0.md#L21), [dist/register-ui.mjs:36](../../../dist/register-ui.mjs#L36), [dist/customer-import-ui.mjs:9](../../../dist/customer-import-ui.mjs#L9), [dist/retail-inventory-ui.mjs:25](../../../dist/retail-inventory-ui.mjs#L25), [dist/customer-import-ui.mjs:18](../../../dist/customer-import-ui.mjs#L18).
Merged specialist aliases: E08.

#### R02 · Independent offsite backup and cold replacement-PC recovery

**P1 · Conditional integration or acceptance · effort L**

Evidence strength: Verified existing capability and documented limitation. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Encrypted daily backups, verified extra-copy folder and a temporary safe-recovery rehearsal already exist; three-PC continuity already protects an individual host failure.

Impact: Copies on the same premises and same-account rehearsal do not establish recovery after loss of all PCs, unavailable Windows credentials, or a damaged drive. Current backup scheduling requires the app to be running.

Proposed change: Add an optional approved independent/offsite destination for encrypted backups, verified upload/download identity, backup-age alerts and an owner-friendly cold restore kit with explicit passphrase custody. Establish measurable recovery point and recovery time targets through a real spare-PC drill.

Depends on: Owner choice of backup destination and passphrase custody; Capacity and retention design R01; Remote provider setup if selected.

Acceptance:
- Restore on an empty different Windows PC and user while the source PC is unavailable.
- Reconcile exact sales, stock, mailbox, label and employee records after restoration.
- A disconnected destination preserves the verified local copy and clearly reports the missing independent copy.
- A planned loss-of-all-primary-devices drill meets agreed recovery time and recovery point targets.

Code: [lib/backups.mjs:319](../../../lib/backups.mjs#L319), [lib/backups.mjs:304](../../../lib/backups.mjs#L304), [docs/Automatic-Store-Backup.md:43](../../../docs/Automatic-Store-Backup.md#L43).

#### R13 · Sealed rescue capture when an unresolved purchase hold blocks normal backups

**P2 · Feature or improvement · effort M**

Evidence strength: Verified backup gate; rescue design proposal. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Normal backups require idle, consistent records and refuse an active purchase hold. Unknown external outcomes remain saved for review.

Impact: If a PC begins to fail while a carrier purchase is uncertain, the normal backup action cannot capture a fresh backup before that hold is resolved. Recovery then depends on the older verified backup, an existing continuity copy or protected file preservation.

Proposed change: Provide a read-only encrypted rescue capture with the current records, pending intents and version proof. Clearly distinguish it from a normal ready-to-restore backup. A separate owner recovery review must reconcile uncertain external actions; do not relax normal backup consistency gates.

Depends on: Backup validation and catalog of uncertain states; Private rescue bundle; Cold recovery R02.

Acceptance:
- A purchase hold still blocks normal backup, while rescue capture preserves exact records without clearing the hold.
- A restored rescue capture keeps purchases disabled until the owner reconciles original carrier results.
- The rescue bundle uses owner-controlled encryption and excludes plaintext PINs and secrets.

Code: [lib/backups.mjs:261](../../../lib/backups.mjs#L261), [docs/Automatic-Store-Backup.md:37](../../../docs/Automatic-Store-Backup.md#L37).

#### R14 · Owner credential rotation and documented emergency access recovery

**P2 · Feature or improvement · effort L**

Evidence strength: No ownerrotation/reset route found in reviewedsecurity/API surface. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Owner PIN and passphrase hashing, persistent lockout, bounded owner sessions and employee PIN reset already exist.

Impact: The reviewed security service can initially set and verify the owner credential, but exposes no supported owner credential change or lost-credential recovery operation. That can leave an owner dependent on unsupported file editing after compromise or loss.

Proposed change: Add an authenticated owner credential change with current credential verification and revocation of old owner sessions. Design a separately held offline recovery key or equivalent owner proof and an audited recovery procedure. Do not introduce a universal master PIN or unauthenticated reset.

Depends on: Owner recovery threat model and custody; Backup restoration compatibility; Cluster-wide session revocation.

Acceptance:
- Rotating owner access invalidates old owner sessions on every register without altering employee or financial records.
- Lost-credential recovery requires previously established owner proof and writes a recovery audit.
- Portable backup restoration and continuity takeover respect the current credential generation.

Code: [lib/security.mjs:90](../../../lib/security.mjs#L90), [lib/security.mjs:135](../../../lib/security.mjs#L135), [lib/staff.mjs:59](../../../lib/staff.mjs#L59).

### Proven store connections

Each register and account has a supported, tested operating path.

#### S03 · Save each store’s actual FedEx/FASC operating path and approvals

**P1 · Conditional integration or acceptance · effort M plus external approval lead time**

Evidence strength: high primary-source requirement; this store approval unknown. Operating gate: Before claiming an approved FedEx/FASC operating path.

Impact: This store specifically uses FASCnet. A working API or browser login alone may not satisfy its shipping, drop-off scan, QR or hold-location operating agreement.

Proposed change: Add a location-specific carrier capability record: sold shipping, drop-off scanning, QR returns and HAL each with approved system, evidence/reference, checked date and owner. Allow the approved RetailShip or other approved portal as the store’s FedEx destination. Keep unsupported paths visibly in guided handoff mode until program approval is established.

Acceptance:
- FedEx setup distinguishes account login, resale permission, approved automation, QR returns and HAL instead of one connected checkbox.
- A stored RetailShip/approved portal opens from the normal shipping and returns actions without entering credentials into ShipSimple.
- Unknown or unapproved programs cannot be portrayed as live, approved FedEx automation.

Code: [lib/easypost.mjs:40](../../../lib/easypost.mjs#L40), [dist/website-carriers.mjs:3](../../../dist/website-carriers.mjs#L3), [dist/returns-ui.mjs:63](../../../dist/returns-ui.mjs#L63), [docs/Counter-Features-2.27.0.md:39](../../../docs/Counter-Features-2.27.0.md#L39).
Primary references: [fascnet.com](https://fascnet.com/application/about_fasc/shipping_automations.php), [www.fedex.com](https://www.fedex.com/en-us/shipping/fedex-authorized-ship-center.html).

#### R15 · Persist commissioning evidence per station, version and hardware

**P1 · Conditional integration or acceptance · effort M**

Evidence strength: Verified worksheet design; no live commissioning performed by thisaudit. Operating gate: Before relying on physical equipment or automatic store-PC takeover.

Already present: The store trial guide links to actual tools and prints a checklist. Equipment tools retain dated manual confirmations. Automated tests cover many isolated financial and failover scenarios.

Impact: Opening a guide cannot verify actual Windows devices, carrier accounts, Wi-Fi failover or cash counts. No persistent commissioning record ties those physical results to a station, software release, device configuration and named approver.

Proposed change: Add explicit owner-approved commissioning records with scenario, station, hardware identity, release, timestamp, employee, evidence, result and any waiver. Mark relevant checks for review after a device, driver or critical software change. Keep the ordinary walkthrough short and friendly.

Depends on: Actual store devices and approved carrier/payment accounts; Cold recovery R02; Agreed recovery targets and measurable acceptance scenarios; S03.

Acceptance:
- Run actual main-PC power loss, network partition, witness restart, Windows restart and connected equipment checks with customer data isolated.
- Resume the original work with no duplicate postage, stock or cash movement and record each result.
- Device or critical version changes mark the affected evidence for review without claiming an automatic failure.
- A changed printer queue, DPI, stock profile or device connection invalidates only its affected acceptance record.
- The actual BCA-222 is checked for zero, two reference loads, settling, unplug/replug, browser restart and employee lock; raw weights need not enter support logs.
- Both registers retain distinct devices and pass one actual sale/label/receipt plus a planned main-PC restart and recovery drill.

Code: [dist/store-trial-ui.mjs:2](../../../dist/store-trial-ui.mjs#L2), [dist/store-trial-ui.mjs:10](../../../dist/store-trial-ui.mjs#L10), [docs/Automatic-Store-Backup.md:47](../../../docs/Automatic-Store-Backup.md#L47), [dist/store-trial-ui.mjs:4](../../../dist/store-trial-ui.mjs#L4), [dist/usb-scale-ui.mjs:21](../../../dist/usb-scale-ui.mjs#L21), [docs/Mettler-USB-Scale.md:3](../../../docs/Mettler-USB-Scale.md#L3), [lib/readiness.mjs:57](../../../lib/readiness.mjs#L57).
Merged specialist aliases: S04.

#### S13 · Show and extend printer/carrier compatibility as tested profiles

**P1 · Conditional integration or acceptance · effort L for another carrier profile; XL for broad hardware support**

Evidence strength: high code; actual printer resolution needs physical verification. Operating gate: Before the claimed carrier/DPI combination is used.

Impact: The same physically working 300 DPI Zebra can be approved for UPS but unavailable for the store’s main FedEx automated shipping path. A new register/device cannot be assumed compatible merely because Windows sees it.

Proposed change: Expose a simple tested matrix during setup: this printer, this resolution, label stock, carrier/provider, supported route and last physical scan. Prioritize an approved native FedEx300 path if needed, preserving original barcode geometry and provenance. Add future models through explicit adapters/profiles rather than a universal any-device toggle.

Depends on: S03; R15.

Acceptance:
- Each carrier’s original label is physically printed and scanned at the claimed DPI; unsupported resizing or cropping is rejected.
- Changing model, resolution or media invalidates the relevant approval and preserves old label/reprint compatibility.
- Receipt printer, cash drawer and scale adapters identify actual protocol/model and retain manual alternatives.

Code: [lib/shipping.mjs:188](../../../lib/shipping.mjs#L188), [lib/printer.mjs:107](../../../lib/printer.mjs#L107), [lib/printer.mjs:149](../../../lib/printer.mjs#L149), [dist/hid-scale-core.mjs:20](../../../dist/hid-scale-core.mjs#L20).

#### R03 · Unattended restart and startup recovery beyond Windows user sign-in

**P1 · Feature or improvement · effort L**

Evidence strength: Verified implementation. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: A per-user hidden startup script launches the local server after that Windows user signs in. PINs still protect employee operations.

Impact: After power loss or Windows updates, a backup/witness PC at the Windows sign-in screen is unavailable. Automatic takeover may pause the store until someone signs into that device.

Proposed change: Provide a supported optional managed Windows service or equivalent unattended host mode with a deliberate secure storage identity, health watchdog, restart policy and recovery instructions. Do not silently switch to SYSTEM and assume user-DPAPI records remain readable.

Depends on: Windows deployment and secure storage identity; Owner IT policy and service account setup; Cold recovery R02.

Acceptance:
- Power-cycle the backup device and hosts without interactive Windows sign-in; the supported services safely resume or state the documented manual requirement.
- Encrypted records remain restricted to the intended Windows identity and portable backups support cold recovery.
- A crash or restart never opens an independent stale store or repeats a payment or label purchase.

Code: [windows/continuity-startup.mjs:10](../../../windows/continuity-startup.mjs#L10), [windows/launcher.mjs:62](../../../windows/launcher.mjs#L62).

#### R04 · Coordinated cluster updates, compatibility checks and rollback

**P1 · Feature or improvement · effort XL**

Evidence strength: Verified surface gap; mixed-version damage not demonstrated. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: The local launcher refuses a different running version. Release tooling validates package source and checksums and can preserve the previous installed version.

Impact: The owner still manages ZIP extraction, older running processes, browser refresh, startup paths and matching releases across registers and the backup device. Pairing connection format version 1 does not negotiate compatible application releases.

Proposed change: Build an owner update wizard with a signed release manifest, backup preflight, active-work drain, cluster compatibility checks, staged installation, browser refresh notice, startup and shortcut migration, and a supported rollback plan. Refuse incompatible peers before business work.

Depends on: Release signing and trust model; Migration and rollback strategy; Uncertain external-action recovery.

Acceptance:
- Mixed old and new clients are either verified compatible or blocked before business mutations.
- An update preserves unpaid carts, open tills, employee attribution and each station's printer binding.
- A power interruption at each upgrade step can resume or roll back without creating independent shared stores.
- Each station independently verifies the downloaded package and running release.
- Different server and browser build versions are detected; safe upgrade prompts preserve unfinished work and incompatible writes fail with a recovery path.

Code: [windows/launcher.mjs:59](../../../windows/launcher.mjs#L59), [lib/store-network.mjs:23](../../../lib/store-network.mjs#L23), [windows/continuity-startup.mjs:31](../../../windows/continuity-startup.mjs#L31).

#### R05 · Guided renewal of register credentials, certificates and changed network addresses

**P1 · Feature or improvement · effort L**

Evidence strength: Verified expiry limits and reviewed API surface. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: PinnedTLS identities, revocation, pairing codes and30day readiness warnings exist. Shared connections are protected against unsafe ordinary replacement while continuity is enabled.

Impact: Device credentials expire after180days and certificates afteroneyear. A router/DHCPaddresschange invalidates IP-bound pairing. Renewal and continuity-managed topology replacement require setup-person intervention; no dedicated coordinated renewal flow was found.

Proposed change: Add a scheduled owner renewal task that rotates identities and distributes newly approved pins to all relevant nodes with overlap, exact topology checks and resumable progress. Provide network-address change/replacement-PC migration without disabling safety guards.

Depends on: Coordinated cluster maintenance R04; Trusted certificate rotation and overlapping approval; Router reservation or stable service discovery.

Acceptance:
- Advance test time beyond both credential and certificate expiration, then renew through the supported workflow without losing records or station identity.
- An incomplete renewal or offline station cannot create a second write authority.
- An expired connection gives a specific recovery action instead of a generic failed quote.

Code: [lib/store-network-core.mjs:8](../../../lib/store-network-core.mjs#L8), [windows/store-network-certificate.mjs:9](../../../windows/store-network-certificate.mjs#L9), [lib/readiness.mjs:41](../../../lib/readiness.mjs#L41), [lib/continuity-topology.mjs:7](../../../lib/continuity-topology.mjs#L7).

#### A05 · Make the verified release pipeline reproducible and sign application releases

**P1 · Feature or improvement · effort L**

Evidence strength: Verified checkout structure and ignored release scripts; external CI was not assessed. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: The 2.33 release has exact ZIP/source parity, a Node runtime signature check, full regression evidence, protected first-launch testing and a guarded record-preserving installer.

Impact: Only packaging and postal-data builder scripts are tracked under scripts. The final validation builder, independent package auditor and preservation installer live under ignored output; the installer has developer-specific paths. No CI workflow was found in this repository. Runtime Authenticode verifies Node, not an application-release signature.

Proposed change: Track parameterized validation, package audit, clean-machine bootstrap and update commands. Pin test tools and runtime provisioning, generate a complete dependency inventory and signed release manifest, and run the same commands locally and in optional CI. Keep the existing data-preservation and exact-source gates.

Depends on: R04 coordinated shared-register update design; Signing/provenance ownership and supported recovery policy.

Acceptance:
- A clean supported Windows PC can reproduce package validation without copying developer output scripts or private store data.
- The final manifest identifies the exact app commit, runtime, package hashes and test evidence; altered application files fail verification.
- An update and rollback rehearsal preserves carts, paid records, print intents, station identity and drawer state.
- A stale browser build is detected and offered a safe refresh after unfinished work is protected; no forced reload mid-transaction.

Code: [.gitignore:1](../../../.gitignore#L1), [scripts/package-windows.ps1:12](../../../scripts/package-windows.ps1#L12), [scripts/package-windows.ps1:31](../../../scripts/package-windows.ps1#L31).
Reproduction/evidence: `output/release-2.33.0-final.json`.

### Quicker stock and counter work

Less repeated typing, scanning and menu hunting.

#### E05 · Add a guided physical stocktake and cycle-count session

**P1 · Feature or improvement · effort L**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Individual stock count/adjust preview, before/after review, audit reasons and stock-movement reports already exist.

Impact: Staff must repeatedly open products and individual stock adjustments; a large count is slow and easy to abandon.

Proposed change: Create a scan-first count session with progress, optional blind counts, discrepancy review and owner-approved posting through the existing inventory ledger.

Depends on: durable count-session records; A01/A02 scanner routing and acknowledgments; concurrent stock revision checks.

Acceptance:
- Count 30 products without reopening the item list for each one.
- A sale on another register during a count forces an explicit recount/conflict decision, never a silent stock overwrite.
- Pause, lock and resume retain counts; accepted posting cannot add or subtract twice.

Code: [dist/retail-inventory-ui.mjs:84](../../../dist/retail-inventory-ui.mjs#L84), [dist/retail-inventory-ui.mjs:90](../../../dist/retail-inventory-ui.mjs#L90), [lib/retail-inventory.mjs:64](../../../lib/retail-inventory.mjs#L64).

#### E06 · Support multiple retail barcodes and supplier identifiers per product

**P2 · Feature or improvement · effort L**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: One unique plain-text barcode per retail item, local generated barcodes and carrier-packaging aliases exist.

Impact: Different shipments of the same merchandise may need duplicate products or replacement stickers, fragmenting stock and item reports.

Proposed change: Use stable product IDs plus reviewed barcode aliases and optional supplier SKU/case identifiers. Define whether a case scan means one case or a reviewed unit quantity.

Depends on: catalog schema/versioning; barcode uniqueness and packing-code namespaces; CSV import/export extension.

Acceptance:
- Either approved alias adds the same product ID and one expected unit quantity.
- An alias collision is rejected across active and historical products.
- Case scans never infer an unreviewed quantity or tax change.

Code: [lib/register.mjs:81](../../../lib/register.mjs#L81), [lib/register.mjs:82](../../../lib/register.mjs#L82), [dist/register-ui.mjs:275](../../../dist/register-ui.mjs#L275).

#### E07 · Add a migration import mapper for real retailer exports

**P1 · Feature or improvement · effort M for CSV mapping; L with XLSX**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Strict CSV templates, corrected/removed rows, match previews, reupload detection, stock conflicts and per-contact consent review already work.

Impact: Importing an established store remains a spreadsheet task with leading-zero, price and stock risks.

Proposed change: Add a local migration staging screen that maps uploaded columns, previews representative rows, detects formats, preserves text barcodes and saves a reusable mapping. Treat XLSX as a separately bounded, hardened optional adapter.

Depends on: same canonical preview/import contracts; strict limits and formula-safe input handling.

Acceptance:
- Map a common renamed-column CSV without modifying the original file.
- Barcodes with leading zeros remain exact, and price/cost/stock columns require clear reviewed mappings.
- Unknown fields never become financial balances, tax rates or customer permission.

Code: [lib/counter-utilities.mjs:120](../../../lib/counter-utilities.mjs#L120), [lib/counter-utilities.mjs:155](../../../lib/counter-utilities.mjs#L155), [dist/retail-inventory-ui.mjs:115](../../../dist/retail-inventory-ui.mjs#L115).

#### E14 · Make supplier ordering and receiving scan-first and searchable

**P2 · Feature or improvement · effort L**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Low-stock reorder drafts, owner cost approval, local supplier contacts, partial/damaged receiving and durable posting already work.

Impact: Choosing or locating supplies slows down as the store grows, and staff must convert supplier cases to units by hand.

Proposed change: Add typeahead/barcode product selection, order/supplier search and safe pagination, reviewed case-to-unit conversion and saved preferred supplier references.

Depends on: E06 product aliases; A01/A02 scanner routing; unit conversion model and stock-posting guards.

Acceptance:
- Find an old order beyond the first 150 without exporting.
- Receive ten cases of a reviewed 12-unit item as exactly 120 units, with damaged units separate.
- A lost receiving reply recovers the original unit posting once.

Code: [dist/inventory-purchasing-ui.mjs:33](../../../dist/inventory-purchasing-ui.mjs#L33), [dist/inventory-purchasing-ui.mjs:40](../../../dist/inventory-purchasing-ui.mjs#L40), [lib/inventory-purchasing.mjs:16](../../../lib/inventory-purchasing.mjs#L16).

#### E20 · Print a reviewed batch of price tags across multiple products

**P2 · Feature or improvement · effort M-L**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Price tags and scannable barcode stickers support several media sizes and multiple copies of one product.

Impact: Relabeling twenty imported or repriced products repeats the print dialog and media checks.

Proposed change: Add a reviewed label batch with one media profile, per-item quantities and original price/barcode snapshots, plus a clear pause/reprint-remaining workflow. Consider an optional dedicated retail printer to avoid roll switching.

Depends on: station-local media/printer profiles; safe print-job queue and attempt history; E06 aliases if used.

Acceptance:
- Print three products with quantities 2/3/1 as six correctly matched tags on the selected media.
- A price change during review requires explicit refresh.
- An uncertain job never silently prints another full batch; reprint only reviewed originals/remaining items.

Code: [dist/retail-inventory-ui.mjs:56](../../../dist/retail-inventory-ui.mjs#L56), [dist/counter-utilities-ui.mjs:37](../../../dist/counter-utilities-ui.mjs#L37), [dist/counter-utilities-ui.mjs:69](../../../dist/counter-utilities-ui.mjs#L69).

#### E21 · Use the same stop-selling action before and after product imports

**P2 · Code-confirmed issue · effort S**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Recently imported products have explicit Remove/Restore actions; normal products retain history via active/stopped state.

Impact: A beginner learns one removal method after import and then cannot find the same action on a later day.

Proposed change: Use one plain Stop selling/Restore item action in a consistent location for all items, with the same history-preserving confirmation. Avoid deletion wording for a deactivation.

Depends on: consistent item action presentation.

Acceptance:
- Imported and manually created products expose the same stop/restore action.
- Stopping removes the product from new sales and favorites while preserving receipts, barcodes and stock history.

Code: [dist/retail-inventory-ui.mjs:79](../../../dist/retail-inventory-ui.mjs#L79), [dist/retail-inventory-ui.mjs:107](../../../dist/retail-inventory-ui.mjs#L107), [dist/retail-inventory-ui.mjs:118](../../../dist/retail-inventory-ui.mjs#L118).

#### R07 · Granular employee permissions and approval policies

**P1 · Feature or improvement · effort L**

Evidence strength: Verified role model. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Authenticated employee identity, owner approval, counter and supervisor separation, revocation and financial employee stamps already exist.

Impact: Supervisor role groups reports, refunds, catalog and cashmanagement. The store cannot grant bookkeeper reporting without refundauthority or set manager-approval thresholds independently.

Proposed change: Add simple optional role presets such as Counter, Shift lead, Inventory manager and Bookkeeper, then owner-controlled permission and amount thresholds. Record the approver separately from the employee performing the task. Keep the ordinary counter screen limited to permitted tasks.

Depends on: Owner permission and approval policies; Role migration and audit history; reliability audit auth/approval design; migration of existing roles; all API and asynchronous guard tests.

Acceptance:
- A bookkeeper can export permitted reports but cannot refund, edit prices or move cash.
- A refund or discount above its threshold records the approver and operator and rechecks their authority before saving.
- A role change or PIN reset while an action is queued blocks the stale action safely.
- A receiving-only employee can count an approved delivery but cannot refund, change tax, view owner costs or manage a drawer.
- Approval expires after the named action and cannot be reused for another sale or source.

Code: [lib/staff.mjs:9](../../../lib/staff.mjs#L9), [lib/staff-permissions.mjs:24](../../../lib/staff-permissions.mjs#L24), [lib/staff.mjs:8](../../../lib/staff.mjs#L8), [lib/staff-permissions.mjs:17](../../../lib/staff-permissions.mjs#L17).
Merged specialist aliases: E11.

#### E18 · Offer a simpler daily workspace tailored to the employee’s actual jobs

**P2 · Feature or improvement · effort M**

Evidence strength: medium-high. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Three main tasks, a current cart, grouped More tools, six settings categories, search and common-setting shortcuts already exist.

Impact: The novice has to recognize which of many tools belongs to today’s job.

Proposed change: Add owner-selected workspace presets such as Shipping counter, Retail counter and Mailbox desk, with three to five primary actions. Use one active-work breadcrumb and consistent Return to task; preserve a visible All tools route.

Depends on: E11 role/task permissions; central route/return-state model; observed task testing.

Acceptance:
- A mailbox desk employee reaches Receive, Collect packages and Renew in one action.
- Hiding a shortcut never changes permissions or discards a cart.
- Every nested screen has a predictable close/back destination and stable employee/register identity.
- An optional non-sensitive parked-sale nickname or resume code identifies the right saved sale without exposing another employee’s drafts or moving it implicitly.

Code: [dist/settings-navigation.mjs:4](../../../dist/settings-navigation.mjs#L4), [dist/settings-navigation.mjs:17](../../../dist/settings-navigation.mjs#L17), [dist/counter-shell.mjs:48](../../../dist/counter-shell.mjs#L48).

#### E04 · Use one accurate vocabulary for shared store versus this register

**P2 · Code-confirmed issue · effort S**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Register setup correctly explains shared records and register-local hardware.

Impact: A beginner can believe the other register cannot see an order, or that hardware and data share the same scope.

Proposed change: Apply a reviewed vocabulary: saved to the store for business records; only on this register for hardware/display favorites; in this window for unsaved entry. Generate wording from actual connection mode.

Depends on: small centralized terminology/context helper.

Acceptance:
- All record-save notices describe the correct scope in standalone and shared modes.
- Printer, drawer, favorites and unsaved-window text still describe their actual local scope.

Code: [dist/inventory-purchasing-ui.mjs:37](../../../dist/inventory-purchasing-ui.mjs#L37), [dist/inventory-purchasing-ui.mjs:41](../../../dist/inventory-purchasing-ui.mjs#L41), [dist/mail-services-ui.mjs:38](../../../dist/mail-services-ui.mjs#L38).

#### E12 · Show clock and break status beside the employee name

**P2 · Feature or improvement · effort M**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: PIN sign-in and time clock are correctly distinct; break elapsed time and original-preserving corrections exist.

Impact: An employee can forget to clock in or return from break while doing counter work.

Proposed change: Add a small explicit status beside the name and a direct Clock in/End break shortcut. An owner may choose a nonblocking reminder; do not invent clock times or automatically end breaks.

Depends on: actual staff time state; cross-register same-employee refresh.

Acceptance:
- Clocked out, working and on-break elapsed states remain correct after register switches.
- A reminder cannot alter a time record without an explicit employee action.
- Switch employee still never clocks anyone out.

Code: [dist/staff-entry.mjs:8](../../../dist/staff-entry.mjs#L8), [dist/staff-ui.mjs:81](../../../dist/staff-ui.mjs#L81).

### Mailboxes and customer service

Grouped service, clear training and properly authorized customer records.

#### E09 · Collect several held packages for one customer in one reviewed pickup

**P1 · Feature or improvement · effort L**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Repeated receiving for the same customer, shelf-label lookup, storage charges, authorized names, paid-source gating and single-package pickup already exist.

Impact: A mailbox customer collecting many packages requires repeated identity/payment/signature navigation.

Proposed change: Build an explicit selected-package pickup bundle with scanned physical-package confirmation, the intersection of authorized pickup people, exact charge links and one receipt/signature consent for the enumerated packages.

Depends on: A01/A02 scanner router; cross-record payment and custody safeguards; customer/mailbox identity links.

Acceptance:
- Collect five packages through one review with every package shown and physically confirmed.
- A paid or released package racing another register is rejected/reconciled without partial duplicate release.
- A bundle cannot expand a pickup authorization or treat an unrelated payment as storage payment.

Code: [dist/mail-services-ui.mjs:175](../../../dist/mail-services-ui.mjs#L175), [dist/mail-services-ui.mjs:138](../../../dist/mail-services-ui.mjs#L138), [lib/mail-services-api.mjs:35](../../../lib/mail-services-api.mjs#L35).

#### E10 · Add a read-only customer timeline without automatically merging people

**P2 · Feature or improvement · effort L**

Evidence strength: medium-high. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Find anything searches seven original record types; customer accounts and shipping recipients are deliberately separate.

Impact: Frequent customers require repeated name/reference searches and staff can miss an outstanding task.

Proposed change: Add a customer workspace/timeline built from explicit links to the original records. Resolve ambiguous people through reviewed linking; a shared phone or address must never auto-merge profiles.

Depends on: stable reviewed customer-to-source linking; per-source consent and permissions; source-backed actions rather than copied financial records.

Acceptance:
- A linked customer view opens each original receipt/shipment/rental without altering the active sale.
- Two household members sharing a phone remain distinct unless an authorized person links them.
- Archived/withdrawn contact consent does not silently authorize new messages or shipments.

Code: [dist/find-anything-core.mjs:17](../../../dist/find-anything-core.mjs#L17), [dist/find-anything-core.mjs:22](../../../dist/find-anything-core.mjs#L22), [dist/customer-accounts-ui.mjs:48](../../../dist/customer-accounts-ui.mjs#L48).

#### R10 · House-account credit limits and overdue collection workflow

**P2 · Feature or improvement · effort L**

Evidence strength: Verified existing balance/overdue capability and missing credit policy fields. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Customer consent, invoices, due dates, partial payments, overdue indicators, statements and stock reservations already exist.

Impact: Invoice preparation checks active status and consent, but there is no configurable credit limit or account hold approval. Overdue status does not provide a collection queue or enforce payment terms.

Proposed change: Add optional credit limits, approved terms, overdue holds, collection notes and reminders, and supervised overrides. Consider an explicit review of long-held stock reservations. Keep ordinary cash sales available when an account hold blocks new credit, according to owner policy.

Depends on: Owner credit policy; Granular roles R07; Notification consent and setup.

Acceptance:
- Concurrent invoice issues cannot both exceed the remaining credit limit.
- Balances correctly account for original refunds, voids and verified installments.
- An overdue account blocks only the configured credit action, and overrides record their approval.

Code: [lib/customer-accounts.mjs:33](../../../lib/customer-accounts.mjs#L33), [lib/customer-accounts.mjs:105](../../../lib/customer-accounts.mjs#L105), [lib/customer-accounts.mjs:101](../../../lib/customer-accounts.mjs#L101).

#### E22 · Add automatic mailbox billing only after a real tokenized payment connection

**P3 · Conditional integration or acceptance · effort XL**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Manual rental plans, renewal charges, paid-source checks, due lists and optional consented renewal emails already exist.

Impact: Owners must collect each renewal manually; this is an intentional current boundary, not a broken subscription checkbox.

Proposed change: After selecting and validating the actual processor/terminal, add opt-in tokenized autopay, customer consent, upcoming-charge notices, retry/failed-payment handling, reconciliation and explicit cancellation.

Depends on: real supported card processor/terminal; tokenized stored-payment mandate and owner policy; idempotent charge/refund/reconciliation foundation.

Acceptance:
- A declined renewal never extends paid dates; a lost successful reply cannot charge twice.
- Cancellation stops future charges while preserving past receipts and agreed paid service.
- No card numbers or security codes enter ShipSimple storage.

Code: [dist/mail-services-ui.mjs:249](../../../dist/mail-services-ui.mjs#L249), [dist/register-ui.mjs:294](../../../dist/register-ui.mjs#L294).

#### E15 · Turn Practice into short guided operator rehearsals

**P1 · Feature or improvement · effort M**

Evidence strength: medium-high. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Separate memory-only Practice, optional tips, Quick guide and a human-led store trial worksheet exist.

Impact: A person with only one or two hours of computer experience must infer which tool to practice first and when they succeeded.

Proposed change: Add optional five-minute missions for scan two products, cash/change, recover an unfinished sale, receive/pick up a package and rent/renew a mailbox. Keep the practice boundary always obvious and never certify real equipment from a lesson.

Depends on: A01/A02 safe scanner behavior; deterministic practice seed/task state; clear distinction from live-store checklist.

Acceptance:
- A new employee can finish a basic sale lesson without a supervisor navigating for them.
- Practice cannot call the real printer, carrier or email transport.
- A lesson score records practice completion only, never live certification.

Code: [dist/store-trial-ui.mjs:6](../../../dist/store-trial-ui.mjs#L6), [dist/counter-guidance.mjs:12](../../../dist/counter-guidance.mjs#L12), [dist/settings-navigation.mjs:63](../../../dist/settings-navigation.mjs#L63).

#### E19 · Validate novice task success and time with real users, not just synthetic checks

**P1 · Feature or improvement · effort M for pilot and fixes**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Substantial isolated software/browser regression, controlled failures, screenshots and human trial links exist.

Impact: A screen can pass geometry and data-integrity tests while still confusing the actual one-hour computer user.

Proposed change: Run a consented pilot with three to five novice staff and a short scenario sheet. Measure completion, help requests, recoverable mistakes and time; prioritize observed friction before adding more controls.

Depends on: A01/A02 safety fixes; safe practice versus real-hardware trial plan; representative store equipment and shared network.

Acceptance:
- Report observations per task: first sale, repeated sale, unknown barcode, return, mailbox pickup/renewal, employee switch, move sale, printer problem and hub restart.
- Use actual measurements with sample size and conditions; make no universal 15-second blank-address promise.
- No private customer payloads or PINs are captured in telemetry.

Code: [docs/Validation-Report-2.33.0.md:19](../../../docs/Validation-Report-2.33.0.md#L19), [dist/store-trial-ui.mjs:1](../../../dist/store-trial-ui.mjs#L1).

#### E16 · Replace the stale feature matrix and staff guide with a current source-backed guide

**P1 · Feature or improvement · effort S-M**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Current release feature and validation reports exist alongside historical reports.

Impact: Support staff and owners can misread implemented capabilities as missing or follow an obsolete recovery path.

Proposed change: Maintain one current capability/status matrix and role-specific staff guide generated/checked against release metadata. Preserve old documents as historical with explicit banners and links to the current guide.

Depends on: canonical capability registry; release documentation check.

Acceptance:
- Packaged help names the installed release and current settings labels.
- Shared-register, automatic-failover and hardware support descriptions match configured/verified behavior.
- Historical pages cannot appear as the current guide without a clear age banner.
- Current shared registers, scale support, UPS300 and all existing safety bounds are represented accurately.
- A release cannot advertise a provider/hardware path without explicit evidence references.
- Historic parity reports remain available and clearly marked as snapshots.

Code: [docs/PostalPoint-Feature-Coverage.md:3](../../../docs/PostalPoint-Feature-Coverage.md#L3), [docs/PostalPoint-Feature-Coverage.md:88](../../../docs/PostalPoint-Feature-Coverage.md#L88), [docs/Counter-Staff-Guide.txt:2](../../../docs/Counter-Staff-Guide.txt#L2), [docs/Counter-Features-2.22.0.md:5](../../../docs/Counter-Features-2.22.0.md#L5), [docs/Counter-Features-2.26.2.md:15](../../../docs/Counter-Features-2.26.2.md#L15).
Merged specialist aliases: S16.

### Money the owner can explain

Payments, costs, refunds and reports reconcile to their original evidence.

#### R06 · Real processor/terminal integration and tender reconciliation

**P1 · Conditional integration or acceptance · effort XL**

Evidence strength: Verified server restriction. Operating gate: Before replacing the register for card-paying customers.

Already present: Cash, optional checks, splitcash/check tenders, change, cash limits, shifts and idempotent receipts work. Card setup is a preparation checklist.

Impact: The register cannot charge a card or prove processor capture/refund/settlement. A cardterminalmanualapproval cannot safely be represented as an integrated card transaction.

Proposed change: Choose an explicitlysupported payment processor/terminal first, then implement external-terminal authorisation/capture/cancel/refund with durable request IDs, uncertain-result reconciliation, split tenders and settlement reporting. Keep card entry off ShipSimple screens and use the processor-supported terminal path.

Depends on: Actual processor, terminal model and approved integration; Merchant account and any required provider certification; External-action recovery.

Acceptance:
- Declines, cancellations, timeouts and approved payments with lost replies reconcile to the original request without double charging.
- An employee switch or sale transfer during approval preserves the correct sale and terminal ownership.
- Partial refunds and settlements reconcile exact cents to receipts and processor statements.

Code: [lib/register.mjs:705](../../../lib/register.mjs#L705), [dist/store-trial-ui.mjs:7](../../../dist/store-trial-ui.mjs#L7).

#### R08 · Drawer custody, blind count, variance review and deposit tracking

**P2 · Feature or improvement · effort M**

Evidence strength: Verified current closing/count behavior; policy choice. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Per-register opening float, cash added or removed, closing counts, expected cash, discrepancies and employee attribution already exist.

Impact: Closing a shift accepts an optional note even when a variance exists. Switching employees does not itself establish a counted physical cash handover. There is no structured deposit and discrepancy review process.

Proposed change: Offer an optional blind denomination count, employee handover count, variance reason and approval threshold, and bank deposit batch. Preserve a quick count option for stores that do not require those controls.

Depends on: Owner cash handling policy; Granular roles R07.

Acceptance:
- Denomination counts equal the declared total in integer cents.
- A variance above the configured threshold requires a reason and the appropriate approval.
- Cash handovers and deposits retain the correct physical register and shift and cannot duplicate on retry.

Code: [lib/register.mjs:701](../../../lib/register.mjs#L701), [lib/register.mjs:699](../../../lib/register.mjs#L699), [lib/register.mjs:725](../../../lib/register.mjs#L725).

#### R09 · Integrate reconciled carrier bills into bookkeeper exports and margin analysis

**P2 · Feature or improvement · effort M**

Evidence strength: Verified integration gap. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Carrier invoice CSV matching, multi-box coverage, credits, local import cancellation history and separate bill exports already exist. The bookkeeper ZIP reconciles register and customer invoice totals and separates carrier estimates from purchase responses.

Impact: The bookkeeper source builder does not include the carrier billing store. Its notes explicitly omit later carrier invoice charges and adjustments, so the owner must manually combine separate exports.

Proposed change: Add reviewed carrier bills and lines to the same immutable accounting capture. Join them by shipment, box and original receipt IDs. Show estimated and invoiced costs with coverage and maturity labels; partial or unverified bills must not claim final profit.

Depends on: Versioned accounting capture schema; Carrier bill review conventions; Cost basis policy.

Acceptance:
- A two-box shipment with a partial invoice, later surcharge and credit joins every saved cost row without counting customer revenue twice.
- Cancelling a local bill import preserves the original receipt and excludes that import from approved cost totals.
- Exports preserve unknown, partial and finalized status and source hashes.

Code: [lib/api.mjs:97](../../../lib/api.mjs#L97), [lib/accounting-context.mjs:5](../../../lib/accounting-context.mjs#L5), [lib/accounting-export.mjs:51](../../../lib/accounting-export.mjs#L51), [lib/carrier-billing.mjs:41](../../../lib/carrier-billing.mjs#L41).

#### S14 · Make carrier-bill import easier and connect adjustments to follow-up

**P2 · Feature or improvement · effort M**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Impact: An owner must transform each carrier’s billing export by hand; surcharge disputes and approved credits do not have an assigned follow-up workflow.

Proposed change: Add reviewed column mapping with saved known carrier export layouts, original-file fingerprint, adjustment reason classification and linked review tasks. Show quoted, purchase-response and invoiced costs separately. Actual bank settlement remains a separate fact.

Depends on: S05.

Acceptance:
- A new export layout requires mapping review and cannot reinterpret tracking scientific notation or multiply totals.
- Later surcharge/credit lines link to the same original box while preserving earlier paid receipt and purchase proof.
- An adjustment case closes only with an actual recorded resolution; partial bills never become complete profit.

Code: [lib/carrier-billing.mjs:5](../../../lib/carrier-billing.mjs#L5), [lib/carrier-billing.mjs:36](../../../lib/carrier-billing.mjs#L36), [lib/carrier-billing.mjs:41](../../../lib/carrier-billing.mjs#L41), [dist/carrier-billing-ui.mjs:34](../../../dist/carrier-billing-ui.mjs#L34).

#### A07 · Record cost evidence at sale before offering historical item margin

**P2 · Feature or improvement · effort M for snapshots and qualified reports; L-XL for full valuation**

Evidence strength: Independently verified by root and financial auditor. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Retail reports correctly report quantities, sales, discounts, tax and refunds. Inventory deliveries retain recorded unit costs. Current exports explicitly avoid inventing historical cost values.

Impact: Sale lines snapshot selling price but no cost allocation. Editing today's catalog cost cannot establish what a prior sale cost. A profit report built from current costs would silently rewrite history; landed costs and stock valuation are also not yet allocated to individual sales.

Proposed change: Introduce immutable known/unknown cost-at-sale evidence with source and cost basis. Add recorded estimated-margin reports only after that foundation. Agree the valuation method, opening costs, delivery/freight allocation and returns treatment before calling the result landed COGS or accounting profit.

Depends on: Owner/bookkeeper-approved valuation policy; E05 stocktake and E14 receiving controls; R09 actual carrier-bill integration for shipping margins.

Acceptance:
- A sale retains its original recorded cost after catalog price/cost edits.
- Missing cost remains unknown, distinct from explicitly entered zero; historical records are never backfilled from current cost silently.
- Discounts and partial refunds use original sale/cost evidence; restock, damage and non-restock follow the approved policy.
- Cross-register sales, invoice reservations, backups, restores and exports preserve the same cost source and basis.

Code: [lib/retail-reports.mjs:30](../../../lib/retail-reports.mjs#L30), [lib/register.mjs:477](../../../lib/register.mjs#L477), [lib/register.mjs:707](../../../lib/register.mjs#L707), [lib/accounting-export.mjs:45](../../../lib/accounting-export.mjs#L45).

#### E13 · Add comparative reports and saved report views before more report menus

**P2 · Feature or improvement · effort M for comparisons; L for trusted margin**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Ten report kinds, item history, stock movements, store-time-zone dates, register filters, full CSV exports and read-only snapshots already exist.

Impact: The owner exports to a spreadsheet to answer whether an item or day is improving.

Proposed change: Add current-versus-previous comparable periods, a few simple charts and saved views. Only label a measure profit after cost-at-sale/valuation support exists; separate margin evidence from incomplete costs.

Depends on: frozen report snapshots and aligned period definitions; cost-at-sale foundation for profit; access-controlled preferences.

Acceptance:
- Today versus last comparable day handles store time zone and DST correctly.
- Charts reconcile exactly to existing CSV control totals and refund semantics.
- Unknown costs remain visibly unknown and never become zero-profit estimates.

Code: [dist/reports-hub-ui.mjs:7](../../../dist/reports-hub-ui.mjs#L7), [dist/reports-hub-ui.mjs:8](../../../dist/reports-hub-ui.mjs#L8), [lib/retail-reports.mjs:30](../../../lib/retail-reports.mjs#L30).

### Shipping after the label

Follow packages, exceptions, refunds and special cases through completion.

#### S05 · Resolve pending postage voids through read-only carrier status checks

**P1 · Feature or improvement · effort M**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Impact: A legitimate delayed carrier refund can remain locally pending indefinitely, clutter readiness and leave staff unsure whether postage was cancelled. Manual account checking does not update the local proof.

Proposed change: Add Recheck carrier cancellation as a GET-only reconciliation against the original account, shipment/refund IDs and all boxes. Preserve submitted/approved/rejected/unknown history and link actual invoice credit separately. Reconciliation must never submit another refund request, automatically refund the customer or infer money received from approval.

Depends on: S03.

Acceptance:
- A submitted refund later reported refunded updates the original pending record without another POST or a second request ID.
- Rejected and partial multi-box results remain explicit; outages keep unknown state.
- Customer receipt/refund ledger, stock and drawer totals remain unchanged; an approved carrier refund is not labelled settled cash.

Code: [lib/easypost.mjs:282](../../../lib/easypost.mjs#L282), [lib/shipping.mjs:448](../../../lib/shipping.mjs#L448), [lib/shipping.mjs:460](../../../lib/shipping.mjs#L460), [dist/checkout.mjs:261](../../../dist/checkout.mjs#L261).
Primary references: [docs.easypost.com](https://docs.easypost.com/docs/refunds).

#### S06 · Persist tracking and surface a small actionable exception inbox

**P2 · Feature or improvement · effort L**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Impact: Staff must open individual shipments to discover delayed, failed, returned or unscanned packages. State disappears on restart and website-origin labels have no comparable in-app monitoring.

Proposed change: Start with a bounded main-hub polling worker for already purchased EasyPost jobs, durable normalized per-box carrier events, provenance, last checked time and acknowledged exception tasks. Keep the Windows PC private; public webhooks are optional architecture later. Bringing external tracking into an account requires explicit review of provider fees and eligibility.

Depends on: S03; R15.

Acceptance:
- Restarts retain events and acknowledgements; replay/out-of-order duplicate events do not regress a delivered box or create duplicate alerts.
- Polling is bounded, respects account throttles and pauses safely during authority loss or restore.
- One card highlights only actionable exceptions with a clear owner, next action and stale-data indicator.

Code: [lib/shipping-assistance.mjs:7](../../../lib/shipping-assistance.mjs#L7), [lib/shipping-assistance.mjs:14](../../../lib/shipping-assistance.mjs#L14), [dist/shipping-assistance-ui.mjs:24](../../../dist/shipping-assistance-ui.mjs#L24), [lib/easypost.mjs:316](../../../lib/easypost.mjs#L316).
Primary references: [docs.easypost.com](https://docs.easypost.com/docs/trackers).

#### S07 · Scan boxes out and reconcile staff handover with carrier acceptance

**P2 · Feature or improvement · effort L**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Impact: A checkbox-selected group can still physically leave one box behind, and local handover alone cannot detect a carrier acceptance scan that never arrives.

Proposed change: Add a scan-out checklist for the expected physical boxes, unexpected/duplicate/missing-box resolution, and a separate acceptance-reconciliation task after collection. Preserve the existing whole-group safety rule unless a carrier-approved partial-group workflow is explicitly designed.

Depends on: S02; S06.

Acceptance:
- A two-box pickup cannot silently record both boxes as present after only one scan.
- Duplicate or foreign-carrier scans cannot alter custody.
- Carrier acceptance event proof is kept separate from employee handover and cannot mark unsent labels physically collected.

Code: [lib/package-board.mjs:12](../../../lib/package-board.mjs#L12), [lib/package-board.mjs:25](../../../lib/package-board.mjs#L25), [lib/package-board.mjs:38](../../../lib/package-board.mjs#L38).
Primary references: [docs.easypost.com](https://docs.easypost.com/docs/trackers).

#### S08 · Add a saved customs commodity library and supported-route checklist

**P2 · Feature or improvement · effort L**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Impact: Repeat international shipments require retyping known item facts, while destination tax identifiers, special restrictions and route-specific paperwork are outside the current narrow model.

Proposed change: Create owner-reviewed reusable commodity profiles with description, origin, classification source/review date and optional item SKU. Copy factual attributes but re-review quantities, actual value, weight and filing statement each shipment. Add a clear supported-destination capability checklist and approved tax-identifier fields only when provider/account requirements are verified. Do not automatically guess HS classification or exemptions.

Depends on: S03; R15.

Acceptance:
- A reused profile snapshots its version into each original box and later edits do not rewrite history.
- Changing quantity/value, country, route or contents resets required review.
- Unsupported restrictions, tax identifiers or route forms stop before payment and open a clear specialist handoff.

Code: [dist/customs-core.mjs:8](../../../dist/customs-core.mjs#L8), [dist/customs-core.mjs:20](../../../dist/customs-core.mjs#L20), [dist/customs-entry.mjs:55](../../../dist/customs-entry.mjs#L55), [dist/customs-core.mjs:33](../../../dist/customs-core.mjs#L33).
Primary references: [docs.easypost.com](https://docs.easypost.com/docs/customs-infos), [docs.easypost.com](https://docs.easypost.com/guides/customs-guide).

#### S09 · Turn hazardous or uncertain contents into a clear referral task

**P1 · Feature or improvement · effort M**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Impact: The safe stop is correct, but a novice can be left with a broad specialist message and no structured way to retain the customer facts, hand it to experienced staff or explain a store-specific refusal.

Proposed change: Add Needs experienced staff with a private retained case, exact facts/questions still missing, permitted store action and printable customer instructions. Apply the location-specific carrier program profile: a manager PIN must never be treated as carrier permission to ship hazardous goods.

Depends on: S03.

Acceptance:
- A battery/chemical/unknown case can be safely saved for review without opening a carrier purchase or weakening the existing guard.
- The specialist records the basis for either an allowed ordinary parcel, supported external handoff or refusal.
- The FedEx FASC path cannot claim dangerous-goods authority merely because an employee is trained or an API key exists.

Code: [dist/contents-safety-core.mjs:2](../../../dist/contents-safety-core.mjs#L2), [dist/contents-safety-core.mjs:32](../../../dist/contents-safety-core.mjs#L32), [dist/contents-safety-core.mjs:43](../../../dist/contents-safety-core.mjs#L43), [dist/customs-entry.mjs:17](../../../dist/customs-entry.mjs#L17).
Primary references: [www.fedex.com](https://www.fedex.com/en-us/shipping/fedex-authorized-ship-center.html), [www.transportation.gov](https://www.transportation.gov/check-the-box).

#### S10 · Offer explicit declared-value/insurance and a claims evidence case

**P2 · Feature or improvement · effort XL plus provider and commercial review**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Impact: Higher-value shipping falls out of the automatic flow and lost/damaged disputes have no linked claim case, evidence checklist or follow-up owner.

Proposed change: First add a manual claims case linked to receipt, package, purchase proof, packing responsibility and carrier events. Later support an explicitly eligible protection product with a separate paid source, quote, purchase/recovery state and exclusions. Clearly distinguish carrier declared value from separate insurance; do not sell unsupported cover.

Depends on: S03; S06; S12.

Acceptance:
- Customer confirms the actual product, price and declared goods value before any extra financial effect.
- A label success/insurance uncertainty is recovered without buying another label or coverage twice.
- Evidence and status revisions survive handoff/restore; no claim is shown filed or paid on local draft creation.

Code: [lib/easypost.mjs:120](../../../lib/easypost.mjs#L120), [lib/shipment.mjs:60](../../../lib/shipment.mjs#L60), [lib/notifications-sources.mjs:28](../../../lib/notifications-sources.mjs#L28).
Primary references: [docs.easypost.com](https://docs.easypost.com/docs/insurance/claims), [docs.easypost.com](https://docs.easypost.com/guides/shipping-insurance-guide).

#### S11 · Add a requested-delivery-date helper tied to local pickup cutoffs

**P2 · Feature or improvement · effort M**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Impact: Cheapest/fastest sorting alone does not explain whether today’s store pickup has already left or the customer’s requested date is plausible.

Proposed change: Add an owner-maintained store pickup/cutoff calendar with timezone, exceptions and last-confirmed collection. Let staff enter Need it by once and show only carrier-supplied dates/estimates with clear uncertainty. Keep unknown-date options visible as needs confirmation rather than pretending a guarantee.

Depends on: S03; S07.

Acceptance:
- Before/after-cutoff, weekends, holidays and DST use the store timezone and never invent a carrier commitment.
- Missing delivery dates are labelled unknown; no automatic service selection or payment occurs.
- Multi-box quotes remain one real group and the customer total includes markup once.

Code: [dist/rate-filter.mjs:2](../../../dist/rate-filter.mjs#L2), [dist/operations.mjs:74](../../../dist/operations.mjs#L74), [lib/carriers/dhl.mjs:85](../../../lib/carriers/dhl.mjs#L85).

#### S12 · Link imported return-label pages to boxes and printing fees

**P2 · Feature or improvement · effort L**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Impact: Staff can print several pages, then re-enter/scans boxes and manually decide a fee quantity. The saved print history and intake can describe different documents without a machine-checkable association.

Proposed change: Add local supported-barcode reading and a visible page-to-box matching review. Attach immutable imported document hash, page number and confirmed tracking to the eventual return record. Suggest chargeable printing quantity but let staff review spoiled/free copies; never treat barcode recognition as validity or automatic retailer redemption.

Depends on: S02.

Acceptance:
- Two-page/two-box imports cannot silently swap labels or reuse one tracking number for both boxes.
- Unreadable barcode goes to an explicit manual comparison, not guessed OCR.
- A reprint or lost reply preserves the original link and cannot add a second fee without deliberate reviewed new work.

Code: [lib/imported-labels.mjs:34](../../../lib/imported-labels.mjs#L34), [dist/returns-ui.mjs:63](../../../dist/returns-ui.mjs#L63), [lib/return-charges.mjs:72](../../../lib/return-charges.mjs#L72).

#### S15 · Keep the current USPS guide connected to reviewed stamp catalog changes

**P3 · Feature or improvement · effort M**

Evidence strength: high. Operating gate: Planned improvement; not a blanket launch blocker.

Impact: When a verified postal edition changes, owners still need to find and revise affected stamp/merchandise SKUs individually.

Proposed change: Provide an owner-reviewed change list mapping selected postage-reference products to catalog SKUs. Preview old/new selling prices and effective date with the store’s chosen policy. Preserve Forever/non-denominated postage meaning and existing stock values; do not silently equate face value, carrier fee and store selling price.

Acceptance:
- A new verified effective edition creates a preview rather than altering inventory automatically.
- Future editions wait until the effective store date and a changed catalog triggers re-review.
- Only explicitly mapped SKUs change, with a clear audit and exact cents.

Code: [dist/postage-prices-ui.mjs:19](../../../dist/postage-prices-ui.mjs#L19), [docs/Counter-Features-2.23.0.md:9](../../../docs/Counter-Features-2.23.0.md#L9).
Primary references: [pe.usps.com](https://pe.usps.com/text/dmm300/Notice123.htm).

### A simpler app to maintain

Measure performance and support problems without adding operator clutter.

#### A04 · Set store-PC performance budgets and load infrequent workspaces on demand

**P2 · Feature or improvement · effort L**

Evidence strength: Observed on one development PC and synthetic fixture; no production slowness or field Core Web Vitals failure claimed. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: The sampled app loaded promptly on the development PC: DOM content loaded around 234 ms and load around 264 ms. It keeps all resources local.

Impact: Before employee sign-in the sampled page had requested 209 resources, about 2.52 MB decoded, including 123 scripts and 70 link-loaded resources, and already held 48 dialogs and 4,179 DOM nodes. The main entry imports 69 modules. This increases complexity and potential cost on slower PCs or many open tabs despite the good measured local load time.

Proposed change: Measure startup, scan-to-cart acknowledgement, search, multi-box quotes and long-history actions on the actual store PCs. Introduce budgets, then lazy-initialize infrequent owner workspaces and their CSS. Share state/navigation contracts and theme tokens rather than appending more global patches.

Depends on: Baseline field measurements; A05 repeatable release checks; R12 draft ownership contracts.

Acceptance:
- Record p50/p95 task latency and long tasks on a representative store PC; publish goals separately from measurements.
- PIN and everyday sale work do not initialize unrelated label design, accounting or owner tools before use.
- Lazy opening preserves saved work, focus, roles, receipt ownership and browser back/close behavior.
- Compare cold/warm startup and memory before and after; retain the change only with measured benefit.

Code: [dist/counter.mjs:1](../../../dist/counter.mjs#L1), [dist/index.html:10](../../../dist/index.html#L10).
Reproduction/evidence: `output/deep-audit-2026-11-03/architecture-metrics.json`.

#### A06 · Give the owner one privacy-safe health and support report

**P2 · Feature or improvement · effort M**

Evidence strength: Existing health/readiness/error surfaces reviewed; no remote diagnostic service was commissioned. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Readiness, printer diagnostics, connection status, saved requests and recovery screens already expose useful checks in separate tools.

Impact: An owner diagnosing a stopped checkout or connection still has to gather facts from several menus. Generic error responses do not provide one end-to-end support reference for app version, request outcome, station and affected device without copying customer details.

Proposed change: Build one owner-only health report and optional support bundle containing app/build versions, station roles, capacity, backup/restore age, queue counts, device profiles and redacted error correlations. Show one plain next action for each unresolved item. Exclude customer addresses, labels, PINs, API keys and payment credentials by default.

Depends on: R15 commissioning records; R01 all-domain health counters; A05 release provenance.

Acceptance:
- An owner can identify the failing register and last confirmed step without opening developer tools.
- Unknown payment, postage and print outcomes link to original saved-result checks, never a blind retry.
- Exported support data passes automated checks for private names, addresses, labels, secrets and authentication material.
- Diagnostics state what was measured versus configured and can be used without exposing the local API to the Internet.
- Opening and closing show one source-backed exception list linking paid labels, cash variance, carrier credits and overdue actions to their existing tools.

Code: [server.mjs:91](../../../server.mjs#L91), [lib/storage-health.mjs:12](../../../lib/storage-health.mjs#L12), [dist/readiness-ui.mjs:1](../../../dist/readiness-ui.mjs#L1).

#### R11 · Avoid treating read-only protected searches as continuity mutations

**P2 · Feature or improvement · effort M**

Evidence strength: Verified classification; store-scale latency not measured. Operating gate: Planned improvement; not a blanket launch blocker.

Already present: Shared change notifications exclude protected POST searches and temporary reviews. The continuity coordinator serializes durable work and verifies authority before external effects.

Impact: The continuity wrapper still classifies protected POST searches as mutation intents and captures, except for its address lookup exemption. Find's operations and mail searches therefore enter the serialized write gate and witness operation cycle even when no business record changes. Full source capture checks add work to searches.

Proposed change: Centralize route effect metadata. Give side-effect-free protected searches a verified read path without mutation intent or business capture, while preserving employee authorization, fencing and a documented read consistency policy. Do not exempt endpoints with hidden writes.

Depends on: Shared route effect metadata; Representative continuity benchmark; Read consistency policy.

Acceptance:
- Find searches with 20,000 and 100,000 history entries do not create witness mutation intents or capture business snapshots.
- Real payments, purchases, voids, prints and email still checkpoint their external effects.
- Measure median and p95 search and checkout latency with realistic Wi-Fi latency, three active registers and background backup traffic.

Code: [lib/continuity-runtime.mjs:73](../../../lib/continuity-runtime.mjs#L73), [lib/continuity-coordinator.mjs:29](../../../lib/continuity-coordinator.mjs#L29), [lib/continuity-source.mjs:28](../../../lib/continuity-source.mjs#L28), [lib/store-network-runtime.mjs:22](../../../lib/store-network-runtime.mjs#L22).

## Source and evidence register

- [PostalPoint feature reference](https://postalpoint.app/features) — Product-idea benchmark only; it does not prove ShipSimple parity or certify either product.
- [PostalPoint FAQ](https://postalpoint.app/faq) — Provider/account/plugin dependencies and store-specific operating conditions.
- [PostalPoint hardware manual](https://docs.postalpoint.app/setup/supported_hardware/) — Published hardware support profiles; a feature reference, not proof for this store.
- [FedEx FASC approved automation](https://fascnet.com/application/about_fasc/shipping_automations.php) — Approved automation and program-specific operating path.
- [FedEx Authorized Ship Center](https://www.fedex.com/en-us/shipping/fedex-authorized-ship-center.html) — FASC operating boundaries and dangerous-goods restrictions.
- [US DOT Check the Box](https://www.transportation.gov/check-the-box) — Hazard-screening and referral education; not permission to ship.
- [EasyPost Tracker documentation](https://docs.easypost.com/docs/trackers) — Durable tracking objects/history and update events; local software needs an outbound polling or secured relay design.
- [W3C financial error prevention](https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html) — Meaningful checking, confirmation or reversal of consequential submissions.
- [W3C target size guidance](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) — Pointer target/spatial exceptions; does not make every small control a failure.
- [axe-core project](https://github.com/dequelabs/axe-core) — Automated accessibility engine used for the sampled screens.
- [Node release support](https://nodejs.org/en/about/previous-releases) — The bundled Node 24 major remains an LTS line; lifecycle tracking should be part of releases.

Local evidence is under `output/deep-audit-2026-11-03/`: source-anchor checks, architecture/resource metrics, dependency query, two scanner reproductions, address carryover reproduction, staff-capacity probe, 12-screen axe results, source-stability checks and owned-fixture cleanup proofs. Audit evidence contains synthetic data, not actual customer records.

Deliverables: [interactive roadmap](ShipSimple-Audit-Map.html), [spreadsheet backlog](roadmap.csv), [structured findings](findings.json).
