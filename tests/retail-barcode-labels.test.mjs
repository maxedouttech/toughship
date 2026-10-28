import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createMemoryStore} from '../lib/store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createCounterUtilitiesApi} from '../lib/counter-utilities-api.mjs';

async function fixture({inventory,spool}={}){
  const store=createMemoryStore(),register=await createRegisterStore({memory:true}),item={id:randomUUID(),name:'SYNTHETIC retail tape',category:'products',unitPriceCents:275,barcode:'00012345',trackStock:true,stockQuantity:10,reorderPoint:2,unitCostCents:90,active:true};
  await store.update(data=>{data.shipping={printerName:'ISOLATED label fixture',dpi:203,widthInches:4,heightInches:6,verifiedAt:1};});
  await register.saveCatalog({requestId:randomUUID(),expectedRevision:0,items:[item]});
  const session={id:randomUUID(),managerUnlocked:true},security={assertMutation(){},rateLimit(){},requireManager(value){if(!value.managerUnlocked)throw Object.assign(Error('Owner access ended'),{code:'manager_locked',status:401});}};let queueCount=0,inventoryCount=0;
  const printer={listPrinters:async()=>{inventoryCount++;await inventory?.();return [{name:'ISOLATED label fixture',model:'ZD421',isZebra:true,driverName:'ZDesigner ZD421-203dpi ZPL',dpi:203}];},printZpl:async(payload,options)=>{await spool?.();options.assertCurrent();queueCount++;return {status:'queued',windowsJobId:42};}};
  const api=createCounterUtilitiesApi({store,security,getRegisterStore:()=>register,printer});
  async function call(path,payload){let status,body;await api.handle({method:'POST'}, {writeHead(value){status=value;},end(value){body=JSON.parse(value);}},new URL('/api/counter-utilities'+path,'http://127.0.0.1:4173'),session,payload);return {status,body};}
  async function edit(patch,extra=[]){const catalog=register.catalog({manager:true});await register.saveCatalog({requestId:randomUUID(),expectedRevision:catalog.revision,expectedCatalogFingerprint:catalog.fingerprint,items:[{...catalog.items[0],...patch},...catalog.items.slice(1),...extra]});}
  const label=()=>({presetId:'custom',title:'STORE ITEM',note:item.name,barcode:item.barcode,retailItem:{id:item.id,name:item.name,barcode:item.barcode}});
  return {item,session,register,call,edit,label,queued:()=>queueCount,inventories:()=>inventoryCount};
}
const printInput=preview=>({previewId:preview.body.previewId,requestId:randomUUID(),confirmed:true});

test('retail barcode label previews bind a current saved item without exposing costs; explicit duplicate print requests queue once',async()=>{
  const f=await fixture(),preview=await f.call('/labels/preview',f.label());assert.equal(preview.status,200);assert.equal(preview.body.retailSource,undefined);assert.equal(preview.body.retailItem,undefined);assert.equal(JSON.stringify(preview.body).includes('unitCostCents'),false);assert.equal(f.queued(),0);
  const input=printInput(preview),first=await f.call('/labels/print',input),again=await f.call('/labels/print',input);assert.equal(first.body.status,'queued');assert.deepEqual(again,first);assert.equal(f.queued(),1);
});

test('retail preview refuses wrong source identity, a disabled item or a changed label barcode before any print',async()=>{
  const f=await fixture();for(const change of [{id:randomUUID()},{name:'Wrong name'},{barcode:'OTHER'}]){const input=f.label();input.retailItem={...input.retailItem,...change};assert.equal((await f.call('/labels/preview',input)).body.code,'UTILITY_RETAIL_ITEM_CHANGED');}
  assert.equal((await f.call('/labels/preview',{...f.label(),barcode:'LABEL-OVERRIDE'})).status,400);await f.edit({active:false});assert.equal((await f.call('/labels/preview',f.label())).body.code,'UTILITY_RETAIL_ITEM_CHANGED');assert.equal(f.queued(),0);
});

test('renamed, reassigned or disabled inventory invalidates an existing retail print preview',async()=>{
  for(const patch of [{name:'New current name'},{barcode:'NEW-BARCODE'},{active:false}]){const f=await fixture(),preview=await f.call('/labels/preview',f.label());await f.edit(patch);const result=await f.call('/labels/print',printInput(preview));assert.equal(result.status,409);assert.equal(result.body.code,'UTILITY_RETAIL_ITEM_CHANGED');assert.equal(f.inventories(),0);assert.equal(f.queued(),0);}
});

test('barcode reassignment while printer inventory awaits is caught by the final source guard',async()=>{
  let release,entered;const gate=new Promise(r=>release=r),started=new Promise(r=>entered=r),f=await fixture({inventory:async()=>{entered();await gate;}}),preview=await f.call('/labels/preview',f.label()),printing=f.call('/labels/print',printInput(preview));await started;
  await f.edit({barcode:'REPLACEMENT'},[{...f.item,id:randomUUID(),name:'Different item',barcode:f.item.barcode}]);release();const result=await printing;assert.equal(result.status,409);assert.equal(result.body.code,'UTILITY_RETAIL_ITEM_CHANGED');assert.equal(f.queued(),0);
});

test('the forwarded spool callback refuses a source change after the outer printer checks',async()=>{
  let f;f=await fixture({spool:async()=>f.edit({active:false})});const preview=await f.call('/labels/preview',f.label()),result=await f.call('/labels/print',printInput(preview));assert.equal(result.body.status,'failed');assert.equal(f.queued(),0);assert.equal(result.body.requiresQueueCheck,true);
});

test('retail source owner expiry blocks print while ordinary custom handling labels retain their existing path',async()=>{
  const f=await fixture(),preview=await f.call('/labels/preview',f.label());f.session.managerUnlocked=false;await assert.rejects(f.call('/labels/print',printInput(preview)),{code:'manager_locked'});assert.equal(f.queued(),0);
  const ordinary=await fixture(),custom=await ordinary.call('/labels/preview',{presetId:'fragile'}),result=await ordinary.call('/labels/print',printInput(custom));assert.equal(result.body.status,'queued');assert.equal(ordinary.queued(),1);
});
