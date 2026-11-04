# ShipSimple 2.34.0 — safer everyday counter work

This is the first implementation group from the [54-item audit plan](implementation/Implementation-Plan.md). It does not mark the whole roadmap complete. The [current capability map](PostalPoint-Feature-Coverage.md) and [staff routine](Counter-Staff-Guide.txt) distinguish implemented software from store acceptance.

## Scanning and payment

An item scanned into the item search with an Enter suffix joins a visible, bounded queue. Saves run in order. If a response is uncertain, the queue stops and checks the original request; an explicit retry keeps that request's identity. The next employee or another register cannot silently continue a pending queue. A full queue explains that the next item needs to be scanned again.

An Enter key in the cash amount no longer finishes payment. Staff deliberately activate the payment button, using a click or Enter/Space while that button has keyboard focus. Unresolved scans prevent checkout. Scanner timing is not payment authorization.

## Correct addresses and return barcodes

Completing the same street keeps a typed apartment or suite. If the suggestion names a different unit, staff choose which unit to use. Choosing a different street or locality clears the old unit out of the shipping field and asks staff to keep or clear it explicitly. The question also guards saved recipients, automatic quotes and recipient saving.

Returns recognize the documented 34-digit numeric FedEx FDX1D envelope beginning `100`, with `00` at positions 21–22, and Code 128 scanner prefixes `]C0` and `]C1`. This is a bounded format decoder, not a reader for every full carrier barcode or GS1 payload. Unsupported formats and partner-only QR codes receive useful guidance. Full and readable tracking versions of the same supported label identify one package; a format match still requires checking the physical label.

## Keyboard access and readable copy

Secondary shipping and cart copy uses the shared theme's contrast token. The sale's item region can receive keyboard focus and scroll. Pickup signatures can be drawn; the owner can permit typing the authorized person's name instead in Package storage prices. The typed alternative starts off for existing stores, requires consent and does not bypass identity checks, outstanding charges, authorization or employee attribution.

## Capacity and recovery

Owner readiness now shows measured record counts and warnings for more store domains. At a full employee audit, a valid employee PIN can reach explicit maintenance access and owner recovery tools. Ordinary sales and clock changes stay paused. Original history is retained.

Full supported history archiving and catalog retirement are still pending. Exporting does not free capacity. Disabling products does not free a catalog slot. Existing items can still be updated at the catalog limit; additions receive accurate advice.

## Shared-register searches

Protected searches and temporary inventory reviews use the same exact route classification for shared refresh and automatic-backup coordination. These reads retain the active writer's fencing checks but do not create financial recovery intents or store snapshots. Real saves retain durable-copy requirements.

The [validation report](Validation-Report-2.34.0.md) records completed checks. Physical scanners and printers, actual carrier eligibility, card payments, store failover and observed novice task timing require their own acceptance evidence.
