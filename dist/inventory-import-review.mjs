import { formatMoney, parseMoneyToCents } from './quote-core.mjs';

export const dollars = (value) => (Number.isSafeInteger(value) ? (value / 100).toFixed(2) : '');

export function sourceImportRows(preview) {
  return (
    preview.sourceRows ||
    preview.rows?.map((row) => ({
      line: row.line,
      editable: true,
      fields: {
        item_name: row.item?.name || '',
        selling_price: dollars(row.item?.unitPriceCents),
        barcode: row.item?.barcode || '',
      },
    })) ||
    []
  );
}
export function skippedImportLines(preview) {
  return sourceImportRows(preview)
    .filter((row) => row.removed)
    .map((row) => row.line);
}

export function inventoryImportConflicts(rows, items) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const conflicts = [];
  for (const fields of rows) {
    const saved = byId.get(fields.item_id);
    if (!saved) continue;
    const changes = [];
    if (
      fields.stock_quantity !== '' &&
      /^\d+$/.test(fields.stock_quantity) &&
      Number(fields.stock_quantity) !== saved.stockQuantity
    )
      changes.push(
        'current stock is ' + saved.stockQuantity + '; this file sets it to ' + fields.stock_quantity
      );
    const price = parseMoneyToCents(fields.selling_price || '');
    if (price !== null && price !== saved.unitPriceCents)
      changes.push(
        'current price is ' +
          formatMoney(saved.unitPriceCents) +
          '; this file sets it to ' +
          formatMoney(price)
      );
    if (changes.length) conflicts.push(saved.name + ': ' + changes.join('. ') + '.');
  }
  return conflicts;
}
