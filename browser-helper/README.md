# ShipSimple Carrier Helper

This optional local Edge/Chrome extension uses the carrier tabs where staff already signed in. It fills supported quote fields and sends clearly identified visible USD price candidates to the local ShipSimple counter for review. It does not submit any carrier form or buy a label.

Version **0.2.1** supports **1–20 boxes using existing carrier website logins**, without API credentials or new carrier accounts. The local Windows ShipSimple app is required; the hosted preview does not expose the local helper connection.

## One-time setup on this PC

1. Start ShipSimple and keep **one** tab open at `http://127.0.0.1:4173`.
2. In Edge open `edge://extensions`, or in Chrome open `chrome://extensions`.
3. Turn on **Developer mode**, choose **Load unpacked**, and select this `browser-helper` folder (the folder containing `manifest.json`). Pin the extension so its button is easy to find.

For an update, load the `browser-helper` folder from the new permanent Windows package, or replace the existing installed folder and click **Reload** on its extension card. Check that the card shows **0.2.1**. Keep the installed folder in place. The update adds no permissions.

No extension-store account is needed for this local installation. Browser policy may prevent unpacked extensions on a managed PC.

## Quote one box

1. Enter the package in ShipSimple. Open **Browser helper** and choose **Prepare this shipment**.
2. Open a carrier's official quote page and sign in directly there. Click the extension, then **Fill package details**. Check all fields, units, options and address lines. Unrecognized fields stay manual.
3. Click the carrier's own button to get a quote. In that **same carrier tab**, when its results appear, click the extension and choose **Read visible USD prices**. Fill is mandatory before Read; preparing another package requires Fill and a fresh quote again.
4. Return to **Browser helper** in ShipSimple. Check the captured service, evidence and final USD total for this exact package. Import one reviewed quote, then select it in the carrier list to calculate the customer price.

Packages and captured rates expire after 10 minutes. Preparing changed details discards earlier captures. If results are unclear, enter the quote manually.

## Quote multiple boxes

Enter each packed box's actual weight and dimensions in ShipSimple and prepare the shipment once. All boxes must share the recipient, ship date, service and shipping options.

**A carrier form with multiple boxes:** add exactly the required number of carrier box rows yourself, with visible Box/Package 1 through N labels. In the extension choose **All N boxes together**, then Fill. Check all fields and request the quote on the carrier site. Keep the package weights and sizes visible when using Read. The helper accepts only a clearly labeled whole-shipment USD total with the matching box count. It never adds rows or substitutes the first box's cost. An unrecognized form or a result page hiding all package details needs manual entry or separate box quotes.

**A carrier form that quotes one box at a time:** choose **Box 1 of N (quote separately)**, Fill, check the form and request a fresh quote on the carrier site. Use Read, then return to ShipSimple to review and save the price for that box. Repeat for Box 2 and the remaining boxes, using the same carrier, service, price type and extras. The popup remembers the last successfully filled box while its worker remains active; switching boxes requires Fill again. The new box's actual weight is always used.

ShipSimple cannot import an incomplete group. After every box has a reviewed cost for the same service and account/retail basis, it shows the sum and each component. Check every box and explicitly choose **Use combined shipment total**. Store markup and handling apply once after selecting the service. Separately quoted postage may differ from a native multi-piece discount. Purchase using the same separate-box or grouped workflow that you priced, and check its final cost.

A new reviewed box cost invalidates an older imported combined price. **Start fresh helper quotes** in the setup details clears the current capture list, reviews and totals. Changing shipment details or expiry also requires fresh quotes. The bounded list holds up to 80 captures per prepared shipment.

After the customer pays in Silver, buy and print on the carrier website. Save website completion in ShipSimple with one Silver ticket and a tracking reference for each box. The helper does not buy, pay, print or retrieve labels.

The carrier-tab pairing is kept only in the extension worker's memory. If the browser suspends/restarts the worker, use **Fill package details** again and request a fresh quote. This intentionally fails closed without adding storage access. Where clearly labeled package fields remain visible on the results page, Read rejects mismatched ZIP codes, country, US-unit weight/dimensions and ship date. Hidden summaries and unsupported widgets still require staff review; the helper cannot prove that every visible rate was recalculated by the carrier.

## Customer sender and return address

When a customer sender or return address is entered in ShipSimple, the helper receives only a `customReturnAddress: true` flag. It never receives that customer's name, phone number, or return address. Store settings remain the physical shipping origin used for rates.

The local app blocks older helpers from receiving these shipments. Reload/update the unpacked helper to **0.2.1** before using customer return details; replacing the Windows app alone does not reload an extension already open in the browser. Shipments without customer return details remain compatible with the older helper.

**Enter/check store ship-from and customer return address separately on carrier website.** The helper leaves from/origin/sender/shipper fields untouched for these shipments, because carrier websites may use those labels for different address purposes. It can still fill supported destination and box fields. Read checks those supported fields; it does not claim to verify the manually entered ship-from or return address. Check both addresses yourself before requesting a fresh quote and again before purchasing the label.

## Access and limits

The extension has `activeTab` and `scripting` permissions for the carrier tab only when staff click its button, plus access to the exact local counter at `http://127.0.0.1:4173`. It reads visible quote-card text, not passwords, cookies, tokens, or private carrier APIs. Communication with ShipSimple runs inside that local page and retains its session and CSRF checks. No external service receives data from this extension except the carrier pages staff are already using.

It never clicks login, get-quote, purchase, payment, checkout, print, or label buttons. Its read step does not establish account-rate eligibility or guarantee the captured number is a final total: staff must check it. Foreign/ambiguous currencies and cards with multiple different prices are rejected.

Supported generic labels and service-name patterns cover DHL Express, FedEx, UPS and USPS; carrier layouts differ. Real signed-in forms and results need a supervised trial on this store's accounts before claiming all four work. Hidden package summaries, custom widgets, frames, untranslated pages, packaging presets and extras can require manual entry. Website changes can require a helper update. Use only with the carrier authorization obtained for this workflow.

For the first USPS trial, sign in directly to Click-N-Ship, prepare a two-box shipment in ShipSimple, and test separate Box 1 / Box 2 quotes with clearly visible measurements and USD service prices. Verify each imported amount against the page and confirm the combined cost plus 20% customer markup. Stop before payment/purchase for the quote-only trial. This live account trial remains unperformed; the owner chose to do it later.

An October 21, 2026 check of the UPS public calculator showed result tiles with delivery dates and dollar amounts, but no visible service names or explicit USD. The helper deliberately does not import those tiles. That observation is not a test of the store's signed-in UPS account pages.
