# Carrier programs: employee guidance and owner return

This isolated follow-up starts at `f74e9fed91d6359123fd44529c154094165fc33c`. It changes the counter UI, its existing Settings callback and tests. Carrier storage, service authorization, program approval rules, request receipts, public portals, shipping and printer behavior are unchanged.

## Operator behavior

Carrier programs requires an actual signed-in employee. An owner PIN is separate. A missing employee now gets plain choose/add-employee guidance with no busy spinner; the existing staff PIN screen or store setup guide handles that step. The code never changes staff-entry flags, creates an employee identity from an owner PIN, reads carrier history before employee sign-in or saves an approval automatically.

If the employee needs owner access, the existing Settings PIN form opens. An actual keyboard Enter or mouse submit can return directly to the requested Carrier programs screen after successful approval. The return keeps the original employee PIN generation, role/policy, station/device, practice context and store address. The new owner lease is an intentional transition, separate from that original task identity. A rejected PIN attempt is not reusable approval for a later unrelated unlock.

Closing or canceling the PIN screen, opening another workspace, changing employee or PIN, changing policy, or renaming the register cancels the pending return. Successful return removes its own listeners before dismissing the owner dialog. That dismissal is native `dialog.close()` and keeps the freshly approved lease; ordinary Back to counter/Lock/Escape retain their existing lock behavior. No global manager events are suppressed.

## Shared guarded Settings callback

`openManager({isCurrent: () => boolean} = {})` accepts a trusted synchronous caller guard. It checks before its session request, immediately after the reply **before applying state**, and before showing the dialog. A stale caller returns quietly and cannot display an old owner screen, apply its old public session snapshot, or announce an old error over a newer task. Default callers keep their original behavior. `leaveSettingsFor` is unchanged.

The carrier handoff passes its exact pending-task guard into this callback. The replacement-navigation check recognizes actual navigation buttons/search and excludes the unlock form. Matching a general `data-settings-task` ancestor would incorrectly treat the PIN submit as navigation because the Settings dialog itself carries that attribute; the keyboard and mouse tests retain that regression boundary.

## Verification and limits

The focused native cohort contains 28 passing tests, including actual three-register TLS sharing, original request recovery, protected native publication fences, current staff/PIN/owner/policy/station/location checks, capacity and source preservation. The final actual managed-browser cohort contains 63 assertions: all 39 earlier carrier-program assertions remain, plus 24 prerequisite/handoff controls; 21 are controlled cases in the complete count.

The browser fixture uses the original three AES-protected disposable TLS registers. A separately labelled memory-only full-app instance covers first-employee setup; it has no carrier credentials, employees or real hardware. The complete fixture is therefore honestly reported as using protected temporary files (`memoryOnly: false`), with exact root identity and final removal proof. Its seven allocated ports, managed browser/profile and all fixture processes close at the end. No live store, real user profile, port 4173, outside carrier account, Windows printer, card terminal, scale or paid action is used.

Actual controls cover no-current and zero-employee guidance, real setup and sign-in, keyboard/mouse owner approval, wrong PIN, close/Escape, replacement workspace, same-person fresh PIN, a held old owner-PIN response, an actual shared register rename and policy update, and held initial session replies after workspace or employee replacement. The final guard also captures the complete original store-origin value; protected native relocation fences are covered in the 28-test cohort. The browser does not move a real store address or commission live carrier programs.

The proof retains original financial files, unrelated unfinished cart and stock, staff shifts, printer bindings and fake spool count. Earlier carrier review UUIDs and accepted lost-reply recovery remain covered. Physical store operation, live carrier approval, hardware acceptance and performance timing remain separate. Exact source/test hashes and raw evidence paths are recorded in the accompanying verification JSON.
