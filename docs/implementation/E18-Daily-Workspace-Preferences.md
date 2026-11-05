# E18 shared daily workspace preferences

This document records the protected preferences and API design. The separately implemented layout controller and its current development evidence are described in [Daily workspaces](E18-Daily-Workspaces-UI-Source.md). No workspace choice is permission, owner approval, a cart claim, or a return-to-task authorization.

This preserved backend checkpoint has historical 108/108 Node/API evidence on the earlier 2.40.0 development source, before the later test-storage safety union. That result is not current acceptance for the merged feature/safety source. The preserved output is `output/e18-backend/final-proof.json` and `final-node.tap`; no test has been rerun during this source checkpoint or merge preparation. Current guard parity and fresh source-bound verification remain required before any release or UI acceptance claim.

## Choices and storage

The default is Standard. An owner can explicitly choose Standard, Shipping counter, Retail counter or Mailbox desk, and can optionally assign one of those presets to a stable employee ID. An employee without an assignment uses the store default. A sign-in-required screen without a current person receives Standard. The public session contains only the current resolved `{version, revision, preset, configured}`; it does not contain other employee assignments or owner change receipts.

The optional root `counterWorkspaceLayouts` object lives in the existing protected settings record, outside `data.settings`. Ordinary settings replacement therefore keeps workspace choices. Changing a workspace does not increment shipping `configRevision`, expire quotes, alter staff authentication versions, change permissions, or write a financial, device, printer, drawer or cart record. No additional portable file or device-local authority is introduced.

Version 1 stores a strictly increasing revision, one default, at most 500 exact original employee IDs, and the latest 100 nonfinancial change results. The family is limited to 128 KiB and remains subject to the shared 1 MiB settings budget and its existing 32 KiB owner-recovery reserve. It has no maintenance-reserve bypass. The capacity registry measures this optional family only after it exists, and describes its recent-only result window honestly.

Assignments are sorted by the original ID spelling. Valid historical uppercase employee IDs remain distinct and usable. Newly issued request UUIDs must be canonical lowercase. Portable validation requires original assigned employees and recent staff actors to exist, including retained inactive employees. Preferences do not remove or rewrite those employee anchors.

## Explicit save and uncertainty

Owner GET `/api/counter-workspaces` returns current choices, safe employee names/IDs/active flags, presets and bounds. GET `/api/counter-workspaces/requests/:requestId` looks up a recent original result. Reads are classified as passive shared-business requests. POST to the base path requires the complete reviewed choices, original `expectedRevision`, stable request UUID and explicit confirmation. It follows existing CSRF, rate, recovery, shared authority and owner gates.

One protected settings transaction checks revision, saves the choice and appends its result. Concurrent registers cannot both replace one revision. A retained exact retry returns its original actor/register/result plus the latest current choices; changed content under that UUID is refused. After a result leaves the recent window, lookup returns 404 and the original stale revision cannot reapply. The caller must show the latest choices and obtain a fresh review. This is bounded recent recovery, not a permanent audit or automatic retry contract.

The main API captures the original employee/PIN generation, permission policy, owner credential epoch/lease and physical/logical register before the body or lazy staff await. The trusted model callbacks remain synchronous and are checked before mutation, after encryption, at native rename and before delivery. No PIN, credential hash, approval grant or transaction payload enters the preference record. An accepted result is not deleted or compensated if the original output scope ends.

## Verification boundary

The focused tests cover revision races, more than 100 changes, exact original retry, malformed/forged choices, absent/default public data, all 500 assignments, the family and whole-settings budgets, passive read effects and original actor/register guards. Protected disposable tests use the actual app API with three loopback TLS registers, native AES-protected files and fake hardware. They cover shared resolution, an ordinary settings save, restart, independent-key portable materialization and broken staff links; held bodies across employee/fresh-PIN changes; and held native encryption across employee, fresh-PIN and owner-expiry changes. Existing financial/cart/device/shift/print state stays checked.

These are development-PC API/model checks. No managed browser, store PC, real Wi-Fi partition, physical scale/printer/drawer, card terminal or carrier account is exercised by this backend checkpoint. The later UI must retain one navigation owner, original controls and module-owned dirty/busy/return safeguards, permanently visible All tools, and original private-view guards around lazy awaits. Mailbox shortcuts must navigate only.

Three early unsupported-prefix allocations failed before fixture registration. They contain no seeded business data, listener or browser; they are preserved diagnostics and are not passing evidence. Subsequent fixtures preflight the approved canonical prefix/parent and use their existing identity-checked shutdown lifecycle. No rejected deletion was retried and no manual cleanup was used.
