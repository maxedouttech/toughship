# Hardware compatibility

Look up the model on the device or its Windows driver. This list identifies ToughShip’s built-in connections and the printer families its software recognizes. Physical fit, print quality, drawer wiring and card-reader pairing still need a test at each counter.

## Shipping labels and merchandise tags

For shipping, use a printer that accepts a full 4 × 6 inch label. Narrow label printers can serve as merchandise tag printers when the selected sticker size fits. Install the manufacturer’s Windows driver and select the local queue in **More → Printers & Cash Drawer**. USB, Ethernet, Wi-Fi or Bluetooth can work when that connection provides a working Windows print queue.

| Manufacturer | Models and families recognized | Print path and limits |
| --- | --- | --- |
| Zebra | ZD220, ZD230, ZD410, ZD411, ZD420, ZD421, ZD500, ZD611, ZD620, ZD621. GK420d/t, GX420d/t, GX430t. ZP450, ZP500, ZP505. LP/TLP2844 and 2844-Z. | For raw ZPL, use a matching 203 or 300 DPI ZPL queue. ZD410, ZD411 and ZD611 are two-inch printers for smaller tags. Some other variants support only EPL. |
| Zebra industrial and mobile | ZT111, ZT220, ZT230, ZT231, ZT410, ZT411, ZT420, ZT421, ZT510, ZT610, ZT620, ZM400, S4M. ZQ320, ZQ510, ZQ520, ZQ521, ZQ610, ZQ620, ZQ630. | Same queue and media checks. Verify the actual printhead width, resolution and printer language before using bought postage. |
| Rollo and DYMO | Rollo X1038, X1040. DYMO LabelWriter 4XL, 5XL, 450 and 550 families. | Use the Windows driver. For a 4 × 6 label, choose a model with a 4-inch paper path. The standard narrow LabelWriter models suit smaller tags. |
| Brother | QL desktop, TD desktop, RJ mobile and PT series. | Use the Windows driver and stock supported by that specific model. Only a four-inch-capable model is a candidate for shipping. |
| Epson and Star Micronics | Epson ColorWorks CW-C and TM-C, LabelWorks LW-PX and LW-Z, TM-L90 and TM-L100. Star mC-Label2/3, TSP700/743, TSP800/847, SM-L300. | Use the driver and match the media. Star mC-Label2/3 and TSP743II are too narrow for 4 × 6. The wider TSP847II takes up to 112 mm paper. [Star media specifications](https://media.starmicronics.com/hubfs/Catalogs%20and%20eBooks/Star%20Product%20Catalog%20-%20Digital.pdf#page=25) |
| Seiko Instruments | MP-B21L and MP-B30L mobile label/receipt printers. | Use a Windows driver for two- or three-inch stock and smaller tags. Select the driver explicitly if Auto selects Star. [Seiko MP-B30L specifications](https://www.sii.co.jp/sps/eg/product/unit/mp-b30l.html) |
| BIXOLON and Citizen | BIXOLON XD3, XD5, SLP and SPP-L. Citizen CL-S and CL-E. | Windows driver. Use ZPL only with a queue and device that explicitly support it. |
| TSC and Printronix | TSC DA210, DA220, TE200, TC200, TDP-247. Printronix label printers. | Start with the Windows driver. TSPL Direct is an option on printers configured for TSPL. |
| Honeywell, Intermec and Datamax | Honeywell PC42d/t, PC43d/t and PM42, plus Intermec and Datamax queues. | Windows driver or a verified ZPL queue. Check emulation, stock and DPI for the actual unit. |
| SATO and MUNBYN | SATO WS4, CT4-LX and CL4NX. MUNBYN ITPP941, ITPP130 and RW402. | Use the Windows driver. Check the printable area and scan the test barcode. |
| Other recognized label-printer brands | JADENS, Nelko, POLONO, Phomemo, Arkscan, iDPRT, HPRT, VEVOR, GoDEX, Argox, NIIMBOT, Logia, Beeprt and 4Barcode. | Driver-based candidates. Recognition alone cannot establish the model’s paper width or its ability to print a carrier label. |

For bought carrier postage, the owner also selects the shipping queue, confirms the separate physical printer test and enables the intended carrier. The general printer test alone does not enable automatic carrier labels. Carrier format also matters. UPS at 300 DPI uses a checked carrier image. Direct FedEx and USPS have 203/300 DPI paths. Direct DHL’s compact A6 format needs its own fit check. EasyPost automatic ZPL for non-UPS carriers requires 203 DPI. Print a label from the intended provider and scan it before using that combination with customers. [Carrier print setup](zebra-printing.md) · [UPS at 300 DPI](UPS-300-DPI.md)

## Receipts, cash drawers and documents

| Device | Models and families recognized | Connection and counter check |
| --- | --- | --- |
| BIXOLON receipts | SRP series, including SRP-350plusV, and SPP-R mobile series. | Use an installed Windows queue. Start with ESC/POS or the Windows driver. Choose the fitted paper width and print a test receipt. |
| Epson receipts | TM-T88, TM-T20, TM-T70, TM-T90, TM-m10, TM-m30, TM-m50, TM-U220, TM-U295, TM-H6000, TM-P20, TM-P80, TM-L90, TM-L100 and BA-T500. | Match the supported ESC/POS or Windows driver mode to the actual printer. TM-U295 is a slip printer and needs individual slips. Set the correct stock for roll and hybrid models. |
| Star Micronics receipts | TSP100/143 futurePRNT, TSP143IV, TSP650/654, TSP700/743, TSP800/847, mC-Print2/3, mC-Label2/3, mPOP, SP700, BSC10, SM-L/S/T families. | ToughShip offers Star Graphic, Star Line/StarPRNT, ESC/POS and Windows Driver. Use the language configured on the printer. Check 58 or 80 mm as appropriate. |
| Seiko Instruments receipts | MP-B20, MP-B21L, MP-B30 and MP-B30L. | Use the manufacturer’s Windows driver. MP-B20 and MP-B21L use 58 mm stock. MP-B30 and MP-B30L use up to 80 mm. Choose Windows Driver explicitly in versions that identify MP-B as Star. |
| Additional receipt queues | Citizen CT-S, MUNBYN ITPP047/P068, Posiflex, SNBC/BTP, Rongta, Xprinter, Zywell, NETUM, Sewoo, Custom VKP/TG/K3 and POS-58/80 queues. | Check the ESC/POS mode or use the Windows driver. Inspect wrapping and the cutter if the device has one. |
| Printer-connected cash drawer | A drawer matched to the receipt printer’s drawer-kick port, cable and voltage. ESC/POS or Star pulse. | Plug the drawer into the printer. Choose **Open Cash Drawer Now** and confirm the correct drawer opens. Direct USB, serial and network drawer controllers have no dedicated ToughShip connector. |
| Office printer | A Windows-installed laser, inkjet or multifunction printer with Letter paper. | Assign the regular paper printer for documents or receipts. A PDF file or virtual queue is useful for reviewing paperwork. A physical shipping-label test requires a physical printer. |

## Scales and barcode scanners

| Device | Supported connection | How to verify |
| --- | --- | --- |
| Mettler Toledo BC series | The store’s BCA-222-60U-1101-110 is the intended model. USB-B to USB-A in HIDPOS weighing mode, with Edge or Chrome on the register PC. | Select **Connect USB scale**, then **Test scale** on the shipping form or **Test USB scale** under equipment. Compare a stable reading with the physical display. The browser’s “Paired” status alone does not confirm weight capture. |
| Other USB postal scales | A USB HIDPOS weighing collection with a readable weight, status, unit and scale factor. | Compare a known weight in **Test USB scale**. For serial, proprietary USB and other unsupported interfaces, staff can type the displayed weight. [Scale setup and units](Mettler-USB-Scale.md) |
| Product, tracking and QR scanners | USB or Bluetooth keyboard-mode scanners that type the decoded value and can send Enter. Choose a 2D imager for QR codes. | Test one actual product and one carrier barcode in the intended field. QR decoding is separate from a retailer’s permission to accept a return. |

## Card terminals

| Payment system | Models recognized by ToughShip | Setup and limits |
| --- | --- | --- |
| Square | Square Terminal in connected-terminal mode. | Pair from the intended register with a Square device code. This integration uses Square’s Terminal API. Square Reader, Stand and Register use other integration paths. [Square pairing](https://developer.squareup.com/docs/terminal-api/pos-integration) |
| Stripe | BBPOS WisePOS E, Stripe Reader S700 and S710. The connector also recognizes Stripe T600 and Verifone M425, P630, UX700 and V660p when Stripe enables the device for the account and location. | Use a registered, online, server-driven reader at the store’s Stripe location. Provider availability varies by country and account. Mobile SDK readers such as M2 and WisePad 3 require a different integration. [Stripe availability](https://docs.stripe.com/terminal/payments/regional) |
| Other payment terminals | Automatic checkout in ToughShip requires one of the Square or Stripe integrations above. | Ask the payment provider to identify the terminal and its integration before buying or reusing a reader. A USB connection or a contactless logo alone does not identify its payment system. |

## Counter PCs, customer screens and backup equipment

| Equipment | Supported setup | What to check |
| --- | --- | --- |
| Register and additional stations | Windows 11 PC running ToughShip, with local printer drivers and Edge or Chrome for USB scale access. Additional registers use the store network. | Set each register’s own printer, drawer, scale and terminal. Sell from the intended register during setup and check where the receipt prints. |
| Customer display | A second Windows monitor in extended-desktop mode. A touch-capable display can accept on-screen input. | Open **Customer Display** and move it to the customer-facing monitor. Confirm a sample delivery address from that screen. |
| Walk-in kiosk | A counter-side browser or a tablet or phone with a browser on the permitted store Wi-Fi. The owner enables phone check-in for LAN devices. | Submit a test check-in, find the matching ticket under **Walk-In Line** and load it into Ship. The cashier still weighs, rates and sells the shipment. |
| Backup and automatic takeover | A separate backup destination accessible to the store PC. Automatic takeover uses three independent Windows PCs on the store network, including the main register, backup register and separate recovery PC. | Restore an encrypted test backup on a spare PC. Rehearse loss of the main PC before relying on automatic takeover. [Backup and takeover guide](Automatic-Store-Backup.md) |
