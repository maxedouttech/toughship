# Daily workspaces: source checkpoint

This is source for review, not a tested release. The previous 108 backend checks were run on the earlier backend checkpoint. They are not acceptance of the merged safety source or this UI. No constructor, fixture, browser, native operation or test was run while preparing this UI checkpoint.

## Operator flow

The owner opens Store setup → Your store → Counter workspace. Four fixed choices are available: Standard, Shipping, Retail and Mailboxes. Standard remains the default. An optional employee selector chooses a personal workspace or returns that employee to the store default. Save is explicit.

The shell is the sole owner of shortcut placement. It moves the existing buttons, keeping their handlers and access checks. All tools remains visible for every preset. A preference update waits while a dialog, focused shortcut or open All tools menu is active. It does not close, reopen or save a task. The public workspace label contains only a preset name.

The legacy shipping navigation releases its placement observer to the shell synchronously, including already queued callbacks. Existing role-specific shortcuts keep their original policy visibility. Shared preference notifications cause an original-scope read of the existing session route; only the strict four-field public choice is cached in the shell. Employee/PIN/policy/station changes invalidate that read and its owned completion. The reply never replaces the global session, settings, forms or permissions. Older revisions are ignored; a later notification during a read queues another read of that same original scope.

Mailbox shortcuts open Receive package, the package collection list, or the existing mailbox rental list. They do not select a customer, renew a rental, prepare a charge, collect payment, confirm identity or release a package. Existing mail busy and dirty-change controls own navigation within that module.

## Private choices and save recovery

The owner editor loads through the existing scope-safe lazy-workspace helper. The original public employee/PIN generation, policy, owner lease and station are checked around import and stylesheet awaits. The editor separately retains that identity and current deadlines through every request, event and owned completion. A changed or expired scope clears private employee choices, even when the editor is closed. Late results cannot repaint or release a newer run.

Unsaved choices remain in the same window and original owner/employee/PIN/station scope until explicitly discarded or replaced by a reviewed latest read. Ending that private scope clears them; these setup edits are not restart-safe drafts. Saved choices remain in the protected shared settings. An uncertain save retains its exact original UUID/payload in the original view. Check original save uses only the recent receipt endpoint. A missing/pruned receipt never causes an automatic retry. Show latest choices is an explicit fresh review; an old CAS cannot reapply a pruned request. A confirmed save remains confirmed if the following session refresh fails.

This UI does not add browser persistence, transaction authority, a new PIN flow, a permission change, a cart claim, a drawer or printer choice. The optional settings root, capacity bounds, recent-only receipt policy and portable staff links remain the backend contract.

## Required acceptance after safety clearance

Use only the central inherited-scope launcher, the pinned QA toolchain and registered disposable protected three-register fixture. No store profiles, real AppData, carrier accounts or physical hardware are permitted.

- Real owner settings controls select/save each preset and the personal employee override; every original tool remains reachable.
- Three TLS registers observe the same settings revision while retaining exact unfinished sale, catalog, staff shifts, drawers, printer profiles and printer queues.
- Employee A/B and same-person fresh PIN apply only their own public resolved preset; an active dialog and its typed form stay exact until the existing module permits leaving.
- Receive/Collect/Renew shortcuts navigate only; receive typing triggers the existing Keep editing/Discard flow, and no charge/rental/pickup is created by navigation.
- Hold original choices GET and save response across employee/PIN/owner changes, close/reopen and a replacement view. The old body, catch and finally cannot repaint/enable the newer view.
- Lost accepted save uses the original receipt once; an unaccepted request and recent-history 404 never automatically resubmit.
- Two registers save the same revision: exactly one succeeds; the other retains its choices for explicit latest review.
- Locked/first-time/missing connection views show actionable text and an enabled Close control, with no stable spinner or blank screen.
- Desktop, narrow screen, large text, dark/light/store themes and keyboard focus remain legible, contained and reachable.
- Source/test identities, current release readbacks, original protected business/device bytes, all owned ports and browser shutdown are verified. Any new run root remains governed by its original registered lifecycle; no ad hoc cleanup or retries.

No timing benefit, live-store result, physical printing, cold activation or new capacity limit is claimed here.
