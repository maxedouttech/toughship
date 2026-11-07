# ShipSimple 2.44.0 preview verification

The UI release checks passed. The release verifier accepted 3993/3993 Node tests and 43/43 browser assertions from executable source 767e50e61c38a968cd650736647afda2954a6fc8. The Node suite had zero failed, skipped or cancelled tests. The browser suites covered 40 workflow checks and 3 controlled cases across Square checkout and refunds and regular shipping checkout.

The Windows fixtures covered recovery from another register, partial refunds after Square reduces the remaining payment amount, retries after a lost refund reply, version conflicts, mailbox and invoice payment holds, drawer and payout reconciliation, recorded item costs, carrier credits, scheduled tracking and return label matching.

Separate browser walkthroughs exercised matching two return label pages to two boxes and suggested printing charges without another print, the owner closeout screen, and a verified encrypted offsite copy. They are separate from the release browser total.

The provider and device responses were simulated. A store pilot still needs to check the physical terminals and Zebras, live carrier rates and payouts, the offsite destination and a restore on a replacement PC. Coordinated installation still requires a trusted publisher and commissioned Windows supervisors. Square manages recurring subscriptions linked to mailbox rentals.
