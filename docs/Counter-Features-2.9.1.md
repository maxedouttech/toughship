# ShipSimple 2.9.1: simpler two-register work

Both counters use the same inventory, customers, mailboxes, incoming packages, receipts, shipment history and store reports. Each counter keeps its own unfinished sale, counted cash drawer and Zebra printer. The main Windows PC must stay on during store hours.

## Set up once

1. Install the same complete **2.9.1** release on both PCs. Keep the existing store on the main PC; start the second PC with an empty ShipSimple store.
2. On the main PC, open **Store settings → Two registers → Set up two registers**. Add staff names and PINs first if prompted. Choose the store Wi-Fi or Ethernet connection, then **Make this the main register**. Approve the private Windows connection.
3. Choose **Create connection file**. This one action downloads **ShipSimple-connect-Register-2.txt**, normally into Downloads. Copy that small file to a USB drive.
4. On the second PC, choose **Register setup → Open connection file** and open the transferred file within five minutes. Staff do not need to type a network address or connection code. Each person still signs in with their own staff PIN.
5. At each PC, choose **Set up this Zebra**, select that PC's queue and print one 4 × 6 test. Inspect the actual label before confirming it. Open and count that PC's own cash drawer before taking cash.

Use the same private store network, not guest Wi-Fi. If Windows approval was unfinished, the setup screen offers **Allow Windows connection**. An unavailable main connection shows a clear warning. The main counter stays usable when its own shared listener needs attention; the second counter waits for a connection before business actions.

## Faster daily work

- **Items and stock:** an open Register product list refreshes when store stock, products or categories change. It keeps the cashier's search, unfinished service entry and typed cash. A changed selling price or tax requires the cashier to review the current total before payment; change is recalculated from the cash already entered.
- **Mailboxes and incoming packages:** idle lists refresh from the main store. An open editor keeps its unfinished text and signatures. A visible **Show latest details** message explains when another counter changed the record. Navigation fetches current details, and a stale Pay button opens the original paid receipt instead of collecting the same charge again.
- **Reports and cash:** storewide reports remain shared, with register filters and separate counted drawers. Earlier Register 2 cash stays separate even if store sharing is later turned off. Historical financial events are not rewritten.
- **Connecting Register 2:** a fresh second PC goes directly to its connection-file action. Healthy connections keep repair controls tucked away. Disconnecting an old PC and creating a fresh file produces a new device connection; it does not carry over the old staff session or printer approval. Checking a failed connection never claims it is connected.
- **Printing:** each PC lists and uses its own Zebra. Printer approval is tied to the selected queue, driver, port and resolution. A changed printer binding needs a fresh test. Earlier approvals without that binding also need one fresh physical test. Saving the main printer preserves the store's other settings.

If the main PC is unavailable, keep the unfinished details and reconnect. There is no offline sale or postage queue. Reconnection does not repeat a saved payment, purchase postage again or automatically reprint an uncertain label. For multiple boxes, each saved label keeps its own box and original print result.

## Records and limits

The main PC keeps the protected business records and backups. Each Windows PC protects its own device connection and print journal separately. A business backup does not clone another PC's identity. Use the owner's encrypted off-PC backup routine and the explicit recovery review.

The default **20% markup** still applies once in integer cents. An exact saved paid receipt is required before buying postage. Existing carrier eligibility, international documents and physical label checks still apply.

Physical drawer opening remains manual until compatible drawer and receipt-printer hardware is identified and tested. Actual two-PC Wi-Fi/Ethernet, Windows approval, each USB/Bluetooth Zebra and live carrier accounts need store acceptance. Card processing remains unconnected. Automated tests use isolated records and simulated printers; they do not establish those physical or account results.

See the [two-register guide](Two-Register-Plan.md) for setup and recovery, and [current validation](Validation-Report-2.9.1.md) for software test evidence.
