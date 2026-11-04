# Original private-output scope review, 2.40 follow-up

This bounded correction withholds a private response when the original employee, PIN generation, permission-policy revision, owner approval (where required), logical register, or physical device context changes while a request waits. Reopen the existing tool to make a fresh authorized request. It does not widen any employee permission or retry a purchase, payment, email or print operation.

## Source-backed scope

The main API captures `staffPrivateReadScope` synchronously before its first lazy service or request-body await for customer imports/exports, mailbox forms/PDFs, carrier billing, customer accounts/statements, notifications, custom-label jobs and the Windows printer list. Counter tools retain their existing counter permissions; only their existing owner actions require the original owner lease/credential epoch. `staffOwnerReadScope` remains a compatible owner-only wrapper. Both capture the trusted staff policy version/revision, including when no employee is present. Promise-valued access sources are consumed and rejected synchronously with an access error; they never count as approval.

Each owned API rechecks that scope after relevant private lazy-source awaits and immediately before its JSON, CSV, PDF-base64 or native-list output. Preview bindings and authorization adapters resolve `privateOutputSessionIdentity` to the original base session, so ordinary preview, commit and exact-request receipt recovery continue across per-request scoped wrappers. There is no global response patch, DTO/schema change, policy grant, financial-format change or new background action.

Known provider/native outcomes remain recorded under their original IDs even if access changes after the effect. Focused tests retain an accepted synthetic email and a queued fake-native custom label while withholding the stale response; exact original-request recovery performs no second send or print. These output checks do not wrap post-effect persistence in a live-access requirement.

## Verification and limits

The isolated branch is based on `877baeb66cefbaa64c8ebadb592fe5925f74eeab`; no installed app, AppData, production port, real account or real device was used. Twelve actual main-HTTP checks plus eight focused source/service checks pass. Main tests use real authentication and schema-validated canonical memory records, dynamically selected loopback ports outside 4173/4174/4175, and held synthetic source/native responses. Other service cases use synthetic contexts and are not described as full HTTP/browser acceptance. The combined 15-file Node cohort passes **183/183**, including existing protected native/backup/source regressions.

Against the untouched base, the original ten main-HTTP checks produced four passes and six failures: missing refusal at the held printer result, fresh-PIN billing output, lazy label handover and three delayed-body cases. Existing billing checks already refused several later holds. Direct-service exploratory reproductions found the seven private families listed above; those are not all main-HTTP baseline reproductions. Two additional main-HTTP fixtures deliberately retained the same PIN generation and owner lease while replacing a schema-valid permission policy twice; both returned private 200 responses before the policy-token correction and now refuse 409. The ordinary policy API already advances employee auth versions; this retained-PIN fixture specifically proves the additional policy-source boundary.

This group adds no browser, real Windows printer, carrier, email-provider or physical-store commissioning claim. Existing synthetic protected backup regressions are not off-device restoration acceptance. Mailbox-ID exports, shipping overview, mail-service/extras and closeout outputs remain a separately scoped follow-up; this document does not claim all private endpoints are closed.

## Integration notes

Preserve the reports sibling's separate first-entry owner guard for `/api/reports`, its scoped `counter.handle` GET/POST fallback and report service/UI changes. Add the seven-family first-entry guard alongside it; never capture either scope after a lazy/body await. Preserve the shared permission-aware scoped-session adapter and base-session preview bindings. No changes to version, progress or release guides belong to this delta.

Exact evidence hashes and the reproducible combined command are in `Private-Output-Original-Scope-240-Verification.json`. Logs are ignored local verification artifacts, not customer data or installable application state.
