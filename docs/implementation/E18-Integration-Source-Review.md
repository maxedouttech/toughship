# E18 feature-only integration: source review

Base: `c2d575eff351c94f59019c5e92f46698a4e71de2`. Frozen feature source: `019152150dd4cc77f8f894db4b622cd565af70fb` (executable/test source `f4d965273fc692ed7dee2269a801738fd2ba5000`).

This is a source-only union for review. No test, fixture, app server, QA provisioning, browser, native business constructor or hardware operation was started in this worktree. The earlier 109 Node checks and 58 browser assertions belong to the original frozen source and original registered scopes. They are not current integrated-source acceptance. The separately cleared historical QA metadata verifier must be rebound through fresh combined-source proof before shipping.

## Integration method

Applied the approved 25 feature-only commits in order. The first backend commit became `996c44f`; the other 24 applied cleanly. No merge snapshot or old release/version/package file was copied. The already-equivalent storage/QA safety commits were omitted. The original E18 and shared-next worktrees remain unchanged.

Five files conflicted during the initial backend commit:

- `lib/api.mjs`: retain the existing tracking service and `trackingActorSnapshot`; add workspace service/imports, `workspaceEntry` and `workspaceAccess`. Capture original owner/staff/station before awaits and preserve later checks. Union both tracking and workspace error classes. Ancillary explicit roots, guarded FS and all existing original-reference/private-output paths remain unchanged.
- `lib/store.mjs`: add the optional workspace validator to native/memory initial and update checks. Retain resolver-first admission, guarded FS, native ACL proof, owner/rename fences, accounting tracker and independent shipping-overview tracker, including both completion callbacks.
- `lib/backups.mjs`: retain tracking-history/index/employee validators and add workspace settings validation plus staff links. Guarded backup/recovery filesystem and restore policies remain unchanged.
- `lib/business-route-effects.mjs`: union the workspace passive owner-read paths with existing tracking reads. Only explicit workspace saves announce `workspace-layouts`.
- `lib/capacity-registry.mjs`: retain tracking metrics and add the bounded optional workspace row. No limit changes or invented measured-zero values.

All other E18 hunks applied without conflict. The final E18 runtime modules, new model, and six E18 test/runner files were compared byte-for-byte with frozen `0191521`; they match. No changes exist against the base in `package.json`, `lib/app-version.mjs`, `server.mjs` or `scripts/`.

## Legacy test selectors

Three older browser helpers used the literal text “More tools.” Their selector now uses the existing `#fast-more-summary` control, whose E18 label is “All tools”: `lazy-workspace-a04-flow.mjs`, `manager-unlock-s03-browser-flow.mjs`, and `performance-a04-flow.mjs`. Their privacy, retry, PIN, timing and functional assertions are unchanged. No timing samples were run.

## Review and proof still required

Review the five additive backend unions before any protected browser run. Retain original-case staff IDs, exact payload/CAS receipt digest, the current 1 MiB settings limit, recent-only results, permanent All tools, original task nodes, busy/dirty preservation and the final E18 event-only public readback. The global `refreshConnectedState` helper is not called by E18.

After review, rebind the pinned QA identity and repeat focused backend/browser/private-generation coverage and the three affected legacy flows in the combined source. Do not reuse the old source-bound proof as an integrated pass. Full release, extracted clean-PC/offline, physical store hardware and observed novice-operator acceptance remain separate.
