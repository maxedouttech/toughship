# ShipSimple 2.8.0 validation

The final combined suite passed **1302/1302 Node tests** with the signed bundled Node v24.22.1 runtime. The current release passed **429/429 browser assertions**: 426 against the actual main app and three controlled client checks (two clipboard scenarios and one expired-staff event). All records, funds, carrier replies and printers were synthetic isolated fixtures. No real carrier transaction, payment, customer contact, physical barcode scan or physical print was performed.

| Current browser flow | Assertions |
| --- | ---: |
| Inventory shortcuts, store categories, CSV, product stickers and cashier filters | 67 |
| Shipping entry, 100-choice catalog, branded/manual guards, multiple boxes, cash/recovery, international and Practice | 182 |
| Fast intake/search/pickup plus mailbox, rental, payment/refund, renewal/forwarding and layout regression | 116 |
| Time clock, first setup, PIN, records, recovery, sole/large teams and stale person | 64 |

Exact files and disjoint browser cohorts are listed in output/validation-2.8-software.json. Earlier release totals and overlapping targeted reruns are not added to these totals. The full Node suite includes six new independent staff-context tests, nine independent retail-category tests, ten measured-USPS packaging tests, six catalog tests and six manual packaging/payment tests. Targeted suites overlap that total and are not added again.

## Inventory

The actual main app saved consecutive new items, retaining category only. The next item cleared name, barcode, price, cost and stock. Unknown digit-containing barcode-shaped searches retained exact leading zeros; a barcode hidden by a filter returned to its existing item. Direct stock editing focused quantity and retained price/cost/barcode; concurrent stock changes still refused stale writes. A deliberately lost successful Save & add another response did not advance, duplicate or clear the current item. Canonical saved-label identity checks, dark/larger/narrow layouts and owner-lock wiping passed. The canonical backend was extended with optional stable-ID store categories, guarded atomic category/item writes and an optional eleventh CSV column. Nine independent tests verified old protected journal compatibility without a load-time write, stable IDs and unchanged tax/stock/cost/cart lines on rename, old10/new11-column imports, formula-safe names, exact retries, no orphan groups, stale conflicts and final queued owner checks. New group names appear in the reviewed import. Current UI checks also covered category creation during an unfinished item, add/rename, category-only repeat defaults, Register filters, scanning across a filtered group and ordinary cashier cost privacy. Saved-row barcode stickers use the original guarded4×6 preview and explicit Print; normal tools restore after Back/Escape. A leftover settings modal after inventory unlock was removed.

Observed interaction savings are specific: repeated item entry removes returning to the list, choosing Add and choosing the category again; unknown barcode entry removes retyping/scanning the code; stock quantity opens the existing field directly. No universal time-to-complete claim is made.

## Mailboxes and receiving

Repeat receiving preserved only the current customer's context, carrier and shelf, cleared tracking, required renewed authorization for additional pickup people, and retained duplicate tracking refusal. Change customer and a new ordinary Receive started blank. Known repeat contact details collapsed while tracking, carrier, shelf and Save fit1366 by768. Search retained typed focus and ignored a deliberately delayed old result. Exactly one authorized pickup person was preselected, while identity, signature and custody confirmation remained manual.

The current source also reran mailbox setup/intake/pickup, canonical rental payment with an unrelated $5 draft, lost paid reply, refund review, renewal/forwarding draft protection and long-screen exits. Rental/renewal financial rules were unchanged. No customer messages were sent.

## Shipping

The installed catalog has100 unique official-source choices, including all21 published UPS Store standard sizes and17 FedEx Office standard sizes plus specialty and carrier-branded products. Each row retains its source/date/measurement basis. Only explicit outside sizes fill fields; inside/unspecified references clear old dimensions and envelope thickness is never guessed. Selection resets physical carrier approval and clears any obsolete barcode-linked box charge, including a different box with the same dimensions. Ordinary saved stock resets an old branded class. Measured USPS Priority/Express aliases send real dimensions/weight without invented predefined-package names, retain immutable choice proof and enforce exact supported automatic service families at rates/purchase/recovery. Native unsupported paths still refuse before provider calls. The catalog does not enable USPS, grouped USPS API orders or international USPS automatic shipping. Sources and limitations are in Standard-Packaging-Catalog.md.

Manual website prices now hide incompatible carriers, exclude their totals and require the physical packaging review. Canonical selection, imported/helper prices, checkout/payment proof, old draft cash payment and completion/save all refuse wrong-carrier packaging. Mixed brands fit no carrier; changed or stripped paid packaging cannot reuse an earlier receipt. Matching brands and ordinary own boxes retain their prior path. External manual service names remain staff-entered text; the app does not claim to verify a carrier website service from that text.

Named size buttons use the original validated preset selection. A larger catalog retains its full list. Add same-size box copies dimensions only, clears weight/value and focuses actual weight; the20-box limit and re-enabling after removal were checked. Two unequal40/80oz boxes reached the synthetic provider separately. Enter advanced through visible sender/recipient fields including apartments and open optional Company/email, skipped closed optional fields and yielded to explicit saved-address/paste selection. Existing entered details did not trigger premature required-field errors. Measurement changes still invalidated quotes.

Fresh current-source regressions covered manual website/packing/paste flow, cash checkout, lost payment/buy replies, other payment methods, multi-box recovery/layout, international documents and Practice. Clipboard shims and injected access expiry are listed in controlled cohorts. Carrier calls and devices were fake. These results do not verify negotiated live rates or guarantee a15-second blank-address shipment.

## Time clock and identity

Eleven current-main first-setup checks verified Time clock before any staff names, direct owner unlock→staff setup, first person/PIN, no leftover settings window, sole-name choice and no invented shift before explicit Clock in. The actual main app also covered visible name choices, missing name, wrong PIN clearing/refocus, normal clock-in/out and breaks, double click, counter-button status, collapsed/lazy history, Back to counter, Change person, separate open staff shifts and1366 by768/narrow exits. Sole-person selection and large-team selector both focused the correct next field. Another person's history stayed hidden. Existing unfinished shipment input survived opening/closing the clock.

A deliberately lost successful clock-out reply recovered through a status read without another write. A request blocked before reaching the server left the honest old status; the operator's explicit retry reused the original request UUID. A changed shared-session sign-in refused the stale displayed person's action without a time audit mutation, then showed the current name/status.

Independent canonical-memory tests reproduced and now prevent wrong-person and newer-shift clock-outs, recheck identity inside a delayed serialized commit, recover an exact old successful request after a later shift starts, require explicit person/shift context and reject changed-context replays. Older clients missing that context receive an instruction to reload, with no clock mutation. The protocol retains original times, corrections and existing protected staff records. No automatic clock-in/out or payroll logic was added.

## Release and store acceptance

The Windows audit separately checks exact source hashes and production allowlist, safe unique archive paths, manifest completeness, exclusion of tests/private payload, unchanged extension permissions, vendor/license proofs and the signed runtime. Independent ZIP decompression/CRC and extracted-runtime/API smoke are recorded under output. Installation freshly checks idle state, preserves the previous release and a private protected-data snapshot, verifies every saved cart and protected file unchanged, and updates the desktop shortcut only after successful health/parity checks. The approved unpaid $5 Subscription sale remains unpaid and preserved.

Live carrier accounts, real register funds/card hardware, physical scanner readability and Zebra ZD421 printing still need store acceptance. The secondary workspaces were not broadly changed or newly certified by this release.

## Two-register scope

The user confirmed two Windows PCs, each with its own cash drawer and Zebra. The recommended shared-hub design is recorded in Two-Register-Plan.md. Register1 can also be the hub. Authenticated network pairing, per-register tills, remote printer routing and real two-PC acceptance are not implemented or claimed in this release. The runtime remains loopback-only.
