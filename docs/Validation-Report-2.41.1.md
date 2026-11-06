# ShipSimple 2.41.1 verification

The completed component checks use execution source `162ff4e45949b5099212a3e78f187d823e631be5`. The full browser matrix finished on 2026-11-06 at 01:02:16 UTC. Only the report and machine-readable verification record were finalized after execution; application code, tests, QA tools and runtime remain unchanged.

## Actual results

- **3,940 Node tests passed**, with zero failures, cancellations or skips. All registered literal test files ran.
- **73 browser suites passed: 3,167 assertions**, comprising 2,423 main assertions and 744 controlled response, privacy and recovery assertions.
- Every component has its original runtime identity and durable native zero-exit record. Qualification verifies those records before accepting the result counts.
- The runtime is the bundled Windows x64 Node 24.22.1, SHA256 `d702daa815eabbff763c7d3808e235cf031cf2ca70211b56847bc72f51e240e5`. Browser checks use the existing pinned managed toolchain.

The UI release checks passed: 3940/3940 Node tests and 3167/3167 browser assertions.

Current evidence is under `output/release2411-candidate3`: `node-proof.json`, `node-completed.json`, `matrix-completed.json`, the 73 browser proofs and their original native records. Earlier failed candidates and focused diagnostics are retained separately and are not reused as passing release evidence.

The [machine-readable component checkpoint](implementation/Software-Verification-2.41.1.json) is a pre-qualification snapshot derived from those exact proofs. The first whole-release verifier attempt stopped because that required record was missing; its native failure and partial outputs remain retained. The unchanged official validator runs against both finalized documents with a fresh `output/release2411-candidate7/software-final.json` output. Whole-release qualification must bind the final document bytes as well as the unchanged executable, test, QA and runtime vectors.

## UI coverage and corrections

The strict whole-app walkthrough passed **194 checks over 186 screen/layout states**, with zero findings and 130 saved screenshots. It covers all six settings groups, 49 settings destinations, daily tools and older owner screens. The main counter is checked at 1366 × 900 light, 1920 × 1080 dark, 1024 × 768 with large text, and 620 × 900 dark with large text. Settings and tool dialogs also receive narrow-screen checks.

Checks include horizontal overflow, clipped button labels, split navigation words, named controls, scrolling regions, reachable Close buttons, and calibrated flat-color contrast samples for headings and primary actions. Gradients are excluded from contrast calculations; intentional scrolling inside tables remains allowed.

Corrections include consistent primary buttons and readable icons, readable older light/dark cards and warnings, saved-theme setup colors, larger disclosure targets, long customer-name wrapping, clearer empty-history and report messages, and working carrier connection help. The packing Add item label no longer duplicates its icon.

Customer history passed **63 checks**, including three long-name profiles at 1366, 900 and 620 pixels, explicit account scope, original receipts and private paging. Pickup scanning passed 27 checks and completed-day report comparison passed 50 checks.

The new dialog lifecycle suite passed **39 checks: 37 main and two controlled genuine-HTTP ordering checks**. It verifies native queued-close events against reopened inventory, staff, pricing, mailbox, label, returns, device, health, search and register views. It checks original-employee recovery of unsaved non-PIN details, cleared PINs, unchanged saved records, retained cash typing on the same unpaid sale, and register setup remaining above its parent modal. A delayed older price-rule response cannot replace the newer editable form.

The original 25-check private retail/staff employee-switching suite also passes. The first full candidate exposed its blank reopened inventory window; that failure was preserved, reproduced with a trusted native close event, fixed and qualified again from the new source. Cleanup now occurs before a fresh view, and an obsolete close event cannot erase the currently open view. Existing permission, request, payment and per-register equipment boundaries remain in place.

## Scope and distribution boundary

Fixtures use synthetic memory or registered disposable protected folders. No real store data, carrier account, payment processor or physical equipment was used. Preservation and owned-resource cleanup checks remain required. Destructive customer removal is not exercised by the visual audit. Guided setup, Practice, populated history, pickup, financial reports and installed backup/recovery screens use their separate dedicated cohorts rather than forced DOM visibility or fabricated service availability.

Windows distribution evidence is recorded separately under `output/release2411-candidate6`: the independent nonpreliminary ZIP audit, exact archive/source parity, the separate 45-check walkthrough of the actual extracted application and its bundled runtime, and official release provenance. The extracted checks are not added to the 3,167 browser total.

Live carrier accounts, card processing, physical scanner/printer/scale checks, actual multi-PC failover and observed novice timing remain separate store acceptance. The application's signing identity remains unconfigured; the OpenJS runtime publisher signature does not sign ShipSimple. The running installed register was not restarted for this software review.
