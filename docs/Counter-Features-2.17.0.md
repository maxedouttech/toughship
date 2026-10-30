# ShipSimple 2.17.0 — a clearer Register and checked sale handoff

## An easier Register

The Register keeps the current employee, register name and recorded cash-drawer shift visible. **Sale total** stays in the fixed header while scrolling; paid receipts show **Paid total**. **Add items** holds barcode entry, search and product choices. **This sale** keeps quantities, prices, tax, the customer total and payment together. Items save as they are added or changed; closing Register does not delete the saved sale.

**Unfinished sales** and **Saved sales** are easy to find near the top. Less frequent actions stay under **More register tools**. A drawer message explains whether its starting cash count has been recorded. This describes the saved cash-drawer shift; it does not claim that a physical drawer opened or a device is connected.

## Continue an unpaid sale elsewhere

1. Sign in at the destination register with your own employee PIN.
2. Open **Register → Unfinished sales**. Find the sale by its register, time, items and total.
3. Choose **Move here**. Check the saved items and total, then finish the sale here. **Continue sale** reopens one already at this register.

The same saved sale moves; its items, quantities, discounts, tax, amount and valid source links remain. The previous register stops editing it. If two people try to move it at once, only one move succeeds. An interrupted reply checks the same saved action instead of creating another sale. Switching employees or locking remains separate from the time clock.

A saved source for one package/mailbox, invoice or shipment retains its matching task context when moved or reopened. A sale containing different sources stays neutral rather than guessing which task to return to. Paid receipts remain paid records; they cannot be moved back into an unpaid sale to collect again.

## Cash drawers and Zebras stay local

Payment records the employee who completes it and the register where payment happens. Cash totals change in that register's drawer, with stock deducted once for tracked retail items. Moving an unpaid sale does not move a drawer shift or merge the cash counts.

Each register uses its own approved Zebra queue. An eligible prepared shipment can move only while its original price is valid and the destination printer checks pass. A missing printer approval, expired price, paid/purchased work or an uncertain print result keeps its existing review steps. Reprints remain explicit and never buy postage again.

The new tests use three isolated register identities and a real paired TLS/API path with simulated printers. They verify lost replies, competing moves, stale source actions, source-linked return fees, employee receipts, separate drawers and printer destinations. Actual store PCs, Wi-Fi and physical devices still need store acceptance. See [current validation](Validation-Report-2.17.0.md) and the [shared-register guide](Two-Register-Plan.md).
