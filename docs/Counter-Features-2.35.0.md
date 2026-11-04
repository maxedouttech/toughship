# ShipSimple 2.35.0 — keep history safely and make room

Owner settings now include **Reports & backups → Saved history & space**. The screen shows working and earlier history, with one **Keep earlier history and make room** action for each eligible history store. Receipts, refunds, time records and unfinished sales stay available. No original financial event is deleted.

Employee history rolls into protected earlier-history groups during eligible non-authentication saves as working records fill. Signing in, signing out and locking never trigger an archive. At full capacity, valid PIN entry still offers maintenance access so the owner can review history.

**Items & stock → Retired items** separates earlier products from the 500 working item slots. Stop selling an item and reduce its stock to zero before retiring it. Open sales, supplier orders, unpaid invoice obligations and enabled packing links must be resolved first. The same saved identity and barcode remain reserved. Restoring brings back the same item, stopped, for review. An old receipt can still be refunded into the retired item's stock balance without making it sellable.

Every connected register sees the shared catalog and history. Employee switches, stale imports and concurrent saves receive current-data checks. Each register retains its own drawer and Zebra configuration. Archiving uses protected immutable groups and an atomic commit pointer; failed preparation leaves the original store intact. Portable backups and spare-register copies include the committed archive graph, with independent-key restoration checks.

This is bounded storage, not unlimited history. See [supported recovery limits](History-and-Catalog-Recovery.md) and the [validation report](Validation-Report-2.35.0.md). The full [audit plan](implementation/Implementation-Plan.md) remains open for other improvements. Real carrier, payment, hardware and store failover acceptance remain separate.
