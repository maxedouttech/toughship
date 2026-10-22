# ShipSimple 1.9 validation

This release adds manual and optional automatic DHL-to-ShipSimple copying of visible package measurements. Helper 0.4.0 uses the same `activeTab`, `scripting` and exact loopback permissions as the previous helper. No credentials, contacts or payment fields are copied by the new actions.

## Automated release checks

- All 404 Node tests passed on the bundled Windows runtime, including import validation, session isolation, ten-minute leases, transport timeout, draft registration, exact capture acknowledgements and paid-shipment protection tests.
- All 162 helper browser checks passed: 14 automatic watcher/popup checks, 33 DHL extraction/popup checks and the existing popup, multi-box, Buy & print, review-race and unpacked-extension load checks.
- The independent automatic flow passed 55 checks covering normal updates, incomplete fields, duplicate readings, out-of-order sources, page reloads, opt-out, manual takeover, delayed successful acknowledgements/registrations and paid holds.
- The independent manual import flow checks incomplete-parcel imports, ordered unequal boxes, duplicate quantities, explicit review, stale/in-flight replacement protection, address/ticket/packing/declared-value preservation, quote invalidation, paid holds, customer resets and narrow-screen layout. Results are retained with the local QA artifacts.

The DHL DOM fixture is based on the actual visible MyDHL package editor: one `[ewf-packaging-row]` per package type, a quantity, pounds, and either editable dimensions or the displayed preset dimensions. Missing, conflicting, metric or incomplete measurements stop the import. Quantity expansion retains each box's full per-box weight. Values are not rounded down or inferred from package names.

Automatic mode requires an explicit extension checkbox and binds one DHL document to one local counter tab and customer draft. It waits for stable complete measurements, ignores unchanged reads, and rejects stale source sequences. Starting another customer, manually changing measurements, reloading, stopping, payment protection or expiry revokes the connection. Heartbeats stop orphaned connections after 45 seconds without transport activity; polling the counter alone does not extend it. Automatic mode never resumes itself after a lost worker or reconnects to another tab.

## Live DHL acceptance — October 21, 2026

The installed Windows 1.9.0 app and helper 0.4.0 were checked in Chrome against the real MyDHL package editor. With automatic copying explicitly switched on and the extension popup closed, one preset box copied into the local counter as 2.2 lb and 10.08 × 5.55 × 5.47 inches. Live weight changes from 2.2 to 2.1 and back to 2.2 lb appeared in the counter. The connection remained on for more than 45 seconds with the popup closed.

This check covers DHL measurement copying on that visible form. It did not purchase a label, transact in Silver or physically print a label.

## Acceptance limits

Browser fixture tests use isolated memory data and perform no real carrier purchase, POS transaction or physical print. Live DHL acceptance is limited to the check described above. Reading package details from FedEx, UPS or USPS is not included in this release; their existing forward-fill and guided purchase paths remain available. The reader copies displayed measurements and cannot verify a physical box or correct an inaccurate scale measurement.

An imported measurement change clears previous price selections. Staff must check the current box, shipment and carrier total. Label purchases still require confirmed Silver payment and the carrier's own purchase action. Zebra ZD421 physical print acceptance remains a separate store test.
