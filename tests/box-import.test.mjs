import test from 'node:test';
import assert from 'node:assert/strict';
import {createBoxImport,normalizeBoxImport} from '../lib/box-import.mjs';

const session={id:'box-session-a'},box={weightLb:2,weightOz:3.5,length:12,width:9.25,height:6},payload=()=>({carrier:'dhl',pageUrl:'https://mydhl.express.dhl/us/en/shipment.html?private=SECRET#ignore',packages:[structuredClone(box)]});
test('DHL box captures are numeric, ordered, bounded and contain no URL query or fragment',()=>{
  const normalized=normalizeBoxImport({...payload(),packages:[box,{...box,weightLb:0,weightOz:8}]});assert.equal(normalized.packageCount,2);assert.deepEqual(normalized.packages,[box,{...box,weightLb:0,weightOz:8}]);assert.equal(normalized.pageUrl,'https://mydhl.express.dhl/us/en/shipment.html');assert.ok(!JSON.stringify(normalized).includes('SECRET'));
  assert.equal(normalizeBoxImport({...payload(),packages:Array.from({length:20},()=>box)}).packageCount,20);
});
test('foreign carriers, spoofed URLs, unexpected private/unit fields and malformed measurements fail before capture',()=>{
  for(const change of [{carrier:'ups',pageUrl:'https://www.ups.com/ship'},{pageUrl:'https://mydhl.express.dhl.evil.test/ship'},{pageUrl:'http://mydhl.express.dhl/ship'},{pageUrl:'https://u:pw@mydhl.express.dhl/ship'},{pageUrl:'https://mydhl.express.dhl:444/ship'},{pageUrl:'https://mydhl.express.dhl/login'},{recipient:'PRIVATE'},{weightUnit:'kg'},{packages:[]},{packages:Array.from({length:21},()=>box)},{packages:[null]},{packages:[{...box,weightUnit:'kg'}]},{packages:[{...box,weightLb:'2'}]},{packages:[{...box,weightLb:NaN}]},{packages:[{...box,weightLb:Infinity}]},{packages:[{...box,weightLb:-1}]},{packages:[{...box,weightOz:16}]},{packages:[{...box,weightLb:10000,weightOz:1}]},{packages:[{...box,weightLb:0,weightOz:0}]},{packages:[{...box,length:0}]},{packages:[{...box,length:1001}]},{packages:[{...box,length:0.0000001}]}])assert.throws(()=>normalizeBoxImport({...payload(),...change}));
});
test('one pending import is session-bound, needs no quote, expires after ten minutes and newer reads replace old IDs',()=>{
  let time=1000;const imports=createBoxImport({now:()=>time});assert.deepEqual(imports.get(session),{pending:null});const first=imports.set(session,payload()).pending;assert.match(first.id,/^[a-f0-9]{48}$/);assert.equal(first.createdAt,1000);assert.equal(first.expiresAt,601000);assert.deepEqual(imports.get({id:'other'}),{pending:null});
  const latest=imports.set(session,{...payload(),packages:[{...box,length:14}]}).pending;assert.notEqual(first.id,latest.id);assert.throws(()=>imports.ack(session,{id:first.id,intent:'apply'}),{code:'BOX_IMPORT_CHANGED'});assert.equal(imports.get(session).pending.id,latest.id);
  time=latest.expiresAt;assert.deepEqual(imports.get(session),{pending:null});assert.throws(()=>imports.ack(session,{id:latest.id,intent:'apply'}),{code:'BOX_IMPORT_CHANGED'});
});
test('explicit exact-ID apply or discard consumes once without preparing, pricing or touching a shipment',()=>{
  const imports=createBoxImport();for(const intent of ['apply','discard']){const capture=imports.set(session,payload()).pending;assert.throws(()=>imports.ack(session,{id:capture.id}),{code:'INVALID_BOX_IMPORT_ACK'});assert.throws(()=>imports.ack({id:'other'},{id:capture.id,intent}),{code:'BOX_IMPORT_CHANGED'});assert.equal(imports.get(session).pending.id,capture.id);assert.deepEqual(imports.ack(session,{id:capture.id,intent}),{acknowledged:true,id:capture.id,intent});assert.deepEqual(imports.get(session),{pending:null});assert.throws(()=>imports.ack(session,{id:capture.id,intent}),{code:'BOX_IMPORT_CHANGED'});}
});
