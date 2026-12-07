import assert from 'node:assert/strict';

export function receiptPrinterFixture() {
  const printerName = 'Fixture receipt printer', jobs = [];
  const printer = {
    listPrinters: async () => [{name: printerName}],
    sendRawPrinterBytes: async job => {
      jobs.push(job);
      return {status: 'queued', windowsJobId: jobs.length, printerName};
    },
    printImageToWindowsPrinter: () => assert.fail('Expected raw ESC/POS fixture output'),
  };
  return {printer, jobs, routing: {receipt80mm: printerName, receiptProtocol: 'escpos', autoKickDrawerOnCash: true}};
}

export async function checkCardReceiptCopies({ok, store, fixture, receipt, providerCalls, itemId}) {
  await store.update(data => { data.printerRouting = fixture.routing; });
  const path = '/api/register/sales/' + receipt.id + '/receipt';
  const original = await ok(path);
  assert.equal(original.payment.paymentId, receipt.payment.paymentId);
  assert.ok(original.refunds.length);
  const stock = async () => (await ok('/api/register/catalog')).items.find(item => item.id === itemId).stockQuantity;
  const before = {stock: await stock(), totals: (await ok('/api/register/reports')).totals, calls: providerCalls.length};
  for (const saleId of [original.id, original.receiptNumber]) {
    const job = await ok('/api/printer-routing/print-sale', {saleId});
    assert.equal(job.kickedDrawer, false);
    assert.equal(job.printerName, fixture.routing.receipt80mm);
    const output = Buffer.from(fixture.jobs.at(-1).dataBase64, 'base64').toString('latin1');
    assert.ok(output.includes(original.receiptNumber));
    assert.ok(output.includes('Refunded since sale'));
    assert.ok(output.includes('CARD'));
    assert.deepEqual(await ok(path), original);
  }
  assert.equal(fixture.jobs.length, 2);
  assert.equal(fixture.jobs[0].dataBase64, fixture.jobs[1].dataBase64);
  assert.equal(providerCalls.length, before.calls);
  assert.equal(await stock(), before.stock);
  assert.deepEqual((await ok('/api/register/reports')).totals, before.totals);
}
