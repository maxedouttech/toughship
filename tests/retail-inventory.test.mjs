import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createRetailInventory,assertCatalogOwnerNow,MAX_RETAIL_CSV_BYTES} from '../lib/retail-inventory.mjs';
import {previewCatalogCsv,exportCatalogCsv,catalogCsvTemplate,RETAIL_CSV_HEADERS,catalogFingerprint} from '../lib/counter-utilities.mjs';
import {easyPostApiFixture} from './easypost-fixture.mjs';

const product=(patch={})=>({id:randomUUID(),name:'SYNTHETIC retail box',category:'products',unitPriceCents:450,barcode:'0012345678905',trackStock:true,stockQuantity:20,reorderPoint:3,unitCostCents:150,active:true,...patch});
const csv=rows=>[RETAIL_CSV_HEADERS.join(','),...rows.map(row=>RETAIL_CSV_HEADERS.map(key=>'"'+String(row[key]??'').replaceAll('"','""')+'"').join(','))].join('\r\n');
const preview=(text,catalog)=>previewCatalogCsv(text,catalog,{retail:true,maxBytes:MAX_RETAIL_CSV_BYTES});
const request=payload=>({requestId:randomUUID(),...payload});
const safeGuard={catalogAuthorizationCheckNow(){}};
const exempt=Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]));
async function fixture({getRegister,now=()=>Date.now()}={}){
  const register=await createRegisterStore({memory:true}),session={id:randomUUID(),managerUnlocked:true};
  const security={requireManager(value){if(value?.managerUnlocked!==true)throw Object.assign(Error('Unlock owner settings'),{status:401,code:'manager_locked'});},rateLimit(){},assertMutation(req){if(req.badCSRF)throw Object.assign(Error('CSRF rejected'),{status:403,code:'csrf_rejected'});}};
  const api=createRetailInventory({getRegister:getRegister||(()=>register),security,now});
  async function call(route,payload,options={}){let status,headers,text;const res={writeHead(s,h){status=s;headers=h;},end(value){text=value;}};await api.handle({method:payload===undefined?'GET':'POST',...options},res,new URL('/api/register/inventory'+route,'http://127.0.0.1:4173'),options.session||session,payload);return {status,headers,text,body:headers['Content-Type'].startsWith('application/json')?JSON.parse(text):undefined};}
  return {register,session,security,api,call};
}

test('retail template is blank and readable; new rows use explicit price with sensible optional defaults',()=>{
  assert.equal(catalogCsvTemplate({retail:true}),'\uFEFF'+RETAIL_CSV_HEADERS.join(',')+'\r\n');
  const p=preview(csv([{item_name:'SYNTHETIC tape',selling_price:'2.75',barcode:'TAPE-ONE'}]),{revision:0,items:[]});
  assert.equal(p.errors.length,0);assert.equal(p.addCount,1);assert.deepEqual({...p.items[0],id:undefined},{id:undefined,name:'SYNTHETIC tape',category:'products',unitPriceCents:275,barcode:'TAPE-ONE',trackStock:false,stockQuantity:0,reorderPoint:0,active:true});
  assert.ok(preview(csv([{item_name:'No price'}]),{revision:0,items:[]}).errors.length);
});

test('partial CSV updates preserve omitted stock, cost, barcode, enabled state and untouched items',()=>{
  const a=product({active:false}),b=product({name:'Other product',barcode:'OTHER'}),original={revision:2,items:[a,b]},p=preview(csv([{item_id:a.id,selling_price:'6.25'}]),original);
  assert.equal(p.errors.length,0);assert.equal(p.updateCount,1);assert.deepEqual(p.items[0],{...a,unitPriceCents:625});assert.deepEqual(p.items[1],b);assert.deepEqual(original.items,[a,b]);
  const byBarcode=preview(csv([{barcode:a.barcode,item_name:'Renamed',track_stock:'no',active:'yes'}]),original);assert.equal(byBarcode.items[0].id,a.id);assert.equal(byBarcode.items[0].trackStock,false);assert.equal(byBarcode.items[0].active,true);
});

test('ID and exact barcode are the only matches; ambiguous targets, unknown IDs and duplicate barcodes fail before any save',()=>{
  const a=product(),b=product({barcode:'SECOND'}),catalog={revision:1,items:[a,b]};
  for(const rows of [[{item_id:randomUUID(),item_name:'Unknown ID',selling_price:'1'}],[{item_id:a.id,barcode:b.barcode}],[{item_id:a.id,selling_price:'1'},{barcode:a.barcode,selling_price:'2'}],[{item_name:'A',selling_price:'1',barcode:'DUP'},{item_name:'B',selling_price:'2',barcode:'DUP'}]]){const result=preview(csv(rows),catalog);assert.equal(result.canSave,false);assert.ok(result.errors.length);}
  const named=preview(csv([{item_name:a.name,selling_price:'4.50'}]),catalog);assert.equal(named.addCount,1);assert.equal(named.items.length,3);
});

test('retail export preserves numeric barcodes as text and safely roundtrips literal formula-like names',()=>{
  for(const name of ['=SUM(1,2)','+Office service','-Display stand','@Local name','☃ Box "Large", size']){
    const original=product({name}),catalog={revision:1,items:[original]},text=exportCatalogCsv(catalog,{retail:true}),p=preview(text,catalog);
    assert.ok(text.includes("'0012345678905"));assert.equal(p.errors.length,0);assert.equal(p.unchangedCount,1);assert.deepEqual(p.items[0],original);
  }
  const newEscaped=preview(csv([{item_name:"'=Local literal",selling_price:'1',barcode:"'0000123"}]),{revision:0,items:[]});assert.equal(newEscaped.errors.length,0);assert.equal(newEscaped.items[0].name,'=Local literal');assert.equal(newEscaped.items[0].barcode,'0000123');
});

test('formula input, malformed money, invalid booleans, controls and nonwhole quantities show row errors',()=>{
  const rows=[{item_name:'=HYPERLINK("bad")',selling_price:'1'},{item_name:'Bad cost',selling_price:'1',unit_cost:'=1+1'},{item_name:'Bad price',selling_price:'1.001'},{item_name:'Bad quantity',selling_price:'1',stock_quantity:'1.5'},{item_name:'Bad bool',selling_price:'1',track_stock:'1'},{item_name:'Bad\u0000name',selling_price:'1'},{item_name:'Bad barcode',selling_price:'1',barcode:'A>123'}];
  for(const row of rows){const p=preview(csv([row]),{revision:0,items:[]});assert.ok(p.errors.length);assert.equal(p.errors[0].row,2);assert.equal(p.canSave,false);}
});

test('retail CSV correction messages use the downloaded template column names while legacy labels remain unchanged',()=>{
  const empty={revision:0,items:[]},headers=preview('item_id,item_name,wrong_price\r\n,,',empty).errors[0];
  assert.match(headers.message,new RegExp('headers once each: '+RETAIL_CSV_HEADERS.join(', '),'u'));
  assert.match(headers.message,/Missing:.*selling_price.*low_stock_at.*unit_cost/u);
  for(const [patch,column]of [[{selling_price:'not money'},'selling_price'],[{selling_price:'1',unit_cost:'bad'},'unit_cost'],[{selling_price:'1',low_stock_at:'1.5'},'low_stock_at'],[{selling_price:'1',item_name:''},'item_name'],[{selling_price:'1',item_id:'not-an-id'},'item_id']]){
    const result=preview(csv([{item_name:'SYNTHETIC corrected item',...patch}]),empty);assert.equal(result.errors[0].field,column);
  }
  const legacy=previewCatalogCsv('id,name,wrong_price\r\n,,',empty).errors[0];assert.match(legacy.message,/headers once each: id, name, category, price, barcode, track_stock, stock_quantity, reorder_point, cost, active/u);assert.match(legacy.message,/Missing:.*price.*reorder_point.*cost/u);
});

test('all500 Unicode catalog items export and reimport within the retail bound; excessive rows and bytes fail',()=>{
  const items=Array.from({length:500},(_,i)=>product({name:'箱'.repeat(100),barcode:'0'+String(i).padStart(15,'0')})),catalog={revision:1,items},text=exportCatalogCsv(catalog,{retail:true});assert.ok(Buffer.byteLength(text)>128*1024);assert.ok(Buffer.byteLength(text)<MAX_RETAIL_CSV_BYTES);const p=preview(text,catalog);assert.equal(p.errors.length,0);assert.equal(p.unchangedCount,500);
  assert.ok(preview('x'.repeat(MAX_RETAIL_CSV_BYTES+1),catalog).errors.length);assert.ok(preview(csv(Array.from({length:501},(_,i)=>({item_name:'New '+i,selling_price:'1'}))),catalog).errors.length);
});

test('owner downloads are real spreadsheet-safe CSV attachments; locked users cannot read private costs',async()=>{
  const f=await fixture(),item=product();await f.register.saveCatalog(request({expectedRevision:0,items:[item]}));const template=await f.call('/template'),exported=await f.call('/export');assert.equal(template.status,200);assert.match(template.headers['Content-Disposition'],/attachment/);assert.match(template.text,/item_name/);assert.match(exported.text,/1\.50/);assert.match(exported.text,/'0012345678905/);
  await assert.rejects(f.call('/export',undefined,{session:{managerUnlocked:false}}),{code:'manager_locked'});
});

test('preview changes nothing and explicit import merges once; repeated review is idempotent and other sessions cannot use it',async()=>{
  const f=await fixture(),old=product();await f.register.saveCatalog(request({expectedRevision:0,items:[old]}));const before=f.register.read(),p=await f.call('/preview',{csv:csv([{item_name:'NEW SYNTHETIC',selling_price:'8.25',barcode:'NEW',track_stock:'yes',stock_quantity:'6'}])});assert.equal(p.body.summary.added,1);assert.equal(p.body.rows[0].item.stockQuantity,6);assert.deepEqual(f.register.read(),before);
  await assert.rejects(f.call('/import',request({previewToken:p.body.previewToken,confirmed:false})),{code:'REGISTER_INVENTORY_REVIEW_REQUIRED'});
  await assert.rejects(f.call('/import',request({previewToken:p.body.previewToken,confirmed:true}),{session:{id:'different',managerUnlocked:true}}),{code:'REGISTER_INVENTORY_PREVIEW_EXPIRED'});
  const input=request({previewToken:p.body.previewToken,confirmed:true}),saved=await f.call('/import',input);assert.equal(saved.body.imported,true);assert.equal(saved.body.catalog.items.length,2);assert.deepEqual(saved.body.catalog.items.find(item=>item.id===old.id),old);assert.deepEqual((await f.call('/import',input)).body,saved.body);assert.equal(f.register.catalog({manager:true}).revision,2);
});

test('stock movement with unchanged catalog revision invalidates import and focused item edits',async()=>{
  const f=await fixture(),item=product();await f.register.configure(request({expectedRevision:0,taxRules:exempt}));await f.register.saveCatalog(request({expectedRevision:0,items:[item]}));const original=f.register.catalog({manager:true}),p=await f.call('/preview',{csv:csv([{item_id:item.id,selling_price:'9.00'}])});let cart=await f.register.createCart(request());cart=await f.register.addItem(cart.id,request({expectedRevision:cart.revision,itemId:item.id,quantity:1}));await f.register.pay(cart.id,request({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents}));assert.equal(f.register.catalog({manager:true}).revision,original.revision);
  await assert.rejects(f.call('/import',request({previewToken:p.body.previewToken,confirmed:true})),{code:'REGISTER_CATALOG_CHANGED'});
  await assert.rejects(f.call('/items',request({expectedRevision:original.revision,expectedCatalogFingerprint:original.fingerprint,item:{id:item.id,name:'Stale edit'}})),{code:'REGISTER_CATALOG_CHANGED'});assert.equal(f.register.catalog({manager:true}).items[0].stockQuantity,19);
});

test('focused item edit preserves other products and private fields; cost clear is explicit; barcode conflicts reject',async()=>{
  const f=await fixture(),a=product(),b=product({barcode:'OTHER'});await f.register.saveCatalog(request({expectedRevision:0,items:[a,b]}));let catalog=f.register.catalog({manager:true});const input=request({expectedRevision:catalog.revision,expectedCatalogFingerprint:catalog.fingerprint,item:{id:a.id,name:'Renamed'}}),saved=await f.call('/items',input);assert.deepEqual(saved.body.item,{...a,name:'Renamed'});assert.deepEqual(saved.body.catalog.items.find(item=>item.id===b.id),b);assert.deepEqual((await f.call('/items',input)).body,saved.body);
  catalog=f.register.catalog({manager:true});await assert.rejects(f.call('/items',request({expectedRevision:catalog.revision,expectedCatalogFingerprint:catalog.fingerprint,item:{id:a.id,barcode:b.barcode}})),{code:'REGISTER_INVALID_CATALOG'});
  const cleared=await f.call('/items',request({expectedRevision:catalog.revision,expectedCatalogFingerprint:catalog.fingerprint,item:{id:a.id,barcode:'',unitCostCents:null}}));assert.equal(cleared.body.item.barcode,'');assert.equal(cleared.body.item.unitCostCents,undefined);assert.equal(cleared.body.item.stockQuantity,20);
});

test('new focused items require a selling price and stable ID; generated barcodes assign nothing until explicit save',async()=>{
  const f=await fixture(),before=f.register.read(),id=randomUUID(),generated=await f.call('/barcode',{itemId:id});assert.match(generated.body.barcode,/^SS[A-F0-9]{14}$/);assert.deepEqual(f.register.read(),before);const catalog=f.register.catalog({manager:true});await assert.rejects(f.call('/items',request({expectedRevision:0,expectedCatalogFingerprint:catalog.fingerprint,item:{id,name:'Missing price'}})),{code:'REGISTER_INVALID_AMOUNT'});
  const saved=await f.call('/items',request({expectedRevision:0,expectedCatalogFingerprint:catalog.fingerprint,item:{id,name:'New barcode item',unitPriceCents:99,barcode:generated.body.barcode}}));assert.equal(saved.body.item.barcode,generated.body.barcode);
});

test('queued owner expiry blocks both focused editing and CSV import before canonical writes',async()=>{
  for(const mode of ['item','import']){
    const f=await fixture(),item=product();await f.register.saveCatalog(request({expectedRevision:0,items:[item]}));const catalog=f.register.catalog({manager:true}),p=await f.call('/preview',{csv:csv([{item_id:item.id,selling_price:'6.00'}])});let release,entered;const gate=new Promise(r=>release=r),started=new Promise(r=>entered=r),blocking=f.register.update(async()=>{entered();await gate;});await started;
    const operation=mode==='item'?f.call('/items',request({expectedRevision:catalog.revision,expectedCatalogFingerprint:catalog.fingerprint,item:{id:item.id,name:'Expired write'}})):f.call('/import',request({previewToken:p.body.previewToken,confirmed:true}));
    await new Promise(r=>setImmediate(r));f.session.managerUnlocked=false;release();await blocking;await assert.rejects(operation,{code:'manager_locked'});assert.deepEqual(f.register.catalog({manager:true}).items,[item]);
  }
});

test('asynchronous owner proof is refused and expiry after async register access hides all downloads',async()=>{
  const f=await fixture();assert.throws(()=>assertCatalogOwnerNow(f.security,{managerUnlocked:true,counterPermissionCheckNow:async()=>({kind:'owner',authenticated:true})}),{code:'REGISTER_INVENTORY_ACCESS_REQUIRED'});
  await assert.rejects(f.register.saveCatalog(request({expectedRevision:0,items:[]}),{catalogAuthorizationCheckNow:async()=>true}),{code:'REGISTER_INVENTORY_ACCESS_REQUIRED'});
  const expired=await fixture({getRegister:async()=>{expired.session.managerUnlocked=false;return expired.register;}});await assert.rejects(expired.call('/export'),{code:'manager_locked'});
});

test('an import review that expires while waiting in the canonical save queue cannot write',async()=>{
  let clock=0;const f=await fixture({now:()=>clock}),p=await f.call('/preview',{csv:csv([{item_name:'Too late',selling_price:'1'}])});
  let release,entered;const gate=new Promise(r=>release=r),started=new Promise(r=>entered=r),blocking=f.register.update(async()=>{entered();await gate;});await started;
  const importing=f.call('/import',request({previewToken:p.body.previewToken,confirmed:true}));await new Promise(r=>setImmediate(r));clock=15*60*1000+1;release();await blocking;
  await assert.rejects(importing,{code:'REGISTER_INVENTORY_PREVIEW_EXPIRED'});assert.equal(f.register.catalog({manager:true}).items.length,0);
});

test('new import review expiry and invalid CSV cannot write; an unchanged export does not create a catalog write',async()=>{
  let clock=0;const f=await fixture({now:()=>clock}),item=product();await f.register.saveCatalog(request({expectedRevision:0,items:[item]}));let original=f.register.read();const unchanged=await f.call('/preview',{csv:exportCatalogCsv(f.register.catalog({manager:true}),{retail:true})});assert.equal(unchanged.body.summary.unchanged,1);const saved=await f.call('/import',request({previewToken:unchanged.body.previewToken,confirmed:true}));assert.deepEqual(f.register.read().catalog,original.catalog);assert.deepEqual(f.register.read().stockAdjustments,original.stockAdjustments);assert.equal(saved.body.receipt.summary.unchanged,1);original=f.register.read();
  const invalid=await f.call('/preview',{csv:'wrong,headers\r\n1,2'});assert.ok(invalid.body.errors.length);await assert.rejects(f.call('/import',request({previewToken:invalid.body.previewToken,confirmed:true})),{code:'REGISTER_INVENTORY_IMPORT_INVALID'});
  const p=await f.call('/preview',{csv:csv([{item_name:'Later',selling_price:'1'}])});clock=TTL+1;await assert.rejects(f.call('/import',request({previewToken:p.body.previewToken,confirmed:true})),{code:'REGISTER_INVENTORY_PREVIEW_EXPIRED'});assert.deepEqual(f.register.read(),original);
});
const TTL=15*60*1000;

test('actual main HTTP routes enforce owner access and CSRF for imports and item saves',async t=>{
  const f=await easyPostApiFixture(t,{useRealRegister:true});await f.configure();const response=await f.request('/api/register/inventory/preview',{csv:csv([{item_name:'HTTP SYNTHETIC item',selling_price:'3.25',barcode:'HTTP-ONE'}])});assert.equal(response.status,200);assert.equal(response.body.summary.added,1);
  const payload=request({previewToken:response.body.previewToken,confirmed:true}),csrf=await f.request('/api/register/inventory/import',payload,{headers:{'x-csrf-token':''}});assert.equal(csrf.status,403);const saved=await f.request('/api/register/inventory/import',payload);assert.equal(saved.status,200);assert.equal(saved.body.catalog.items[0].unitPriceCents,325);
  await f.request('/api/lock',{});assert.equal((await f.request('/api/register/inventory/export')).status,401);assert.equal((await f.request('/api/register/inventory/barcode',{})).status,401);assert.equal((await f.request('/api/register/inventory/preview',{csv:''})).status,401);
});
