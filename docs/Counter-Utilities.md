# Counter utilities

This optional workspace adds handling labels and manager product-list CSV tools. The four-step daily shipping workflow stays separate. No new account or subscription is required for these local utilities.

## Retail barcode stickers

Open **Items & stock → Print barcode sticker** on a saved item. Choose **2 × 1**, **2.25 × 1.25**, **3 × 2** or **4 × 6 inches**, enter **Number of stickers** (1–100), confirm matching stock is loaded in this register's Zebra, then choose the **Print** button showing that count. The size is remembered in this PC's browser; the stock confirmation is fresh for every preview. Each newly opened item starts at one sticker; batch quantities are never remembered. This does not change shipping printer settings. Reload 4 × 6 stock before shipping.

Retail previews bind the saved item and exact barcode. A code that will not fit with the required barcode spacing is rejected with a wider-label instruction; it is never cut short or squeezed. The preview is approximate and shows the number; the actual Zebra output contains both Code 128 barcode bars and the exact readable barcode underneath. One confirmed batch uses one Windows job and repeats the same sticker. Lost replies return the original job; an uncertain result may mean some or all stickers printed, so check the queue and physical stickers before requesting another batch. Inspect and scan a physical sample before labelling stock. Retail stickers do not change inventory counts, selling prices, carrier purchases or cash totals.

The ZD421 accepts smaller media within its documented limits; actual roll loading, guide adjustment and calibration follow the [Zebra ZD421/ZD621 user guide](https://www.zebra.com/content/dam/support-dam/en/documentation/unrestricted/guide/product/zd421-zd621-ug-en.pdf). These stock changes and scanning still need testing on the store's physical printer.

## Handling labels

The templates are independently implemented text layouts for FRAGILE, LIQUID, PERISHABLE, THIS SIDE UP and a custom note. Every handling label is 4 × 6 inches and says **HANDLING LABEL — NOT POSTAGE**. These labels do not buy postage, create carrier tracking, certify contents or replace carrier labels.

1. Choose a label type and edit its heading/note.
2. Choose **Prepare label preview**.
3. Choose **Print one label on Zebra**, or print a text-only label through the ordinary browser dialog.
4. Inspect the physical label before using it.

The browser picture is an approximate layout, not a rendered Zebra label. It deliberately does not draw a pretend barcode. If a store barcode is supplied, the Zebra firmware generates Code 128. Browser printing is limited to text-only labels; the browser dialog must use the correct 4 × 6 stock and scaling.

The supported template inputs are:

- Heading: up to 40 printable ASCII characters.
- Note: up to three lines, no more than 45 printable characters per line.
- Optional store barcode: up to 24 characters, beginning with a letter or number; letters, numbers, spaces, dots, hyphens and underscores are supported.
- Labels use the printer's confirmed 203 or 300 DPI setting.

Unsupported control characters/glyphs and overflowing fields are rejected. User text is converted to hexadecimal field data before being placed in ZPL. Raw printer commands are never accepted as label input. The generator uses one complete format and explicitly requests one copy. Code 128 uses the printer's automatic mode and a bounded input length so the symbol fits the label.

Direct printing requires the existing configured, physically tested Zebra ZD421 ZPL queue, matching resolution, 4 × 6 dimensions and no shipping hold. The installed queue is rechecked before printing. A Windows queued response means the document reached the print queue; it does not prove that the physical label printed or scanned correctly.

A preview is session-bound, expires after 15 minutes and can start one print attempt. Repeating the same request returns its original result instead of sending another copy. An interrupted print is not automatically retried. Check the Windows queue and printer before creating another preview/copy. Preview/print-attempt tracking is process memory, not a durable print audit. Restarting the app discards previews; an old request cannot print after a restart because its preview token is no longer valid.

Actual Zebra output and barcode scanning still require physical acceptance on the store's equipment. No physical printing was performed by the isolated tests.

Reference for the independently generated printer commands:

- Zebra Code 128 command: https://docs.zebra.com/us/en/printers/software/zpl-pg/c-zpl-zpl-commands/r-zpl-bc.html
- Zebra programming guide, Field Hexadecimal Indicator: https://www.zebra.com/content/dam/support-dam/en/documentation/unrestricted/guide/software/zpl-zbi2-pg-en.pdf

## Product CSV tools

Only an unlocked manager can export, preview or save a product import. Costs and CSV drafts are cleared from the tool when it is closed or manager access expires. The hosted web preview does not call local product/printing APIs.

Start by exporting the current catalog or downloading the blank template. Use these exact headers once each; their order may change:

```text
id,name,category,price,barcode,track_stock,stock_quantity,reorder_point,cost,active
```

| Column | Meaning |
| --- | --- |
| id | Existing item UUID when available. May be blank for barcode matching or a new item. |
| name | Required product/service name, at most 100 characters. |
| category | Exactly products, packing or services. Existing register tax settings apply. |
| price | Required USD amount, such as 4.50. No dollar sign, comma or scientific notation. Use 0 only for an explicitly free item. |
| barcode | Optional unique plain-text barcode. |
| track_stock | true or false. |
| stock_quantity | Absolute saved count, whole number from 0 to 1,000,000. This is not a quantity to add. |
| reorder_point | Whole number from 0 to 1,000,000. |
| cost | Optional USD amount. Blank preserves a matching existing item's saved cost; new blank costs remain unspecified. |
| active | true or false. Disabling an item retains its history. |

The file limit is 128 KiB, at most 500 item rows. The merged catalog may contain at most 500 saved items, including inactive history. Split a larger file into smaller imports. Standard quoted CSV, doubled quotation marks, commas within quoted values, UTF-8 BOM, LF and CRLF are handled. Embedded control/newline characters in a product field remain invalid for the existing catalog.

Matching is deliberate:

- An existing item ID updates that item.
- Without an existing ID, a matching saved barcode updates that item.
- Conflicting ID/barcode matches, repeated IDs, duplicate barcodes and malformed rows block saving.
- A row with no match adds an item.
- Saved items absent from the CSV remain unchanged, including inactive items and internal costs.
- An import never changes tax settings or invents a tax rate.

Choose **Preview changes** before saving. The tool shows add/update/unchanged/preserved counts, proposed values and row-specific errors. Saving requires an explicit review confirmation. A server-held preview supplies the canonical merged catalog; the browser does not submit a replacement catalog directly.

The preview captures both the catalog revision and a fingerprint of every item, including stock. If prices, costs or stock change before the import commits, saving stops and requires a fresh preview. The fingerprint is checked again inside the existing register's atomic catalog save so an intervening sale cannot be overwritten by stale stock counts.

Exports quote cells and neutralize formula-like spreadsheet values. Existing formula-protected names/barcodes can be round-tripped by matching their saved IDs/barcodes. This does not execute spreadsheet formulas. Downloaded CSV files contain business data in readable form and should be handled as store records.

Imports save through the existing protected register catalog. No additional persistent database or backup whitelist entry is introduced by these utilities.

## Integration

Browser module:

```js
const tools = initCounterUtilities({ api, getContext, openRegister });
await tools.open();
```

The module loads its own scoped stylesheet. The parent supplies an optional Tools navigation entry. It does not add fields to the primary shipping screens.

Server factory:

```js
createCounterUtilitiesApi({
  store,
  security,
  getRegisterStore,
  printer: { listPrinters, printZpl },
  now: Date.now,
});
```

GET routes:

- /api/counter-utilities/state
- /api/counter-utilities/catalog/export — manager
- /api/counter-utilities/catalog/template — manager

POST routes, using the existing session/CSRF protection:

- /api/counter-utilities/labels/preview
- /api/counter-utilities/labels/print
- /api/counter-utilities/catalog/preview — manager
- /api/counter-utilities/catalog/import — manager

Catalog preview accepts at most 128 KiB of CSV text. The outer JSON reader allows 256 KiB for that route to accommodate JSON escaping. Print requests contain a preview ID and request ID, not arbitrary ZPL.

The module intentionally does not redeem USPS Label Broker QR codes or claim any other carrier-label service. Those features require their own authorized provider integration.
