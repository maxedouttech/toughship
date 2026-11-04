# Report view sign-in consistency

This narrow UI change uses the existing v3 report renderer and API. It does not
activate the financial reader conversion, change storage, permissions or budgets.

A controlled full-app baseline reproduced an earlier accepted movement CSV
creating a Blob after the same supervisor entered a fresh PIN. That CSV included
the original employee name and omitted owner costs. The recipient still had
report permission; this is a stale sign-in consistency issue. No permission-drop
bypass was demonstrated. Movement reports retain employee provenance, and saved
refund reasons can contain customer information, so stale private views are still
cleared deliberately.

The view now captures employee ID and sign-in generation, role/policy/permissions,
station and owner lease. Sign-in or access changes clear report rows, catalog
choices and pending downloads. Staff entry hides the report immediately. Original
async callbacks and their finalizers cannot render or unlock a newer view. A
download checks the live session before creating a Blob. Current authorized
reports and downloads still work with the existing report controls.

The final source-bound Chrome test passes 16 checks, including five controlled
races: fresh same-person PIN, permission drop, another authorized supervisor,
owner lease change, and a newer held request while the older request finishes.
The baseline independently reproduced one stale Blob before the fix. The tests
use actual PIN/API/report flows against a disposable in-memory full-app server,
intercept download clicks and touch no printer, payment provider or live account.
Canonical register, full business state and staff shifts remain byte-identical.
The 41 focused Node checks include displayed item-label matching with original
UTF-8 separators, retired labels and leading-zero barcodes. The original UI
punctuation is preserved; this also guards the text-encoding correction caught
while expanding the separate retail-reader browser fixture.
The owned browser and allocated fixture port are closed afterward. Expected
startup 401/continuity 404 and deliberately aborted fetch resources are separate
from uncaught browser errors; the final flow has no uncaught page errors.

Evidence is in `output/playwright/reports-scope-r01-summary.json` and the separate
baseline summary. Re-run with the packaged Node runtime:

```
node tests/reports-scope-r01-browser-run.mjs
```
