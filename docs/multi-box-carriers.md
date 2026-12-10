# Multi-box carrier behavior

Official specifications were checked on October 21, 2026. ShipSimple groups up to **20 actual boxes for one sender, recipient, service and shipping date**. This is an application limit, not a promise that every carrier service accepts 20 boxes. Each box has its own packed weight, dimensions and optional declared value. A copied box still needs its actual weight checked.

The carrier's returned shipment total is used once for DHL Express, FedEx and UPS. A two-box shipment is never priced by multiplying the first box's price or by adding package breakdowns to an already complete shipment charge. Carrier invoice adjustments can still follow a quote or label purchase. Account entitlement and production/label acceptance remain required.

## FedEx

One request sends `requestedShipment.requestedPackageLineItems`, with each box's `sequenceNumber`, `groupPackageCount: 1`, weight, dimensions, declared value and signature option. `totalPackageCount`, `totalWeight` and any `totalDeclaredValue` cover all boxes. Creation requests `SYNCHRONOUS_ONLY`, `oneLabelAtATime: false` and inline original ZPL. The 20-box limit stays below the schema's 30 distinct line-item occurrences. FedEx describes its approximate 40-package synchronous limit as dependent on commodities too; asynchronous results are not treated as purchased/printable success.

Rates use account `totalNetCharge`; creation uses the returned shipment rating total once. Returned `pieceResponses[].packageSequenceNumber` and tracking identify each original label. A master tracking number is retained separately. Missing/duplicate pieces, unlinked combined buffers, duplicate label bytes or incomplete documents require reconciliation. No buffer is split by guesswork. Cancellation sends the saved master identifier with `DELETE_ALL_PACKAGES`, so it applies to the shipment. International boxes share one goods/document classification and a complete aggregate customs declaration.

Sources: [FedEx Ship documentation](https://developer.fedex.com/api/en-us/catalog/ship/v1/docs.html), [Ship schema](https://developer.fedex.com/wirc/json/api_groups/Ship/Shipment-Resource.json), [Rate schema](https://developer.fedex.com/wirc/json/api_groups/Rate/RateQuotes-Resource.json), [multiple-piece rate behavior](https://developer.fedex.com/api/en-us/catalog/rate/v1/docs.html).

## UPS

Rating and creation send an actual `Shipment.Package` array. Each entry carries its dimensions, weight, declared value and package-level signature option. `NumOfPieces` is not used as a small-parcel count; the current rating schema describes it for freight pallets. Negotiated shipment `TotalCharge` is used once.

Creation requires exactly one original ZPL label and unique tracking number in every returned `PackageResults` entry. The schema supplies no package-sequence/reference echo in that response, so ShipSimple preserves its array order and each label's returned tracking association. Domestic package references add the box number. Staff must match the original printed weight/reference to the box before attachment. Duplicate label bytes, missing labels, count mismatches and unexpected high-value paperwork require reconciliation.

Void uses the saved `ShipmentIdentificationNumber` without a package-tracking filter and applies to the whole shipment. A confirmed void does not guarantee a refund. The existing 203 DPI restriction and per-box $999 high-value website fallback remain in force.

Sources: UPS-owned [Rating specification](https://github.com/UPS-API/api-documentation/blob/main/Rating.yaml) and [Shipping/void specification](https://github.com/UPS-API/api-documentation/blob/main/Shipping.yaml).

## DHL Express

The rate `packages` array and creation `content.packages` array contain every box. The USD `BILLC` shipment total is used once. Shipment protection uses the sum of per-box declared values; customs value remains separate.

Creation assigns every box a numeric `referenceNumber` and requests `getAdditionalInformation` with `linkLabelsByPieces`. It matches response `packages[].referenceNumber`/`trackingNumber` to each label document's `packageReferenceNumber`. Every box must have exactly one separately mapped original ZPL artifact with distinct bytes. Unlinked/combined labels or missing/duplicate mappings require reconciliation. The existing A6 image-fit acceptance gate remains required for 4 × 6 stock.

The MyDHL REST API provides pickup cancellation, which is not shipment-label cancellation. ShipSimple does not substitute that operation for a shipment void. Staff use MyDHL or carrier support and reconcile billing.

Sources: [MyDHL API overview](https://developer.dhl.com/api-reference/dhl-express-mydhl-api?language_content_entity=en), [current 3.3.4 specification](https://developer.dhl.com/sites/default/files/2026-10/dpdhl-express-api-3.3.4.yaml), especially Package, PackageRR, CreateShipmentResponse and the `linkLabelsByPiecesShipmentResponse` example.

## USPS

The current Prices and Labels operations used here describe one package. ShipSimple can compare the sum of **separately obtained** prices for all boxes only when the same mail class and price basis are available for every box. It does not represent that sum as a USPS master shipment discount or reuse one tracking label on multiple boxes.

Automatic multi-box USPS purchase is gated to the website workflow in this release. Independent billable label requests would need persistent per-box progress and recovery before safe batching. USPS explicitly warns that repeating a creation request with the same `X-Idempotency-Key` creates another label. Cancellation/refund outcomes are per label; `DISPUTED` means a refund request, not an approved refund. Website completion records must retain every box's separate tracking reference.

Sources: [Domestic Prices specification](https://developers.usps.com/sites/default/files/apidoc_specs/domestic-prices_18.yaml), [International Prices specification](https://developers.usps.com/sites/default/files/apidoc_specs/international-prices_11.yaml), [Domestic Labels specification](https://developers.usps.com/sites/default/files/apidoc_specs/labels_17_0.yaml), [International Labels specification](https://developers.usps.com/sites/default/files/apidoc_specs/international-labels_6_0.yaml).

## Verification boundary

The optional **browser helper** can assist with multi-box website quotes using an existing carrier login. It fills existing, visibly numbered box rows and reads only an explicit whole-shipment USD total with the matching count. For single-package website forms, staff can quote each selected box, review the same service and account/retail basis for every box, then explicitly import the exact sum. These separate prices can differ from a native carrier multi-piece discount. Purchase using the same workflow priced. In the one-tab workflow, the clerk requests the carrier quote and controls label purchase and printing. See [helper setup and limits](../browser-helper/README.md). Signed-in account layout trials remain required.

`tests/multi-box-carriers.test.mjs` exercises native request arrays, shipment totals, per-box options, aggregate customs checks, master cancellation, strict label/tracking mapping and incomplete-response recovery using synthetic official-schema fixtures. It does not establish live account prices, carrier acceptance, physical Zebra output or a successful refund. Check a representative two-box shipment against each actual account and inspect every original label before enabling counter use.
