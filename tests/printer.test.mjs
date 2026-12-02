import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {listPrinters, printZpl, createTestLabel, validateZpl, PrintError, MAX_ZPL_BYTES} from '../lib/printer.mjs';

const QUEUE = {name: 'Counter Zebra', driverName: 'ZDesigner ZD421-203dpi ZPL', portName: 'USB001', status: '3'};
const encoded = text => Buffer.from(text, 'ascii').toString('base64');
function runner(result = {success: true, started: true, jobId: 42, errorCode: 0}, printers = [QUEUE]) {
  const calls = [];
  const execute = async value => {calls.push(value); return JSON.stringify(value.operation === 'list' ? printers : result);};
  execute.calls = calls; return execute;
}

test('private final print guard runs after inventory and rejects expired or asynchronous proof before spool entry',async()=>{
  for(const variant of ['throw','async','valid']){const calls=[],execute=async call=>{calls.push(call.operation);return JSON.stringify(call.operation==='list'?[QUEUE]:{success:true,started:true,jobId:77});},guard=()=>{assert.deepEqual(calls,['list']);if(variant==='throw')throw new Error('Saved payment was refunded');if(variant==='async')return Promise.resolve(true);};const request=printZpl({printerName:QUEUE.name,dataBase64:createTestLabel()},{runner:execute,assertCurrent:guard});if(variant==='valid'){assert.equal((await request).windowsJobId,77);assert.deepEqual(calls,['list','print']);}else{await assert.rejects(request);assert.deepEqual(calls,['list']);}}
});
test('trusted expected DPI must match the final installed driver before spool; unspecified DPI preserves existing behavior',async()=>{for(const expectedDpi of [203,300]){const mismatch=runner(undefined,[{...QUEUE,driverName:`ZDesigner ZD421-${expectedDpi===203?300:203}dpi ZPL`}]);await assert.rejects(printZpl({printerName:QUEUE.name,dataBase64:createTestLabel({dpi:expectedDpi})},{runner:mismatch,expectedDpi}),error=>error.code==='PRINTER_DPI_CHANGED'&&error.needsManualCheck===false);assert.deepEqual(mismatch.calls.map(call=>call.operation),['list']);const matching=runner(undefined,[{...QUEUE,driverName:`ZDesigner ZD421-${expectedDpi}dpi ZPL`}]);assert.equal((await printZpl({printerName:QUEUE.name,dataBase64:createTestLabel({dpi:expectedDpi})},{runner:matching,expectedDpi})).status,'queued');}for(const expectedDpi of [0,204,'203',600]){const execute=runner();await assert.rejects(printZpl({printerName:QUEUE.name,dataBase64:createTestLabel()},{runner:execute,expectedDpi}),error=>error.code==='INVALID_DPI'&&error.needsManualCheck===false);assert.equal(execute.calls.length,0);}const legacy=runner(undefined,[{...QUEUE,driverName:'ZDesigner ZD421-300dpi ZPL'}]);assert.equal((await printZpl({printerName:QUEUE.name,dataBase64:createTestLabel()},{runner:legacy})).status,'queued');});

test('installed queue discovery returns bounded metadata and explicitly reported DPI', async () => {
  const execute = runner(null, [QUEUE, {...QUEUE, name: 'Unknown resolution', driverName: 'ZDesigner ZD421 ZPL'}, {...QUEUE, name: 'Conflicting resolution', horizontalResolution: 300}, {name: 'Office', driverName: 'Office laser', portName: 'PORT1', status: '3'}, {name: 'Injected\nname', driverName: 'Zebra'}]);
  const printers = await listPrinters({runner: execute});
  assert.equal(printers.length, 4);
  assert.equal(printers.find(value => value.name === QUEUE.name).dpi, 203);
  assert.equal(printers.find(value => value.name === 'Unknown resolution').dpi, null);
  assert.equal(printers.find(value => value.name === 'Conflicting resolution').dpi, null);
  assert.equal(printers.find(value => value.name === 'Office').isZebra, false);
  assert.equal(execute.calls[0].operation, 'list');
  assert.ok(!execute.calls[0].script.includes('StartDocPrinter'));
});

test('test labels have the selected 4x6 size and unambiguous non-postage wording', () => {
  for (const dpi of [203, 300]) {
    const base64 = createTestLabel({dpi}), text = validateZpl(base64).toString('ascii');
    assert.ok(text.includes(`^PW${4 * dpi}`)); assert.ok(text.includes(`^LL${6 * dpi}`));
    assert.ok(text.includes('TEST ONLY - NOT POSTAGE')); assert.ok(text.includes('^PQ1'));
    assert.equal([...text.matchAll(/\^XA/g)].length, 1);
    assert.equal([...text.matchAll(/\^XZ/g)].length, 1);
  }
  assert.throws(() => createTestLabel({dpi: 600}), error => error.code === 'INVALID_DPI');
});

test('raw printing passes unchanged carrier bytes only through stdin and returns queued status', async () => {
  const execute = runner();
  const dataBase64 = encoded('~DGR:ICON.GRF,1,1,FF\n^XA^JMA^FO10,10^XGR:ICON.GRF^FS^IDR:ICON.GRF^FS^PQ1,0,1,Y^XZ');
  const result = await printZpl({printerName: QUEUE.name, dataBase64, documentName: 'ShipSimple label ABC'}, {runner: execute});
  assert.deepEqual(result, {status: 'queued', windowsJobId: 42});
  assert.equal(execute.calls.length, 2);
  const call = execute.calls[1], payload = JSON.parse(call.input);
  assert.equal(call.operation, 'print'); assert.equal(payload.dataBase64, dataBase64);
  assert.equal(payload.printerName, QUEUE.name);
  assert.ok(call.script.includes('IntPtr')); assert.ok(call.script.includes('OpenPrinterW'));
  assert.ok(call.script.includes('StartDocPrinterW')); assert.ok(call.script.includes('pDatatype="RAW"'));
  assert.ok(!call.script.includes(dataBase64)); assert.ok(!call.script.includes(QUEUE.name));
});

test('printer errors distinguish a failed open from a possibly queued job and never retry', async () => {
  for (const [response, ambiguous] of [[{success: false, started: false, jobId: 0, errorCode: 1801}, false], [{success: false, started: true, jobId: 92, errorCode: 5}, true], [{success: true, jobId: 92}, true]]) {
    const execute = runner(response);
    await assert.rejects(printZpl({printerName: QUEUE.name, dataBase64: createTestLabel({dpi: 203})}, {runner: execute}), error => error instanceof PrintError && error.needsManualCheck === ambiguous);
    assert.equal(execute.calls.filter(call => call.operation === 'print').length, 1);
  }
  let prints = 0;
  const execute = async call => {if (call.operation === 'list') return JSON.stringify([QUEUE]); prints++; throw new Error('sensitive internal helper error');};
  await assert.rejects(printZpl({printerName: QUEUE.name, dataBase64: createTestLabel({dpi: 203})}, {runner: execute}), error => error.needsManualCheck && !error.message.includes('sensitive'));
  assert.equal(prints, 1);
});

test('unsafe, virtual, generic-text, EPL, and unresolved-DPI ZPL queues are rejected before spooling', async () => {
  for (const printers of [
    [],
    [{...QUEUE, driverName: 'Generic / Text Only'}],
    [{...QUEUE, driverName: 'Microsoft Print to PDF', portName: 'PORTPROMPT:'}],
    [{...QUEUE, driverName: 'ZDesigner ZD421 EPL'}],
    [{...QUEUE, driverName: 'ZDesigner ZD421 ZPL'}],
  ]) {
    const execute = runner(null, printers);
    await assert.rejects(printZpl({printerName: QUEUE.name, dataBase64: createTestLabel({dpi: 203})}, {runner: execute}), error => error.code === 'PRINTER_NOT_READY');
    assert.equal(execute.calls.some(call => call.operation === 'print' || call.operation === 'print-gdi'), false);
  }
  const execute = runner();
  await assert.rejects(printZpl({printerName: 'Unknown; arbitrary command', dataBase64: createTestLabel({dpi: 203})}, {runner: execute}), error => error.code === 'PRINTER_NOT_READY');
  assert.equal(execute.calls.length, 1);
});

test('incomplete, oversized, multiple-copy and maintenance payloads fail before spool access', async () => {
  const payloads = [encoded('^XA missing end'), encoded('random ^XA^XZ'), encoded('^XA^PQ2^XZ'), encoded('^XA^JUS^XZ'), encoded('~JR\n^XA^XZ'), encoded('^XA^NC2^XZ'), encoded('~DGE:ICON.GRF,1,1,FF^XA^XZ'), encoded('^XA^DFE:STORED.ZPL^FS^XZ'), encoded('^XA\n! U1 setvar "ip.addr" "1.2.3.4"\n^XZ'), encoded('^XA^JMB^XZ'), '%%%=', encoded('^XA\0^XZ'), Buffer.alloc(MAX_ZPL_BYTES + 1, 65).toString('base64')];
  for (const dataBase64 of payloads) {
    const execute = runner();
    await assert.rejects(printZpl({printerName: QUEUE.name, dataBase64}, {runner: execute}), error => error instanceof PrintError);
    assert.equal(execute.calls.length, 0);
  }
});

test('inventory failures are readable and do not leak internal diagnostics', async () => {
  await assert.rejects(listPrinters({runner: async () => {throw new Error('private diagnostics');}}), error => error.code === 'PRINTER_INVENTORY_FAILED' && !error.message.includes('private'));
  await assert.rejects(listPrinters({runner: async () => JSON.stringify({name: 'not-an-array'})}), error => error.code === 'PRINTER_INVENTORY_FAILED');
});

test('Windows spooler interop compiles without opening a queue or submitting a print job', {skip: process.platform !== 'win32'}, async () => {
  const execute = runner();
  await printZpl({printerName: QUEUE.name, dataBase64: createTestLabel({dpi: 203})}, {runner: execute});
  const source = execute.calls.find(call => call.operation === 'print').script.match(/Add-Type -TypeDefinition @'\r?\n([\s\S]*?)\r?\n'@/)[1];
  const systemDirectory = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0');
  const result = await new Promise((resolve, reject) => {
    const script = "$ErrorActionPreference='Stop'; [Console]::InputEncoding=[Text.Encoding]::UTF8; $source=[Console]::In.ReadToEnd(); Add-Type -TypeDefinition $source; [Console]::Out.Write([Runtime.InteropServices.Marshal]::SizeOf([type][ShipSimpleRawPrinter+DOC_INFO_1]))";
    const child = spawn(path.join(systemDirectory, 'powershell.exe'), ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], {windowsHide: true, env: {...process.env, PSModulePath: path.join(systemDirectory, 'Modules')}, stdio: ['pipe', 'pipe', 'pipe']});
    let output = ''; child.stdout.on('data', value => {output += value;}); child.stderr.resume();
    child.on('error', reject); child.on('close', code => code === 0 ? resolve(output.trim()) : reject(new Error('Windows RAW print interop did not compile.')));
    child.stdin.end(source);
  });
  assert.equal(Number(result), process.arch === 'ia32' ? 12 : 24);
});
