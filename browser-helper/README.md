# ShipSimple Carrier Helper

This optional local Edge/Chrome extension uses the carrier tabs where staff already signed in. It fills supported quote fields and sends clearly identified visible USD price candidates to the local ShipSimple counter for review. It does not submit any carrier form or buy a label.

The helper currently handles **one box only**. Preparing a multi-box shipment is blocked so it cannot capture a price for only the first box. For groups, enter every box directly on the carrier website and enter its final combined USD total in ShipSimple's website workflow.

## One-time setup on this PC

1. Start ShipSimple and keep **one** tab open at `http://127.0.0.1:4173`.
2. In Edge open `edge://extensions`, or in Chrome open `chrome://extensions`.
3. Turn on **Developer mode**, choose **Load unpacked**, and select this `browser-helper` folder (the folder containing `manifest.json`). Pin the extension so its button is easy to find.

No extension-store account is needed for this local installation. Browser policy may prevent unpacked extensions on a managed PC.

## Each package

1. Enter the package in ShipSimple. Open **Browser helper** and choose **Prepare this package**.
2. Open a carrier's official quote page and sign in directly there. Click the extension, then **Fill package details**. Check all fields, units, options and address lines. Unrecognized fields stay manual.
3. Click the carrier's own button to get a quote. In that **same carrier tab**, when its results appear, click the extension and choose **Read visible USD prices**. Fill is mandatory before Read; preparing another package requires Fill and a fresh quote again.
4. Return to **Browser helper** in ShipSimple. Check the captured service, evidence and final USD total for this exact package. Import one reviewed quote, then select it in the carrier list to calculate the customer price.

Packages and captured rates expire after 10 minutes. Preparing changed details discards earlier captures. If results are unclear, enter the quote manually.

The carrier-tab pairing is kept only in the extension worker's memory. If the browser suspends/restarts the worker, use **Fill package details** again and request a fresh quote. This intentionally fails closed without adding storage access. Where clearly labeled package fields remain visible on the results page, Read rejects mismatched ZIP codes, country, US-unit weight/dimensions and ship date. Hidden summaries and unsupported widgets still require staff review; the helper cannot prove that every visible rate was recalculated by the carrier.

## Access and limits

The extension has `activeTab` and `scripting` permissions for the carrier tab only when staff click its button, plus access to the exact local counter at `http://127.0.0.1:4173`. It reads visible quote-card text, not passwords, cookies, tokens, or private carrier APIs. Communication with ShipSimple runs inside that local page and retains its session and CSRF checks. No external service receives data from this extension except the carrier pages staff are already using.

It never clicks login, get-quote, purchase, payment, checkout, print, or label buttons. Its read step does not establish account-rate eligibility or guarantee the captured number is a final total: staff must check it. Foreign/ambiguous currencies and cards with multiple different prices are rejected.

Supported generic labels and service-name patterns cover DHL Express, FedEx, UPS and USPS; carrier layouts differ. Real signed-in forms and results need a supervised trial on this store's accounts before claiming all four work. Some custom widgets, frames, untranslated pages, packaging presets and extras will require manual entry. Website changes can require a helper update. Use only with the carrier authorization obtained for this workflow.

An October 21, 2026 check of the UPS public calculator showed result tiles with delivery dates and dollar amounts, but no visible service names or explicit USD. The helper deliberately does not import those tiles. That observation is not a test of the store's signed-in UPS account pages.
