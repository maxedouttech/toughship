# Runtime storage admission

This source-only change starts from `cf7242d2fd55e39945487b6b9fc462aaae42fe54`. It removes implicit native storage selection from the register-network runtime, its connection store, automatic-backup startup/runtime, and staged-recovery activation. Normal desktop root selection belongs to the deliberate application startup code.

## Storage contract

- Native callers provide an explicit nonblank directory. These modules no longer choose AppData or the working directory.
- The register-network store/runtime support actual boolean memory mode. Memory mode consumes the resolver's target and never reads or resolves an ignored directory, including its getter.
- The automatic-backup runtime preserves its disabled, no-I/O result for an injected memory store with no requested directory. An explicit native store needs an explicit automatic-backup root. Explicit memory mode remains disabled and does not open a native profile.
- Startup bootstrap and staged activation are native-only. They pass the original options to `resolveStorageTarget`, so an unsupported `memory` property cannot disappear through parameter destructuring.
- The implementation depends on the real `lib/storage-target.mjs` and `lib/test-storage-scope.mjs`. It contains no permissive fallback when either dependency is absent.

## Publication boundaries

The test-scope path guard runs before native access and again immediately before connection-file publication, connection repair, recovery forward/rollback renames, the recovery-applied marker, automatic-backup cluster creation, and materialization/reload targets. Existing source, continuity, encryption, record validation, and owner checks remain in place.

The connection store keeps its existing accepted-result order: after its native rename succeeds, it updates the in-memory accepted state without a new authority check. Its existing temporary-file cleanup skips an inadmissible path rather than trying a second cleanup method. Recovery retains its existing rollback rules and preserves original copies on failure; path admission does not grant a new recovery authority or clear a hold.

Default Windows firewall invocation is denied in an isolated test process. A trusted injected firewall implementation is recognized by function identity, never by request data. Ephemeral RSA/X509 generation is unchanged and is not treated as a certificate-store or trust-store mutation. The separate Startup helper owns its native runner admission.

## Production callers

- `server.mjs` owns normal settings/network/automatic-backup root selection. Native library callers must provide a network directory or an injected runtime; explicit memory networking is available for an isolated memory store.
- The managed host worker already supplies its original business, network, and automatic-backup roots explicitly.
- The network runtime derives its hub queue and each physical client's printer journal from its admitted network root. It does not redirect those records into a business-generation folder.
- Staged activation already receives an explicit directory from application startup. Its manifest, encryption, restore review, prior-copy, and accepted-result formats are unchanged.

## Verification state

Only parser checks (`node --check` for the four changed modules), UTF-8 source decoding, static diff review, and `git diff --check` are permitted at this checkpoint. No imported application module, storage constructor, test, fixture, provider, printer, Windows setup action, or business store has been executed by this group.

Combined review must supply the real shared guards and startup plumbing before any functional execution. Required later controls include missing/blank target refusal before cipher or I/O; supplied nonboolean memory refusal; ignored-directory getter preservation in memory mode; approved-root native positives; path/descriptor changes at publication; unchanged accepted connection outcomes; and staged recovery/rollback compatibility. No functional or hardware acceptance is claimed here.
