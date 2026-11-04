# Original employee scope for tracking output

This maintenance change is based on `73e376464881fe0590896ccabb2a1c1c871cf389`. It closes the exact `POST /api/shipments/:id/tracking/refresh` private-response path. It adds no tracking snapshots, provider endpoints, background polling, permissions, menu or purchase action.

## Reproduced existing issue

On both maintenance source `73e3764` and unchanged earlier source `1c5b5ff32434ecc55336074681f4e971b228bc7b`, an actual main-HTTP request could wait for a synthetic EasyPost GET, switch from counter employee A to B, then return HTTP 200 with both original boxes and the private synthetic scan. Both fixtures used a genuinely cash-paid canonical two-box shipment, synthetic carrier and printer, memory-only business storage and independently checked closure of their owned ephemeral loopback port. This issue predates S05. The verification JSON retains the observed source hashes and exact results.

## Narrow capture and delivery checks

The main API captures the existing synchronous original-employee scope before its first lazy service or body await for this exact POST route. That scope includes the person, PIN generation, permission-policy revision and physical/logical station. Current `counter` permission is also required at entry and each check; owner approval is not required. Ending the original employee returns the existing sign-in-required response. Replacing the employee, PIN, policy or station invalidates the old result.

The assistance service accepts an optional trusted, nonserialized synchronous `authorizeNow` callback. Explicit tracking checks invoke it before private storage, after storage awaits, before/after each existing provider fetch, after the complete parsed tracking response, after a coalesced pending result and before a cache result is returned. The main API checks once more immediately before sending JSON. Rejected asynchronous callbacks are consumed and refused rather than accepted as synchronous proof. Provider network-error normalization cannot replace an original-authority refusal with a successful private result.

The existing original-account/box matching, decoding, limits, cache lifetime and pending-request coalescing remain unchanged. A fresh authorized request still uses the existing cache; concurrent unchanged requests share one GET. An unrelated owner unlock/relock does not remove ordinary staff tracking access. There is no automatic retry after a denied old request.

## Preservation and limits

This callback is used only for the explicit read; it does not gate accepted payment, postage, print or email result persistence. No business format, job status, custody record, cancellation, inventory, drawer balance, money or printer target is changed. Existing notification callers keep their current default service behavior; this is not a claim that every output endpoint or notification background operation has been newly audited.

The focused suite contains 16 actual-main HTTP tests plus two trusted-callback boundary tests. The combined cohort also covers original payment guards, accepted carrier/email/print outcome preservation, private-output families, permissions, station checks, EasyPost matching and first-party UTF-8. Every actual-main tracking case compares the original shipment, paid sale/fulfillment result, cart/catalog/register/till summary, non-auth business settings, provider purchase count and printer count. Explicit sign-in/policy actions are allowed authentication changes. The fixture makes no external account or hardware calls and verifies its owned port is closed.

The accompanying verification JSON binds the final production/test byte hashes, exact runtime, command, passing totals and log digest. These are synthetic software/API proofs, not live-carrier, paired-register TLS, browser UX or physical-device acceptance. The S06 persisted tracking/inbox feature remains separate and unimplemented here.


## Separate method-dispatch correction

Independent review of frozen `96b4fac` found that DELETE matched the later tracking pathname even though only POST initialized the original-read callback. An authorized actual-main DELETE reproduced HTTP 500. The narrow follow-up explicitly refuses this method with HTTP 404 before any private shipment read or provider GET. The same test then performs an ordinary counter POST and verifies both original boxes, one GET and original business/financial/print preservation. The earlier privacy proof remains the historical `96b4fac` result; `Tracking-Method-240-Verification.json` binds this separate correction and its fresh combined cohort. No other route, provider, permission or persistence behavior is changed.
