# Late original import completion changes a newer private view

A bounded actual-main diagnostic confirmed that the original employee's accepted draft-completion reply can replace a different employee's current import editor. This diagnostic is a finding, not a passing acceptance run. No common-helper production change has been made.

On source `aab7bc98945fdac2f4ab2b975b3fe64e72ceb7ac`, the original inventory import was accepted exactly once. The original employee signed in again and explicitly continued the saved private import. The original receipt was found and the hub accepted completion of that exact draft; only its unchanged successful response was held. Before releasing it, employee B signed in, explicitly reopened Items & stock, uploaded a new file and entered a new row name. That exact newer editor state was acknowledged in B's own private draft.

When the old response resumed, B's editor changed from `import-editor` to `list`, the mounted name disappeared, and catalog GETs increased from five to six. The panel also displayed an old continuation's 'Your import is back' status. B's actual employee ID/sign-in key stayed current. B's acknowledged private editor data remained exact in protected-draft storage. There was only one original inventory-import POST and one original draft-completion POST: this finding did not duplicate inventory or change accepted canonical truth.

The source cause spans two ownership boundaries. `createImportDraftSupport.complete()` catches the old client generation error and clears/reset fields belonging to the current helper. The retailer restore callback then unconditionally clears pending state, reloads and signals a change even after its original scope has ended. The enclosing original resume/control callbacks also consult current identity rather than their original version when applying status/finally work. A narrow remedy should fence these old continuations by original version/identity and return from the retailer restore before any current-view mutation. It should preserve known original receipt truth and never replay import or completion. This proposal awaits parent approval.

## Retained proof

The run stopped at the first finding: ten controlled checks passed, then the current-editor preservation assertion failed. The fresh same-person PIN variant was not run. The unchanged inspected fixture uses explicit memory business stores with three actual loopback TLS register runtimes, fake hardware and forbidden outside calls. No browser errors or outside calls occurred. All 1,754 source/test/runtime hashes and QA identities matched; unrelated business/device facts were preserved. Browser and all five listeners closed; a read-only query found no owned Node process. Registered root `C:/Users/maxwa/AppData/Local/Temp/shipsimple-test-run-gAZajq` remains retained. No manual cleanup occurred.

Exact command:

```text
SHIPSIMPLE_QA_RECOVERY_LABEL=import-complete-late2402-diagnostic1 runtime/node.exe scripts/test-safety/launch.mjs tests/import-complete-late2402-run.mjs
```

The diagnostic JSON binds the full source manifest, runtime, raw log, summary and original/new draft UUIDs. The earlier successful notice fix and its immutable baseline/verification evidence remain separate.
