# A recovery kit for the owner

Open **Back up store records**, make a backup and wait for its saved-and-checked result. **Download recovery kit** downloads one ZIP containing:

- The exact encrypted `.shipbackup` file from the latest verified local backup.
- A file-identity manifest with the backup's SHA-256, byte count and creation time.
- Offline HTML instructions that can be opened or printed without an account or internet connection.

The kit contains no installer, backup password, printer driver or carrier website sign-in. Keep the approved Windows installation package and the backup password separately. Choose a trusted person who can retrieve both when the store PCs cannot be used.

```text
Checked encrypted backup + separately held password + approved installer
                              |
                 Owner-reviewed spare Windows PC
                              |
                 One authoritative store / hub
```

Keep a copy away from the store or on a removable drive stored elsewhere and disconnected when not needed. The download message says **started**. It does not prove the browser saved the file, a drive was disconnected, a cloud sync finished or an offsite copy was received.

The existing extra-copy folder still checks the exact local file bytes. It is separate from an owner confirmation about where that copy is physically kept. UNC destinations remain unsupported by the existing folder setup; a mapped drive or synced folder is not evidence of remote readback.

## Copy the latest backup to an offsite folder

In **Back up store records → Keep a copy away from the store**, have the setup person enter the HTTPS WebDAV folder, username and an app password for a dedicated folder. Use an offsite provider or server with a public HTTPS address that supports reading files and conditionally creating a new file. This connection belongs to the Windows profile that runs the active store. Keep its app password separate from the backup password.

Choose **Copy latest backup and check it** after creating a backup. The transfer runs in the background. You can close the backup screen and keep working. ShipSimple authenticates the original local encrypted file, uploads that file with a create-only condition, and downloads it again to check the size and SHA-256. If the upload reply was lost, the same filename is checked before another upload. Existing conflicting files are preserved. Reopen the offsite section to see the verification result.

The verification date tells you when the destination returned the exact encrypted bytes. The store owner still needs to retrieve the file using their provider access and practice opening it on a spare Windows PC. Offsite copy runs on request. Daily local backup remains separate, and disconnecting leaves existing copies with the provider. A previously verified copy stays recorded when you create a newer local backup, and the screen identifies it as the previous backup. Rechecking the same file requires a successful readback to show it as verified again.

## Choose the right source before restoring

Check every register and continuity replica first. If any can operate, join or promote that authoritative store rather than restoring an independent store copy. Cold restore is for owner-reviewed unavailability of the source store. Keep other PCs unavailable until they can rejoin the same authoritative hub.

A data backup does not restore local network/continuity profiles or grant cluster authority. Reconnect all registers to one authoritative store before recording transactions. Each physical register still needs its own printers, drawer and equipment checks. Never let an isolated restored copy and an existing store record transactions independently.

On the intended replacement PC, open **Tools & setup → Store settings → Reports & backups → Backups & restore**, then **Restore store records from a backup**. Establish owner and employee access under the store’s recovery policy. Review uncertain payments, purchases and printing with their original providers. Recovery never automatically repeats those external actions.

## Record the test you actually completed

**Record a recovery test** is an optional owner section. It never performs a restore or starts a carrier, payment or print action.

1. Choose **Use latest local backup**, or check the encrypted backup file that was used on the replacement PC. The latter works without setting up a new backup destination first. The password and file selection are cleared after checking.
2. Choose a same-PC software rehearsal or a different replacement Windows PC.
3. Enter when the source became unavailable, when recovery work started and when store work could continue. Select the recovery targets used for that test.
4. Mark the records that were reconciled: receipts, stock, mailboxes, labels/tracking, employees and unfinished work.
5. For a replacement-PC result, explicitly confirm the separate empty PC, different Windows user, source unavailability, other registers/replicas checked, copy custody and separately available password.
6. Review the final confirmation and save.

The defaults of one day of backup age and one hour to resume are selectable starting values, not a guarantee or an agreed store policy. The program calculates backup age at the reported outage and total time from that outage until work could resume. This includes any delay before recovery work started. It cannot independently verify those times or the human checks.

Results remain distinct:

| Result | Meaning |
| --- | --- |
| Software rehearsal recorded | A rehearsal was reported. This does not establish replacement-PC recovery. |
| Owner reports replacement-PC targets met | All required physical/custody/reconciliation confirmations were explicitly entered and the reported times met the selected targets. This remains owner-entered evidence. |
| Test needs attention | A required confirmation, reconciliation or timing target was not met. The result is retained. |

Records are immutable and survive restart, portable backup/restore and the checked continuity manifest. Repeating the original request returns its original result; changing a previously used request is refused. A failed response is checked against the original receipt before retrying. A pending restore refuses a new drill record rather than placing it in data about to be replaced.

## Software and file identity

New backups record the source ShipSimple version inside their authenticated encrypted payload. The kit copies that recorded version. An older backup without it displays **unknown**, even if the current exporter has a newer version. The exporter version is listed separately.

The SHA-256 identifies the encrypted file and checks a copy. Opening the file with the backup password checks its authenticated encryption. The manifest is not a publisher signature or proof of a particular installer's executable bytes. Keep an approved installer separately and review source-version uncertainty with the setup person.

## Limits and remaining physical acceptance

- Encrypted backup limit: 96 MiB; kit limit: that backup plus at most 64 KiB of packaging.
- Recovery-test evidence: 100 immutable records and 256 KiB. The program refuses an over-capacity append and keeps existing evidence. It does not silently delete old results.
- Source checks are private, short-lived owner-session proofs, limited to eight live checks and 15 minutes. A changed owner lease or employee generation requires a fresh check.
- Daily automatic backup still requires ShipSimple to run under the configured Windows user. No new Windows service or app-closed scheduled task is installed by this feature.
- Commission the actual offsite provider, independent access and replacement-PC retrieval. Test fixtures use simulated remote responses.
- The kit is the latest **verified saved backup**, not a capture of newer unsaved typing or a purchase hold that prevented a fresh backup.

Before relying on disaster recovery, perform a real empty-Windows-PC/different-user test with all original devices unavailable. Reconcile the store's expected records, measure the agreed recovery point/time targets, verify actual copy/password custody, and test the real store's partition/witness/authority behavior and each register's hardware. Synthetic independent-cipher tests and owner-entered checkboxes do not replace that acceptance.
