# Public owner visibility epoch

The counter session's `manager.credentialEpoch` is a **visibility marker, not authority**. It contains only the persisted `ownerSecurity.epoch` opaque UUID, or explicit `null` when legacy credential metadata is absent. The public helper validates the UUID before delivery. It never returns the private hash-derived legacy authorization epoch, owner PIN, PIN hash, recovery key or audit history. Counter-session validation requires UUID-or-null and rejects missing, malformed, coerced or hash-derived values before replacing good state.

Source audit of supported credential paths:

- `security.setupManager` creates fresh `initialOwnerSecurity` metadata with a UUID. Setup also changes the configured/setup context.
- Successful legacy `security.unlock` initializes that metadata once without changing the credential. Null becomes a UUID; later unlocks keep that UUID stable.
- `createOwnerSecurity.change` and `recover` each assign a fresh random UUID when changing the credential. Recovery consumes its original key.
- Recovery enrollment/history work retains the current UUID. These operations do not change the credential, apart from initializing legacy metadata when necessary.
- Restore over a configured target preserves the target credential and its metadata. The direct supported modern-source/no-target credential policy creates a fresh UUID; legacy no-target behavior remains explicitly legacy. Ordinary restore/setup must not be inferred from arbitrary protected-file replacement.

The new marker does not change the private `ownerCredentialEpoch`, owner lease checks, credential storage, recovery grants, request receipts, encryption or financial records. All write and private-read authorization continues to use the existing server proofs. Supplying the visible UUID as a PIN is rejected.

The focused 31-test cohort covers the actual HTTP session/credential behavior, legacy null-to-UUID initialization, stable repeated unlock, two UUID rotations while a separate observer remains locked, enrolled recovery, credential secrecy and strict DTO validation. This is a separate foundation for the locked-textbox UI follow-up, not a claim that a PIN is retained safely by itself or that arbitrary external credential-file changes can be detected.
