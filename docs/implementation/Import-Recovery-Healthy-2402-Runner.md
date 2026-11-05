# Fixed healthy import release runner

The source-only runner `tests/import-recovery-healthy2402-run.mjs` has seventeen fixed healthy profiles, with166 expected assertions. Twelve are actual public-app flows; five are explicitly labelled helper/API components with actual main transport and supplied view/restore controls. No environment variable selects, skips or changes a profile. All old expected-defect baselines and the incomplete disabled-staff module control are excluded. The latter remains a documented acceptance limitation.

| Profile | Kind | Expected assertions |
| --- | --- | ---: |
| original-notice | Public app | 16 |
| tuple-different | Public app | 14 |
| tuple-fresh | Public app | 14 |
| tuple-loading | Public app | 16 |
| tuple-newfile | Public app | 8 |
| inventory-normal | Public app | 7 |
| identifier-normal | Public app | 7 |
| identifier-recovery | Public app | 10 |
| identifier-modal | Public app | 7 |
| helper-refresh | Helper/API component | 5 |
| helper-resume | Helper/API component | 5 |
| normal-notice | Public app | 6 |
| completion-protocol | Helper/API component | 17 |
| lost-completion | Public app | 6 |
| stored-file | Public app | 14 |
| post-wait | Helper/API component | 7 |
| ordinary-waiting | Helper/API component | 7 |

Run through the existing inherited central launcher with exact bundled Node24.22.1:

```powershell
$env:SHIPSIMPLE_QA_IMPORT_HEALTHY_LABEL='import-healthy2402-final1'
& ./runtime/node.exe scripts/test-safety/launch.mjs tests/import-recovery-healthy2402-run.mjs
```

The optional label changes output names only (1–40 simple letters/numbers/underscore/hyphen). Default label is `import-recovery-healthy2402`. Individual summaries/logs are prefixed with the unique fixed profile index/name. The final summary is `output/playwright/<label>-summary.json`; outputs use exclusive creation and do not overwrite older evidence.

Every profile creates its own inspected explicit memory-business three-TLS fixture, actual staff/owner/session/CSRF/release flows, forbidden/fake outside effects and managed pinned Chromium. The clock case alone uses the previously reviewed trusted fixture business clock; real transport/TLS/runtime/global Date remain unchanged. Each fixture captures source/test/QA identity and unrelated/device controls, closes only its own browser/listeners, and verifies all five ports. Aggregate final probes verify all owned ports again. Failure stops before the next profile. Roots and failure artifacts remain retained. No manual cleanup, scope clearing or rejected-action retry is used.

The aggregate exposes ordinary `browser`, `stats`, `toolchain` and `cleanup` fields and calls the unchanged standard `verifyBrowserSummary` with all current runner/flow/fixture files bound. Observed counts must equal the complete expected profile counts; a partial or diagnostic outcome cannot become release acceptance. The runner is defined but has not yet executed as a consolidated current-source proof. Production code is unchanged by this runner. Root source review precedes execution.

The prior official15-profile152 proof remains immutable for its original `72cd13a` source. The separately reproduced post-saveTask gap and its reviewed narrow fix add two literal healthy component profiles: ended original-view refusal and ordinary unchanged-view autosave acknowledgement. This new17/166 definition has not yet run. Both new flow and standalone runner identities are explicitly required by standard verification, in addition to the full test manifest. No environment mode or diagnostic exclusion chooses these cases. Root/sibling source review precedes one final combined official run; no separate14-assert run is planned.
