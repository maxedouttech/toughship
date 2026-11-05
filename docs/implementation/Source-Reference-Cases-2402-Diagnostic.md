# Archived original-reference compatibility diagnostics

This diagnostic was frozen at c4e3838 before the separate production fix. Its source and expected-defect logs remain preserved at that commit; current tests now assert refusal and original-result recovery. See `Selected-Original-Reference-Refusal-2402.md` for the fix.

This packet records expected defects, not acceptance of the existing behavior. Base merge `82b091c68c578fdf958ae9e56a70eaea004bf3d9` combines safety e708773, reviewed streamline 68f6ace and notification-source refusal 56d4a7c. No production code changes are part of this diagnostic commit. Notification message/consent selectors remain outside scope.

## Actual-main outcomes

Eight bounded checks reproduce nine wrong-target read/action outcomes against complete valid compatibility originals. The original upper- and lowercase UUID spellings are separate records in the validated source; the production request selector folds the selected upper reference to the lower original.

| Selected source | Observed outcome |
| --- | --- |
| Invoice detail | Returns the distinct lower invoice. |
| Invoice payment preparation | Creates a pending 50-cent charge for the lower invoice; no payment is recorded. |
| Package detail | Returns the distinct lower package. |
| Owner shelf correction | Changes only the lower package shelf, with the actual signed-in employee audit. |
| Rental detail | Returns the distinct lower rental. |
| Explicitly free rental renewal | Extends the lower rental using the existing zero-cent plan and canonical no-charge record. This does not demonstrate a paid-renewal bypass. |
| Open cart detail | Returns the distinct lower cart. |
| Cart service addition | With matching actual station and revisions, adds the service to the lower open cart. |
| Cart line quantity | Within one valid open cart, changes the lower line instead of the selected upper line. |

Normal unique lowercase invoice/package/rental/cart references continue working. A stale revision, ended employee session and other-register peer each refuse mutation. Original request replays recover their same pending/action result without a second mutation. No payment, postage, physical custody transfer, provider call, email, receipt print or cash-drawer operation is performed.

## Fixture construction and evidence limits

The actual main createApi/createAppServer routes retain their staff PIN, owner lease, CSRF, release, station and existing source/payment checks. Business and shipment use createMemoryStore/createMemoryShipmentStore explicitly. Every supporting register/account/mail/staff/notification factory uses its genuine supported memory mode. Constructor sources were inspected before execution. No native factory receives an unsupported memory option.

Original financial/cart sources begin with canonical memory model operations, then are transformed into a complete compatibility graph before injection. validateRegisterState validates the whole graph; account snapshot and Register link validators and the whole mail snapshot validator run before and after. No partial fake Register state is passed to a validator/writer. Account and mail changes use their ordinary existing memory services/stores.

The cart engine is the actual createRegister model over a deliberately named serialized memory adapter. The adapter forwards original assertWritable checks before/after the canonical mutator and before publication; revalidates the complete v3 state; and refuses any change outside carts. All accepted financial, settings and catalog families therefore remain byte-identical. This is not native journal/reopen/continuity acceptance. Individual cases compare original selected records, unrelated sources and full read-only snapshots, allowing only the explicitly diagnosed memory mutation. The original memory shipment is compared in full, with forbidden fetch/SMTP/printing counters at zero.

The source has no filesystem allocation or deletion. Only the reviewed central launcher creates its private registered execution root; every root is retained. Ephemeral HTTP servers register immediate test-owned shutdown hooks, and the API is closed at that boundary. The main installed store, prior contaminated diagnostic, incident quarantine and all preserved residues are untouched.

Run output, exact source/test/runtime hashes, command and retained roots are in the verification JSON/full ignored evidence. A green diagnostic means the expected defect/control was reproduced. It does not approve the defect or prove physical/hardware/store operation. No timing samples or native backup runs occurred.

## Next authorized maintenance boundary

A separate child may refuse ambiguous selected invoice/package/rental/cart/line originals, for both input spellings, before newly adopting the source. Preserve existing normalization, original records, historical accepted-result/request recovery and all actor/station/revision/payment checks. Do not rewrite IDs, tighten legacy restore validators globally, repair records or change notification message/consent selectors. That production fix requires its own adversarial proof and freeze.
