# FedEx and UPS rate adapters

Verified against official documentation on October 21, 2026. These modules request transportation estimates only. They do not buy shipping, produce labels, schedule pickups or submit customs declarations. Website credentials are not API credentials.

## FedEx

Sources: [Rate documentation](https://developer.fedex.com/api/en-us/catalog/rate/v1/docs.html), [current Rate OpenAPI schema loaded by that page](https://developer.fedex.com/wirc/json/api_groups/Rate/RateQuotes-Resource.json), [OAuth documentation](https://developer.fedex.com/api/en-us/catalog/authorization/docs.html), [API reference for signature and pickup enums](https://developer.fedex.com/api/en-td/guides/api-reference.html).

Production: `https://apis.fedex.com`; sandbox: `https://apis-sandbox.fedex.com`. POST `/oauth/token` using `client_credentials`, project API key and secret. POST `/rate/v1/rates/quotes` using the resulting bearer token and a linked account number. This integration supports the ordinary shipper client-credentials flow. Compatible/integrator and parent-child credential flows need their additional FedEx onboarding and are not implemented.

The request supplies every custom box, physical origin and destination, residential status, actual weight, shipping date and dimensions. FedEx requires whole-number dimensions; fractional inches are rounded upward and disclosed. `rateRequestType: ["ACCOUNT"]` requests account rates. Only an explicitly identified account rate and USD currency can produce a quote. `totalNetCharge` is used once; carrier surcharges are already in that total. Retail/list and duty-inclusive totals are never substituted. See [multi-box behavior](multi-box-carriers.md) for grouped requests and limits.

The package carries declared value when specified. Signature choices map to package `SIGNATURE_OPTION` with `DIRECT` or `ADULT`; services must confirm the requested option in their reply or are excluded. The actual service and destination may restrict these options. International goods include the actual description, value and country of manufacture. Missing manufacture country is an actionable error rather than an assumed US origin. International documents preserve their actual value, including zero. This is a preliminary transportation rate, not complete commodity classification or a customs filing.

`returnTransitTimes: true` requests carrier commitments. Only returned dates and transit text are displayed. Scheduled-pickup versus carrier-drop-off is explicit; neither path schedules a pickup or includes a separately requested pickup fee. International duties, taxes, brokerage and other import charges are expressly excluded. Rates remain estimates; carrier availability and final invoice can differ.

## UPS

Sources: [official current Rating OpenAPI specification](https://github.com/UPS-API/api-documentation/blob/main/Rating.yaml), [official OAuth client-credentials specification](https://github.com/UPS-API/api-documentation/blob/main/OAuthClientCredentials.yaml), [Rating API](https://developer.ups.com/api/reference/rating/product-info).

Production: `https://onlinetools.ups.com`; customer integration environment: `https://wwwcie.ups.com`. POST `/security/v1/oauth/token` with Basic client-ID/client-secret authorization and `grant_type=client_credentials`. POST `/api/rating/v2409/Shoptimeintransit` with a bearer token. `v2409` is the valid release in the current official specification. The API app needs Rating access, the shipper account linked to its owner, and account-based/negotiated-rate eligibility. This ordinary owner-is-shipper flow is not a multi-merchant OAuth authorization-code integration.

Requests include the shipper number, bill-shipper account, `NegotiatedRatesIndicator`, account classification `00`, physical addresses, residential indicator, custom packaging `02`, actual pounds/inches and the chosen shipping date. No specific service is requested so UPS can shop available services. Pickup basis is daily pickup `01` or customer counter `03` and is disclosed. The API call cannot book a pickup.

Only `NegotiatedRateCharges.TotalCharge` in USD becomes a quote. Public `TotalCharges` is never a fallback, and component/surcharge totals are not added to the already complete negotiated total. Missing negotiated access produces a clear account-setup error. Recipient import duties, taxes and brokerage are outside this comparison. `TaxInformationIndicator` is not requested and no duty-inclusive price is represented as transportation.

Requested declared value maps to package `DeclaredValue`. Package signature codes are `2` (signature) and `3` (adult); these differ from shipment-level codes. The request is explicit and the result reminds staff to preserve that option when buying the label. Actual account/service/country restrictions are handled by UPS, with carrier notices surfaced as review warnings.

International shipments carry the actual `InvoiceLineTotal`; this API's transit combination requires at least $1. Goods or documents below that value produce an explicit limitation error with a carrier-website fallback. The adapter never invents a customs value or drops the requested shipping date to get around this restriction. Returned dates are used only when requested and present, and are never calculated locally.

## Verification and operational limits

`tests/fedex-ups.test.mjs` injects `fetchImpl` and uses synthetic responses shaped from the official specifications. It verifies rate-only endpoints, exact rate-affecting request fields, account-versus-public selection, included surcharges, international values, signature handling, pickup basis, date absence, non-USD and malformed prices, and sanitized errors. OAuth tokens and secrets stay in request memory, are never returned in normalized results, and are not persisted by these modules. Tokens are requested per comparison rather than cached across credential changes.

Automated fixture tests do **not** establish account entitlement, sandbox connectivity, production pricing parity, customs admissibility, live transit availability or an actual carrier invoice. Before live counter use, the business owner must connect its approved API credentials and compare representative domestic/international packages against the same accounts and service options on each carrier's website. No live credentials were supplied during development.
