# Carrier website helper decision

Reviewed December 10, 2026 against public release v1.0.1 (Windows build 3.7.1, helper 0.9.1) and the current counter source.

**Keep website shipping available to every store. Keep the extension optional. Invest in one UPS pilot before expanding it.** A clerk who can already get the store’s prices and labels through EasyPost has no reason to install a browser add-on. The helper earns its place when a store needs a price from an existing carrier login and would otherwise type the same information twice.

## What the store can use today

| Shipping method | What works today | Where the clerk finishes |
| --- | --- | --- |
| EasyPost | Eligible connected accounts return rates in ToughShip. A test key supports a rehearsal. | Finish the linked sale in Register, then use the paid shipment to buy and print eligible labels. |
| Carrier website, without an extension | Open the carrier site, enter its whole-shipment cost in ToughShip, and apply the store’s markup. The paid website guide can copy shipment details and record tracking per box. | Buy and print in the account that issued the postage. Save the tracking and final cost in ToughShip. |
| Carrier website, with the extension | On recognized pages in the same browser profile, the helper can fill supported fields and bring back visible USD quotes for review. Its paid-shipment mode can look for tracking on a recognized confirmation page. | The clerk checks the shipment and uses the carrier’s purchase and print buttons. |

The v1.0.1 download’s popup offers background quotes across four carriers, while the current counter disables that feature. The default FedEx link opens FASCnet, outside the extension’s supported sites. The paid website guide points to FedEx Ship Manager. Which system actually quotes, buys, and reprints labels for this store’s FedEx account is still unknown. The helper also expects a counter at the standard local port, 4173. The isolated demo uses 4215. [Counter profile](../../dist/counter-profile.mjs) · [Extension manifest](../../browser-helper/manifest.json) · [Website purchase destinations](../../dist/website-carriers.mjs) · [Demo profile](../../scripts/stripe-demo/demo-profile-config.mjs) · [Public FASCnet portal](https://www.fascnet.com/index.php)

## First fixes in the source

The popup now leads with the current tab’s fill and read actions. It explains manual entry on unsupported sites and keeps older background connection controls in a separate disclosure. The helper recognizes the cashier screen even when the kiosk or customer display is open. Two genuine cashier tabs still require the clerk to close the extra tab. The extension-load check now verifies the worker against the checkout’s manifest. These source changes are planned for a future Windows build. Verification on this checkout passed 214 focused Node tests and six offline browser workflows, including loading the unpacked extension in Chromium. Store-account quote accuracy and time savings still need the pilot.

## Implementation order

1. **Make the existing helper honest and predictable.** Put the one-tab actions first. Distinguish the browser’s permission grant from what the counter supports. Show the store’s saved markup in ToughShip. A customer display or kiosk must be able to stay open beside the cashier screen. With two actual cashier tabs, ask staff which one to keep open. Keep the manual workflow available when the helper cannot connect.
2. **Improve the website path for everyone.** Put the existing copy controls beside the carrier cost and the button that opens that site. Make sender, recipient, and individual box details easy to copy where needed. Show manual price entry immediately on unrecognized sites. Use the same store-configured or recorded issuing program for price lookup, the paid guide, reprints, and follow-up on unused postage. For FASCnet, first have the store identify where it actually sees a final quote and receives the label.
3. **Pilot one action on the store’s UPS account.** The clerk opens UPS for the current shipment, requests the quote, and reviews the suggested service, box count, and final USD cost in ToughShip. Reuse the existing fill, read, and quote-review code. Apply the saved markup exactly once. Accept a whole-shipment total once. For separately priced boxes, require a reviewed cost for every box on the same service and price basis. If the page or total is unclear, keep the clerk’s entries and offer manual pricing.
4. **Add tracking only if quoting saves time.** From the paid sale, let the clerk review each tracking number beside its box after purchase. A repeated import must reopen the existing purchase. A missing tracking number or an uncertain purchase sends the clerk back to the original carrier record. Before a Windows release, give the helper its own patch version and distinguish that version from the communication format shared with the counter. Test an update from the existing installation and run the Windows package audit. Consider browser-managed updates and additional carriers after the store demonstrates a recurring need.

## How to decide whether the pilot ships

- Compare the same five representative UPS quotes with manual entry and with assistance, including a shipment with two different boxes. Record elapsed counter time, repeated fields, and corrections. As a pilot target, look for a median saving of at least 20 seconds per quote. Every accepted service, box count, and carrier total must match UPS. If the simpler in-app copy controls do as well, stop there.
- Try a changed destination, a changed box, a missing fee, a signed-out carrier page, and an already-open customer display. Switch employees and move an unfinished sale between registers. A stale tab must never update the next customer or the original register after handoff. Manual entry must preserve the draft in every case.
- Check the same-browser requirement and actual counter connection on each register. Test a supported demo connection in isolation before recommending it for training. Handle a worker restart or two cashier tabs with an explicit reconnect. Limit carrier access to the store’s chosen site and keep credentials on that site.
- Use the store login for quote-only verification. Use a fixture or test shipment for payment, purchase recovery, and duplicate-tracking checks. Live postage, a physical print, and any new FedEx, DHL, or USPS integration require separate verification.

[Current helper setup](../../browser-helper/README.md) · [Manual website pricing](../Enter-Once-Carrier-Quotes.md) · [EasyPost setup](../EasyPost-Setup.md) · [Paid website workflow](../Guided-Buy-Print.md)
