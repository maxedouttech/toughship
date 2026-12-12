import test from 'node:test';
import assert from 'node:assert/strict';
import {createPrinterRoutingApi, buildCashDrawerKickBytes} from '../lib/printer-routing.mjs';

function simulatedPrinter() {
  const jobs = [];
  const printer = {name: 'Synthetic Epson TM-T88VI'};
  const printerRouting = {cashDrawerPin: 1, autoKickDrawerOnCash: true, receipt80mm: printer.name, drawerProtocol: 'escpos'};
  const api = createPrinterRoutingApi({
    store: {read: () => ({printerRouting})},
    security: {requireManager() {}, rateLimit() {}},
    listPrintersImpl: async () => [printer],
    sendRawImpl: async job => {
      jobs.push(Buffer.from(job.dataBase64, 'base64'));
      return {windowsJobId: jobs.length, printerName: printer.name};
    },
    printImageImpl: async () => assert.fail('Unexpected image job'),
    printLabelImpl: async () => assert.fail('Unexpected label job'),
  });
  async function post(path, data) {
    let reply;
    const res = {
      writeHead: status => assert.equal(status, 200),
      end: text => { reply = JSON.parse(text); },
    };
    await api.handle({method: 'POST'}, res, {pathname: '/api/printer-routing/' + path}, {}, data);
    return reply;
  }
  return {post, jobs};
}

test('Explicit standard drawer pin overrides the saved alternate pin without changing defaults', async () => {
  const {post, jobs} = simulatedPrinter();
  for (const [body, pin] of [[{cashDrawerPin: 0}, 0], [{cashDrawerPin: '0'}, 0], [{}, 1]]) {
    const result = await post('kick-drawer', body);
    assert.equal(result.pin, pin);
    assert.deepEqual(jobs.at(-1), buildCashDrawerKickBytes({pin, protocol: 'escpos'}));
  }
  assert.equal(jobs.length, 3);
});

test('A test receipt ignores the cash-sale preference and sends no implicit drawer command', async () => {
  const {post, jobs} = simulatedPrinter();
  for (const body of [{}, {kickDrawer: false}]) {
    await post('test-receipt', {...body, receiptProtocol: 'escpos'});
    for (const pin of [0, 1]) {
      assert.equal(jobs.at(-1).includes(buildCashDrawerKickBytes({pin, protocol: 'escpos'})), false);
    }
  }
  assert.equal(jobs.length, 2);
});
