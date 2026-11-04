# R12: recoverable typing, proposed integration

Design only. R12 remains queued. Prove the archival release and portable/continuity recovery before adding this record family. The existing saved cart is already durable; this proposal covers typing that has not become a saved business record.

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
