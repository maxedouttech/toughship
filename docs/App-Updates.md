# Updating the whole store

Open **Store settings → Staff & equipment → App updates**.

The screen shows what is ready and what still needs setup. The current release does not install a cluster update until a separately commissioned Windows update supervisor and a trusted publisher public key are checked on every register and the store backup device. No publisher key or real signing identity is supplied by these software tests. A signed Node runtime does not sign ShipSimple.

When the setup person has completed that commissioning, the supported sequence is:

1. Choose the approved publisher-signed release manifest. Every PC separately checks the manifest, original archive and all staged app files.
2. Save current entries and finish or review any active payment, label purchase or printer action. Saved unpaid sales and open cash drawers can remain open.
3. Pause the store through its authority, protect current work, and make a separate verified backup of the exact paused store. This is file verification; it does not prove an offsite or physically independent device.
4. Install the checked app release on each device. The original app folder, store records, register identities, drawers and printer settings are retained.
5. Check the exact running release and original record/device bytes on every PC before reopening the store.

Keep every PC on and on the same store network. If a reply is interrupted, use **Check saved step** or reopen **App updates**. The original step ID remains saved. Do not extract a different app over the running folder, delete an update journal, set a register up as an independent store, or repeat a payment or label purchase.

If installation has started and cannot continue, the checked **code-only rollback** returns all PCs to the preserved previous app. It keeps current business records; it does not restore an old financial backup. Rollback is available only when both releases use the supported unchanged data schema, the original app is intact, and every original store/device binding still matches. A changed record, missing device or uncertain external action leaves the store paused for review.

If a screen belongs to an older release, ShipSimple explains the mismatch and refuses its changes. It does not reload that screen or erase its entries. The update supervisor must protect all current browser work before it installs code; the first transition from older software that has no such protection is an owner-supervised maintenance operation.

The normal standalone updater still refuses shared/continuity stores. It is not a substitute for the commissioned cluster supervisor. Windows startup and shortcuts must be migrated by that supervisor using the exact retained old and new app roots; the app does not rewrite them on its own in this release.

Software verification uses disposable folders, synthetic keys and three local test registers. Real publisher custody, Windows supervisor/startup commissioning, independent-PC interrupted update/rollback and physical printer/drawer acceptance remain required before using coordinated installation in a store.

## Prepare and check a signed update

The release operator can sign the independently audited Windows archive with `scripts/release/sign-release.mjs`. The tool requires the final audit's expected SHA-256, the exact audited archive, the retained extraction from that audit, a protected Ed25519 private key and confirmation that the supported store schema permits code-only rollback. It verifies the archive and the extraction before writing a detached manifest. It refuses to overwrite an existing manifest.

Use the printed public trust entry to provision a trusted publisher through a separate channel. Check its fingerprint on each PC. The release operator can verify the signed manifest, archive and extracted files with `scripts/release/verify-signed-release.mjs`. That check reads release files only. The detached signature is separate from Windows Authenticode and from the Windows process supervisor, authority pause and resume, and all-register work protection required for installation.
