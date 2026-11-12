import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {classifyReturnTracking} from '../dist/return-labels-core.mjs';
import {normalizeCarrierBarcode} from '../dist/carrier-barcode-core.mjs';
import {createOperationsStore} from '../lib/operations.mjs';
import {buildPackageBoard} from '../lib/package-board.mjs';
const TRACK='123456789012',PAYLOAD='1002826010780003801700'+TRACK,UPS='1Z999AA10123456784';
test('only the documented full FedEx FDX1D envelope extracts a tracking number',()=>{
 assert.equal(PAYLOAD.length,34);
 for(const value of [PAYLOAD,']C0'+PAYLOAD+ '\r\n',']C1'+PAYLOAD+'\r']){const result=classifyReturnTracking(value);assert.equal(result.normalized,TRACK);assert.deepEqual(result.candidates,['fedex']);assert.equal(result.barcodeFormat,'fedex-fdx1d');assert.equal(result.valid,undefined);assert.match(result.message,/Compare.*tracking number/);}
 // Official FedEx Web Services guide example and documented field positions.
 assert.equal(classifyReturnTracking('1002826010780003801700794999188861').normalized,'794999188861');
});
test('whitelisted AIM identifiers and scanner line endings preserve normal tracking hints',()=>{
 for(const number of [TRACK,UPS,'9400111899560438600329'])for(const prefix of ['',']C0',']C1'])for(const suffix of ['','\r','\n','\r\n'])assert.equal(classifyReturnTracking(prefix+number+suffix).normalized,number);
 assert.equal(classifyReturnTracking('1z999aa1 0123-456784').normalized,UPS);
 assert.equal(classifyReturnTracking(']C112345678901234567890').ambiguous,true);
});
test('unknown wrappers, malformed full payloads and embedded tracking-looking substrings remain blocked',()=>{
 for(const value of ['1234567890123456789012345678901234','101'+PAYLOAD.slice(3),PAYLOAD.slice(0,20)+'11'+TRACK,PAYLOAD.slice(1),PAYLOAD+'0','X'+PAYLOAD,']Q1'+TRACK,']d2'+TRACK,']C2'+TRACK,']C0]C1'+TRACK,']C101'+ '0'.repeat(14),']C100'+'0'.repeat(18),']C0'+PAYLOAD+'X',PAYLOAD.slice(0,12)+' '+PAYLOAD.slice(12),TRACK+'\t',TRACK+'\r\n\r\n','12345\n6789012',']C0'+TRACK+'\u001d',null,{},'X'.repeat(121)]){const result=classifyReturnTracking(value);assert.equal(result.kind,'unsupported',JSON.stringify(value));assert.equal(result.normalized,'');assert.deepEqual(result.candidates,[]);}
 assert.match(classifyReturnTracking(']Q1'+TRACK).message,/scanner prefix.*Type the tracking number/);
});
test('retailer QR, GS1 product data and structured return data never count as prepaid tracking',()=>{
 for(const value of ['https://returns.amazon.com/qr/private','{"tracking":"'+TRACK+'"}','[)>\u001e06\u001d'+TRACK,'AMAZON-'+TRACK,']C10109506000134352\u001d10LOT',']C10109506000134352'])assert.equal(classifyReturnTracking(value).kind,'unsupported');
 assert.equal(normalizeCarrierBarcode(']Q1'+TRACK).reason,'scanner-prefix');
});
test('the actual custody store normalizes full and human tracking to one return and one retry',async()=>{
 const ops=await createOperationsStore({memory:true}),payload={requestKey:randomUUID(),retailer:'amazon',carrier:'fedex',trackingNumbers:[PAYLOAD],packageCount:1,customerName:'Synthetic scan customer',staff:'Synthetic Alex',returnLabelConfirmed:true};
 const first=await ops.saveReturn(payload),retry=await ops.saveReturn({...payload,trackingNumbers:[']C0'+TRACK+'\r\n']});assert.equal(retry.id,first.id);assert.deepEqual(first.trackingNumbers,[TRACK]);assert.equal(ops.read().intakes.length,1);assert.equal(ops.read().audit.length,1);
 await assert.rejects(ops.saveReturn({...payload,requestKey:randomUUID(),trackingNumbers:[TRACK]}),{code:'DUPLICATE_DROPOFF'});
});
test('saved returns and the package board find the exact box from a full scanner payload',async()=>{
 const ops=await createOperationsStore({memory:true});
 const row=await ops.saveReturn({requestKey:randomUUID(),retailer:'amazon',carrier:'fedex',trackingNumbers:[TRACK],packageCount:1,customerName:'Synthetic scan customer',staff:'Synthetic Alex',returnLabelConfirmed:true});
 const lookups=[query=>ops.list({query,returnsOnly:true,includeClosed:true}).records.map(record=>record.id),query=>buildPackageBoard({query,operations:ops.read()}).records.map(record=>record.sourceId)];
 for(const lookup of lookups){
  for(const query of [PAYLOAD,']C0'+PAYLOAD,']C1'+TRACK,'1234-5678-9012','scan customer'])assert.deepEqual(lookup(query),[row.id],query);
  for(const query of [']Q1'+PAYLOAD,'101'+PAYLOAD.slice(3),'1002826010780003801700123456789019'])assert.deepEqual(lookup(query),[],query);
 }
});
