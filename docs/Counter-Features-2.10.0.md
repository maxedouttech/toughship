# ShipSimple 2.10.0: registers that grow with the store

## Add or rename registers

On the main PC, use **More tools → Store settings → Staff & registers → Add or rename registers**. Rename a counter to something staff recognize, such as **Front counter** or **Packing counter**. The name appears on that register's counter. Historical sales retain the name recorded at the time of sale.

Add a register name, choose **Create connection file** for that register, and open its file on the new Windows PC within five minutes. Each additional PC needs its own connection file. Use the same private store network and keep the main PC on. The tested software limit is **16 register slots including the main PC**. Reconnect an existing slot when replacing its PC.

Inventory, mailboxes, customer accounts and reports belong to the shared store. Each register keeps its own counted cash drawer, saved printer binding and physical Zebra. Register names cannot be duplicates. A conflicting rename retains the typed name and requires a new explicit Save after showing the current name.

## Continue an unfinished sale elsewhere

Open **Register → Unfinished sales** on the destination PC. Find the sale by its items, total and current register, then choose **Continue here**. A sale from another counter moves to this counter; it is not copied. The original counter must reopen the current sale instead of continuing to edit or pay its old view. Other saved sales stay saved.

Only one register owns an unpaid sale at a time. Revision checks, stable request IDs and the shared ledger decide simultaneous moves or payments. A move never takes money, purchases postage or prints a label. Payment belongs to the drawer at the register that actually completes it.

Prepared automatic shipping can move while it is unpaid and its original price is still valid. The destination must already have a physically approved, compatible Zebra and the same approved carrier/store setup. A partial ownership update remains blocked from payment until **Continue here** finishes its checks. The original price expiration is not extended. After payment, **Continue shipping labels** opens the saved shipment's existing buy/print steps.

For carrier-website shipping, the paid receipt's **Continue shipping labels** restores its saved addresses, every box and exact paid amount. Each register can keep its own normal shipping guide open. The guide uses the original paid record; it does not require retyping, create another payment, or click Buy on the carrier website. If a carrier charge is uncertain, shipping pauses across the store until the account is checked. Old browser clients also need an actual matching paid receipt before starting a new guide.

An expired paid shipment still opens for owner review and reconciliation, with its original date and amount intact. It cannot fill a new carrier purchase or pass the shipping review with that expired date. Closing a guide does not issue a refund; any actual refund is recorded from its original receipt.

Typing that has not yet become a saved register sale remains on its original PC. Already-paid sales, a carrier purchase in progress, uncertain purchase/print results and expired shipping prices need their existing receipt or shipment review. They are not turned into another unpaid sale. The app does not automatically replay financial actions after a disconnect.

## Start the drawer with cash already inside

The Register screen shows whether this register's cash drawer shift is open. **Start cash drawer shift** opens a clearly labeled **Starting cash in this drawer** amount. Count the actual money already inside, including the change float, and enter it before saving. Enter zero when the drawer starts empty.

Opening cash is not a sale. It is included in that drawer's expected cash count, together with its own payments, refunds and recorded cash movements. Existing owner/supervisor permissions for cash management remain in force. The employee time clock and the physical drawer shift remain separate.

## See the current break duration

Time clock shows **On break for 12 min 34 sec** and counts up. It uses the saved break start and a server time sample rather than the PC's wall clock. Closing or reloading the clock does not restart a break. Ending the break, clocking out, changing person or losing sign-in removes that person's timer from the screen. The timer does not create clock records by itself.

## Check devices beside this PC

Use **More tools → Check devices**, or find **Check this register's devices** in Store settings. The screen names the current register and offers:

- **Barcode scanner:** scan a product, compare the displayed number and confirm it matches. The scan does not add an item to a sale.
- **Shipping label printer:** see the selected local Zebra and open the existing setup and physical test steps.
- **Receipt printer:** open the Windows print window for a clearly marked test receipt, then confirm the actual paper is readable. The test creates no sale.
- **Cash drawer:** check opening and closing by hand, then open the counted starting-cash screen. Automatic drawer opening is not connected.
- **Windows printer list:** an owner can explicitly request the printers reported for this register. A listed driver is not proof that paper printed.

Manual device confirmations stay on this PC and are labeled with their last confirmation time. They do not claim continuous cable monitoring. The app never automatically prints a device test. Actual scanner models, receipt printers and cash-drawer opening hardware still need store acceptance.

See [current validation](Validation-Report-2.10.0.md) for software checks and physical acceptance limits.
