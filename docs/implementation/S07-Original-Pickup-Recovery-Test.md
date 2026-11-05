# Original pickup receipt recovery

The first integrated 2.41 Node run on `edd2550` completed 3,940 tests: 3,939 passed and one failed, with no skipped or cancelled tests. The failure was the final approximate lock-count assertion in the older package-board HTTP test. Its saved receipt, original employee/register, shipment bytes and custody assertions passed. Native exit 1 and the original TAP/root are preserved in `output/release241-candidate4`.

S07 intentionally finds an exact saved request before taking a new shipment lock. Recovering a receipt must not start another handover or depend on the shipment still being eligible for a new pickup. The test now observes the existing lock/read hooks: check-in and a new pickup must read their selected shipment while its lock is held. It snapshots the complete operations and shipment state before replay. Another employee's exact retry and receipt lookup must preserve the original receipt and attribution, with no additional source hydration, shipment lock or custody change.

This changes the test only. Existing stale-source and queued authorization tests retain the separate publication checks. The complete eight-test HTTP cohort passed on `5728a8a` with no failures, skips or cancellations. Its original native PID 77096, creation and executable were observed through immediate Win32_Process plus compatible native metadata; exit 0 was saved before reading totals. All tracked bytes stayed unchanged. Evidence is retained in `output/pickup-recovery-locks-r1`.

Fresh full integration checks are still required. The previous 3,939/1 output and the separate earlier browser-launcher identity gap remain failures; they are not reclassified as acceptance.
