# ShipSimple Carrier Helper

This optional local Edge/Chrome extension uses the carrier tabs where staff already signed in. **Get prices** fills supported quote fields and sends clearly identified visible USD price candidates to ShipSimple. Separate optional switches automatically copy supported package measurements and website estimates, with the store markup calculated once in ShipSimple. **Buy & print** fills supported shipping details after Silver payment is confirmed, reads clearly labeled purchase-confirmation tracking candidates for review, and explains Zebra printing. Staff use the carrier's own purchase and print buttons. The helper does not submit any carrier form or buy a label.

Version **0.7.0** adds **simultaneous comparison across four independently authorized carrier tabs** for **1–20 boxes using existing DHL Express, FedEx, UPS and USPS website logins**, without API credentials or new carrier accounts. Parallel prices require local ShipSimple **1.12.0 or later**. The hosted preview does not expose the local helper connection. A carrier button being available does not mean every carrier page can supply the proof required for automatic prices.

## One-time setup on this PC

1. Start ShipSimple and keep **one** tab open at `http://127.0.0.1:4173`.
2. In Edge open `edge://extensions`, or in Chrome open `chrome://extensions`.
3. Turn on **Developer mode**, choose **Load unpacked**, and select this `browser-helper` folder (the folder containing `manifest.json`). Pin the extension so its button is easy to find.

For an update, load the `browser-helper` folder from the new permanent Windows package, or replace the existing installed folder and click **Reload** on its extension card. Check that the card shows **0.7.0**. Keep the installed folder in place. Update the local Windows app too; reloading the helper does not update a running older app. The update adds no permissions.

No extension-store account is needed for this local installation. Browser policy may prevent unpacked extensions on a managed PC.

## Automatically copy carrier prices

Keep exactly one local ShipSimple counter tab open in the same Chrome or Edge profile as all carrier tabs. Finish the shipment and every box in ShipSimple. On each carrier's completed quote page, open the helper and turn on **Compare [carrier] prices with our 20% markup**. Leave the other connections on: one tab per carrier can now run at the same time. Check the side-by-side services, carrier costs and customer totals in ShipSimple, choose a service and select the quote. Packing charges are added once separately. Comparison checks every carrier against the boxes already entered in ShipSimple; it does not overwrite those measurements. A changed customer or shipment stops all connections; restart them explicitly for the correct customer.

Each carrier tab needs its own helper click because access uses the existing limited `activeTab` permission. The helper does not sign in, create box rows, submit quote forms or request fresh carrier rates. Staff finish the supported carrier form and press its own quote button. Missing proof, an expired connection, a source-tab change or a manual service/price edit clears only the affected carrier's automatic quote. Stop all automatic updates in ShipSimple, a new customer or payment protection stops all carriers. Box-only copying is separate and cannot run alongside comparison; switch to prices after completing the boxes.

Automatic prices need visible proof of both countries/cities/postal codes, complete ship date, delivery address type for FedEx/UPS/USPS, every box's packed lb/in measurements, declared goods value, supported options and a clear whole-shipment USD estimate. Missing, conflicting or unsupported proof clears the previous estimate and leaves copying paused. The helper does not guess a carrier service from a delivery time, use a bare dollar amount without USD proof, or use a first-box price as a multi-box shipment total. If shipment details change while an old price remains visible, get fresh carrier rates. When recalculation returns the same amount, explicitly stop and restart copying after checking the new result.

- **DHL:** supports the inspected MyDHL package editor and delivery-options summary described below.
- **FedEx:** supports the inspected US guest rating form with **Your Packaging**, pickup off, added liability off, signature options off and non-standard packaging off. Residence/commercial selection is copied as proof and must match ShipSimple. A single or multi-box estimate needs the visible **Packages** count and **Total weight** to match every box. An unchecked added-liability control corresponds to declared value **$0.00** in this baseline; nonzero declared values and extra services need a manually checked price. Visible `magr-rate-price` text is used, never an old amount in a toggle button's accessibility label.
- **UPS and USPS:** the guarded visible-label adapter supports complete quote forms/summaries with the proof above. Their signed-in business-account layouts still need acceptance on the store PC. UPS's inspected public estimator hides required service/route proof; USPS's inspected page requires sign-in. Those pages remain paused rather than importing an unverified amount. Continue with the existing reviewed manual workflow when proof is unavailable.

Automated tests use offline carrier fixtures as well as the separately documented live checks. Fixture checks do not establish business-account compatibility. No extra permissions, carrier account, password access, cookie access or private carrier API is used. Automatic copying never pays, submits, buys or prints.

## Automatically copy DHL prices

1. Keep one local ShipSimple tab open in the same Chrome/Edge profile as DHL. Enter/check the current customer's destination, shipping date, box details and declared/customs value in ShipSimple.
2. On DHL, enter the shipment using **lb/in**, then use DHL's own button to get prices. Leave its **Delivery options** and complete visible shipment summary open.
3. In the extension's **Get prices** mode, check **Connect this DHL tab**, then separately check **Compare DHL prices with our 20% markup**. Box-only consent does not enable prices.
4. In ShipSimple, check **Prices copied from DHL**. It shows the DHL cost, saved store markup and selected packing charges separately. A $100.00 carrier cost with the current 20% markup becomes $120.00, plus packing and any Silver tax. Do not add the markup or packing again.
5. A matching single service fills the DHL price entry. If several services appear, choose one. Staff still click **Select quote** before taking payment in Silver.

The helper reads a supported visible whole-shipment USD total and its route, cities, ship date, box count/measurements, goods value and shipment-protection state. ShipSimple checks that proof against the current shipment. A mismatch is an unselectable website-estimate preview, not a usable quote. Missing proof clears earlier automatic prices. Requested signatures, documents, PO Boxes, carrier packaging and unsupported protection/options need a manually checked price. A public website estimate does not establish a business/account discount or the final purchase charge.

Price consent is bound to this DHL document, the same single local counter tab and the current customer for at most ten minutes. It supports the recognized DHL package-editor/delivery-options transition. Local shipment or DHL price/service edits, a new customer, source replacement, reload/close, a lost connection, payment protection, opt-out or expiry stop copying and clear automatic prices. It never restarts itself. The helper still never chooses a service, submits a carrier form, buys or prints a label. Use the normal **Buy & print** guide after confirming Silver payment.

See [the simple staff price guide](../docs/DHL-Automatic-Prices.md). For unsupported pages, keep the existing manual **Prepare → Fill → Read → Review** flow below, or type the carrier's final all-boxes USD total yourself.

## Already entered the boxes in DHL?

1. Keep one local ShipSimple tab open in the same browser. On MyDHL Express, open or edit the package details so every package row shows its **quantity, packed weight, length, width and height**. Use **lb** and **in** units.
2. Open the extension and choose **Get prices**. For automatic filling, check **Connect this DHL tab** once. Complete, stable DHL box measurements will appear in the current customer's ShipSimple form automatically, and earlier prices are cleared. No Copy button or review click is needed for each change. This replaces the current box measurements; check them before quoting or buying.
3. Keep the same DHL page and one local ShipSimple tab open in this browser. Automatic filling applies only to this DHL document and current customer for up to **10 minutes**. It stops when turned off, when either page reloads/closes, when the customer changes, when staff manually change the ShipSimple shipment, or when a shipping hold or paid label workflow begins. A paused/incomplete DHL row clears old prices and waits for complete measurements. Box-only copying leaves addresses, markup, packing charges and prices separate; prices require the additional switch described above.
4. For a single manual copy instead, leave automatic filling off and choose **Copy DHL box details to ShipSimple**. Return to ShipSimple, review the boxes and choose whether to use them. This manual button also works without a prepared shipment. Applying a manual copy replaces only current box measurements after your confirmation; enter/check customer and shipping details separately.

DHL preset packaging dimensions are read from their visible text. For quantity greater than one, each copied box retains that row's full per-box packed weight and dimensions. Different rows retain their own measurements. The whole copy is refused when any visible row is incomplete or ambiguous, units are missing/mixed/metric, or quantities expand beyond 20 boxes. Change DHL to lb/in rather than relying on a guessed conversion. Hidden summary rows are ignored. A results page without editable structured package rows needs **Edit package details** before copying.

Box-only copying does not copy addresses, customer details, packaging names, prices, credentials or payment information. It does not prepare or pair a carrier quote automatically, submit a carrier form, or buy a label. The manual review expires after 10 minutes and is tied to the current ShipSimple session. Automatic consent is kept only in memory; a suspended/restarted helper cannot silently restore it. A short connection watchdog stops automatic filling if the helper disappears. Turn the option on again when needed. Shipping holds and an active paid Buy & print workflow block box copying. FedEx automatic package copying uses the inspected fdk fields; UPS/USPS require the complete visible labelled fields described above. Their signed-in layouts still need store-account acceptance.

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

After the customer pays in Silver, follow **Buy & print** below. Save completion in ShipSimple with one Silver ticket and a tracking reference for each box.

The carrier-tab pairing is kept only in the extension worker's memory. If the browser suspends/restarts the worker, use **Fill package details** again and request a fresh quote. This intentionally fails closed without adding storage access. Where clearly labeled package fields remain visible on the results page, Read rejects mismatched ZIP codes, country, US-unit weight/dimensions and ship date. Hidden summaries and unsupported widgets still require staff review; the helper cannot prove that every visible rate was recalculated by the carrier.

## Buy and print after Silver payment

1. In ShipSimple, check the selected quote and packing charges. Collect payment in Silver, enter its ticket number, and explicitly confirm that payment was received. Start **Buy & print** for that paid shipment.
2. Open the selected carrier's official shipping page and sign in directly there. In the extension, choose **Buy & print**. It will only connect to the carrier selected in the paid shipment. Choose the exact box when boxes are purchased separately; already recorded purchased boxes are excluded.
3. Choose **Fill paid shipment details** (or **Fill Box N shipping details**). Check the recipient, physical store origin, any separate customer return address, every weight and size, service, extras, customs details and final carrier cost. Unrecognized or ambiguous fields stay manual. Grouped shipments require exactly numbered package rows. The helper does not add rows or choose a service, declare contents, or complete customs questions.
4. On the carrier website, use its own purchase button **once**. If a request is uncertain, check carrier shipping history before trying again. Do not buy another label to recover a failed print.
5. On the visible purchase-confirmation page, choose **Read purchased label tracking** (or the exact box's tracking button). Return to ShipSimple to check each tracking number, its box, and actual cost. Captured values are only candidates: the helper does not mark anything purchased. If the page cannot be read clearly, enter the tracking and cost in ShipSimple yourself. For separate purchases, record the purchased box before starting the next one.
6. Use the carrier's **Print** or **Download label** control. Choose a supported thermal / **4 × 6 inch** format when available. Select the installed **Zebra ZD421** in Windows, use matching label stock and actual size, and print one label for each box. Match every printed address and tracking number to its box, then explicitly confirm printing in ShipSimple.

USPS multi-box purchases use a separate label for each box in this guided workflow. Other carriers may provide a grouped shipment or separate purchases; use the same arrangement that was quoted and check the final cost. Durable per-box purchase records prevent a previously recorded box from being offered for filling again. A worker restart or changed shipment clears the tab pairing; use the counter's manual tracking entry if you are already on a confirmation page.

The extension's **How to print on the Zebra** button only displays instructions. It does not open a print dialog, download a PDF, send raw ZPL, or verify a physical print. USB or Bluetooth must already work through the Windows Zebra driver. If a carrier label, international document, or customs form needs another paper size, use its supported format/printer. **Do not crop, shrink or stretch a carrier label to fit 4 × 6 stock.** Use the carrier's reprint control for the same purchased label if printing fails.

## Customer sender and return address

In **Get prices**, when a customer sender or return address is entered in ShipSimple, the helper receives only a `customReturnAddress: true` flag. It does not receive that customer's name, phone number, or return address. Store settings remain the physical shipping origin used for rates.

The local app blocks older helpers from receiving these quote shipments. Reload/update the unpacked helper to **0.7.0** for automatic carrier prices, and use local app **1.12.0**. Box-only copying needs helper **0.4.0** and app **1.9.0** or later. Replacing the Windows app alone does not reload an extension already open in the browser. Paid workflow access requires the paid helper capability and durable Silver payment confirmation.

**Enter/check store ship-from and customer return address separately on carrier website.** The helper leaves from/origin/sender/shipper fields untouched for these shipments, because carrier websites may use those labels for different address purposes. It can still fill supported destination and box fields. Read checks those supported fields; it does not claim to verify the manually entered ship-from or return address. Check both addresses yourself before requesting a fresh quote and again before purchasing the label.

In **Buy & print**, the paid shipment includes its recipient contact, the protected store physical origin, and any separate customer sender/return address so recognized shipping fields can be filled. Only clearly identified **recipient / ship to**, **physical origin / ship from**, and **return address** sections are eligible. Bare sender, shipper, from, or origin labels remain manual. Store origin is never replaced with the customer's return address. Check all three roles yourself on the carrier page.

## Access and limits

The extension has `activeTab` and `scripting` permissions for the carrier tab only when staff click its button, plus access to the exact local counter at `http://127.0.0.1:4173`. It reads visible quote-card text or clearly labeled tracking numbers and USD totals on purchase-confirmation pages, not passwords, cookies, tokens, or private carrier APIs. Confirmation capture returns only bounded tracking/cost candidates, a fixed nonpersonal explanation, and the official URL's origin/path; it excludes query strings, HTML, addresses and page text. Communication with ShipSimple runs inside that local page and retains its session and CSRF checks. No external service receives data from this extension except the carrier pages staff are already using.

It never clicks login, get-quote, purchase, payment, checkout, print, or label buttons. Its read step does not establish account-rate eligibility or guarantee the captured number is a final total: staff must check it. Foreign/ambiguous currencies are rejected. The generic manual reader rejects cards with multiple different prices. The specific automatic DHL reader requires an identified final USD shipment total and excludes a separately displayed old/standard price from that total.

Supported generic labels and service-name patterns cover DHL Express, FedEx, UPS and USPS; carrier layouts differ. Real signed-in forms and results need a supervised trial on this store's accounts before claiming all four work. Hidden package summaries, custom widgets, frames, untranslated pages, packaging presets and extras can require manual entry. Website changes can require a helper update. Use only with the carrier authorization obtained for this workflow.

For the first USPS trial, sign in directly to Click-N-Ship, prepare a two-box shipment in ShipSimple, and test separate Box 1 / Box 2 quotes with clearly visible measurements and USD service prices. Verify each imported amount against the page and confirm the combined cost plus 20% customer markup. Stop before payment/purchase for the quote-only trial. This live account trial remains unperformed; the owner chose to do it later.

An October 21, 2026 check of the UPS public calculator showed result tiles with delivery dates and dollar amounts, but no visible service names or explicit USD. The helper deliberately does not import those tiles. That observation is not a test of the store's signed-in UPS account pages.
