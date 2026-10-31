# ShipSimple 2.18.0 — continue work across employees and registers

## Switch employees without starting over

**Switch employee** and **Lock** are available inside Register, shipping checkout, Returns, and Packages & mailboxes. Enter your own PIN to return to the task you were using. The current employee remains visible. Signing in, switching and locking never clock anyone in or out.

Ordinary unfinished fields remain in this browser window while it is locked. This includes return box scans and fees, mailbox rental and receive fields, and a Register cash entry for the exact same unchanged sale. A changed sale clears an earlier cash entry so the cashier checks its new total. Owner settings and private document-review fields are excluded. A replacement employee must check pickup identity again. Closing the browser is different: save a record before closing it.

## Continue a saved sale at another register

At the destination, choose **Register → Unfinished sales → Move here**. Check the items and total, enter the money received at this drawer, and finish payment. The same sale moves; the former register stops editing it. Unsubmitted form entries and cash physically handed to a cashier do not move between PCs.

Receipts record the employee and register that complete payment. The original return receiver stays on the custody record. Cash and stock change once, and only the destination drawer receives that sale. Each register keeps its approved Zebra queue.

## Fewer return and mailbox steps

Return printing and packing fees use the original dedicated sale without retyping. A switch inside that Register returns to it after PIN entry; **Back to return** returns to the retained return. An interrupted receive save checks its exact accepted request before trying again, preserving the original receiver if the store already saved it.

Opening a mailbox rental after payment at another register matches its exact existing paid source and updates the rental. Staff do not have to press Pay again to find the receipt. Refunded, changed or closed charges retain their review guards. This does not create another payment.

## Shipping remains explicit

A prepared multi-box shipment resumes only after a fresh saved-job and payment check. Unchanged checkout keeps its typed cash amount. Moved or changed shipments require review. A moved, paid shipment offers **Buy & print paid labels** directly, with its box count. Purchase remains a deliberate action after verified payment; reprinting uses the saved label.

The release tests use disposable shared records, simulated carrier replies and printer adapters. They cover three register identities, actual employee PIN entry, interrupted replies, competing stock purchases, source-linked fees, rents and renewals. See [validation](Validation-Report-2.18.0.md). Store Wi-Fi, physical printers, drawers and live carrier accounts still require store acceptance.
