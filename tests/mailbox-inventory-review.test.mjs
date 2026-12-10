import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inventoryImportConflicts,
  skippedImportLines,
  sourceImportRows,
} from '../dist/inventory-import-review.mjs';
import { linkCurrentRentalPayments, leaseStatus, paperworkComplete } from '../dist/mailbox-rental.mjs';

test('an amended import keeps its row numbers and compares price and stock with the latest catalog', () => {
  const existing = { id: 'A1', name: 'Stamp roll', stockQuantity: 18, unitPriceCents: 825 };
  assert.deepEqual(
    inventoryImportConflicts(
      [
        { item_id: 'A1', stock_quantity: '17', selling_price: '8.50' },
        { item_id: 'A1', stock_quantity: '018', selling_price: '8.25' },
        { item_id: 'A1', stock_quantity: '', selling_price: '' },
        { item_id: 'new', stock_quantity: '7', selling_price: '1.25' },
      ],
      [existing]
    ),
    [
      'Stamp roll: current stock is 18; this file sets it to 17. current price is $8.25; this file sets it to $8.50.',
    ]
  );
  const old = { rows: [{ line: 3, item: { name: 'Stamp roll', unitPriceCents: 825, barcode: '001234' } }] };
  assert.deepEqual(sourceImportRows(old), [
    {
      line: 3,
      editable: true,
      fields: { item_name: 'Stamp roll', selling_price: '8.25', barcode: '001234' },
    },
  ]);
  assert.deepEqual(
    skippedImportLines({ sourceRows: [{ line: 3 }, { line: 7, removed: true }, { line: 9, removed: true }] }),
    [7, 9]
  );
});

test('the store day is shared by the mailbox status and paperwork checks', () => {
  const today = '2026-12-09',
    record = {
      status: 'active',
      endDate: today,
      agreement: { acknowledged: true, reference: 'doc1', date: today },
      identity: {
        reviewConfirmed: true,
        form1583Reference: 'doc2',
        form1583Date: today,
        primaryNoExpiry: true,
        secondaryExpiry: today,
      },
    };
  assert.equal(paperworkComplete(record, today), true);
  assert.equal(leaseStatus(record, today), 'Renewal due today');
  assert.equal(paperworkComplete(record, '2026-12-10'), false);
  assert.equal(leaseStatus(record, '2026-12-10'), 'Renewal overdue');
  assert.equal(leaseStatus({ ...record, paymentReviewRequired: true }, today), 'Payment needs review');
  assert.equal(leaseStatus({ ...record, status: 'closed', paymentReviewRequired: true }, today), 'Closed');
});

test('a closed lease or a payment under review cannot be linked to a second charge', async () => {
  const noApi = () => assert.fail('No request expected');
  const charge = { id: 'charge', kind: 'rental', status: 'pending', amountCents: 10000 };
  for (const lease of [{ status: 'closed' }, { paymentReviewRequired: true }]) {
    assert.equal(await linkCurrentRentalPayments(noApi, { lease, charges: [charge] }, 'clerk'), false);
  }
  const calls = [];
  const read = async (...args) => {
    calls.push(args);
    return { paid: true, requiresReview: true, saleId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' };
  };
  assert.equal(
    await linkCurrentRentalPayments(read, { lease: { status: 'active' }, charges: [charge] }, 'clerk'),
    false
  );
  assert.deepEqual(calls, [['/api/register/source/mail-services/charge/payment', undefined, 'GET']]);
});
