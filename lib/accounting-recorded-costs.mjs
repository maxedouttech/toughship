import {validateCostEvidenceSource} from './cost-evidence-core.mjs';
import {accountingFail, accountingMoney, accountingUtc} from './accounting-export-format.mjs';

export const recordedSaleCostTable = {
  columns: ['sale_id', 'sale_line_id', 'receipt_number', 'sold_utc', 'sold_local_date', 'item_id', 'description', 'quantity', 'cost_status', 'cost_basis', 'unknown_reason', 'unit_cost_usd', 'line_cost_usd', 'cost_evidence_id', 'original_sale_sha256'],
  notes: 'Catalog estimates saved at the original sale for product and packing lines. Blank amounts are unknown. This file does not assign cost to older sales without evidence, value returns, calculate profit, or establish cost of goods sold.',
};

export function* recordedSaleCostRows(evidence, sale, day) {
  try { validateCostEvidenceSource(evidence, {kind:'sale', source:sale}); }
  catch { accountingFail('ACCOUNTING_COST_SOURCE', 'A saved cost estimate does not match its original sale. Ask the owner to review the records.', 409); }
  for (const [index, line] of evidence.lines.entries()) {
    const original = sale.lines[index];
    if (!['products','packing'].includes(original.category)) continue;
    const {cost} = line;
    yield [sale.id, line.sourceLineId, sale.receiptNumber, accountingUtc(evidence.recordedAt), day,
      line.itemId, original.name, line.quantity, cost.status, cost.basis, cost.reason,
      cost.status === 'known' ? accountingMoney(cost.unitCostCents) : '',
      cost.status === 'known' ? accountingMoney(cost.totalCostCents) : '', evidence.id, evidence.sourceFingerprint];
  }
}
