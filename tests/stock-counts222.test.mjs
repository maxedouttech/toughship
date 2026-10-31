import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createRegisterStore,replayRegisterEvents} from '../lib/register-store.mjs';
import {validateRegisterState,previewStockAdjustment} from '../lib/register.mjs';
import {createRetailInventory} from '../lib/retail-inventory.mjs';
import {buildRetailReport} from '../lib/retail-reports.mjs';
import {catalogFingerprint,RETAIL_CSV_HEADERS} from '../lib/counter-utilities.mjs';
import {runWithStation,PRIMARY_STATION_ID as A,SECONDARY_STATION_ID as B} from '../lib/station-context.mjs';

const request=patch=>({requestId:randomUUID(),...patch}),rules=Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]));
const product=patch=>({id:randomUUID(),name:'SYNTHETIC stock box',category:'packing',unitPriceCents:200,barcode:'0000012345',active:true,trackStock:true,stockQuantity:10,reorderPoint:1,...patch});
const gate=()=>{let release;return {promise:new Promise(done=>release=done),release:()=>release()};};
const csv=rows=>[RETAIL_CSV_HEADERS.join(','),...rows.map(row=>RETAIL_CSV_HEADERS.map(key=>'"'+String(row[key]??'').replaceAll('"','""')+'"').join(','))].join('\r\n');
function employee(stationId=A,name='SYNTHETIC employee'){
  const person={kind:'staff',staffId:randomUUID(),name,role:'supervisor',authenticated:true},owner={kind:'owner',name:'Owner',authenticated:true};
  return {id:randomUUID(),stationId,stationName:stationId===A?'SYNTHETIC front counter':'SYNTHETIC back counter',sharedStore:false,managerUnlocked:true,person,counterActor:owner,counterPermissionCheckNow:()=>owner,inventoryEmployeeNow(){return this.person;}};
}
async function fixture(options={}){
  let clock=Date.UTC(2099,0,2,16);const now=()=>clock,register=options.register||await createRegisterStore({memory:true,now,...options.registerOptions});
  const item=product(),other=product({name:'SYNTHETIC tape',barcode:'OTHER'});if(!options.register){await register.configure(request({expectedRevision:0,taxRules:rules}));await register.saveCatalog(request({expectedRevision:0,items:[item,other]}));}
  const session=options.session||employee(),security={requireManager(value){if(!value?.managerUnlocked)throw Object.assign(Error('Owner locked'),{name:'SecurityError',status:401,code:'OWNER_LOCKED'});},assertMutation(req){if(req.badCsrf)throw Object.assign(Error('CSRF refused'),{status:403,code:'BAD_CSRF'});},rateLimit(){}};
  const api=createRetailInventory({getRegister:()=>register,security,now});
  const call=async(route,payload,as=session,overrides={})=>runWithStation({stationId:as.stationId,stationName:as.stationName,sharedStore:false,assertCurrent:()=>true},async()=>{let status,headers,raw;await api.handle({method:payload===undefined?'GET':'POST',...overrides},{writeHead(code,h){status=code;headers=h;},end(value){raw=value;}},new URL('/api/register/inventory'+route,'http://127.0.0.1:4311'),as,payload);return {status,body:headers['Content-Type'].includes('json')?JSON.parse(raw):raw};});
  const preview=async(patch={},as=session)=>(await call('/stock/preview',{itemId:item.id,mode:'add',quantity:3,reason:'Counted usable delivery',...patch},as)).body;
  const commit=(review,patch={},as=session)=>call('/stock/commit',request({previewToken:review.previewToken,confirmed:true,...patch}),as);
  return {register,item,other,session,security,api,call,preview,commit,time:()=>clock,advance:ms=>clock+=ms};
}

test('stock preview calculates from canonical counts without changing inventory or taking payment',async()=>{
  const f=await fixture(),before=f.register.read(),review=await f.preview();assert.equal(review.beforeQuantity,10);assert.equal(review.afterQuantity,13);assert.equal(review.quantityChange,3);assert.equal(review.item.barcode,'0000012345');assert.equal(review.reason,'Counted usable delivery');assert.equal('itemFingerprint' in review,false);assert.deepEqual(f.register.read(),before);
});
test('stock adjustment modes validate zero recounts, whole quantities, limits, item tracking and reasons',async()=>{
  const item=product();assert.equal(previewStockAdjustment(item,{mode:'count',quantity:0,reason:'Shelf counted empty'}).afterQuantity,0);
  for(const patch of [{mode:'add',quantity:0},{mode:'remove',quantity:0},{mode:'remove',quantity:11},{mode:'count',quantity:1.5},{mode:'add',quantity:1000000},{mode:'wrong',quantity:2},{mode:'count',quantity:2,reason:''}])assert.throws(()=>previewStockAdjustment(item,{mode:'add',quantity:1,reason:'Synthetic reason',...patch}));
  assert.throws(()=>previewStockAdjustment({...item,trackStock:false},{mode:'count',quantity:3,reason:'Counted'}),{code:'REGISTER_STOCK_ITEM_UNAVAILABLE'});
});
test('committed stock correction has exact before/after, reason, real employee and register and replays once',async()=>{
  const f=await fixture(),review=await f.preview(),payload=request({previewToken:review.previewToken,confirmed:true}),saved=(await f.call('/stock/commit',payload)).body;
  assert.equal(saved.item.stockQuantity,13);assert.equal(saved.adjustment.previousQuantity,10);assert.equal(saved.adjustment.quantity,13);assert.equal(saved.adjustment.delta,3);assert.equal(saved.adjustment.actor.staffId,f.session.person.staffId);assert.equal(saved.adjustment.actor.name,f.session.person.name);assert.equal(saved.adjustment.stationId,A);assert.equal(saved.adjustment.reason,review.reason);assert.equal(saved.catalog.fingerprint,catalogFingerprint(saved.catalog));
  const repeated=(await f.call('/stock/commit',payload)).body;assert.equal(repeated.adjustment.id,saved.adjustment.id);assert.equal(f.register.catalog().items[0].stockQuantity,13);assert.equal(Object.keys(f.register.read().stockAdjustments).length,1);assert.equal(Object.keys(f.register.read().sales).length,0);
  await assert.rejects(f.call('/stock/commit',{...payload,confirmed:false}),{code:'REGISTER_STOCK_REVIEW_REQUIRED'});
});
test('stock review cannot overwrite a sale that changed the same count before confirmation',async()=>{
  const f=await fixture(),review=await f.preview();let cart=await f.register.createCart(request());cart=await f.register.addItem(cart.id,request({expectedRevision:cart.revision,itemId:f.item.id,quantity:1}));await f.register.pay(cart.id,request({expectedRevision:cart.revision,tenderedCents:cart.totalCents}));
  await assert.rejects(f.commit(review),{code:'REGISTER_STOCK_CHANGED'});assert.equal(f.register.catalog().items[0].stockQuantity,9);assert.equal(Object.keys(f.register.read().stockAdjustments).length,1);
});
test('unrelated stock or price edits do not force a stock-count retry but same-item identity changes do',async()=>{
  const f=await fixture(),review=await f.preview(),catalog=f.register.catalog({manager:true});await f.register.saveInventoryItem(request({expectedRevision:catalog.revision,expectedCatalogFingerprint:catalog.fingerprint,item:{id:f.other.id,stockQuantity:8}}));assert.equal((await f.commit(review)).body.item.stockQuantity,13);
  const next=await f.preview(),current=f.register.catalog({manager:true});await f.register.saveInventoryItem(request({expectedRevision:current.revision,expectedCatalogFingerprint:current.fingerprint,item:{id:f.item.id,name:'Changed item name'}}));await assert.rejects(f.commit(next),{code:'REGISTER_STOCK_CHANGED'});
});
test('two registers confirming the same last-stock snapshot cannot apply two removals',async()=>{
  const f=await fixture(),b=employee(B,'SYNTHETIC second employee'),one=await f.preview({mode:'remove',quantity:7,reason:'Damaged boxes removed'}),two=await f.preview({mode:'remove',quantity:7,reason:'Damaged boxes removed'},b),results=await Promise.allSettled([f.commit(one),f.commit(two,{},b)]);
  assert.equal(results.filter(row=>row.status==='fulfilled').length,1);assert.equal(results.find(row=>row.status==='rejected').reason.code,'REGISTER_STOCK_CHANGED');assert.equal(f.register.catalog().items[0].stockQuantity,3);assert.equal(Object.keys(f.register.read().stockAdjustments).length,1);
});
test('stock count is tied to its owner session and expiry and never accepts browser totals',async()=>{
  const f=await fixture(),review=await f.preview();await assert.rejects(f.commit(review,{},employee()),{code:'REGISTER_STOCK_REVIEW_EXPIRED'});await assert.rejects(f.call('/stock/commit',request({previewToken:review.previewToken,confirmed:true,afterQuantity:999})),{code:'REGISTER_STOCK_REVIEW_REQUIRED'});
  f.advance(5*60000+1);await assert.rejects(f.commit(review),{code:'REGISTER_STOCK_REVIEW_EXPIRED'});assert.equal(f.register.catalog().items[0].stockQuantity,10);
});
test('queued owner expiry, review expiry and employee switching refuse stock before its journal commit',async()=>{
  for(const condition of ['owner','expiry','employee']){const f=await fixture(),review=await f.preview(),wait=gate(),entered=gate(),holding=f.register.update(async()=>{entered.release();await wait.promise;});await entered.promise;const operation=f.commit(review);await new Promise(resolve=>setImmediate(resolve));if(condition==='owner')f.session.managerUnlocked=false;else if(condition==='expiry')f.advance(5*60000+1);else f.session.person={...f.session.person,staffId:randomUUID(),name:'SYNTHETIC replacement employee'};wait.release();await holding;await assert.rejects(operation,{code:condition==='owner'?'OWNER_LOCKED':condition==='expiry'?'REGISTER_STOCK_REVIEW_EXPIRED':'STAFF_SIGN_IN_CHANGED'});assert.equal(f.register.catalog().items[0].stockQuantity,10);assert.equal(Object.keys(f.register.read().stockAdjustments).length,0);}
});
test('item creation and direct quantity edits record opening and correction history while price-only edits add none',async()=>{
  const f=await fixture(),newItem=product({barcode:'NEW',stockQuantity:4}),catalog=f.register.catalog({manager:true}),created=(await f.call('/items',request({expectedRevision:catalog.revision,expectedCatalogFingerprint:catalog.fingerprint,item:newItem}))).body;
  let movements=Object.values(f.register.read().stockAdjustments);assert.equal(movements.length,1);assert.equal(movements[0].kind,'opening_stock');assert.equal(movements[0].reason,'Opening stock');assert.equal(movements[0].quantity,4);assert.equal(movements[0].actor.staffId,f.session.person.staffId);
  const edited=(await f.call('/items',request({expectedRevision:created.catalog.revision,expectedCatalogFingerprint:created.catalog.fingerprint,stockReason:'Two boxes were damaged',item:{id:newItem.id,stockQuantity:2}}))).body;movements=Object.values(f.register.read().stockAdjustments);assert.equal(movements.length,2);assert.equal(movements[1].previousQuantity,4);assert.equal(movements[1].quantity,2);assert.equal(movements[1].reason,'Two boxes were damaged');
  await f.call('/items',request({expectedRevision:edited.catalog.revision,expectedCatalogFingerprint:edited.catalog.fingerprint,item:{id:newItem.id,unitPriceCents:500}}));assert.equal(Object.keys(f.register.read().stockAdjustments).length,2);
});
test('CSV imports keep quantity changes and initial stock distinct and replay one reviewed batch once',async()=>{
  const f=await fixture(),preview=(await f.call('/preview',{csv:csv([{item_id:f.item.id,stock_quantity:7},{item_name:'SYNTHETIC new tape',selling_price:'1.25',barcode:'NEW-TAPE',track_stock:'yes',stock_quantity:5}])})).body,payload=request({previewToken:preview.previewToken,confirmed:true,stockReason:'Opening spreadsheet checked against shelf'});
  const saved=(await f.call('/import',payload)).body,moves=Object.values(f.register.read().stockAdjustments);assert.equal(moves.length,2);assert.equal(moves.find(move=>move.itemId===f.item.id).kind,'stock_import');assert.equal(moves.find(move=>move.itemId!==f.item.id).kind,'opening_stock');assert.ok(moves.every(move=>move.actor.staffId===f.session.person.staffId&&move.reason===payload.stockReason));assert.deepEqual((await f.call('/import',payload)).body,saved);assert.equal(Object.keys(f.register.read().stockAdjustments).length,2);
});
test('saved stock request recovery stays idempotent after later sales and a new preview service instance',async()=>{
  const f=await fixture(),review=await f.preview(),payload=request({previewToken:review.previewToken,confirmed:true}),saved=(await f.call('/stock/commit',payload)).body;let cart=await f.register.createCart(request());cart=await f.register.addItem(cart.id,request({expectedRevision:cart.revision,itemId:f.item.id,quantity:1}));await f.register.pay(cart.id,request({expectedRevision:cart.revision,tenderedCents:cart.totalCents}));
  const restarted=await fixture({register:f.register,session:f.session}),again=(await restarted.call('/stock/commit',payload)).body;assert.equal(again.adjustment.id,saved.adjustment.id);assert.equal(again.item.stockQuantity,12);assert.equal(Object.keys(f.register.read().stockAdjustments).length,2);
});
test('new stock movements show employee, register, before/after and safe reason in history and CSV',async()=>{
  const f=await fixture(),b=employee(B,'SYNTHETIC back employee'),review=await f.preview({reason:'=SYNTHETIC reason for count'},b);await f.commit(review,{},b);const filters={kind:'movements',from:'2099-01-02',to:'2099-01-02',itemId:f.item.id,stationId:B},report=buildRetailReport(f.register.read(),filters,{capturedAt:f.time()});
  assert.equal(report.rows.length,1);assert.equal(report.rows[0].previousQuantity,10);assert.equal(report.rows[0].quantity,13);assert.equal(report.rows[0].employeeName,b.person.name);assert.equal(report.rows[0].stationId,B);assert.ok(report.stations.some(station=>station.id===B));const exported=buildRetailReport(f.register.read(),{...filters,format:'csv',captureFingerprint:report.captureFingerprint},{capturedAt:f.time()});assert.ok(exported.csv.includes("'=SYNTHETIC reason for count"));assert.ok(exported.csv.includes('SYNTHETIC back employee'));
});
test('stock review and commit retain owner and CSRF gates without reading submitted private fields',async()=>{
  const f=await fixture(),before=f.register.read();await assert.rejects(f.call('/stock/preview',{itemId:f.item.id,mode:'add',quantity:2,reason:'Counted'},f.session,{badCsrf:true}),{code:'BAD_CSRF'});f.session.managerUnlocked=false;let touched=false;await assert.rejects(f.call('/stock/preview',{get itemId(){touched=true;return f.item.id;}}),{code:'OWNER_LOCKED'});assert.equal(touched,false);assert.deepEqual(f.register.read(),before);
});
test('new audit schema rejects altered arithmetic, missing reason, duplicate batch items and malformed actor while legacy records stay readable',async()=>{
  const f=await fixture(),review=await f.preview();await f.commit(review);const state=f.register.read(),move=Object.values(state.stockAdjustments)[0];assert.doesNotThrow(()=>validateRegisterState(structuredClone(state)));
  for(const change of [value=>value.quantity++,value=>value.reason='',value=>value.actor={kind:'disabled'},value=>value.stationId='invalid',value=>value.reference=randomUUID()]){const bad=structuredClone(state);change(bad.stockAdjustments[move.id]);assert.throws(()=>validateRegisterState(bad),{code:'REGISTER_STORAGE_UNAVAILABLE'});}
  const duplicate=structuredClone(state),id=randomUUID();duplicate.stockAdjustments[id]={...move,id};assert.throws(()=>validateRegisterState(duplicate),{code:'REGISTER_STORAGE_UNAVAILABLE'});
  const legacy=structuredClone(state);legacy.stockAdjustments={};assert.doesNotThrow(()=>validateRegisterState(legacy));assert.equal(replayRegisterEvents(f.register.journal()).state.catalog.items[0].stockQuantity,13);
});

function testCipher(){const key=randomBytes(32);return {id:'stock222-synthetic-aes',async encrypt(value){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(value,'utf8'),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(value){const b=Buffer.from(value,'base64'),d=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));d.setAuthTag(b.subarray(-16));return Buffer.concat([d.update(b.subarray(12,-16)),d.final()]).toString('utf8');}};}
test('owner loss during encrypted stock save leaves original count and journal unchanged, then exact retry saves once after restart',async t=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'shipsimple-stock222-'));t.after(async()=>{const target=path.resolve(directory);assert.equal(path.dirname(target),path.resolve(os.tmpdir()));assert.ok(path.basename(target).startsWith('shipsimple-stock222-'));await rm(target,{recursive:true,force:true});});const base=testCipher();let hold=false,entered=gate(),wait=gate();const cipher={...base,async encrypt(value){if(hold){entered.release();await wait.promise;}return base.encrypt(value);}},register=await createRegisterStore({directory,cipher,restrictPermissions:false}),item=product();await register.saveCatalog(request({expectedRevision:0,items:[item]}));
  const f=await fixture({register}),review=(await f.call('/stock/preview',{itemId:item.id,mode:'remove',quantity:2,reason:'Counted damaged boxes'})).body,payload=request({previewToken:review.previewToken,confirmed:true}),files=await readdir(path.join(directory,'events'));hold=true;const pending=f.call('/stock/commit',payload);await entered.promise;f.session.managerUnlocked=false;wait.release();await assert.rejects(pending,{code:'OWNER_LOCKED'});assert.equal(register.catalog().items[0].stockQuantity,10);assert.deepEqual(await readdir(path.join(directory,'events')),files);
  hold=false;f.session.managerUnlocked=true;const saved=(await f.call('/stock/commit',payload)).body,reopened=await createRegisterStore({directory,cipher,restrictPermissions:false}),fresh=await fixture({register:reopened,session:f.session});assert.equal((await fresh.call('/stock/commit',payload)).body.adjustment.id,saved.adjustment.id);assert.equal(reopened.catalog().items[0].stockQuantity,8);const events=await Promise.all((await readdir(path.join(directory,'events'))).map(async file=>JSON.parse(await cipher.decrypt(JSON.parse(await readFile(path.join(directory,'events',file),'utf8')).ciphertext))));assert.equal(replayRegisterEvents(events).state.catalog.items[0].stockQuantity,8);
});
