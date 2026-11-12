# ShipSimple 2.44.4 Windows preview verification

The UI release checks passed with 4035/4035 Node tests and 68/68 browser assertions. The forwarding checks found an older request behind 110 newer entries, reopened the original request from its held package, and cancelled an expired draft while keeping the package in custody. The browser suites also exercised standard mailbox rentals and simulated Stripe register checkout and recovery.

The Windows demo uses isolated store data and a simulated Stripe reader. Live payment accounts, physical readers and printers require separate store acceptance.
