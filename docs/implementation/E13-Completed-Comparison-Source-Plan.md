# E13 completed-calendar comparison — source definitions only

Base: exact future Next `2291e799ecde7a93d05f9b271da9815d909f75cc`. Isolated branch `work/e13-report-comparison`. Current release/Next gates, source, tests, data and documents are untouched. No JavaScript parser/import, runtime, test, constructor, server, QA, browser, native helper/device/provider or live store was executed during this phase. No runtime/cache was copied. Only Git/text/UTF-8/import-path inspections and source authoring occurred. This is not a pass or complete E13 acceptance.

## Useful integrated scope

Reports now has a same-screen **Compare completed days** action and completed1/7/30 calendar presets. It uses the real new comparison API, existing bounded retail Reader and canonical CSV formatter. It is not an unused generic engine. Existing report routes, ordinary JSON/CSV schemas, navigation and print actions remain intact. Today stays an ordinary visibly partial report; the comparison excludes it. New comparison offers CSV only, not another print/provider/payment/custody action or top navigation item.

Saved views/preferences, custom ranges, Today/intraday cutoffs, profit/current-cost reconstruction, historical stock/category claims, new financial writers/native sidecars/cold activation and storage-limit increases are absent. Those E13 items remain explicitly open.

## Exact route, source and privacy

- Exact GET `/api/register/retail-reports/comparison`; strict keys `days`1/7/30, `stationId`, optional `format=json|csv`, optional reviewed `captureFingerprint`. No duplicate/unknown/prototype keys. Other methods refuse before the comparison source is opened. Exact `reports` permission and read-only GET effect classifications; no broad prefix privilege change.
- Main API captures existing `staffPrivateReadScope` synchronously before its first lazy/body await for this path and passes its scoped session. It retains original person/PIN/policy/physical station. The service additionally binds original reports actor/station/owner-context, read-safe continuity authority and native settings guard BEFORE authorization/service waits.
- Actual `register.financialSnapshot` is REQUIRED and called once per request. No `openFinancialReader` or financial `.read()` fallback. Both daily folds receive that SAME immutable Reader/head. Original source/access checks run between/finally around folds. Missing maps/capabilities/current source refuse; no synthetic empty reader, partial success or fabricated baseline.
- Settings use genuine `captureShippingOverviewReadGuard`: this base tracks WHOLE settings, pending writes and ABA. Cheap original/settings checks run per reader access. Complete settings digest/restore flags/store-calendar day are checked at initial/lazy/delivery boundaries; full native publication and final source/actor checks run before headers. No per-record full settings clone/hash. Mid-request midnight requires a fresh view; no clock deadline is raised or global clock changed.
- Native `CapturedPrivateReadError/SOURCE_SNAPSHOT_CHANGED/status409` maps contextually only at this boundary, after checking the ORIGINAL identity/access/continuity again. Near-match faults retain their original identity. No shared/global error taxonomy change.
- UI comparison uses existing reports task/sequence ownership plus full privateView identity including policy and physical generation. It masks on scope changes. CSV is a deliberate action, rechecks actual current `/api/session` before Blob, and suppresses old catch/finally/Blob work. Ordinary report behavior stays under its existing guards; no new reports/cost/owner rights arise.

## Period and money semantics

`capturedAt` is taken once from trusted server time. Resolve store-local calendar today; current ends yesterday and spans1/7/30 dates; previous ends immediately before current and spans the same number of dates. Calendar-label arithmetic is not elapsed transaction-hour subtraction. Existing Intl local-date grouping includes23/25-hour DST days and repeated local times correctly. Dates/time zone and the incomplete-Today exclusion are visible. Equal calendar spans do not claim adjusted opening hours/holidays or like-for-like business performance.

Original paid sales use sale date/register. Refunds use refund date/register, including refunds of older or other-register sales. Net sales are before tax; net tax and net money collected stay separate. Per-day rows sum exactly to BOTH original control summaries; empty days zero-fill only after complete valid folds. Flow metrics only: no current inventory/price/cost or profit snapshots are copied into comparison data.

Signed changes use BigInt subtraction with safe integer refusal. Monetary fields use `deltaCents`; count fields use `delta`. Percentage is rounded from exact integer rational arithmetic, only when previous is positive, with null+reason for zero/negative/too-large percentage. No infinity/absent-source-as-zero/float money reconstruction. Existing exact BigInt money formatter and CSV converter preserve cents.

Pair fingerprint binds one financial head, full settings digest, resolved calendar today/periods/time zone, resolved register scope and BOTH underlying data fingerprints. Precise display-only `capturedAt` is deliberately EXCLUDED, so a later same-calendar/same-source CSV does not fail merely due to seconds elapsed. Changed day/head/settings requires review. It is a content/source binding, not permission. No report data is persisted.

Combined JSON view remains <=2MiB; combined CSV <=existing32MiB, not two independent32MiB downloads. Existing8MiB/20,000 grouping,64KiB station metadata and original Reader/page limits remain. Trusted tests can only reduce the two combined limits. No native budget/envelope/cap is raised. CSV includes exact paired daily values, original flow controls, signed changes and explicit TOTAL row; ordinary report CSV schema is unchanged.

## Owned source files

New purpose-specific `lib/retail-report-comparison.mjs` and `lib/retail-comparison-api.mjs`; narrow exact dispatch in `lib/register-api.mjs`; original-entry scoped forwarding in `lib/api.mjs`; exact route policy/effects in `lib/staff-permissions.mjs` and `lib/business-route-effects.mjs`; same-hub `dist/reports-hub-ui.mjs/.css`. No Reader/writer/store/backup/financial format change.

## Literal proposed Node entries — UNRUN

Only:

- `tests/retail-comparison-e13.test.mjs` —16 definitions:4 pure calendar/safe-integer controls +12 canonical memory Reader/fold controls.
- `tests/retail-comparison-e13-api.test.mjs` —15 definitions:10 actual-main memory HTTP cases,4 direct memory API boundary cases and1 pure exact-classifier control.

Static total31 =5 pure +26 memory cases. There is no test-registering import or name/exclusion filter. Actual TAP, not this plan, must govern any later result. No entry has been run or parsed.

Shared helper `tests/retail-comparison-e13-fixture.mjs` imports only source/test helpers, never a registering suite. Every factory fixture first requires the inherited registered test scope. It explicitly creates supported memory Register storage/engine, memory settings, memory staff and dedicated createMemoryShipmentStore; no `{memory:true}` on a native-only shipment constructor. Canonical synthetic cash sales and an original partial-receipt refund seed both periods through real Register APIs. Financial facts are not incomplete fabricated projections. Business clock is explicitly injected; no global Date or OS clock override.

Actual-main cases additionally create existing memory security/staff services, createApi with injected memory stores and createAppServer with custom apiHandler. Custom API path disables managed network/continuity/bootstrap defaults. Exactly one127.0.0.1:0 HTTP listener per such case, with4173/4174/4175 refused; real cookie/CSRF/build headers and actual employee PIN/session/policy APIs are used. Not a paired-TLS or device-revocation claim. Counted throwing fetch/printer/SMTP fakes forbid outside/physical calls; coordinatedBackground:true suppresses automatic business ticks. `t.after` closes only the exact owned server connections/server/API and asserts all effects0. No process kill or filesystem cleanup/deletion/move exists; original central roots/logs remain retained. No DPAPI/firewall/trust/Startup/scale/drawer/Zebra/default AppData source is constructed.

Imported server/release modules can hash their OWN installed source/runtime bytes under the existing reviewed program-read rules; that is not a business snapshot. Native storage/OS factories are module definitions only, not executed by these memory paths. Shared current storage guards remain fail-fast if an unexpected path attempts default/live storage.

Meaningful definitions include:1/7/30 and leap/year/local-date boundaries; spring/fall DST complete days; exact signed rounding/overflow and nonpositive baselines; original paid/refund station/date/control parity; valid empty versus unavailable source; one financialSnapshot with .read forbidden; same-day later-time CSV positive; midnight/head/settings changes; whole JSON/CSV boundary tests; unknown/prototype/method/query/format refusal; ended/replacement/fresh-same-person/policy actors; original station capture before first authorization await; exact contextual source errors vs near matches; unchanged ordinary report/CSV and original business state.

The deliberately injected midnight/business-clock and final CapturedPrivateReadError controls are memory boundary tests, NOT real elapsed timing/native file tamper/physical revocation acceptance. No source response is changed into a provider or monetary outcome.

## Required next evidence before any usable-feature claim

Parent must review the exact source/test/import/constructor closure before authorizing a literal central-guarded Node cohort with exact bundled24.22.1, TAP, durable native exit before parsing, before/after source/tests/launcher/runtime identities and retained root. No runtime/toolchain provisioning or copying is authorized merely by this document.

Browser definitions remain NOT WRITTEN/UNRUN: later freeze an actual3-TLS memory-business fixture/flow/runner, real Reports->Compare controls, current/prior/original CSV controls, authorized/denied roles, accepted held responses across original person/PIN/policy/owner/station changes, final Blob suppression, desktop/narrow geometry (first select/actions unobscured), theme/keyboard/accessible exact-value table, and unchanged Register cart/stock/drawer/device/printer profiles. Fake effects0 and normal registered lifecycle/cleanup proof required. No timing/live hardware/customer/novice/physical/store/release acceptance is inferred from this source plan.

E13 remains PARTIAL even after those future checks: shared saved views and matched intraday Today require separately approved source/writer/cutoff contracts. Current frozen release gates are not extended or relabelled by this work.

## Root source-review correction: private CSV URL lifetime

Root found both ordinary and new comparison downloads dropped the shared URL handle immediately after link.remove, before the1second revocation timer. Close/employee masking therefore could not eagerly revoke that newly created private URL. Both handlers now revoke any earlier active URL before creating another, retain the current handle, and let the captured timer revoke only its own URL; it clears the shared handle only when it still owns that exact handle. clear()/Close/sign-in transitions can revoke immediately. No CSV/schema/permission change or timer deadline change. This is an intentional existing-private-UI cleanup correction, not a weakened oracle. Source only; neither ordinary nor comparison behavior has been executed on this source.

Future browser controls must observe actual createObjectURL/revokeObjectURL calls: eager Close, employee switch and an older cleanup callback after a newer download must not clear the newer handle. Any controlled timer ordering must target only the owned URL cleanup callback, preserve its actual function and all auth/business timers, and be explicitly labelled functional (not1second performance acceptance); define/freeze it for parent review before running. Existing current-scope/final-session/Blob refusal controls remain necessary.
