# R08 optional closing-count calculator: source checkpoint

Source child of `fd83e3c6f21d3394e154a8f7ce6281b370b02330`. This is the small entry aid reviewed separately from the canonical custody model. No drawer-control map, live policy, permission, receipt schema or native/API change is included.

## Behavior and static closure

- `dist/cash-denominations-core.mjs` has no imports or effects. It defines 13 frozen USD denominations, accepts blank as zero and bounded whole quantities, sums integer cents up to the existing 100,000,000-cent cash-input limit, and formats an exact two-decimal field value.
- `dist/cash-denominations-ui.mjs` imports only that helper and the existing pure `quote-core.mjs` formatter. It creates one collapsed Bills & coins panel inside the existing closing form. Its quantities stay in those DOM inputs; it has no fetch, storage, clock, request UUID or save action. Bill and coin dollar denominations have distinct labels.
- `dist/register-ui.mjs` adds the panel only for a displayed open drawer. Scope is captured before the till read: original employee/PIN, owner lease/epoch, existing permission policy, physical/logical station and device generations. Current connected form, dialog/view/till, permission and any originally active owner approval must still match before copying. Routine deadline extensions are not a new identity. Busy or pending till work blocks Use; an ended scope retires/clears local quantities. Replacing/closing the form disposes the controller. Existing view/access and run-finalization hooks refresh only this helper.
- Use copies the calculated total into `#register-till-counted`, sends an ordinary input notification and focuses that existing field. The current note and normal manual amount remain under the existing form's control. Quantity Enter never closes the drawer. The original deliberate closing button is still required.
- `dist/register-ui.css` adds only scoped, responsive bill/coin groups using existing theme variables. It adds no font, dependency, remote asset, CSP change or print action.

Static comparison against the parent confirms **`saveTill`, `deliberateForm` and the authoritative closing callback are unchanged**. In particular, pending till UUID/payload/fingerprint/result lookup is not changed or cleared by the calculator. A pending save must be checked with its original attempt; the calculator cannot replace its amount/note. Denomination quantities never enter that legacy close payload or persist across view closure/restart.

## Definitions ready for reviewed execution

`tests/cash-denominations-r08.test.mjs` contains twelve pure checks for table identity/immutability, blank/zero, exact mixed counts, whole-quantity grammar, line/aggregate bounds, noncoercion, sparse/accessor refusal without invoking getters, input immutability and exact round-trip field formatting. Its only application dependencies are the new pure core and existing pure quote core.

`tests/cash-calculator-r08-run.mjs` and `-flow.mjs` reuse the existing reviewed `createMultiRegister233Fixture` lifecycle: genuine loopback TLS and full app, three named registers, memory-only business records and fake devices. The runner must be launched through the inherited central safety wrapper. It records current source/test/managed-QA binding, preserves a separate drawer and unrelated unfinished cart, closes the managed browser/owned ports, and uses a fresh immutable output label (`SHIPSIMPLE_QA_CASH_CALCULATOR_LABEL`). It refuses a label with any prior matching output. The registered outer scope remains retained.

Browser definitions cover manual-count/note preservation; no POST from quantity entry/Use/Enter; only the original deliberate close; malformed/over-limit quantities; same-PIN activity; light/dark/narrow geometry; real employee switching/fresh PIN/owner approval/lock; explicitly labelled controlled public policy/station/device/deadline changes; detached old callbacks; busy and accepted-but-lost closing reply; exact original UUID/payload recovery with one canonical closure; and unchanged sale/other drawer/device queue. Controlled public-view changes are not server-authorization proofs.

## Evidence at the original 91e92d8 source checkpoint

Only parser/static checks have run: six JavaScript files parsed with the exact reviewed Node 24.22.1 binary, SHA-256 `d702daa815eabbff763c7d3808e235cf031cf2ca70211b56847bc72f51e240e5`; authoritative helper/callback source equality and whitespace checks passed. **No pure test, fixture, constructor, browser or new QA provisioning has executed.** No performance/store-hardware result is claimed.

Root review comes before cohorts. Pure tests can use the exact verified borrowed runtime through a fresh central inherited scope. Browser execution belongs on the reviewed combined Next checkpoint after integration, using its existing source-root-local managed QA cache. This branch must not alter the QA toolchain, borrow a foreign managed cache under another label, copy a large browser installation or touch shared Next while its current work is held.

## Authorized focused pure follow-up

Test-only `65d9669` gives the different-employee and fresh-same-person-PIN browser controls distinct labels. On that exact clean source, the literal twelve-test pure entry ran through the central inherited-scope launcher with the reviewed borrowed runtime. Raw output reports **12 tests, 12 pass, 0 fail/cancel/skip**. Complete before/after tracked-byte manifests are identical: 1,185 non-test source files, 1,088 test files and runtime binding.

The external evidence command then failed because its first parser accepted only `#` totals while this Node run emitted `ℹ` totals. Its exit was **1**. All raw logs/manifests were preserved; read-only canonical `#|ℹ` postprocessing reports the original counts. The native child exit code and observed PID list were not durably written before that parser error, and remain **unknown**. A separate process query found zero remaining Node commands belonging to this source checkout. No passing release-wrapper proof is inferred, and no test was rerun just to change reporter formatting.

The registered `shipsimple-test-run-5ZVsTf` root remains retained, with no cleanup attempt or normal-closed marker claim. No application fixture, browser, QA provisioning or business constructor started. Raw artifacts are in this worktree's ignored `output/r08-calculator-pure-65d9669/`; [the focused verification](R08-Calculator-Pure-Verification.json) binds their hashes and explicitly records the evidence limitation. Browser and final full-Node acceptance remain for the combined reviewed Next source.
