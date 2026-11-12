# ShipSimple 2.44.3 Windows preview verification

The UI release checks passed with 4030/4030 Node tests and 114/114 browser assertions. The release browser suites exercised Square and simulated Stripe checkout, card receipts, original-card refunds, and recovery from interrupted payments. They also exercised shipping checkout and shipment draft handoff between registers. Separate isolated checks covered the current Stripe card-present request, inventory barcode lookup, mailbox rental choices, carrier pickup, stock history filters, and first-time setup.

The separate Windows demo supports a simulated Stripe register payment, receipt and refund. The separate Stripe sandbox setup can use a user-supplied test key. Live payment accounts, actual card receipts and physical readers and printers require separate store acceptance.

