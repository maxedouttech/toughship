# R12: private recoverable typing

Implementation is under verification for the next release. The installed release remains 2.35.0. A saved unpaid cart remains its own business record; this feature protects shipment and import typing before it becomes one. The earlier design below records the integration decisions, followed by current implementation contracts.

## Current implementation contracts

Changed shipment details save after a short pause. **Draft saved** appears only after protected storage acknowledges the save. A failed save says **Your latest typing is not saved yet**. A crash can lose typing entered after the last acknowledged save. Recovery never takes payment, purchases postage, prints a label or submits a carrier form.

The separate encrypted `work-drafts/state.protected.json` family supports 200 unfinished drafts, 2 MiB per draft and 8 MiB total. It retains at most 5,000 finished metadata notes and 10,000 recent transport receipts. Each unfinished draft keeps its latest 20 transport receipts, each finished note its final receipt, and the store its latest 100 cleanup receipts. These bounded windows do not replace business receipts or their deduplication history.

After 30 days without a save, unfinished typing moves out of routine resume into **Older drafts** and requires explicit review. Content is never silently deleted. Owner cleanup can remove only finished metadata notes older than seven days; it keeps every unfinished draft and all sales, inventory imports, shipments and labels. Cleanup changes the draft request epoch and clears editing leases, fencing old requests from recreating removed notes. Other editing windows must reconnect before saving. No-op cleanup preserves the epoch and leases.

Normal lists and reads are private to the signed-in employee. Import content also requires current owner approval. **Store settings → Saved history & space → Review unfinished typing** shows only employee, register, kind and timestamps. An owner can approve a revision-bound handover from an unavailable or inactive employee to an active employee, with a reviewed reason. The receiving employee must explicitly claim and review it. Owners do not receive private customer content through that metadata screen.

Each save binds the actual employee sign-in generation, current register and, where required, owner approval lease. Authorization is checked again immediately before the final atomic protected-file rename, including after waiting for continuity. No PIN, tender, payment approval, quote ID or action callback is persisted. Local drawer, printer and scanner bindings never move with private typing.

Employee changes give saving at most 2.5 seconds to finish. The PIN screen covers the counter immediately; failures never prevent locking. Actual identity change clears visible private fields. A volatile fallback for unconfirmed typing is available only to its original employee while that app remains open.

Inventory imports retain corrections, removals and the partially edited row. Current previews rebuild against current records with approvals unchecked. Uncertain accepted imports first recover the original immutable result receipt, written atomically with inventory changes even for a no-change import. Closing a draft requires its matching saved business result. Source proof is checked again synchronously before draft commit. A prepared shipment remains prepared; closing its typing draft never implies postage was purchased.

Portable backups and continuity copies include the draft family and validate employee and completed-result references. Independent-key materialization preserves input, request IDs and revisions. Fresh authorization, explicit editing claims and fresh business review remain necessary after recovery. The existing whole-backup budgets are unchanged.

Isolated Node and actual-app browser checks cover partial multi-box fields, restart/reopen, corrected imports, employee privacy, explicit cross-register claims, stale-save conflicts, interrupted accepted responses, final-lock revocation, capacity, expiry, owner handover and independent-key recovery. Release-wide source parity is required before publication. Actual spare-PC restart, devices, connected accounts and novice-operator acceptance remain separate store checks.

## Existing integration points

| Current file | Existing state | Proposed use |
| --- | --- | --- |
| `dist/app.mjs` | `snapshot()`, `extendedPackage()`, manual carrier prices, `invalidateManualQuoteDrafts()` | Capture editable shipment fields; restore carrier prices only as unconfirmed reference text and always invalidate selection, expiry and approvals. |
| `dist/connected.mjs` | `shipmentPayload()` | Reuse a versioned data adapter for recipient, sender, boxes, customs and contents fields, without retaining quote IDs or a purchase-ready object. |
| `dist/register-ui.mjs` | `saleEntryDrafts`, `saleEntryBinding()`, `captureSaleEntry()`, `restoreSaleEntry()` | Keep the existing cart-binding check. Persist safe item-search/custom-service typing separately from the cart. Do not restore cash/check tender values, a pending payment, callbacks or payment approval as actionable state. |
| `dist/customer-import-ui.mjs` | Per-employee `suspendedImports`, `csvBase64`, preview plan, pending request receipt lookup | Replace memory-only recovery with an authorized private draft plus bounded protected source-file reference. Recover a possibly accepted original import before creating another preview. |
| `dist/retail-inventory-ui.mjs` | Detached import nodes, `activeImport`, `uncertainSave`, `resumeNeedsRefresh`, per-employee suspended imports | Serialize an explicit editor model rather than DOM nodes. Preserve row edits/removals; rebuild preview against current catalog and reserved barcodes. Retain the original request ID while save outcome is uncertain. |
| `lib/staff.mjs`, `lib/station-context.mjs` | Current staff generation and authoritative station checks | Bind each save/read/handover to the current employee and station, recheck after queued work and before final commit. Stable staff IDs own drafts across fresh sign-ins; private authorization generations remain transient. |
| `lib/register.mjs`, `lib/register-api.mjs` | Saved unpaid carts and explicit register handoff | Link a draft to a cart ID and revision. Moving a cart does not silently give another employee private draft contents or move local device settings. |
| `lib/backups.mjs`, `lib/continuity-source.mjs` | Validated portable record families and independent-key materialization | Add drafts only through a bounded, reference-complete record-family validator with source-stability checks. Restore drafts as needing fresh review. |

## Suggested backend contract

A separate protected store should own an explicit draft schema, not a dump of browser storage or HTML. A draft needs an ID, kind, schema version, stable staff owner, originating/current editing station, revision, created/updated timestamps, source business references and fingerprints, and typed values restricted to a per-kind allowlist. Private source attachments need derived UUID paths, logical hashes and bounded sizes. Never accept a user-provided storage path.

Use optimistic revisions plus an editing lease and stable idempotency IDs. Both the immediate owner/station check and the final check after an awaited continuity lock must pass. Two tabs must receive a plain conflict with **Show latest draft**; neither may overwrite the other silently. Explicit handover should transfer the editing lease and authorized employee access together, while drawers, printers and scanner queues stay with their physical register.

Reads return only the requesting authorized employee's drafts. Other employees must not see filenames, contacts, costs or preview rows. An owner handover needs an explicit reviewed action; a client-supplied employee ID never grants access. A changed PIN, role, retired employee or revoked station must use current authorization before resuming.

Adopt the archive release's commit pattern for attachments: protect and fsync immutable referenced bytes first, then atomically commit the draft manifest. Ignore and preserve interrupted unreferenced preparations. Validate required references on backup, restore and spare-register promotion. Record-family limits must fit the existing whole-backup budget; adding another family does not increase that budget.

Before implementation, choose documented active-draft, attachment and total recovery budgets, and an explicit draft-expiration/discard policy. Expiration should first hide a draft from routine resume and require owner review; do not silently erase working customer data under a history-retention rule. These are temporary work records, separate from immutable sales, receipts and audit history.

## Operator flow

After a short debounce, save changed typing in the background. Show **Draft saved** only after durable acknowledgement. A network or disk error should say **Your latest typing is not saved yet** and retain it visibly for the same employee. Controlled locking/navigation should flush or clearly identify unsaved typing without exposing it to the next employee. A power loss can still lose keystrokes typed after the last confirmed save; the UI must not promise otherwise.

After a fresh PIN sign-in, offer **Continue your shipment** or **Continue your import** and **Discard draft**. Do not add another mandatory screen to everyday checkout. Resume editable data, then obtain current addresses/catalog/prices and ask for required confirmations again. Never resume into an automatic payment, purchase, void, print, email or carrier submission.

Resolve an uncertain accepted business save using its original request and receipt before rebuilding previews or reapplying edits. A draft marked complete must reference the confirmed saved result. Removing the draft after confirmation must not delete that result.

## Required isolated proof

- Browser termination and protected-store reopen restore the last acknowledged shipment and corrected import for the original employee.
- An employee switch hides private fields immediately; another employee cannot enumerate or fetch them. A fresh sign-in by the owner employee can resume.
- Simultaneous tabs/registers conflict safely, and explicit handover preserves typed values and stable request IDs while retaining each register's local devices and drawer.
- Current catalog, barcode reservations, address rules and quote expiry invalidate old preview approvals. Tender, payment and carrier actions never execute during recovery.
- A save accepted before a response is lost returns the original result on retry; restart/restore does not import rows or take payment twice.
- Attachment preparation, disk failure, owner expiry during a continuity lock, backup stage failure and independent-key promotion preserve the last committed manifest and all referenced content.
- Supported capacity and expiration cases lead to clear review actions. Draft recovery claims distinguish acknowledged saved typing from unsaved keystrokes.
