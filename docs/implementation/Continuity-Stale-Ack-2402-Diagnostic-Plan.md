# Continuity stale-ack diagnostic proposal

Baseline: `0e2720aa161e7971a351d4c817de408db9341393`. Separate branch `diagnose/continuity-stale-ack2402`.
This is a TEST-ONLY diagnostic definition and source review. No parser, imports,
constructors, test, TLS process, provider, printer or app has been executed here.
Production source, queued oracle and all timers/guards are unchanged.

## Observed full-cohort failure

The retained candidate2 TAP reports 3,147 tests, 3,146 passing, one failure,
zero skipped/cancelled. `continuity-stale-ack222.test.mjs` first queued assertion
(original line45) received `undefined`, case duration 7,173.813ms. The adjacent
queued replica cleanup case took 51,235.9736ms. TAP adjacency does not prove
wall-clock overlap or causation; the full run used test concurrency2.

`lib/continuity-runtime.mjs:26` sends an error JSON/status and returns boolean
`true`. `wrapBusiness` at89 catches a printer/coordinator error and can return
that boolean. Consequently the existing `original.status` assertion does not
show whether it was a station deadline, continuity refusal or failed final
replication. `station-print.mjs:83` converts a deadline into cancelled/unknown,
and `resultFor` at13 throws its typed printer error. No precise error/body was
saved by the old assertion. No product failure cause is claimed yet.

## Narrow diagnostic delta

Only `tests/continuity-stale-ack222.test.mjs` changes, plus this document.
The first and second original queued assertions are retained exactly. Before
those assertions fail (or their original Promise rejects), `t.diagnostic` emits
one bounded synthetic metadata object:

- Result type/status and actual response HTTP status, error code/message and body size.
- Up to32 original dispatch rows: inventory/pull/start/ack, job ID, status and start/end elapsed milliseconds; up to16 fixture milestones.
- Up to4 hub queue and4 agent journal rows: original IDs, status, created/deadline/start/finish times, Windows job ID, acknowledgement flags and bounded error/message.
- Agent public state, up to4 synthetic document names already in `spools`, and current coordinator active/uncertain/in-progress/queued/lease/head fields.

No ZPL, body payload, claim/start token, key, certificate, private settings or
full business record is output. Response JSON parsing, queue/journal cloning
and status capture happen only after the observed failure; success-path
instrumentation adds timestamps and retains existing response references.
No new await, RPC, provider call, file read/write, timer or generated identity is
introduced by diagnostic capture. Capture failure reports its own bounded error
and does not replace the original assertion/error. This does not normalize a
handled `true` result into success.

The cold agent currently performs its initial inventory before pull/start/ack
(`station-print-agent.mjs:41`). The fixture manually publishes printer inventory
before runtime setup but does not warm the new agent after creation. This could
consume some of the first label's3,000ms wait. The new trace distinguishes it;
no warm tick or setup-order change is made or approved by this diagnostic.

## Exact existing effects and teardown closure

The stale test uses explicit `root/business` native settings and
`root/continuity` native local continuity records, both with an injected random
synthetic AES cipher. Hub printer queue, agent journal, witness metadata,
profile metadata and spare/witness replicas are explicit memory factories.
Runtime's internally created local replica is below the explicit continuity
root. No `createShipmentStore` or implicit native root occurs in the entry.

It creates an ephemeral Windows RSA/X509 identity using the existing bounded
PowerShell certificate helper: bytes only, no trusted-root/certificate-store
mutation. Three loopback TLS ports are obtained from port0, exclude4173/4174/4175,
and use pinned synthetic certificates. Local printer is a throwing fake;
agent printing is an injected fake that pushes a document name and returns a
synthetic Windows job ID. Firewall is an injected throwing fake. The agent is
not started as a polling loop; only the two existing explicit `tick()` calls run.

Existing teardown remains: agent stop, runtime close (timers/service/RPC close),
printer stop without cancellation, listener closeAllConnections/close, then
existing prefix/parent-checked fixture removal under the inherited owned Temp.
No manual cleanup is introduced. Existing teardown does not independently
TCP-probe all ports or verify inner-directory removal beyond `rm` completion;
Node exit must not be relabelled as such independent evidence. The central outer
run root/logs remain retained. Failure evidence must be captured before teardown.

## Competing exact file and finite proposed cohort

`rg` locates the adjacent case at `tests/continuity-replica222.test.mjs:28-29`.
That file has four top-level cases:75,000-entry portable seal over independent
keys/chunked parts;70-commit reachable cleanup;66-commit held export/queued cleanup
and damaged retained-manifest refusal; orphan-part cleanup/invalid-folder refusal.
It uses explicit `root/replica` and `root/other-key` paths, injected AES,
synthetic settings/Register schema data, no provider/device/server/network.
Its existing `t.after` removes only its allocated replica fixture under guarded
Temp; do not add ad hoc cleanup. No source changes to that file are proposed.

A bounded diagnostic execution, IF separately reviewed/authorized, should use
exactly these two entries, no test-name filter:

```text
runtime/node.exe scripts/test-safety/launch.mjs --test --test-reporter=tap --test-concurrency=2 tests/continuity-stale-ack222.test.mjs tests/continuity-replica222.test.mjs
```

Expected declarations:5 on Windows (1 stale-ack +4 replica), zero skip/cancel.
Preserve waitMs3,000, pollMs2, the15000ms witness lease, runtime/coordinator RPC and
heartbeat timers, native/path/final-publication guards and queued assertions.
An isolated pass would not explain or replace the failed full cohort. A failure
should supply its response/trace before any fix is considered; no blind retry or
deadline increase. A reviewed setup-only warm tick would be a later separate
proposal only if the trace supports it.

## Static identities

Original stale test SHA256: `f4f863b54698f11986c97273660fdae42b763ee3da9403c3ee7fef003ea5b1ed`.
Diagnostic stale test SHA256: `0e44ca6bc8ce6371abf5610c78a0089463395b96f729a9d64114d4b3e2a54238`.
Complete literal-source closure (164 files, unresolved literals:0):
`output/continuity-stale-diagnostic-source-closure.json`, SHA256
`d511cdb0af16f165c843e8af5f91af42a969539eb2fd12110527c763d44aedd2`. This is a text-scan manifest, not a parser/execute result.
Candidate2 TAP SHA256: `4c30eb8c9701b8f4bd881a6532864584b9f293a4ce0d192b0504aeadd2943256`.
The inherited launcher/preload, runtime, complete production and exact two-test
before/after hashes, native child PID/exit-before-parser receipt and raw TAP
would be captured by the authorized run, not invented by this source proposal.

No parser-only check or test was run. No running/live store or process was read.
