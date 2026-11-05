# Counter session reply ownership

An older full-session reply could replace the current employee after another
employee had already signed in. This also affected a fresh PIN for the same
person, and delayed access errors could affect a newer owner approval.

The shared API client now captures the original client context before waiting
for a reply. Full-session replacements require that context to remain current.
An old owner error cannot lock a newer owner lease, and a queued sign-in prompt
checks its original employee context again before opening. Staff activity
headers extend only the original PIN and device session. Successful non-session
business results retain their existing delivery behavior.

Normal extensions of a valid activity deadline do not create another identity.
A genuine same-session snapshot keeps an already confirmed later deadline.
Server-locked replies, new PINs and different owner leases cannot inherit an old
approval. These checks concern client display ownership; server authorization
and transaction identity remain authoritative.

## Component verification

The preserved baseline reproduced an old full-session reply restoring employee
A after employee B signed in. The protected fixture records remained intact.

The fixed pure cohort passed 21/21 tests. A later browser cohort passed 18/18
assertions, including 15 controlled assertions, using the actual app on three
loopback TLS registers with synthetic memory records and fake hardware. It
checked different employees, a fresh PIN for the same employee, an old owner
error after a newer approval, and an old staff error after a newer sign-in.
Typed shipment details remained intact. The original business and device
controls were preserved; source and test hashes stayed equal; the owned browser
and all five fixture ports closed normally. Run roots and failed evidence were
retained. No manual cleanup or production-record reads were performed by this
component run.

An independent source review found no concrete blocker. Holding an accepted
non-session payment or label result, and an independent same-PIN server-lock
deadline control, remain optional additional component coverage. No live carrier,
card, printer, scale or physical network acceptance is claimed here. These
focused results do not replace the pending complete release validation.

See `Counter-Reply-Scope-2402-Verification.json` for the exact heads, original
scope identities and raw-artifact hashes. Historical component evidence is not
relabeled as evidence for later source changes.
