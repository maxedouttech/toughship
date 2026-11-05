# Deterministic stale-ack and explicit expiry result

ONE authorized exact two-entry, concurrency2/TAP cohort passed **6/6**, with
zero failures, skipped, cancelled or todo cases on source
`89d9a1a2496c99f458425b1a7d0c2c07d8b4e3a6`.

This is deterministic functional protocol+deliberate expiry evidence only.
It is NOT3-second real-time performance acceptance, physical printing acceptance,
a passing full release gate or a relabelling of the prior failed real-clock
cohort. Original source376494, diagnostic freeze d7df944, TAP/root/logs remain
unchanged historical failure evidence.

The same first original label loses its ACK reply. Before its next agent tick,
the second original label is pending inside the same coordinated transaction.
That tick acknowledges the stale original FIRST, then pulls/starts the waiting
second label. All old queued/order/journal/coordinator/replica oracles pass;
only fake Windows IDs101 and102 are produced once each. No warm or early-flush
tick is added. Every printer deadline is still exactly createdAt+3000 and poll2
is unchanged; only printer/agent business `now` is explicit and deterministic.
TLS/controller/witness15-second/agent monotonic/native/RPC clocks stay real.

Only after every original assertion, the named expiry subtest creates a third
original and advances print business time to deadline+1. With no extra agent
tick it requires HTTP409 STATION_PRINT_TIMEOUT, the exact original cancelled
UUID/operation/fingerprint/timestamps retained, no start/WindowsID/ZPL, no extra
fake spool and no alteration of either accepted prior queue row or journal.

Native central launcher PID87832 / creation
2026-11-05T06:01:25.4537745Z was saved before wait. Its propagated native exit0
was durably saved before totals parsing. Exact bundled Node24.22.1 SHA256
`d702daa815eabbff763c7d3808e235cf031cf2ca70211b56847bc72f51e240e5`.
All2,135 tracked files,781 production files,8 selected test/harness/policy/drivers
and runtime were identical before/after; both raw manifest SHA256
`db44a129194819146812ad61f44e8757ac2986bdf738f30bef97eceb5877e474`.

Original outer run root retained:
`C:\Users\maxwa\AppData\Local\Temp\shipsimple-test-run-kxixT2`.
Existing reviewed synthetic fixture teardown completed; independent TCP port
closure and inner-root-removal proof were not added or inferred. No full scope
receipt or QA identity is retrofitted. No real hardware/account/store was used.

Raw TAP, launcher log, native PID/exit and manifests remain under ignored
`output/stale-ack-deterministic6*`; exact hashes are in the adjacent JSON.
The complete maintenance/Next source must still pass fresh full gates after
integration; no further cohort or source change is justified by this component
pass alone.
