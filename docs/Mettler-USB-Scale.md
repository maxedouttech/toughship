# Mettler Toledo USB scale

ShipSimple can read a Mettler Toledo scale that exposes the standard USB HIDPOS weighing collection. Keep the scale in HIDPOS mode and connect its USB-B to USB-A cable directly to the register PC. The store's BCA-222-60U-1101-110 is the intended hardware; its individual report descriptor and physical weight readings still need an on-site check.

Open the Windows counter in Microsoft Edge or Google Chrome. Use **Connect USB scale**, choose the Mettler Toledo scale in the browser window, and allow access. This permission is separate on each register and in each browser profile. When that browser remembers the permission, ShipSimple reconnects without another chooser. A browser policy that blocks USB device access must be changed by the person managing that PC.

The reader uses input reports only. It never changes the scale's mode, zero, calibration or other settings. It identifies the weighing collection and reads its actual report description, including status, units, precision and report IDs. It does not guess a packet length or rely on a particular USB product ID. Pounds, ounces, kilograms, grams and milligrams are understood; other weight units need a supported unit selected on the scale.

Only a fresh, positive, steady reading is available for a package. Movement, zero, over-capacity, under-zero, calibration messages, disconnected cables and incomplete reports stop that reading from being used. A steady reading expires after six seconds without another report. If the scale sends weights only when they change, lift the box and place it back to get a new reading. Follow the counter's box choice before applying a weight, and compare the first real reading with the scale's display.

Each register reads the scale physically connected to that PC. Weight readings do not go through the main store computer, and one register cannot read another register's scale. The reader releases access when the UI stops it, such as when an employee locks the register. If another shipping program has exclusive scale access, close that program and reconnect. Entering the displayed weight remains available.

The software tests use synthetic descriptors and input events, including altered report IDs and bit positions, unit conversions, movement, stale readings, disconnects, permission denial and employee-lock races. They do not prove a real scale's weight accuracy, commercial certification or physical compatibility. No Mettler scale was connected to the development PC during those tests.

Technical sources: [USB-IF HID POS usage tables, weighing devices](https://usb.org/sites/default/files/documents/pos1_02.pdf), [WebHID standard](https://hid.spec.whatwg.org/), [Chrome WebHID guide](https://developer.chrome.com/docs/capabilities/hid), and [Microsoft Edge HID access policy](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-browser-policies/defaultwebhidguardsetting).
