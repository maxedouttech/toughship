# ShipSimple 3.6.3 — Universal "Back to Previous Screen" Navigation Bar

## Highlights
- **Always-Available `← Back to [Last Screen]` Button Across the App:** Every counter dialog now tracks where you navigated from and displays a clear, high-contrast **`← Back to [Previous Screen]`** button at the top (plus a compact breadcrumb trail when 2+ screens deep, and `Alt+←` keyboard shortcut).
- **Fixes Dialog-to-Dialog Dead Ends:** Jumping from **Customers, invoices & services → Customer messages**, **Labels & tools → Make a Store Label / Stock & Orders / Print an Existing Label**, **Close the Store → Z-Report / Backups**, **Mailboxes → Form 1583**, or **Store Setup → sub-screens** now always gives you a 1-click path straight back to the previous screen without dropping you back to the home screen.
- **Safe with Unsaved-Changes & Permissions:** Respects `aria-busy="true"` during saves/payments, triggers each screen's native close button so dirty-form warnings and owner-PIN auto-lock keep working, ignores transient PIN/search popups, clears history automatically on employee sign-out/switch, and stays hidden when printing (`@media print`).
