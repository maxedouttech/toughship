# Label, Receipt & Cash Drawer Printing Guide (Zebra, Star, Epson & Universal Hardware)

ToughShip automatically detects and supports **Zebra**, **Star Micronics**, **Epson**, **Rollo**, **DYMO**, **Brother**, **MUNBYN**, **Bixolon**, **TSC**, **Honeywell**, **SATO**, **Citizen**, **Posiflex**, **SNBC**, and any installed physical Windows printer for 4 × 6 shipping labels, retail stickers, shelf labels, thermal receipts (`80 mm` / `58 mm`), and RJ-11/RJ-12 cash drawer kicks.

> Every physical printer and carrier combination must still be physically tested and barcode-scanned on the store's actual equipment before serving live customers.

### 60-Second Quick Setup (Any Brand)
1. **Plug in your printer** (USB or store network) and install the manufacturer's standard Windows driver so it appears under **Windows Settings → Bluetooth & devices → Printers & scanners**.
2. In ToughShip, open **More ▾ → Printers & Cash Drawer**.
3. Pick your **4 × 6 Label Printer** and/or **Receipt Printer** from the dropdown (ToughShip auto-detects Zebra ZPL, Star Graphic / Star Line, Epson ESC/POS, `80 mm` / `58 mm` roll width, and RJ-11 cash drawer signals), click **Save Printer Choices**, then click **Print Test 4×6 Label**, **Print Test Receipt**, and **Open Cash Drawer Now** to confirm physical output.

---

## Supported Label Printer Matrix (4 × 6 Shipping, Handling, Shelf & Retail Stickers)

| Brand | Example Models | Auto-Detected Mode | Carrier Labels & Notes |
| --- | --- | --- | --- |
| **Zebra** | ZD421, ZD621, ZD220, ZD230, ZD420, ZD620, GK420, GX420, GX430, ZP450, ZP500, LP2844-Z, ZT230/410/411/610 | **ZPL Direct** (Win32 `RAW`) | Unchanged carrier ZPL at confirmed `203` or `300` DPI. Install the official **ZDesigner ZPL** driver (not EPL). |
| **Star Micronics** | TSP800II / TSP847II (4 × 6), TSP700II / TSP743II, mC-Label3, mC-Label2, SM-L300 | **Windows Driver** (Win32 GDI) · optional **Star Raster** (`RAW`) | Carrier-native 4 × 6 PNG labels scaled 1:1 in physical inches with crisp `NearestNeighbor` barcodes. Star Raster uses tear-bar feed (`ESC * r E 1 NUL`) without cutting adhesive. |
| **Epson** | ColorWorks (CW-C4000, CW-C6000, CW-C6500, CW-C8000, TM-C3500, TM-C7500), TM-L90, TM-L100, LabelWorks | **Windows Driver** (Win32 GDI) · **ZPL Direct** (ColorWorks ESC/Label ZPL) · optional **ESC/POS Raster** (`GS v 0` + `FF`) | Carrier-native 4 × 6 PNG labels (or ZPL II when a ColorWorks ZPL queue is selected). ESC/POS Raster advances die-cut/black-mark media via `FF` without cutting adhesive. |
| **Rollo / DYMO / Brother / MUNBYN / Others** | Rollo X1038/X1040, DYMO LabelWriter 4XL/5XL, Brother QL-1100/1110NWB/TD-4D, MUNBYN, JADENS, Bixolon, TSC, Honeywell, SATO, Citizen, HP/Canon laser | **Windows Driver** (Win32 GDI) · optional **ZPL Direct** or **TSPL Direct** (`RAW`) | Carrier-native 4 × 6 PNG labels printed at exact physical dimensions. |

Virtual queues (**Microsoft Print to PDF**, **OneNote**, **XPS**, **Fax**) and **Generic / Text Only** drivers are blocked from direct label printing so postage is never routed to an unsafe text-only or virtual queue.

---

## Supported Receipt Printers & Cash Drawers (`80 mm` & `58 mm`)

Open **More ▾ → Printers & Cash Drawer** to assign your receipt printer and cash drawer. ToughShip auto-detects the vendor protocol and roll width, with manual overrides available anytime:

| Brand & Models | Auto-Detected Receipt Mode | Roll Width | Cash Drawer Kick Signal |
| --- | --- | --- | --- |
| **Epson** TM-T88 (V/VI/VII), TM-T20 (II/III), TM-m30 (II/III), TM-m50, TM-U220, TM-H6000, TM-L90, TM-L100 | **ESC/POS** (`RAW`) | `80 mm` (42 col) | `ESC p` (`1B 70 [00\|01] 19 FA`) — Pin 2 / Pin 5 |
| **Epson** TM-m10, TM-P20 | **ESC/POS** (`RAW`) | `58 mm` (32 col) | `ESC p` (`1B 70 [00\|01] 19 FA`) |
| **Star Micronics** TSP100 / TSP143 / TSP143III (**futurePRNT**) | **Star Graphic Mode** (`RAW` raster) | `80 mm` (576 px) | `ESC * r D` with receipt; `BEL` (`0x07`) / `SUB` (`0x1A`) standalone (zero paper feed) |
| **Star Micronics** TSP143IV, TSP650II, TSP700II, TSP800II, mC-Print3, mC-Label3, SP700 | **Star Line / StarPRNT** (`RAW`) | `80 mm` (42 col) | `BEL` (`0x07` Pin 2) / `SUB` (`0x1A` Pin 5) |
| **Star Micronics** mC-Print2, mC-Label2, **mPOP**, SM-L200 | **Star Line / StarPRNT** (`RAW`) | `58 mm` (32 col) | `BEL` (`0x07` — opens integrated mPOP drawer or Pin 2) / `SUB` (`0x1A`) |
| **Star Micronics** BSC10 (or Star printers in ESC/POS emulation) | **ESC/POS** (`RAW`) | `80 mm` | `ESC p` (`1B 70 [00\|01] 19 FA`) |
| **Bixolon, Citizen, Posiflex, SNBC, MUNBYN, Rongta, Xprinter** | **ESC/POS** (`RAW`) | `80 mm` / `58 mm` | `ESC p` (`1B 70 [00\|01] 19 FA`) |
| **Any Windows Printer (Universal Fallback)** | **Windows Driver (GDI)** | `80 mm` / `58 mm` | Sends vendor RAW kick if attached |

---

## Connect and Test Your Label Printer

1. Connect the printer via **USB** or **LAN** and install the manufacturer's official Windows driver (**Zebra Setup Utilities ZPL driver**, **Star Windows Software**, **Epson APD / ColorWorks Windows driver**, or **Rollo / DYMO / Brother** driver).
2. In **Store settings → Shipping → Automatic label printing**, click **Refresh printer list** and select your installed Windows queue.
   - ToughShip displays each queue's vendor, print mode (`ZPL Direct` or `Windows Driver`), resolution (`203` or `300 DPI`), and port.
   - For **ZPL** queues, an unknown or conflicting resolution is blocked; choose the matching `203` or `300 DPI` ZPL driver rather than guessing.
   - Bluetooth printers work whenever Windows exposes an installed, working printer queue (BLE visibility alone is not print connectivity).
3. Load and calibrate **4 × 6 inch** stock (or confirm your sticker roll size for retail tags). Save setup and click **Print one test label (no postage)**.
4. Check the physical output: complete border, readable text, exact size, correct orientation, and no clipping or drift. Confirm the test only after inspecting the physical label at the printer.

---

## Carrier Label Formats & Gates

- **ZPL queues** (Zebra, Epson ColorWorks ZPL, ZPL-emulation thermal printers):
  - **FedEx:** original 4 × 6 ZPL at `203` or `300` DPI.
  - **UPS:** `203` DPI native ZPL or `300` DPI lossless raster ZPL (see [UPS-300-DPI.md](UPS-300-DPI.md)).
  - **USPS:** `ZPL203DPI` or `ZPL300DPI` for 4 × 6 stock (plus verified PNG→ZPL raster for untracked First-Class postage).
  - **DHL Express:** compact `A6` (`105 × 148 mm`) template; requires explicit manager physical-fit validation before enabling.
- **Non-ZPL queues** (Star TSP800II / mC-Label3, Epson ColorWorks / TM-L90 / TM-L100, Rollo, DYMO 4XL/5XL, Brother QL/TD, MUNBYN, Windows Driver):
  - ToughShip automatically requests **carrier-native 4 × 6 PNG** labels (EasyPost, FedEx, USPS, and UPS lossless GIF→PNG) so carrier barcodes are generated directly by the carrier and printed 1:1 with `NearestNeighbor` pixel precision (no smoothing or barcode blur).
  - Internal ToughShip labels (test labels, handling labels, retail barcode stickers, price tags, shelf labels, Label Designer, and imported PDF/PNG/JPEG labels) render losslessly to exact-DPI monochrome bitmaps for Windows GDI, Star Raster, ESC/POS Raster, or TSPL2.

See [FedEx/UPS shipping notes](fedex-ups-shipping.md) and [DHL/USPS shipping notes](dhl-usps-shipping.md) for adapter details.

---

## Paid Order, Spooling & Reprint Safety

- Postage purchase requires a verified, unrefunded register payment and saves the original carrier label to encrypted local storage (`%LOCALAPPDATA%\ShipSimple\shipments`) **before** spooling to Windows.
- **Native Win32 Spooling:** RAW jobs (`ZPL`, `ESC/POS`, `Star Line`, `Star Graphic`, `Star Raster`, `TSPL`) use `winspool.drv` (`OpenPrinterW`, `StartDocPrinterW` `"RAW"`, `WritePrinter`). Windows Driver jobs (`Windows GDI`) use `gdi32.dll` (`CreateDCW`, `StartDocW`, `Graphics.FromHdc`) with `NearestNeighbor` rendering and return a synchronous Windows Job ID.
- **Queued means accepted by the Windows spooler, not physically printed.** Check the physical label before attaching it to the parcel.
- **If paper does not come out:** Open the saved shipment in **All Shipments** and inspect **Windows Settings → Bluetooth & devices → Printers & scanners → Print queue**. Resolve any paused/offline queue, media sensor/calibration, or ribbon issue first. Use **Reprint** only after confirming the queue — reprinting sends the saved label and **never** purchases postage again.
- A timeout or interrupted spooler response is marked uncertain and is **never** retried automatically.
