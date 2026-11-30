# ShipSimple 2.47.0 — Modern UI/UX Design Pass

Version 2.47.0 brings a cohesive, uncluttered modern visual design across every screen of the ShipSimple counter while keeping offline CSP compliance, print/label stylesheets, large-text mode, and `>=44px` touch targets intact.

## What Changed

1. **Unified Modern Design Tokens & Typography (`dist/ui-consistency.css`)**
   - Native Windows 11 typography (`Segoe UI Variable Text` / `Segoe UI Variable Display` / `Aptos`) with crisp display tracking and `tabular-nums` alignment across every price, weight, DIM figure, and KPI.
   - Clean light-mode alabaster surfaces paired with crisp elevated white cards, hairline borders, and soft multi-layer depth shadows.
   - High-contrast obsidian-slate dark mode (`#10191e` canvas / `#18252c` cards / `#eef5f6` text) across all 5 store brand accents (`default`, `blue`, `forest`, `plum`, `clay`) with verified `>=7.0:1` body contrast and `>=4.5:1` muted & primary button contrast.
2. **Crisp Geometric Icon Set & Refreshed Brand Mark (`dist/counter-icons.mjs`, `dist/counter-icons.css`, `dist/mark.svg`)**
   - Refined all 62 offline SVG icons (`COUNTER_ICON_NAMES`) with balanced 24 × 24 geometry, uniform `1.8` stroke weight, subtle `0.14` semantic tint washes, and optical sizing (`18–24px`) so icons guide the eye without crowding text.
   - Upgraded `mark.svg` to a crisp gradient teal squircle with warm-gold tape accent.
3. **Streamlined Topbar, Navigation & Live Shift KPI Strip**
   - Reduced topbar chrome height so the counter workspace sits higher above the fold on 1366 × 768 and 1080p screens.
   - Elevated active nav pill cards, accent count badge on the Current Sale checkout button, cleaner Staff identity chip, and refined All Tools popover cards.
   - Streamlined the Shift KPI bar into lightweight inline pill badges with semantic status dots.
4. **Refined Buttons, Segmented Pill Tabs, Forms & Modals**
   - Clear 4-tier button hierarchy (elevated primary CTA with subtle shadow & hover lift, crisp hairline secondary buttons, borderless pill text buttons, rose-tinted danger actions).
   - Modern segmented pill tracks across all multi-tab workspaces (Customers, Mailboxes, Reports, Inventory, Purchasing, Counter Utilities, Staff, and Carrier Billing).
   - Elevated Sender/Recipient cards, horizontal pill step navigation, clearer selected carrier rate cards, tactile Register POS product tiles, cleaner data tables, and refined custom scrollbars.
