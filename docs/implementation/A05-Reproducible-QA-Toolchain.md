# Reproducible browser QA toolchain

This is a developer/release toolchain, not a counter setup screen. It changes no
live application browser, device preference, carrier account or business data.
All 102 existing CLI runners now call the same verified launcher; their fixture,
workflow, failure handling and cleanup bodies are retained.

## Exact compatibility checkpoint

The pin comes from the tools actually resolved for the accepted earlier tests:

| Component | Exact version or revision |
| --- | --- |
| Bundled Windows QA Node, x64 | 24.22.1 |
| Provisioning npm | 10.9.2 |
| `@playwright/cli` | 0.1.23 |
| `playwright` and `playwright-core` | 1.65.0-alpha-2026-10-30 |
| Managed Chromium / Chrome for Testing | 157.0.8103.15, revision 1252 |
| Supporting artifacts | FFmpeg 1013; Winldd 1007 |

The Playwright dependency is an **alpha**, not a stable-version claim. An update
requires a reviewed pin, lock/inventory change and fresh validation; a runner
never resolves `latest` or silently chooses a newer package or installed Chrome.
The fresh lock install matched all 192 package files from the previously resolved
CLI cache. The managed browser/support inventory covers 308 files. npm SRI and
the tracked installed-file inventories are separate checks.

The package and lock are developer-only under `tools/qa`. They do not add runtime
dependencies to ShipSimple's packaged `package.json`. `node_modules` and
`tools/qa/.cache` are ignored. Browser download, npm cache, temporary downloads,
CLI daemon state and dedicated browser profiles stay in the checked QA source
checkout. The launcher uses child-process environment only, disables the CLI's
update notifier and real Chrome-profile scanning, and gives every run a distinct
internal session name. Its pinned internal daemon-isolation hooks are checked
against the reviewed installed source by the package inventory; they must be
reviewed on an upgrade.

## Clean supported Windows source checkout

Use a checkout with `core.autocrlf=false` so source files retain their reviewed
bytes; do not convert or resave executable sources during validation. For Git,
set this explicitly when cloning or creating the QA worktree.

1. Obtain the already reviewed bundled Node 24.22.1 Windows x64 runtime
   and an explicit reviewed npm 10.9.2 JavaScript CLI. Use the official Node distribution and its published checksum
   and publisher verification. This QA setup does not install, replace or trust
   a production Node runtime automatically.
2. From the source root, run `runtime/node.exe scripts/qa/provision.mjs --npm-cli "ABSOLUTE/npm/bin/npm-cli.js"`. Use the exact bundled runtime for both provisioning and browser validation,
   never the development Node on PATH. The bundle need not contain npm. Provide
   its reviewed JavaScript CLI explicitly with `--npm-cli "ABSOLUTE/npm/bin/npm-cli.js"`.
3. Setup first verifies the exact canonical package/lock plan against its reviewed
   policy, before invoking npm. It then runs locked `npm ci` with package scripts disabled, public registry,
   and an owned npm cache, then downloads the exact managed browser into the
   owned QA cache. It verifies every pinned package/browser artifact file. It
   rejects linked source/cache paths and a detected active QA-run folder before
   invoking npm. It does not install a system Chrome channel or change an OS
   environment variable.
4. `runtime/node.exe scripts/qa/toolchain.mjs` checks and prints the static source, lock,
   installed package, runtime and browser-file identities. It does not open a
   browser. `runtime/node.exe tests/toolchain-a05-smoke-run.mjs` additionally opens only
   `about:blank`, checks the actual launched browser version, and closes its
   dedicated profile. This is a toolchain smoke check, not an app workflow.
5. Run the reviewed app matrix, normally through
   `scripts/release/run-browser-validation.mjs` using the exact bundled runtime
   as described in `scripts/release/README.md`. Every runner verifies the QA
   installation before spawning its app fixture. Missing setup fails with the
   provisioning command, rather than starting a partial fixture or using npx.

Provision **before**, not concurrently with, the test matrix. A stale run folder
after an interrupted process needs review using its own session/profile identity;
the tool does not automatically delete another run or issue `kill-all`. The
detected-run guard is not a claim that concurrent toolchain reinstallation is
supported. Failed or changed runs never gain passing release evidence.

The standalone rehearsal `runtime/node.exe tests/qa-provision-a05-run.mjs --npm-cli "ABSOLUTE/npm/bin/npm-cli.js"` copies only the
tracked QA/release tool sources into an empty owned temporary checkout, confirms
there are no installed dependencies or browser cache, provisions from the pins,
launches `about:blank`, and verifies source/environment preservation and cleanup.
It records `output/qa-provision-a05-rehearsal.json`. It uses public package/browser
downloads, not carrier or payment accounts.

## Explicit installed-Chrome acceptance

Managed Chromium is always the default. To run a separate installed-Chrome
compatibility cohort, pass an explicit release-wrapper environment JSON such as:

```json
{
  "SHIPSIMPLE_QA_BROWSER_MODE": "system-chrome",
  "SHIPSIMPLE_QA_SYSTEM_CHROME": "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "SHIPSIMPLE_QA_ACCEPTANCE_LABEL": "Installed Chrome compatibility"
}
```

The file path is an example, not an auto-detected choice. This mode requires a
local ordinary `chrome.exe`, an explicit label, version/file-hash capture, actual
launch readback and before/after checks. It still uses a fresh owned profile.
The recorded system browser is **observed**, not the managed pinned distribution;
it is never a fallback for missing managed Chromium. No setup command upgrades
system Chrome or opens the user's normal profile.

## Source-bound evidence

Current-policy executions emit Node/browser proof version 2. Browser proofs bind
the QA helper and release-execution source files, exact package lock/inventories,
installed package content, actual Node bytes, managed/explicit browser identity,
actual launch version and closed internal sessions. The runner holds original
before/after identity in its summary. The outer wrapper independently captures
and compares it again; the verifier rechecks it against the current sources and
installed tools. A changed helper, lock, dependency, browser or missing closure
invalidates the proof.

The existing application source/test manifests, fresh raw summary/log identity,
business-preservation assertions, browser closure, protected-fixture evidence and
owned-port/root cleanup checks remain required. They are not replaced by a tool
version string. Minimal historical unit-test source fixtures with no QA policy
retain the older format; the current real checkout has a policy and cannot use
that path to upgrade or reuse old browser counts.

Software validation and release provenance retain the verified QA identities,
with the absolute selected system-Chrome path omitted. The full local execution
proof remains separate and is required for verification.
This does not add QA packages or their caches to a customer application archive.

## Signing and commissioning boundary

Package integrity, file hashes and a reproducible toolchain do not sign ShipSimple.
Node's vendor Authenticode signature covers Node; a browser vendor signature
covers that browser. Neither signs the application or authorizes an update.

Actual application release signing still needs separately commissioned publisher
custody, trusted public-key fingerprint distribution, signing authority access,
rotation/revocation and recovery ownership. The existing signed-manifest verifier
can reject invalid/untrusted signatures; tests use synthetic keys only. This work
generates or enrolls no production key, certificate or trust secret. Provenance
continues to report application signing as not configured. Windows broker/host
commissioning, real store updates, system-browser compatibility and physical
hardware acceptance remain separately recorded work.

Primary references: [npm clean install](https://docs.npmjs.com/cli/v11/commands/npm-ci/),
[Playwright browser versions](https://playwright.dev/docs/browsers),
[Microsoft Playwright CLI](https://github.com/microsoft/playwright-cli), and
[Node 24.22.1 release](https://nodejs.org/en/blog/release/v24.22.1).

## Initial checkpoint validation - historical development executor

On the isolated checkout based on `03855b8`, 33 focused Node checks passed,
including installer-plan refusal before any fake npm invocation, source/cache
path safety, toolchain identity and closure, legacy release guards, and signed
manifest rejection with synthetic keys. All 102 migrated runners passed syntax
checks; the mechanical migration audit retained fixture/action/failure/cleanup
bodies and changed only QA initialization, command invocation and summary binding.

Managed-browser app cohorts passed 93 checks: 19 protected identity races,
29 batch-tag workflows, and 45 native Windows first-launch checks. The 19-check
cohort additionally produced a fresh version-2 execution proof, independently
verified; five altered proof cases were refused. The original proof stayed
unchanged. Fresh-source provisioning, normal launch/close, and a deliberately
failed navigation with owned-browser cleanup were also exercised. The explicit
executable mode was checked using the owned QA browser, clearly labelled as not
an installed store-Chrome acceptance test.

All app fixture data, business-preservation and owned-process/port/root cleanup
checks passed. This was not a complete fresh release matrix, a physical clean-PC
installation, actual installed store-Chrome acceptance or hardware/account test.
Later-added browser runners must use the central helper too; the guard test
rejects reintroduced npx fallback. Integration into a later source version needs
fresh source-bound validation rather than reusing these counts.

## Bundled-runtime correction

The initial checkpoint pinned the development executor (23.9.0) without checking
that the actual release bundle contains 24.22.1. Those initial direct-development
counts do not prove execution by the bundled runtime and must not be relabelled.
The corrected policy pins the already-bundled Windows x64 24.22.1 binary by both
version and SHA-256:
`d702daa815eabbff763c7d3808e235cf031cf2ca70211b56847bc72f51e240e5`.
The release wrapper still refuses any executor that differs from that bundle;
there is no development-runtime fallback. npm remains an explicit version-checked
10.9.2 JavaScript CLI invoked by the same bundled runtime. No installed runtime is
replaced. The original reviewed local CLI was
`C:/Program Files/nodejs/node_modules/npm/bin/npm-cli.js`; this is an observed
example, not a PATH fallback or a guarantee about another PC's installation.

Use the corrected runtime for all fresh Node/browser proofs. The follow-up must
exercise `run-browser-validation.mjs` itself under 24.22.1, then refuse changed
proofs and the old development executor. A successful direct runner alone is not
release-wrapper acceptance.

The correction was verified with 33 focused Node checks under the bundled24.22.1,
an actual `run-browser-validation.mjs` invocation producing a new19-check v2
proof under that same binary, and45 native first-launch checks. The executor's
recorded hash matched the bundle's hash. Five altered proofs were refused; the
original stayed unchanged. An actual attempted wrapper run with the old23.9.0
development executable was refused by the original exact-bundle guard before
any fixture/summary/proof changed. Provisioning with the explicit reviewed
npm10.9.2 JavaScript CLI also completed under24.22.1. These are corrected fresh
results, not upgrades of the historical development-executor counts.

## Accessibility fixture dependency

A clean 2.40.1 candidate exposed six older accessibility fixtures still reading
an ignored audit-output copy of axe-core. Those failed runs are diagnostic
evidence, not passing accessibility checks. The fixtures now read the tracked
`tests/qa-vendor/axe-core/axe.min.js`; no accessibility assertion is skipped.

The unmodified 4.14.0 minified file is byte-identical to the earlier audit copy.
Its official npm tarball was checked against the pinned SHA-512 integrity.
The matching complete JavaScript source, MPL-2.0 license and third-party notices
are retained alongside a file-hash manifest. Git preserves their upstream bytes
on Windows. Release test identity covers every vendor asset, including licenses;
the assets remain excluded from the customer Windows package. Two focused Node
checks verify hashes, source/license presence, fixture references and exclusion.
Fresh full release/browser execution remains a separate gate after this repair.

## Current dialog-continuation follow-up

The stock-count and address walkthroughs now wait for an explicit finished result before collecting their assertions. The pinned browser CLI can return a native-dialog notice while an already accepted confirmation or before-unload continuation is still running. A partially populated result is not passing evidence. The original 41 stock-count assertions (including nine controlled races) and 47 address/return-label assertions remain required and pass through the strict bundled-runtime wrapper on the isolated follow-up. This changes test completion handling only; it changes no application approval, address or stock behavior. Whole integrated release evidence still requires a fresh run after these test-source changes.
