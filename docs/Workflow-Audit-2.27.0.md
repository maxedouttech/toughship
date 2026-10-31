# ShipSimple 2.27.0 workflow audit

This audit follows the work a new counter employee actually performs, including recovery when a reply is lost, a sign-in expires or the employee changes. All development tests use disposable synthetic stores. The installed store is reserved for a guarded update that compares its protected records before and after installation. Final counts and package identity are recorded in [Validation report](Validation-Report-2.27.0.md).

## Repairs made

| Area | Failure or dead end | Result in this version |
| --- | --- | --- |
| Opening the app | A failed initial connection looked like an uninstalled web preview with no recovery action. | A local connection message and visible retry return to protected sign-in. Unverified quote actions stay disabled. |
| Store session | A partial successful reply could replace good data and break the settings renderer. | Renderer-critical fields, known carrier identities, time zone and sign-in deadlines are checked before accepting the reply. Good state remains available after a rejected reply. |
| Owner settings | Some tools opened underneath the sign-in screen or were inaccessible without an employee. | The chosen task requests the employee PIN, continues after real sign-in, and offers Back to settings without performing the task. |
| Tool windows | A reopened native window could remain behind another tool. | Existing windows are ordered before opening, retaining the same form controls and handlers. |
| Unsaved settings | Refreshing a session reset store details or connection fields while they were being typed. | Valid owner drafts remain in memory; leaving offers Keep entering details or Leave without saving. Lock and expiry clear private drafts. |
| Owner expiry | Another tab could revoke owner access while the current screen kept displaying cached authority. | A rejected owner request removes cached owner access immediately, checks the canonical employee permissions and clears private fields. A deadline also locks owner tools without waiting for another click. |
| Header | Register names squeezed into unreadable fragments and large-text tools could extend off-screen. | Register identity has room, employee actions wrap coherently, and the tools menu remains within the window. Narrow layouts use readable labels. |
| Interrupted replies | An unreadable response could be treated as a definite failed payment. | Unknown mutation results remain uncertain. Staff check the original saved result before retrying a charge or purchase. Definite business rejections retain their correction paths. |
| Cash/check payment | A definitely rejected attempt could leave the corrected sale unable to proceed. | Correcting the cause permits a fresh deliberate attempt. No uncertain payment is automatically retried. |
| Saved receipt | Recovering the paid receipt did not always release the register's old uncertain-payment state. | The matching original paid receipt clears the old intent and allows the next sale. |
| Refunds | A fully refunded receipt still showed a refund form that could never succeed. | It explains that all quantities have been refunded. |
| Reports | An expired privileged report left no clear route to the unfinished sale. | Back to sale returns to that same cart. |
| File downloads | Native download failures could silently cancel, leaving staff unsure what happened. | Explicit local downloads check the response, file type, bounded length and current access before saving. Failure is visible and retryable. Closing or losing access prevents a stale protected file from downloading. |
| Inventory spreadsheets | Failed inventory template/export downloads had no useful recovery. | The editor checks the file and shows a correction; owner expiry refreshes actual access before another attempt. Leading-zero barcodes remain text in exported CSV. |
| Employee creation | A saved employee followed by a lost reply could not be safely retried. | The same unresolved request is reconciled using its original identifier. PIN text is cleared and is not saved for retry. |
| Employee drafts | Leaving an unsaved person or time correction could discard work. | Keep/Discard choices protect unfinished edits. |
| Time clock | Switching employees could leave a second stale identity/PIN form in the way. | Time clock follows the employee who is currently signed in. |
| Mailbox prices | A custom day-based plan retained a month-only limit. | Changing the period updates the allowed range consistently. |
| Rental price creation | Retrying a new price after a lost reply could create duplicate plans. | A stable creation request returns the original plan; changed unresolved replay is rejected. Existing saved plans and later edits remain compatible. |
| Email settings | Changing template, tab, closing or pressing Escape could lose unsaved wording/setup. | Each departure offers Keep/Discard. Expiry clears protected content. |
| Held packages | Reopening the same note could erase its unsaved text. | The same note receives focus without rebuilding the draft. |
| Forwarding and cancellation | Navigation could lose forwarding work; expired owner cancellation fields could remain visible. | Draft departure is explicit; protected cancellation reasons clear on lock or expiry. |
| Shipping checkout | Already confirmed contents still required extra navigation; preparation errors lacked a useful continuation. | Confirmed ordinary shipments continue to checkout; a preparation failure keeps the review and correction path visible. |
| Label reprints | An interrupted reprint could retain an old intent and block a later deliberate copy. | Checking the original saved print result releases that intent. Another copy requires its own explicit confirmation and does not buy postage again. |
| Carrier pickup | Counts and notes could disappear on employee switch; an uncertain saved handover lacked a safe recovery path. | Drafts survive lock/switch, physical confirmation resets for the next employee, and Check saved pickup reconciles the same original handover. |
| Returns layout | Compact and large-text return screens crowded important actions. | Headings, controls and fee-to-register continuation remain readable without horizontal clipping. |

## Workflow coverage

| Workflow | Checks performed |
| --- | --- |
| First setup | Empty protected Windows store, owner setup, personal employee PIN, prices/tax continuation, Finish later, reopening setup, readiness tools and sign-in. |
| Sign-in and settings | Correct/incorrect PIN paths, lock, switch, Back cancellation, owner-only access, draft retention/discard, expiry and stale reply handling. |
| Retail | Item selection/scanning paths, quantity correction, discounts, cash/check correction, uncertain payment receipt reconciliation, refund limits, starting cash and report return. |
| Inventory | Template/export, duplicate barcodes, correction/re-upload, stale stock revision, unchanged repeated import, protected download and owner privacy. |
| Supplier receiving | Supplier/order, held save, approve, usable/damaged counts, partial receipt, replacement delivery, completed order, stock movements and selected-item report. |
| Mailboxes | Price plans, rentals, renewals, linked register payment, employee attribution and shared station changes. |
| Customer services | Invoices/balances, customer CSV correction and consent, held package receiving/pickup, notes, forwarding and owner cancellation. |
| Email/templates | Setup validation, draft departure, default/custom templates, consent and owner expiry. No email is sent to a real recipient. |
| Shipping | Two-box customs/ordinary contents, review correction, payment-before-buy, original labels, reprints and saved pickup recovery. Carrier and printer effects are simulated. |
| Returns | Multiple boxes and labels, printing/packing charges into the existing sale, employee attribution, cart transfer, payment and receipts. |
| Multiple registers | Canonical stock, concurrent sales, transaction ownership/handoff, actual separate process/TLS pairing, isolated drawer/printer settings and witnessed main-PC restart/takeover. |
| Backups | Real temporary encrypted files, password validation, separate-copy failure/reconnect, safe recovery rehearsal, damaged file rejection, download failure/retry and unchanged active protected records. |
| Layout/accessibility | Keyboard cancellation, focus continuity, named controls, readable themes/large text, settings exits and narrow-window/header bounds. This is a targeted accessibility pass, not a WCAG certification. |

## What the test results mean

Browser checks operate the app and its local APIs. Some deliberately fail or delay replies to test recovery. Others replace carrier, print, clipboard or Windows device responses. The backup component fixture uses actual protected disk storage and recovery, but does not include the full counter shell. Multi-register failover checks use separate local processes and pinned TLS, rather than two physical store PCs. These categories are kept distinct in the evidence. Repeated runs and diagnostic failure reproductions are not added to release totals.

The audit does not prove that every possible fault has been eliminated. It repairs reproduced defects and checks the primary workflows, their recovery paths and relevant regressions against the released files.

## Remaining store acceptance

1. Connect the actual Mettler Toledo BCA scale in its USB HIDPOS mode. Check empty/steady weight and the weight shown in ShipSimple against the physical display. Device responses in software tests do not replace this check.
2. Choose the actual Zebra ZD421 Windows queue and resolution, load 4 × 6 stock, and inspect a test label and barcode. Repeat on each register; printer approvals and drawers stay local to that register.
3. Test the Bixolon receipt printer, scanner and drawer at each register. Confirm starting cash, receipt layout and correct drawer opening with a small supervised test transaction.
4. Confirm which FedEx/FASCnet shipping product the store actually uses and connect approved live carrier accounts. Verify account prices, multi-box services, customs documents, one paid label, a reprint and an eligible unused-postage void. Ordinary website sign-ins alone do not prove automatic access.
5. Card processing requires the specific payment provider and terminal integration. Cash/check software paths are tested; universal terminal support and automatic card subscriptions are not claimed.
6. Commission the shared store and independent witness on the store network, then perform a supervised main-PC restart with the actual PCs. Confirm a backup and recover it on spare equipment before relying on takeover during business hours.
7. Configure actual email delivery and verify a consented test message. Retail return-network QR codes still require approval for the network printed on the code.

These steps need the store's devices/accounts. No carrier charge, real customer sale, external email or physical print is performed by this audit.
