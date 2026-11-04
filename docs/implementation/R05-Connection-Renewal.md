# R05: original connection renewal and carrier-source safety

Implemented software boundary, 2026-11-04. No live accounts, certificates, hardware, store setup or deployment changed. No source-version bump.

## Simple original-register renewal

Store settings → Staff & equipment → Add or rename registers → Renew register connections lists original devices and expiry. The owner saves a signed `.shiprenewal` file for that exact PC. Its expired-connection notice offers Renew this connection. Import keeps client mode, station/device identity, drawer and printer settings; the shared counter requests a fresh employee PIN.

Warnings begin 30 days before expiry. Files expire after 15 minutes if unused. AES-GCM encryption uses the original device secret, and the hub signs with the certificate already pinned there. Knowing the device secret cannot forge another issuer. An expired original certificate may verify this offline issuer signature; actual TLS still requires a valid checked fresh certificate, pinned host and exact R04 release. The hub separately requires its exact owner-issued unused grant and original device/station/generation. Revocation cannot be undone by renewal.

The local protected profile persists the original request and nonce before transport. Accepted/lost replies resume that exact request after file expiry. Only a definitive unused-expired reply from the original pinned hub releases an unused pending request. Ambiguous or missing replies retain it. Do not remove an accepted hub grant while that PC is recovering its reply: confirm the original PC shows connected first. No automatic deletion or standalone-store fallback occurs.

## Certificate/address plan boundary

Preparing a plan retains the original private issuer and all devices. Activation requires fresh owner approval, exact revision, a commissioned authority-maintenance callback and stopped Windows semantic-profile approval. Those callbacks are absent by default: Activate stays disabled and the server refuses replacement. Continuity-managed certificate/device renewal remains blocked until coordinated authority/topology hooks are commissioned. Never disable sharing or create a second store to bypass this.

R03 supplies stopped-only `replaceProfileBinding` and `hostProfileIdentity`. Deployment integration must bind them to the exact paused plan, old/new semantic hashes, original roots, user SID and store binding before enabling production activation. The software rehearsal uses synthetic callbacks; it does not commission a Windows supervisor or deploy a real certificate. Old issuer removal waits for every nonrevoked device, including expired/offline PCs, to renew or be deliberately revoked and old grants to finish. Nonsecret plan/history remains.

Limits: existing protected-network ceiling 256 KiB; 8 outstanding grants; 16 KiB per file; 64 immutable renewal-history rows; one certificate plan. Capacity refuses further work with a supported-review message. Corrupt/missing profiles retain the existing repair gate.

## Original postage source

Prepared jobs retain immutable original credential/account hashes and safe account/reference metadata. EasyPost recovery, tracking and void check that binding before any request. A new key cannot use a404 to clear an earlier purchase hold. Changed/removal of a source with unresolved purchasing, unknown-purchase or cancellation jobs is refused even if the global hold is missing; restoring the exact original key is allowed. Normalized EasyPost account identity excludes label DPI changes.

No old raw API secret is saved in a new vault. If the original exact source cannot be restored, fallback is deliberate owner-attested review of the original account, paid source, all boxes and tracking references. The immutable review records its source binding, employee/payment reference/note and `carrierApiConfirmed:false`. It is never carrier-confirmed API nonpurchase evidence and never buys, prints or emails anything.

## Evidence and remaining acceptance

Nine new focused Node tests pass: device expiry, forged issuer, protected lost-reply restart, revoked/standalone denial, beyond-one-year certificate and device expiry with exact synthetic maintenance, unused-expired pending recovery, wrong-account zero-GET hold, missing-global-hold source protection, immutable original reviews. Existing scoped shipping/register/network cohort passed120 before final narrow expiry/UI fixes; root must run the integrated final suite.

Actual strict-release three-register TLS browser workflow passed10 checks, with no uncaught errors or external requests. Original device/client mode and fresh PIN were verified;1024px display fits and disposable ports closed. Browser data was memory-only; interrupted-reply test reopens a protected temporary file. No real carrier/card transaction, printer, drawer, live certificate deployment or supervisor commissioning was performed.

R13 synthetic unknown jobs need `carrierCredentialFingerprint: shippingCredentialFingerprint(easyPostCredentials(store.read(), job.carrier))`, using `lib/shipping-source-binding.mjs` and `lib/easypost.mjs`. Legacy recovery accepts the exact original full fingerprint; current prepared jobs additionally save normalized account binding and safe source metadata. Never manufacture this binding from a replacement account.

Integration must union API request scopes/error names with R12 drafts/R02 backup/R13 rescue; retain R13 generic update reconciliation markers. R05 backup changes validate shipment-source records only and do not change restore stage/apply or data-family policies.
