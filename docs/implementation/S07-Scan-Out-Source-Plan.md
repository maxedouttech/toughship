# S07 Carrier pickups: source and definition review

Base: `17f092b8522c5c334dd6861e90169f465149afd3`. Isolated branch `feature/pickup-scan-out-s07`, worktree `pickup-scan-out-s07`. This is future work, outside the current release. No version or release metadata changes.

Initial b491/040 source review used text/Git checks only. The subsequently approved first execution on040 stopped at **39pass/4fail of43**, nativeexit1; its browser25 did not start. That failed source-bound history is retained in `S07-Scan-Out-First-Run-Findings.md`. Corrected test/observation definitions now require a fresh review before any further execution. There is no healthy focused/full release, physical/store-PC/carrier acceptance or performance claim.

## Operator flow

The existing **Carrier pickups → choose carrier → choose whole customer groups → Review pickup** remains the normal counted workflow. Its review adds **Scan each box instead**. There is no new top-level menu or provider action.

The scan view lists the original boxes. Scanner Enter or **Check this box** checks one exact expected label; an explicit input-mode selector distinguishes typing. Duplicate, foreign, unsupported and ambiguous scans do not advance the list. Missing/unsupported original tracking remains visible and the ordinary counted workflow remains available. Imported PDF IDs, pages and print-job IDs are never interpreted as boxes.

Every expected box must be checked. A separate unchecked **The driver collected every box…** checkbox and deliberate **Record carrier pickup** are required. A scan, Enter, autosave, draft resume, printed label or saved carrier report never changes custody. Every acceptance flag remains false.

Saved carrier facts are a separate read-only section on the existing receipt. It reads only supported reports already saved under exact linked original jobs, showing per-box retained/supplied scan coverage. Manual/prepaid groups with no linked supported report say unavailable. No tracker, carrier inquiry, purchase or inferred collection is performed.

## Canonical and source boundaries

`dist/pickup-scan-core.mjs` is directly consumed by UI, API/model validators, R12 format and capacity registry. `lib/pickup-scan.mjs` builds the original source, request fingerprint, result proof and optional historical links. Neither is an unused generic custody engine.

Each new source group binds the exact intake UUID, nullable original job UUID, exact sequence/tracking spelling and a digest of the selected intake's status/activity plus relevant original label facts. Same-clock activity/ABA changes the source. Matching normalizes only documented S02 scan wrappers; the explicitly selected carrier resolves overlapping formats. A tracking key must identify exactly one selected original box.

Scan preview/commit hydrate **only selected** original jobs through `getTrackingReadGuard`, reserving 8MiB before each point read under a 32MiB retained-original budget. They do not enumerate unrelated label bodies. Native guards still enforce their existing record/read limits; this is not a hard allocation guarantee against hostile filesystem races. All operations intakes and current mail custody references remain available for duplicate detection. Current acknowledged mail custody/activity is rechecked before native publication; this does not claim atomic admission against every pending cross-family write or an external writer.

Linked jobs are locked in sorted exact-ID order. Original employee/PIN/public policy, owner-view context when present, logical/physical station and source checks survive awaits and the operations queue. The operations native store now forwards its existing synchronous authorization callback into the continuity final-rename boundary, preserving the original denial after the native lock await. Accepted publication is retained before reply; there is no compensating custody mutation.

The new source helper translates only `CapturedPrivateReadError` + `SOURCE_SNAPSHOT_CHANGED` + status409, after a fresh original access check, into a pickup-specific409. Other read/storage/capability faults remain faults. New scan custody refuses restored/rescue/pending-purchase review holds; exact original receipt recovery remains ahead of those prospective checks.

## One atomic receipt and original retries

The existing atomic `recordPickup` event remains authoritative: one original pickup UUID, every selected complete group and their reverse handover links save together. Optional new fields are `scanSource`, `scanEvidence`, `draftId`. The evidence contains exact intake/sequence, normalized tracking key and scanner/typed method. It contains no approval, PIN, physical-confirmation or carrier-acceptance authority.

`pickupRequestContent` retains the legacy field order/hash when optional fields are absent. New request hashes additionally bind the canonical evidence and original draft UUID. Original request ID lookup and exact payload match occur before prospective selection/status/capacity/draft checks. Existing case-insensitive request-UUID compatibility remains; original IDs and receipts are never rewritten. A changed payload under the same UUID refuses.

Unchanged first limits: 100 complete groups, 500 boxes, 64KiB business body, 1,000 pickup receipts and 8MiB whole operations state. New smaller limits: 48KiB scan evidence, 128KiB carrier-pickup draft. Some otherwise valid500-box selections will hit bytes first and must use fewer complete groups. No limit is raised and no original history is pruned. Capacity rows disclose these limits.

## R12 and interrupted work

`carrier_pickup` is counter-permitted within existing R12 global budgets/epochs/leases. Its strict draft contains source selection, earlier check references, note and optional original request UUID/fingerprint. It cannot contain physical confirmation. Final source-data save ACK precedes pending-tuple save ACK, which precedes the custody POST. The server requires that exact current editing lease/revision and recomputes the complete saved-draft business fingerprint.

An uncertain business reply always checks the original pickup UUID first. It never auto-submits a custody action. An explicit same-request send requires fresh physical checks/confirmation and the unchanged original fingerprint;404 is described as a missing result, not proof of no collection. Recovery/restore holds stop a new action.

Lock, close, switch, same-person fresh PIN or another-register claim never restores physical checks or confirmation. Saved earlier entries are reference data only. The controller captures original view generation/client/model before queued save awaits and rejects stale delivery/finally. Newer typing stays in a per-employee volatile model until acknowledged; multiple unrelated models are kept (20 per window) rather than silently replaced. Unacknowledged notes are available only in that still-open window, with an explicit continuation; no browser storage is used. A recent draft-save404 causes latest original draft/CAS review, not a new business request. A missing interrupted claim reuses its original stable draft ID with revision0, so a racing accepted claim refuses instead of creating an unrelated draft.

Changed original groups show a retained-note review with a clear return/discard path. Explicit reviewed discard cannot proceed while a business request is unresolved. A verified immutable pickup can be shown even if finishing its temporary note fails; the receipt clearly says that note still needs review, and only that exact local completed artifact is removed. Other notes remain untouched. An owner-authorized R12 handover may change the note's current owner; it never changes the original receipt actor.

## Portable/history union

No new file family. `operations/state.protected.json` and `work-drafts/state.protected.json` remain the canonical paths. Optional new scan receipts add exact intake/reverse receipt, original linked job/sequence and retained employee-ID links. Historical label/job eligibility is deliberately not re-applied. Legacy counted receipts acquire no new staff/job/draft requirements and retain their old bytes/hash input. Retired/inactive original employees remain valid. Pruned closed temporary draft absence is allowed; a retained completed note must reference its exact business result.

The existing complete portable validator calls the new optional link validator and R12 completed-result links. Existing continuity replica and independent-key materialization already reuse that portable graph validator. A portable test is defined below; no real spare-PC/promotion or cross-register partition proof is claimed. Older strict software does not understand introduced optional fields; no backward downgrade compatibility is asserted.

## Literal proposed execution closure — definitions only

Proposed new Node entries, no filters and no imported `.test` files:

| Entry | Definitions | Effect boundary |
|---|---:|---|
| `tests/pickup-scan-core-s07.test.mjs` |16| Pure S02/source/evidence/draft/hash arithmetic, no constructors |
| `tests/pickup-scan-model-s07.test.mjs` |13| Explicit memory operations; canonical atomicity, idempotency, actor/station queue, same-clock ABA, legacy hash, R12 result proof, optional links and capacity |
| `tests/pickup-scan-api-s07.test.mjs` |9| Explicit memory business stores; OS-assigned loopback HTTP, trusted fake actor/draft guards; no native provider/printer capability |
| `tests/pickup-scan-native-s07.test.mjs` |4| Explicit owned retained directories, synthetic AES, no DPAPI/ACL; encrypted reopen, held encryption, independent-key operations snapshot and synthetic continuity-lock final actor denial |
| `tests/pickup-scan-portable-s07.test.mjs` |1| Existing protected three-register fixture, actual R12/operations APIs; portable capture/corruption refusals and explicitly owned independent-key replacement restore |

Total43 new Node definitions. The independent-key operations snapshot test alone is not a whole-backup proof; the distinct portable test performs the complete graph/restore path.

The one proposed new browser runner is `tests/pickup-scan-s07-run.mjs`, summary `output/playwright/pickup-scan-s07-summary.json`: **25 planned assertions,13 controlled**. It reuses `createCanonicalHealthFixture` through the new narrow `pickup-scan-s07-fixture.mjs` and `pickup-scan-s07-flow.mjs`. Actual personal PIN controls across three TLS-linked registers; single/lost custody reply; real pending ACK order; another employee privacy; fresh PIN reset; explicit other-register claim/stale old lease; draft request never reaching server with same-window recovery; explicit temporary discard; saved report unavailable; three geometry widths. No force click, timeout increase, sleep or privileged-state simulation.

That fixture is **protected disposable disk, memoryOnly:false**, not memory-only. Parent scope must exist before fixture import/use. Constant `shipsimple-health-canonical240-s07-` uses the already reviewed health-canonical prefix. Existing fixture registers original root identity/evidence, creates explicit Source/Main/Node directories and stops all API/network/control resources. Only its established identity-checked fixture cleanup may remove its own registered business subroot; the central execution root is retained. The native four definitions instead retain their owned nested roots without deletion.

Actual fixture constructors: `createCanonicalHealthFixture` → existing shipping memory fixture; explicit synthetic-AES `createStore`, `createStaffStore`, `createShipmentStore`, `createRegisterStore`, `createStoreNetworkStore`, hub `createStationPrintStore`, `createStoreNetworkRuntime`, actual `createApi` and `createAppServer`. Synthetic ephemeral TLS identity generation is the existing reviewed .NET RSA/X509 export, not certificate trust installation. **Correction:** paired runtime's existing default `createStationPrintAgent` creates its own device-local journal without that AES injection. Those fresh owned `Node{1,2}/Network/print-client/<synthetic TLS fingerprint>/<synthetic device UUID>` journals use Windows CurrentUser DPAPI and private directory ACLs. Root reviewed and approved this bounded existing effect set after the failed run; no shared fixture hook is added to hide it. Fake nativePrinter remains explicit and accepts only setup TEST labels. No application credential/default business directory, provider, trust, firewall, installation, account or physical-printer action is selected. Listener ports are0/OS-assigned, excluding4173/4174/4175/4188; original five observed ports and owned processes require independent closure evidence.

Portable-only additional constructors: explicit source `createContinuitySource`/`createBackupService`, an owner-reviewed target under `S07 Replacement/Data`, a new synthetic key, target `createStore`/`createSecurity`, `stageRestore`/`applyPendingRestore`, then explicit target operations/work-draft reopen. Target owner hash is retained and restore-review hold asserted. No source-store swap, default directory, physical authority promotion or hardware action. Normal fixture stop still owns the complete disposable root; no ad-hoc cleanup is added.

Before execution, root should review source plus static import closure, original fixture lifecycle and literal entry/count list. A reviewed central inherited launcher, exact bundled24.22.1 runtime, fresh immutable outputs, source/test/harness/runtime before/after hashes, original descriptor, native PID/exit recorded before parsing, and owned listener/process closure are required. Stop first refusal/failure; preserve logs/roots and never retry cleanup or bypass a guard. The original package-board/R12/backup regressions and an eventual current union full gate remain separate acceptance work, not implied by these definitions.

## Runner-only source hardening after b491 review

The product source and all43 Node/25 browser assertions remain unchanged. The browser runner now refuses an existing artifact name before any fixture/browser allocation. `SHIPSIMPLE_QA_PICKUP_SCAN_LABEL` may select an explicit fresh label (1–64 letters/digits/underscores/hyphens); the default summary remains `output/playwright/pickup-scan-s07-summary.json`. The official wrapper must use the matching summary path for an override. Logs, bootstrap and summary all use exclusive `wx` writes. No earlier artifact can be overwritten.

A rejected managed `qa.exec` retains its stdout/stderr log and rethrows the original error. An exit0 output containing a CLI `### Error` also fails. The runner requires exactly25 unique assertion labels and13 distinct controlled labels contained in those25, failed0. It attempts normal owned-session close even if the initial open command's result is unknown; a failed close or fixture stop cannot produce a passing summary.

Each of the five original TCP observations records state/reason, Node observer/PID, start/end UTC and expected original fixture role/root/session. Only `ECONNREFUSED` passes; connected, timeout, other socket errors and inadmissible targets remain distinct non-passing observations. No invalid/live port is probed. Expected ownership is explicitly separate from actual listener attribution, which still needs independent OS readback. No cleanup retry, force shutdown or unrelated process action is added.

The additive `validateWorkDraftsLinksReader({operations})` has no current production caller. Current backup/continuity closure uses the existing synchronous portable validator with operations supplied; the future Reader adapter is not an activated cold-storage capability or a missing-current-caller fix.

The040 runner executed only through the failed43-Node phase. The later test-only canonical seed/review-object/observation corrections remain unexecuted. Authoring patch-format errors had no file/test/fixture/native effects; no corrected test or helper parser/module has been invoked.

The corrected portable definition emits safe original descriptor/root/PID/five-port metadata through `t.diagnostic` before its scenario, plus a read-only `Get-NetTCPConnection`/`Win32_Process` snapshot while the fixture is alive. It compares actual OS listener owners with the fixture process, rather than labelling an expected PID as observed. Normal fixture shutdown is followed by one exact five-port TCP observation (onlyECONNREFUSED passes) and OS listener readback. Unknowns fail and remain retained; no app request, kill, repair, broader port scan or cleanup retry is added. This is within the existing one portable test; the planned43/25/13 counts do not change.
