# Next-release Stage A integration checkpoint

This isolated branch starts at the delivered 2.39 source `03855b8383302caef200a5a6b271d0cc016dc4d7`. It keeps the application version unchanged. It does not change the installed app, production data, normal financial limits, canonical writers or checkpoint format; it does not activate cold v4 storage or pruning.

## Frozen dependency order

| Frozen source | Local integration | Purpose |
| --- | --- | --- |
| `0fc062c5` | `70adb0d` | Immutable authorized asynchronous reader over original v3 state |
| `2a6f106` | `d1470e6` | Bounded original payment, inventory and result proofs; duplicate E14 ancestor skipped |
| `fdc0b147` | `e48c047` | Bounded original receipt/refund pages and exact original-request recovery |
| `649b9b4` | `bd19423` | Original drawer totals and request lookup |
| `71dad608` | `8725eaf` | Complete streamed register report totals with bounded record samples |
| `bc5d8c0` | `db2c9c6` | Exact related-source indexes and honest list/projection coverage |
| `b38935d` | `39b7357` | Shared unchanged retail mathematics and exact CSV row encoding only |
| `e8134c66` | `706cee8` | Reader-backed account, mail and notification original-link validation |
| `0a146934` | `c2fc654` | Owner health collectors, access, existing-tools navigation and anonymous support export |
| Integration only | `1249255` | Exercise the native reader while retaining the explicit unsupported-capability branch |
| `bd9ddd2` | `6b4c777` | Invalidate report views and local downloads on original access changes |
| `2d60d6b` | `2abf211` | Required UTF-8 label follow-up to the preceding UI change |

Every source change is a separate `-x` cherry-pick. There were no merge conflicts. Automatic merges were inspected: the original before-body register/identifier/R07 employee scopes, final protected-write checks, E20 owner/source guards, station-local queue identity and device generation, retail/staff/accounting/label privacy, E21 item controls/footer and R01 capacity families remain in place. The existing reader is additive; pinned historical records and optional-map absence retain their original meaning. The separate E20 retained-product capacity correction was already in the baseline and was not reapplied.

The only compatibility adjustment to an existing walkthrough waits for the actual drawer control to load after the new asynchronous read, instead of inspecting an initially empty dialog. Two older race flows now enumerate their controlled assertion labels explicitly for the release verifier. No production behavior was changed for these test adjustments.

## First checkpoint verification (`f2b1f46`)

- Full Node cohort: **2,616 passed**, zero failed/skipped/cancelled (`output/stagea240-full-node.log`). Focused combined reader, links, health, R07, purchasing, stocktake, draft, returns, register, account, notification, source-text, UTF-8 label and backup cohort: **285 passed**.
- Canonical health: **40 actual browser assertions**, including **10 controlled** employee/fresh-PIN checks, on three separately protected registers connected over real loopback TLS. Genuine production APIs create 25 paid prepared two-box shipments, one original one-cent drawer closure difference, one unmatched carrier credit and one overdue claim. All registers measure **25 / 1 / 1 / 1**, with at most **20 exact original shipment UUID references**.
- The same fixture makes a genuine three-unit retail sale and a one-unit cross-register refund at 8.375% tax: original receipt number and UUIDs, **50 cents original tax / 17 cents refunded tax**, stock 998 and the unrelated unfinished $7.25 sale remain unchanged. Every register keeps its own drawer, opening float, Zebra resolution and exact media/device/generation/queue binding.
- The independent-key recovery driver uses normal encrypted backup and the existing staged restore controller. A fresh configured replacement owner keeps its own credential; every original financial map compares exactly, all job IDs survive, health counts remain 25/1/1/1, printer/carrier approvals are disabled and required recovery review remains visible.
- Anonymous support output excludes all seeded customer/staff names, addresses, item/barcode values, original shipment/sale/refund/closure IDs, notes and credentials. It contains only the fixed anonymous whitelist. No message is sent.
- Additional actual browser cohorts: original A06 **29/6 controlled**; bounded receipt/drawer/report **26/3**; corrected UTF-8 report privacy **16/5**; R07 **23/3**; staff/retail privacy **25/11**; accounting privacy **28/10**; E20 identity privacy **19/13**; imported-label privacy **21/16**. Total **227 assertions**, of which **77 controlled**. Memory fixtures are explicitly labelled as memory; the two A06 and E20 fixtures are protected disposable disk fixtures.
- `verifyBrowserSummary` passes for all nine current summaries. The new canonical runner additionally verifies its exact fixture/flow/runner SHA set, source stability, original root identity before browser launch, browser closure, all five listener closures, fresh original financial/profile/binding hashes and independent root removal. Its OS-temp prefix is `shipsimple-health-canonical240-`; the prefix allowlist preserves all prior unions.
- Screenshots were reviewed at 1366px and 550px. Geometry/hit tests show the first control below the header and Close available while details scroll. Owner-only technical metrics remain collapsed initially.

All device/provider actions are synthetic or blocked. Exactly three explicit fake printer setup labels exist; **zero carrier purchases, postage prints, drawer pulses, scale reads, emails or outside requests** occur. Browser channel is system Chrome, not the separately developing A05 managed browser. This is software acceptance, not physical store commissioning.

## Boundaries still open

This is current-v3 Stage A only. Cold source activation, pruning, writer migration, full reader/reducer consumer closure and any limit increase remain separate work. Unsupported financial capabilities stay unknown/null and never call a legacy `.read()` reconstruction fallback. Whole next-release gates and reviewed delivery are still required. Real card/carrier accounts, hardware, physical network/failover/recovery and novice employee acceptance remain unperformed.

The first checkpoint intentionally excludes the subsequent frozen retail reader. Its original committed verification manifest remains historical evidence; use the following current follow-up manifest for the final source union.


## Frozen retail follow-up

After freezing `f2b1f46`, the authorized source `c7e757af21ae6bd67f3ec36cf68b50dc978e664d` was applied as `f67e05a`, followed by `7011c795f51e55ecee29baa8fc89cf784b2f492e` as `cafc188`. Local sibling copies of the report UI commits were skipped because the exact original `bd9ddd2` plus required UTF-8 `2d60d6b` were already present. No moving source was copied.

One test-only merge conflict combined the incoming raw-CSV-byte interception with this branch's explicit controlled assertion labels. Both versions' complete original-refund, lost-response cash/refund recovery, same-employee stale Blob refusal and current authorized export checks remain. All production files merged without conflict, including the existing owner/employee guards and source capabilities.

Current-source follow-up acceptance: **2,630 full Node tests**, **132 focused combined tests**, zero failures/skips/cancellations. The focused cohort includes retail ordering/catalog capabilities, all original-reader proofs, genuine protected three-register health and independent-key backup recovery, R07 permissions, receipt/report/UTF-8 compatibility and normal backup recovery. Four fresh actual browser cohorts pass: canonical A06 **40/10 controlled**, expanded genuine retail/receipt/drawer/report **36/3**, R07 **23/3**, report privacy **16/5**: **115 assertions = 94 main + 21 controlled**. The item report displays exactly 127 original rows as 100 + 27, produces byte-for-byte legacy CSV including every row, leaves historical cost unknown and issues no report POST. Larger reader parity tests compare genuine 260-sale/260-refund originals.

`StageA-2.40-Verification.json` records exact source commits, test/log hashes and copied current summaries under the new immutable `output/stagea240-frozen-retail-cafc188/` folder. All four summaries pass the release verifier; the canonical protected runner additionally binds its exact current fixture/flow/runner hashes and independently proves original root identity/removal and all five ports closed. The first checkpoint's other browser cohorts are historical checks at their frozen source, not relabelled as current-source reruns. Ordinary runner working summary names are overwritten on rerun; use the copied final manifest paths.

This advances retail report source closure only. No cold format, canonical write semantics, monetary rounding, receipt numbering, stock ownership, capacity limits, queue origin or physical print behavior is changed. The remaining boundaries above still apply.
