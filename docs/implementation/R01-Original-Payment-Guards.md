# Stage A original payment guards

This isolated follow-up starts at `0f3461187fefdaca0a7c13b1a7d79ef48e9f04df` on branch `work/original-payment-stagea240`. It keeps current v3 financial records, UUIDs, request digests, receipt numbers, prices and tax snapshots. It activates no cold format, pruning, larger capacity or changed canonical monetary writer format.

## Original source and final approval

`financial-payment-guards.mjs` reads one exact original sale, its exact fulfillment and only relevant refunds through the existing immutable financial reader. Shipment proofs use the canonical pure evaluator extracted without behavioral changes from `register.mjs`. Manual continuation uses the same original station, frozen group, packing and binding evaluator; legacy recipe lookup compares original normalized shipment and saved group fields, without a current catalog or tax-price recomputation. The helper retains no whole financial projection and makes no `.read()` or synchronous verification fallback. Proof/group bytes and batch result bytes are bounded at 2 MiB; recipe search retains at most the first candidate and ambiguity counts.

Guard callbacks are non-enumerable local capabilities, not persisted approval fields. They check the captured original financial head and access synchronously. An async/false final check fails closed. A change anywhere in that financial head invalidates the prepared guard; it is never silently rebased during an effect. This can require fresh review even if another register changed an unrelated record.

`payment-access-context.mjs` captures the original employee/PIN generation and logical/physical station synchronously in the outer main API wrapper before lazy services or body reads. Owner-only actions additionally retain their original owner lease/credential epoch. Request-local AsyncLocalStorage carries that check into the internal ledger callbacks; neither caller JSON nor a mutable global employee supplies authority. New guarded effect preparation without a request scope requires an explicit trusted internal authorization callback. Background reconciliation has no implicit owner/disabled fallback. Read-only helpers remain separate from effect approval.

The default ledger now prepares asynchronous original proofs for label purchase/printing, manual continuation/completion, service sources, forwarding and closeout. Own payment reservations intentionally advance the financial head. Purchase and manual continuation therefore reacquire the exact original proof after reservation and compare the same original identifiers/paid binding before proceeding. Purchase performs its final synchronous source/config/quote check after adapter and continuity awaits and immediately before calling the provider.

Forwarding asynchronously prepares its exact storage/rental charge list on the same immutable reader as its original paid shipment. The final custody check compares precisely that prepared list and the source/head/access; it does not invoke an async reader as if it were synchronous. Pre-effect shipment creation and mail custody commits carry optional original-proof checks into the existing native continuity rename callback, so a record-lock wait cannot bypass the final approval. Native callback changes affect no persisted schema.

## Outcome preservation and disclosure

Live-access checks apply before a new effect, not to persistence of an already accepted provider or native result. Original purchased labels, closeout provider IDs/PDFs and per-box Windows queue IDs are saved under their original IDs even if the employee changes after acceptance. A final request-scope check prevents the old reply from disclosing those private details to the replacement employee. Unknown results keep their original request/hold and require explicit original-result recovery; no full group is automatically replayed.

A pre-effect source failure after a durable reservation may leave that original reservation/intent in review. It does not release the reservation or imply that it is safe to repeat a purchase. A partially persisted shipment index remains an incomplete original for manager reconciliation rather than a new purchasable quote.

## Root cart-reader integration

Frozen root commit `4abe304dece40abe25b71fd57a30464d14ad9cda` is separately applied as `085f26e`. It bounds fast-checkout open-cart discovery and return-fee original cart/sale/refund status. Review found the exact cart request and expected lines retained, relevant refunds related to the original sale, complete source checks before a new fee metadata commit, and no new monetary writer or source ownership. Options/public-state and canonical write internals remain explicitly outside cold activation.

The main API additionally includes `/api/return-charges` in its synchronous original request capture. It passes a scoped session whose async/synchronous permission checks retain that original employee/PIN/station to both GET and POST handlers. Real HTTP tests hold a GET bounded lookup and a partial POST body, switch A to B, and verify rejection before private disclosure or another fee/cart mutation.

## Verification and remaining work

The associated verification JSON records current tests and hashes. New cases exercise genuine multi-box payments, exact source/refund proof parity, a 50-cent tax / 17-cent partial retail refund, manual collecting-register ownership and own-reservation reacquisition, missing request context, fresh PIN/employee/owner changes, malformed async final checks, actual continuity record-lock waits, actual HTTP carrier/closeout/return-fee requests and zero duplicate effect calls. Provider/native effects are fake and every listener is ephemeral; no real account, device or store is used.

The protected three-register TLS canonical A06 and independent-key normal backup/staged recovery drivers remain available and are rerun with this delta. They verify all original financial maps, receipts, tax pennies, shared inventory, unfinished cart and local drawer/Zebra bindings; they do not commission physical equipment or account access.

Two extra legacy UI shipping runners are known incompatible before reaching purchase. `register219-shipping-usability` expects four sender/recipient input tops within 3 pixels and fails identically on frozen `0f3461`; `register218-shipping` dereferences an absent old field in its line-17 values() list. Its next assertion also expects one employee's private address typing to remain visible after switching employees, contrary to the R12 privacy model. These are recorded failures, not counted as passing guided purchase acceptance; root owns updating those walkthroughs after this freeze.

Open closure: synchronous canonical cart/pay/reserve/result internals, publicState/working views, fast-checkout paid/receipt branches, settlement logic, full-state reset/export and handoff cart checks, service/account confirmation/reconciliation writers that do not yet consume a final source guard, and portable whole-graph validators. Accounting/shipping report closure is owned separately and is not copied from moving work. This group does not claim whole R01 completion or cold activation. Physical store commissioning and whole next-release release gates remain unperformed.
