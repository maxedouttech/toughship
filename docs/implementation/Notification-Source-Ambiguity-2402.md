# Selected notification source ambiguity: maintenance closure

Base: reviewed storage-safety union `5465283` (delivered application logic from 2.40.1). This patch changes notification source admission only. No release version, ID rewrite, financial migration, Reader runtime activation, SMTP policy, consent policy, transport protocol or accepted-history format changes.

## Verified defect and bounded correction

Root safely executed the corrected memory-only baseline on 5465283: two checks passed and four wrong-record previews were reproduced. The original expected-defect TAP/result remain immutable at the root guard checkout's `output/storage-safety2402/notification-baseline1.*`. Root independently reported all 35 original protected files byte-identical, no owned Node children and zero provider transport. The earlier contaminated diagnostic remains preserved; its isolation claim is withdrawn.

The valid compatibility graph can retain separate original UUID spellings differing only by letter case. Existing notification reference grammar normalizes the requested ID. Source selection now retains every matching original spelling for the four affected families (receipt, invoice, received package and mailbox renewal), instead of dropping the other original. The single-source builder refuses that ambiguous selection with HTTP 409 / `NOTIFICATION_SOURCE_AMBIGUOUS`, before adopting its text or recipient. The message asks the owner to review the original records. Discovery still lists the originals; normal unique lowercase references continue working. Delivery ID ingress and upper-only unsupported-source behavior are unchanged.

The same builder protects direct and automatic assembly. An ambiguous automatic candidate is refused individually; an unrelated unique candidate can still proceed under its existing permission. No source ID is modified. Full historical outbox link validators remain unchanged, so an accepted original email is not retroactively invalidated.

Queue request recovery and known accepted/uncertain send branches retain their existing position before current-source checks. A new adoption after preview, an unstarted queued send, and the existing final preconnect gate all recheck the selected source. If a collision appears after a send claim but before connection, the original not-started outcome is retained; this patch does not enable retry or replay. Accepted outcomes still persist after employee access ends, while the late private HTTP response is masked.

## Verification and fixture boundaries

The final focused cohort contains 33 checks: eight new actual-main/component controls and existing notification context/API/templates plus private-response-expiry regressions. The canonical financial graph, account snapshot/Register links and mail snapshot are fully validated. Every fixture store is explicitly memory-only, including `createMemoryShipmentStore`; the native shipment factory is not imported. Synthetic case twins are introduced only by named controlled memory-fixture steps. Original memory source fingerprints and the full memory shipment are compared afterward, accounting for those deliberate injections. Financial writes on the supplied source model are forbidden.

The new HTTP fixture uses real main API session, staff PIN, owner lease, CSRF and browser-release authorization, with ephemeral loopback listeners and immediate `t.after` shutdown registration. Its fake transport may return explicitly synthetic accepted outcomes or exercise the existing preconnect callback. No real SMTP connection, carrier/fetch, printer or physical-device action is allowed. No browser or real-store acceptance is claimed here.

Execution is only through the reviewed `scripts/test-safety/launch.mjs` with immutable inherited isolation and a fresh registered root. Registered roots are retained; there is no manual cleanup, move, rejected-action retry or access to preserved incident/residue folders. See the accompanying verification JSON for exact command, hashes, pass count and retained roots. Native backup/corruption fixture lifecycles and a full application/release gate remain root's integration work.

## Explicit remaining boundaries

Separate case-normalized account/mail/cart/catalog/message lookups remain source-review candidates and are not fixed by this patch. This is not a global UUID uniqueness or data-repair feature. Ambiguous originals require owner review; the application does not pick one by name, merge customers or silently resend. The pure notification Reader adapter remains unused.
