# R01 shipment payment GET: proposed native/portable compatibility cohort

**Source definitions only; unexecuted.** This isolated child is based on focused freeze `c6e03f2c76648ca38291f0d62ae95581ed9afe49` (production remains `3ac65a52dd7638df87a371808fa2bd4c78ea982a`, original application base `f528974e25f64d30fb297818544a9c85cafedfa9`). Root must review these definitions and the exact future execution/exit-binding protocol before any test, constructor, app, native fixture or restore is run. No shared worktree or existing proof changes are included.

## Finite closure

One proposed explicit entry: `tests/shipping-payment-native-portable-r01.test.mjs`, **10 declarations**, no discovery/name filters/imported test entries. The unpaid/refunded declaration checks two source states within one test. The already accepted41 memory/HTTP cases remain unchanged and are not silently rerun by this file.

| Case | Required original result |
|---|---|
| Native encrypted canonical source, reopen, actual main GET | Exact old paid JSON, receipt/sale/request IDs and cents; selected GET changes no protected files; old full payment/read public methods throw if substituted |
| Native genuine unpaid and original packing partial refund | Exact old false DTOs after reopening, including original sale/status on refund |
| Existing V3 owner archive and reopen | Same original projection/paid GET/financial request; archived actions stay retained, hot journal becomes empty under the existing archive feature |
| Selected native job changes while financial read is held | Old GET refuses, never returns false unpaid/paid; canonical financial state unchanged; fresh GET equals old evaluator on the new original job |
| Index still names a now-missing original | Move only this owned synthetic file into a retained owned quarantine; actual GET returns `SHIPMENT_REQUIRES_REVIEW`, not ordinary404 or false unpaid |
| Unexpected in-place protected-index change | Retain encrypted original first; actual GET returns `TRACKING_INDEX_CHANGED`409, keeps original money/request |
| Corrupted committed archive block | Retain encrypted original first; existing native register **startup** rejects before a GET can run. This case does not pretend the new GET detects arbitrary disk corruption of an already loaded immutable financial head |
| Archived portable restore using independent AES key | Actual restored GET equals original JSON; original money/projection/UUID and archive survive; target owner credential remains its target value; restore-review flag remains set |
| Portable original partial refund | Exact false DTO, complete original refund UUID/pennies/source request under the independent key |
| Portable committed archive omitted | Existing complete graph validator rejects the incomplete original closure; absence is not unpaid/replay authority |

These are ordinary valid old full readers/validators as independent oracles. None is changed. Archive creation calls only the **existing** V3 fixture archive operation with explicit trusted owner/station details after future approval. Portable restore calls only existing inspect → deliberate stage → apply in the separate owned replacement directory. No new archive/cold format, schema, index, pruning, cap or live activation is introduced. No payment or purchase is attempted after restoration; the target stays under its existing restore review.

## Storage admission before effects

The first fixture operation calls `requireTestStorageScope()`. It requires `os.tmpdir()` to equal the inherited descriptor's `root/Temp`, validates that parent through `assertTestStoragePath`, and verifies the approved `shipsimple-health-canonical240-` prefix/parent **before** `mkdtemp`. Every fixture then captures exact bigint directory identity with `directoryIdentity(lstat(...,{bigint:true}))`, rejects a link/resolved replacement, and rechecks original scope/path/identity around subsequent fixture actions. No missing-directory, unsupported `memory` option, default AppData, Desktop/Startup or cwd-based native store is admitted.

Every business factory receives an explicit path below this root and an explicit synthetic AES-GCM cipher with `restrictPermissions:false`. The registered root already has its reviewed private inherited ACL. No Windows DPAPI/key/account, certificate, firewall, managed host, printer, scanner, scale or carrier action is requested. The source and replacement ciphers have different random keys and different IDs. Demonstrating their incompatibility is a synthetic independent-key portable check, not a second physical PC/Windows identity acceptance claim.

Named path families, all under the same retained fixture root:

- `Source/Data`, `Source/Data/register`, `Source/Data/shipments`, and normal API-owned sidecars below `Source/Data`;
- explicit disabled local-address setup and no reference auto-refresh; server-derived ancillary/continuity **path checks** resolve only under the owned `Source`/`Replacement` parent;
- `Backups` for the existing encrypted portable envelope;
- `Replacement/Data` and its existing restore stage/previous siblings under `Replacement`;
- retained missing-original quarantine and encrypted-original copies directly under the fixture root.

There is no `rm/unlink`, recursive directory move, cleanup retry or root adoption. The missing-original case uses one checked same-root file rename; corruption cases preserve their original encrypted bytes with `wx` before overwriting their own synthetic file. Existing restore performs its reviewed staging/directory swap only inside the named replacement subtree. All roots, originals, quarantine and staged/previous artifacts remain retained for inspection.

## Actual route and lifecycle boundary

The definitions create the actual `createApi` and `createAppServer` with a supplied API, native store/register/job objects, explicit cipher and counter-only intentional disabled-staff mode. Supplying the API deliberately skips managed network/bootstrap creation; this is not a paired/TLS/failover test. The existing main entry still captures its original request scope, the GET still uses the original native job/index proof and captured financial reader, and the old DTO remains independent.

The helper starts only OS-assigned numeric127.0.0.1 ports and excludes4173/4174/4175/4188. It registers `t.after` before server creation, closes all connections and awaits server close/API shutdown, then checks zero injected outside/native-effect counters. Provider/adapters/printer callbacks deny effects. No browser/QA cache or installed app is used. Whole-file read-only hashes are taken only over explicitly owned fixture paths, after normal API/session initialization, to isolate the selected GET's read-only assertion.

The selected native job-change hold occurs **after** the native job proof was obtained, during the financial-snapshot await. It does not deadlock a held same-store native queue, invent a global money lock or claim pending-write/hostile-filesystem atomicity. No arbitrary file-growth allocation guarantee is added. Current point-reader/native proof limits and existing2MiB payment proof bounds remain unchanged.

Future execution must use the central inherited launcher, exact Node24.22.1 runtime, this one explicit test entry, native exit/PID recorded before parsing, fresh immutable output label, source/test/runtime/harness before/after binding, retained original scope and independent owned-child/listener shutdown evidence. A failure or new scope/policy refusal must be preserved and inspected; no alternate executor, weakened guard or cleanup retry is authorized by these definitions.

This proposal supplies no fresh execution, archive, portable, independent-key, browser, hardware, performance or whole-release proof. The remaining R01 financial64MiB cold-projection lifecycle stays incomplete.
