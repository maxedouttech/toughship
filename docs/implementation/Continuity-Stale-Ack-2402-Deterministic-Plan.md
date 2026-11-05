# Deterministic stale-ack protocol and explicit print expiry

SOURCE/TEST DEFINITIONS ONLY. No parser, module import, factory, test, TLS,
provider, app or device has run in this child.

Parent: `d7df9441b5d9e0c9c0b3b1a64c46c25636ded976`, preserving its failed
real-clock diagnostic on source376494. That original4-pass/1-fail proof and root
`shipsimple-test-run-Xy38eX` are unchanged historical evidence. This child makes
no production-source, timer, safety-guard, schema or timeout change.

## Finite source verdict before this proposal

The called path has no demonstrated1000ms scheduling/poll delay:

- `continuity-runtime.mjs:86` dispatches directly into `runRelated`.
- `continuity-coordinator.mjs:32` uses immediate related/capture Promise queues,
  then original authority checks, work and checked capture. It does not wait for
  a runtime poll tick.
- `continuity-runtime.mjs:75` client setup polling returns immediately for this
  hub fixture. The1000ms poll interval at92 does not dispatch its print actions.
- Monitor1500ms and lease heartbeat duration/3 are independent. The1000ms
  remote probe is a failure deadline, not an intentional sleep; HTTPS starts
  directly. Source/replica/sidecar queues have no delay timer.

The prior990/1100/989ms spans prove elapsed work, not its CPU/IO cause or a fixed
polling bug. No product scheduling/performance fix is proposed.

## Exact fixture delta

The ONE existing stale-ack fixture creates a local `printClock.value` once and
passes its `printNow` function through the already-supported `now` option to
only `createStationPrinter` and `createStationPrintAgent`. No global Date,
clock, environment or other constructor is replaced. The two original labels
use constant print business time; this is an explicit deterministic functional
protocol test, NOT a3-second real-time or production performance acceptance.

The numerical printer wait remains3000 and its poll remains2. Every
`waitForPending` return asserts `deadline-createdAt ===3000`. The original
first-lost-ACK tick, first original queued result, unacknowledged journal,
second-waiting-label creation, and second tick's stale ACK-before-pull/start
assertions stay in their original order. No warm tick, no early ACK/flush,
no new worker start and no pre-second agent tick exists.

Real clocks remain real: pinned TLS and transport timestamps/replay windows,
continuity runtime/coordinator/source/witness clock and15000ms lease,
coordinator monotonic guard/heartbeat, agent monotonic start-grant deadline,
RPC/native/Windows helper timers and storage/final-publication checks. They can
still refuse genuine lost authority or unconfirmed source; this clock does not
provide a guard bypass.

`startLabel` returns its already-created original request UUID as test metadata.
The existing failure-only diagnostic includes the print business time and its
explicit deterministic mode. No new imports, factories, native effects,
request/replay path or production files are introduced.

## Separately named deliberate expiry control

Only after ALL original protocol assertions finish, one awaited named subtest:

1. Captures the two existing accepted queue/journal rows, two spool names and
   original fake Windows IDs101/102.
2. Enqueues a third original request and awaits the existing related-job pending
   hook. Requires pending state and exact original request/source/attempt UUIDs;
   requires its configured deadline difference3000.
3. Advances only print business time to exactly `original.deadline+1`, proving
   elapsed business time3001. It does not tick/start the agent or warm/flush ACKs.
4. Awaits that exact original request and requires HTTP409 /
   `STATION_PRINT_TIMEOUT`, the existing handled-error return, and that same
   original queue UUID/operation/fingerprint/timestamps retained as `cancelled`.
5. Requires no startedAt, Windows ID, retained ZPL, third journal row or extra
   fake native spool. Both accepted original queue rows and the whole prior
   agent journal remain deep-equal values. Existing Windows IDs remain
   exactly101/102 and unique. No retry, queue cancellation API, duplicate print,
   hold clear or accepted-result alteration occurs.

The existing source's timeout may make its coordinator uncertain; the control
never turns that refusal into authority or reuses the cancelled request.
Existing reviewed teardown remains untouched, as do its independent-port/root
proof limits. No manual cleanup is added.

## Proposed exact future cohort and evidence boundary

Requires root source/import/fake-effect review before ANY execution. If approved,
use exact bundled Node24.22.1 + inherited central launcher, TAP and concurrency2,
exactly the two original entries, no name filters:

```text
runtime/node.exe scripts/test-safety/launch.mjs --test --test-reporter=tap --test-concurrency=2 tests/continuity-stale-ack222.test.mjs tests/continuity-replica222.test.mjs
```

Expected Windows TAP declarations:6 =4 original replica cases +1 original
stale-ACK parent +1 named expiry subtest. All existing oracles remain; zero skip
or cancel is required. Keep native PID/creation and exit durable before parsing,
complete before/after production/test/harness/runtime hashes and the original
registered run root/logs. A future pass would prove deterministic functional
protocol+expiry only, not repair/relabel the previous failed real-clock full
cohort or establish store/native/performance acceptance.

Diagnostic test SHA256 for this definition: `2fc63fa030102a97e6d861a86a05420f0ee1f9bf8230ea40276078841e131067`.
Import/factory/effect closure is unchanged from the164-file original source
closure except this test body; no registering suite import or new helper entry.
No source or test execution is claimed.
