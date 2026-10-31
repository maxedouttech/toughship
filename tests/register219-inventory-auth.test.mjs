import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';

const request=extra=>({requestId:randomUUID(),...extra}),deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};};
async function fixture(t){
 let tick=Date.UTC(2099,0,2,16),external=0,devices=0;const now=()=>tick,store=createMemoryStore({managerPinHash:await hashPin('824691')}),security=createSecurity({store,now}),staffStore=await createStaffStore({memory:true}),staff=createStaffService(staffStore,{now,identityRequired:true}),person=await staff.savePerson({managerUnlocked:true},request({name:'Synthetic Inventory Clerk',pin:'246810',role:'counter',active:true}));await staff.configure({managerUnlocked:true},request({expectedRevision:0,enabled:true,autoLockMinutes:30}));
 const register=await createRegisterStore({memory:true,now}),api=createApi({store,security,now,requireStaffIdentity:true,staffStore,registerStore:register,shipmentStore:createMemoryShipmentStore([],{now}),fetchImpl:async()=>{external++;throw Error('Real network forbidden');},printer:{listPrinters:async()=>{devices++;throw Error('Real printer forbidden');},printZpl:async()=>{devices++;throw Error('Real printer forbidden');}}}),server=await createAppServer({store,security,apiHandler:api});server.listen(0,'127.0.0.1');await once(server,'listening');assert.notEqual(server.address().port,4173);assert.notEqual(server.address().port,4174);t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await api.close();assert.equal(external,0);assert.equal(devices,0);});
 const origin='http://127.0.0.1:'+server.address().port;let cookie='',csrf='';const call=async(path,payload)=>{const r=await fetch(origin+path,{method:payload===undefined?'GET':'POST',headers:{...(cookie?{cookie}:{}),...(payload===undefined?{}:{origin,'content-type':'application/json','x-csrf-token':csrf})},...(payload===undefined?{}:{body:JSON.stringify(payload)})});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];const body=await r.json();if(body.csrfToken)csrf=body.csrfToken;return {status:r.status,body};},ok=async(path,payload)=>{const result=await call(path,payload);assert.equal(result.status,200,JSON.stringify({path,...result}));return result.body;};
 await ok('/api/session');assert.equal((await call('/api/register/inventory/barcode',{})).status,401);await ok('/api/staff/sign-in',{staffId:person.id,pin:'246810'});return {store,register,staffStore,person,call,ok,unlock:()=>ok('/api/unlock',{pin:'824691'}),advance:ms=>tick+=ms,catalog:()=>ok('/api/register/catalog?costs=1')};
}
const itemPayload=(catalog,barcode,extra={})=>request({expectedRevision:catalog.revision,expectedCatalogFingerprint:catalog.fingerprint,retailCategoryName:'Greeting cards',item:{id:randomUUID(),name:'Synthetic Inventory Card',category:'products',unitPriceCents:200,barcode,active:true,trackStock:true,stockQuantity:7,reorderPoint:1,...extra}});
const csv='item_id,item_name,category,selling_price,barcode,track_stock,stock_quantity,low_stock_at,unit_cost,active,retail_category\n,Synthetic imported tape,products,3.25,00007123,yes,6,1,,yes,Packing supplies\n';

test('strict named clerk with owner approval can generate a barcode, create and edit an item, create a category and import stock',async t=>{
 const f=await fixture(t);assert.equal((await f.call('/api/register/inventory/barcode',{})).status,401);await f.unlock();const generated=await f.ok('/api/register/inventory/barcode',{});assert.match(generated.barcode,/^SS[A-F0-9]{14}$/);let catalog=await f.catalog();assert.equal(catalog.items.length,0);
 const created=await f.ok('/api/register/inventory/items',itemPayload(catalog,generated.barcode));assert.equal(created.item.stockQuantity,7);assert.equal(created.item.unitPriceCents,200);catalog=created.catalog;
 const edited=await f.ok('/api/register/inventory/items',itemPayload(catalog,generated.barcode,{...created.item,unitPriceCents:250,stockQuantity:9}));assert.equal(edited.item.id,created.item.id);assert.equal(edited.item.unitPriceCents,250);assert.equal(edited.item.stockQuantity,9);
 const categoryId=randomUUID(),categorized=await f.ok('/api/register/inventory/categories',request({expectedRevision:edited.catalog.revision,expectedCatalogFingerprint:edited.catalog.fingerprint,category:{id:categoryId,name:'Packing supplies'}}));assert.equal(categorized.category.id,categoryId);assert.equal(categorized.catalog.items.find(i=>i.id===created.item.id).stockQuantity,9);
 const preview=await f.ok('/api/register/inventory/preview',{csv});assert.equal(preview.summary.added,1);assert.equal((await f.catalog()).items.length,1);const imported=await f.ok('/api/register/inventory/import',request({previewToken:preview.previewToken,confirmed:true}));assert.equal(imported.catalog.items.length,2);assert.equal(imported.catalog.items.find(i=>i.barcode==='00007123').stockQuantity,6);assert.equal(imported.catalog.items.find(i=>i.id===created.item.id).stockQuantity,9);
 const session=await f.ok('/api/session');assert.equal(session.staff.current.id,f.person.id);assert.equal(session.staff.signInRequired,false);assert.equal(f.staffStore.read().shifts.length,0);assert.equal((await f.ok('/api/register/sales')).sales.length,0);
});

test('locked or expired owner approval denies inventory mutations while preserving the employee and entire catalog',async t=>{
 const f=await fixture(t);await f.unlock();const before=structuredClone(f.register.read()),preview=await f.ok('/api/register/inventory/preview',{csv});f.advance(16*60000);
 for(const [path,payload]of [['barcode',{}],['items',itemPayload({revision:0,fingerprint:'0'.repeat(64)},'SYNTHETIC')],['categories',request({expectedRevision:0,expectedCatalogFingerprint:'0'.repeat(64),category:{id:randomUUID(),name:'Blocked'}})],['preview',{csv}],['import',request({previewToken:preview.previewToken,confirmed:true})]]){assert.equal((await f.call('/api/register/inventory/'+path,payload)).status,401,path);assert.deepEqual(f.register.read(),before);}
 assert.equal((await f.ok('/api/session')).staff.current.id,f.person.id);await f.unlock();assert.equal((await f.call('/api/register/inventory/import',request({previewToken:preview.previewToken,confirmed:true}))).body.code,'REGISTER_INVENTORY_PREVIEW_EXPIRED');await f.ok('/api/lock',{});assert.equal((await f.call('/api/register/inventory/barcode',{})).status,401);assert.deepEqual(f.register.read(),before);
});

test('owner lock while a strict inventory save waits in the mutation queue prevents the save without losing the catalog',async t=>{
 const f=await fixture(t);await f.unlock();const catalog=await f.catalog(),before=structuredClone(f.register.read()),gate=deferred(),entered=deferred(),queued=deferred(),original=f.register.saveInventoryItem.bind(f.register);f.register.saveInventoryItem=(payload,access)=>{queued.resolve();return original(payload,access);};
 const blocker=f.register.update(async()=>{entered.resolve();await gate.promise;});await entered.promise;const saving=f.call('/api/register/inventory/items',itemPayload(catalog,'SYNTHETIC-QUEUED'));await queued.promise;await f.ok('/api/lock',{});gate.resolve();await blocker;const result=await saving;assert.equal(result.status,401);assert.deepEqual(f.register.read(),before);assert.equal((await f.ok('/api/session')).staff.current.id,f.person.id);
});
