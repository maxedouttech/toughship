# ShipSimple 2.9.2: smaller retail barcode stickers

Saved retail items can use **2 × 1**, **2¼ × 1¼**, **3 × 2** or **4 × 6 inch** barcode stickers on this register's Zebra ZD421. Shipping labels remain 4 × 6 inches.

## Print a product sticker

1. Open **Items & stock** and choose **Print barcode sticker** beside the saved item.
2. Choose **Sticker size** to match the actual label roll loaded in this register's Zebra.
3. Check the product and barcode, confirm that the matching stock is loaded, then choose **Print one sticker**.
4. Inspect the first physical sticker and scan it at the register. **Reload 4 × 6 labels before shipping.**

The browser remembers the selected sticker size on that PC. Choosing a different size prepares a fresh preview and clears the stock confirmation. Each print is still an explicit one-copy action; changing size or opening an item never prints automatically. **Back to items** returns to inventory.

## Fit and printer checks

The printed sticker keeps the saved barcode exactly, including leading zeros. The template supports up to 24 simple barcode characters. A small sticker may not have enough room for a long barcode; ShipSimple asks for a wider size rather than cutting off the value or making the bars too thin. A longer barcode can remain in inventory for scanning even when this label template cannot print it.

The preview identifies the selected size and shows its shape. It is approximate; the Zebra produces the barcode. A physical sample and scan are still required. Use the matching actual media and the configured 203 or 300 DPI ZPL printer. Carrier label formats retain their existing resolution requirements.

The retail choice does not rewrite shipping-label settings. A small roll loaded in the same printer must be exchanged for 4 × 6 stock before printing shipping labels. With two registers, each PC continues to use its own approved Zebra; the selected retail sticker size stays in that browser on that PC.

## Existing safeguards

A saved item must still match its current name, barcode and selling status before printing. Unsaved item edits must be saved first. One preview cannot silently start another copy, and an interrupted print still requires checking the Windows queue and physical printer before another attempt. Sticker printing does not sell stock, take payment, buy postage or create tracking.

Actual small-label feeding, alignment, USB/Bluetooth operation and barcode readability have not been physically accepted during development. Test the store's actual stock at each printer before customer use. The [two-register guide](Two-Register-Plan.md) and [validation report](Validation-Report-2.9.2.md) describe the remaining boundaries.
