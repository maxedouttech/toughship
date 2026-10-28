# ShipSimple 2.6.0 validation

The final combined suite passed **1245/1245 Node tests** with the signed bundled Node v24.22.1 runtime. The current release passed **170/170 browser assertions**: 167 against the main app and three controlled checks (an added long test dialog and injected inventory/shipping access-lock events). Browser stores, carrier replies, funds and printers were isolated test fixtures. No real carrier transaction, payment, email or physical print was performed.

| Current browser flow | Assertions |
| --- | ---: |
| Settings categories, long-menu exits and first-time setup | 41 |
| Retail items, CSV template/import, barcode preview, scanning and owner privacy | 46 |
| Mailbox setup, reserved rental, canonical payment and renewal | 37 |
| Domestic cash, lost replies, unequal boxes, international documents and Practice | 46 |

The exact evidence files and disjoint cohorts are in output/validation-2.6-software.json. Test counts from earlier releases are not added to these totals. Targeted test runs overlap the combined suite and are not counted again.

## Inventory and barcodes

The template downloads as CSV. Reviewed imports match saved Item IDs or exact barcodes, preserve omitted items and blank optional existing values, and reject duplicate/conflicting identifiers, malformed amounts and stale stock. Existing CSV machinery and the canonical register are reused. Tests cover 500 Unicode-name items, formula-safe export/import, leading zeros, private costs, lost-result retry, stale catalog fingerprints, expired preview tokens and owner expiry inside queued commits. Excel must keep barcode cells as Text; the app cannot recover characters removed before upload.

A generated SS barcode is pending until the item is saved. The browser checks its unchanged Code128 encoding and scans it back into the actual test register. Saved-item label previews bind the active item ID/name/barcode; those facts are checked after asynchronous printer inventory and at the final spool guard. An edit, reassignment, stopped item or expired access refuses stale output. Existing unbound custom labels keep their original path. No physical barcode readability or scanner acceptance was performed.

## Settings and speed review

Eight categories retain the original forms, IDs, event handlers and permission checks. Switching categories preserves unsaved values. Close and lock/return stay reachable at 1366 by768 and narrow large-text sizes. Dark contrast, original printer-scroll shortcuts, first-time store/PIN setup, later-created dialog headings and staff access to Help/Practice were checked.

Independent agents reviewed usability after implementation. Applied improvements include coherent CSV column errors, returning directly to inventory after owner unlock, focus returning to scan/search after save, keeping the edited item visible, skipping Save for unchanged imports, exporting updated IDs after import, a direct return to the mailbox from its paid receipt, prominent mailbox payment and avoiding unnecessary settings DOM writes during state refreshes. Shipping rate requests still never steal focus or select a service.

## Mailboxes

A reviewed batch adds only physical numbers, atomically refuses any existing/repeated number, preserves leading zeros and accepts at most100 numbers per batch within the existing1000-box limit. Request/fingerprint metadata survives protected snapshots with validation; duplicate requests cannot create another batch. Final owner checks run inside serialized setup writes.

Common month/year choices display the exact full-period price. A positive first rental remains reserved until a matching paid Register source activates it. The browser pays one synthetic cash receipt, returns directly to that mailbox, and prepares renewal from the saved paid end date without extending it before payment. A subsequent price-plan edit leaves the pending charge unchanged and clearly labels the future renewal price. Pending renewal hides a duplicate renewal action. Agreement/identity review remains separate; neither payment nor a checkbox establishes legal or postal compliance. Automatic card billing and automatic reminders were not added.

## Shipping regression and release checks

The existing compact shipping path was rerun against the new shared dialog styling, including the1366 by768 primary cash action, lost payment/buy replies, exact receipt recovery, standard check payment, unequal40/80oz boxes, Canadian Letter documents and isolated Practice. No duplicate fake purchase or print was caused by recovery. These are software checks with synthetic providers/devices, not a15-second real shipment guarantee.

The Windows release audit compares the exact production allowlist, manifest, source hashes and a separate packaging-script hash. It checks safe unique paths, no development/private payload, required modules/guides, unchanged helper permissions, vendor/license proofs and the signed Node runtime. Independent ZIP CRC and bounded extracted-runtime/API smoke are recorded separately. Installation preserves the prior release, private protected-data snapshot and saved empty carts after a fresh idle-state check. Real account, store cash/card, physical scanner and Zebra ZD421 acceptance remain outstanding.
