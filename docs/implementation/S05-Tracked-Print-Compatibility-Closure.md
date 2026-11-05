# S05 three compatibility entries: source-only fixture inventory

Read on frozen source `edd1a542485984467899aedb654348d614136fff`, after the
authorized 147 component checks. These three entries and their fixtures were
read as source only: no imports, constructor invocation, server, native action,
provider call, QA run or compatibility test execution was performed for this
inventory. This is not a compatibility pass or independent cleanup proof.

| Entry | Selected fixture/effect closure |
| --- | --- |
| `tests/tracked-print-guard.test.mjs` | `easyPostApiFixture` uses `createMemoryStore`/`createMemoryShipmentStore`, a real memory Register when requested, custom API and loopback server at port 0. `createEasyPostFixture` fully intercepts provider/label Responses with synthetic keys/data. Production `printer.printZpl` is used only with the entry's explicit fake runner for both enumeration and print; it never selects default Windows runner. Five final-boundary cases refund/expire/restore/hold/change DPI. |
| `tests/label-care-shipping223.test.mjs` | Direct fixtures inject memory settings/jobs, `fixturePaymentLedger`, fake adapter/printer and a network function that throws. Direct handlers only parse the localhost URL. Its EasyPost cases reuse the intercepted memory fixture above. Selected-box/physical confirmation/unused-postage semantics remain their existing checks. |
| `tests/payment-effect-guards-stagea240.test.mjs` | Uses memory settings/jobs/staff/Register and actual loopback port-0 APIs with release headers, blocked outside fetch, fake shipping adapters/printer, and controlled in-process held replies. Its closeout cases use `carrier-closeout-fixture.mjs`: memory Register/closeout data and synthetic provider/PDF responses. Its return-charge cases use memory Register plus that same controlled HTTP fixture. |

Related non-registering helpers inspected:

- `easypost-fixture.mjs`: synthetic provider object map/Responses; memory API/job
  stores; loopback client requests. No carrier fetch is delegated to global fetch.
- `register-test-ledger.mjs`: private explicit `test_fixture` paid-source adapter,
  not packaged/selected by an HTTP flag. Its paid guard returns the existing proof
  object; the **new complete-original** memory read guard separately returns strict
  true and is not replaced with this adapter or a permissive assertion.
- `shipping-browser-server.mjs`: memory settings/jobs/reports and fake rates,
  carrier labels, printer results; supplied fetch throws for outside access. Its
  fixed-port standalone main is guarded by exact direct-entry path comparison,
  so importing its exported factory does not start that listener.
- `carrier-closeout-fixture.mjs`: memory Register/closeout and a small explicit
  get/list shipment adapter. That adapter lacks print-read guard support, but is
  selected only by the closeout cases, not tracked `printJob`; do not add an
  always-true fallback merely to make it print-capable.

For these custom API + injected memory-store servers, the native desktop root,
network/continuity bootstrap and ancillary native directories are not selected.
Memory background backup/notification startup is disabled by existing `api.mjs`
conditions. Shared guarded test admission must still apply to any future run.

Lifecycle limits observed, without claiming a demonstrated active leak:

- `easyPostApiFixture`'s after hook closes connections/server but does not call
  `api.close()`. Its memory paths do not start the native background loops, but
  this is weaker resource accounting than a fully closed API lifecycle.
- `payment-effect` calls the shipping-browser factory to obtain fake dependencies;
  that base constructs an unlistened server/API and is not explicitly closed.
  The active test server and API do close; the base's nonlistening memory objects
  do not themselves establish independent resource-shutdown proof.
- Closeout/control fixtures are not paired TLS or native printer-journal tests.
  A synthetic queued result cannot establish Windows or physical completion.

No concrete native-default-path or real carrier/printer selection was found in
the selected source paths. Future execution still requires root authorization
and exact source/test/launcher/runtime evidence. Do not infer compatibility or
new reconciliation capability from this source-only inventory, and do not alter
old factories/guards, cleanup code, permission policy or fixtures as part of the
already frozen tracked-print component result.
