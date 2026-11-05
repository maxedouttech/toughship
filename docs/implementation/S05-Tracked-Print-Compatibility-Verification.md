# S05 tracked-print compatibility: separate focused result

Runtime source: `edd1a542485984467899aedb654348d614136fff`. Execution checkout:
`e927f532a69858e36b7c219c48583893544530f6` (the earlier 147-check proof and
source-only fixture inventory). Root reviewed these three exact existing entries
and their memory/fake-provider/printer closure before authorizing this one run.

**24/24 passed; fail/cancel/skip/todo 0; native launcher exit 0.** The native
launcher exit, propagated from the test child, was saved immediately on return
in `output/tracked-print-compat-exit.json` before any totals parsing. Explicit TAP
is preserved. No production/test/fixture correction occurred while running.

```text
runtime/node.exe scripts/test-safety/launch.mjs --test --test-reporter=tap
  tests/tracked-print-guard.test.mjs
  tests/label-care-shipping223.test.mjs
  tests/payment-effect-guards-stagea240.test.mjs
```

There were no name filters or imported registering suites. This separate result
does not replace the prior 147/147 fake-component/pure evidence or merge their
scope/root identities.

Before/after raw-byte manifests are identical: **827 production files** from the
release policy's complete executable trees/files/helper list (no documents),
**11 exact entries/non-registering fixture/launcher/policy files**, and approved
runtime. Both SHA-256 values are
`ad0358d69a4f2657082d08dcd3a2f5c7c74c74d09af248dde45697306d343e05`.
CMD bytes were not normalized. Exact bundled Node 24.22.1 SHA-256 remains
`d702daa815eabbff763c7d3808e235cf031cf2ca70211b56847bc72f51e240e5`.

Original registered central-launcher root:

```text
C:/Users/maxwa/AppData/Local/Temp/shipsimple-test-run-Eja7dR
```

The root/logs are retained. No manual cleanup, retry, scope replacement or
historical descriptor retrofit occurred. Normal central root/ACL/preload admission
was used. No full execution-closure/QA receipt or independent port-removal proof
is claimed.

| Preserved artifact | SHA-256 |
| --- | --- |
| `output/tracked-print-compat-tap.log` | `3c4e5eafb950b982acd3874bee7bdae1734e6470bddc375c64ec994415bcf834` |
| `output/tracked-print-compat-exit.json` | `be0f96c7d6f149149b971f3c12fbf1e0052d108ea8eca4be0336798265f8b153` |
| `output/tracked-print-compat-before.json` | `ad0358d69a4f2657082d08dcd3a2f5c7c74c74d09af248dde45697306d343e05` |
| `output/tracked-print-compat-after.json` | `ad0358d69a4f2657082d08dcd3a2f5c7c74c74d09af248dde45697306d343e05` |

The suite uses actual controlled loopback HTTP APIs with memory settings/jobs,
staff/Register/closeout state and intercepted synthetic provider responses. Direct
label-care cases also use explicit memory stores and private fake paid/printer
dependencies. Native printer code is reached only with an explicit fake runner;
no Windows queue/device or external carrier service was selected. These are
memory/fake-effect compatibility checks, not protected native-store, paired TLS,
real money, carrier postage/refund or physical printer acceptance.

Existing lifecycle limits from `S05-Tracked-Print-Compatibility-Closure.md` remain:
the EasyPost fixture's hook closes its server but not `api.close()`, and a base
shipping-browser factory creates an unlistened memory server/API not explicitly
closed by the payment fixture. The active payment test API/server closes and the
test child exited successfully. No stronger independent resource closure is
invented from that exit or these older hooks.

Central source validation is still V1-only; owner producer, native/portable V2
acceptance, source-hold release, shipment reconciliation and other eligibility
caller wiring remain unactivated. This result does not establish that queued or
unknown native work is physically resolved, and does not permit cancelling,
redirecting or replaying such work.
