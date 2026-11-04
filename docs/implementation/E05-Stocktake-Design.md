# E05: guided physical stock counts

This work is isolated from the released store. It does not change the source version, install an update, touch live accounts or operate printers, drawers or scales.

## Staff workflow

Open **More tools → Count stock**. Start a count, optionally hide saved quantities, scan a barcode or find a product, enter its physical quantity in **individual units**, then choose **Save count & scan next**. Scanning selects a product; it never assumes a count or posts stock. Thirty products can be counted in the same workspace. Saved counts are paged in groups of thirty.

**Review counts** shows differences and explicit recount actions. A typed quantity must be saved as a count or explicitly cleared before posting. Owner approval is entered in the same window and keeps the actual employee signed in. The review checkbox starts unchecked. **Post stock counts** is the only action that adjusts inventory.

**Pause & close** preserves acknowledged values. Locking removes count details from the visible page. The original employee can continue the protected count after fresh sign-in, including on another register. Continuing explicitly moves its revision/lease; the previous window cannot overwrite it. The same employee can keep working after an idle lease interval if no intervening claim occurred.

When a save cannot be acknowledged, a plain private editor snapshot stays in the original employee's current page memory. **Continue latest unsaved typing** restores it for review. It contains only item ID, typed quantity and original stock proof; it contains no owner PIN, approval, tender or automatic posting command. It is not claimed to survive closing the browser. Only acknowledged protected data survives restart. Nothing is written to browser localStorage or sessionStorage.

## Stock consistency and original-result recovery

Each line records stable item ID, the original counted quantity, expected stock, counted-by employee, register and time. Its stock proof hashes the existing stock-item fingerprint plus sorted immutable stock-movement IDs. A sale followed by a restocking refund is still a conflict even if stock returns to its earlier quantity. A primary name/barcode/stock-tracking/active/retirement change also requires a recount. Unrelated selling-price or alternate-identifier changes do not invent a physical stock change.

Posting first protects the original business request ID and source fingerprint in the private sidecar. The canonical register transaction rechecks all lines against current stock, then writes audited inventory adjustments and one immutable `stocktakeReceipts` record in the **same** event. Any conflict rejects the entire post. A reviewed no-change count also gets a durable original receipt. The canonical method requires a trusted source callback; JSON fields cannot supply it.

An uncertain response is recovered using its original request note or immutable result. Missing private-save notes allow only an exact retry of that private request. An uncertain inventory post with no saved result returns to deliberate review; it is not automatically submitted. A verified saved posting can finish its private note using the original result. Later edits, restart and portable restore do not reapply its stock delta.

Posted session rows compact to a summary bound to the exact permanent receipt fingerprint, product count and changed-item count. The complete original rows remain in the immutable register journal/checkpoint/archive family. This preserves old journal hashes before the first new optional map is written.

## Owner recovery and cleanup

**Owner: recover an unfinished count** shows employee/progress/register metadata without the private counted rows. An owner can select an active target and enter a reason to hand over an unavailable employee's count. Original counted-by evidence remains. The target must explicitly continue; no prior approval or lease is transferred. An uncertain original posting must first be resolved against the canonical receipt. Resolution either records the verified original result or clears only the absent posting intent so the protected count can be reviewed again. It never starts an inventory adjustment.

Discard is explicit and reviewed; it leaves inventory unchanged and retains the temporary counted rows. Owner cleanup previews the **exact** discarded-session IDs, product counts, global revision and epoch. Only discarded notes older than seven days qualify. Final confirmation rechecks original owner lease, employee and station, CAS and the exact eligible set, including after encryption and at the final continuity rename. Cleanup retains every unfinished count and every posted canonical receipt, rotates the epoch and invalidates editing leases. Stale windows must explicitly continue current saved work. A bounded original cleanup receipt makes an accepted lost reply recoverable. No automatic deletion, offsite verification or financial-history deletion is claimed.

## Protected storage and integration

`stocktakes/state.protected.json` uses the existing Windows CurrentUser DPAPI identity in production, with explicit isolated-memory/cipher adapters for tests. Supported limits are 8 MiB clear state, twenty unfinished sessions, 500 products per session, 10,000 closed summaries/temporary notes, twenty handovers per session, 2,048 retained small request notes and twenty cleanup receipts. Old request-note eviction never removes unfinished count content; an absent old note requires opening current saved state, not replaying stale data. Capacity failures preserve the existing protected bytes.

The portable/continuity business-family allowlist validates the sidecar schema and requires its original employee/catalog/result links. Cross-user recovery retains unfinished editor values, discarded evidence and canonical posted receipts. Fresh sign-in/claim is still required; restored notes do not buy labels, replay payments or post inventory.

`GET /api/stocktakes/*` is a protected read family. Count mutations are counter actions; post/recovery/handover/resolve/cleanup require owner approval. Request-local staff, station and owner lease are captured before request-body/lazy-service awaits. Final source and current authorization callbacks stay live through the register and protected-storage commit. POSTs retain ordinary continuity intent/snapshot fencing; a posted count emits both stocktake and register change domains. Drawers and Zebra routing are unchanged.

E06 integration contract: `createStocktakeApi({resolveIdentifier})` accepts the canonical pure resolver as `(catalog, rawCode)`. It selects the returned stable item ID while ignoring case multipliers for count quantities. Before E06 is merged, legacy primary-code lookup works. If an authoritative identifier lookup appears without the resolver wiring, exact affected codes fail closed with a find-by-name action. The parent must wire `resolveCatalogIdentifier` when merging E06; no duplicate identifier module is committed here.

## Verification and remaining acceptance

- Focused backend/transport tests cover thirty-line atomic posting, no-change original receipts, movement ABA conflict, protected restart, generation/owner revocation after encryption, handover/discard, seven-day cleanup, epoch/CAS rejection and portable recovery with a different encryption key.
- Full three-register browser fixture uses actual loopback TLS, real staff/PIN/API/UI paths, synthetic memory records and blocked external access. It exercises thirty products, blind counting, owner review, employee privacy, lease movement, rejected-typing fallback, concurrent-stock recount, accepted lost posting reply, disabled-employee handover and reviewed discard. Source hashes, unrelated cart/store controls and owned process/port cleanup are checked.
- Physical scanner ergonomics, Wi-Fi partition commissioning, Windows logged-out boot and real-store staff training remain actual-store acceptance. This feature does not claim those were performed.

Evidence paths: `output/stocktake-e05-focused-node.log`, `output/stocktake-e05-regressions-node.log`, `output/playwright/stocktake-e05-summary.json`, `output/playwright/stocktake-e05-counts.png`.

Final isolated E05 gate: 20/20 focused Node checks; 105/105 focused regression checks; 41/41 full three-register browser checks, including nine controlled checks (three accepted-posting-reply-loss checks and six held-response/employee-change checks). Browser/source controls stayed stable and unrelated records stayed unchanged. All five fixture ports and the browser were closed. Seven-day eligible cleanup and final authorization revocation use controlled-clock protected-file Node tests; the browser additionally verifies that recently discarded notes are not removable.

Peer-review follow-up rejects noncanonical uppercase IDs before writing private records; makes busy state, close continuations and plain owner API replies belong to the original UI generation; ignores obsolete queued close events; opens permanent completion/history when a recovered count was finished elsewhere; preserves the exact current-view cleanup request across uncertainty; and validates all retained employee provenance links during portable recovery. The held-list and accepted-held-handover browser controls prove a replacement employee can open a working screen before the old reply settles, and that the late reply cannot clear or replace the new screen.
