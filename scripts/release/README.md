ShipSimple release workflow
===========================

For a fresh local ZIP, run `build-local-release.ps1`. Add `-InstallRoot` to stage an app, or add both `-InstallRoot` and `-IncludeDemo` for a separate demo as well. The builder reserves the final folder names for complete installations and refuses to replace existing app, demo and archive paths. For a repeat build, choose new destinations.

The app and demo publish as separate folders. If demo staging fails after the app succeeds, the app remains usable. The error identifies the partial staging folder. Keep the completed ZIP and use fresh destinations if you repeat the build.

To inspect Windows signing targets, run `sign-windows-release.ps1 -ListTargets`. Use `-VerifyOnly` to check both launcher copies. After compiling the installer, pass its exact path with `-InstallerPath <file.exe> -VerifyOnly`. Verification returns a failing exit code for an unsigned file.

These tracked scripts replace release-specific scripts previously kept only in
the ignored output folder. They are developer tools, not counter staff menus.
Historical output remains historical evidence; no 2.33 counts become 2.34 results.

Before validation, provision the pinned developer QA toolchain with
`runtime/node.exe scripts/qa/provision.mjs --npm-cli ABSOLUTE_NPM_10_9_2_CLI`,
then check `runtime/node.exe scripts/qa/toolchain.mjs`. The QA executor is the
reviewed bundled24.22.1, not the development Node on PATH.
See docs/implementation/A05-Reproducible-QA-Toolchain.md for exact versions,
clean-source setup, the separately labelled system-Chrome mode and signing
custody boundaries. This changes no installed counter runtime or normal Chrome.
Current-policy proofs also bind QA helpers/lock/package/browser content before
and after execution; all existing application/test/data/cleanup guards remain.

1. Freeze runtime source and tests. Run the complete Node suite with
   `runtime/node.exe scripts/release/run-node-validation.mjs SOURCE_ROOT VERSION
   output/UNIQUE-node-proof.json output/UNIQUE-node.log`.
   The runner hashes executable sources and tests before and after the real run.
   It records no passing proof for failed, cancelled, skipped or changed runs.
2. Run the reviewed actual-app browser matrix through `run-browser-validation.mjs
   SOURCE_ROOT VERSION tests/NAME-run.mjs output/SUMMARY.json
   output/UNIQUE-browser-proof.json [RELATIVE_ENV_CONFIG.json]`. The wrapper binds
   a new execution, its entire test tree, runtime, exact raw summary and log. It
   preserves a previous mutable summary and creates an immutable current copy.
   Optional environment JSON may set explicit *_LABEL or SHIPSIMPLE_QA_* values.
   It preserves the runner's
   source hashes, preservation checks, exact main/controlled assertion cohorts,
   browser closure and owned TCP-listener cleanup. Account and physical-device
   checks remain separate. An old summary with changed source hashes is rejected.
3. Write a release spec using format `shipsimple-release-validation-spec-v1`, a
   concrete `version`, relative `nodeProof` path and `browserSuites` array of
   `{ "name": "Reviewed workflow", "proof": "output/...-browser-proof.json" }`.
   Run `validate-release.mjs SOURCE_ROOT RELATIVE_SPEC RELATIVE_SOFTWARE_OUTPUT`.
   New outputs are exclusive: choose a new name instead of overwriting evidence.
   Executable hashing excludes release documentation to avoid the cycle where a
   validation report changes when its final counts are written. Final production
   proof includes the reviewed documentation separately.
4. Review `release-content.json`. Its exact files include the safe original audit
   and implementation plan; it never sweeps all of docs or output into a package.
   `scripts/package-windows.ps1 -PlanOnly` checks the package plan. The real packer
   creates a new archive and SHA256 sidecar, normalizing copied CMD line endings.
5. Run `audit-windows-package.ps1` with explicit Version, SourceRoot, ArchivePath,
   AuditParent, OutputPath, SoftwareEvidencePath, expected archive SHA256/bytes,
   exact Node/browser/production counts and expected runtime/helper identity.
   This independently enumerates current source, audits ZIP paths, compares every
   packaged byte with the source proof and checks the runtime/vendor provenance.
   `AllowDraftDocumentation` always leaves the result preliminary, unsuitable for
   installation. Keep the final audit's own SHA256 for the updater.
6. `write-provenance.mjs ARCHIVE AUDIT SOFTWARE OUTPUT ARCHIVE_SHA AUDIT_SHA`
   records exact release identity and the external application-signing slot.
   It truthfully reports that no ShipSimple signing identity has been configured.
   OpenJS's signature covers the bundled Node runtime and does not sign ShipSimple.
7. `update-standalone.ps1` requires explicit prior/new release paths, data/network/
   continuity roots, archive/audit/count paths, snapshot/report/shortcut paths,
   version and digest identities. Its default is a plan only: no endpoint calls,
   extraction, process stop, shortcut change or store write. `-Execute` performs
   fresh standalone/continuity-off, exact-process/listener, anonymous PIN policy,
   cart/drawer/public-metadata and encrypted-byte checks, then copies an owner-only
   protected snapshot and preserves the previous release. The launcher currently
   uses port 4173, so other ports are intentionally rejected. A configured shared
   store or automatic backup requires a coordinated updater and is refused.

Still requires acceptance
-------------------------

The generic updater has guarded dry-run and failure tests. Those tests do not
prove an actual store update or a clean Windows installation. The browser QA
chain is pinned and has an isolated clean-source provisioning rehearsal; that
does not commission an installed store. Acquisition of the reviewed signed Node
development/runtime distribution, a verified
application signing service/certificate, a real guarded standalone upgrade and
coordinated shared-store upgrades remain open. No script here obtains credentials,
signs an app, changes a live register, or claims physical acceptance by itself.

If a post-stop update check fails, preserve the candidate, protected snapshot and
previous release for review. Do not delete data or stop unrelated Node processes.
Automatic post-stop rollback is not claimed by this foundation.

2.34.0 developer-install rehearsal
---------------------------------
The guarded standalone update was exercised on the existing development PC
after the exact extracted ZIP passed45 setup checks. It preserved35 protected
files,17 saved carts, the open drawer shift and20% markup, with zero installed
source differences. Machine evidence is output/release234-final/installed-parity.json.
This is not acceptance of physical devices, real-store networking or accounts.

Signed cluster-update validation
-------------------------------

`node scripts/release/sign-release.mjs ARCHIVE FINAL_AUDIT AUDIT_SHA256 PRIVATE_KEY
KEY_ID MANIFEST_OUT --same-schema-code-only-rollback` signs the exact independently
audited archive and matches every extracted file against the archive's checksums.
Use a protected Ed25519 key on the release workstation. Provision the printed
public trust entry independently of the archive.

`node scripts/release/verify-signed-release.mjs MANIFEST PUBLISHER_TRUST ARCHIVE
EXTRACTED_FOLDER` verifies an exact detached Ed25519 manifest, explicitly
provisioned publisher public-key fingerprints, archive and extracted files. It
performs no installation and does not claim application Authenticode signing.
No production signing identity or trust key is supplied. Coordinated installation
also requires the commissioned R03 Windows supervisor, persistent authority pause,
verified backup and all-browser drain. See docs/App-Updates.md and
R04-Coordinated-Updates-Design.md. The standalone updater still refuses clusters.
