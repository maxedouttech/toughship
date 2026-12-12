# Windows release workflow

Use this guide from the repository root on Windows. To install an already published build, use [GitHub Releases](https://github.com/maxedouttech/toughship/releases/latest).

## Build a local Windows ZIP or separate demo

Stage the Windows runtime specified in [runtime/provenance.json](../../runtime/provenance.json) under `runtime/node.exe`. It is included in release downloads and excluded from Git. See [Contributing](../../CONTRIBUTING.md) for source setup and [QA toolchain setup](../../docs/implementation/A05-Reproducible-QA-Toolchain.md) for browser tests.

```powershell
.\scripts\release\build-local-release.ps1
```

The builder compiles the Windows launcher, runs source preflight, writes `ToughShip-Windows-<build>.zip` and its SHA-256 checksum, then checks the archive. Its default output is the **parent of the checkout** under `output/release-<build>`. Use a fresh `-OutputDirectory` when that version already exists.

To stage a separate practice installation and demo launcher, choose unused destinations. This example creates them beside the checkout.

```powershell
.\scripts\release\build-local-release.ps1 -OutputDirectory ..\practice-build -InstallRoot ..\practice -IncludeDemo
```

This creates `Windows-App-<build>` and `Test Profile <build>` under the install root. Open the demo's own launcher for its isolated data. See the [demo guide](../stripe-demo/README.md). Existing installations have a separate update workflow.

The Windows package carries operating guides and the current release evidence. Historical audits and older verification reports stay in the repository.

## Verify a release candidate

Use the bundled runtime for the scripts below. The proof runners require the pinned QA toolchain. Give each run fresh evidence paths under the checkout's ignored `output/`. The first argument shown as `SOURCE_ROOT` is the checkout. `VERSION` is the internal build number from `package.json`.

| Step | Command or file | Result |
| --- | --- | --- |
| 1. Run the Node tests | `run-node-validation.mjs SOURCE_ROOT VERSION RELATIVE_PROOF_PATH RELATIVE_LOG_PATH` | Records test counts and source identities before and after the run. |
| 2. Run the browser workflows | `run-browser-validation.mjs SOURCE_ROOT VERSION tests/NAME-run.mjs output/SUMMARY.json output/UNIQUE-proof.json [RELATIVE_ENV_CONFIG.json]` | Records the actual run, assertion counts, and browser/toolchain evidence for each selected workflow. |
| 3. Combine the results | `validate-release.mjs SOURCE_ROOT RELATIVE_SPEC_PATH RELATIVE_OUTPUT_PATH` | Reads a `shipsimple-release-validation-spec-v1` JSON file with the build `version`, `nodeProof`, and `browserSuites` entries containing `name` and `proof`. |
| 4. Check the package | [Package policy](release-content.json) and [independent Windows archive audit](audit-windows-package.ps1) | Compare the ZIP against the reviewed production files, evidence, expected byte count and hash. Keep the final audit and its SHA-256. An audit with `-AllowDraftDocumentation` is preliminary. |
| 5. Record provenance | `write-provenance.mjs ARCHIVE AUDIT SOFTWARE OUTPUT ARCHIVE_SHA256 AUDIT_SHA256` | Links the archive, final independent audit, and software evidence by digest. |

The JavaScript entry points in the table are under `scripts/release/`. A local practice build and the independent release audit serve different purposes. The [validation report](../../docs/Validation-Report-3.7.3.md) gives the checks performed for build 3.7.3.

## Publish a Windows release

Use the public version from [lib/app-version.mjs](../../lib/app-version.mjs) for the Git tag and download names. The app's internal build number is separate. For v1.0.3 the build is 3.7.3.

1. Tag the tested source commit. Use the audited ZIP bytes for `ToughShip-Windows-v<public-version>.zip`. Write its SHA-256 sidecar using the public filename.
2. Compile `windows/installer/ToughShip.iss` **from the audited extraction** with a suitable Inno Setup compiler. Check the installer's embedded files against that extraction. Name it `ToughShip-Setup-v<public-version>.exe` and generate its own `.sha256` sidecar.
3. Upload the installer, ZIP, and both sidecars to a GitHub release draft. Compare the uploaded sizes and digests with the local artifacts, then publish. Verify the public downloads and the in-app update check.
4. State the signing status and the scope of testing in the release notes. OpenJS's signature covers the Node runtime. Check the ToughShip launcher and installer separately. Inspect application signing targets with [sign-windows-release.ps1](sign-windows-release.ps1).

## Updating existing registers

Ordinary updates use the [app update guide](../../docs/App-Updates.md). The release operator's [standalone update script](update-standalone.ps1) defaults to a plan and requires explicit paths, hashes, and acceptance checks to execute. It refuses a configured shared store or automatic backup. If an update stops after closing the app, preserve the previous release, candidate, and protected snapshot for recovery.

Coordinated updates use a detached signed manifest, a separately provisioned publisher trust key, and a commissioned Windows supervisor. The [coordinated update design](../../docs/implementation/R04-Coordinated-Updates-Design.md) describes the required components. Physical equipment and live accounts need a trial on the store PCs.
