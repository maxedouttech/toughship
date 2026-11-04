# History and catalog recovery

Use **Store settings → Reports & backups → Saved history & space**. Only the owner can run maintenance. The screen reports measured counts; keeping earlier history does not delete original receipts, change unpaid sales or buy postage.

Employee audits, retry identities and closed shifts move into immutable encrypted groups. Original shift IDs and corrections remain available in time reports. Open shifts stay in working records. Authorized writes can prepare rollover at 90% of supported working capacity; PIN entry and locking never do. The manual owner action rechecks the approving employee, owner lease and register before its commit, including after waiting for a continuity write lock.

Register history uses a version 3 checkpoint as its sole commit pointer. Original event payloads, IDs, hashes and previous protected-byte proofs are retained inside bounded compressed groups. Prepared groups are durable before the pointer is replaced. A failed pointer save leaves the previous journal and checkpoint authoritative; unreferenced prepared copies are preserved and ignored. Locally retained original event files are verified if present. A portable restored store may omit those duplicate raw files because its verified archive carries the originals.

Backups and continuity copy only committed groups and unarchived events. They reject missing or changed referenced groups, extra portable groups, sequence gaps, duplicate identities, altered projections and broken cross-record links. Restore re-encrypts for the destination key and rebinds only the remaining working event ciphertext hashes. Archives keep their logical identities. Previous store folders remain protected during staged recovery.

## Supported limits

| Record family | Working capacity | Earlier-history budget |
| --- | --- | --- |
| Employee history | 25,000 audits; 20,000 retry records; 10,000 time records; 500 people; 16 MiB state | 128 groups, 32 MiB compressed wrapper data, 128 MiB opened data; each group at most 8 MiB opened and 12 MiB wrapper data |
| Register journal | 100,000 unarchived events; 64 MiB derived store state | 128 groups, 32 MiB compressed data, 128 MiB opened data; each group at most 8 MiB opened and 12 MiB wrapper data |
| Retail catalog | 500 working items | Retired identities and stock balances count toward the derived register-state and backup budgets |
| Portable recovery | 100,000 records; 64 MiB record data; 96 MiB encrypted input | Includes compressed archive wrappers; each archive family also enforces its opened-data budget |

These limits are checked separately. Archiving journal actions does not shrink the derived financial record projection. Forecasting, additional-domain rollover and indefinite financial cold storage remain future audit work. At a supported limit the store preserves records and stops the affected save for owner review.

## Retired products

Retiring requires a stopped item with zero stock. Finish or cancel open sales, supplier orders and invoice obligations, and remove enabled packing links first. Related stock-order, invoice, packing and retirement saves serialize through one shared store gate, including the protected encryption window.

Each retirement keeps an immutable item snapshot and transition identity. The mutable retired-stock balance accepts later valid refunds or invoice cancellation without making the product available for sale. Item IDs and all earlier barcodes remain reserved. Restore uses the same item ID, needs a free working slot and starts stopped. Active products, imports and new orders cannot silently reuse an earlier identity.

Returned units remain visible even when stock counting was switched off before retirement. The owner can record an audited count. Restoring such a positive balance requires explicit approval to turn stock counting on; the original receipt and retirement snapshot remain unchanged.

Keep a verified full backup on a separate drive. Do not delete protected events, archive groups, item identities or time records to free space. Actual physical printers, a distinct Windows PC/user recovery drill and real store-network failover still require acceptance in the store.

Use the current ShipSimple version on all registers before using the new archive and retired-item features. Older versions cannot open the new history format. Shared-store updates need a coordinated upgrade; the standalone updater refuses configured shared or automatic-backup installations.
