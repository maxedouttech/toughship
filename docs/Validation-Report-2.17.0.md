# ShipSimple 2.17.0 validation report

The final combined suite passed **1639/1639 Node tests** and **160/160 browser assertions**. Browser counts comprise 153 actual app assertions and seven explicitly controlled fault/clipboard/print assertions. Counts describe this release's focused handoff, Register and daily-shipping checks; no earlier release totals are carried forward.

## Employees and unfinished sales

The independent browser journey uses three isolated register identities with the actual app, required employee PINs and canonical API/ledger. It starts a mixed $14.50 sale, locks and switches employees, moves the same cart to the destination register, closes/reopens it and finishes payment there. The receipt records the destination employee's stable ID and name; tracked stock falls from two to one exactly once. The source drawer remains $50.00 and the destination drawer changes from $20.00 to $34.50 after $20.00 cash and $5.50 change. Both unrelated saved drafts remain byte-for-byte unchanged.

The source register cannot edit or pay the moved sale. Two competing destination clicks produce one owner and a visible error at the loser. A dropped move reply reuses the same saved action. Paused connection and expired-session cases preserve stored work. Reopening the paid receipt cannot collect again. No sign-in, lock or switch action starts or ends a time-clock shift.

The 49 app assertions include preserving a single task context through a move, unpaid reopening and paid receipt reopening. Mixed mailbox/invoice sources stay neutral. A caller's original payment callback remains anchored to its original source proof: removing that source and paying an ordinary charge does not falsely confirm the old task. The seven controlled browser assertions comprise four dedicated handoff fault cases and three existing daily clipboard/receipt-print boundaries.

## Actual paired transport and device routing

Six new strict-identity tests exercise real loopback counters, paired pinned TLS transport, the API and local print workers. They cover lost move/payment replies and exact retries, simultaneous claims, unchanged item/tax/discount totals, stale source refusal, stock once and correct payment employee/register. A real ReturnCharges workflow keeps the original receiver A and the original return-to-cart link while B moves and pays the same fee cart. Only B's cash drawer changes.

Prepared shipping moves require an unexpired price and the destination's printer approval. The tests reject an unapproved destination Zebra and an expired quote without changing the cart, shipment or money. Original and reviewed-copy label tasks go only to the destination's simulated queue. Lost worker acknowledgments do not spool twice; uncertain output keeps the explicit queue-review requirement. A separate native-boundary component test independently checks destination routing and a lost acknowledgment.

The browser fixture's station identities and business-source resolver are controlled fixtures; that browser cohort does not claim real pairing or a full mailbox interface journey. Pairing/TLS and the real ReturnCharges linkage are tested separately in the Node suite. Every printer uses an invented queue and mocked native acceptance. No real label, printer, drawer or store Wi-Fi operation is certified by these tests.

## Register usability

The Register shows the current employee, register and recorded drawer-shift status. Cart quantities, tax, total and payment stay together. A canonical Sale total remains in the header after scrolling at 1366px desktop and 320px large text. Paid receipts label it Paid total; unrelated list/report/settings modes hide it. Twelve width/theme/text-size combinations pass checks for overflow, accessible labels and visible text contrast. The empty-catalog message spans its panel and points to Items & stock. Rare tools remain secondary; existing action IDs and financial handlers are retained.

The old resume path restored shipping context but missed mailbox/invoice context. The final helper reconstructs only a matching canonical single-source context on resume, cart reopening and receipt reopening. Payment callbacks keep a separate frozen copy of their original verification options. Inferred display context cannot bypass source-payment checks or invent a callback.

The existing daily cohort retains all 107 assertions: shipping 45, Register 37 and layout 25. That is 104 actual app assertions plus three controlled browser boundaries. All five paid receipts identify the signed-in sample employee. Shipping, manual checkout, payment recovery and the unrelated saved sale pass without changing their assertions or navigation flow.

Evidence: output/final-2.17.0-node-tests-bundled.log, output/release-2.17.0-counts.json, output/playwright/register217-final-summary.json, output/playwright/release-2.17.0-daily-summary.json and output/final-2.17.0-daily-browser.log. The independent handoff cohort captures 387 production source hashes; the daily cohort captures 296. Each matches before, after and the release source. All owned fixture processes, browser sessions and ports are closed after testing.

## Windows package and preservation

The independent archive audit checks 622 production files plus the checksum manifest, exact source bytes, safe unique Windows paths, absence of private/development files, required modules and the signed OpenJS Node v24.22.1 runtime. The actual extracted runtime runs 76 memory-only assertions, and 343 tests import the extracted production modules and remapped synthetic helpers. Results are recorded in output/windows-package-2.17.0-independent-audit.json, output/windows-package-2.17.0-memory-smoke.json and output/windows-package-2.17.0-station-tests.json.

The updater preserves the old release and current protected records. It compares all protected bytes and fresh public register/employee/drawer metadata before and after restart. It does not bypass employee PINs to read private carts or reset the drawer. New work, purchase/recovery holds or an active shared-store hub stop the automatic local update. Its result is output/installed-2.17.0-parity.json. Final health, source/installed parity, a clean source commit and private publication are recorded only after success in output/release-2.17.0-final.json.

## Limits

No live carrier account, real customer payment, customer email, physical printer, Windows firewall change or real two-PC store network is used during QA. The current hardware and each real PC/network still need the store's acceptance. The tests establish the software's behavior with isolated records and controlled boundaries, not a timed first-time-user study.
