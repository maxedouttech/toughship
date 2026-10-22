# Enter shipment details once

Use local **ShipSimple 1.14.1** and **Carrier Helper 0.9.1** in Chrome or Edge on the Windows 11 counter PC. Existing DHL Express, FedEx, UPS and USPS website sign-ins stay in that browser. No new carrier account or API account is required for this workflow.

## One-time manager setup

1. Start the updated Windows package. Keep one local counter tab open at `http://127.0.0.1:4173`.
2. Install or reload the package's `browser-helper` folder in `chrome://extensions` or `edge://extensions`. Confirm helper version **0.9.1**, pin its button, then reload the ShipSimple tab too.
3. Keep ShipSimple and every carrier quote tab in the **same Chrome or Edge profile**. A tab in another browser/profile cannot share this helper connection or its existing sign-in.
4. Click the helper beside the address bar. Set **Allow automatic quotes for** to **DHL** for a DHL-only trial, or choose the carriers you need. Click **Enable enter-once quotes**. The browser asks for optional access only to the selected carrier's origins, or all six when **All four carriers** is selected:

   - `https://mydhl.express.dhl/*`
   - `https://www.fedex.com/*`
   - `https://www.ups.com/*`
   - `https://wwwapps.ups.com/*`
   - `https://cns.usps.com/*`
   - `https://cnsb.usps.com/*`

5. Approve those listed sites to enable automatic quote forms for complete counter shipments. The browser remembers this permission until it is removed or the extension is removed. Declining leaves manual quotes and temporary per-tab helper copying available. No password, cookie, all-websites, downloads or printer permission is requested. These manager instructions stay inside **Carrier setup** in the counter.
6. Sign in directly on any carrier that asks. Staff complete passwords, MFA and CAPTCHA themselves. Never enter website passwords in ShipSimple or send them to chat.

The Windows app and extension are separate installations. Updating one does not update the other. The hosted review preview cannot operate the local helper or carrier tabs.

## Everyday use

1. Enter **Customer / sender** and **Ship to / recipient** separately. Check the recipient address, shipping day, home/business choice, service options, contents/customs information where required, and every packed box. The configured store remains the physical shipping origin.
2. Weigh and measure every box separately. **Add another box** supports up to 20 boxes going to the same recipient. Copying dimensions does not supply a weight. Add any packing charges in ShipSimple.
3. Set **Compare prices from** to **DHL**, another carrier, or **All four carriers**. When all required shipment details are complete and typing pauses, quotes start automatically. A DHL-only run fills only DHL. The helper checks one quote tab per selected carrier and opens a quote page if none is open. On a recognized form it fills supported fields, adds required clearly identified package rows, and uses an exact supported quote button to request fresh rates. It rechecks the current local plan before each automatic mutation.
4. Watch each selected carrier's progress. **Needs attention** means open that carrier tab, sign in or finish the unsupported field/security check directly, and check its details. Return to ShipSimple and use **Try again**, or use the manual method below. Other selected carriers can continue independently.
5. Compare matching services and customer totals side by side. Choose a service and **Use this price**. A carrier result must match the current route, date, supported options, value and all boxes before it can become a usable comparison price.
6. Collect the displayed customer total in Silver. Only then start **Buy & print labels**, enter the Silver ticket and confirm the exact payment. Staff still use the carrier's own purchase and print controls.

**Pause quotes** stops the current form-entry run. **Try again** resumes after you check the current shipment; changing shipment details permits a fresh automatic request after a typing pause. A new customer, changed shipment, payment protection, revoked carrier access, changed/closed page, lost local connection or expiry stops old work. Plans and helper captures last at most ten minutes. Runs are held in memory and do not silently resume an old run after the helper/browser restarts.

## Markup and multi-box totals

ShipSimple uses each box's full actual packed weight and dimensions. It never multiplies the first box's price to price the group. Extra or unclear existing carrier rows are left for staff attention rather than removed silently.

A matching automatic quote must provide a supported whole-shipment USD total for all boxes. The saved **20% markup** applies once to that combined postage cost; selected packing and any handling fee are added once. For example, **$100 postage + $20 markup + $5 packing = $125** before any Silver-applied tax. Do not add packing or markup again in Silver.

If a carrier's native form cannot handle the complete group, use the existing reviewed separate-box method: prepare the shipment in **Browser helper**, choose **Box 1**, Fill, obtain fresh carrier prices, Read, and save that box's reviewed cost. Repeat for every box using the same carrier, service, price type, date and extras. ShipSimple combines only a complete reviewed group. Alternatively, type a checked final all-boxes USD total and explicitly confirm its coverage. Separately quoted postage can differ from a native multi-piece rate; purchase using the same arrangement that was quoted.

## Supported-form limits

This release has **not** completed an end-to-end form-entry trial on the store's signed-in business-account layouts. Offline fixture tests show the guarded workflow; they do not prove compatibility with current account pages or account discounts. Earlier DHL/FedEx guest reader trials establish only the prior price-copying results described in their validation reports.

- **FedEx:** the inspected US guest calculator has a specific adapter for its visible route, shipping date, own packaging, home/business choice and numbered package controls. This basic estimate requires pickup, added liability, signature options and non-standard packaging to be off. Its supported baseline represents declared value **$0.00**. A positive declared value, unsupported country selection or unresolved address suggestion needs a manual check.
- **DHL:** a dedicated adapter follows the inspected MyDHL **Quick Quote** address, package and delivery-option steps. It fills available street/city/postal/state fields for the store and recipient, home/business choice, each own-box row, combined goods value and no added protection, then chooses the exact offered ship date. A new row's **My Own Package** choice is committed through its visible menu. DHL requires a positive goods value; enter the actual per-box declared values, or the applicable shipment customs value for international quotes. Country changes and unsupported address suggestions may need staff attention. Only the recognized quote wizard's scoped Update/Next actions are allowed; purchase/shipping wizards remain manual. Names and phone numbers absent from QuickQuote are not represented as filled label fields.
- **UPS/USPS:** complete, clearly labelled quote forms can use the guarded adapter, but the store's signed-in layouts remain unverified. The inspected UPS public estimator lacks required visible service/route proof; USPS requires sign-in. A button being available does not mean those pages can supply an automatic usable quote.
- **All carriers:** login/MFA/CAPTCHA, unfamiliar/custom controls, hidden or conflicting fields, metric/mixed units, unclear USD totals, unsupported customs or extras, insurance, signatures, carrier packaging and unresolved suggestions can require manual entry. There is no private carrier API, password reading or hidden carrier-model access.

Check the correct account, service, all boxes, dates, options and final cost on the carrier website before buying. The helper never presses Buy, Pay, Ship, Print, or a generic Next/Continue control. Requesting a quote is separate from purchasing a label. Carrier websites can change and need a future adapter update.

## Payment, printing and local records

The Silver payment confirmation gate is unchanged. ShipSimple uses a staff-entered ticket reference; it does not read Silver or verify the sale. The guided purchase record protects progress after staff confirm payment. Existing purchased labels should be reprinted when printing fails; do not buy a replacement to fix paper output.

Use the installed **Zebra ZD421** Windows queue and supported **4 × 6 inch** labels. USB or Bluetooth must already work through its Windows driver. Inspect every physical label, match it to its box/tracking number, and print/check required international documents. No digital test establishes physical print or barcode acceptance.

Local protected settings, shipment records, reports and backups continue to use the existing Windows-account storage. The new quote plan stays in memory and does not save carrier passwords or move local reports to a cloud service. Follow [the staff guide](Counter-Staff-Guide.txt), [guided purchase guide](Guided-Buy-Print.md) and [1.14.1 validation](Validation-Report-1.14.1.md).
