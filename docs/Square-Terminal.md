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

1. Review the total in the full **Register** and choose **Square Terminal**. From shipping, open the register with **Other payment or add shop items**.
2. Ask the customer to follow the prompts on the Terminal. Leave the sale open until ShipSimple confirms payment and shows the receipt. If the connection drops or the register restarts, reopen the sale and check the existing payment before trying again.
3. For shipping, continue to the labels after the receipt appears.

Use one card payment for the full total. Linked invoices and mailbox payments use the register’s existing payment methods. To refund a completed Square payment, look up the original transaction in the Square Dashboard and process the refund there. ShipSimple keeps the original receipt and does not import Dashboard refunds. Record those refunds separately when reconciling the register. [Square refund instructions](https://squareup.com/help/us/en/article/6116-process-refunds)

If a sale remains on hold, check the original payment from its register or look up the transaction in Square. A checkout that times out can still complete, so the register keeps the sale on hold until Square confirms its outcome. [Square timeout and cancellation](https://developer.squareup.com/docs/terminal-api/square-terminal-payments#checkout-request-timeout-cancellation)
