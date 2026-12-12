# ToughShip counter workflow review

December 11, 2026 · Local changes to 3.7.1 · Base `9c5f7cf36b`

The changes cover all 20 findings from the counter review. The numbers below match the original report. The counter still uses full-balance card payments. Staff can use the Cash + Card calculator to estimate a balance, but entering an estimate does not collect cash or reduce the amount sent to the terminal.

## What changed

| Finding | Workflow | Behavior |
| --- | --- | --- |
| 01 | Mailboxes · Tenant at intake | The store rechecks the selected lease before saving an incoming package. If the box changed hands, staff must choose the current tenant. An identical retry retrieves the original record. |
| 02 | Shipping · Paid packing | A packing edit and payment for the same shipment now run in sequence. Payment checks the saved price and packing lines. An active card attempt also protects those details. |
| 03 | Shipping · Interrupted label purchases | An uncertain purchase replaces Buy & print with a check of the saved shipment. A dropped reply in testing resulted in one payment and one purchase for two boxes. |
| 04 | Register · Cash + Card calculator | The calculator labels the result as an estimate. It records no cash. Pay by card still uses the full total. Cash and check payments keep their existing controls. |
| 05 | Shipping · Recipient and label preview | Preparation locks the contact and customs fields. Payment shows the saved contact and a saved preview for each box. Changing a recipient tied to an EasyPost quote requires fresh prices. |
| 06 | Register · Refund recovery | A rejected refund can be corrected. An uncertain refund keeps its request ID, even after a lost reply. Each receipt has separate recovery state, and later refund pages can resolve an outstanding request. |
| 07 | Navigation · Hold and resume | Quick Jump and the shipment button use the same draft action. The form clears only after the save succeeds, and Resume customer brings the shipment back. |
| 08 | Shipping · Retry prices | Try prices again starts a fresh search after an empty result or interrupted poll. Repeated clicks share the running request. |
| 09 | Register · Sales history outages | If Saved sales or Unfinished sales fails to load, the clerk keeps the working cart and unfinished service entry. Product search regains focus. |
| 10 | Navigation · Easy Mode guidance | The guide follows Addresses, Boxes and Prices & payment. It checks every box, points to visible fields and sends staff to the shipment’s own payment area. |
| 11 | Register · Live summary | Open carts counts unfinished sales with items across all registers, matching the list it opens. Paid sales opens receipt history. Refunded shipments leave the pending label count. |
| 12 | Mailboxes · Rental amounts | New rentals and renewals preview the dates, billed days and subtotal. The service calculates the amount again at save and asks for review if the rate or period changed. |
| 13 | Mailboxes · Renewal status | The wall, lists and details distinguish Square billing from local renewal dates. Active Square billing stays out of the local renewal reminder queue. |
| 14 | Register · Large Text | The drawer action fits its label. Each cash amount stays together, including $100. Buttons wrap as a group when space runs short. |
| 15 | Navigation · First address field | Choosing Ship folds the job cards and brings the current field into view below the guide. Show jobs restores the four choices. Hide guide keeps the compact preference. |
| 16 | Register · Keyboard focus | Opening Register from the dock or Alt+3 puts typing in product search. Cash and discount fields keep their selection when the currency sign appears. |
| 17 | Navigation · Quick Jump selection | Arrow keys, the pointer and Enter share one selected result. Search identifies that option for assistive technology. Tab reaches Close and Escape returns to the invoking field. |
| 18 | Register · Refunds in Saved sales | Saved sales distinguishes partial and full refunds before a receipt is opened. Totals include later pages. The list omits detailed receipt data, and reprinting stays separate from payment. |
| 19 | Navigation · Returns permissions | Returns and Drop-Offs use one counter permission and one action. Search aliases and shortcuts follow the same access check. |
| 20 | Mailboxes · Owner timeout | Owner details disappear immediately. Ordinary unfinished intake stays hidden until the same signed-in clerk regains counter access. A different employee never inherits it. |

## Decisions that affect future changes

- [Mailbox intake](../../lib/mail-services.mjs) checks a matching saved request before checking the currently assigned lease. New mailbox receipts over HTTP require `expectedLeaseId`. An identical retry must remain recoverable after a move. [Rental calculations](../../dist/mailbox-rental.mjs) treat the end date as exclusive and round a prorated amount to the nearest cent, half up. The client sends the reviewed terms. The service owns the charge.
- [Shipment preparation](../../lib/shipping.mjs) holds the shipment lock while the [register store](../../lib/register-store.mjs) serializes the edit with payment. The edit callback writes only the shipment. Enqueuing another register operation from inside that callback would wait on itself. Payment also compares the saved total and packing fingerprint.
- [Refund recovery](../../dist/register-refund-request.mjs) keeps a request per sale. When a provider may already have acted, reuse the original request and reconcile it against stored refunds. An approval error on a card refund can occur after the processor has acted. Reprinting a receipt must never repeat the payment.
- [Saved sales](../../lib/financial-queries.mjs) projects a compact row and totals all refund pages. The full receipt remains the source for refund details and printing. The [shift summary](../../dist/shift-kpi-bar.mjs) uses `unfinishedSaleCount` for the all-register handoff list. `openCartCount` keeps its previous station-specific meaning for other callers.
- [Easy Mode](../../dist/easy-mode-ui.mjs) reads the active step from the [shipment workflow](../../dist/simple-counter.mjs). The step owns focus and validation. [Quick Jump](../../dist/command-palette-ui.mjs) calls the draft controller and the same permission-checked Returns action as the counter.

## Verification

The final Windows run passed **4,227 Node tests** and all four release preflight checks. The browser workflows passed **397 checks** using disposable fixtures. Counts below include one successful run per workflow. Focused test reruns and earlier attempts are excluded.

```powershell
.\runtime\node.exe scripts/test-safety/launch.mjs --test --test-concurrency=8 "tests/*.test.mjs"
.\runtime\node.exe scripts/release/preflight-check.mjs
```

To repeat a browser workflow, append its argument to `.\runtime\node.exe scripts/test-safety/launch.mjs` from the repository root. The [QA toolchain guide](A05-Reproducible-QA-Toolchain.md) covers setup.

| Workflow | Runner argument | Checks |
| --- | --- | ---: |
| Shipping and recovery | `tests/audit270-intl-run.mjs` | 40 |
| Mailboxes, three registers | `tests/register218-mailbox-browser-run.mjs` | 40 |
| Checkout and handoff | `tests/register217-browser-run.mjs --receipt-handoff` | 43 |
| Financial history | `tests/financial-queries-r01a-browser-run.mjs` | 41 |
| Square simulation | `tests/square-terminal-browser-run.mjs` | 23 |
| Stripe simulation | `tests/stripe-demo-register-browser-run.mjs --fixture` | 11 |
| Stripe disconnected | `tests/stripe-demo-register-browser-run.mjs` | 11 |
| Staff permissions | `tests/staff-permissions-r07-run.mjs` | 85 |
| Shipment drafts | `tests/shipment-draft236-run.mjs` | 51 |
| Counter workflows | `tests/lazy-workspace-a04-run.mjs --counter-workflows` | 23 |
| Store tools | `tests/lazy-workspace-a04-run.mjs --store-tools` | 29 |

The new counter checks cover normal and large text, dark mode, keyboard and pointer selection, the first two boxes, a held autosave, the live cart count and the Paid sales destination. The mailbox workflow exercised the temporary empty permission list during an owner timeout and confirmed that the next employee did not inherit the form.

Simulators supplied payment, carrier and device responses. No live transactions, installed store profiles, physical devices or screen readers were used. This review did not create or publish a release.
