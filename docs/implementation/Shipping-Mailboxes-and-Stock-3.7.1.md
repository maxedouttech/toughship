# ToughShip 3.7.1 shipping, mailbox and stock review

December 11, 2026 · Local Windows source review after `780581c`

Four reviewers checked everyday workflows and then switched areas to check the fixes. The follow-up covered lost selections, changing contacts, switching employees, interrupted reads and keyboard use.

## Clerk-visible changes

| Workflow | What to check at the counter |
| --- | --- |
| New shipment | Open **New shipment** beside the shipping heading from any step. Cancel to keep the current step and entered prices. Confirm only to discard the current draft and start over. |
| Saved addresses | Search by name or phone. Up starts at the last result, Down at the first. Escape dismisses the list and keeps the query. Press Enter to retry a failed search. Choosing a record checks it again before applying the address. |
| Sender profiles | Saved company details and city commas no longer prevent filling a valid US return address. Adding a missing address to a selected sender identifies the profile being updated and keeps its company and email. Editing the name or phone detaches the previous profile. |
| Apartments | A different recipient in the same building cannot inherit the previous apartment without a decision. The two choices span the address card. Pasted addresses keep their reviewed unit with the new street. |
| Purchasing | Match products by barcode, including products with identical names. A rescan keeps the quantity and suggested supplier on multi-line orders. A different product clears old case counts and suggestions. The clerk’s explicit supplier choice stays in place. An exact barcode outside a receiving order cannot substitute a partial match. |
| Mailboxes | The wall and list share search text and compatible filters. After viewing a rental, Back returns to the matching door or row. Enter jumps to the first wall match and Left or Right moves between matches. Failed history searches retire stale results and offer a retry. Changing employees clears the previous search. |
| Tracking | Match a shipment by receipt, carrier and service, then check each box. Failed detail reads leave the inbox available. A delayed reply cannot replace a newer selection. Saving a follow-up note keeps the editor open with the saved history. |

## Verification

Use the [pinned browser tooling](A05-Reproducible-QA-Toolchain.md) and the storage-safe launcher from the checkout root. Keep the production files unchanged while running tests that compare source hashes.

```powershell
$node = '.\runtime\node.exe'
$launch = 'scripts/test-safety/launch.mjs'
& $node $launch --test --test-concurrency=10 "tests/*.test.mjs"
& $node $launch tests/shipping-focus-browser-run.mjs
& $node $launch tests/shipping-focus-browser-run.mjs --saved-addresses
& $node $launch tests/recipient251-run.mjs
& $node $launch tests/address234-browser-run.mjs
& $node $launch tests/manual-draft-browser-run.mjs
& $node $launch tests/purchasing-e14-run.mjs
& $node $launch tests/mailbox253-run.mjs
& $node $launch tests/register218-mailbox-browser-run.mjs
& $node $launch tests/tracking-s06-run.mjs
& $node scripts/release/preflight-check.mjs
```

| Browser run | Checks passed |
| --- | ---: |
| Shipping stages and reset | 35 |
| Saved sender, recipient and paste review | 27 |
| Recipient consent | 20 |
| Apartment review and return scans | 47 |
| Manual prices and shipment drafts | 56 |
| Stock orders and receiving | 50 |
| Mailbox wall and rental search | 57 |
| Mailbox payments on simulated registers | 56 |
| Tracking across three registers | 49 |
| **Total** | **397** |

The recipient runner reports 18 ordinary and two delayed checks separately. The manual draft runner reports 53 ordinary and three simulated clock checks separately. The combined address and returns run has 31 address checks and 16 return checks. Each row counts one successful run. The walkthrough viewer checks are separate.

The full Node test suite passed 4,253 tests with no skips. Windows preflight verified the runtime signature, version and documentation, release inputs and syntax of 719 production scripts.

These checks used isolated synthetic stores. Barcode input, carrier events, payments and device actions were simulated. No change was made to an installed register or live store.
