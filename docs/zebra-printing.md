# Printers, labels and cash drawers

Configure the devices at the register where staff will use them. A Windows printer queue is the printer name listed under **Windows Settings → Bluetooth & devices → Printers & scanners**. If a USB or Bluetooth printer is missing there, install its Windows driver and print a Windows test page first.

## Choose and test the devices

1. Open **More → Printers & Cash Drawer** in ToughShip. Select the label printer, receipt printer and regular paper printer you use. Use the actual receipt roll width, typically 80 mm or 58 mm.
2. Choose **Save Printer Choices**. Use **Print Test 4×6 Label** and **Print Test Receipt** for the devices you selected. Inspect the complete border and text, and scan the physical barcode.
3. If a cash drawer plugs into the receipt printer, use **Open Cash Drawer Now** and confirm the correct drawer opens. Where supported, enable the option to open it after a cash sale. Verify which drawer opens at each register.
4. For automatic carrier labels, also open **Store settings → Shipping → Zebra label printer**. Select the local queue and matching resolution, load 4 × 6 stock and confirm the separate shipping test after inspecting it.

## Which print mode to choose

| Device or media | Starting point |
| --- | --- |
| Zebra ZD421 or another ZPL label printer | Use the ZPL driver and the actual 203 or 300 DPI of the printer. Carrier and provider support depends on the combination. |
| Label printer using its Windows driver | Choose **Windows Driver** for image output. Confirm the printer physically accepts 4 × 6 stock for shipping. A narrower roll may work for retail stickers. |
| Star, Epson or TSPL label printer with a supported native command mode | Use the matching **Star Raster**, **ESC/POS Raster** or **TSPL Direct** mode only when the installed printer supports it. |
| Receipt printer | Start with **Auto-detect**. Available modes include ESC/POS, Star Line, Star Graphic and Windows Driver. Set the actual paper width if the test receipt wraps or clips. |
| Office printer | Assign it to **Regular Paper Printer (Letter)** for full-page documents. |

Printer detection uses the installed queue information. A matching brand name alone cannot establish stock width, drawer wiring or physical output.

## Carrier labels and reprints

- **UPS on a 300 DPI Zebra** uses a checked carrier image. The direct UPS adapter requests GIF. EasyPost requests PNG for that path. [UPS 300 DPI details](https://github.com/maxedouttech/toughship/blob/v1.0.3/docs/UPS-300-DPI.md)
- **FedEx, DHL and USPS** have different label formats and requirements for direct connections and EasyPost. Direct FedEx supports 203 and 300 DPI ZPL. DHL’s compact A6 label needs its own physical-fit check. EasyPost automatic ZPL for carriers other than UPS requires 203 DPI. [Direct FedEx and UPS](https://github.com/maxedouttech/toughship/blob/v1.0.3/docs/fedex-ups-shipping.md) · [Direct DHL and USPS](https://github.com/maxedouttech/toughship/blob/v1.0.3/docs/dhl-usps-shipping.md) · [EasyPost](https://github.com/maxedouttech/toughship/blob/v1.0.3/docs/EasyPost-Setup.md)
- **Misprints** can be reprinted from the original purchased shipment. A queued status means Windows accepted the job. If the printer is silent or the result is uncertain, inspect that register’s Windows print queue and physical output first. Resolve the original job before requesting a reprint. Buying new postage would create a separate carrier charge.
- **Receipts** can be reprinted from **Register → Saved sales** without taking payment again.
