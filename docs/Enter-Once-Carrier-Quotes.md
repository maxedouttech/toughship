# Get a carrier website price

Use this when the store already signs in to a carrier website for its shipping prices. ToughShip v1.0.2 shows FedEx and UPS by default. The owner can enable USPS and DHL Express. The default FedEx link opens FASCnet.

1. On **Ship**, enter the sender, recipient, packed weight and outside dimensions of every box.
2. Open the carrier website and sign in there. Request a quote for the same service, destination, date and boxes. Check that the displayed USD cost covers the whole shipment.
3. In ToughShip, choose the service and enter **Carrier cost before markup ($)**. Repeat for another carrier to compare. ToughShip applies the store’s saved markup once, then adds selected packing charges and any handling fee. For example, with 20% markup, $100 postage and $5 packing, the total before register tax is $125.
4. Choose the price, open the linked sale in Register, and collect payment. Continue the website labels from the paid receipt. [Buying and printing on a carrier website](Guided-Buy-Print.md)

**Automatic rates inside ToughShip.** Connect the store’s approved carrier accounts through EasyPost. Use a Test key to rehearse rates, markup and a sample label before connecting live shipping. [EasyPost setup](EasyPost-Setup.md)

**Optional browser helper.** Choose **Prepare this shipment** in the counter, then **Get prices** in the extension on one recognized carrier tab. Review all fields on the carrier website. It cannot read FASCnet. Automatic requests across multiple carrier sites are disabled in this release’s counter profile, even when the extension has website permission. [Supported helper controls and setup](../browser-helper/README.md)
