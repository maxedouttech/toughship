# DHL and USPS label creation

This feature creates a real carrier shipment or postage label after the application verifies manager authorization, a fresh quote, and the staff member's explicit confirmation that the customer has paid in Silver. It does not charge Silver. Real carrier billing is separate. Production shipping remains disabled until enabled in manager setup. The functions in these modules are internal server adapters; the calling API must enforce those guards and persist the job before calling them.

No production credentials were available during implementation. Tests use synthetic fixtures and an injected fetch function. They establish request mapping and failure behavior, not live carrier acceptance, billing parity, barcode readability, or physical Zebra ZD421 printing.

Both modules export a synchronous, network-free `validateShipment(shipment, credentials, options)` used during shipment preparation before staff collect payment. Creation invokes the same validator again before sending anything.

## Shared safeguards

- Validate service, label settings, addresses, contact data, and customs fields before sending a create request.
- Never retry a shipment/label POST automatically. Network failure, timeout, server error, or an incomplete/unreadable successful response becomes `PURCHASE_UNKNOWN`. Reconcile the job in the carrier account before buying again. If a tracking number was received, `error.recovery` preserves it for the server's reconciliation record.
- Never invent tracking, postage, a label image, a customs document, an HS classification, an ITN/exemption, a delivery date, or a refund confirmation.
- Retain original carrier ZPL without image conversion, scaling, or barcode changes. Preserve every returned customs artifact; an unrecognized artifact makes the result require reconciliation.
- Return PDF invoices/customs documents separately for paper printing when the carrier provides them. ZPL may contain several label/customs segments; print every segment, not just the first `^XA ... ^XZ` block.
- Secrets and provider error bodies never become user-facing errors. All network destinations are fixed official HTTPS endpoints, with redirects disabled and bounded response sizes.

## DHL Express

`POST https://express.api.dhl.com/mydhlapi/shipments` creates a shipment; sandbox uses `/mydhlapi/test/shipments`. Use approved MyDHL API username/password and the linked nine-digit shipping account. Account access must include shipment creation. The chosen product code comes from the saved quote. The adapter supplies accurate shipper/recipient contacts, recipient-paid imports (`DAP`), packaging, customs/invoice data, and optional goods protection `II` where requested. Explicit signature options and protection for documents are currently unsupported and fail before creation.

`pickup.isRequested` is always false. Creating a label does not request a new pickup. Existing scheduled pickups and counter drop-off remain the store's responsibility.

The current official API supports ZPL output and printer DPI values `200` and `300`; the 203-DPI Zebra setting maps to DHL's nominal `200` value. DHL's default `ECOM26_84_001` must not be assumed suitable for 4 × 6 stock. The compact `ECOM26_A6_002` template is A6, nominally 105 × 148 mm, which is **not exactly 4 × 6 inches**. Official current documentation does not establish a guaranteed exact 4-inch image fit. Production creation fails with `LABEL_VALIDATION_REQUIRED` before the POST unless the calling server supplies the trusted manager policy `options.dhl4x6Validated === true` after a sandbox label has been physically tested on the actual printer and stock. That policy must never come directly from the customer's buy request.

The normalized label's `widthInches: 4` and `heightInches: 6` describe the requested destination stock. Its separate `templateMedia`, `templateWidthInches`, and `templateHeightInches` explicitly retain the A6 distinction, and every result includes the fit warning. The original ZPL is unchanged. A passing automated test cannot enable this physical acceptance policy.

Output requests split transport labels from waybills and request a separate PDF commercial/proforma invoice for international goods. Original invoice PDFs are retained; missing invoices after a goods shipment has been created require reconciliation. Only an actual USD `BILLC` `shipmentCharges.price` becomes `carrierChargeCents`; otherwise it is null and staff must reconcile the carrier invoice.

The current MyDHL REST API has **no shipment cancellation endpoint**. Its DELETE operation cancels pickups only. `voidShipment` therefore throws `VOID_UNSUPPORTED` without sending anything. Staff must check or cancel the shipment through MyDHL or DHL support and reconcile billing separately. ShipSimple never calls pickup cancellation as a substitute for voiding a shipment.

## USPS

USPS requires approved access to OAuth, Payments 3.0, Domestic Labels 3.0, and International Labels 3.0, a funded/enrolled EPS payment account, and the business identifiers used by that account. In addition to the rate credentials, save `crid`, `mid`, `manifestMid`, and EPS `accountNumber`. CRID is numeric; MID and manifest MID are six or nine digits. This initial integration uses the same business for `PAYER` and `LABEL_OWNER`; contract pricing also specifies the same business as `RATE_HOLDER`. A business needing a different payer or owner must complete that carrier onboarding and a matching integration first.

Endpoints:

- `POST /oauth2/v3/token`: client credentials grant.
- `POST /payments/v3/payment-authorization`: explicit EPS roles, CRID, MID, manifest MID, and account number.
- `POST /labels/v3/label`: domestic label.
- `POST /international-labels/v3/international-label`: international label.
- `DELETE /labels/v3/label/{trackingNumber}` or `/international-labels/v3/international-label/{trackingNumber}`: cancel an unused label or submit the carrier's refund process.

Production host is `https://apis.usps.com`; sandbox host is `https://apis-tem.usps.com`. Payment authorization is sent in `X-Payment-Authorization-Token`. Label format is explicitly `ZPL203DPI` or `ZPL300DPI`, `4X6LABEL`, with no separate receipt requested domestically. The preferred `Accept: application/vnd.usps.labels+json` returns base64 carrier images; a bounded multipart fallback preserves metadata, binary label ZPL, and separate PDF artifacts.

**USPS create is not idempotent.** Its current specification explicitly warns that reusing `X-Idempotency-Key` on label creation generates another label and may create multiple labels linked to the UUID. The adapter derives a stable UUID from the job reference for carrier reconciliation/reprint association only. It never treats that UUID as retry protection. The application must persist unknown outcomes and prevent repurchase until reconciled.

The saved quote must retain private `carrierOptions` with the exact `rateIndicator`, `processingCategory`, `destinationEntryFacilityType`, and actual price basis. The adapter refuses to invent missing pricing ingredients. Domestic signatures/protection use the same explicit carrier extras as the rate request. International signatures remain unsupported. Insurance/protection requests include `packageOptions.packageValue`.

The Labels APIs have no input field for choosing a pricing `priceType` or SKU. The Payments API's `RATE_HOLDER` role determines whose rates apply. To avoid buying a different price basis than the customer quote, automatic creation requires both the configured pricing type and the saved quote's actual price type to be `CONTRACT`, using the same EPS account as the explicit `RATE_HOLDER`. Published retail/commercial rates remain available for comparison, but their labels must be bought on the USPS website. The application does not silently use an EPS account price for a retail/commercial quote. This restriction is validated before staff collect payment.

International labels require a complete USPS customs form, including actual AES ITN or exemption, accurate invoice number, items, HS codes, country of manufacture, total item values and total item weights. USPS restricts item descriptions to 30 characters and invoice numbers to 15 characters; longer data must be corrected, not silently truncated. No export exemption is preselected. The recipient pays duties/taxes; prepayment is false. International documents that cannot satisfy USPS's required customs form/value rules require the carrier website.

USPS metadata `postage` excludes extra-service fees. When no package fees are returned, the adapter sums the actual returned postage and extras in exact cents. The schema does not make clear whether separate package `fees` are already included in `postage`, so those cases return `carrierChargeCents: null` and an explicit reconciliation warning instead of guessing or double-counting.

A DELETE response must match the saved tracking number and return `CANCELED` or `DISPUTED`. The adapter returns `voided` or `refund_pending` respectively. `DISPUTED` means the refund was requested, not approved; `refundConfirmed` remains false even when label cancellation is confirmed. A missing/unknown status or lost DELETE response becomes `VOID_UNKNOWN` and requires account verification.

## Official sources checked October 21, 2026

- [MyDHL API access and environments](https://developer.dhl.com/api-reference/dhl-express-mydhl-api?lang=de&language_content_entity=en).
- [MyDHL REST 3.3.4 OpenAPI](https://developer.dhl.com/sites/default/files/2026-10/dpdhl-express-api-3.3.4.yaml): CreateShipmentRequest/Response, outputImageProperties, customs exportDeclaration, and the complete path list showing pickup-only DELETE.
- [USPS Domestic Labels 3.0 specification](https://developers.usps.com/sites/default/files/apidoc_specs/labels_17_0.yaml): LabelRequest, ImageInfo, vendor response, multipart response, exact X-Idempotency-Key warning, cancellation.
- [USPS International Labels 3.0 specification](https://developers.usps.com/sites/default/files/apidoc_specs/international-labels_6_0.yaml): InternationalLabelRequest, InternationalCustomsForm, ShippingContents, InternationalLabelMetadata, ZPL formats, and cancellation status.
- [USPS Payments 3.0 specification](https://developers.usps.com/sites/default/files/apidoc_specs/payments_5_0.yaml): transaction roles and account authorization.
- [USPS official API examples](https://github.com/USPS/api-examples): OAuth, EPS authorization, domestic/international label operations.
