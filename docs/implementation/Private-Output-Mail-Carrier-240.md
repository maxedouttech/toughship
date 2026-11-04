# Original private-output scope: mailbox and carrier-paperwork follow-up

This is a separate bounded follow-up to commit `51e170989f25a3c11f91bd2f6d39f0c392b07a45`. It covers five source-proven output families: mailbox-ID review/export, shipping overview/export, mail-service lease/package views, mailbox extras/export, and carrier-closeout paperwork/PDF. A stale private response is withheld; reopening the existing tool requests its current details under fresh authorization. No new permission, carrier operation or user-facing checklist is added.

## Original scope and output boundary

The main API extends the original synchronous employee/PIN/policy/station capture to those five families before its first lazy/body await. Mailbox-ID and shipping costs keep their existing owner requirement. Extras CSV exports retain their existing owner requirement. Mail-service owner projections retain the original owner lease; ordinary counter projections stay available without owner approval. Scoped authorization adapters use the base session's staff identity instead of adopting an ephemeral wrapper.

Each owned API checks after private lazy-source awaits and before successful JSON/CSV output. Shipping overview also retains its existing payment, shipment and settings fingerprints. Mail-service lease reads check again after paid-rental reconciliation. Extras detail reads recheck the original scope while resolving their mail sources. The closeout PDF path now performs both original private-scope and payment-reply checks before binary headers/body, matching its JSON boundary. A tiny helper follow-up rechecks owner access after synchronous staff expiry processing, preserving the existing mailbox-report 401 behavior when that processing locks owner access.

No canonical mail-service, forwarding, closeout or financial writer/schema is changed. Original source IDs, payment links, custody records, PDFs and request receipts remain intact. Post-effect persistence is not wrapped in a fresh-access requirement: an accepted synthetic two-box carrier form still reaches its original saved `ready` state when the PIN changes before reply; the stale reply is refused and original-request recovery returns that same form with no second create.

## Evidence

The corrected baseline main-HTTP cohort against frozen parent `51e1709` had **10 missing-refusal failures and two existing owner-lease refusals**. It reproduced fresh-PIN and employee-handover leaks in mailbox-ID CSV, shipping costs, mail lease details and saved closeout PDFs, plus same-employee replacement-owner-lease leaks in extras CSV and owner lease details. It does not describe those two already-safe owner-lease cases as new fixes.

The new focused cohort passes **18/18**: 12 held main-HTTP cases, three ordinary-counter positives, original paid-rental reconciliation, a loaded-PDF final-permission wait, and exact original accepted-form recovery. The combined 25-file Node cohort passes **301/301**, with exact before/after owned-source and test hashes. It includes the prior seven-family privacy cohort, existing forms, notifications, import, native/queue, protected backup/source and Stage A payment regressions.

Main tests use canonical synthetic memory financial records and real staff sign-ins on disposable loopback ports outside 4173/4174/4175. Twelve main test cases use encrypted AES-GCM sidecar files in uniquely owned OS temp directories with memory-only settings/staff; source bytes are checked unchanged, original directory realpath/device/inode and non-link identity are checked, and removal is independently verified. Shipping overview uses genuine synthetic paid/refunded multi-box financial fixtures. Closeout setup uses the existing fake-provider fixture; no real carrier, printer, email or payment device is contacted. The main test server's injected outside/device functions are required to remain unused. Original sidecar bytes and original known outcomes are tested separately.

This is Node/main-HTTP evidence, not new browser or physical commissioning. It does not claim all private endpoints are closed: counter utilities and operations were newly reported as a separate bounded review. `lib/mail-services.mjs` is intentionally untouched because its pickup payment/native-commit audit is separately owned.

## Integration

Apply after `51e1709`; preserve the reports sibling's adjacent early owner scope and scoped counter forwarding. Preserve current policy/version capture, original base-session bindings, the PDF pre-header check, and the original-permission counter positives. Do not merge this by replacing unrelated main API or canonical writer hunks. Exact source/test/log hashes and the combined command are in `Private-Output-Mail-Carrier-240-Verification.json`.
