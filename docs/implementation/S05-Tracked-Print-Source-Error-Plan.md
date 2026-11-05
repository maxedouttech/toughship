# S05 contextual original-publication refusal: source-only follow-up

Base: frozen tracked-print head `b465de1c8ca5ae32852731a56a10535b9fb7372e`.
The original 147 component and 24 compatibility proofs keep their exact recorded
source identities; they have not been rerun or relabeled for this follow-up.
No module/parser, test, constructor, store, API, provider or device was executed.

The native shipment point-read proof uses `accounting-source-guard.mjs`, which
throws an error with name `CapturedPrivateReadError`, code
`SOURCE_SNAPSHOT_CHANGED`, status 409 when its original publication changes.
Tracked print's direct synchronous `originalGuard.assertCurrent()` could let that
internal error reach the generic API taxonomy as a 500 before print intent.

The proposed change catches **only** that exact name/code/status at that one
tracked-print synchronous callback. It throws existing `ShippingError` with
`PRINT_ORIGINAL_SOURCE_CHANGED`, status 409 and current saved-label guidance.
All other errors are rethrown unchanged. No shared guard, global API whitelist,
native record validation, source selection, authority rule or accepted-native
outcome persistence is altered. Existing strict true/async-proof checks remain.

One explicit fake control is added to the existing dependency-injected entry:
`tests/tracked-print-original-s05.test.mjs`. Its complete-original guard throws
the exact native-shaped error on the initial source assertion. It expects typed
409 refusal, zero inventory enumeration, zero intent/progress writes, zero queue
or native effect, and unchanged original record. It adds no import, business
factory, filesystem, server, provider or native runner path. Existing fake source
change/error controls remain unchanged.

The entry has 23 planned cases (the earlier 22 plus this one). Execution is held
for root review. If authorized, use only reviewed explicit entries through the
central inherited launcher/exact Node24.22.1, explicit TAP and durable native exit
before parsing; bind complete source/test/launcher/runtime before/after and retain
root/logs. No old proof retrofit, manual cleanup or policy bypass/retry. This does
not activate V2, an owner producer, hold release, reconciliation, native schema,
or any other current-use caller.
