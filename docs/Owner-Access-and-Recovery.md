# Owner PIN and recovery

Open **Store settings → Staff & equipment → Owner PIN & recovery**.

## Change the owner PIN

Enter the current owner PIN or passphrase, then enter the new one twice. Changing it locks owner settings on every counter register. Employee sign-ins, employee PINs, unfinished sales, stock and local printers stay in place.

Use at least six digits, or a passphrase with at least ten characters. The app saves a salted verifier, not the PIN itself. Incorrect current-PIN attempts use the persistent owner lockout.

If a connection reply is interrupted, choose **Check saved change** and unlock with the PIN you expect to work now. This checks the original saved request; it does not repeat the change.

## Prepare a recovery key before you need it

1. Choose **Make a recovery key** and enter the current owner PIN.
2. Download or copy the key. Keep it somewhere safe away from the store PCs.
3. Paste or type the key back into the confirmation box. Confirm that you saved it away from the store PCs, then choose **Activate recovery key**.

The app cannot verify where you kept the key. The checkbox records your attestation. A displayed but unconfirmed key cannot recover access. Confirmation expires after 15 minutes; an earlier confirmed key keeps working until its replacement is confirmed.

Anyone with a confirmed recovery key can replace the shared store owner PIN. Keep it private. ShipSimple stores only its protected salted verifier and an opaque key ID for the audit trail. It cannot display a saved key again.

## If the owner PIN is forgotten

Choose **Forgot the owner PIN?** in the owner unlock screen. Enter the saved recovery key and the new PIN twice. A successful recovery locks existing owner settings windows and consumes that key. Unlock settings with the new PIN and prepare a new recovery key.

There is no master PIN or reset through deleting a file. A staff name, Windows sign-in or unconfirmed key does not replace the owner credential.

If no recovery key was prepared, an independently saved encrypted backup and its backup password provide another recovery route: set up an owner-authorized replacement PC first, then inspect and restore the backup there. Keep that replacement PC's current owner PIN. The restore does not require the forgotten PIN from the old backup. The original encrypted backup and previous target data remain preserved.

## What restore preserves

An authorized restore over a configured target keeps that target's current owner verifier, credential epoch, owner audit and recovery-key consumption. It cannot revive an old backup PIN or a spent source recovery key. Earlier source owner audit is retained as passive history with the original encrypted backup's SHA-256 reference; those rows cannot unlock settings or satisfy current action receipts.

Owner history supports 256 operations in the current credential record. Passive restore history supports eight deduplicated groups and 512 KiB, within the unchanged whole-settings recovery budget. The app refuses an operation or restore that exceeds its supported bounds and keeps the originals. It does not silently delete owner history.

Legacy service-level recovery into a completely unconfigured folder keeps its documented backup-PIN behavior. The ordinary Windows recovery screen first requires configured target owner access. A versioned security snapshot restored through the legacy path receives a fresh credential epoch and has snapshot recovery keys disabled.

Automatic takeover by the checked spare register preserves the exact committed credential state. It is the same shared store, so it does not rotate owner access during promotion.

## Separate credentials

This feature manages the shared store owner credential used by counter registers. The separate store backup device has its own locally configured PIN. Windows accounts, that backup-device PIN, register pairing credentials, TLS certificates, carrier/API accounts and card-processing accounts are separate; changing the store owner PIN does not change them.

Software tests use synthetic records and keys. The owner still needs to establish real key custody and rehearse recovery on independent Windows PCs before relying on it in the store.
