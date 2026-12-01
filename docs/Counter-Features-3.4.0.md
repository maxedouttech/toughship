# ShipSimple Counter 3.4.0 — Visual Retail Item Photos, Icons & Category Colors

ShipSimple **3.4.0** makes the Register grid immediately recognizable for new and seasoned clerks alike by adding optional product photos, 18 built-in pack-and-ship icons, 8 soft color palettes, and category-wide icon inheritance.

## Highlights

1. **Product Photos on Register Tiles (`lib/catalog-visuals.mjs`, `dist/catalog-visuals-ui.mjs`)**
   - Store owners can upload any standard JPG, PNG, or WebP photo directly inside **Items & stock → Add / Edit item**.
   - Client-side canvas processing automatically center-crops and compresses any phone or product image into a crisp `220×220` square thumbnail (`~10–25 KB`), strictly validated on the server with MIME + magic-byte checks (never SVG/HTML) and stored in an isolated sidecar folder (`-Visuals/catalog-visuals.json`) so financial register journals and backup budgets stay completely untouched.
2. **18 Built-In Retail Icons + 8 Color Badges & Smart Automatic Defaults**
   - Even before uploading a single photo, every retail item gets an instant, color-coded visual badge on the Register (e.g., Kraft Amber boxes, Tape Orange rolls, Mailer Blue envelopes/bubble wrap, Purple stamps/notary/printing, Green shredding, Rose greeting cards).
   - Owners can override any item's icon and color with a live Register tile preview right in the item editor.
3. **Category-Wide Icon & Color Inheritance**
   - In **Items & stock → Manage categories**, each store category displays a color-tinted icon badge with an inline **Icon & color** picker.
   - Items inherit their category's icon and color automatically unless given their own custom photo or icon, and Register category filter pills display their category icon cleanly.
4. **1-Click Access from Counter & Register**
   - Reach **Retail Items, Photos & Stock** directly from `More ▾` on the top bar or from `Register → More register tools → Edit items, photos & icons`.
