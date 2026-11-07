# ShipSimple 2.42.2 verification

The UI release checks passed. The release verifier accepted 3958/3958 Node tests and 264/264 browser assertions. The Node suite had zero failed, skipped or cancelled tests. The browser checks included 261 workflow and layout checks and 3 controlled cases. The test fixtures used isolated stores and simulated carrier and device responses.

The executable source was `e9ddcfcb9db582451ff564fe3f4da30c88d417da`. The checks cover test-key isolation, rate markup, label creation, a simulated 300 DPI Zebra queue, Settings layout, and the regular shipping checkout. The test renderer was also checked at 203 DPI.

In a separate EasyPost Test mode session, ShipSimple returned 19 sample rates. UPS Ground was $6.64 before markup and $7.97 after the store’s 20% markup. ShipSimple accepted the actual 4 × 7 UPS test PNG and prepared the test label screen. No live postage was bought. A physical Zebra was unavailable on the development PC, so the print result still needs the store’s device.
