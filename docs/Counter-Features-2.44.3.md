# ShipSimple 2.44.3 Windows preview

- **Take payment** shows Card even when the register needs a reader. Connect the register's own Square Terminal or Stripe smart reader before taking customer card payments.
- **Stripe Terminal** uses the current card-present API request. From **Saved sales**, staff with refund access can return selected items to the original card. The refund and optional restock are saved after Stripe confirms the result. **Close the day** and bookkeeping exports include saved Stripe refunds. Compare deposits in Stripe Dashboard.
- **Card receipts** show verified payment details when the provider supplies them. Open the processor's receipt from the saved sale when a verified receipt link is available.
- **Payment needs a check** keeps the original sale in **Unfinished sales**. Staff can start a separate sale while the original is held. The owner can check a timed-out Square checkout against its original provider payment before releasing the hold.
- **Staff PINs & permissions** lets the owner assign jobs and optional tasks to employees using their own PINs.
- **Unfinished shipments** pauses the shipment form while staff switch between drafts. The current draft must finish saving before another one opens.
- **Saved returns and carrier pickup** find packages from supported full barcode scans. Pickup selections carry across list pages when staff switch employees. Collected packages can open their original pickup receipt, including receipts older than the recent list.
- **Items & stock** shows alternate scannable barcodes on items without a primary barcode. **Stock history** accepts those barcodes when finding an item and resets to the first page when its filters change.
- **Mailboxes** shows available rental and renewal choices based on the store’s configured prices.
- **Store setup** keeps the suite or unit in the store’s return address.

The separate demo includes a simulated Stripe register reader and a separate test-key setup flow for a real Stripe sandbox. See the [Windows preview verification](Validation-Report-2.44.3.md).
