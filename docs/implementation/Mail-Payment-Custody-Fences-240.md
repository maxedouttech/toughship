# Mail payment and custody fences: 2.40 follow-up

This model-only follow-up builds on pickup fence `36a49aa603862c9bb8dc0a0b1e9f30479e2c5298`. It retains the exact original register payment and original request actor through mail-service payment confirmation, renewal, rental refund reconciliation, and known-refund marking. It changes no API dispatch, UI, persisted schema, capacity, canonical financial event format, prices, tax, date arithmetic, credentials, or live device connection.

## Reproduced gaps

The new protected-source cohort first ran against the unchanged pickup checkpoint: **21 of 23 tests failed**. Twenty cases exposed the missing final source/actor fences, and one showed that an actual payment context could accept a plain unguarded proof. Two already-safe controls passed: a successfully renamed confirmation or renewal remained committed after the employee ended immediately after rename, and explicit retry retained its original business result.

`confirmChargePayment` read a paid source but ignored its retained `assertCurrent` witness. A canonical refund while mail encryption waited could still mark the charge paid. `renewLease` checked earlier rental payments inside the mutator but omitted the final native guard; the fixture deliberately used a separately configured zero-price renewal to demonstrate that a refunded earlier payment could otherwise allow a saved date extension. `checkRentalPayments` checked refund witnesses before marking a rental for review but did not retain them through protection/rename. `reverseKnownRefund`, shared by confirmation, pickup, and forwarding, discarded the original source witness and actor fence entirely before its protected write.

## Closure

A private `paymentProofReader` retains the original sale ID, mail-service source ID, amount, expected paid/refunded state, original witness function, and original access object. Its synchronous checks run before state changes and through the store's existing `authorizeNow` option at the native rename boundary. Unknown, mismatched, or asynchronous proof results cannot fabricate a paid or refunded record.

An actual API payment context requires a retained witness. Existing trusted direct-model hooks may still return plain proofs only when no actual payment context exists; there is no new client-controlled bypass flag. The older asynchronous rental-witness error code remains compatible.

Renewal and reconciliation retain their original access and every relevant payment witness. Private functions never enter the saved state. Source collection remains linear in the existing paid-charge set. Known-refund writes now retain the exact refunded source, original actor, and any supplied forwarding approval through their native save. Pickup's ordinary paid/free path remains the inherited checked implementation; its formerly unguarded known-refund branch now uses the retained reversal path.

There is deliberately **no post-rename authorization gate** in these model operations. A successful native commit remains accepted truth when the original employee ends immediately afterward. Later output masking is separate from saving that result, and explicit retry returns the original result without a duplicate audit event or date extension.

## Evidence and boundaries

The final source/test-bound bundled Node 24.22.1 cohort passes **150/150 tests** with no skipped or cancelled cases. It includes all 23 new related-path tests and the 11 inherited pickup-fence tests, plus existing mail, mailbox, forwarding, register/mail-payment and station workflows. The new negatives cover encryption and native-lock waits, canonical refund, original actor ending, unrelated register-head change, strict runtime proof requirements, exact unchanged protected bytes/in-memory state, temporary-file cleanup, protected reopen, and unchanged rental dates. The two post-rename controls preserve the original result and audit on explicit retry.

The payment and refund records are genuine canonical synthetic Register records. Mail snapshots use actual AES encryption, fsync, temporary protected files and native rename. Native-lock waits use a synthetic registered continuity controller; actor cases use a synthetic original-access checker carried in the real payment context. These tests do not claim a new main-API streamed-body/real-PIN proof, browser cohort, third-device promotion, card/carrier connection, live store, or physical handover. The broader tests and parent integration proof cover their separately identified scopes.

Every disposable root is checked by canonical parent/path, original filesystem identity, and non-link status before removal. No real store, installed process, account, printer or external service is used. The exact source, test, runtime and log hashes and command are recorded in [Mail-Payment-Custody-Fences-240-Verification.json](Mail-Payment-Custody-Fences-240-Verification.json). The before-fix log is `output/mail-related-payment-before.tap`; the final source-bound run is `output/mail-related-payment-regression.tap`.

This group owns only `lib/mail-services.mjs`, its new focused tests, and this evidence. Preserve the independent `mail-services-api.mjs` private-output changes during integration. Apply the pickup checkpoint first, then this child commit, before the parent's complete source-bound release acceptance.
