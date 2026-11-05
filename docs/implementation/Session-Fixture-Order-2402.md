# Controlled browser fixture session ordering — 2.40.2

Four original complete browser suites passed **101/101** checks on test-only source `9a2bc5066eddea4da35f839600cabddc01dc1db2`, parent `19133c8040be4d8fa4d71288d9c1f7cbe9aff55c`. Production source, request guards, roles, input payloads and fixture storage/provider boundaries are unchanged. This is focused fixture compatibility evidence, not a full-release or physical-store acceptance claim.

## Original failure and correction

The original maintenance candidate3 private-import run stopped after 31 checks. Its last successful check was that another employee could not see the refused contact draft. The next controlled `signInSamePage` invocation failed at the `/api/unlock` await, evaluated column105, with `COUNTER_REPLY_SCOPE_CHANGED`. Its original source/preservation and five-port shutdown evidence remain in the maintenance checkout's `output/release2402-candidate3/browser-17-proof-run.log` and original summary. That failed run is not relabelled passing.

The helper signed in on the server, then immediately requested owner unlock while the connected client could still describe the prior employee. A normal staff-status refresh could update the client during that full-session reply. The actual staff-entry form already refreshes after sign-in. The original failed artifact did not retain both scope tuples, so the exact changed identity field is not claimed as observed.

This test-only correction inserts that missing refresh before owner unlock in the private-import, register-renewal and extra-code return helpers. Each helper requires the connected client to name the requested employee before proceeding; its final refresh confirms the same new PIN generation and explicit owner access. The mail fixture similarly refreshes after its explicit owner lock, confirms the same employee and locked owner state, then performs its existing unlock. Setup preconditions are uncounted. All original assertion labels and the 37/19/17/28 counts are retained.

New session diagnostics contain only phase strings and booleans/null: expected employee matched, sign-in required, owner unlocked and original PIN generation unchanged. No PIN, key, employee identifier/name or private record is added to those diagnostics. Existing raw preconnected setup and deliberately unsynchronized privacy controls remain unchanged. No delay, request retry, raw-transport fallback, guard relaxation, new money operation or production fix was introduced.

## Fresh complete execution

| Literal original runner | Main | Controlled | Total | Wrapper / fixture PID | Recorded ports |
| --- | ---: | ---: | ---: | --- | --- |
| `tests/import-drafts236-run.mjs` | 23 | 14 | 37 | 85172 / 64680 | 55839, 55840, 55841, 55842, 55854 |
| `tests/network-renewal-r05-run.mjs` | 9 | 10 | 19 | 91980 / 54100 | 56047, 56048, 56049, 56050, 56066 |
| `tests/catalog-identifiers-run.mjs` | 17 | 0 | 17 | 12276 / 52816 | 56146, 56147 |
| `tests/mail-source-admission-browser-run.mjs` | 23 | 5 | 28 | 64716 / 96880 | 50074, 50075, 50077, 50078, 50111, 50114 |
| **Total** | **72** | **29** | **101** | | |

The sequential runs used each unchanged original runner through official `runBrowserValidation`, with one fresh registered inherited scope per runner. Each outer native wrapper PID and exit0 were durably written before the orchestration parsed its totals. Original fixture exit0, preservation/source checks, browser closure and listener checks passed. Separate `Get-NetTCPConnection` snapshots found zero listeners at all18 recorded ports, and independent executable-path process queries found zero owned Node/browser processes after each run and again at the end.

The exact local Node24.22.1 SHA-256 is `d702daa815eabbff763c7d3808e235cf031cf2ca70211b56847bc72f51e240e5`. Source-local QA was provisioned through the reviewed central launcher with npm10.9.2, pinned Playwright CLI0.1.23 / Playwright1.65.0-alpha-2026-10-30 and managed Chromium revision1252. No QA cache was hand-copied or redirected, and no system-browser fallback was used. Provisioning PID18596 exited0; its registered root `shipsimple-test-run-jXIZvn` is retained.

Whole tracked-file/runtime/protocol manifests before and after execution are byte-identical: SHA-256 `d250460cefd88e871300ff5fc57dc25c05a7a27967440598a87d9142a46457e9`. Each official browser proof independently binds its runtime, source, tests, QA identity, original scope and raw summary. The following results documentation was added only after that frozen run completed.

## Artifact and isolation boundaries

Original artifacts are under `output/session-fixture-order19133-proof1/` in the isolated `session-fixture-order2402` worktree: four `*.proof.json`, raw summaries/logs, durable `*.pid.json` / `*.native-exit.json`, independent shutdown snapshots, unchanged manifests and the orchestration source. The protocol's convenience `cohort-result.actualCount` is null because PowerShell did not sum ordered-dictionary properties. It is preserved unchanged; the101 above is the explicit sum of the four official37/19/17/28 proofs, bound separately in the verification supplement. No rerun was made for formatting.

All four original registered run roots and markers remain: `shipsimple-test-run-3mlymd`, `-VwUyvs`, `-Hx2bgW`, `-LMU79X`. Import/renewal used existing memory/TLS business fixtures. Identifier/mail used their existing explicitly protected disposable stores; their business subroots were removed only by the already approved fixture lifecycle, while the surrounding registered scopes remain. No manual cleanup, cleanup retry, policy bypass or historical-root mutation was performed.

No physical printer, scale, drawer, live account, real payment/postage, installed application or real business store was exercised. No timing/performance, spare-PC, DPAPI identity, failover, cold-storage or portable financial acceptance is inferred. This focused pass does not supersede unrelated failures in the original broad maintenance/Next gates.
