# ShipSimple 2.22.0 — shared stock and automatic store backup

## Keep working when the main register stops

The owner can connect two register PCs and an independent Windows backup device through **Settings → Staff & registers → Keep store running**. The third device checks which register may save changes and keeps a protected recovery copy. Each confirmed store change requires a separate checked copy before the app reports success.

If the current main PC stops, the backup register waits for the old PC's permission to expire, opens the exact approved store copy and takes over automatically. The returning PC must reconnect to the current store. It cannot overwrite newer work. Each physical register retains its identity, till and printer setup when the hosting role changes.

Customer work pauses when the store authority or a required safe copy cannot be reached. This feature does not allow disconnected registers to independently accept sales. Label purchases, printing and email are recorded before their external effects begin; uncertain outcomes require review rather than an automatic second purchase or print.

Additional registers can follow the same active store with their own employees, drawers and printers. Add them while both designated data PCs and the backup device are connected so their protected connection can be checked. Replacing designated PCs or changing their shared connection requires setup review. A third-device restart pauses work for its safety wait; it is not a second automatically elected authority.

Use the dedicated **Set up Store Backup Device.cmd** on an empty third Windows PC. It opens the backup setup screen, rather than a customer register. The optional startup setting opens ShipSimple quietly after Windows user sign-in. Keep all devices awake during store hours. See **Automatic-Store-Backup.md** for setup and physical acceptance checks. A separate encrypted backup is still required.

## Stock changes are clear and traceable

**Items & stock** has direct choices for **Receive delivery**, **Low stock** and **Stock history**. Existing item counts use a reviewed **Add stock**, **Remove stock** or **Recount** action with a reason. History records the old and new count, change, employee and register. Repeated saves retain the original result. A changed item or expired owner approval must be reviewed again before saving.

Item imports and owner edits also record opening counts and count corrections. A stopped item can have its remaining stock counted without making it available for sale again. Invoice reservations and releases now refresh stock on other registers. Registers that miss older update messages request a full refresh.

## Keep unfinished delivery work

Ordinary supplier, purchase-order and receiving entries survive locking the register or changing employees. Private cost fields are cleared and require fresh owner access. Receiving reviews are rebuilt against the current order before saving. The same original request is reused after an interrupted response.

## Check carrier invoices

Owners can open **Carrier bills** from reports or settings, download the CSV template and import a carrier invoice. Preview separates exact matches, ambiguous tracking numbers and unmatched lines. Confirm each uncertain match before saving. Multi-box shipments retain each box's own tracking match and coverage.

Saved adjustments and voids have their own history. They do not rewrite the original paid receipt or carrier purchase. Credits and money totals use exact cents. A partial bill does not claim to be the final shipment profit. Exports preserve tracking numbers and prevent spreadsheet formulas from being interpreted as data commands.

## Clearer warnings and reminders

Store readiness shows approaching journal, record, disk and backup-size limits before the supported capacity is reached. Date-filtered accounting exports first select matching shipments, so a short report can still work when lifetime shipment history exceeds the report's per-export limit. These warnings do not delete financial history or remove the supported limits.

Automatic-copy storage also shows capacity warnings. Cleanup removes only recovery files no longer referenced by any retained checked copy, and waits for active readers. Earlier working-store directories remain preserved. Large recovery records are checked in encrypted parts rather than increasing the Windows cipher's size limit. Full-history capture still validates the complete portable store; large-history end-to-end speed is not claimed by the small workflow tests.

Mailbox reminder wording follows the actual email setup and saved outbox state. Staff can open the outbox directly. No reminder is sent merely by opening a mailbox screen.

## Acceptance still needed in the store

Software checks use disposable records, simulated carrier results and separate encrypted test identities. The actual three-PC store network, Windows startup, Zebra printers, cash drawers and any card terminal still need a physical commissioning test. Live carrier credentials and account approval are separate from automatic store backup.
