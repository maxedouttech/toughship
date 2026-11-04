# Preserve a store while a carrier purchase needs checking

Use **Back up store records → Emergency rescue file** only when unresolved carrier work prevents a normal backup and the PC may fail before the original result can be checked.

Choose a separate rescue password of at least 12 characters, confirm the rescue notice, and choose **Save sealed rescue file**. Download the checked `.shiprescue` file to another drive. Keep its password separately. The owner password used to unlock ShipSimple is not the rescue password.

A rescue file is **not a normal backup**. The normal backup and restore screens reject its separate format. Rescue capture does not clear a purchase hold, finish a sale, decide whether a carrier charged the store, submit a shipment, resend an email, or print a label. Check the original receipt, payment terminal, carrier account and Windows print queue before repeating any external action.

The sealed file contains the bounded, allowlisted business records, original intent and ledger evidence, an unresolved carrier/print-marker catalog, source file hashes and logical hashes, and the running application version with its version-module hash. It uses a separate AES-256-GCM/scrypt envelope. No password, PIN, address or carrier credential appears outside that encrypted envelope. The chosen rescue password is not saved in the source store or inside its own rescue payload. Existing stored PIN hashes and carrier API credentials remain protected inside the owner-encrypted rescued records.

Capture reads the source twice and compares protected file hashes. It does not edit the source store. Unfamiliar protected files, malformed records, unsafe links, interrupted temporary business writes or an invalid register ledger stop capture. A changing source is retried at most three times. This is not a generic copy of arbitrary filesystem contents and cannot salvage every damaged disk.

Normal backups retain their existing idle, purchase-hold and full consistency gates. A rescue can preserve a stable source with incomplete shipment/index links as evidence; such a file explicitly reports that it is not ready for staged recovery. It never promotes incomplete records to a runnable store.

## Separate owner review

Choose the rescue file and its password in the emergency panel, then choose **Check rescue file**. Review its date, source version and unresolved markers. **Keep encrypted review copy** creates a separate quarantine containing the unchanged, owner-encrypted `original.shiprescue`, a small locally protected `review.protected.json` manifest, and an instruction file. The original rescue password is required again for any reviewed activation; it is not saved here. Whole snapshots are not put into a single Windows DPAPI message. There is no runnable store tree or launcher. Current records and all original purchase holds remain unchanged.

Active-store activation is deliberately separate from this quarantine operation. It must use ShipSimple's single existing staged-restore controller, pass all current business-record validators, preserve freshly configured destination owner access, retain uncertain original records and holds, and disable purchases and printer approvals. An owner must reconcile original external results before any normal purchasing can be enabled. This branch exposes the verified entries and `canStageForRecovery` result for that reviewed adapter; it does not provide or claim active-store rescue activation.

Keep the original rescue file even after making a review copy. Failed or interrupted preparations are preserved. Known unfinished rescue `.tmp` files are ignored rather than mistaken for checked rescue files. There is no automatic deletion or retention cleanup.

Supported bounds match the normal portable record allowlist: at most 100,000 records, 64 MiB of record data, a 68 MiB opened rescue payload including proof metadata, and a 96 MiB encrypted rescue file. A large manifest or record family may reach its own lower limit first. Capacity errors keep original files and do not silently omit records. No physical device, real carrier account or distinct Windows-user recovery is proven by the synthetic tests.
