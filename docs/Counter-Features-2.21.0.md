# ShipSimple 2.21.0 — packing stock, backup copies and receipt paper

## Count supplies when they are sold

The owner can open **Packing items & prices**, then **Stock count & more options** on a charge. **Take stock from** links it to an active supply already counted in **Items & stock**. Each paid packing unit uses one unit of that supply. Leave labor on **Do not count stock**.

The same shared inventory journal records retail items and linked shipping supplies. Adding an unpaid charge does not deduct stock. Payment checks the current count and saves the sale and deduction together; two registers cannot both sell the last unit. Payment and label retries do not deduct again. Returns already use the real inventory items selected on their fee screen.

Saved packing prices load automatically after employee sign-in. Staff do not need to open owner setup to make the charges available. Shared price updates and reopening packing refresh the choices. If a price changes while charges are selected, a clear message asks staff to add those charges again at the current price.

A refund only puts supplies back when staff explicitly choose to restock them. Only unused supplies actually returned to the shelf should be restocked. The saved sale retains its original stock link even if packing setup changes later. Item reports include the linked packing charge's original price, quantity and refund history.

The old **Packing stock** shelf-count tool remains a separate manual ledger. Nothing automatically moves those old counts or merges them with Items & stock. Existing unlinked packing charges continue to work without deductions.

## Keep and test a spare backup

In **Back up store records**, the owner can open **Keep an extra copy on another drive** and save an extra-copy folder. Each new backup is first checked in the normal backup folder, then the same encrypted file is copied to the extra folder and read back to check its exact bytes. A USB or other connected drive is recommended. In a shared store it must be available to the main PC that holds the store's records.

A disconnected extra drive leaves the good main backup in place and displays a separate warning. **Save extra copy now** retries the copy; daily backup also retries a missing copy while ShipSimple is running. A conflicting or damaged extra file is preserved for review.

**Test recovery safely** opens the latest backup, rebuilds its protected files in a temporary workspace, checks the recovery result and removes that workspace. It does not replace current store records. The status identifies whether the latest backup was tested. Keep the backup password separately from the PC. A temporary recovery on the current Windows account is not a replacement-PC recovery test.

Daily backups still require ShipSimple to be running. A second folder on the same disk does not protect against that disk failing. The owner chooses the folder during setup; staff do not need to manage paths during a sale.

## Choose the right receipt paper

Receipts support **Letter**, **4 × 6 inches**, **80 mm receipt roll** and **58 mm receipt roll**. The paper choice is remembered on this PC for this register and reused across register, shipping, returns, prepaid drop-off and equipment-test receipts. Another register keeps its own choice.

Use any suitable printer installed in Windows through the normal print window. Select the matching paper and inspect a sample before printing customer receipts. Narrow formats use dark text, compact spacing and wrapped names, totals and tracking numbers. Receipt paper preferences do not change carrier labels or the Zebra's 4 × 6 label setup.

## Read a compatible scale

The weight tool accepts a complete reading sent by a scale that works like a keyboard, or a reading typed or pasted by staff. It accepts pounds, ounces, mixed pounds/ounces, kilograms and grams. Choose the correct unit for a number without a unit. Review the converted weight and choose the correct box before applying it.

Pressing Enter only prepares the reading for review. It does not change a shipment, take payment or get prices. Changes to the reading or box invalidate the earlier preview. Ordinary manual weight fields continue to work. This is an optional keyboard-output connection; other USB, serial and Bluetooth scale protocols still need model-specific setup and a physical test.

## Connections still needing store details

Different Windows printers can use the normal print window. Scanners that type a barcode remain usable. Direct automatic connections depend on each device's supported protocol and driver; one connection cannot operate every possible model.

Card charging needs a supported payment company and terminal connection. Automatic drawer opening needs the actual compatible printer/drawer connection identified and tested. Live carrier rates and label purchases need approved store accounts and acceptance tests. Retailer QR-return networks may need separate approval. These are not shown as connected or physically tested.

Ordinary unfinished forms remain in their current browser window. Save a customer, invoice or intake before closing that window. Saved unpaid register sales can continue at another shared register.

See [validation](Validation-Report-2.21.0.md) for the software checks and their limits.
