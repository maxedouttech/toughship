# Independent release child harness, 2.40.2

The release wrappers intentionally removed `NODE_TEST_CONTEXT` from a caller environment before starting a nested test/browser proof. The central inherited execution path then called `testChildEnvironment`, which deliberately remerged `process.env` and restored that parent Node harness metadata. A nested independent Node run could consequently emit harness protocol rather than the single plain TAP total required by the release verifier. Three release-foundation checks failed at the totals parser in the original full maintenance gate.

`createTestExecution` now accepts `omitNodeTestContext`, a boolean defaulting to false. Nonboolean values reject before allocation. Only after the existing helper validates the original scope, four owned roots and preload does an explicitly independent execution clone its final child environment and remove exactly `NODE_TEST_CONTEXT`. It never changes `process.env`, the scope, path roots or preload. Generic/default child behavior is unchanged. Both controlled release wrapper launch sites explicitly choose the option.

No proof checks are relaxed. Exact source/test/runtime binding, owned fixture cleanup, missing/repeated totals, no-skip rules, immutable output names, browser metadata and failed-run evidence behavior stay in their existing validators. There is no business runtime, account, financial, native storage or signing change. No QA cache was copied and no shared/installed checkout was edited.

## Focused verification

The explicit central-launcher cohort is `tests/release-child-env2402.test.mjs` plus unchanged `tests/release-foundation234.test.mjs`, with no name filtering. It passes **18/18**, zero skips/exit zero, using the exact bundled Node 24.22.1 hash. All 1,751 selected source/test hashes and runtime bytes match before/after.

Five new checks prove why caller omission before environment merge was insufficient; removal of only the one key; preservation of descriptor/nonce/mode/preload/four roots/ordinary environment values; unchanged default and parent behavior; invalid flag, scope/preload/root override refusal; and actual nested plain TAP completion with an original-scope child report. The 13 original release-foundation checks pass unchanged, including real `runNodeValidation` to browser evidence, failed test log/no-proof behavior and protected temporary evidence classification. Their existing synthetic source/temp lifecycle is retained. The new nested synthetic source/report and central registered root are retained; no manual cleanup or rejected-action retry occurred.

The compact verification JSON records the raw log, retained root and full source manifest hashes. This is focused software harness acceptance, not a full release proof or production/hardware acceptance. The prior full maintenance log remains separate and immutable; root must rerun whole gates on its eventual integrated source.
