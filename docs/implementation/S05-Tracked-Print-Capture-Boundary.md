# S05 tracked-print initial capture refusal

Source-only child of exact Next `e13e8fb289be95c65a64d494a4afce0a29bb5ecd`. No tests, imports, constructors, application, native runner, provider, printer, QA or fixture execution has occurred for this change. Root review must precede execution. No shared gated worktree is edited.

`refreshOriginal` previously mapped nothing when its awaited `getTrackingReadGuard` rejected. The existing synchronous `assertOriginal` maps `CapturedPrivateReadError` / `SOURCE_SNAPSHOT_CHANGED` / status409, but the initial capture never reaches that callback. Before the first print intent, that expected native refusal could therefore reach main API's generic500 fallback.

The patch catches **only** the `getTrackingReadGuard` await. On rejection it first runs the existing `assertAuthority`, so a newer original employee/PIN/payment/station/printer/recovery refusal takes precedence. Only the exact native name/code/status triple becomes the existing `ShippingError('PRINT_ORIGINAL_SOURCE_CHANGED',...,409)`; every other error is rethrown. The original guard is assigned only after capture succeeds and authority is checked again. No new import or factory family is introduced.

Shared native/accounting proof code, global API taxonomy, untracked postage, print request/recovery protocol and existing exact-request-first behavior are unchanged. In particular, the Windows effect block and its result persistence are byte-identical: an earlier accepted box still makes a later capture failure an uncertain group with retained Windows/queue IDs. No new authorization check is inserted after Windows acceptance or before saving its known outcome. The same contextual `ShippingError` is already handled by the existing automatic-after-purchase wrapper; purchased postage remains saved when its pre-native print setup refuses.

Four unexecuted controls are appended to the existing `tracked-print-original-s05.test.mjs`, reusing its existing explicit dependency-injected fake records, original payment guards and fake printer. No business-storage factory, filesystem, server or native process is added:

1. Exact initial capture rejection gives contextual409 before inventory, intent/update, queue or provider action; original record unchanged.
2. Employee/payment authority changes as capture rejects; fresh original-authority error wins, with no record or effect.
3. Three near-match name/code/status variants retain their exact original code/message/status; none is normalized or saved.
4. First box accepted, next capture rejects; original Windows/queue/destination IDs remain, group is `print_unknown`, money/recipe remain, and the same request's read-only replay never spools again.

These are four Node test declarations, with three variants inside the near-match declaration. Earlier tracked-print coverage remains untouched. Parser/diff checks are source checks only, not acceptance. No production format, permission, canonical writer, cold lifecycle, capacity, device profile or Windows outcome policy is changed.
