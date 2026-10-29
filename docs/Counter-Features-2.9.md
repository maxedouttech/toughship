# ShipSimple 2.9: two counters, one store

Use the main Windows PC as the store hub. The second PC opens its own familiar ShipSimple shortcut. Both share items and stock, customers, mailboxes and incoming packages, shipping history, paid receipts and reports. The main PC must stay on during store hours.

## Set up once

1. Install the same complete 2.9 release on both PCs. Keep the existing store on the main PC. Start the second PC with an empty ShipSimple store.
2. Main PC: **Store settings → Two registers → Make this the main register**. Choose its store Wi-Fi or Ethernet connection, add staff names/PINs when asked, and approve Windows' private store connection.
3. Choose **Create connection code → Save connection file for Register 2**. Save the small file to a USB drive.
4. Second PC: choose **Second PC? Connect to your existing store** or **Register setup → Open connection file**. Open that file within five minutes. No address or long code needs to be typed.
5. At each PC, choose and physically test its own Zebra ZD421. Open and count that PC's own cash drawer before cash sales.

Use the same private store network, not guest Wi-Fi. No router forwarding or public connection is required. The pairing file connects a PC; each person still signs in with their own staff PIN.

## Daily use

- The counter clearly identifies **Register 1** or **Register 2**.
- Shared lists refresh while idle. A typed field or unfinished editor is kept in place, and stale stock or source payments are rechecked before saving.
- Each register has its own unfinished cart, starting cash, cash movements, refunds and closing count. Paid receipts remain visible throughout the store.
- Storewide reports default to **Whole store**. Choose a register to narrow the totals; count each physical drawer separately.
- An earlier unpaid sale can be explicitly resumed at the main register. A supervisor can deliberately move an eligible unpaid cart between registers. Prepared label shipments stay with their original register.
- Each Zebra has separate configuration and physical-test approval. A secondary PC cannot silently print on the main PC's Zebra.
- If the main PC is unreachable, the counter shows a clear reconnect message. There is no offline sale or postage queue, and reconnection does not repeat payments or uncertain prints.

## Records and recovery

The main PC keeps protected business records and scheduled backups. Device credentials and durable print journals are protected separately with Windows user encryption. Business backups do not copy a PC's pairing identity to another PC. A restored backup requires review and fresh pairing. A damaged connection file blocks business actions until an explicit repair keeps the old file and sets up the connection again.

The default 20% markup is still applied once. The exact paid receipt is still required before purchasing postage. Multi-box labels use the saved shipment and each register's chosen Zebra. Lost replies and uncertain printer results must be checked; an uncertain label is never automatically reprinted after restarting.

Physical drawer opening remains manual until a compatible drawer/receipt-printer model is identified. Actual two-PC Wi-Fi operation, Windows approval and each USB/Bluetooth Zebra require store acceptance. Live carrier accounts and card payment processing remain separate setup tasks.

See [the two-register guide](Two-Register-Plan.md) for setup, reconnecting and acceptance details.
