# ShipSimple 2.16.0 — one clear theme and a named employee at the counter

## Sign in, switch or lock

The installed Windows counter opens a focused **Who is using this register?** screen. Choose your name, enter your own PIN and choose **Sign in**. The employee's name stays at the top. **Switch employee** and **Lock register** end counter access and return to the same PIN screen. Neither action clocks anyone in or out.

Saved cart items, quantities and totals remain in the store. The current shipping form stays in the browser while the app remains open. Signing in as the next employee does not collect payment, buy postage, print a label or start a new sale. Open **Register** or **Unfinished sales** to continue the saved sale. For an action already saving, wait for its result before switching. Interrupted payments keep their existing recovery checks.

On a store that has no employee setup yet, choose **Set up employee PINs**, unlock with the owner PIN, add each person and turn on **Require staff sign-in before counter work**. Then close staff setup and sign in with your own name. No employee, PIN or default shared account is invented. The owner can still configure the store before staff sign-in is ready; anonymous counter work remains blocked in the installed app.

## Know who handled the work

A paid sale records the authenticated employee's stable ID and saved name. A return keeps its original receiver's ID and name, and its later edits and carrier handoff retain their own employee identities. The saved record and receipts show the employee name. Renaming a person does not rewrite old history, and changing an entered initials field cannot impersonate another employee.

The server checks the same sign-in at the beginning and final save boundary. If someone locks, switches, expires or signs in again during a delayed request, the old request stops instead of being credited to the next person. An unpaid saved sale and its stock remain unchanged when that save is rejected. Refunds use the same protection. A PIN is never stored in the browser or printed on a receipt.

## A consistent screen

**More tools** now has two clear groups, matching icons and a readable surface in light and dark modes. It fits narrower windows, closes with Escape or an outside click, and returns keyboard focus to the visible menu button when a tool closes. Original actions and permission checks remain in place.

The rest of the counter uses shared text, surface, border, focus and action colors. This includes Register, Returns, incoming packages, mailboxes, customer accounts, stock, owner settings and reports. Small-screen headings and Close buttons have room to fit. Contact CSV upload has an explicit field label. Printed receipts and label images keep their own paper layout and colors.

See [current validation](Validation-Report-2.16.0.md). Physical printers, scanners, real carrier accounts and multi-PC Wi-Fi acceptance remain store checks.
