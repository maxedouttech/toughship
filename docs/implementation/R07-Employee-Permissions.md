# R07 — Employee permissions and named approvals

Existing Counter and Supervisor access remains unchanged until the owner deliberately enables employee permissions in Staff setup. Enabling or changing the policy signs current employees out once. It keeps carts, recorded shifts, drawers, device choices and all financial history.

The optional presets are Counter, Shift lead, Inventory manager, Bookkeeper and Receiving only. The existing Supervisor name remains readable and selectable. The owner can change each person's allowed tasks. Private cost access is a separate permission. Stock counting uses its own capability; posting a reviewed stocktake remains owner-only.

Bookkeeper can view and download the existing sales reports and their CSV files. It has no refund, discount, drawer, counter, catalog or private-cost permission by default. Receiving only can open approved orders, count usable/damaged deliveries and finish the original pending delivery. Its response omits private costs, cost fingerprints, accounting proofs, draft orders and supplier contact records. It cannot create orders, approve prices, cancel delivery evidence, export supplier costs or manage cash.

Retail catalog editing/import, tax setup and the full raw accounting ZIP remain deliberate owner-only tools. They are not a delegated price-editing preset. Under the new policy, an ordinary settings unlock does not grant missing refund, discount, cash, receiving, reports or cost permissions. The raw accounting ZIP additionally requires private-cost permission. Bookkeeper's ordinary sales-report export contains no private costs.

## One approval for one action

The owner sets a dollar threshold for the full refund amount including recorded tax, and for the full discount savings across all item quantities. Amounts above the threshold require a different active employee with approval permission to enter that employee's own PIN. This verifies a short-lived approval challenge; it does not switch the cashier, clock anyone in or unlock global owner tools.

An approval lasts two minutes. It binds the original operator's authentication generation, role and permission-policy revision; the physical register; exact financial request ID and payload; original sale/cart/line/revision/source digest; actual server-calculated amount; and the approver's current role and PIN version. The final protected save rechecks both employees and the policy, including after encryption and at the native commit boundary. Role changes, PIN resets, expiry, another employee or changed details refuse the old action. The original cart remains available.

`actionApprovalGrants` and `actionApprovalUses` are optional immutable maps in the original register journal. Consumption and the refund or discount are one canonical financial event. Exact financial retries return the original result. Another financial request cannot reuse a consumed approval. The approval request itself has a stable original UUID and a private lookup route for an uncertain response; a lost reply does not authorize a different action. No PIN is included in these records.

Each map has a 5,000-record cap within the existing 64 MiB derived-register budget. Used and expired evidence is never automatically removed or revived. Capacity metadata is exported through `actionApprovalMetrics`; R01's broader lifecycle registry can count these maps without pruning financial evidence. Portable validation requires the original employee identities and the linked refund/cart. Restore and restart create new operator session generations, so an old unspent grant cannot become fresh authorization.

## Interface and proof

The staff editor has named presets and an optional list of tasks. Its employee/PIN save and the approval dialog require deliberate button activation; scanner Enter in a PIN field cannot approve. Restricted staff see the tasks they can perform. Switching into Bookkeeper does not reopen a suspended register. The same unfinished sale remains available to a permitted employee and can move between registers with its original applied discount approval. Printer and drawer configuration remains station-local.

Automated verification uses synthetic employees, test ciphers and isolated loopback TLS registers. It covers source/amount/employee/expiry/replay changes, approver PIN/role reset, private receipt lookup, receiving-only direct routes, Bookkeeper reports, protected native-save refusal, original employee capture before body parsing and role/PIN save refusal after owner-lease change. Browser proof includes configured scanner-shaped Enter, positive focused-button keyboard activation, employee switching, register handover and an accepted approval response held across an employee change.

Final isolated evidence: 16 focused R07 tests and a combined 154-test staff/register/discount/receiving/reports/accounting/stocktake/private-draft cohort passed. The actual three-register TLS browser flow passed 23 checks, including the owner editor and the visible server-calculated approval amount. The unrelated cart and source-file hashes remained unchanged, hardware spools were empty and all five fixture ports closed. Screenshots and the complete browser summary are in `output/playwright/staff-permissions-r07-*`; the runner recreates this evidence without touching the running store.

No real credentials, card transactions, labels, devices, store records or account settings were used. No source-version bump or installer publication is part of this change. The parent integration must preserve its newer generic register request-entry/physical-device guard, E06's dedicated identifier gate, and E14's additional source-check callback when combining their narrower scopes with this policy.
