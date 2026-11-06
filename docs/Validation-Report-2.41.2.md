# ShipSimple 2.41.2 verification

Verification is in progress. No passing 2.41.1 result is reused as a current 2.41.2 result.

The original signed-out recovery failure is retained under `output/release2412-pin/phases/baseline`. Its original native identity was observed live and its native exit was 1. The actual recovery view was invisible during its initial status lookup. Its modal blocked the screen beneath it. The first corrected candidate exposed a second matching visibility rule; that original native failure is also retained under `phases/recovery`. The isolated browser, financial, hardware, unrelated-cart and owned-listener cleanup checks passed for both diagnostics; failed runs are not software qualification.

The fix keeps only the explicitly marked public recovery view above employee sign-in. It makes the initial status GET visible and cancellable, limits its wait, rejects stale replies, and offers retry after failure. Existing credential mutation and private-route protections remain in place.

Fresh validation will cover the focused recovery workflow, existing one-use owner-key recovery, owner PIN typing, employee refresh, native dialog reopening and first launch. The full literal Node suite remains required. Release documentation and the machine-readable checkpoint are finalized only from completed original proofs.

No live store, account, physical device or installed register is used by this verification. The running register is not restarted. The application has no configured signing identity; the bundled runtime signature does not sign ShipSimple.
