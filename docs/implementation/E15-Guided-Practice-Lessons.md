# E15: guided Practice lessons

This group adds five optional short lessons inside the existing separate Practice workspace. It does not activate a live-business writer, printer, carrier, email connection, or new setup credential.

## Operator experience

The Practice banner offers Add two products, Take cash and give change, Come back to a sale, Receive and hand back a package, and Rent and renew a mailbox. One compact instruction follows the learner into the actual Register or Mail services dialog. Sample values, optional barcode text, another-lesson choices, and Stop lesson remain available there. Guidance occupies normal dialog space below its sticky heading; it does not cover payment controls.

The ordinary controls perform every business action deliberately. The coach can open the appropriate existing screen and fill clearly named sample text fields. It never pays, prints, purchases, picks up a package, checks identity or consent boxes, or renews a rental for the learner. Scanner Enter in the Register cash field does not finish payment. Closing and reopening a sale uses the original cart UUID and preserves its two original items.

## Isolation and outcome evidence

`lib/practice.mjs` seeds only its existing memory Practice API before its bootstrap session signs out: two products costing $1.00 and $2.00, their two literal sample barcodes, mailbox 101, a $5.00 monthly plan, and free sample package storage. It uses the ordinary catalog and Mail services APIs. No seed is written to the original store.

`lib/practice-lessons.mjs` observes successful bounded canonical Practice responses. It cannot authorize or repeat the observed operation. Cash completion requires the original employee's actual sample sale, the original cart, both sample items, $3.00 paid, $5.00 received, $2.00 change, and one cash tender. Rental completion requires separate original $5.00 rental and renewal charges linked to their paid sample sales. Package completion requires the original received package and its pickup result. A lost response can leave the accepted canonical teaching outcome under its original employee; it cannot create another financial action.

The navigation step “I closed the Register” is explicitly self-reported. Sample identity and mailbox paperwork remain pretend; these lessons do not certify equipment, compliance, a physical handover, card processing, or carrier acceptance. Lesson progress and sample records are memory-only and disappear when the Practice workspace ends.

## Original person and asynchronous work

Teaching state is private to the actual Practice security session and employee ID. Commands capture the authoritative employee before reading their body, then enforce the original identity and progress revision. A different employee sees separate progress. The same employee signing in again can explicitly resume original saved sample UUIDs.

The browser uses the shared private-view identity, an owned view epoch and run, and a fresh read-only public staff proof before accepting lesson replies. Lock, employee change, fresh PIN generation, role/policy change, or changed owner/station identity removes old guidance even while an old request is busy. Old replies and `finally` callbacks cannot download, reopen a coach, adopt another person's progress, or clear a replacement view. Passive progress reads neither authorize business actions nor rebuild an unchanged control, preserving keyboard focus. Stop invalidates callbacks immediately and remains available while an ordinary Register save is busy.

## Verification

Exact bundled Node 24.22.1 ran 67/67 checks: four new lesson tests plus the existing Practice, owner/PIN Practice, Mail services, and Register cohort. The new tests cover all five genuine canonical sample workflows, original employee and fresh-PIN boundaries, streamed-body identity changes, false completion inputs, exact original references, and unchanged protected original-store bytes.

The pinned managed-Chromium actual-app walkthrough passed 38/38 checks, including 12 controlled races. It completed all five missions through their actual dialogs and payment links; tested held accepted replies across employee changes and same-person fresh PIN; tested a server-side employee change without a manual local context refresh; checked Stop and passive-focus behavior; and checked 860-pixel width plus a compact, non-overlapping coach at 1024 by 768. The source/test-bound browser summary passed `verifyBrowserSummary` with protected original-business bytes preserved, zero outside connections/actions, the browser closed, both disposable ports closed, exit 0, and only the guarded owned temporary root removed.

Evidence: `output/e15-node-final.txt`, `output/e15-browser-final.txt`, and `output/playwright/practice-lessons-e15-summary.json`. The active Register screenshot was visually inspected after the final source-bound pass. No independent peer review or physical-device acceptance is claimed.

## Existing launch limitation, outside this group

The existing paired-client server forwards `/api/practice/start` to its hub, because it is not a local network route. The hub starts its loopback Practice child and returns a loopback URL; another PC's browser cannot reach that hub-local port through its own loopback. This source-level launch gap was reported separately before freeze. E15's verified walkthrough starts the separate Practice workspace on the same PC as its browser; it does not claim paired-register launch acceptance or change network dispatch. A later launch fix must preserve hub authorization, the separate workspace, local-only effects, and original connection fencing, with an actual paired-register proof.
