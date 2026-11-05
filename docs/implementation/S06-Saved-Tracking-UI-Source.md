# Saved tracking UI: source checkpoint

This UI source follows the approved saved-observation contract. It is not browser or real-carrier acceptance. Fixtures and tests remain paused until the merged storage guards and their reviewed performance correction are approved for execution.

## Counter flow

- A finished shipment has a **Carrier updates** section. Opening it reads the local saved report only. The option in settings now says staff may check tracking from saved shipments; it no longer implies an automatic carrier lookup.
- **Check carrier now** is explicit. It creates one request UUID with the saved source binding and observation count. A reply that may have been lost presents **Check saved result** before any explicit retry. Exact accepted receipts are shared server records, not a new provider lookup.
- Carrier-reported problems and operational lookup failures have different wording. An older carrier report is labeled as an earlier report when a fresh check is unavailable. Conflicting claims retain a review explanation rather than a linear status ranking.
- **Mark reviewed** records staff review only. A separate short follow-up note remains attached to that specific issue. Neither action changes carrier facts, custody, handover, customer payment, cancellation or printing eligibility.
- **Tracking to review** lives inside Shipment history. It opens a local list with plain filters and a single **Open shipment** action. Its coverage text reports inspected, unmeasured and remaining references. An empty filtered page never certifies that all shipments have no exceptions.

## Private and unfinished state

Counter tracking uses original employee/PIN, policy, permission, register and practice identity without requiring an owner lease. Original authority is checked again through the local session endpoint around private results. Employee changes and failed fresh checks mask the view; stale replies and finalizers cannot populate a replacement view.

An uncertain request keeps its original UUID in this browser session for exact receipt lookup. Another employee may read an accepted shared result but cannot replay the earlier employee's unsaved request payload. A deliberate latest-report action after a missing receipt uses fresh local data before a new check. No request is automatically resent.

Follow-up typing survives rerenders within its current private view. Unsaved typing is not represented as a durable or shared record. Restart opens accepted server reports; it does not auto-submit pending typing, resume a provider lookup, or create a replacement tracking record. No contacts, notes or request payloads are placed in localStorage.

## Source-only checks and pending acceptance

Parser checks, strict UTF-8 decoding and diff checks cover the changed modules. The layout uses the existing theme, large controls, an opaque sticky dialog heading and responsive cards. No screenshot, keyboard, narrow-window geometry, hardware or novice acceptance is claimed before a real browser run.

The next approved cohort must prove local-only opening; explicit UUID/receipt recovery; transient `{}` compatibility with no saved observation/index/history writes; each original box; stale/unknown/conflicting reports; independent staff review; role/PIN/register changes and held replies; backup/restore; unchanged money, drawer, printer and original shipment data; and source-bound registered-fixture shutdown evidence.

## Subsequent acceptance

This earlier source-only checkpoint is retained as history. Current scoped software acceptance and its explicit limits are recorded in `S06-Saved-Tracking-Verification.md` and its adjacent JSON verification record.
