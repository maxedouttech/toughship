# ShipSimple 2.44.1 test preview verification

The UI release checks passed: 3994/3994 Node tests and 43/43 browser assertions for Square and regular shipping checkout. The test suite had no failures, skips or cancellations. The targeted walkthroughs below were recorded separately.

The previous 2.44.0 GitHub Windows ZIP was checked against its published SHA-256 digest. All 1,131 listed files matched after extraction. The preview was installed with a separate browser profile and local data directory. The normal register was left alone.

The isolated walkthroughs covered Square payment recovery and original-card refunds; owner closeout and a bookkeeper ZIP; tracking, postage credits and two-box return labels; encrypted backup and restore; and linked invoice and mailbox payments and subscription review. The provider and print responses used test fixtures. The original 2.44.0 verifier rejected a safe filename in its own package; the revised verifier checked the exact ZIP using a temporary local QA key. A restart restored synthetic inventory, an employee and an unfinished sale to a new directory.

Before using this build at a store, check the actual Square Terminal, Zebra, EasyPost account, offsite destination and replacement-PC restore. A signed coordinated update still requires the trusted publisher and Windows supervisor to be configured and verified on the store's own registers.
