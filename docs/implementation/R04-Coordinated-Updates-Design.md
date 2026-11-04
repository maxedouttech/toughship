# R04 coordinated updates: software boundary and contracts

This branch adds production compatibility guards, a bounded protected coordinator, a real isolated-directory node executor, a signed release verifier, and an owner readiness/recovery screen. It does not install or enroll a real supervisor or trust root, update the developer PC, alter the shared restore stage, migrate a data schema, or claim application Authenticode signing. R03 must supply the persistent Windows supervisor. Until that integration is commissioned, the production owner screen shows installation as unavailable.

## Exact release compatibility

`readRunningRelease()` hashes installed server/lib/dist/windows/package bytes in deterministic path order. The immutable per-process identity is `{protocol:1,version,build}`. It distinguishes different source bytes with an unchanged version. Health and `/api/release` expose this nonsecret descriptor.

An installed `createAppServer()` stamps its release token into the initial HTML. `release-client.mjs` retains that original token and attaches it to every same-origin API mutation. It never obtains a newer server token to bless already-loaded code. Missing and mismatched tokens fail before local connection actions, forwarding or business dispatch. A friendly notice preserves the DOM; no reload occurs. Explicitly injected/custom-API test harnesses can opt into strict enforcement through `releaseOptions.enforceBrowser:true`; the actual strict three-register browser fixture does so. Static public-site previews have no local protected API and remain unchanged/read-only.

The existing browser helper makes isolated-world requests, so it sends the original HTML token itself and declares helper protocol 1. In-page helper calls use the central wrapper. This does not replace origin, employee, owner, CSRF or signed device authorization.

Register TLS transports first check the receiver's read-only release endpoint before a mutation. The receiving hub independently rejects missing/mismatched installed peer tokens after device authentication, and preserves the original browser token through its header filter. Continuity mutations similarly preflight the receiver and bind the sender's release into the Ed25519 transport proof. Status/recovery reads remain possible. An unsupported legacy receiver fails preflight before a new client sends a mutation; old senders fail the new receiver's own guard. First rollout from legacy binaries remains a supervised, drained maintenance transition; software cannot retrofit a guard into an already-running old binary.

## Publisher signature

`release-manifest.mjs` accepts a bounded exact-schema detached Ed25519 envelope with an explicitly configured publisher key ID. The signature binds canonical manifest bytes, exact archive SHA-256/size, every file path/hash/size, exact app identity, validity dates, and unchanged data/rollback schema 1. Unknown keys, invalid signatures, expired manifests, unsafe/duplicate Windows paths, linked files, altered archive/tree bytes, mismatched versions and unsupported schema changes fail closed. Limits are 4 MiB manifest, 20,000 files, 64 MiB/file, 512 MiB extracted total and 768 MiB archive.

`scripts/release/verify-signed-release.mjs` validates a separately supplied public trust file (up to eight Ed25519 keys, each with its SPKI fingerprint), the archive and extracted folder. It performs no installation. It refuses private keys in the public trust file. Synthetic tests generate keys only inside disposable test memory/folders. No production signing key, trust enrollment or universal signing identity is created.

## Coordinator journal and state machine

`createClusterUpdateJournal()` uses a dedicated protected sidecar outside business and device roots. It is capped at 8 MiB, eight plans, 202 nodes, 1,800 steps per plan and 256 request receipts. There is at most one active plan. Unknown fields, bad IDs, inconsistent receipts and unsupported phases are rejected. Capacity refuses another plan; it does not delete history.

`createClusterUpdates({journal,trustedKeys,providers,runningRelease,now})` exposes `status`, `inspect`, `advance`, `rollback`, `cancel`, `receipt` and `guard`. Requests carry stable UUIDs and exact journal revisions; actors are trusted request-local actual employee/station IDs, never client-supplied. Original request receipts handle lost final replies. Every external step first saves a durable intent with one immutable operation ID. Interrupted retry uses that same step ID. Different input under an existing request ID or stale concurrent commands fail. Authorization is checked after awaits and at the final protected rename.

Phases are inspected → staged → draining → paused → installing → verifying → complete. A persistent authority pause precedes drain/backup/snapshots. Registers stage first, then the spare, authority and main install in that order. All snapshots and the checked backup refer to the original authority head. Saved carts, employee attribution, open drawers and device bindings are preserved rather than closed/recreated. Uncertain carrier/payment/print outcomes, changed topology, offline or unsupervised devices and unverified backup block installation.

`guard` denies business mutations during draining/installation/recovery and leaves reads and explicit access/update-recovery routes available. An interrupted operation remains paused; no timeout silently resumes the old store. Cancellation before code installation releases the original barrier only after checking the original release. Rollback changes code only, verifies the preserved source tree and original record/device hashes, and requires all nodes to return to the same original release before resume. It never rewinds financial data.

## R03 supervisor/provider obligations

The coordinator intentionally has no process-kill, privileged shell or arbitrary-path endpoint. The default app has no provider set and `Apply` is disabled. A commissioned provider set must implement all of:

- `environment()`: fresh installed identities, online/supervised status, one cluster ID, original root-binding hashes, correct roles and absence of restore/external-action uncertainty. No fallback standalone store is permitted.
- `stageNode(input)`: independently authenticate the publisher, exact archive and staged tree on that physical PC; retain its original release and return the original operation receipt.
- `pauseAuthority(input)`: persist the full plan/cluster/topology and a nonexpiring maintenance barrier on the authority and supported recovery copies. Suppress ordinary lease promotion/takeover while that barrier is active. Recover it across supervisor/process/PC restarts; one missing coordinator PC must not create a second store.
- `drainNode(input)`: block new work, drain background/API/device queues, and obtain positive protection acknowledgments for every active browser's volatile entries. R12 draft saving must finish before acknowledgment. Merely having an open cart is not a reason to clear it. No blind print/purchase/email replay is allowed.
- `verifiedBackup(input)`: create and decrypt/read back a separate backup of the exact paused authority head. `independentCopy:true` means a distinct checked software copy, not proven offsite or physical independence. Preserve it and the previous app after success.
- `snapshotNode`, `installNode`, `verifyNode`, `rollbackNode`: use the durable local executor, keep the exact original business/device roots, and return strict original-operation receipts.
- `resumeAuthority(input)`: while still holding the persistent barrier, freshly check **all** `input.preservation` snapshots and expected running release/node/topology bindings, absence of uncertain work and a consistent authority head. Previously cached verify receipts alone do not authorize resume. Reopen the one authoritative store only after all checks; persist/reconcile that original resume operation if its reply is lost.

Every hook receives stable `planId`, `operationId`, `nodeId`, exact signed manifest digest, original source/expected release, barrier and trusted synchronous `authorizeNow`. The effect hooks must call the guard immediately before their own irreversible action and return an idempotent original receipt, even after an interrupted reply. Reject Promise-returning authorization checks. The coordinator cannot turn an unsafe arbitrary provider implementation into a safe Windows supervisor; commissioning and integration tests must prove these obligations.

## Health-only restart gate

`createAppServer({maintenanceOptions:{readPauseState,storeBinding,handleRead?}})` checks the synchronous exact `{paused,planId,barrierId,head}` state before opening any business store or constructing network/continuity runtimes. Missing, unreadable, malformed or Promise-returning state fails closed. A held child exposes only loopback maintenance health/release, a friendly held-update page, and optional independently authorized GET-only recovery/status handlers. It starts no business store, network/print worker, monitor/promotion or background job. Clearing a hold does not activate that child; an explicitly approved supervisor restart is required. `MANAGED_MAINTENANCE_PROTOCOL=1` lets the supervisor refuse older servers that would ignore this option. Maintenance health/release can include the configured original `storeBinding`. This boot gate does not replace the authority's persistent runtime maintenance fence.

## Real directory executor

`createDirectoryUpdateNode()` takes explicit old-app, staged-app, metadata, protected business and local-device roots plus a package resolver, pinned publisher keys, cipher, authority check and persistent `processControl`. It rejects overlapping/linked roots and out-of-root saved paths. It verifies and copies code into a new release folder using exclusive files, retains the previous app, records its full tree hash, and snapshots original protected bytes. A changed protected snapshot fails before stopping a process.

The node journal records intent → stopped → pointer → started → done. `processControl.stop/start/setLaunchTarget` must be idempotent for the exact original operation ID and node/store binding. The persistent supervisor must verify its exact owned process, never kill another process, save/migrate only known startup/shortcut records, and launch with the original business/device roots. It must read the node journal after interruption instead of starting a stale independent store. Tests exercise actual protected journal reopen and real directory copies with synthetic process-control receipts; they do not commission these Windows controls.

## Verification and remaining acceptance

Synthetic tests cover publisher/tamper/path rejection, strict actual HTTP browser fencing, register/continuity TLS peer guards, all 23 post-effect coordinator interruption points in a four-node plan, CAS/idempotency, authorization loss, real isolated-directory copy/stop/pointer/start recovery, unchanged carts/drawers/printer bytes and code-only rollback. Browser tests exercise the actual three-register app and its readiness menu with strict browser guards. Full suite and exact frozen-source evidence are recorded separately.

Remaining: production publisher custody and release signing; R03 persistent Windows supervisor plus startup/shortcut migration; authority barrier/plan recovery integration; R12 all-browser drain acknowledgments; supported first legacy rollout; independent Windows-PC power/partition/update/rollback rehearsals; and physical hardware acceptance. The current release does not call those tests complete.
