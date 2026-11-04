# E09: collect several held packages

Status: isolated implementation verified and frozen for integration review.
This is not a released or real-store acceptance claim. The release, installed
application, accounts and physical devices have not been changed.

## Counter flow

Incoming packages offers **Collect several packages**. The operator scans or
types each exact tracking number (or uses an existing shelf-label lookup), then
reviews the explicitly selected packages. A name search never selects every
package for a matching customer. Names do not merge customer/contact records.

The three steps are **Scan packages**, **Review pickup**, **Finish pickup**.
Every package is shown, including its original tracking, carrier and shelf.
The pickup-name choice is only the case-normalized intersection of names already
authorized on every selected record. An empty intersection blocks the group.
A scan is a staff-reported comparison with the selected tracking number. It is
not equipment certification, a carrier acceptance scan or proof that physical
handover occurred.

Storage must be settled before release. Preparing storage charges is deliberate;
the system reuses current pending charges. It does not collect money, invent a
paid claim or automatically replace a refunded charge. The Register uses normal
saved source lines for each actual mail-service charge, with one cart where
possible. Cash payment remains an explicit Register action. Enter in a search,
tracking, signature-name or cash field must not release packages or take payment.
Native keyboard activation of the focused action button remains supported.

One identity check and the store's existing typed/drawn signature policy cover
the enumerated group. There is one signature consent and one pickup receipt.
The pickup receipt shows storage amounts before tax; original Register receipts
retain tax, tender, drawer, operator and later-refund details. A completed package
offers **Open group pickup receipt**. Printing requires a deliberate fresh
original-receipt read under the current employee's access.

## Canonical custody and capacity

The existing protected `mail-services/state.protected.json` may gain one optional
`pickupBundles` array only when the first group completes. Its absence remains a
valid legacy snapshot. An introduced empty/null/non-array family is invalid.
The previous strict 1c5 validator must reject an introduced family rather than
silently interpret grouped pickups as unrelated single pickups. Normal single
pickup behavior remains unchanged.

Limits remain binding together:

| Limit | Bound |
| --- | --- |
| Packages in one group | 2–20 distinct original IDs |
| Completed group receipts | 2,500, within the existing 5,000 packages |
| One group receipt | 128 KiB UTF-8 JSON |
| Settlement references in one receipt | 1,000 |
| Drawn signature | Existing 30-stroke / 2,000-point limit |
| Entire mail snapshot | Existing 16 MiB |
| Other existing mail counts | Unchanged |
| Private pickup draft | 64 KiB within existing 200 drafts / 8 MiB family |

A receipt holds a distinct server-generated UUID, original request UUID and
fingerprint, original review fingerprint, ordered original package IDs, package
and authorization snapshots, exact paid/waived charge references, original sale
IDs, actual finishing employee/register, one signature/consent and its optional
typed-name policy snapshot. Every package points back through
`package.pickup.bundleId`. Snapshot validation checks the links in both
directions, rejects duplicate members/identities and does not duplicate signature
strokes on every package. Public detail/receipt responses expose only signature
method/captured status. Signature coordinates and the session fingerprint remain
inside protected records and encrypted portable backups.

Completed receipts are immutable at the mail store's native update boundary.
Later updates cannot remove/rewrite a bundle and all its package links together.
Later legitimate refunds update separate charge review/audit; they never undo
accepted custody or make a valid historical receipt require a currently
unrefunded sale. Historical validation checks the original immutable paid sale
and exact source line, not a generic paid receipt or today's refund status.

The existing mail record/event/request namespace is reserved against new bundle
and request collisions. Financial, private-draft and mail UUIDs remain typed
source namespaces with explicit foreign keys. E09 does not invent a global
cross-domain allocator or claim the broader future R01 global UUID closure.
There are no new financial events, price/tax policies, cap raises, automatic
history deletion or mailbox date extensions.

## Reviewed mail-charge admission prerequisite

The separate maintenance fix `d5b9c04c4569093a016811f4a0869e64d650ae53`
is retained. Both group preparation and finish acquire the complete parsed set
of original parent-package gates before the Mail queue. Preparing charges uses
the existing pending/superseded-source admission checks for every selected
package. A paid/unconfirmed or refunded earlier source is not permission to
waive, supersede or collect another payment. The final group keeps that permit,
its original private-draft guard and all original paid-source witnesses through
native publication.

The gate is process-local, bounded and never a distributed-lock claim. Existing
global financial Reader heads can conservatively require re-review after
unrelated financial activity. There is no automatic cash retry to hide a changed
head. Existing unknown-result limits and original-request recovery stay in
force. Ordinary audited shelf/tracking/name correction remains available.

A source-set cart has a stable original request identity. Partial accepted source
population is recovered into that same cart and payment stays unavailable until
every selected source is present. If an earlier accepted receipt is found, it
opens that exact original receipt instead of making another payment. Its
same-original-run continuation links only that exact accepted source; later
new-cash callbacks use the normal scoped runner. Remaining genuinely unpaid
sources require a separate deliberate payment. This does not merge or replace
the earlier sale, tender, drawer or operator.

## Atomicity and original authorization

The original counter employee/PIN generation, permission policy and physical
station are captured by the existing actual request context before awaits/body
processing. The model records authoritative actor facts; payload staff IDs and
payment/approval flags cannot override them. A grouped finish also requires the
current private draft's original epoch, revision, employee/register lease and
exact selected IDs/name/scan values.

The model retains the original paid-source readers and checks them again before
the custody mutator, after protection and inside the final native record lock.
All selected package states, authorization, fee/settlement fingerprints, current
signature policy and private editing lease are checked together. One native mail
update marks every member and adds the receipt. A concurrent pickup, refund,
employee change or lease move aborts the group without partially releasing other
members. A known-refund reconciliation may record financial truth while leaving
every package in custody; it does not automatically prepare or collect another
payment.

The accepted native outcome remains saved if access ends immediately afterward.
Reply and UI checks mask late output; they do not veto or repeat accepted truth.
The original request lookup returns the exact saved receipt. A reused request with
different details is refused. A missing/ambiguous original is not permission to
automatically replay custody or fees.

The direct-hub streamed-body tests and paired-client tests are distinct. The
existing paired proxy buffers a local body before forwarding it. Its stale
private source can therefore refuse with private 404/409 rather than demonstrate
that the hub captured identity on the paired PC's first received byte. E09 does
not change that transport or claim otherwise.

## Unfinished work and receipts

The R12 `mail_pickup` kind uses existing protected per-employee ownership,
epoch/revision CAS, register editing leases and explicit owner-reviewed handover.
Only selected IDs/order, query/name typing, current/earlier scan text and an
original pending request hint are retained. PINs, card/tender data, signatures,
identity approval, consent and automatic release authority are rejected.

Resume is explicit. Earlier scan references are retained and labelled as earlier
values requiring a fresh physical comparison. Identity, signature and consent
are reviewed again. A pending original finish is checked before rebuilding its
work. A saved accepted receipt opens as a receipt, not another pickup.
Unacknowledged window typing remains private to its original employee/register;
another employee never adopts it. The UI keeps it before allowing another draft
to replace it. A failed/uncertain draft save does not authorize a blind business
retry. Closing/locking masks old fields even while busy, and each run owns its
callbacks and cleanup so an old result cannot repaint a newly opened view.

After a deliberate handover, employee/register B records the actual finishing
pickup. Original payments retain employee/register A, its original drawer,
receipt, tax and source links. A finished R12 note is cleared only against the
actual canonical group receipt and exact original draft/content references.

## Backup, continuity and evidence boundary

The existing portable business path/encryption family is reused. Strict backup
and continuity validation include group/package links, every original staff
reference, original source payment and the R12 completed-result link. Independent
key restoration must preserve the original receipt/signature bytes while keeping
the replacement PC's newly established owner credentials under existing restore
policy. No purchasing, printing or pickup is replayed on restore.

`E09-Grouped-Package-Pickup-Verification.json` records the exact runtime,
source/test/log hashes and commands. The official bundled-runtime whole-source
Node gate passed **2,904 / 2,904**, including **39 new E09 tests**, with no
skipped or cancelled tests. The official actual-app browser wrapper passed
**33 checks: 23 main and 10 controlled**, with current source/test/toolchain
binding, six owned ports closed, browser closed and protected root removed.
The larger release still requires the parent's complete integrated gates.

The browser covers a genuine five-package source sale and one signature; cash
and signature field Enter negatives; deliberate focused-button activation;
accepted response followed by employee switch and explicit original-employee
recovery; failed-save typing preserved across a receipt detour; original
payment followed by one genuinely unpaid remainder; and narrow geometry,
visible Close, and deliberate original receipt printing. The native tests cover
all-member refund/person/PIN/lease refusal, final record locks, known accepted
truth, strict append-only history, actual 16 MiB family refusal without pruning,
128 KiB receipt and existing signature limits, independent-key portable restore and later
legitimate refunds. They retain unrelated fake business/cart/stock/staff and
per-register printer bindings.

The first full run exposed a pure-import compatibility issue: importing the
existing `linkCurrentRentalPayments` helper also statically imported browser DOM
code through the new print refresh dependency. The new print-only import now
occurs at its actual runtime boundary. All six unchanged mailbox workflow tests
and the final full suite pass. No DOM mock or backend permission relaxation was
introduced. Browser rehearsal also corrected only fixture/timing issues: the
preserved sale is read at its original register, setup errors close owned
resources, responses are awaited before headers, controls wait for completed
rendering, and deliberate held routes are removed after their one planned race.

An independent peer statically reviewed the model/schema and selected-parent
admission/native union with no additional concrete P0/P1 found. That peer claim
does not stand in for a UI test or a physical acceptance check. Browser fixtures
use disposable protected directories and three genuine loopback TLS registers.
Fake commissioning spools from the shared fixture are baseline-only; this pickup
flow adds zero carrier buys, spools, drawer, scale, email or outside effects.
There are no unexpected 500 responses. This cannot certify physical handover,
a real card terminal, carrier account or installed printer.
