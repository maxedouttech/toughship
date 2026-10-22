# Copy box details from DHL

Requires the local Windows app 1.9.0 and browser helper 0.4.0. No new carrier account, password storage or browser permission is needed.

## Automatic mode

1. Keep one ShipSimple counter tab open in the same Chrome or Edge profile as DHL.
2. Open DHL's package editor and click the ShipSimple extension icon beside the address bar.
3. Turn on **Automatically fill ShipSimple from this DHL tab**.

Complete, stable changes to DHL's package rows now update the box weights and sizes in the current ShipSimple shipment. You do not need to click Copy or confirm each change. Check the measurements before quoting. Identical readings do nothing; changed or incomplete readings invalidate earlier shipping prices. Incomplete, ambiguous or unsupported units wait for correction instead of replacing good measurements with guessed values.

ShipSimple shows when automatic updates are on and offers **Stop automatic updates**. The option is scoped to this carrier tab and the current customer for ten minutes. It stops when starting a new shipment, editing the box measurements directly in ShipSimple, leaving DHL's package editor, reloading/closing the bound page, losing the connection, or protecting a paid shipment. Enable it again for a new customer when wanted. It does not resume automatically after payment or a connection failure.

## Copy once and review

1. Keep one ShipSimple counter tab open in the same Chrome or Edge profile as DHL.
2. Enter the packed weight and outside dimensions in DHL as usual. Leave the package editor open. For a preset DHL box, the helper reads the displayed preset dimensions. For your own box, select **My Own Package** and enter its actual dimensions.
3. Click the ShipSimple extension icon beside the browser address bar. Choose **Copy DHL box details to ShipSimple**.
4. Return to ShipSimple and open **Browser helper**. Check every box, then choose **Use these box details**, or **Discard** if they belong to another shipment.

You do not need to prepare a ShipSimple shipment first. Copies wait locally for review for ten minutes. A quantity greater than one becomes that many separate boxes with the same dimensions and per-box weight. Unequal rows remain separate. The helper supports up to 20 boxes and requires clearly identified pounds and inches. Missing, ambiguous or unsupported units require manual entry; it never guesses.

Only box weights and dimensions are copied. DHL's displayed values do not prove a physical measurement is correct. Check the packed boxes. Names, addresses, declared values, services, prices, payment details and login information are not imported by this action. Existing declared values stay attached by box position; check them when replacing several boxes.

Using imported measurements clears earlier quote selections. Complete the recipient and remaining shipping details, then prepare the shipment and obtain/check a fresh quote. Reading a price remains tied to a prepared shipment so an old DHL result cannot be assigned silently to different package details.

Paid shipments are protected. Finish or resolve the active Buy & print guide before replacing package measurements. This action neither buys a label nor prints anything.
