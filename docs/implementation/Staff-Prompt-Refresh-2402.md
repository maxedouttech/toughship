# Automatic staff-refresh error handling: source and test plan

Base: `dd859f179049383b889314f804981970434ee8c6`. This checkpoint defines the narrow change and controls. It has not executed an app, fixture, constructor, browser or test cohort. Parser checks alone have run.

The existing `shipsimple:staff-needed` listener in `dist/counter.mjs` awaits a session refresh in `try/finally` without a catch. A network or refused reply can therefore escape the async DOM listener. This source finding is independent of the earlier purchasing browser failure: its cause was not established, and its later diagnostic passed unchanged.

The listener now captures the original client staff-reply scope before awaiting. A failure announces fixed connection/retry guidance only while that same employee/PIN/register scope is current. It does not copy the server error body, change session state, revoke owner access, retry, or open a dialog. Existing coalescing and its `finally` remain unchanged. The two named pure helpers are already imported by `connected.mjs`; there is no new runtime module or lazy workspace.

## Literal focused closure pending review

1. `tests/session-reply2402-run.mjs`: all original **18** checks; its runner and flow remain byte-identical to the base.
2. `tests/staff-prompt-refresh2402-run.mjs`: **4** new controlled checks. Default summary is `output/playwright/staff-prompt-refresh2402-summary.json`. The optional label variable is `SHIPSIMPLE_QA_STAFF_PROMPT_LABEL`; a fresh label also changes the summary/log filenames.

The new four controls dispatch the actual existing event and use controlled request/response and listener-completion gates, with a render boundary rather than timing sleeps:

- A controlled session GET503 produces only the fixed plain message, no unhandled rejection or automatic retry, and preserves original employee/PIN, owner approval, register, and typed shipment.
- A later explicit event receives the actual session200 and completes once, proving that coalescing was released and typing is preserved.
- An old held503 is released after a different employee enters their actual personal PIN and deliberately unlocks the owner again. It stays silent and preserves that newer view.
- The same held failure is released after the same employee enters a fresh personal PIN. It stays silent and preserves the new generation and typing.

A pre-init test observer wraps only document listeners registered for `shipsimple:staff-needed`. It observes the existing returned Promise only for explicitly driven events with inert `qaStaffPromptRefresh2402:true` detail, which production ignores. All other real events return their original Promise unchanged, so coalesced/background events cannot advance the controlled completion counter. Observed rejection is rethrown on the returned child, so normal browser unhandled-rejection reporting remains enabled. It neither prevents an event nor suppresses an error. The observer adds no production seam or authority. Completion/rejection counters contain no PIN, staff ID, key, or private response data. Results record only fixed assertion labels and errors; original comparison values remain in fixture memory.

## Fixture and effect closure

The new runner copies the original18 runner's reviewed structure and reuses `createMultiRegister233Fixture({enforceRelease:true})` and `createBrowserNetwork29Fixture`. They construct an actual hub plus two client HTTP apps, loopback TLS between registers, **memory** business/settings/shipment/staff/network/print records and exact release enforcement. Memory mode is explicit via `createMemoryStore`, `createMemoryShipmentStore`, `createStaffStore({memory:true})`, and `createStoreNetworkRuntime({memory:true})`; none selects a native default business directory. The synthetic TLS identity uses only the existing ephemeral certificate generator. Printer and firewall hooks are fake, external fetches refuse, and the browser permits only the three owned origins/data URLs.

All listeners use OS-assigned loopback ports. The runner stops the same fixture, closes its owned managed browser, and independently probes its five ports. The official wrapper must supply the inherited registered test descriptor before app imports and bind source, tests, runtime, pinned QA and original retained root. No new business factory, hardware, carrier, native private store, profile, cleanup path, or physical effect is introduced. The normal reviewed QA session lifecycle remains in use; there is no manual deletion or cleanup retry.

After source review, the proposed component is exactly the two full literal official runners above, sequentially, **22** checks. Fresh immutable outputs, durable wrapper PID/native exit before parsing, before/after source/test/runtime/protocol hashes, original descriptor/root retention, and independently closed owned processes/listeners are required. Stop at the first failure, storage-scope refusal or cleanup rejection. No filters, sleeps, retries, fallback toolchain, guard weakening or proof inferred from parser checks.

The separate Next-only overview42 fixture sequence was reviewed, but is not copied into this maintenance child. Its approved lock -> refresh -> locked/same-identity precondition -> original unlock -> final refresh correction is root-owned and has no acceptance claim here. No production overview code, reverse-person loop or deliberate silent-PIN control is changed.
