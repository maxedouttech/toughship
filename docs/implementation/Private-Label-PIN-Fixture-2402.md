# Private-label fixture personal-PIN bootstrap — 2.40.2

The complete original private-label browser runner passed **21/21** checks (5main,16controlled), with zero findings, on frozen test-only source `34adb31f63f80bb91ff83c31db7b4710fdabde3d`, parent `c4cde029d9b3c2d96865e5cd2f385dab44809c98`. Production/private-response guards, permissions, provider/device boundaries and all original assertion labels are unchanged. This is focused compatibility evidence, not a full-release or physical-store claim.

## The bounded fixture correction

The former `ready()` helper navigated to the app and immediately invoked its direct sign-in API alias, then refreshed. Reported original/diagnostic failures occurred in that sign-in refresh, including a repeated navigation/bootstrap, while the new connected full-session scope checks correctly refused a changed captured client. Those historical failures remain preserved in their maintenance/diagnostic worktrees; this result does not relabel them passing or claim an exact unrecorded interleaving.

The one changed file is `tests/private-label-ui239-browser-flow.mjs`. Its bootstrap now waits for the actual Staff entry controls to initialize. If a person is already signed in, it clicks the real Switch employee button and waits for the visible, idle entry form and enabled controls. It selects the original fixture employee, fills the existing personal PIN field, submits the existing form, waits for that dialog to close, and requires connected state to confirm the requested employee without a sign-in requirement before the existing explicit owner unlock/refresh.

Actual staff-entry submit already awaits its sign-in and refresh before hiding the form. Actual Switch employee legitimately signs out and locks the prior owner; using it between independent bootstrap cases is intentional. The direct `sign(person)` alias used *within* the controlled held-read/upload and fresh-PIN cases is byte-identical to the parent. Those original cases still test an employee/PIN change under the same owner lease; their same-owner assertions passed. No extra sign-out was inserted into them.

Setup preconditions are uncounted and emit phase/booleans only. All21 original labels, actions, held replies, accepted-upload/original-file recovery and late-callback assertions remain. No new timeout, sleep, request retry, raw fallback, forced DOM/security flag, guardian change, product flow or permission was added. A different concurrent public-session-refresh positive case, if needed, remains separate work.

## Fresh complete proof and shutdown

- Literal complete runner: `tests/private-label-ui239-run.mjs`, official `runBrowserValidation`, version2.40.2. Actual21/21:5main+16controlled, zero findings/errors/outside requests.
- All six actual PIN-screen bootstraps recorded expected employee=true, sign-in required=false and entry closed=true before owner unlock. SourceStable, businessPreserved and unrelatedCartPreserved are true; hardware spool list is empty.
- Wrapper PID97064 native exit0 was durably recorded before outer totals were parsed. Original fixture PID87240 exited0; browser/services closed normally.
- Independent query found no listeners at ports62124,62125,62126,62127,62138 and zero owned Node/browser processes after the run and before final documentation freeze.
- Original registered inherited scope `shipsimple-test-run-ktM0ae` and marker remain. Nonce `d7e802ab-ed32-445d-a27e-b9cb3d545180`; bigint device1991382611, inode6755399443862434, birthtimeNs1793862494778238200.

Node24.22.1 SHA-256 is `d702daa815eabbff763c7d3808e235cf031cf2ca70211b56847bc72f51e240e5`. The existing supported source-local pinned managed QA cache was reused unchanged, without copying, an external override, reprovisioning or system Chrome substitution. Each official source/test/runtime/QA and original-scope binding is retained in `output/private-label-pin19133-proof1/labels.proof.json` and its raw summary/logs.

Before/after whole tracked/runtime/protocol manifests are byte-identical, SHA-256 `8846036375fc1bd449763fd42d72904f8c42dbe1e6fdf67b5c6f9d3bb2738c47`. Official proof SHA-256: `d3b1472a1bc5733d17a17f8a47b235d2f07c417b4e455b03b4f2f482577300c2`. Native-exit receipt SHA-256: `83fd049fd4b3710e2daf4201256947583c4e4153861c5a6e58a1ebbe2d07fd35`.

The older101 and30 artifacts are unchanged and retain their own original tested commits (`9a2bc50` and `bed5c88`). Their original result/proof hashes remain `0909f6f745900e8b2ba0bc11a8a00855c2e8c66877c3f3e0d24fc2be6dec284f` and `3209fb73621f7aa1c6792cf3f469736237e699f4cadf98eb187f101c5c6974ec`. They were not rerun or rebound to the21-check source. This results documentation was added only after the new cohort ended.

The existing memory/TLS fixture, synthetic documents, fake providers and fake hardware were retained. There was one fresh run, no failure/refusal, no manual cleanup or cleanup retry, and no installed app/real business-store action. No physical printer, real account/payment/postage, performance, native business storage, restore, failover or full-release acceptance is inferred.
