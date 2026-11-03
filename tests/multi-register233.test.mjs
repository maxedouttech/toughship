import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createMultiRegister233Fixture} from './multi-register233-fixture.mjs';

test('actual paired registers serialize a sold stock count, stale import and moved sale under the completing employee',async t=>{
 const app=await createMultiRegister233Fixture();t.after(()=>app.stop());const {metadata:f,request}=app;
 assert.equal(f.actualTls,true);assert.equal(new Set(f.nodes.map(n=>n.stationId)).size,3);
 for(let i=0;i<3;i++){
  await request(i,'/api/unlock',{pin:f.ownerPin});
  const state=await request(i,'/api/session');assert.equal(state.station.id,f.nodes[i].stationId);assert.equal(state.station.shared,true);assert.equal(state.staff.identityRequired,true);assert.equal(state.staff.current.id,f.people[0].id);
  const printers=await request(i,'/api/printers');assert.equal(printers.printers.length,1);assert.equal(printers.printers[0].name,['Main Zebra','Second Zebra','Extra-3 Zebra'][i]);
  await request(i,'/api/register/till/open',{requestId:randomUUID(),openingCashCents:[10000,5000,2500][i]});
 }
 const csv='item_id,item_name,category,selling_price,barcode,track_stock,stock_quantity,low_stock_at,unit_cost,active,retail_category\r\n'+[f.items[0].id,'Synthetic reviewed box','products','6.00',f.items[0].barcode,'yes','40','2','1.00','yes','Boxes & packing'].join(',')+'\r\n';
 const beforeSearch=app.nodes[0].runtime.changes(0).revision;
 await request(1,'/api/operations/search',{query:'Synthetic',includeClosed:true});await request(2,'/api/mail-services/search',{query:'Synthetic',view:'packages',includeClosed:true});
 const preview=await request(0,'/api/register/inventory/preview',{csv});assert.deepEqual(preview.errors,[]);assert.equal(preview.summary.updated,1);
 assert.equal(app.nodes[0].runtime.changes(0).revision,beforeSearch);
 let saleCart=await request(1,'/api/register/carts',{requestId:randomUUID()});saleCart=await request(1,'/api/register/carts/'+saleCart.id+'/lines',{requestId:randomUUID(),expectedRevision:saleCart.revision,itemId:f.items[0].id});
 const paid=await request(1,'/api/register/carts/'+saleCart.id+'/pay',{requestId:randomUUID(),expectedRevision:saleCart.revision,tenderType:'cash',tenderedCents:1000});assert.equal(paid.totalCents,600);
 await assert.rejects(request(0,'/api/register/inventory/import',{requestId:randomUUID(),previewToken:preview.previewToken,confirmed:true}),e=>e.data?.code==='REGISTER_CATALOG_CHANGED');
 for(let i=0;i<3;i++){const catalog=await request(i,'/api/register/catalog');assert.equal(catalog.items.find(item=>item.id===f.items[0].id).stockQuantity,39);assert.equal(catalog.items.find(item=>item.id===f.items[0].id).name,f.items[0].name);}
 let moved=await request(0,'/api/register/carts',{requestId:randomUUID()});moved=await request(0,'/api/register/carts/'+moved.id+'/lines',{requestId:randomUUID(),expectedRevision:moved.revision,itemId:f.items[1].id});
 await request(2,'/api/staff/lock',{});await assert.rejects(request(2,'/api/register/carts/'+moved.id+'/transfer',{requestId:randomUUID(),expectedRevision:moved.revision}),e=>e.status===401);
 await request(2,'/api/staff/sign-in',{staffId:f.people[2].id,pin:f.people[2].pin});moved=await request(2,'/api/register/carts/'+moved.id+'/transfer',{requestId:randomUUID(),expectedRevision:moved.revision});
 assert.equal(moved.stationId,f.nodes[2].stationId);assert.equal(moved.lines[0].itemId,f.items[1].id);
 await assert.rejects(request(0,'/api/register/carts/'+moved.id+'/pay',{requestId:randomUUID(),expectedRevision:moved.revision,tenderType:'cash',tenderedCents:500}),e=>e.data?.code==='REGISTER_CART_OTHER_STATION');
 const pay={requestId:randomUUID(),expectedRevision:moved.revision,tenderType:'cash',tenderedCents:500},[first,retry]=await Promise.all([request(2,'/api/register/carts/'+moved.id+'/pay',pay),request(2,'/api/register/carts/'+moved.id+'/pay',pay)]);
 assert.equal(first.id,retry.id);assert.equal(first.actor.staffId,f.people[2].id);assert.equal(first.stationId,f.nodes[2].stationId);assert.equal(first.totalCents,249);assert.equal(first.changeCents,251);
 for(let i=0;i<3;i++){assert.equal((await request(i,'/api/register/sales')).sales.length,2);assert.equal((await request(i,'/api/register/till')).current.expectedCashCents,[10000,5600,2749][i]);}
 const status=await app.status();assert.equal(status.unrelatedPreserved,true);assert.equal(status.storePreserved,true);assert.equal(status.network.spools.length,0);assert.deepEqual(status.currentSources,status.startupSources);
});
