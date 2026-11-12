# Square Terminal in ShipSimple

Use a Square Terminal to collect a full card or contactless payment for a retail, service or standard shipping sale. ShipSimple sends the register total and waits for Square to confirm it before recording the sale. For a shipping sale, the saved receipt lets you continue to the labels.

## Set up your store

1. Sign in to the Square Developer Console with the Square account that receives this store’s payments. Create or open a Square application and get its **Production access token** from **Credentials**. Keep the token private. [Square access token guide](https://developer.squareup.com/docs/build-basics/access-tokens)
2. On the register beside the Square Terminal, open **Store settings → Items & payments → Square Terminal**. Choose **Connect Square**, paste the Production token and choose **Find Square locations**. Select this store’s Square location and save it.
3. Connect the physical Square Terminal to Wi-Fi and open its sign-in screen. If you’re switching it from a previous pairing, use **Settings → Sign Out** on the Terminal to reach that screen. Choose **Get pairing code** in ShipSimple. Select **Use a device code** on the Terminal and enter the code displayed in ShipSimple before it expires. [Square Terminal pairing guide](https://developer.squareup.com/docs/terminal-api/quickstart)
4. Choose **Check pairing** in ShipSimple. It shows which Terminal is paired to this register. At a store with several registers, pair each Terminal from the register where staff will use it.

## Try a sample payment

In **Square Terminal** settings, choose **Try a test payment**, enter your Square **Sandbox access token** and choose a Sandbox location. **Run $1.00 test payment** sends a sample to a simulated terminal. If Square is still processing it, choose **Check test payment**. The sample uses no physical terminal, moves no money and creates no store sale. [Square Sandbox testing guide](https://developer.squareup.com/docs/devtools/sandbox/testing)

## Take a payment

1. Review the total in **Register** and choose **Pay by card**. From shipping, open the register with **Other payment or add shop items**.
2. Ask the customer to follow the prompts on the Terminal. Leave the sale open until ShipSimple confirms payment and shows the receipt. Choose **Print receipt** for the itemized sale or **Open Square card receipt** when Square provides a receipt link. If the connection drops or the register restarts, reopen the sale and check the existing payment before trying again.
3. For shipping, continue to the labels after the receipt appears.

Use one card payment for the full register total. From a saved invoice, enter the amount and choose **Open register & take payment**. For a mailbox charge, choose **Pay in register**. In the register, choose **Pay by card**. ShipSimple applies the exact saved receipt to the original charge. If the card payment is interrupted, open the unfinished sale before taking another payment.

To refund a card sale, open **Saved sales**, find the receipt, and choose **Return or refund items**. Enter the quantities and reason, then choose **Refund original card**. The refund goes to the original payment method after Square confirms it. If the refund needs a check, return to that receipt and choose **Check card refund**. A refund made in Square Dashboard needs separate owner review in **Close the day**. Carrier postage cancellation is a separate step. [Square refunds](https://developer.squareup.com/reference/square/refunds-api)

If a sale remains on hold, open **Unfinished sales** and choose **Check card payment**. At another register on the same shared store, the owner can choose **Unlock to check payment**, then **Check card payment**. ShipSimple saves a confirmed payment under the original register and employee. If Square access expired, reconnect the original Square location in Store settings. A checkout that times out can still complete, so check its status before taking another payment. [Square timeout and cancellation](https://developer.squareup.com/docs/terminal-api/square-terminal-payments#checkout-request-timeout-cancellation)

If the checkout still needs review, open **Owner review → Verify original payment**. You can enter the original Square payment ID from Square Dashboard. ShipSimple checks it against the exact checkout and amount. A confirmed charge saves the original sale. A matching final unsuccessful payment can release a stable timeout for another payment. If the outcome is still unclear, the original sale stays on hold. Use **Leave on hold and start a new sale** only for a different customer. Return to the original sale from **Unfinished sales**.

## Link an existing Square mailbox subscription

In **Mailboxes**, open the active rental and choose **Link an existing Square subscription** with owner access. Enter the existing subscription ID from Square Dashboard and review the amount, cadence and start date. Save the link only after the customer has signed permission for the displayed terms and you have recorded where that permission is kept.

The first supported setup is an ongoing fixed-price card-on-file plan billed monthly, quarterly, every six months or yearly. The Square customer email, store location, rental price, Services tax and cadence must match. The first billing date must be the day the local rental starts its next period. Use the matching plan without custom anchors, finite phases or prorated changes.

On a linked rental, choose **Check Square billing** to view the Square status and up to three recent invoices. Square manages billing and cancellation in its Dashboard. ShipSimple skips its own renewal payment prompt and reminder while the link is active. The link keeps the original local paid-through date and records no receipt or extension from an invoice status alone.

After Square shows the subscription canceled or completed, review all invoices and their covered periods in Dashboard before removing the local link. ShipSimple also checks that recent invoices have reached a resolved status. A paused or deactivated subscription keeps the local link. The consent and link history stay with the rental. Store acceptance still needs a real Square subscription and invoice review using the store's actual account. [Square subscription billing](https://developer.squareup.com/docs/subscriptions-api/subscription-billing) · [Square cancellation](https://developer.squareup.com/reference/square/subscriptions-api/CancelSubscription)
