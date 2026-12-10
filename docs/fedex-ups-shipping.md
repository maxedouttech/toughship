# FedEx and UPS shipment creation

Official specifications checked October 21, 2026: [FedEx Ship API](https://developer.fedex.com/api/en-us/catalog/ship/v1/docs.html), its [current OpenAPI schema](https://developer.fedex.com/wirc/json/api_groups/Ship/Shipment-Resource.json), and the [UPS-owned Shipping specification](https://github.com/UPS-API/api-documentation/blob/main/Shipping.yaml). Authentication uses each carrier's documented client-credentials API, separately from website logins.

These adapters are **billable shipment creation**, separate from the rate adapters. ToughShip saves the job and verifies the linked register payment before calling `createShipment`. Exactly one create request is made. No automatic retries, fallback purchases, automatic voids, pickups, or POS payments occur inside these modules. A customer reference is correlation information, not a documented carrier idempotency guarantee.

## FedEx

Production host `https://apis.fedex.com`, sandbox `https://apis-sandbox.fedex.com`. Create with POST `/ship/v1/shipments`; cancel with PUT `/ship/v1/shipments/cancel`. A linked shipping account, Ship API permission and any FedEx production/label certification applicable to the integration are required before live use. Existing Rate API access does not establish shipping approval.

All custom boxes are sent in one synchronous request using the selected service, full contacts and addresses, ship date, pickup basis, packed weight, dimensions, declared value, signature choice and a saved customer reference. Label response mode is `LABEL`, format `ZPLII`, stock `STOCK_4X6`. FedEx explicitly supports 203 and 300 DPI in `labelSpecification.resolution`. Fractional dimensions use the same upward whole-inch conversion as the rate adapter. Canadian shipments identify each custom box as a carton. See [multi-box behavior](multi-box-carriers.md) for strict piece/label mapping and whole-shipment cancellation.

International goods require actual item quantities, HS codes, manufacture countries, unit values, unit weights, invoice number/reason, and a verified export compliance statement. No ITN or FTR exemption is invented. Duties are explicitly billed to the recipient. Commercial invoice PDF is requested inline. Documents preserve their actual description/value and are not represented as merchandise. Carrier/country-specific tax IDs, commodity restrictions, export filings and additional documentary requirements still need the carrier's approval; this adapter does not file AES/EEI or certify admissibility.

Original inline carrier ZPL and PDF bytes are preserved. Tracking/service/date/label failures after sending creation become `PURCHASE_UNKNOWN`. Safe returned tracking identifiers are attached as `error.recovery` for the encrypted journal and manual reconciliation. A missing invoice after a goods shipment also needs reconciliation, because the shipment may already exist. Cancellation requires `output.cancelledShipment === true`; a cancellation confirmation is not a refund promise.

## UPS

Production host `https://onlinetools.ups.com`, sandbox `https://wwwcie.ups.com`. Create with POST `/api/shipments/v2409/ship`; void with DELETE `/api/shipments/v2409/void/cancel/{ShipmentIdentificationNumber}`. The linked account must have Shipping authorization. The selected service, ship date, full contacts/addresses, custom box, packed dimensions/weight, declared value and package-level signature code are preserved. Reference numbers are package-level for US/US and shipment-level internationally. City/state/postal validation is requested; UPS notes this is not full street validation.

For a ZPL printer at 203 DPI, the adapter requests native 4 × 6 ZPL. At 300 DPI it requests the carrier’s GIF image and converts the checked black-and-white original for the tested 4 × 6 ZPL queue. Windows image-printing queues also request GIF. [UPS at 300 DPI](UPS-300-DPI.md)

UPS high-value control reports use a separate thermal/HTML format. Declared values of $999 or more are routed to the UPS website during preparation so required handoff paperwork is not silently omitted; the declared value is never lowered to bypass this restriction. Unexpected high-value paperwork returned after creation requires manual reconciliation.

International goods request invoice form `01` with itemized actual values, HS codes, manufacture countries and the actual export purpose. Sender/recipient email contacts are required. DAP and default receiver billing match the selected recipient duty payer; [UPS documents receiver billing when no other duty selection is made](https://es-us.ups.com/us/en/shipping/international-shipping/international-shipping-costs). UPS may recover unpaid recipient charges from the shipper. Paperless enrollment is not assumed; returned invoice PDFs must be reviewed and printed as required. Supplied AES ITNs are refused with a carrier-website fallback because the canonical request does not contain all fields needed for UPS EEI filing; the ITN is never silently dropped.

UPS must return the shipment identification number and the original inline label in the requested format. A USD negotiated total is preferred. If UPS returns only its documented published shipment charge, that charge is labeled with a warning; absent/non-USD totals remain unknown, never converted. Void success requires both the general response status and summary status to report success. Refunds are not guaranteed.

## Failure handling and verification

Every transport, HTTP or parse failure after a creation attempt is conservatively `PURCHASE_UNKNOWN`, including an unreadable or incomplete successful response. The encrypted job journal must prevent repeat creation and direct a manager to reconcile the carrier account by job reference/tracking. OAuth/input failures before the create call do not assert that a shipment was bought. Void transport ambiguity is `VOID_UNKNOWN` and needs reconciliation as well.

`tests/fedex-ups-shipping.test.mjs` uses synthetic official-schema fixtures only. It checks actual transaction endpoints, one-attempt behavior, signatures, declared value, contact/customs data, stock/DPI, original bytes, missing/URL-only labels, account charges, secret redaction, recovery identifiers and cancellation confirmations. No live credentials, carrier purchases, label certification, physical printing, barcode scans or refunds were exercised during development.
