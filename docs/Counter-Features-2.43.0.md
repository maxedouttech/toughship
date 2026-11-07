# ShipSimple 2.43.0 preview

Open **Store settings → Items & payments → Square Terminal** to run a $1.00 sample with a Square Sandbox token, or connect the store’s Square account and pair a physical Square Terminal. Pair each device from the register that uses it. See [Square Terminal setup](Square-Terminal.md).

In the full **Register**, **Square Terminal** sends the sale total, including tax, to the paired device. ShipSimple holds the cart and its stock until Square confirms payment or cancellation. A confirmed payment creates one receipt. From shipping, use **Other payment or add shop items** to reach the full register, then continue to the labels after payment.

Card receipts and bookkeeping exports distinguish Square payments from cash and checks. This preview handles one card payment for the full sale. Square Dashboard handles card refunds. The Sandbox sample uses a simulated terminal and creates no store receipt. Physical pairing and a real payment need acceptance at the store before using the integration for customer sales.
