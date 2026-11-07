import {accountingMoney, accountingSum, accountingUtc} from './accounting-export-format.mjs';
import {validateCarrierBillingSnapshot} from './carrier-billing.mjs';

export const carrierBillTable = {
  columns: ['invoice_id', 'carrier', 'invoice_number', 'invoice_date', 'imported_utc', 'local_cancellation_utc', 'invoice_line_number', 'tracking_number', 'description', 'charge_type', 'amount_usd', 'match_status', 'shipment_id', 'box_number', 'boxes_in_shipment', 'invoice_box_coverage', 'sale_id', 'original_receipt', 'source_csv_sha256'],
  notes: 'Reviewed carrier invoice entries selected by the invoice date. Use shipment and original receipt IDs as saved at review. Exclude locally cancelled imports from totals. A credit is a negative amount; imported lines do not prove bank clearance or final shipment cost.',
};

export function accountingCarrierBills(snapshot, {from, to}) {
  if (!snapshot) return null;
  validateCarrierBillingSnapshot(snapshot);
  const bills = snapshot.bills.filter(row => row.invoiceDate >= from && row.invoiceDate <= to);
  if (!bills.length) return null;
  const voids = new Map(snapshot.voids.map(row => [row.billId, row.createdAt]));
  const active = bills.filter(row => !voids.has(row.id));
  const total = key => accountingSum(active.map(row => row.totals[key]));
  const summary = {
    activeInvoices: active.length,
    cancelledImports: bills.length - active.length,
    unmatchedLines: active.reduce((sum, bill) => sum + bill.rows.filter(line => !line.match).length, 0),
    chargeCents: total('chargeCents'), taxCents: total('taxCents'),
    creditCents: total('creditCents'), netCents: total('netCents'),
  };
  return {
    summary,
    *rows() {
      for (const bill of bills) {
        const coverage = new Map(bill.coverage.map(row => [row.shipmentId, row.coverage]));
        const cancelled = voids.has(bill.id) ? accountingUtc(voids.get(bill.id)) : '';
        for (const line of bill.rows) {
          const {match} = line;
          const tracking = /^\d+$/.test(line.trackingNumber) ? "'" + line.trackingNumber : line.trackingNumber;
          yield [bill.id, bill.carrier, bill.invoiceNumber, bill.invoiceDate, accountingUtc(bill.createdAt), cancelled,
            line.lineNumber, tracking, line.description, line.chargeType, accountingMoney(line.amountCents), match ? 'matched' : 'unmatched',
            match?.shipmentId, match?.sequenceNumber, match?.packageCount, coverage.get(match?.shipmentId), match?.saleId, match?.receiptNumber, bill.sourceCsvSha256];
        }
      }
    },
  };
}

export function carrierBillMetrics({chargeCents, taxCents, creditCents, netCents}) {
  return [
    ['imported_carrier_invoice_charges', chargeCents, 'Active reviewed invoice charge lines dated in the selected period.'],
    ['imported_carrier_invoice_tax', taxCents, 'Active reviewed invoice tax lines dated in the selected period.'],
    ['imported_carrier_invoice_credits', creditCents, 'Active reviewed invoice credits, expressed as negative amounts.'],
    ['imported_carrier_invoice_net', netCents, 'Charges plus tax and negative credits. Keep separate from purchase responses and customer collections.'],
  ];
}
