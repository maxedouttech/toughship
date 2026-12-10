# Keep the store running when a register stops

Automatic store backup uses three independent Windows PCs on the store's private network:

```text
Front register  ← checked store copies →  Back register
      ↘                                  ↙
          Separate store backup device
```

Both registers share inventory, mailboxes, employees, saved sales and reports. Each register keeps its own name, cash till and Windows printers. The third PC keeps another protected recovery copy and decides which register may save changes. It should stay powered on while the store is open. A USB drive attached to the main PC cannot do this job.

Additional counter PCs can use the same store and follow the active register. Connect a new counter while both designated register PCs and the backup device are available so ShipSimple can check its complete connection. The two designated PCs hold the working store copies; an additional counter does not automatically become another takeover PC.

## One-time owner setup

1. Install the same ShipSimple version on all three PCs. Keep each PC on the same trusted store network. Ask the setup person to reserve their network addresses on the store router so a restart does not change them. Set Windows to keep them awake while the store is open.
2. Use **Store settings → Staff & equipment → Add or rename registers** to connect the two registers. Give them useful names such as **Front counter** and **Packing counter**. Test each register's own Zebra and cash drawer.
3. On the separate, unused backup PC, run **Set up Store Backup Device.cmd** from the app’s `windows` folder. Choose an owner PIN. This PC must have no existing store business records; ShipSimple refuses to turn a working register into the backup device.
4. Save the small connection file offered by that setup screen.
5. On the current main register, open **Store settings → Staff & equipment → Keep the store running**. Choose the backup register and the third PC's connection file. Review the three-device check, then turn on automatic backup.
6. Review **Open automatically after Windows sign-in** on each PC. This starts ShipSimple quietly after that Windows user signs in. It does not sign in to Windows or run before Windows sign-in.
7. Confirm **Automatic backup is ready** before using this arrangement for customer work.

The connection file is temporary and private. Use it only during the owner's setup. ShipSimple checks the actual devices and their protected identities before enabling automatic backup.

## During a PC restart or failure

If the active register stops, the backup register waits for the old register's save permission to expire and checks the latest approved store copy. It then takes over automatically. Staff should wait for the connection message to clear and continue from the saved sale. They should not start another copy of a payment or label purchase.

When the original register returns, it reconnects to the current store. It cannot replace newer records with its older local copy. The original files remain available for recovery review.

Every confirmed change requires a separate checked copy. If the third PC or a required safe copy is unavailable, ShipSimple pauses saves. It does not let two disconnected registers keep independently recording sales. Restarting all three PCs at once can therefore interrupt work. After the backup device itself restarts, a safety wait of up to 31 seconds is normal, followed by reconnection checks. Main-PC takeover also has a brief permission-expiry wait; it is not instantaneous.

Changing either designated PC or the protected shared connection requires the setup person's review. Ordinary Disconnect and connection-replacement controls are blocked for these PCs. They cannot be turned into independent stores through the regular register setup buttons.

## Payments and labels that were interrupted

Customer payments, carrier purchases, emails and physical printing have effects outside the saved store records. If a connection ends after one of these actions starts, check its saved status and the actual payment terminal, carrier account or Windows print queue. An uncertain result is not automatically repeated.

A label being in the Windows queue does not prove it physically printed. A saved card-payment note does not prove the card processor collected the payment. The correct receipt, tracking number and employee record remain attached to the original work.

## Keep a separate backup too

Automatic continuity helps with an individual PC failing. It does not replace encrypted backups on a separate drive, recovery testing or protection against loss of all devices. Use **Back up store records**, keep the backup password safely, and test recovery regularly.

Before using this in the store, test unplugging the main register's network connection, switching work to the other register, reconnecting the first register, and checking both cash drawers and printers. Software tests on one development PC do not replace this physical three-PC check.
