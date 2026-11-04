# Expired sign-in responses

The first complete privacy/custody union passed 2,818 of 2,822 Node checks. Four older main-API regressions expected `401 / STAFF_SIGN_IN_REQUIRED` when an employee expired during a private read or an accepted carrier/email response; the new original-scope guard returned a changed-view 409 instead. The failed run is preserved in `output/release240-candidate5/node-tests.tap` and is not release acceptance.

The guard now distinguishes an ended sign-in from a replacement employee. An original employee who is no longer signed in receives the existing 401 response. Another employee, fresh PIN, changed policy or changed register still invalidates the old view with a conflict. No private body becomes available in either case, and no permission or expiry deadline is relaxed.

The 71-check focused cohort passes unchanged older expiry assertions, the new explicit 401-versus-409 boundary, private API families and local owner-save regressions. The customer-statement test added by this audit now requires the same exact 401 contract for its ended-sign-in case. The older accepted/uncertain email and carrier-paperwork checks also reach their original persistence and exact-retry assertions: the accepted evidence remains saved once, and recovery does not send or create again.

Fresh complete Node/browser and package gates are required for the changed source. No live account, physical device, installed business record or real customer message is involved.
