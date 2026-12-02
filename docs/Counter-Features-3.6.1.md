# ShipSimple Counter 3.6.1 — Consolidated & Organized Tools Menus

ShipSimple **3.6.1** declutters both the **Tools & setup** popover and the top-bar **More ▾** menu so staff see only the tools they actually need without scrolling past duplicates.

## Highlights

1. **Decluttered "Tools & setup" Popover (`dist/counter-shell.mjs`, `dist/counter-shell.css`)**
   - Cut immediate visual clutter from 28 items across 5 groups down to **9 everyday non-duplicate tools** in 2 crisp sections (**Counter tools** + **Store & setup**).
   - Added an instant **Filter tools…** search box at the top that filters across all tools and auto-expands matches.
   - Tucked rare/specialty tools (`Customs invoice`, `Freight & crating`, `Physical stock count`, `Setup guide`) and duplicate top-bar shortcuts cleanly into a collapsed **Specialty & quick shortcuts** drawer at the bottom (keeping every control intact in the DOM).
2. **Streamlined Top-Bar `More ▾` & Sub-Toolbar (`dist/counter-shell-300.mjs`, `dist/counter-shell-300.css`)**
   - Consolidated `More ▾` into 2 scannable groups (**Daily Counter** + **Owner & Back Office**) plus a compact 2-pill footer strip (`Window: Full Screen` + `All Tools & Setup ▸`).
   - Hid the redundant `Shipment Hub` button from the secondary toolbar when the unified top dock (`All Shipments`) is active.
