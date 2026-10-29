# ShipSimple 2.9.3: print a batch of product stickers

**Number of stickers** sits beside **Sticker size** when printing a saved retail item's barcode. Choose **1–100** copies and use the Print button showing that exact quantity, such as **Print 10 stickers**. Each newly opened item starts at one copy; a bulk quantity is never remembered for the next item.

## Print the right quantity

1. In **Items & stock**, choose **Print barcode sticker** beside the saved item.
2. Choose the size matching the stock loaded in this register's Zebra: **2 × 1**, **2¼ × 1¼**, **3 × 2** or **4 × 6 inches**.
3. Set **Number of stickers** from 1 to 100. Check the product, barcode and quantity.
4. Confirm the matching stock is loaded, then choose the Print button showing that quantity.
5. Inspect and scan a physical sample. **Reload 4 × 6 labels before shipping.**

The printed sticker includes the actual Code 128 barcode bars and the readable barcode number. The browser preview is approximate and shows the number; it does not render the actual bars. Leading zeros and the saved barcode remain unchanged. A barcode that cannot fit asks for a wider label rather than truncating it or making its bars too thin.

The browser remembers the sticker size on that PC. Quantity starts at one for each newly opened item. Changing size or quantity requires a fresh preview and matching-stock confirmation. Opening an item or changing a field never prints automatically. **Back to items** returns to inventory.

## One batch, one print job

The reviewed quantity is frozen into one generated label batch and one Windows print job. ShipSimple does not send a separate API request or spool action for each sticker. Repeating the same request recovers its original result; it does not silently send another batch.

An uncertain result means **some or all stickers may already have printed**. Check the Windows queue and actual output before explicitly requesting another batch. Nothing retries automatically. A Windows queue acknowledgement does not prove every physical sticker printed.

The current saved item, barcode, selling status, operator access, selected stock and printer checks still apply before spooling. Sticker printing does not deduct inventory, take payment or buy postage. Ordinary handling labels remain one copy at 4 × 6 inches. Shipping labels keep their existing 4 × 6 formats and per-box behavior.

With two registers, each PC continues to use its own approved Zebra. The retail size preference stays in that browser on that PC. The choice does not rewrite the shared product or shipping settings.

Physical batch feeding, alignment, scan readability and USB/Bluetooth behavior have not been accepted during development. Test the store's actual stock and printer before customer use. See the [validation report](Validation-Report-2.9.3.md) and [two-register guide](Two-Register-Plan.md).
