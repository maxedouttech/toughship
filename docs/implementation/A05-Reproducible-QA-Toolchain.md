# Reproducible browser QA toolchain

This is a developer/release toolchain, not a counter setup screen. It changes no
live application browser, device preference, carrier account or business data.
All 102 existing CLI runners now call the same verified launcher; their fixture,
workflow, failure handling and cleanup bodies are retained.

## Exact compatibility checkpoint

The pin comes from the tools actually resolved for the accepted earlier tests:

| Component | Exact version or revision |
| --- | --- |
| Windows QA Node, x64 | 23.9.0 |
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

1. Obtain the exact reviewed Node 23.9.0 Windows x64 development installation
   with npm 10.9.2. Use the official Node distribution and its published checksum
   and publisher verification. This QA setup does not install, replace or trust
   a production Node runtime automatically.
2. From the source root, run `node scripts/qa/provision.mjs`. It finds npm beside
   that Node installation. If Node was supplied separately from npm, provide the
   reviewed file explicitly with `--npm-cli "ABSOLUTE/npm/bin/npm-cli.js"`.
3. Setup first verifies the exact canonical package/lock plan against its reviewed
   policy, before invoking npm. It then runs locked `npm ci` with package scripts disabled, public registry,
   and an owned npm cache, then downloads the exact managed browser into the
   owned QA cache. It verifies every pinned package/browser artifact file. It
   rejects linked source/cache paths and a detected active QA-run folder before
   invoking npm. It does not install a system Chrome channel or change an OS
   environment variable.
4. `node scripts/qa/toolchain.mjs` checks and prints the static source, lock,
   installed package, runtime and browser-file identities. It does not open a
   browser. `node tests/toolchain-a05-smoke-run.mjs` additionally opens only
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

The standalone rehearsal `node tests/qa-provision-a05-run.mjs` copies only the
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
[Node 23.9.0 release](https://nodejs.org/en/blog/release/v23.9.0).

## Checkpoint validation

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
