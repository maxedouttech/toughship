# Shipping-report fixture close ordering — 2.40.2

The complete original shipping-report browser runner passed **30/30** checks (17main,13controlled) on frozen test-only commit `bed5c885148d1cb7bd79fe931fa1f32600969e1b`, parent `a705c383bb36c6bcf9fb7f913843f4fc7e27c760`. Production source and owner/private-response guards are unchanged. This is a separate focused proof; the earlier101 checks remain bound to their original `9a2bc50` source and are not presented as rerun on this new source.

## Original failure and the test-only change

The original maintenance diagnostic at `output/release2402-candidate3/remaining-browser-49-proof-run.log` stopped after two successful checks: the initial locked report form and normal owner unlock displaying the saved carrier-cost row. It then raised `COUNTER_REPLY_SCOPE_CHANGED` at flow line7 column583, the programmatic `/api/unlock` following `await close()`. The original failed log/summary remain unchanged; their fixture PID82260 exited0 with ports closed and source/business preservation true. That run has no passing proof.

The old helper awaited a Playwright click only. The actual `closeReports` handler waits for `/api/lock` and a full session refresh before closing its dialog. A completed click does not wait for that asynchronous handler, so the fixture could start a new unlock while the prior close changed the connected owner scope. The production full-reply check correctly refused that overlap.

The one changed test file, `tests/shipping-report-private240-browser-flow.mjs`, now waits for the dialog to become hidden after the original click. At the first close/reopen sequence, uncounted setup checks capture the original public employee/PIN generation and require that it remains current, owner access is actually locked, and the dialog is closed before the existing explicit unlock. Diagnostics export only phase/boolean values; the sign-in key stays in a temporary browser closure and is never logged. All30 original labels, inputs, held replies, accepted-save/CSV assertions and intentionally silent fresh-PIN privacy controls remain unchanged. There is no timer delay, action retry, raw API fallback, error suppression, role/policy change or production fix.

## Fresh complete execution and shutdown

- Literal full runner: `tests/shipping-report-private240-run.mjs`, official `runBrowserValidation`, version2.40.2, fresh `output/shipping-report-session19133-proof1/` artifacts.
- Actual30/30:17main+13controlled. SourceStable, businessPreserved and unrelatedCartPreserved are true; hardware spool list is empty.
- Before closing: expected employee=true, sign-in required=false, owner unlocked=true. After closing: expected/same employee=true, same PIN=true, sign-in required=false, owner locked=true, dialog closed=true.
- Native wrapper PID27196 exit0 was durably recorded before outer total parsing; original fixture PID91188 exit0. Browser and all fixture-owned services closed normally.
- Independent listener query found zero at ports52671,52672,52673,52674,52686. Independent executable-path process queries found zero owned Node/browser processes after the run and again before documentation freeze.
- Registered inherited run scope `shipsimple-test-run-jgnTLN` and its marker remain. Nonce `054bb18a-41cc-4647-b6d7-58d7531a619a`; bigint device1991382611, inode11821949024650236, birthtimeNs1793861947881807300.

The exact runtime is Node24.22.1 SHA-256 `d702daa815eabbff763c7d3808e235cf031cf2ca70211b56847bc72f51e240e5`. The already-provisioned supported source-local pinned managed QA cache was reused; it was not copied, redirected, reprovisioned or replaced by system Chrome. The official proof binds unchanged QA/source/test/runtime identities and its original registered scope.

Whole tracked-file/runtime/protocol manifests before and after this run are byte-identical, SHA-256 `ed0fdb5be6bd619dbf7207d7c86f98e88dbc0151ec756e83dd4087751b054b66`. The official proof SHA-256 is `3209fb73621f7aa1c6792cf3f469736237e699f4cadf98eb187f101c5c6974ec`; native-exit receipt SHA-256 is `350cbac5082484d1e43b7a59788f16cc885dfd91b8b2ff80fc7ade704ec70fe9`.

Earlier101 artifacts were preserved: their original manifest remains `d250460cefd88e871300ff5fc57dc25c05a7a27967440598a87d9142a46457e9`, and original convenience result remains `0909f6f745900e8b2ba0bc11a8a00855c2e8c66877c3f3e0d24fc2be6dec284f`. No old proof is rebound to this new source. This results documentation was added only after the30-check cohort ended.

The existing memory/TLS fixture, synthetic data, fake providers and fake device boundaries were preserved. There was one run, no refusal/failure, no manual cleanup, cleanup retry or live business-store access. No physical hardware, live payment/postage/account, performance, native business-storage, portable restore or full-release acceptance is inferred.
