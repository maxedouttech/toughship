# ShipSimple 2.36.0 — keep unfinished typing safely

Shipment details and import edits now save privately under the employee's name. **Draft saved** means the local protected store acknowledged the save. If the newest typing is not confirmed, ShipSimple says so; keep the app open until it is saved. A power loss can still lose keystrokes entered after the last confirmed save.

After signing in again, choose **Continue shipment** or **Continue import**. Addresses, individual boxes, customs text and corrected import rows return for review. Carrier prices return as reference text; current prices and required confirmations must be checked again. Recovering typing never takes payment, buys postage or prints a label.

Continue the same employee's draft on another connected register with an explicit review. Two windows cannot silently overwrite each other. Each register keeps its own cash drawer and Zebra settings. Switching employees hides private fields; signing back in can recover the last saved typing. If a save failed during locking, the original employee can also continue their latest unsaved typing while that app stays open.

If an inventory or customer import succeeded but its response was interrupted, ShipSimple checks the original saved result before offering a new preview. This prevents replaying the same import's stock changes. Corrections, removals and unfinished row edits survive recovery; approval checkboxes do not.

Owners can open **Store settings → Reports & backups → Saved history & space → Review unfinished typing** to help with a draft left by an unavailable employee. This shows only employee, register, kind and timestamps. Review the receiving employee and reason before handing it over. The selected employee then opens and checks the private details.

Drafts are included in verified portable backups and spare-register copies. Older unfinished typing is kept under **Older drafts** after 30 days. Owners can remove finished draft notes older than seven days; this keeps all unfinished typing, business receipts, imported inventory, shipments and labels. Supported limits are 200 unfinished drafts and 8 MiB for the protected draft family. Reaching a limit preserves existing work and asks for owner review.

See the [validation report](Validation-Report-2.36.0.md) and [recovery details](implementation/R12-Draft-Recovery-Design.md). Live accounts, physical devices, real Windows recovery drills and novice-operator acceptance remain separate checks.
