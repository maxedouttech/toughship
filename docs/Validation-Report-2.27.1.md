# ShipSimple 2.27.1 validation

The UI release checks passed: **2017/2017 Node tests** and **346/346 browser assertions**. Separately, **37/37 backup component checks** passed. No Node failures or skipped tests were recorded. The full suite ran on the bundled signed Windows Node v24.22.1 runtime.

| Application cohort | Assertions |
| --- | ---: |
| Manual carrier-price retention, recheck, multi-box and expiry | 47 |
| Setup saves, Done/Keep/Discard, busy printer guards and visual fixes | 59 |
| Owner deadline renewal, child drafts, discount approval and activity scope | 35 |
| Trusted user activity through the actual UI/API | 8 |
| UPS 300 DPI two-box paid-label workflow | 13 |
| USB scale connection, reconnect, fresh weights and read-only test | 45 |
| All-tools regression walkthrough | 79 |
| Fresh protected Windows first setup | 45 |
| Windows Zebra inventory and resolution selection | 15 |
| **Total** | **346** |

The internal evidence separates 225 main-UI assertions and 121 controlled-client assertions. Controlled cases use synthetic HID reports, Windows queues, carrier images, print jobs, a short expiry, native-confirmation replacement or a simulated clock. Main UI also uses synthetic store records. Neither category establishes live carrier acceptance or physical weighing/printing. The 37 backup checks use the real backup UI, manager security and encrypted temporary disk files, rather than the entire counter shell.

## What was verified

Manual carrier costs, services, rate types and all-box coverage remain visible after address, weight, dimension and box-count changes. A changed shipment cannot use the old selected price until staff explicitly check it again. Same-value edits need no extra action. Service/type edits cannot refresh an expired price. The 44 ordinary checks and 3 controlled-clock checks preserve an unrelated unpaid retail cart and stock exactly. The old installed 2.27.0 frontend independently reproduced the original wipe; those 4 diagnostic assertions are excluded from release totals.

Settings open for 30 minutes without activity. Real typing/clicks renew only current owner settings or owner-approved fields; routine retail sales, returns, time clock and package receiving do not prolong owner authority. Passive session reads do not renew it. A stale reply cannot unlock an expired session, restore a previous employee, or extend a later owner approval. Child-tool inputs survive the old deadline without rebuilding the form, and explicit lock still clears protected drafts. An additional four-check diagnostic confirmed ordinary unpaid cash/one-time-charge entries already survive real owner expiry; no product change or extra release count was needed.

Successful register/tax, markup, shipping setup and verified backup/printer tasks return through their original Close actions. Persistent Done controls retain busy and unsaved-change protections. A held synthetic printer test cannot be exited through Done, header Back or Escape. Optional multi-item tasks can return without claiming unperformed tests passed.

Postage prices keep an opaque heading outside the scrolling body. Hit-testing confirms rows cannot appear in the old top gap. Reports uses a real icon/title/description grid and whole-word labels. Normal/large text, light/dark themes and 1366/1920/620/320 px layouts are checked.

Scale tests exercise a delayed browser selection, immediate connection status, automatic reopening of one already-approved scale without the old preference, explicit Disconnect across reload, moving/zero/overload/stale reports, employee lock/switch, separate boxes and a read-only Test scale screen. The equipment menu opens that same screen. Only a fresh steady reading enables the human comparison; it records a local check date and never fills shipment weights. No actual Mettler scale is attached to the development PC, so the individual BCA report/weight still requires a store test. Connection details can be copied without customer data, PINs, serial number or raw weight values.

UPS 300 uses checked carrier GIF/PNG originals and native 1200 × 1800 print graphics on 4 × 6 stock. The controlled full UI verifies two boxes, one 20%markup, a saved cash receipt before buy, one purchase and two distinct labels. Existing 203 behavior, checksummed originals, reprints, disk reopening and authenticated backup-tamper rejection are covered. Independent ZXing-C++ reads the same synthetic Code 128 from both source images and both derived bitmaps. These four digital readbacks are not extra browser assertions or physical barcode acceptance. Unexpected shapes/ink in an optional tail hold recovery rather than crop carrier content or buy replacement postage. See UPS-300-DPI.md for supported formats and primary references.

## Release safeguards and remaining acceptance

Final source maps stay unchanged during acceptance. Machine-readable evidence independently compares all packaged production files, hashes, safe paths, licenses, normalized Windows batch files and the signed runtime. The exact extracted ZIP repeats fresh first setup; this rerun is not counted twice. Guarded installation compares encrypted store bytes, saved carts, drawer state and network/backup controls, retains the previous release and keeps a private recovery snapshot. Exact archive identity, installed parity and upload readback are recorded in release evidence under output, excluded from the customer ZIP.

The existing Drive file and short link are updated in place without changing sharing. Real BCA readings, Zebra label size/scan quality, receipt/scanner/drawer operation and live account rates/purchases/voids still need supervised store acceptance. Only supported checked UPS images are converted; old 203 ZPL originals still require their original resolution. Card-terminal/provider integration and real email delivery retain their existing limits. No live carrier purchase, actual customer sale, external email or physical print was performed by this release QA.
