# S07 first focused run — stopped, not acceptance

Source `040cb510223d83e2df96ad39866963676283d9e1`, exact bundled Node24.22.1 SHA `d702daa815eabbff763c7d3808e235cf031cf2ca70211b56847bc72f51e240e5`. Original ignored artifacts remain untouched under `output/pickup-scan-s07-proof1`. No browser attempt occurred.

Reviewed npm10.9.2 provisioning and managed QA verification succeeded. Exact pinned CLI0.1.23 / Playwright1.65.0-alpha-2026-10-30 / managed Chromium157.0.8103.15 revision1252 were provisioned source-locally, without a system-browser fallback or cache copy.

The literal five-entry Node run completed **43 tests:39pass,4fail,0cancelled,0skipped**, wrapperPID54908, nativeexit1. Native PID/creation and exit were durably written before any TAP totals were parsed. Source/runtime/protocol manifests before/after are byte-identical, SHA `5820ca8aa6a01a8a5a1d88313fb66b7a01bb9735712a237b29c10f08fd3e4e8f`.

The protocol stopped at that failure. It did not run the browser, retry a test, overwrite logs, manually delete a folder, kill an unknown process or relax a storage/authorization guard.

## Four failures and test-only correction

Three HTTP point-source controls failed inside their own synthetic setup, before reaching their intended original-read boundary. The helper changed a dropoff with an empty optional customer name into a shipment. Existing `validateOperationsSnapshot` correctly requires a nonblank shipment customer name. The corrected linked-mode fixture uses the actual `receiveSavedShipment` producer with exact source fingerprint, complete physical count and a nonblank synthetic customer. The production validator is unchanged. Other HTTP fixture modes and all original point/error assertions remain.

The portable case reached independent-key replacement and receipt/draft/owner-hash readback, then compared `restoreReviewRequired` with booleantrue. The actual existing schema at backups.mjs494 is `{at,sourceBackupAt,message}`. The corrected definition checks exact keys, safe stage time, original `made.createdAt` binding, exact retained review message, unchanged target owner hash and no completed-review marker. It does not replace that assertion with a truthy check or clear the review stop.

The failed39/4 remains historical component evidence on040. At the time of this first-run record none of the corrections had been executed. The later approved584 execution and its distinct42/1 observer stop are recorded in `S07-Scan-Out-Observer-Contract.md`; neither history is a passing whole portable/focused proof.

## Closure evidence and limitation

The original central Node root is retained: `shipsimple-test-run-ZA9xBL`, nonce `c366ffb2-acc9-46ff-b06e-bc86f7c44a02`, device1991382611, inode562949956242745, birthtimeNs1793897127663797000. Provision rootDP4Mx4 and verify rootwnA70F are also retained with their original descriptors. The four native test roots remain retained; the established protected-fixture lifecycle alone removed its own registered business subroot after the failed assertion.

Outer identity-bound observations reported no owned process, own runtime/browser process or observed listener remaining. They captured only one of the portable worker's original listeners (port61514). Therefore the required five-original-port evidence was **incomplete**, and the full original business-subroot identity/port tuple was not durably emitted by that old definition. No five-port closure or passing portable proof is inferred from the outer zero-listener readback. The new source-only diagnostic definitions close that evidence gap before the next scenario.

## Corrected native effect description

The plan's initial broad noDPAPI/noACL wording was inaccurate for the inherited paired-register fixture. Actual owned PowerShell helperPID43488 (parent portable worker78416) was observed. Source trace: `store-network-runtime.mjs:59` → `windows/station-print-agent.mjs:8` → `lib/station-print-store.mjs:25`. Its default device-local journal uses CurrentUser DPAPI and private ACL on a fresh synthetic directory under the original registered fixture root's Node/Network/print-client subtree. The exact dynamic journal pathname was not separately emitted in the failed run; source admission confines it to that owned subtree.

Business-record ciphers and the four direct native cases remain synthetic AES; native-four `restrictPermissions:false` remains. The paired printer adapter remains fake TEST-only. No application credential/default AppData business file, native trust/firewall/account/service/install action or physical printing is selected. DPAPI uses the OS CurrentUser facility for these synthetic local records; this does not claim that Windows itself avoids its own user-key internals. Root independently reviewed and approved this bounded existing journal effect before any future run. No injection hook is added merely to conceal the platform effect.

Raw TAP SHA `045e8ce6cf61488ccc8db3f8a7bc46ecc8da2fd05346eadea782aab83521d8dd`; native-exit record SHA `f819a479cdd28018b80f33b7dee4b64cbe325f31930b69bd344530bc937acfb4`; original-scope record SHA `df43682ad4948bedc08f75ec500bba3f43c0c2705b5ac97052f02039fdf3e3a1`; stopped cohort-result SHA `cd288b1cb97aa486ba7e245bac6660a3e4d14cddd0fa1debaf88be54b090d9d1`.
