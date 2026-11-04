# Original private-output scope: tools and setup status

This bounded follow-up is based on `f611ef3e60159a180082fc6011ed6c58315faa4f`. It fixes source-proven delayed private responses in product CSV export, the package board, the carrier-account list, offline-address setup status and the store readiness view. It also preserves the initial counter projection of a mailbox lease while owner access is unlocked during that same read. Reopening the existing tool requests current details under fresh authorization; no new menu or permission is added.

## Capture and delivery

The existing original staff/PIN/policy/owner/station scope is captured before the first lazy/body await for counter utilities and operations, and for the three specific owner status endpoints `/api/providers/easypost/accounts`, `/api/address-database/status` and `/api/readiness`. Local APIs recheck after private source awaits and immediately before successful output. Operations stops before its next shipment source read after scope loss and checks owner access before binary claim-photo headers. Its owner projections retain the initial projection, rather than gaining owner detail from a later unlock.

The three direct main-API outputs check the original scope before delivering their saved result. Address status checks again before starting the next lookup; readiness checks after its source groups and storage-health await. Current permissions and DTOs remain unchanged. Normal counter package-board and handling-label access remain available without owner approval.

Utility previews retain their original nonserialized authorization callback. An unused preview from a previous PIN cannot initiate a print or catalog import. A completed original print attempt can still be recovered by a fresh authorized request without spooling again. A canonical catalog import result is retained before the final response check, so an accepted save followed by PIN loss can recover the same original result without another canonical write. No permission check is added around persistence of a result already returned by a provider or native print queue.

## Initial mailbox projection correction

Peer review of `f611ef3` found a separate projection upgrade: an initially unapproved counter lease read could wait, then gain owner-only document details if the same employee unlocked owner access during that wait. The new actual-main regression reproduced the private Form 1583 reference in that response. The fix preserves `isManager && finalRead(session)` from request entry. The old request remains redacted; an explicit fresh owner request can view its normal owner projection. `lib/mail-services.mjs` remains untouched and its separately owned custody/payment changes are not part of this delta.

## Verification

The 14-case baseline on frozen parent `f611ef3` had **11 missing-refusal failures and three already-safe replacement-owner-lease cases**. It returned private 200 responses after fresh PIN or employee replacement in all five tool/status families; the synthetic carrier-account lookup also adopted a replacement owner lease. Existing utility, address and readiness owner-lease-only cases already refused and are not described as new fixes.

The new tool cohort passes **19 actual main-HTTP checks**. It covers those 14 delayed cases, same-identity retail preview/two-copy print/exact recovery, old-PIN unused-preview refusal, accepted fake-native result recovery with one spool, accepted canonical import recovery with one write, and ordinary counter package-board access. The separate initial mailbox projection regression also passes. The combined 37-file Node cohort passes **436/436**, with exact before/after owned-source and test hashes. It includes all earlier private-output groups and existing operations, package-board, readiness, address setup, EasyPost parsing, native/payment, protected backup and source regressions.

Tests use real app HTTP/authentication on dynamically allocated loopback ports outside 4173/4174/4175, canonical synthetic memory records and fake provider/native callbacks. Readiness uses an owned disposable OS-temp root and a test-local native `statfs` seam; the original builtin is restored and root realpath/device/inode/non-link identity and removal are verified. This does not measure a real store drive. The account-list fixture verifies the intended read-only URL/method and never contacts an account. Fake print evidence is queue acceptance only, not physical output. Original catalog IDs/stock and original accepted result IDs are checked unchanged except for the explicitly reviewed synthetic import.

No production store, installed app, real carrier, hardware, email or payment device was used. No new browser, physical commissioning, all-endpoint closure, writer format, capacity increase or financial cold-state activation is claimed. Exact source/test/log hashes are in `Private-Output-Tools-240-Verification.json`.

## Integration

Apply after `f611ef3` and preserve the preceding original-scope/helper and reports union. Keep the narrow mailbox projection correction, utility original-preview callback and saved-result ordering, operations per-source checks, and direct owner-output checks. The root-owned pure local owner-write entry guard is an adjacent separate API delta; do not combine it into a generic live-authorization wrapper around provider/native outcome persistence. No version, progress or release guide changes belong to this commit.
