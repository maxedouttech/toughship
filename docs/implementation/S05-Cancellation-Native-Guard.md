# S05 native publication foundation

This checkpoint adds only the optional synchronous authorization needed by a new local cancellation observation. It does not expose the cancellation-recheck API/UI or change any refund POST.

shipmentStore.update now accepts an optional authorizeNow. It rechecks queued work, awaited mutation, protected encryption and the original record's actual native rename, including after the continuity write lock. shipping.update forwards an existing preparation/source callback as that option. Existing outcome-persistence calls without that callback keep their previous behavior.

The original full record stays byte-identical when authorization ends before its record rename. If its pending-index reservation already reached disk, the existing incomplete marker remains honest; reopening repairs metadata from the unchanged original. The checkpoint does not pretend all index bytes are unchanged after that accepted reservation.

Once the full original record is accepted, its cache and final index repair finish without a later employee gate. Reply delivery remains separately protected. This preserves known carrier/device/local outcomes when an employee leaves after publication.

Validation: 27 Node checks passed from tests/cancellation-native-s05.test.mjs, tests/shipment-store.test.mjs and tests/shipping-source-r05.test.mjs using bundled Node24.22.1. Six new checks cover both encryption phases, both actual continuity-lock phases, accepted native truth followed by employee loss, awaited memory mutation and rejected asynchronous proofs. Synthetic AES fixtures use independently identified owned temporary roots and verify removal. Existing shipment-store tests include their own disposable Windows DPAPI case; no production store or physical printer is used.

The surrounding accounting source tracker/publication guards in the parent's newer union must remain when these narrow store-update hunks are integrated. The S05 design is separate and still requires status decoder/schema/API/UI/three-register acceptance before that feature can be called complete.
