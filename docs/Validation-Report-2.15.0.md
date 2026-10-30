# ShipSimple 2.15.0 validation report

The final combined suite passed **1606/1606 Node tests** and **474/474 browser assertions**. Browser checks comprise 462 actual app assertions and 12 explicitly controlled browser boundaries. No earlier release counts are carried forward.

Current browser cohorts: illustrated setup 88; returns 134 plus 6 controlled; focused returns entry/correction review 22; shipping/register/layout 104 plus 3 controlled; independent labels/receipts 16 plus 1 controlled; redesigned counter and return charges 67 plus 2 controlled; money fields 31. Setup includes six explicitly injected reply-loss/expiry conditions against the actual app and API. The 12 controlled browser checks concern clipboard, offline signals and receipt printing; they do not establish native device acceptance.

Source hashes remained unchanged during each final cohort and were checked again against the release source. Evidence is in `output/release-2.15.0-counts.json`, `output/validation-2.15.0-software.json`, `output/final-2.15.0-node-tests-bundled.log` and the referenced current browser summaries. The wording review is recorded in `output/wording-money-audit.md` and `output/wording-changes.json`. It is not a timed study with a first-time human operator.

## Return charges and the visible cart

A disposable two-register workflow receives two sample boxes, adds printing, packing work and two saved stock boxes, opens the exact selected cart from the top Register button, pays $13.53 from $20.00 and displays $6.47 change. Stock decreases once at payment. The unrelated $5 Subscription cart stays byte-for-byte unchanged. Reopening the return finds its paid receipt without creating another payment. A delayed cart-preview response cannot redirect the top Register button to the old customer cart.

Nineteen new domain/API/store/backup tests cover integer cents and configured category taxes, unset usual prices, owner-only defaults, stale catalog prices, stable retries after checkpoint loss, concurrent requests, removed/refunded lines, register ownership, recovery holds and portable encrypted restore under a different cipher. Deferred authorization tests stop private reads and writes when access expires during a storage await. Three HTTP tests verify that passive cart previews do not renew staff idle access, while explicitly opening a cart still counts as activity.

Browser safety checks exercise sign-out and late responses, declined/stale pricing, unpaid/paid reopen, stock and payment behavior, cancelled returns and a stale receiving screen after another register cancels its record. Printing that stale screen fetches the canonical return and produces one clearly CANCELLED receipt. Receipt DOM and print state clear after printing.

## Layout, copy and money

The actual top navigation, cart and return-fee controls are checked at wide, standard and narrow sizes, including dark and large-text modes. Both boxes' full weight numbers and lb/oz suffixes remain inside their controls. Clerk mode hides unconfigured technical account setup. Theme changes retain the existing action nodes and workflows.

Thirty-one focused money-field checks and three Node entry tests verify visible dollar prefixes, valid two-decimal blur display and unchanged input identity. Typing is not reformatted mid-entry. Blank, invalid, negative, over-precision and exponent values are left for normal validation. Weight, size, postal code, phone, quantity, percentage and barcode fields retain their own meaning. Dollar presentation does not change saved cents, tax or markup calculations.

The wording pass covers shipping, returns, register, stock, packing, mailboxes, invoices, printing services, time clock, settings, reports and labels. Historical staff payment notes remain distinguished from verified register receipts. Record-storage wording applies to both a standalone PC and a shared store.

## Shipping, labels and regression

The current shipping/register/layout and setup cohorts pass against the final source. Existing returns tests retain all their original assertions, with explicit waits for the canonical receipt read. They cover imported multi-page labels, multi-box receiving, duplicate tracking, interrupted saves, editing, pickup, cancellation, permissions and shared-register routing. No assertion was removed to accommodate the redesign.

The independent zxing-cpp decoder reads both actual rendered sample Code 128 labels at 812 × 1218 pixels for 203 dpi, 4 × 6 output. Browser PDF checks verify every tracking number exactly once in a 20-box receipt on Letter and 4 × 6 paper, repeated store/reference on continuation pages, and cancellation marks. Proof: `output/returns-label-proof-barcode-summary.json` and `output/returns-label-proof-pdf-summary.json`. This is digital raster and PDF validation, not physical scanner or Zebra acceptance.

An earlier full Node run encountered a recovery-directory rename failure. The rollback preserved the original fixture records. The targeted restore case and the final complete run passed without a source change; the earlier failure log is retained in `output/final-2.15.0-node-transient-restore-failure.log`.

## Windows release gates

The independent archive audit verifies 615 production files plus the checksum manifest, exact source-byte parity, safe unique Windows paths, exclusion of private/development records and the signed OpenJS Node v24.22.1 runtime. Extracted-runtime checks and tests import the actual extracted production modules; synthetic helper imports are rebound to that extraction too.

The final archive identity, 76 extracted-runtime checks and 310 extracted-module tests are recorded in `output/windows-package-2.15.0-independent-audit.json`, `output/windows-package-2.15.0-memory-smoke.json` and `output/windows-package-2.15.0-station-tests.json`. The guarded updater verifies idle work again, preserves the previous release and compares protected records and saved carts before and after. Its result is `output/installed-2.15.0-parity.json`. `output/release-2.15.0-final.json` is produced only after local health, installed source parity, a clean source commit and private publication pass.

## Limits

QA uses isolated sample records, simulated printers and memory profiles. No live carrier or retailer account, postage purchase, partner QR redemption, customer email, physical print or real customer payment is used. The guarded installer checks the real store's unchanged records; browser fixtures do not write to them. Physical printers, scanners, card terminals and real multi-PC Wi-Fi operation remain store acceptance checks.
