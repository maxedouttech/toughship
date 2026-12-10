# ToughShip Carrier Helper

The carrier helper is an optional Chrome or Edge extension for working in a carrier website where you already signed in. ToughShip’s EasyPost connection runs independently and needs no extension.

## What works in the current counter

ToughShip v1.0.1 (Windows build 3.7.1) ships helper 0.9.1. The counter starts with FedEx and UPS website pricing. USPS and DHL can be enabled in store settings. FedEx’s default portal is FASCnet, which the helper cannot read. Automatic requests across carrier tabs are turned off in this counter profile. The **Enable enter-once quotes** button in that download only grants browser access. Basic one-tab quoting works without this grant. In the current source, older background options are tucked away and the main controls work on one carrier tab. [Counter profile](../dist/counter-profile.mjs)

For any carrier, the dependable fallback is to get the quote on the carrier site, then enter the service and carrier cost in ToughShip. Enter the cost for **all boxes**. ToughShip calculates the customer price using the store’s markup and selected packing charges.

## Use the helper on one carrier tab

1. In the same Chrome or Edge profile, open one local ToughShip counter at `http://127.0.0.1:4173`. Enter the shipment and each box’s weight and dimensions. Use the browser profile with the carrier login. A ToughShip window opened in Edge cannot see a carrier tab opened in Chrome. The separate demo on port 4215 supports manual website pricing but cannot pair with this helper.
2. Open the browser’s extensions page (`chrome://extensions` or `edge://extensions`). Enable **Developer mode**, choose **Load unpacked**, then select the installed `browser-helper` folder containing `manifest.json`. Keep that folder in place. After updating the files, choose **Reload** on the extension card, then reload the counter tab.
3. In ToughShip’s **Browser helper** window, choose **Prepare this shipment**. Open the carrier quote page in another tab and sign in on the carrier site. Use the extension’s **Get prices** controls on that tab to fill supported package fields or **Read visible USD prices**.
4. Review the captured service and cost in ToughShip against the carrier page. Check the destination, date and all boxes before using the price. If the site has unfamiliar fields, separate prices for each box or an unclear total, finish the quote manually.

The **Buy & print** controls assist with a prepared, paid website shipment. Review the addresses and carrier’s final charge before buying. Staff buy the label on the carrier’s page, match each tracking number to its box, and print through the carrier. For a misprint, reopen the original label in the carrier’s shipment history.

## Browser access

The extension requests `activeTab`, `scripting`, and access to the local counter at `127.0.0.1:4173`. Manual use on the active carrier tab does not require persistent carrier-site permissions. Optional website permissions cover only MyDHL Express, FedEx, UPS and USPS domains listed in the [extension manifest](manifest.json). The helper does not request access to saved passwords, cookies, printers or all websites. Compatibility depends on the form and visible prices on the store’s carrier account.

[Development plan and UPS pilot criteria](https://github.com/maxedouttech/toughship/blob/main/docs/implementation/Carrier-Website-Helper-Plan.md)
