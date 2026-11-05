# Pure manual-only legacy cancellation recipe

This child of `12ad5df` extends only the unactivated pure S05 owner-review model. No central validator, service, API, native store, index, source-hold, backup graph, UI, eligibility or carrier action is activated. Modern source.version1 serialization and the existing39 pure controls are retained.

## Explicit legacy branch

New admission is limited to an existing `voided` EasyPost multi-box job with2–20 complete, unique, ordered original tracking references, explicit matching package count, saved account/environment/fingerprint, job/quote IDs and original cancellation UUID. It must have an absent or valid shorter explicit child-map prefix. Complete but malformed/conflicting maps never fall through. There is no catch of an adapter/provider error to select the manual recipe.

The new `source.version:2`, `recipe:saved_multi_box_group`, `apiCheckSupported:false` contains the original account recipe, `automaticGroupReference`, `originalFirstChildReference`, complete ordered boxes, known unmapped child IDs, full shipment hash, exact original void-object hash and exact saved-reference fingerprint.

`automaticGroupReference` is an actual saved valid `order_*` ID or null. An original `shp_*` anchor is called a saved first-child reference, never a known Order. The first child must be identified by an explicit saved box1 mapping or the old saved remote shipment reference; a flat list is not evidence of its position. Conflicting original group or first-child references refuse.

Per-box IDs come only from unambiguous saved sequence mappings. Other boxes retain null IDs. All known flat-list IDs stay unassigned unless the same ID is already explicitly mapped; their original ordering remains bound, not interpreted as a mapping. Original flat-list duplicates, invalid IDs, conflicting mapped IDs, more than20 unmapped IDs or more distinct known IDs than the saved group refuse. No original child mapping, account, environment, tracking, UUID or historical declaration is repaired.

An absent historical unused/removed-label/account-check declaration remains absent in the original job and is bound by the original void-object hash. Existing boolean declarations and full sequence lists may remain recorded; invalid or conflicting values refuse. An owner review records only a new final support decision, with `evidence.kind:original_account_support` and a final reference for every unresolved box. It does not assert that historical declarations were made or that a refund was granted. Unknown/pending alone, a generic account checkbox and missing references cannot close the case.

Existing independent cancellationChecks cannot be injected into this incomplete legacy recipe. Its providerAllRefunded result remains false, including when the old raw status says voided. It performs no remote lookup, cancellation/refund request or group-proof inference from a child prefix. The current production validator continues to reject every v2 review row.

## Stable retained evidence

The recipe excludes mutable raw status, timestamps and audit-event tails. Only validation/readback of an existing exact legacy receipt can skip new-admission status; therefore the receipt remains readable after a raw status change. A new UUID for a generic purchased job still refuses. Exact accepted UUID recovery precedes new-row capacity/admission and returns the immutable original, while changed input conflicts.

V1/v2 still share32 reviews; new v2 data stays within16KiB per row and128KiB aggregate. The actual native ceiling is neither invented nor raised. No known field or box is dropped to fit. Every valid v2 review permanently blocks label reuse, including after follow-up/status changes; no consumer implementing that future activation is changed here.

The opt-in union still delegates v1 validation to the existing source validator. Before future central activation, a reusable independent pure v1 base must be split to avoid recursive central-validator/union calls. Backup graph/native owner/source publication, UI and all eligibility consumers remain separate unimplemented activation work.

## Fixture and acceptance limits

The new test entry defines NEW synthetic pure partial-prefix/unknown-ID fixtures. They are not presented as a captured real store record or previous S05 runtime proof. The existing S05 pure example with full mappings is identifiable by its automatic-check helper; the actual S05 API/browser fixtures additionally retain full void declarations and remain modern-capable in this owner model. An older pure example missing its voidReview entirely remains a hard stop. A fully mapped record missing historical declarations is outside this new partial-map variant and still refuses owner-model admission. This bounded branch does not invent an anchor for either incomplete example or broaden into arbitrary malformed full maps.

Planned explicit execution selects only `tests/cancellation-owner-model-s05.test.mjs` and `tests/cancellation-owner-legacy-model-s05.test.mjs`. Neither imports another registering suite, business factory, server, provider or device. On source checkpoint `cf80092`, all59 selected pure tests passed with zero failures/skips:39 unchanged modern controls and20 new legacy controls. The central guarded launcher retained root `shipsimple-test-run-qZPXn7`; no manual cleanup was performed. Raw before/after manifests match for831 production-source files, five exact test/launcher files and the bundled runtime. See the adjacent verification JSON for exact source/runtime/log hashes. No native, API, backup, browser, physical, financial or whole-release acceptance is claimed by this pure model.
