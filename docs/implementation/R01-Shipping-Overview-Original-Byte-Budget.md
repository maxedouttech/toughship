# Shipping overview: complete-original byte budget

This isolated follow-up starts at c87a4eb. It changes only the read-only shipping-history capture and its native/memory adapters. It does not change the validated v3 oracle, notification runtime, financial writers, stored formats, permissions, current installation or source version.

## Problem and resulting behavior

The overview already bounded selected projection bytes and each protected original, but a large set of label-heavy originals could collectively exceed a practical full-source read budget. The shared publication helper does not unconditionally hash every file during each final sweep: it checks identity, then hashes a changed identity. Initial proof creation and original decryption still needed an aggregate complete-original bound.

A capture now reserves at most **128 MiB of unique complete originals**, before any selected protected-file hash or read. Native accounting includes the entire protected envelope, including encrypted label/document bytes that the report projection omits. Memory accounting includes the entire original JSON, including labels/documents, before cloning it. The byte representation differs intentionally because memory has no encrypted envelope; both paths enforce the same bound on their actual complete-original representation.

Reading the same unchanged original again does not consume the unique-original budget twice. Before the final native proof sweep, the capture checks all retained file sizes. Growth that exceeds the aggregate budget refuses the whole report with HTTP413 and the existing shorter-date-range message. Other original-source changes retain their original source-changed refusal. The async reader checks the stat and observed growth, stops at the reserved original length, and preserves the413 instead of wrapping it as a generic storage failure. Missing reserved-create originals retain their existing incomplete-source behavior.

Existing per-file, plaintext, projection, selected-job, financial-page, DTO, fingerprint and CSV limits remain unchanged. The new optional test budget only accepts a smaller positive integer; no request can raise the production limit. No report is truncated and no source is rewritten or pruned.

This is a unique-original capacity bound, not a promise of a single-pass total-I/O limit or faster exports. Original byte/hash and authority checks still run at their required boundaries. No timing or physical-store acceptance is claimed.

## Evidence

- **141/141 focused Node tests**, including seven new exact-boundary/native-memory/repeated-ID/cumulative/growth/final-output cases, plus existing overview oracle, private-output, accounting-native and shipment-store regressions. Source, tests and bundled runtime were bound before and after the run. This was not a fresh whole-tree Node gate.
- **42/42 actual browser checks** on the existing isolated, protected, three-register loopback-TLS fixture:16 main and26 controlled. Six new controls require both JSON and CSV to refuse over-budget complete originals on every register. Existing exact v3 DTO/fingerprint/CSV, employee/fresh-PIN/lease/policy changes, late callback/Blob suppression and novice geometry remain checked.
- The formal browser proof was separately reverified against current source/tests/runtime/QA. Original business/money/stock/unfinished cart/staff/hardware bindings stayed unchanged; no carrier purchase, print, drawer, scale, email or outside action occurred.
- Browser and fixture exited normally, all six owned ports closed and only the registered identity-checked `shipsimple-health-canonical240-overview-AWdjcs` lifecycle removed its own root. No ad hoc cleanup occurred. All eight previously recorded residues remain untouched; `PmgVoT` is preserved and removed `75pAdi` was not recreated.

Exact commands, local immutable proof/log hashes and source hashes are in the accompanying Verification JSON. Independent source review was requested; no peer acceptance is claimed here until a verdict arrives. Parent integration must run its current whole-tree release gates. R01 and cold-storage activation remain separate incomplete work.
