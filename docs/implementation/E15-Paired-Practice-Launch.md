# E15 follow-up: Practice on the requesting paired PC

This separate follow-up closes the paired-client launch limitation recorded in the frozen guided-lessons group. It does not change the installed app, the primary checkout, production credentials, certificates, hardware, or release version.

## Request path

The Quick guide first obtains a short-lived launch context from the actual shared store. The browser's public employee fields are comparison hints, never authority. The hub's actual security session, counter permission, policy, original physical station/device generation, Origin, CSRF, and browser/peer release checks remain authoritative.

For a paired client only, its existing network runtime handles the exact local `POST /api/practice/start` before normal business forwarding. It derives the origin and return URL from the bound loopback socket. It uses the existing pinned TLS client to request hub authorization; no transport headers, device secret format, or certificate trust rules change. The hub prepares a permission and never starts a Practice workspace for this request.

The local runtime creates the separate memory workspace using an opaque local owner key, copying no real business records or credentials. After the asynchronous sample setup, it obtains a second hub confirmation before returning its local URL. Confirmation runs inside a **new** request and its current read-safe authority. Only immutable comparison descriptors cross phases; ended HTTP operation closures do not. A changed employee, fresh PIN generation, policy/role, device, owner-derived permission lease, continuity node/cluster/lease/term, origin, request tuple, local boot, or expired permission refuses the old request.

The normal standalone start remains available, including the earlier empty-object API request. It now captures the original authorized person before reading the body and rechecks after sample setup. The current browser always uses the nonce path. A remote device cannot call the hub start route to create a hub-local workspace.

## Bounds and lifecycle

Launch contexts are memory-only, capped at 128 and valid for 30 seconds. Their exact lifecycle is ready, prepared, consumed; expired, missing, or consumed requests cannot recreate a permission. The local request table is separately bounded at 128, retains fingerprints rather than raw cookies, and rejects a repeated original request. The hub also enforces 12 context requests and 24 launch phases per minute per actual session. Bodies are capped at 2 KiB and replies at 4 KiB. Practice authorization and context routes are exact read-only classifications: no protected staff write, continuity mutation intent, shared-store change event, or financial/device approval is created.

Original launch claims on a pending local workspace are capped at 128. Each claim settles once. A failed A confirmation cannot close a workspace still owned by pending B, and a stale A cleanup cannot close a different newer child. The last unreturned claim can close only its own original pending workspace. A workspace already returned to a user is preserved after later failed confirmations. Invalid public metadata, invalid URLs, JSON serialization failures, and authorization failures all release the caller's own unreturned claim. Runtime shutdown drains its pending requests and closes its owned workspace.

The browser invalidates pending launch callbacks and fallback links on its private-view identity change and on immediate staff-entry Lock. Before opening a tab, or following a fallback link, it reads the actual current session again. An old reply cannot open a tab, restore an old link, or clear another employee's newer loading state. It never retries a business action, payment, print, or original launch automatically.

## Verification

The bundled Node 24.22.1 cohort passes 66 checks: eleven new launch tests plus 55 existing Practice, lesson, staff/PIN, network-runtime, transport, and shared-change checks. The genuine loopback-TLS fixture runs one hub and two separate paired local runtimes. All three obtain distinct actual Practice servers and their own exact return URLs. Strict before/after hashes of the protected synthetic original owner, staff, and business files remain unchanged across the three launches; no outside service or printer is called.

Negative checks cover CSRF, Origin, build, cross-device cookie/nonce use, old packets, TTL and capacity, consumed permission, employee changes and fresh PIN after accepted preparation, original-before-body scope, fresh read-only request authority, shutdown during setup, invalid output, old/new children, and the reproduced concurrent A/B unreturned-claim race. The race was first shown failing against a genuine memory Practice child, then fixed with individual claims and tested with two held confirmations.

The actual full-app managed-Chromium walkthrough passes 20 checks including 11 controlled cases: employee A to B under the unchanged owner lease, same employee with a fresh PIN, direct server-side change without manual local refresh, Lock while a successful reply is held, old-finally versus new-view ownership, explicit reopen, sample PIN isolation, and narrow Quick guide layout. Its strict source/test/toolchain-bound summary verifies unchanged protected owner/business bytes (excluding deliberate staff sign-in audit changes), no outside or device action, the browser closed, all owned loopback/TLS/Practice ports closed, exit 0, and only the guarded owned disposable root removed. The final screenshot was inspected.

Evidence is in `output/paired-e15-node-final.txt`, `output/paired-e15-browser-final.txt`, `output/paired-e15-claim-before.txt`, and `output/playwright/practice-paired-e15-summary.json`. These are real Windows software/runtime/TLS tests with synthetic data on one computer. They do not claim commissioning on three physical PCs, a live store, live carrier/card accounts, a third-device continuity promotion, or physical equipment acceptance.

## Integration

Apply after the frozen guided-lessons commit `a388b9c`. Preserve concurrent private-output API guard and dispatch unions. This group edits no `counter.mjs` reporting code, financial writer, transport, or `server.mjs`; the API change is an early exact Practice route, its controller construction/close, and removal of the old hub-start branch. The runtime change is the exact client-local start hook and owned-workspace shutdown. No new trusted production key or device enrollment is required.
