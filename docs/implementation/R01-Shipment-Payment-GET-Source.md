# R01 shipment payment GET: source checkpoint

Application baseline: Next `f528974e25f64d30fb297818544a9c85cafedfa9`. Isolated branch `feature/r01-shipping-payment-reader`; no shared worktree, installed app, version, package, schema, writer, native store or limit changes. This checkpoint contains source and test definitions only. No tests, imports, constructors, app listeners, browser, QA provisioning or native effects were executed.

## Narrow implementation

- `register-api.mjs`: only `GET /api/register/shipping/:shipmentId/payment` captures its original counter read scope before the register-service await. Other route behavior remains unchanged. The selected-job callback receives only that original synchronous access check. The payment helper additionally receives the selected-job checker, avoiding recursive guard callbacks.
- `api.mjs`: one explicit trusted `getShipmentPaymentReadGuard` injection uses the existing shipment store's `getTrackingReadGuard`. Original access is checked before and after lazy store acquisition. Missing capability refuses; it does not fall back to an ordinary row lookup.
- New `shipping-payment-reader.mjs`: requires `financialSnapshot` or an explicitly supplied trusted reader, protocol1 `get/scan/has/checkAccess/checkCurrent`, and present mandatory `sales/refunds/fulfillments` families. No `openFinancialReader` legacy `read()` fallback is used. The production route always uses the register's captured reader.

The source is an already validated complete committed v3 graph, not an arbitrary partial object. Family presence is not a replacement graph/completeness proof. A source that falsely claims completeness and silently omits originals is outside that contract; it must not be commissioned as a future cold adapter. Actual missing capability, family, required sale, invalid returned page, rejected/index-unavailable stream or changed source refuses. An incomplete lookup never becomes ordinary false-unpaid evidence.

The helper retains only the exact fulfillment, exact original sale and relevant group refunds, under the unchanged2MiB proof cap. Refund pages retain the existing500-record/2MiB reader ceiling. Normal lowercase originals use point reads and `where:{saleId}`; an already-original uppercase key uses bounded predicate streaming because existing point/relation methods normalize IDs. No full-map clone or sort, working catalog, tax recomputation, current cost or new metadata/body copy is introduced.

The original `register.shippingPayment`, `paidShipmentEvidenceFromSnapshot`, existing `readShippingPayment` and manual/purchase/source-payment helpers remain unchanged. After exact mandatory originals and the complete relevant refund stream have been established, a **synchronous pure-evaluator-only** compatibility catch preserves old false DTOs for group mismatch, refunds, uppercase originals and unsupported legacy shipment shapes. Reader, source, authorization and budget operations are outside that catch. Original checks run after it, including when it threw.

## Final delivery and errors

The route retains both the original job guard and returned financial check through the outer helper await. Immediately before synchronous JSON delivery it checks original access, selected-job current proof, the same financial reader's access/head and original access again. Empty/no-fulfillment results receive the same checks. Rejected awaits recheck the applicable original scope; no replacement source or newer actor is adopted.

| Condition | Result |
|---|---|
| Authoritative selected job absent | Existing `REGISTER_SHIPMENT_NOT_FOUND`404 |
| Complete original graph has no fulfillment | Exact `{paid:false}` |
| Complete original graph yields a valid legacy evaluator false outcome | Exact `{paid:false,saleId,fulfillmentStatus}` with original spelling |
| Required original/capability/family missing or page malformed | `REGISTER_SHIPPING_PAYMENT_INCOMPLETE`503 |
| Existing reader/index/native/access check fails | Original typed refusal propagates; no false-paid/unpaid DTO |
| Selected proof exceeds unchanged2MiB cap | `REGISTER_SOURCE_PROOF_TOO_LARGE`413 |

The existing tracking-named **read** guard is used, not tracking update/inbox admission. It supplies original record/access proof without imposing provider/tracking-number eligibility. Its existing native file/index and bounded accepted-record semantics remain unchanged. This checkpoint claims no hard allocation confinement against external raced-file growth, pending-write serialization guarantee, new cross-PC transaction boundary or performance result.

This GET allocates no request UUID and posts no sale, refund, purchase, label or printer action. Existing saved IDs, request fingerprints, original receipts, financial hashes and current DTO field order remain the oracle. A refusal keeps the existing caller's lookup-failed review path; it is not replay/absence authority.

## Proposed explicit cohort, awaiting review

| Test entry | Declared cases | Focus |
|---|---:|---|
| `tests/shipping-payment-reader-r01.test.mjs` |19| Genuine canonical cash/check/split multi-box/packing parity; unrelated/relevant refunds and exact cents; all historical statuses; unpaid; validated uppercase/case-peer originals; schema-valid unsupported legacy job; missing families/sale/capability/index/page; proof ceiling; relation use; empty/late/rejected access/head checks |
| `tests/shipping-payment-get-r01.test.mjs` |15| Actual register handler; explicit job capability; original scope before lazy service; employee/freshPIN/policy/station/device/owner changes; deadline extension; selected versus unrelated memory job change; global financial-head change; no-fulfillment final checks |
| `tests/shipping-payment-main-r01.test.mjs` |7| Actual main/server loopback HTTP; current counter-only and intentional disabled-staff mode; actual A-to-B/freshPIN; selected-job change; missing source/capability; genuine404; unchanged accepted UUID and zero effects |

Total **41 definitions, unexecuted**. Counts include parameterized cases, not inner assertions. The common test fixture uses only supported `memory:true` register/staff stores and exported `createMemoryStore/createMemoryShipmentStore`; all constructors remain inside test callbacks/helpers. The HTTP definitions use OS-assigned numeric loopback ports, deny carrier/network/native callbacks, and register shutdown with `t.after` before server startup. They allocate no filesystem fixture or cleanup target. Execution must still use the existing central inherited test-storage launcher after root approval, with current source/test/runtime binding and retained registered run root.

Existing payment-guard regression entries remain independent proposed follow-up oracles; they were not run or silently imported as tests. Native archival/portable independent-key replay and a complete release/browser pass are not claimed by these memory definitions. Those remain later explicit acceptance work if required for integration.

## Static import closure and evidence

New production module imports only existing `register.mjs` (pure original evaluator/error/limit) and `payment-access-context.mjs` (original ALS scope). `register-api.mjs` already imported the register, and main API already imported payment access. There is no new FS/network/SQL/worker/native import, dynamic import, dependency, browser code, CSP change or external service.

All seven changed/new executable files passed **parser-only** `--check` using the verified borrowed bundled Node24.22.1, SHA256 `d702daa815eabbff763c7d3808e235cf031cf2ca70211b56847bc72f51e240e5`, in separate non-login shell calls. `git diff --check` passed. Earlier compound shell attempts returned empty exit1 and are preserved in the tool transcript; they are not passing evidence. No test module was imported or run by parser checks. Source/runtime checks are not test, browser or release acceptance.
