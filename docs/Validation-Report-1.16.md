# ShipSimple 1.16 shipping checkpoint

This checkpoint independently recreates a simpler retail shipping workflow: Addresses, Boxes, Shipping options, then Payment & labels. It adds the optional local EasyPost connection for the store's explicitly chosen FedEx/UPS accounts. It does not reproduce PostalPoint's complete feature set.

Final automated evidence is complete: **571/571 Node tests** and **85/85 application browser assertions** passed. Evidence is in `output/postalpoint-1.16-node-tests.log`, `output/postalpoint-qa-result.json` and twelve clearly identified fixture screenshots under `output/playwright/postalpoint-*`.

## Verified application behavior

- Separate customer return, physical store origin and recipient addresses; step validation and preserved entries when moving back.
- One box or unequal boxes, with a real provider Order per selected carrier account for grouped quotes. The adapter never multiplies a first-box rate.
- Integer-cent calculations, 20% markup once, packing once: a synthetic $100.00 shipment plus 20% and $3.50 packing totals $123.50.
- Only explicitly selected store-owned FedEx/UPS carrier accounts; default/Wallet accounts, inactive carriers, wrong currency and wrong API mode are excluded.
- Manager/CSRF protection and no API key in public responses or hosted browser storage. The hosted preview makes no local API requests.
- Test quotes cannot be used for customer payment or label purchases. Production-mode fixture purchases still require the exact paid total and accepted printer configuration.
- A single simulated paid multi-box purchase saved two distinct labels/tracking numbers and sent two mocked print-queue calls. Reprinting the original pair brought mock queue calls to four while purchase count remained one.
- A Silver ticket entered once before purchase is searchable in history and appears on the customer receipt, including after an interrupted purchase. Invalid ticket input stops before a purchase hold or carrier call.
- Interrupted purchases retain a durable hold; manager recovery retrieves only the original saved provider object and complete labels, without buying or printing again. Recovery shows the actual EasyPost remote reference.
- Changed shipment/settings invalidate quotes. Pending refund requests remain pending, and grouped refunds use the first child as the provider requires.
- Dark readable section headings, consistent controls and mobile rate cards; closing a finished shipment does not leave an empty payment screen.

The browser fixture used memory-only records, invented rates and tracking numbers, a fake printer and intercepted browser origins. It never contacted the real installed counter, carrier accounts, EasyPost, Silver or a physical printer. Owned test browser and server resources were closed.

## Current limits

No live provider key or business carrier account was available. Negotiated FASC/ASO pricing, resale eligibility and live reliability remain unverified. No real payment, label purchase, void, refund or physical Zebra output occurred. Provider fees and carrier billing adjustments are separate from the quoted carrier cost.

Automatic labels currently support ordinary domestic parcels in own packaging with accepted 203 DPI 4 by 6 ZPL printer configuration. International itemized customs, declared value/extra insurance, other packaging and 300 DPI labels continue through carrier websites. The actual shipping screen reached through FASCnet remains unknown; no browser-helper access was added there.

The user subsequently expanded scope to PostalPoint's full feature set and explicitly chose a standalone ShipSimple register to replace Silver. This checkpoint preserves the previously tested Silver workflow as a development milestone; a separate register, authoritative paid-sale linkage and the additional feature modules are subsequent work. Card processor and terminal details are currently unknown, so real card processing must remain unavailable until connected and tested. The checkpoint is not a claim of full PostalPoint parity or store acceptance.
