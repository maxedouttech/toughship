# ShipSimple 2.49.0 — Non-Blocking Interactive Practice Mode & Real-Scenario Tooltips

Version 2.49.0 upgrades Practice Mode so new staff can freely use the Register, Mailboxes, and Shipping Counter while guided by live, non-blocking spotlights and real-counter hints.

## What Changed

1. **Fixed Register Blocking Bug (`dist/practice-lessons-ui.css`, `dist/practice-ui.css`)**
   - Removed the `flex-basis: 100%` rule on `.pl-coach` that previously crushed `#register-content` inside the flex-column Register dialog.
   - Replaced the tall practice banner/coach inside modals with a compact, collapsible `flex: 0 0 auto` ribbon (`Compact / Expand guide` + `Hints: On / Off` + `Stop lesson`), keeping 90%+ of the Register and Mailboxes dialogs unobstructed.
2. **Interactive Spotlight & Real-Scenario Tooltip Engine (`dist/practice-coach-tooltips.mjs`)**
   - Automatically detects your current screen, active lesson, and live form progress (inside Register, Mailboxes, and all 3 Steps of the Shipping Counter).
   - Highlights the exact next real button or field with a non-blocking `.pl-spotlight-target` outline ring and positions a floating `.pl-tooltip` callout right beside it without covering inputs or headers.
   - Every tooltip pairs **what to do right now** with an **"At the real counter"** coaching tip explaining real-world pack-and-ship best practices (barcode scanning, cash handling, DIM weight rounding, ID verification, collecting payment before printing labels).
3. **End-to-End Practice Walkthrough & Progress Tracking (`dist/practice-lessons-ui.mjs`)**
   - Guides trainees through both the 5 interactive lessons (*Add two products*, *Take cash & give change*, *Come back to a sale*, *Receive & hand back a package*, *Rent & renew a mailbox*) and the full 3-step shipping counter workflow.
   - Shows live completion progress (`X of 5 completed`) on the refreshed practice lesson shelf.
