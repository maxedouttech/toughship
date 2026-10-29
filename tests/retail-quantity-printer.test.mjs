import test from 'node:test';
import assert from 'node:assert/strict';
import {validateZpl,printZpl} from '../lib/printer.mjs';

const encoded=text=>Buffer.from(text,'ascii').toString('base64');
const label=(quantity=1)=>encoded(`^XA^PW406^LL203^FO20,20^FDRETAIL TEST ONLY^FS^PQ${quantity}^XZ`);
const queue={name:'ISOLATED RETAIL TEST - NO DEVICE',driverName:'ZDesigner ZD421-203dpi ZPL',portName:'SYNTHETIC',status:'3'};

test('retail quantity permission accepts only a whole count from1 to100 and never relaxes ordinary one-copy labels',()=>{
  for(const quantity of [1,2,10,100])assert.equal(validateZpl(label(quantity),{retailQuantity:quantity}).toString('base64'),label(quantity));
  for(const quantity of [0,-1,101,1.5,'10',null,NaN,Infinity])assert.throws(()=>validateZpl(label(10),{retailQuantity:quantity}),{code:'INVALID_RETAIL_QUANTITY'});
  assert.throws(()=>validateZpl(label(10)),{code:'MULTIPLE_COPIES_REJECTED'});
  assert.equal(validateZpl(label()).toString('base64'),label());
  assert.equal(validateZpl(encoded('^XA^PQ1,0,1,Y^XZ')).length>0,true);
});

test('retail batches reject mismatch, duplicate formats, serializing, extra copy parameters and printer maintenance before device access',async()=>{
  const texts=['^XA^PQ9^XZ','^XA^PQ10,0,1,Y^XZ','^XA^PQ10^PQ10^XZ','^XA^PQ10^XZ^XA^PQ10^XZ','~DGR:ICON.GRF,1,1,FF\n^XA^PQ10^XZ','^XA^SN0001,1,Y^PQ10^XZ','^XA^SF0001,1^PQ10^XZ','^XA^JUS^PQ10^XZ','^XA^XZ'];
  for(const text of texts){let calls=0;await assert.rejects(printZpl({printerName:queue.name,dataBase64:encoded(text)},{retailQuantity:10,runner:async()=>{calls++;throw Error('No device access');}}));assert.equal(calls,0);}
});

test('an authorized retail batch reaches Windows as one unchanged print job with the original final source check',async()=>{
  const calls=[],dataBase64=label(10),runner=async call=>{calls.push(call);return JSON.stringify(call.operation==='list'?[queue]:{success:true,started:true,jobId:77});};let guards=0;
  const result=await printZpl({printerName:queue.name,dataBase64,documentName:'ISOLATED ten retail stickers'},{runner,retailQuantity:10,expectedDpi:203,assertCurrent(){assert.deepEqual(calls.map(call=>call.operation),['list']);guards++;}});
  assert.equal(result.windowsJobId,77);assert.equal(guards,1);assert.deepEqual(calls.map(call=>call.operation),['list','print']);assert.equal(JSON.parse(calls[1].input).dataBase64,dataBase64);assert.equal(JSON.parse(calls[1].input).printerName,queue.name);
});

test('a retail batch still stops on a changed source and never retries an uncertain partial Windows result',async()=>{
  let spools=0;const runner=async call=>{if(call.operation==='list')return JSON.stringify([queue]);spools++;throw Error('Synthetic lost spool reply');};
  await assert.rejects(printZpl({printerName:queue.name,dataBase64:label(10)},{runner,retailQuantity:10,assertCurrent(){throw Error('Original saved item changed');}}),/Original saved item changed/);assert.equal(spools,0);
  await assert.rejects(printZpl({printerName:queue.name,dataBase64:label(10)},{runner,retailQuantity:10,assertCurrent(){}}),error=>error.needsManualCheck===true);assert.equal(spools,1);
});
