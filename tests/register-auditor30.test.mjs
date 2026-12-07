import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createRegister,validateRegisterState} from '../lib/register.mjs';
import {readRegisterReport} from '../lib/financial-queries.mjs';
import {runWithStation,stationFromSession,PRIMARY_STATION_ID as A,SECONDARY_STATION_ID as B} from '../lib/station-context.mjs';
const id=()=>randomUUID(),now=()=>Date.UTC(2099,0,2,16);
const station=(stationId,sharedStore=true)=>({stationId,stationName:stationId===A?'Register 1':'Register 2',sharedStore,stationAuthorizationCheckNow:()=>true,counterPermissionCheck:async()=>({kind:'owner',authenticated:true,name:'Synthetic owner'}),counterPermissionCheckNow:()=>({kind:'owner',authenticated:true,name:'Synthetic owner'})});
const at=(s,work)=>runWithStation(stationFromSession(s),work);
async function fixture(){const r=await createRegisterStore({memory:true,now});await r.configure({requestId:id(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(k=>[k,{exempt:true}]))});return r;}
async function sale(r,s,amount){let c=await r.createCart({requestId:id()},s);c=await r.addService(c.id,{requestId:id(),expectedRevision:c.revision,name:'Synthetic cash service',amountCents:amount},s);return r.pay(c.id,{requestId:id(),expectedRevision:c.revision,tenderedCents:amount},s);}

test('standalone legacy cash counts include its earlier unassigned cash but never the other register',async()=>{
 const r=await fixture(),solo=station(A,false);const till=await r.openTill({requestId:id(),openingCashCents:1000},solo);await sale(r,solo,500);await r.moveCash({requestId:id(),shiftId:till.id,direction:'out',amountCents:100,reason:'Synthetic legacy cash removal'},solo);await r.closeTill({requestId:id(),shiftId:till.id,countedCashCents:1400},solo);
 let data=r.read();for(const key of ['carts','sales','refunds','settlements','tillShifts','tillClosures','cashMovements'])for(const record of Object.values(data[key]||{})){delete record.stationId;delete record.stationName;}validateRegisterState(data);const originals=structuredClone(data),engine=createRegister({read:()=>structuredClone(data),update:async work=>{const next=structuredClone(data),result=await work(next);validateRegisterState(next);data=next;return structuredClone(result);}},{now}),b=station(B);
 await engine.openTill({requestId:id(),openingCashCents:1000},b);await sale(engine,b,700);await sale(engine,solo,200);assert.equal(engine.report().totals.expectedCashCents,1300);
 const single=await engine.settle({requestId:id(),from:'2099-01-02',to:'2099-01-02',openingCashCents:1000,countedCashCents:1600,includeUnassigned:true},solo);assert.equal(single.expectedCashCents,1600);assert.equal(single.differenceCents,0);assert.equal(single.totals.cashReceivedCents,700);assert.equal(single.totals.cashOutCents,100);
 const shared=await engine.settle({requestId:id(),openingCashCents:1000,countedCashCents:1200,includeUnassigned:true},station(A));assert.equal(shared.expectedCashCents,1200);assert.equal(shared.totals.cashReceivedCents,200);assert.equal(shared.totals.cashOutCents,0);
 const query = { stationId: 'current', includeUnassigned: true, from: '2099-01-02', to: '2099-01-02' };
 const legacyStore = { read: () => data };
 for (const [session, expectedCashCents] of [[solo, 600], [station(A), 200], [b, 700]]) {
   const report = await readRegisterReport(legacyStore, query, { session });
   assert.equal(report.totals.expectedCashCents, expectedCashCents);
   assert.deepEqual(report, engine.report(query, session));
 }
 for(const key of ['carts','sales','tillShifts','tillClosures','cashMovements'])for(const [recordId,record]of Object.entries(originals[key]))assert.deepEqual(data[key][recordId],record);
});

test('a counted stock delivery can recover on the other authorized register without adding stock twice',async()=>{
 const r=await fixture(),itemId=id();await r.saveCatalog({requestId:id(),expectedRevision:0,items:[{id:itemId,name:'Synthetic delivered box',category:'packing',unitPriceCents:500,trackStock:true,stockQuantity:2,reorderPoint:1,active:true}]});const request={requestId:id(),receiptId:id(),orderId:id(),supplierId:id(),orderFingerprint:'a'.repeat(64),receiptFingerprint:'b'.repeat(64),items:[{itemId,quantity:3,damagedQuantity:1,unitCostCents:100}]},a=station(A),b=station(B),first=await at(b,()=>r.receiveInventory(request,b)),before=r.read();assert.equal(r.catalog().items[0].stockQuantity,5);assert.deepEqual(await at(a,()=>r.receiveInventory(request,a)),first);assert.deepEqual(r.read(),before);assert.equal(Object.keys(before.inventoryReceipts).length,1);assert.equal(first.totalAcceptedCostCents,300);
});

test('disconnecting during a counted delivery leaves its stock and original receipt untouched',async()=>{
 const r=await fixture(),itemId=id();await r.saveCatalog({requestId:id(),expectedRevision:0,items:[{id:itemId,name:'Synthetic disconnected delivery',category:'packing',unitPriceCents:500,trackStock:true,stockQuantity:2,reorderPoint:1,active:true}]});let live=true,entered,release;const waiting=new Promise(resolve=>entered=resolve),gate=new Promise(resolve=>release=resolve),b=station(B);b.stationAuthorizationCheckNow=()=>live;b.counterPermissionCheck=async()=>{entered();await gate;return {kind:'owner',authenticated:true,name:'Synthetic owner'};};const request={requestId:id(),receiptId:id(),orderId:id(),supplierId:id(),orderFingerprint:'a'.repeat(64),receiptFingerprint:'b'.repeat(64),items:[{itemId,quantity:3,damagedQuantity:0,unitCostCents:100}]},before=r.read(),pending=at(b,()=>r.receiveInventory(request,b));await waiting;const refused=assert.rejects(pending,error=>error.code==='STATION_REVOKED');live=false;release();await refused;assert.deepEqual(r.read(),before);
});
