# Preserve a store while a carrier purchase needs checking

Use **Back up store records → Emergency rescue file** only when unresolved carrier work prevents a normal backup and the PC may fail before the original result can be checked.

Choose a separate rescue password of at least 12 characters, confirm the rescue notice, and choose **Save sealed rescue file**. Download the checked `.shiprescue` file to another drive. Keep its password separately. The owner password used to unlock ShipSimple is not the rescue password.

A rescue file is **not a normal backup**. The normal backup and restore screens reject its separate format. Rescue capture does not clear a purchase hold, finish a sale, decide whether a carrier charged the store, submit a shipment, resend an email, or print a label. Check the original receipt, payment terminal, carrier account and Windows print queue before repeating any external action.

The sealed file contains the bounded, allowlisted business records, original intent and ledger evidence, an unresolved carrier/print-marker catalog, source file hashes and logical hashes, and the running application version with its version-module hash. It uses a separate AES-256-GCM/scrypt envelope. No password, PIN, address or carrier credential appears outside that encrypted envelope. The chosen rescue password is not saved in the source store or inside its own rescue payload. Existing stored PIN hashes and carrier API credentials remain protected inside the owner-encrypted rescued records.

Capture reads the source twice and compares protected file hashes. It does not edit the source store. Unfamiliar protected files, malformed records, unsafe links, interrupted temporary business writes or an invalid register ledger stop capture. A changing source is retried at most three times. This is not a generic copy of arbitrary filesystem contents and cannot salvage every damaged disk.

Normal backups retain their existing idle, purchase-hold and full consistency gates. A rescue can preserve a stable source with incomplete shipment/index links as evidence; such a file explicitly reports that it is not ready for staged recovery. It never promotes incomplete records to a runnable store.

## Separate owner review

Choose the rescue file and its password in the emergency panel, then choose **Check rescue file**. Review its date, source version and unresolved markers. **Keep encrypted review copy** creates a separate quarantine containing the unchanged, owner-encrypted `original.shiprescue`, a small locally protected `review.protected.json` manifest, and an instruction file. The original rescue password is required again for any reviewed activation; it is not saved here. Whole snapshots are not put into a single Windows DPAPI message. There is no runnable store tree or launcher. Current records and all original purchase holds remain unchanged.

## Recover on an idle replacement PC

First configure the replacement PC's owner access. Choose **Check rescue file**, review the exact file's date and original unresolved markers, then confirm **Use this rescue after restart**. This option is available only when every current business-record and cross-record check passes. A busy target, unresolved target purchase, existing staged restore, changed inspection, malformed record family or unsupported capacity stops activation. Incomplete evidence stays a separate non-runnable review copy.

Recovery uses ShipSimple's single existing staged-restore controller. Restart the PC and open ShipSimple. Its current owner PIN and active credential history remain in place; restored employee PINs and business records come from the source. The previous data folder is kept. Original unknown shipments and purchase holds remain unresolved. Carrier purchase approvals, printer approvals and notification approvals are disabled through the normal restore policy.

Open **Back up store records** as the owner. **Finish recovering this store** lists each original unresolved shipment. Open its saved record to retrieve the existing original labels, or record the actual original carrier-account outcome. Retrieval is a read of an existing provider shipment, not a second purchase. Check each original print queue and physical label before confirming its print check. Choose **Show latest saved status**, check the listed records, and add a short owner note. **Finish owner rescue review** works only after every original unknown result has been recorded and no purchase hold or incomplete saved shipment remains. It records the owner, exact required job references and request receipt, then clears the recovery stops. The ordinary restored-record checkbox cannot clear this separate stop. An interrupted final response can retry the exact same request without a second audit write.

During this review, new counter mutations are paused. Owner access, original-result reconciliation and emergency rescue preservation remain available. No recovery step automatically buys postage, sends a message, or prints. Carrier/printer approvals still require their normal checks after the owner review. Active rescue review cannot be bypassed with a normal backup or restore. A new rescue of an unreviewed recovered store carries its existing original-outcome references forward.

At most 128 original unresolved jobs can be activated in one reviewed rescue, with at most 64 retained owner rescue-review records. Additional capacity requires a supported recovery plan; the original rescue stays available and no references or history are silently removed. A review reserves space for its durable owner receipt before staging. Original-result reconciliation writes a protected job receipt carrying the current rescue identity and time. Pre-existing checks cannot satisfy a new review, and the capped event history cannot remove this receipt. An already valid receipt is carried forward when an unreviewed rescue is captured again.

Keep the original rescue file even after making a review copy. Failed or interrupted preparations are preserved. Known unfinished rescue `.tmp` files are ignored rather than mistaken for checked rescue files. There is no automatic deletion or retention cleanup.

Supported bounds match the normal portable record allowlist: at most 100,000 records, 64 MiB of record data, a 68 MiB opened rescue payload including proof metadata, and a 96 MiB encrypted rescue file. A large manifest or record family may reach its own lower limit first. Capacity errors keep original files and do not silently omit records. No physical device, real carrier account or distinct Windows-user recovery is proven by the synthetic tests.

Find an earlier copy
--------------------
In Emergency rescue file, choose **Find a saved rescue file**. The owner-only list survives app restarts and shows up to 20 files at a time; **Show older files** continues the list. Downloading an existing file preserves its original bytes and does not capture the store again. The list describes saved files, not a successful recovery check. Open the chosen file with its separate password and review it before recovery.
