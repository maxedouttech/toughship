# ShipSimple counter

A simple counter workspace for comparing **staff-entered** DHL Express, FedEx, UPS and USPS quotes, adding the store's markup, and showing a clear price to enter in NCR Voyix Silver.

## Start locally

Requires Node.js 22 or newer. No package installation is needed.

```powershell
cd C:\Users\maxwa\Documents\ShipSimple\shipsimple-counter
node server.mjs
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). The server listens only on this computer. Run `npm test` for the calculation and validation checks.

## Counter walkthrough

1. Open **Store setup**. Enter the store ZIP, markup percentage and any handling fee. These settings stay in this browser. The prototype has no manager login or role protection; anyone using it can edit them.
2. Enter the packed weight, outside dimensions, destination, ship date and relevant options. Choose **Compare carrier quotes**.
3. Open a carrier and sign in on its official website with the store's business login. **Copy package details** provides a reference; it does not fill the carrier's form. Match the full address, package, pickup/drop-off method, extras and service on each carrier site.
4. Enter the service name and the carrier's **final USD total**, including applicable fees and selected extras. Mark whether it is business/account or retail/public pricing. Check any other carriers you want to compare.
5. Select a quote. Review the customer price, then **Copy price for Silver**. Enter it in the store's shipping item in Silver. POS tax is handled separately in Silver.
6. Use **Start next package** to clear the current customer before beginning another.

The percentage is **markup on carrier cost**: a $10.00 quote plus 20% becomes $12.00, before any handling fee or POS-applied tax. This is not a 20% profit margin. The owner should confirm and save the actual pricing rule.

## What this version does

It opens official carrier sites, validates package inputs, compares the quotes staff enter, calculates markup in cents, and copies the customer price or a shipping note. Quotes expire here after **20 minutes**; recheck the carrier before using an expired quote. Changing package details clears entered quotes so an old price cannot be used for a different package. "Lowest" means lowest of the valid quotes entered, not all available carrier services.

Only store settings are persisted by the app. Shipment details and quotes stay in the current tab's memory and are lost on reload. Copied details use the operating system clipboard. Carrier sites have their own data handling and login sessions.

**Live rates, carrier form filling, label purchases, payments and automatic POS entry are not connected.** This workspace does not determine carrier eligibility, validate full addresses, or guarantee delivery or the carrier's final invoice. International shipments require full customs details and confirmation of who pays duties and taxes; these may be additional to the displayed shipping charge. All amounts entered here must be USD.

Any owner-private hosted preview is for review. It is not a staff deployment: this prototype has no application login, manager permissions or production account connections.

## Silver setup

NCR's [Silver Essentials item documentation](https://docs.ncrvoyix.com/restaurant/silver-essentials/using/working_with_items) supports **Prompt for Price at POS**. If the store's exact Silver edition supports it, have the manager create a Shipping item, or one item per carrier, with that setting and the appropriate tax category. Confirm the edition, device and permissions before relying on this workflow. [NCR Voyix support](https://ncrvoyix.com/support) lists Silver Essentials/Aloha Cloud support at **877-270-3475**. Direct ticket integration requires separate verification with NCR.

## Official links and live-rate prerequisites

Sources checked October 21, 2026. Existing website logins do not automatically grant API access.

| Carrier | Staff website | Requirements for a future live integration |
| --- | --- | --- |
| DHL Express | [MyDHL+](https://mydhl.express.dhl/us/en/home.html) | Active Express account, developer onboarding and DHL-issued [MyDHL API credentials](https://developer.dhl.com/api-reference/mydhl-api-dhl-express?language_content_entity=en). |
| FedEx | [Rate calculator](https://www.fedex.com/en-us/online/rating.html) | Developer project, associated shipping account, API credentials and [OAuth](https://developer.fedex.com/api/en-us/catalog/authorization/v1/docs.html). [Rate API](https://developer.fedex.com/api/en-us/catalog/comprehensive-rate/docs.html) supports account-specific rates. |
| UPS | [Shipping quote](https://www.ups.com/us/en/shipping/quote) | [Developer app and OAuth](https://developer.ups.com/get-started?loc=en_US), authorized account, and appropriate negotiated-rate request settings in the [Rating API](https://github.com/UPS-API/api-documentation/blob/main/Rating.yaml). |
| USPS | [Click-N-Ship](https://cns.usps.com/) | Business account through COP, app consumer key/secret and [OAuth onboarding](https://developers.usps.com/getting-started). Pricing is in the default API product; [contract rates](https://developers.usps.com/domesticpricesv3) require applicable authorization/account information. Labels need additional enrollment and a payment account. |

The [USPS public calculator](https://postcalc.usps.com/) shows retail pricing. USPS [retired legacy Web Tools on January 25, 2026](https://www.usps.com/business/web-tools-apis/); use its modern REST APIs for new work. No documented parcel-prefill link contract was established for these sites.

## Next implementation step

Add store authentication and manager permissions, then server-side carrier adapters using each business's authorized accounts. Keep API credentials in a server secret store; never put website passwords, API keys or secrets in this source, browser storage, or chat. Test production account quotes against the same carrier-site shipment before staff use. Confirm NCR's supported integration and commercial access for the exact Silver edition before implementing automatic POS transfer.
