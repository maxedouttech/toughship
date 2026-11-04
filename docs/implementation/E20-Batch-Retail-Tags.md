# E20 — Reviewed retail price-tag batches

Development is isolated in `worktrees/retail-tags-e20`, branch `work/retail-tags-e20`, from frozen E14 `8dfdf7c`. No version/release, production store, live account, physical printer or installed profile is changed by the tests. E14 remains frozen in its original worktree.

## Approved design

Keep Items & stock as the single entry point. Select or scan products, set individual tag copies per product, choose one station-local media profile, preview the full count/prices, then explicitly print. Three products with copies 2/3/1 produce six correctly matched tags. Scanning an approved case code selects its stable product; it never silently turns the case multiplier into a number of price tags.

A bounded protected `retail-tag-batches/state.protected.json` family holds immutable original item ID/name/barcode/price/copy/render snapshots and durable original print command/attempt receipts. Price, name, barcode, selling status, media profile, station and employee are rechecked before the initial queue attempt and at the native guard. A changed merchandise price requires a newly reviewed current-data batch. Original history remains unchanged. No private supplier cost or tax/stock/sale write belongs in this family.

Use the existing retail ZPL renderer and station printer utility operations, one queue job per product with its original copy count. No new native printer opening or raw caller ZPL path. Queue acceptance is only **sent to this register’s Windows queue**, never evidence of physical output or hardware commissioning. Supported label sizes/DPI remain the existing renderer/queue capabilities; a profile remembers the selected retail stock and exact tested station-printer binding. It does not claim that a roll was physically loaded. The operator must check that. A dedicated retail-printer override is outside this initial queue-preserving change.

Sequential printing stops on unknown/failure/pause. Pause takes effect after the current product. The original POST stays within the existing continuity operation through its effects; do not detach a background print loop after completing its authority scope. A browser reload, app restart or restored batch never starts or resumes spooling. An explicit Continue can send only never-attempted lines. Unknown output requires an owner’s original-queue/physical-tag review. Print remaining derives copies from explicitly reported good physical tags against the immutable original plan. Full original reprint is a separate explicit action with a fresh attempt ID. All remaining/reprint operations recheck current merchandise prices/name/code/status and the exact media/station binding; changed sources offer a fresh reviewed batch. Another host cannot redirect an old attempt.

Uncertain nonfinancial tag history may be included in ordinary backups without blocking every store backup. Restore keeps it paused and still requires original source/physical review. Missing original printer evidence is never treated as proof that no tag printed.

Enforced bounds: 8 MiB clear / 12 MiB protected family, at most 100 station profiles, 2,000 batches, 100 lines and 1,000 total tags per batch, at most 100 copies per line, and bounded immutable command/attempt/review receipts. Enforce render and total-byte limits before commit. Keep all historical source and receipt IDs; do not silently prune them to make room. Registry/backup/continuity/rescue validators must recognize the new family together with existing R01/E06 families.

Keep existing owner/catalog source rights; do not grant new cashier permissions. UI callbacks and busy cleanup are employee/view-generation owned, following E14’s privacy fix. Amounts are integer cents and displayed with proper dollar formatting.

## Exact original printer source

Parent approved an optional durable `queueId` inside the existing protected station queue. It is initialized once, serialized and atomically, only through explicit trusted E20 preparation with a final source/owner guard. Ordinary updates cannot rotate/erase it. Legacy optional-absent snapshots and existing job/fingerprint bytes remain unchanged. Logical continuity materialization may explicitly preserve it. A separate origin file is deliberately avoided because an old origin file could survive a lost queue and falsely bless an empty replacement.

New internal station-printer hooks: `initializeOperationBinding({assertCurrent})`, read-only `readOperationBinding()`, and read-only `operationReceipt(operation,{expectedBinding,expectedLabelSha256})`. Binding includes queue ID, station ID, physical device ID and device generation. Current-process protected-file loss/replacement is detected using fresh decrypted readback matching the running queue state. Uninitialized, corrupt, missing or mismatched queue/origin/device/source returns original-source-unavailable without creating files or initializing an origin. A matching-queue absent operation returns `found:false, absenceAuthorizesReplay:false`; it still cannot authorize ambiguous replay. Original receipt reads do not spool, redirect, initialize or mutate a queue.

The hook currently passes nine new synthetic tests plus 27 existing station-printer tests. Cases cover optional-absent legacy data, serialized initialization, untouched prior job/fingerprint content, protected reopen, file loss/replacement, independent replacement, logical continuity materialization without physical redirection, final owner refusal and immutable origin. No physical device was involved.

## Implemented workflow and source protection

Items & stock now has **Print several price tags**. Scan/type to add products, set tag copies, choose a supported size and review. Review saves the exact current media/queue binding and immutable public selling prices/barcodes. The next screen has one loaded-stock/prices check and one Print action. Copy fields and the owner PIN cannot be submitted by scanner-shaped Enter. The screen uses the existing theme, large controls, dollar formatting and a narrow-screen layout.

Saved batches are searched and paged beyond the first 100 originals. Reload/restart opens an original without printing. Sequential Pause/Continue, unknown-result physical count, remaining copies and an explicitly reviewed full-original reprint all preserve prior command/attempt/employee evidence. The all-good original reprint retains a visible loaded-stock check. A changed price/name/barcode/active status/media requires a new current-data batch. Restored history with a missing original queue cannot replay; a new current profile may be explicitly reviewed even if its label size did not change.

The owner-only API captures staff generation, station and owner access before request-body or reference-gate awaits. Source approval is rechecked after protected encryption and at the queue/native boundary. Busy views mask immediately on lock/employee switch; old success/error/finally callbacks cannot repaint or unlock a replacement view. Only opaque batch/request/station IDs are kept in session storage. No supplier costs, tender, stock, tax or catalog writes enter the tag family.

Normal backup, portable validation, staged recovery, continuity and sealed rescue share the bounded exact family allowlist and strict original product/employee links. Unknown nonfinancial tag history is backup-safe but never a print approval. Restored configured target owner credentials stay intact. Original source missing/replaced/uninitialized is unavailable rather than evidence of no print.

## Isolated verification — 2026-11-04

- **148/148 Node checks**, including 31 E20 source/queue/API/access/backup tests plus existing printer, retail label, backup, route, purchasing/E14 and R07 compatibility checks.
- **29/29 actual full-app browser assertions: 17 main and 12 explicitly classified controlled assertions.** Protected disposable AES records, two synthetic station contexts sharing one canonical API, existing ZPL renderer and fake native Windows results. This is not paired TLS or physical-printer evidence.
- Actual delayed-body HTTP tests reject employee A→B and same-person reauthentication under the unchanged owner lease before tag writes. Controlled encrypted-commit price/employee/DPI changes leave the original protected bytes and queue untouched.
- Exact 2/3/1 copies; primary barcode rather than case multiplier; 300 DPI physical dimensions; changed-price refresh; pause/continue; unknown original and 1/3/1 remainder; employee-bound held reply; all-good explicit original reprint; original-source loss/replacement/continuity/reopen; searched history beyond 100; protected backup into a different cipher; configured target credential preservation and explicit new queue/profile review.
- Browser release proof verification passed with exact current app/test hashes, source stability, unrelated sale/stock/cost/settings preservation, browser closed, ports closed, original protected temp identity and independent root removal.

Runner: `tests/retail-tags-e20-run.mjs`; summary: `output/playwright/retail-tags-e20-summary.json`. The owned root prefix is `shipsimple-retail-tags-e20-` beneath the system temporary directory. Screenshots were inspected at desktop and narrow widths. No live carrier/account, paired transport, real Windows queue/printer or production data was used. Zero external requests or uncaught browser errors.

## Integration and store acceptance still required

This is an isolated development proof from frozen E14 `8dfdf7c`, not current-primary release acceptance. Parent must union current R01 lifecycle/backup families, E21 item actions, generic/R07 before-gate guards and all browser-isolation prefixes. No app version or installed store was changed here. Physical Zebra output, readable/scannable barcode, roll placement, real USB/device generation and paired-register transport remain store commissioning tasks. The existing station printer is used; a dedicated retail-printer override is not included.
