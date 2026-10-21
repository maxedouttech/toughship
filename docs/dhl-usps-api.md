# DHL Express and USPS rate connections

These server-side adapters only obtain shipping prices. They have no label, payment, shipment-creation, pickup-booking, or tracking-write operation. Carrier website passwords are not API credentials. No account-specific rate or production credential has been supplied for live verification.

## DHL Express

Use an active DHL Express shipping account and MyDHL API access approved by DHL. Store `environment` (`production` or `sandbox`), `username`, `password`, and the nine-digit `accountNumber` in the local credential vault. Obtain the API username/password through the DHL developer onboarding process. These are separate from a MyDHL website login. The account must be authorized for rating, billed in USD, and applicable to the shipping origin.

The adapter calls `POST https://express.api.dhl.com/mydhlapi/rates`, or `/mydhlapi/test/rates` for sandbox, using HTTPS Basic authentication. A single package uses imperial pounds/inches, the account as shipper/payer, full rating address fields, and the store's IANA time zone. DHL needs a local shipping timestamp; a same-day quote uses current local time plus 30 minutes, and a future-date quote uses noon. The API permits dates only up to 10 days ahead. The API decides service availability and cutoffs. An estimated delivery date is shown only if DHL returns one.

Use the carrier's `totalPrice` entry with `currencyType: BILLC` and `priceCurrency: USD`. This is the billed account total, including the carrier's quoted charges. Do not substitute the public currency/rate (`PULCL`), freight breakdown, or converted foreign currency.

International goods include `monetaryAmount` with `typeCode: declaredValue` based on the contents/customs value. Optional goods protection separately requests service `II` and `insuredValue` in USD; a result is accepted only if DHL returns that service in the priced USD billing breakdown. Protection for documents and explicit signature options currently require the carrier website because their eligible service mapping has not been verified for this account. They fail closed rather than silently removing the option. Long addresses with street lines over DHL's 45-character limit also require correction or website confirmation.

DHL customs, brokerage, taxes, and destination charges are excluded. This is not a landed-cost calculation. Services and prices remain subject to full address validation, tender cutoff, correct contents, and carrier inspection. Only DHL Express is covered; DHL eCommerce is a different product.

## USPS

Create a USPS Developer Portal account and application authorized for **Domestic Prices 3.0**, **International Prices 3.0**, and OAuth. Follow USPS Business Customer Gateway onboarding, including the relevant CRID/MID and business administrator approval where USPS requires it. Store `environment`, `clientId`, `clientSecret`, and `pricingType` (`RETAIL`, `COMMERCIAL`, or `CONTRACT`) locally. For `CONTRACT`, also supply the EPS `accountNumber` associated with the contract. The adapter sends `accountType: EPS` only for contract requests.

Production endpoints:

- `POST https://apis.usps.com/oauth2/v3/token` with JSON client credentials grant.
- `POST https://apis.usps.com/prices/v3/total-rates/search`.
- `POST https://apis.usps.com/international-prices/v3/total-rates/search`.
- `POST https://apis.usps.com/international-prices/v3/base-rates-list/search` when no optional international extras are selected. This avoids the total-rates operation's documented enumeration of all eligible extras when none are specified.

Sandbox uses `https://apis-tem.usps.com` with the same paths. Credentials and tokens are not cached or logged by these adapters. USPS Web Tools APIs are not used.

Three supported classes are queried concurrently per search: Ground Advantage, Priority Mail, and Priority Mail Express for domestic packages; First-Class Package International Service, Priority Mail International, and Priority Mail Express International for international packages. Global Express Guaranteed is omitted because the current USPS specification describes it as suspended. Restricted-content services such as Media Mail, presort, Connect, and carrier-supplied flat-rate packaging are not assumed eligible.

The selected response must match the mail class, ordinary own-box single-piece rate ingredients, and requested price basis. The adapter rejects flat-rate, cubic, presort, and domestic destination-entry-discount alternatives. USPS international single-piece ISC rates are allowed because the official pricing response uses the ISC designation. `totalPrice` includes `totalBasePrice` and all requested extras; `totalBasePrice` already includes base fees and is only used without paid extras when the API omits `totalPrice`. Charges are never recomputed from the lower freight component. USPS Prices amounts are USD; contradictory foreign-currency fields are rejected.

Published retail/commercial prices are explicitly labeled. Commercial pricing requires an eligible postage purchase method; the API does not turn a website login into a negotiated rate. Contract requests require an EPS account and a response actually marked `CONTRACT`. USPS may otherwise return published prices; these are rejected as contract quotes.

Domestic selected extras use the documented codes: Tracking `920`; Priority Mail Express PO to Addressee `986`; Signature Confirmation `921`; Express Signature Requested `981`; Adult Signature `922`; Insurance up to $500 `930`, above $500 `931`, and Express Merchandise Insurance `925`. The declared protection amount is sent as `itemValue`. A returned quote must confirm each requested paid/coverage extra and its valid price; unavailable services are omitted. International protection requests `930` or `931` where USPS offers it. International signature requirements are unsupported and require the USPS website. Unrequested paid extras are rejected. A service may be unavailable for the destination, size, value, contents, or extras.

International customs duties, taxes, brokerage, and destination charges are excluded, and `requestDutiesTaxesFees` is false. Prices APIs do not establish delivery promises, so no USPS delivery date or transit estimate is invented. All rates still require correct package details and confirmation when purchasing postage.

## Verification and sources

Automated tests inject realistic official-schema fixtures to check request fields, time zones, totals, options, packaging, USD-only handling, published/contract basis, and sanitized errors. They do not establish live account acceptance or negotiated price parity; those require the business's approved API credentials and comparison to actual carrier website quotes before counter use.

Official sources checked October 21, 2026:

- [MyDHL API overview, access, authentication, and environments](https://developer.dhl.com/api-reference/dhl-express-mydhl-api?lang=de&language_content_entity=en).
- [MyDHL API 3.3.4 OpenAPI specification](https://developer.dhl.com/sites/default/files/2026-10/dpdhl-express-api-3.3.4.yaml), including `/rates`, RateRequest, Rates, AddressRatesRequest, ValueAddedServicesRates, and PackageRR.
- [DHL guide confirming II as Shipment Insurance](https://developer.dhl.com/sites/default/files/2026-03/DHL%20EXPRESS%20-%20MyDHL%20API%20-%20SOAP%20Developer%20Guide%20-%20v2.41.pdf). The adapter itself uses REST, not SOAP.
- [USPS API catalog](https://developers.usps.com/apis) and [USPS Getting Started](https://developers.usps.com/getting-started).
- [USPS official OAuth and Prices examples](https://github.com/USPS/api-examples).
- [Domestic Prices 3.0 specification](https://developers.usps.com/sites/default/files/apidoc_specs/domestic-prices_18.yaml), including TotalRatesQuery, TotalRatesExtraServices, PriceType, RateListQuery, and RateOption.
- [International Prices 3.0 specification](https://developers.usps.com/sites/default/files/apidoc_specs/international-prices_11.yaml), including InternationalRateListQuery, TotalRatesQuery, InternationalPriceType, and RateOption.
