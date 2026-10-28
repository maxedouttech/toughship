import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {easyPostApiFixture,readyPrinter} from './easypost-fixture.mjs';
import {printZpl,createTestLabel} from '../lib/printer.mjs';
const own=value=>({requestId:randomUUID(),...value});
for(const action of ['refund','staff_expiry','restore','hold','driver_dpi'])test(`tracked paid original blocks final ${action} change before spool without buying again`,async t=>{
 let f,sale,spools=0;const printer={listPrinters:async()=>[readyPrinter],createTestLabel,printZpl:(payload,options)=>printZpl(payload,{...options,runner:async({operation})=>{
  if(operation==='list'){
   if(action==='refund'){const refunded=await f.request(`/api/register/sales/${sale.id}/refunds`,own({lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'Synthetic refund during final tracked-label inventory'}));assert.equal(refunded.status,200,JSON.stringify(refunded.body));}
   if(action==='staff_expiry')f.clock.value+=61000;
   if(action==='restore')await f.store.update(s=>{s.maintenanceRestorePending={id:randomUUID()};});
   if(action==='hold')await f.store.update(s=>{s.shippingHold={id:randomUUID(),type:'synthetic_peer_hold'};});
   const dpi=action==='driver_dpi'?300:203;return JSON.stringify([{...readyPrinter,driverName:`ZDesigner ZD421 ZPL ${dpi} dpi`,horizontalResolution:dpi,verticalResolution:dpi}]);
  }
  spools++;return JSON.stringify({success:true,started:true,jobId:321});
 }})};
 f=await easyPostApiFixture(t,{useRealRegister:true,printer});assert.equal((await f.configure()).status,200);
 if(action==='staff_expiry'){const person=(await f.request('/api/staff/people',own({name:'Tracked Counter',role:'counter',active:true,pin:'246810'}))).body;assert.ok(person.id);assert.equal((await f.request('/api/staff/settings',own({expectedRevision:0,enabled:true,autoLockMinutes:1}))).status,200);await f.request('/api/lock',{});assert.equal((await f.request('/api/staff/sign-in',{staffId:person.id,pin:'246810'})).status,200);await f.request('/api/unlock',{pin:'824691'});}
 const job=await f.prepare(),state=(await f.request('/api/register/state')).body;assert.equal((await f.request('/api/register/settings',own({expectedRevision:state.settings.revision,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]))}))).status,200);
 let cart=(await f.request('/api/register/carts',own())).body;cart=(await f.request(`/api/register/carts/${cart.id}/shipping`,own({expectedRevision:cart.revision,shipmentId:job.id,quoteId:job.quoteId}))).body;sale=(await f.request(`/api/register/carts/${cart.id}/pay`,own({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents}))).body;assert.ok(sale.id,JSON.stringify(sale));
 await f.request(`/api/shipments/${job.id}/purchase`,{saleId:sale.id,customerTotalCents:cart.totalCents});const saved=await f.shipmentStore.get(job.id);assert.equal(saved.status,'purchased');assert.equal(saved.labels.length,1);assert.equal(saved.printStatus,'failed');assert.equal(saved.printProgress.boxes[0].status,'failed');assert.equal(spools,0);assert.equal(f.buyCount(),1);
});
