# ShipSimple 2.44.2 Windows preview verification

The UI release checks passed with 4008/4008 Node tests and 51/51 browser assertions. The browser suites covered Square checkout and original-card refunds and the shipping register workflow. The Node suite covered Stripe test setup, recovery from a lost reader reply, cancellation, and verified payments before buying labels for two boxes.

The separate Stripe demo can run a simulated one-dollar payment against your Stripe sandbox. Physical readers, printers, and in-store acceptance require separate checks. Stripe refunds are handled in Stripe Dashboard.
