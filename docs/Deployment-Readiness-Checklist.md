# Before opening the store

Use this checklist on the Windows 11 PCs that staff will actually use. Trial transactions belong in a separate practice or test workspace. An owner can arrange a separate live check with each provider when the store is ready to handle real payments or postage.

## Install and identify each register

- [ ] Download the installer or portable ZIP and its matching `.sha256` file from the [official release](https://github.com/maxedouttech/toughship/releases/latest). In PowerShell, run `Get-FileHash -Algorithm SHA256 -LiteralPath '.\your-downloaded-file'` using the actual filename. Compare the complete hash with the checksum file.
- [ ] For v1.0.3, the Windows app shows build 3.7.3. Check the [release notes](https://github.com/maxedouttech/toughship/releases/tag/v1.0.3) for the signing status of the launcher and installer. The bundled Node runtime has its own publisher signature.
- [ ] Install under the Windows account the register will use each day. If using the ZIP, extract the whole archive and run **ToughShip.exe** inside the extracted folder. [Windows quick start](Windows-Quick-Start.txt)
- [ ] On the first PC, save store details, the owner PIN, employees, markup, accepted payment methods and tax settings. Sign in under a staff PIN and verify the receipt shows the correct store and employee. [Setup guide](https://github.com/maxedouttech/toughship/blob/v1.0.3/docs/SETUP-AND-API-KEYS.md)
- [ ] For more registers, install the same version on every PC and pair each one to the existing store. Check that a stock change appears at another counter and a saved sale can move between them. Count each register’s own drawer. [Shared register setup](Two-Register-Plan.md)

## Try a sale and shipment

- [ ] On each PC, scan a retail item, check the quantity and tax, and finish a practice sale. Reopen the original receipt and reprint it. Verify the single payment in saved sales.
- [ ] If the store accepts cards, use the processor’s test mode for a payment and refund rehearsal. Before accepting cards from customers, have the owner confirm live pairing, payment and refund on each actual terminal. A live payment moves real money.
- [ ] Enter a two-box shipment. Check the service, charge for all boxes, store markup and packing charges. Verify that each box has its own correct label. For EasyPost, begin with **Store settings → Shipping → Test rates & print a label**. [EasyPost setup](EasyPost-Setup.md)
- [ ] If the store accepts returns or rents mailboxes, practice a prepaid return with two tracking numbers, a receipt reprint, a mailbox renewal and a customer pickup. Check the resulting records under the employee who completed each task.

## Check equipment at each counter

- [ ] In **Printers & equipment**, compare the USB scale with a known weight and scan a retail barcode. In **Printers & Cash Drawer**, select the local Windows queues, print a receipt on the actual stock, and test the attached drawer if configured. [Scale](Mettler-USB-Scale.md) · [Printers and drawer](zebra-printing.md)
- [ ] Print a full-size 4 × 6 label and scan its barcode. For a 300 DPI Zebra with UPS, check the approved resolution and the provider’s label format. A Windows queue confirmation shows the job reached Windows. Inspect the paper before using it. [UPS on a 300 DPI Zebra](UPS-300-DPI.md)

## Verify recovery and updates

- [ ] Open **Store settings → Reports & backups → Backups & restore**. Create an encrypted backup, keep a copy away from the store PC, and verify recovery on a spare PC. Keep the backup password available to the owner. [Recovery kit and test](Recovery-Kit-and-Test.md)
- [ ] If the store uses automatic takeover, commission the separate backup device and test a main-PC interruption under controlled conditions. Reopen the same saved work at the surviving register. [Automatic store backup](Automatic-Store-Backup.md)
- [ ] Use **Store settings → Staff & equipment → Software updates (OTA)** to check the running version and update availability. [Software updates](App-Updates.md)

For the software checks already completed for this build, see the [v1.0.3 validation report](Validation-Report-3.7.3.md).
