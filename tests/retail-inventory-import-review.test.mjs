import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createRetailInventory,MAX_RETAIL_CSV_BYTES} from '../lib/retail-inventory.mjs';
import {RETAIL_CSV_HEADERS,amendCatalogCsv,catalogCsvSourceRows} from '../lib/counter-utilities.mjs';
import {easyPostApiFixture} from './easypost-fixture.mjs';

const csv=rows=>[RETAIL_CSV_HEADERS.join(','),...rows.map(row=>RETAIL_CSV_HEADERS.map(key=>'"'+String(row[key]??'').replaceAll('"','""')+'"').join(','))].join('\r\n');
const product=(patch={})=>({id:randomUUID(),name:'Synthetic imported supply',category:'products',unitPriceCents:450,barcode:'00010001',trackStock:true,stockQuantity:20,reorderPoint:3,unitCostCents:125,active:true,...patch});
const request=payload=>({requestId:randomUUID(),...payload});
async function fixture({now=Date.now}={}){
 const register=await createRegisterStore({memory:true}),session={id:randomUUID(),managerUnlocked:true},security={requireManager(s){if(!s?.managerUnlocked)throw Object.assign(Error('Owner access ended'),{code:'manager_locked',status:401});},assertMutation(req){if(req.badCSRF)throw Object.assign(Error('CSRF rejected'),{code:'csrf_rejected',status:403});},rateLimit(){}};
 const api=createRetailInventory({getRegister:()=>register,security,now});
 async function call(route,payload,options={}){let status,headers,text;await api.handle({method:payload===undefined?'GET':'POST',...options},{writeHead(s,h){status=s;headers=h;},end(v){text=v;}},new URL('/api/register/inventory'+route,'http://127.0.0.1'),options.session||session,payload);return {status,body:headers['Content-Type'].startsWith('application/json')?JSON.parse(text):text};}
 const preview=async rows=>(await call('/preview',{csv:csv(rows)})).body,amend=async(token,edits=[],removedLines=[])=>(await call('/preview/amend',{previewToken:token,edits,removedLines})).body;
 return {register,session,call,preview,amend};
}

test('uploaded source rows expose editable bad values without saving; corrected new items preserve leading-zero barcodes',async()=>{
 const f=await fixture(),before=f.register.read(),p=await f.preview([{item_name:'Bad price',selling_price:'oops',barcode:'000123'}]);
 assert.equal(p.rows.length,0);assert.equal(p.errors[0].line,2);assert.equal(p.sourceRows[0].fields.selling_price,'oops');assert.equal(p.sourceRows[0].editable,true);assert.deepEqual(f.register.read(),before);
 const edited=await f.amend(p.previewToken,[{line:2,fields:{item_name:'Corrected mug',selling_price:'8.25',barcode:'00007007',track_stock:'yes',stock_quantity:'12',low_stock_at:'2',unit_cost:'3.25',retail_category:'Gifts'}}]);
 assert.equal(edited.errors.length,0);assert.equal(edited.rows[0].item.name,'Corrected mug');assert.equal(edited.rows[0].item.unitPriceCents,825);assert.equal(edited.rows[0].item.barcode,'00007007');assert.equal(edited.rows[0].item.stockQuantity,12);assert.deepEqual(f.register.read(),before);
 const saved=(await f.call('/import',request({previewToken:edited.previewToken,confirmed:true}))).body;assert.equal(saved.catalog.items.length,1);assert.equal(saved.catalog.items[0].barcode,'00007007');assert.equal(saved.catalog.items[0].unitCostCents,325);assert.equal(Object.values(f.register.read().stockAdjustments).length,1);
});

test('editing an existing barcode match pins its original ID rather than adding a second item',async()=>{
 const f=await fixture(),old=product(),other=product({name:'Unrelated',barcode:'OTHER'});await f.register.saveCatalog(request({expectedRevision:0,items:[old,other]}));const before=f.register.read(),p=await f.preview([{barcode:old.barcode,selling_price:'6.00'}]);
 assert.equal(p.sourceRows[0].fields.item_id,old.id);const edited=await f.amend(p.previewToken,[{line:2,fields:{item_name:'Renamed supply',barcode:'00020002',selling_price:'6.50'}}]);assert.equal(edited.rows[0].item.id,old.id);assert.equal(edited.summary.added,0);assert.equal(edited.summary.updated,1);assert.deepEqual(f.register.read(),before);
 const saved=(await f.call('/import',request({previewToken:edited.previewToken,confirmed:true}))).body;assert.equal(saved.catalog.items.length,2);assert.deepEqual(saved.catalog.items.find(i=>i.id===old.id),{...old,name:'Renamed supply',barcode:'00020002',unitPriceCents:650});assert.deepEqual(saved.catalog.items.find(i=>i.id===other.id),other);assert.deepEqual(f.register.read().stockAdjustments,before.stockAdjustments);
});

test('removing upload rows skips additions and updates, keeps saved history, and Undo restores cumulative edits',async()=>{
 const f=await fixture(),old=product();await f.register.saveCatalog(request({expectedRevision:0,items:[old]}));const before=f.register.read(),p=await f.preview([{item_id:old.id,selling_price:'9.00'},{item_name:'New supply',selling_price:'2.50',barcode:'NEW'}]);
 const edited=await f.amend(p.previewToken,[{line:3,fields:{item_name:'Renamed new supply'}}],[2]);assert.equal(edited.summary.removed,1);assert.equal(edited.sourceRows[0].removed,true);assert.equal(edited.rows.length,1);assert.equal(edited.rows[0].line,3);assert.deepEqual(f.register.read(),before);
 const allRemoved=await f.amend(edited.previewToken,[],[2,3]);assert.equal(allRemoved.rows.length,0);assert.equal(allRemoved.errors.length,0);assert.equal(allRemoved.summary.removed,2);const emptyResult=await f.call('/import',request({previewToken:allRemoved.previewToken,confirmed:true}));assert.deepEqual(f.register.read().catalog,before.catalog);assert.deepEqual(f.register.read().stockAdjustments,before.stockAdjustments);assert.equal(emptyResult.body.receipt.summary.removed,2);
 const upload=await f.preview([{item_id:old.id,selling_price:'9.00'},{item_name:'New supply',selling_price:'2.50',barcode:'NEW'}]);const skipped=await f.amend(upload.previewToken,[{line:3,fields:{item_name:'Kept draft name'}}],[2,3]);const restored=await f.amend(skipped.previewToken,[{line:3,fields:{selling_price:'3.75'}}],[2]);assert.equal(restored.rows[0].item.name,'Kept draft name');assert.equal(restored.rows[0].item.unitPriceCents,375);assert.equal(restored.rows[0].line,3);
 const saved=(await f.call('/import',request({previewToken:restored.previewToken,confirmed:true}))).body;assert.deepEqual(saved.catalog.items.find(i=>i.id===old.id),old);assert.equal(saved.catalog.items.find(i=>i.barcode==='NEW').name,'Kept draft name');assert.equal(saved.catalog.items.find(i=>i.id===old.id).active,true);
});

test('amendments rotate review tokens, reject prior review replay and cannot change a committed import',async()=>{
 const f=await fixture(),p=await f.preview([{item_name:'One',selling_price:'1'}]),edited=await f.amend(p.previewToken,[{line:2,fields:{selling_price:'2'}}]);assert.notEqual(edited.previewToken,p.previewToken);
 await assert.rejects(f.amend(p.previewToken),{code:'REGISTER_INVENTORY_PREVIEW_EXPIRED'});await assert.rejects(f.call('/import',request({previewToken:p.previewToken,confirmed:true})),{code:'REGISTER_INVENTORY_PREVIEW_EXPIRED'});
 const input=request({previewToken:edited.previewToken,confirmed:true}),saved=await f.call('/import',input);assert.deepEqual(await f.call('/import',input),saved);assert.equal(f.register.catalog({manager:true}).revision,1);await assert.rejects(f.amend(edited.previewToken),{code:'REGISTER_INVENTORY_ALREADY_IMPORTED'});assert.equal(f.register.catalog({manager:true}).items.length,1);
});

test('invalid amendments fail closed without changing the pending review or canonical inventory',async()=>{
 const f=await fixture(),p=await f.preview([{item_name:'One',selling_price:'1'}]),before=f.register.read();
 for(const payload of [
  {edits:'wrong',removedLines:[]},{edits:[],removedLines:'wrong'},{edits:[{line:99,fields:{item_name:'Wrong'}}],removedLines:[]},{edits:[{line:2,fields:{item_id:randomUUID()}}],removedLines:[]},{edits:[{line:2,fields:{unitPriceCents:1}}],removedLines:[]},{edits:[{line:2,fields:{selling_price:2}}],removedLines:[]},{edits:[{line:2,fields:{item_name:'x'.repeat(1001)}}],removedLines:[]},{edits:[{line:2,fields:{}}],removedLines:[]},{edits:[{line:2,fields:{item_name:'A'}},{line:2,fields:{item_name:'B'}}],removedLines:[]},{edits:[],removedLines:[2,2]},{edits:[],removedLines:[3]},{edits:[],removedLines:[2],confirmed:true},{edits:Array(501).fill({line:2,fields:{item_name:'A'}}),removedLines:[]}
 ])await assert.rejects(f.call('/preview/amend',{previewToken:p.previewToken,...payload}));
 assert.deepEqual(f.register.read(),before);const valid=await f.amend(p.previewToken,[{line:2,fields:{item_name:'Valid after failed attempts'}}]);assert.equal(valid.rows[0].item.name,'Valid after failed attempts');
});

test('ordinary parser still rejects formula names, duplicate barcodes, invalid quantities and changed existing targets',async()=>{
 const f=await fixture(),old=product(),other=product({barcode:'OTHER'});await f.register.saveCatalog(request({expectedRevision:0,items:[old,other]}));
 for(const fields of [{item_name:'=SUM(1,2)'},{selling_price:'4.123'},{stock_quantity:'1.5'},{track_stock:'maybe'},{category:'postage'},{barcode:'OTHER'}]){const p=await f.preview([{barcode:old.barcode,selling_price:'5'}]),edited=await f.amend(p.previewToken,[{line:2,fields}]);assert.ok(edited.errors.length);await assert.rejects(f.call('/import',request({previewToken:edited.previewToken,confirmed:true})),{code:'REGISTER_INVENTORY_IMPORT_INVALID'});}
 const p=await f.preview([{item_name:'A',selling_price:'1',barcode:'NEW-A'},{item_name:'B',selling_price:'2',barcode:'NEW-B'}]),duplicate=await f.amend(p.previewToken,[{line:3,fields:{barcode:'NEW-A'}}]);assert.ok(duplicate.errors.some(e=>e.line===3&&/barcode/i.test(e.message)));assert.equal(f.register.catalog({manager:true}).items.length,2);
});

test('original physical CSV line numbers remain stable when another row is skipped or a bad value is corrected',async()=>{
 const f=await fixture(),p=await f.preview([{item_name:'First',selling_price:'1'},{item_name:'Bad price',selling_price:'bad'},{item_name:'Last',selling_price:'3'}]);const edited=await f.amend(p.previewToken,[],[2]);assert.equal(edited.errors[0].line,3);assert.equal(edited.rows[0].line,4);const fixed=await f.amend(edited.previewToken,[{line:3,fields:{selling_price:'2'}}],[2]);assert.deepEqual(fixed.rows.map(r=>r.line),[3,4]);assert.equal(fixed.errors.length,0);
});

test('bad headers and wrong column counts need a corrected file; a malformed row may be skipped safely',async()=>{
 const f=await fixture(),bad=(await f.call('/preview',{csv:'wrong,headings\r\nA,B'})).body;assert.deepEqual(bad.sourceRows,[]);await assert.rejects(f.amend(bad.previewToken),{code:'CATALOG_CSV_REVIEW_SOURCE'});
 const text=RETAIL_CSV_HEADERS.join(',')+'\r\n'+',Broken,products,1\r\n'+',Good,products,2,GOOD,no,0,0,,yes,\r\n',p=(await f.call('/preview',{csv:text})).body;assert.equal(p.sourceRows[0].editable,false);await assert.rejects(f.amend(p.previewToken,[{line:2,fields:{item_name:'Still broken'}}]),{code:'CATALOG_CSV_REVIEW_COLUMNS'});const fixed=await f.amend(p.previewToken,[],[2]);assert.equal(fixed.errors.length,0);assert.equal(fixed.rows[0].item.name,'Good');assert.equal(fixed.rows[0].line,3);
});

test('review mutations enforce session, expiry, CSRF and live owner access before returning private source rows',async()=>{
 let time=0;const f=await fixture({now:()=>time}),p=await f.preview([{item_name:'One',selling_price:'1',unit_cost:'0.25'}]),payload={previewToken:p.previewToken,edits:[],removedLines:[]};
 await assert.rejects(f.call('/preview/amend',payload,{session:{id:randomUUID(),managerUnlocked:true}}),{code:'REGISTER_INVENTORY_PREVIEW_EXPIRED'});await assert.rejects(f.call('/preview/amend',payload,{badCSRF:true}),{code:'csrf_rejected'});f.session.managerUnlocked=false;await assert.rejects(f.call('/preview/amend',payload),{code:'manager_locked'});f.session.managerUnlocked=true;time=15*60*1000+1;await assert.rejects(f.call('/preview/amend',payload),{code:'REGISTER_INVENTORY_PREVIEW_EXPIRED'});assert.equal(f.register.catalog({manager:true}).items.length,0);
});

test('another register sale invalidates amendments and the edited import even if the catalog revision is unchanged',async()=>{
 const f=await fixture(),old=product();await f.register.configure(request({expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(k=>[k,{exempt:true}]))}));await f.register.saveCatalog(request({expectedRevision:0,items:[old]}));const p=await f.preview([{item_id:old.id,selling_price:'9'}]),edited=await f.amend(p.previewToken,[{line:2,fields:{item_name:'Edited before sale'}}]);let cart=await f.register.createCart(request());cart=await f.register.addItem(cart.id,request({expectedRevision:cart.revision,itemId:old.id,quantity:1}));await f.register.pay(cart.id,request({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents}));assert.equal(f.register.catalog({manager:true}).revision,1);await assert.rejects(f.amend(edited.previewToken),{code:'REGISTER_CATALOG_CHANGED'});await assert.rejects(f.call('/import',request({previewToken:edited.previewToken,confirmed:true})),{code:'REGISTER_CATALOG_CHANGED'});assert.equal(f.register.catalog({manager:true}).items[0].stockQuantity,19);assert.equal(f.register.catalog({manager:true}).items[0].name,old.name);
});

test('an import being queued cannot be amended or duplicated, and its one stock audit is retained',async()=>{
 const f=await fixture(),p=await f.preview([{item_name:'Queued stock',selling_price:'1',track_stock:'yes',stock_quantity:'7'}]);let release,entered;const gate=new Promise(r=>release=r),started=new Promise(r=>entered=r),blocking=f.register.update(async()=>{entered();await gate;});await started;
 const payload=request({previewToken:p.previewToken,confirmed:true}),saving=f.call('/import',payload);await new Promise(r=>setImmediate(r));await assert.rejects(f.amend(p.previewToken,[{line:2,fields:{stock_quantity:'9'}}]),{code:'REGISTER_INVENTORY_IMPORT_BUSY'});await assert.rejects(f.call('/import',payload),{code:'REGISTER_INVENTORY_IMPORT_BUSY'});release();await blocking;const saved=await saving;assert.equal(saved.body.catalog.items[0].stockQuantity,7);assert.equal(Object.values(f.register.read().stockAdjustments).length,1);assert.deepEqual((await f.call('/import',payload)).body,saved.body);assert.equal(Object.values(f.register.read().stockAdjustments).length,1);
});

test('owner loss or expiry while a reviewed import waits in the write queue still prevents every canonical change',async()=>{
 for(const mode of ['owner','expiry']){let clock=0;const f=await fixture({now:()=>clock}),p=await f.preview([{item_name:'Queued no-write',selling_price:'1'}]),edited=await f.amend(p.previewToken,[{line:2,fields:{selling_price:'2'}}]),before=f.register.read();let release,entered;const gate=new Promise(r=>release=r),started=new Promise(r=>entered=r),blocking=f.register.update(async()=>{entered();await gate;});await started;const pending=f.call('/import',request({previewToken:edited.previewToken,confirmed:true}));await new Promise(r=>setImmediate(r));if(mode==='owner')f.session.managerUnlocked=false;else clock=15*60*1000+1;release();await blocking;await assert.rejects(pending,{code:mode==='owner'?'manager_locked':'REGISTER_INVENTORY_PREVIEW_EXPIRED'});assert.deepEqual(f.register.read(),before);}
});

test('source editing accepts quoted commas and literal quotes while keeping template and byte bounds',()=>{
 const source=csv([{item_name:'Box, "Small"',selling_price:'1',barcode:'0001'}]),catalog={revision:0,items:[]},rows=catalogCsvSourceRows(source,catalog,{maxBytes:MAX_RETAIL_CSV_BYTES});assert.equal(rows[0].fields.item_name,'Box, "Small"');const edited=amendCatalogCsv(source,catalog,{edits:[{line:2,fields:{item_name:'New, "Small"'}}],removedLines:[],maxBytes:MAX_RETAIL_CSV_BYTES});assert.equal(catalogCsvSourceRows(edited.csv,catalog,{maxBytes:MAX_RETAIL_CSV_BYTES})[0].fields.item_name,'New, "Small"');assert.throws(()=>amendCatalogCsv(source,catalog,{maxBytes:5}),{code:'CATALOG_CSV_TOO_LARGE'});
});

test('actual HTTP amendment route requires CSRF and owner access, and commits only after a fresh review',async t=>{
 const f=await easyPostApiFixture(t,{useRealRegister:true});await f.configure();const p=await f.request('/api/register/inventory/preview',{csv:csv([{item_name:'HTTP wrong',selling_price:'bad',barcode:'000222'}])}),payload={previewToken:p.body.previewToken,edits:[{line:2,fields:{item_name:'HTTP corrected',selling_price:'4.25'}}],removedLines:[]};assert.equal((await f.request('/api/register/inventory/preview/amend',payload,{headers:{'x-csrf-token':''}})).status,403);const edited=await f.request('/api/register/inventory/preview/amend',payload);assert.equal(edited.status,200);assert.equal(edited.body.rows[0].item.unitPriceCents,425);const saved=await f.request('/api/register/inventory/import',request({previewToken:edited.body.previewToken,confirmed:true}));assert.equal(saved.status,200);assert.equal(saved.body.catalog.items[0].name,'HTTP corrected');assert.equal(saved.body.catalog.items[0].barcode,'000222');await f.request('/api/lock',{});assert.equal((await f.request('/api/register/inventory/preview/amend',{...payload,previewToken:edited.body.previewToken})).status,401);
});

test('a full500-row review larger than64KiB can be edited through real HTTP without saving any catalog or stock',async t=>{
 const f=await easyPostApiFixture(t,{useRealRegister:true}),before=await f.request('/api/register/catalog?costs=1');
 const rows=Array.from({length:500},(_,index)=>({item_name:'Synthetic product '+index+' '+'x'.repeat(70),selling_price:'4.50',barcode:'000'+String(index).padStart(6,'0'),track_stock:'no',stock_quantity:'0',low_stock_at:'0',unit_cost:'1.25',active:'yes'}));
 const uploaded=await f.request('/api/register/inventory/preview',{csv:csv(rows)});assert.equal(uploaded.status,200);assert.equal(uploaded.body.sourceRows.length,500);assert.equal(uploaded.body.errors.length,0);
 const payload={previewToken:uploaded.body.previewToken,edits:rows.map((row,index)=>({line:index+2,fields:{item_name:'Revised product '+index+' '+'y'.repeat(70),selling_price:'5.25',barcode:row.barcode,track_stock:'yes',stock_quantity:String(index%25),low_stock_at:'2',unit_cost:'1.50',active:'yes',category:'products',retail_category:''}})),removedLines:[]},bytes=Buffer.byteLength(JSON.stringify(payload));
 assert.ok(bytes>64*1024&&bytes<1024*1024,'The actual valid edit request must cross the ordinary64KiB limit');
 const edited=await f.request('/api/register/inventory/preview/amend',payload);assert.equal(edited.status,200);assert.equal(edited.body.rows.length,500);assert.equal(edited.body.errors.length,0);assert.equal(edited.body.rows[0].item.name,payload.edits[0].fields.item_name);assert.equal(edited.body.rows[499].item.barcode,'000000499');assert.equal(edited.body.rows[499].item.stockQuantity,24);assert.equal(edited.body.rows[499].item.unitPriceCents,525);
 const after=await f.request('/api/register/catalog?costs=1');assert.deepEqual(after.body,before.body,'Previewing all500 stock edits must leave the canonical catalog and revision untouched');assert.equal(after.body.items.length,0);
});
