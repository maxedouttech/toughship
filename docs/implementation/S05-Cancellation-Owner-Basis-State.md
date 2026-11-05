# Compare external owner closure with its original known basis

This is an unactivated pure-model follow-up to `54c77b1` / `7637b1f`. No current application validator, store, API, index, source-hold, UI or label/custody entry point is activated.

The original derived state mapped `closed_in_original_account` to an unknown expected carrier result. Consequently an exact repeat of a known rejected/submitted result after that owner receipt was incorrectly marked as a new conflict. The same error occurred when the reviewed prefix ended in an outage after an earlier known result.

Test-only baseline `134025b` added five pure controls to the existing explicit entry. On unchanged model code, 37 of39 tests passed and the two same-known-result controls failed. The baseline root/log/manifests remain retained. The other controls already showed that changed claims with older/equal provider timestamps, first known claims after an all-unknown basis and pure outages remain distinct.

Source fix `a77f5fa` changes only this disposition's derived comparison. For each original box it scans backward within the receipt's validated immutable observation prefix, takes the last non-unknown matching box result, and uses `null` only when no known result exists in that basis. It never reads a later result into the baseline or ranks provider timestamps. Other dispositions retain their explicit expected outcomes. Any material conflict after the basis remains retained and requires review as before.

All39 exact pure tests then passed, with no skipped tests. Raw before/after manifests match for831 production-source files, four exact test/central-launcher files and the bundled runtime in each run. The only production-source difference between the failed and passing run is `lib/cancellation-owner-review.mjs`; test/launcher/runtime hashes are identical. The modified module uses canonical LF text in the frozen patch. See the adjacent verification JSON for exact hashes, commands and retained roots.

No stored schema, receipt, source binding, raw status, permission or capacity changes. `cancellationLabelUseBlocked` still permanently refuses use after any valid v2 row, even when the follow-up reopens, closes again, receives independent all-box API refund proof or encounters an outage. The current production validator still rejects v2, covered by the same passing pure entry.

Before future activation, the v1 validation base must be split or reused independently. The opt-in union currently delegates v1 validation to `validateShippingSourceRecord`; directly making that central validator call the union would recurse through `legacyProjection`. No such integration is present or claimed in this follow-up. Native publication/actor/source guards, backup graph, index, UI and every eligibility consumer remain future separately reviewed work.

The tests use plain in-memory records and the pure model/cancellation/source-binding helpers only. They import no registering suite, fixture, native business factory, API server, provider or device. No manual cleanup was performed; both run roots and logs remain retained. This is not a full-release, native recovery, browser, carrier, physical or financial acceptance result.
