import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv,createHash} from 'node:crypto';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createInventoryPurchasingStore} from '../lib/inventory-purchasing-store.mjs';
import {createInventoryPurchasingApi} from '../lib/inventory-purchasing-api.mjs';
import {validateInventoryPurchasingSnapshot,validateInventoryPurchasingLinks,validateInventoryPurchasingLinksReader,purchasingDigest,purchasingWithoutCosts} from '../lib/inventory-purchasing.mjs';
import {createLegacyFinancialReader} from '../lib/financial-reader.mjs';
const request=value=>({requestId:randomUUID(),...value});
const actor={kind:'owner',authenticated:true,name:'ISOLATED OWNER',role:'owner'},supervisor={kind:'staff',authenticated:true,name:'ISOLATED SUPERVISOR',staffId:randomUUID(),role:'supervisor'};
const access=(role='owner')=>({managerUnlocked:role==='owner',counterActor:role==='owner'?actor:supervisor,async counterPermissionCheck(){if(this.expired)throw Object.assign(Error('ISOLATED expired sign-in'),{code:'STAFF_SIGN_IN_REQUIRED'});return this.counterActor;},counterPermissionCheckNow(){if(this.expired)throw Object.assign(Error('ISOLATED expired sign-in'),{code:'STAFF_SIGN_IN_REQUIRED'});return this.counterActor;}});
const security={requireManager(session){if(!session?.managerUnlocked)throw Object.assign(Error('Owner access required.'),{code:'MANAGER_REQUIRED',status:401});},assertMutation(){},rateLimit(){}};
async function fixture(options={}){
  const register=options.register??await createRegisterStore({memory:true}),catalog={id:randomUUID(),name:'ISOLATED 10 × 8 box',category:'packing',unitPriceCents:599,unitCostCents:700,trackStock:true,stockQuantity:2,reorderPoint:5,active:true};
  if(!options.register)await register.saveCatalog(request({expectedRevision:0,items:[catalog]}));
  const storage=options.storage??await createInventoryPurchasingStore({memory:true});let session=access();const store={read:()=>({settings:{},restoreReviewRequired:false})},api=createInventoryPurchasingApi({store,security,getRegisterStore:()=>options.engine??register,purchasingStore:options.wrappedStorage??storage,now:()=>Date.UTC(2026,9,27,12)});
  async function call(route,payload,method=payload===undefined?'GET':'POST'){let status,response;try{await api.handle({method},{writeHead(code){status=code;},end(raw){response=JSON.parse(raw);}},new URL('http://127.0.0.1/api/inventory-purchasing'+route),session,payload);}catch(error){if(error.status)return {status:error.status,error:error.message,code:error.code};throw error;}return {status,...response};}
  return {register,catalog,storage,api,call,get session(){return session;},set session(value){session=value;}};
}
async function orderFixture(options={}){const f=await fixture(options),supplier=await f.call('/suppliers',request({name:'ISOLATED Supplies',active:true}));assert.equal(supplier.status,200);const saved=await f.call('/orders',request({supplierId:supplier.supplier.id,lines:[{itemId:f.catalog.id,quantity:10,unitCostCents:123}],note:'ISOLATED local plan'}));assert.equal(saved.status,200);const approved=await f.call('/orders/'+saved.order.id+'/approve',request({expectedRevision:saved.order.revision,confirmed:true}));assert.equal(approved.status,200,JSON.stringify(approved));return {...f,get session(){return f.session;},set session(value){f.session=value;},supplier:supplier.supplier,order:approved.order};}
const receive=(f,quantity,damagedQuantity=0,extra={})=>request({expectedRevision:f.order.revision,items:[{itemId:f.catalog.id,quantity,damagedQuantity}],countedConfirmed:true,note:'ISOLATED counted delivery',...extra});

test('local supplier → approved order → partial and full counted deliveries updates canonical stock once without changing retail or catalog cost',async()=>{
  const f=await orderFixture(),first=receive(f,4,1),partial=await f.call('/orders/'+f.order.id+'/receive',first);assert.equal(partial.status,200,JSON.stringify(partial));assert.equal(partial.order.status,'partially_received');assert.equal(partial.order.lines[0].remainingQuantity,6);assert.equal(f.register.catalog().items[0].stockQuantity,6);assert.equal(f.register.catalog({manager:true}).items[0].unitCostCents,700);assert.equal(f.register.catalog().items[0].unitPriceCents,599);assert.equal(f.register.catalog().revision,2);assert.equal(partial.receipts[0].proof.totalAcceptedCostCents,492);
  const count=f.register.journal().length;assert.equal((await f.call('/orders/'+f.order.id+'/receive',first)).status,200);assert.equal(f.register.journal().length,count);assert.equal((await f.call('/orders/'+f.order.id+'/receive',{...first,items:[{itemId:f.catalog.id,quantity:5,damagedQuantity:0}]})).code,'PURCHASING_REQUEST_CHANGED');f.order=partial.order;const full=await f.call('/orders/'+f.order.id+'/receive',receive(f,6));assert.equal(full.order.status,'received');assert.equal(f.register.catalog().items[0].stockQuantity,12);assert.equal(Object.keys(f.register.read().inventoryReceipts).length,2);assert.equal(validateInventoryPurchasingLinks({inventoryPurchasing:f.storage.snapshot(),registerState:f.register.read()}),true);await assert.rejects(f.register.update(state=>{Object.values(state.inventoryReceipts)[0].items[0].quantity=3;}),{code:'REGISTER_STORAGE_UNAVAILABLE'});await assert.rejects(f.storage.update(state=>{state.receipts[0].note='rewritten';}),{code:'PURCHASING_STORAGE_UNAVAILABLE'});
});
test('delivery exports separate counts from settled stock and retain the approved supplier', async()=>{
  const f = await orderFixture(), path = '/orders/'+f.order.id;
  const post = f.register.receiveInventory, cancel = f.register.cancelInventoryReceipt;
  const readRows = async()=>{
    const csv = await f.call('/export/receipts');
    assert.equal(csv.status,200);
    // Fixture values have no embedded quotes, commas or line breaks.
    const [header,...rows] = csv.csvText.trim().split('\r\n').map(row=>row.slice(1,-1).split('","'));
    return rows.map(values=>Object.fromEntries(header.map((key,i)=>[key,values[i]])));
  };
  function check(row,status,confirmation,units,accepted,amount) {
    assert.equal(row.Status,status);
    assert.equal(row['Stock confirmation'],confirmation);
    assert.equal(row.Supplier,f.order.approval.supplier.name);
    assert.equal(row['Usable counted'],units);
    assert.equal(row['Usable added'],accepted);
    assert.equal(row['Unit cost cents'],'123');
    assert.equal(row['Accepted cost cents'],amount);
  }

  const interrupted = async()=>{throw Error('ISOLATED interrupted before register write');};
  f.register.receiveInventory = interrupted;
  await assert.rejects(f.call(path+'/receive',receive(f,3,1)),/ISOLATED interrupted/);
  const id = f.storage.snapshot().receipts[0].id;
  check((await readRows())[0],'posting','pending','3','','');
  f.register.cancelInventoryReceipt = interrupted;
  await assert.rejects(f.call('/receipts/'+id+'/cancel',request({reason:'ISOLATED wrong box'})),/ISOLATED interrupted/);
  check((await readRows())[0],'voiding','pending','3','','');

  f.register.cancelInventoryReceipt = cancel;
  f.register.receiveInventory = post;
  const resolved = await f.call('/receipts/'+id+'/recover',{});
  f.order = resolved.order;
  const posted = await f.call(path+'/receive',receive(f,2,1));
  assert.equal(posted.status,200);
  assert.equal((await f.call('/suppliers',request({id:f.supplier.id,expectedRevision:0,name:'Renamed supplier',active:true}))).status,200);
  const [cancelled,added] = await readRows();
  check(cancelled,'cancelled','cancelled','3','0','0');
  check(added,'posted','posted','2','2','246');
  for (const row of [cancelled,added]) {
    const proof = f.register.lookupInventoryReceipt({receiptId:row['Delivery ID']});
    assert.equal(proof.totalAcceptedCostCents,Number(row['Accepted cost cents']));
    assert.equal(row['Damaged not added'],'1');
  }
  assert.equal(f.register.catalog().items[0].stockQuantity,4);
  assert.equal(posted.order.lines[0].receivedQuantity,2);
  assert.ok((await f.call('/export/orders')).csvText.includes('"ISOLATED Supplies"'));
});

test('replacing a draft product leaves the cost unknown until an explicit zero or positive cost is saved',async()=>{
  const f = await fixture(), replacement = {...f.catalog,id:randomUUID(),name:'ISOLATED other product'};
  await f.register.saveCatalog(request({expectedRevision:f.register.catalog().revision,items:[f.catalog,replacement]}));
  const {supplier} = await f.call('/suppliers',request({name:'ISOLATED supplier',active:true}));
  const {order} = await f.call('/orders',request({supplierId:supplier.id,lines:[{itemId:f.catalog.id,quantity:2,unitCostCents:125}]}));
  const path = '/orders/'+order.id;
  const change = (revision,unitCostCents)=>f.call('/orders',request({id:order.id,expectedRevision:revision,supplierId:supplier.id,
    lines:[{itemId:replacement.id,quantity:2,unitCostCents}]}));
  const approve = expectedRevision=>f.call(path+'/approve',request({expectedRevision,confirmed:true}));
  await change(order.revision,null);
  const reopened = (await f.call(path)).order;
  assert.equal(reopened.lines[0].itemId,replacement.id);
  assert.equal(reopened.lines[0].unitCostCents,null);
  assert.equal((await approve(reopened.revision)).code,'PURCHASING_COST_REQUIRED');
  const reviewed = await change(reopened.revision,0);
  assert.equal((await f.call(path)).order.lines[0].unitCostCents,0);
  assert.equal((await approve(reviewed.order.revision)).order.approval.totalCostCents,0);
});

test('unit costs must be explicitly set, quantities counted and approved snapshots cannot be edited or over-received',async()=>{
  const f=await fixture(),s=await f.call('/suppliers',request({name:'ISOLATED supplier'})),draft=await f.call('/orders',request({supplierId:s.supplier.id,lines:[{itemId:f.catalog.id,quantity:3}]}));assert.equal(draft.order.lines[0].unitCostCents,null);assert.equal((await f.call('/orders/'+draft.order.id+'/approve',request({expectedRevision:0,confirmed:true}))).code,'PURCHASING_COST_REQUIRED');assert.equal((await f.call('/orders/'+draft.order.id+'/receive',request({countedConfirmed:true}))).code,'PURCHASING_CHANGED');
  const updated=await f.call('/orders',request({id:draft.order.id,expectedRevision:0,supplierId:s.supplier.id,lines:[{itemId:f.catalog.id,quantity:3,unitCostCents:0}]})),approved=await f.call('/orders/'+draft.order.id+'/approve',request({expectedRevision:updated.order.revision,confirmed:true}));assert.equal(approved.order.approval.totalCostCents,0);assert.equal((await f.call('/orders',request({id:draft.order.id,expectedRevision:approved.order.revision,supplierId:s.supplier.id,lines:[{itemId:f.catalog.id,quantity:1}]}))).code,'PURCHASING_ORDER_LOCKED');assert.equal((await f.call('/orders/'+draft.order.id+'/receive',request({expectedRevision:approved.order.revision,items:[{itemId:f.catalog.id,quantity:3,damagedQuantity:1}],countedConfirmed:true}))).code,'PURCHASING_OVER_RECEIPT');assert.equal(f.register.catalog().items[0].stockQuantity,2);
});
test('damaged-only delivery never adds usable stock or closes the remaining usable quantity',async()=>{
  const f=await orderFixture(),result=await f.call('/orders/'+f.order.id+'/receive',receive(f,0,2));assert.equal(result.status,200);assert.equal(result.order.status,'partially_received');assert.equal(result.order.lines[0].remainingQuantity,10);assert.equal(f.register.catalog().items[0].stockQuantity,2);assert.equal(result.receipts[0].proof.stockAdjustmentIds.length,0);
});
test('supervisor can draft and receive but cannot change or discover owner costs, approve orders or export',async()=>{
  const f=await orderFixture();f.session=access('supervisor');const list=await f.call(''),detail=await f.call('/orders/'+f.order.id);assert.equal(list.owner,false);assert.ok(!JSON.stringify([list,detail]).includes('CostCents'));assert.equal((await f.call('/orders/'+f.order.id+'/approve',request({expectedRevision:f.order.revision,confirmed:true}))).status,401);assert.equal((await f.call('/export/orders')).status,401);assert.equal((await f.call('/suppliers',request({name:'ISOLATED denied'}))).status,401);const receiveResult=await f.call('/orders/'+f.order.id+'/receive',receive(f,2));assert.equal(receiveResult.status,200);assert.ok(!JSON.stringify(receiveResult).includes('CostCents'));assert.equal(f.register.catalog().items[0].stockQuantity,4);
  const draft=await f.call('/orders',request({supplierId:f.supplier.id,lines:[{itemId:f.catalog.id,quantity:1}]}));assert.equal(draft.status,200);assert.equal(f.storage.snapshot().orders.find(row=>row.id===draft.order.id).lines[0].unitCostCents,null);assert.equal((await f.call('/orders',request({supplierId:f.supplier.id,lines:[{itemId:f.catalog.id,quantity:1,unitCostCents:1}]}))).code,'PURCHASING_OWNER_REQUIRED');
});
test('losing the reply after the canonical inventory commit leaves a recoverable delivery and never doubles stock',async()=>{
  const f=await orderFixture(),original=f.register.receiveInventory.bind(f.register);let lost=true;f.register.receiveInventory=async(...args)=>{const result=await original(...args);if(lost){lost=false;throw Error('ISOLATED lost response after durable stock commit');}return result;};const payload=receive(f,4);await assert.rejects(f.call('/orders/'+f.order.id+'/receive',payload),/lost response/);assert.equal(f.register.catalog().items[0].stockQuantity,6);assert.equal(f.storage.snapshot().receipts[0].status,'posting');const detail=await f.call('/orders/'+f.order.id);assert.ok(detail.order.pendingReceiptId);assert.equal(validateInventoryPurchasingLinks({purchasing:f.storage.snapshot(),registerState:f.register.read()}),true);const recovered=await f.call('/receipts/'+payload.requestId+'/recover',{});assert.equal(recovered.order.lines[0].receivedQuantity,4);assert.equal(f.register.catalog().items[0].stockQuantity,6);assert.equal((await f.call('/receipts/'+payload.requestId+'/recover',{})).status,200);assert.equal(Object.values(f.register.read().stockAdjustments).length,1);
});
test('a missing second-store acknowledgement recovers the exact original costs and receipt after a failed protected update',async()=>{
  const f=await orderFixture(),original=f.storage.update.bind(f.storage);let broken=true;f.storage.update=mutator=>original(async state=>{const result=await mutator(state);if(broken&&state.receipts.some(row=>row.status==='posted')){broken=false;throw Error('ISOLATED acknowledgement loss');}return result;});const payload=receive(f,3);await assert.rejects(f.call('/orders/'+f.order.id+'/receive',payload),/acknowledgement loss/);assert.equal(f.storage.snapshot().receipts[0].status,'posting');assert.equal(f.register.catalog().items[0].stockQuantity,5);const recovered=await f.call('/receipts/'+payload.requestId+'/recover',{});assert.equal(recovered.status,200);assert.equal(recovered.receipts[0].items[0].unitCostCents,123);assert.equal(f.register.catalog().items[0].stockQuantity,5);
});
test('cancelling a pending delivery tombstones the canonical intent, so delayed posting can never add its stock',async()=>{
  const f=await orderFixture(),original=f.register.receiveInventory.bind(f.register);f.register.receiveInventory=async()=>{throw Error('ISOLATED inventory unavailable before commit');};const payload=receive(f,3);await assert.rejects(f.call('/orders/'+f.order.id+'/receive',payload));const receipt=f.storage.snapshot().receipts[0];assert.equal((await f.call('/receipts/'+receipt.id+'/cancel',request({reason:'ISOLATED wrong counted box'}))).status,200);assert.equal(f.register.catalog().items[0].stockQuantity,2);const proof=f.register.lookupInventoryReceipt({receiptId:receipt.id});assert.equal(proof.status,'cancelled');assert.equal((await original({...proof,requestId:receipt.id})).status,'cancelled');assert.equal(f.register.catalog().items[0].stockQuantity,2);assert.equal(validateInventoryPurchasingLinks({inventoryPurchasing:f.storage.snapshot(),registerState:f.register.read()}),true);
});
test('pending cancellation after a lost posted response preserves actual stock and reconciles as posted',async()=>{
  const f=await orderFixture(),original=f.register.receiveInventory.bind(f.register);f.register.receiveInventory=async(...args)=>{await original(...args);throw Error('ISOLATED reply loss');};const payload=receive(f,2);await assert.rejects(f.call('/orders/'+f.order.id+'/receive',payload));const result=await f.call('/receipts/'+payload.requestId+'/cancel',request({reason:'ISOLATED review pending delivery'}));assert.equal(result.receipts[0].status,'posted');assert.equal(result.order.lines[0].receivedQuantity,2);assert.equal(f.register.catalog().items[0].stockQuantity,4);const cancelled=await f.call('/orders/'+f.order.id+'/cancel',request({expectedRevision:result.order.revision,reason:'ISOLATED cancel remaining order'}));assert.equal(cancelled.order.status,'cancelled');assert.equal(f.register.catalog().items[0].stockQuantity,4);
});
test('a live pending cancellation racing the original inventory post has one canonical outcome and no duplicate stock',async()=>{
  for(const postFirst of [false,true]){
    const f=await orderFixture(),original=f.register.receiveInventory.bind(f.register);let entered,proceed;const started=new Promise(resolve=>entered=resolve),gate=new Promise(resolve=>proceed=resolve);
    f.register.receiveInventory=async(...args)=>{let proof;if(postFirst)proof=await original(...args);entered();await gate;return postFirst?proof:original(...args);};
    const payload=receive(f,3),posting=f.call('/orders/'+f.order.id+'/receive',payload);await started;const cancelled=await f.call('/receipts/'+payload.requestId+'/cancel',request({reason:'ISOLATED concurrent count cancellation'}));assert.equal(cancelled.status,200);proceed();const result=await posting;assert.equal(result.status,200);assert.equal(f.storage.snapshot().receipts[0].status,postFirst?'posted':'cancelled');assert.equal(f.register.catalog().items[0].stockQuantity,postFirst?5:2);assert.equal(Object.values(f.register.read().stockAdjustments).length,postFirst?1:0);assert.equal(validateInventoryPurchasingLinks({purchasing:f.storage.snapshot(),registerState:f.register.read()}),true);
  }
});
test('concurrent different delivery counts against one order cannot both use the same remaining quantities',async()=>{
  const f=await orderFixture(),a=receive(f,7),b=receive(f,7),results=await Promise.all([f.call('/orders/'+f.order.id+'/receive',a),f.call('/orders/'+f.order.id+'/receive',b)]);assert.equal(results.filter(row=>row.status===200).length,1);assert.equal(results.filter(row=>row.status===409).length,1);assert.equal(f.register.catalog().items[0].stockQuantity,9);assert.equal(f.storage.snapshot().receipts.length,1);
});
test('private canonical receiving performs a final synchronous staff check after its awaited authorization',async()=>{
  const f=await orderFixture(),original=f.register.receiveInventory.bind(f.register);f.register.receiveInventory=async()=>{throw Error('ISOLATED pending count before stock');};const payload=receive(f,1);await assert.rejects(f.call('/orders/'+f.order.id+'/receive',payload));const receipt=f.storage.snapshot().receipts[0],session=access('supervisor');session.counterPermissionCheck=async()=>{session.expired=true;return supervisor;};const binding={requestId:receipt.id,receiptId:receipt.id,orderId:receipt.orderId,supplierId:receipt.supplierId,orderFingerprint:receipt.orderFingerprint,receiptFingerprint:receipt.fingerprint,items:receipt.items};await assert.rejects(original(binding,session),{code:'STAFF_SIGN_IN_REQUIRED'});assert.equal(f.register.catalog().items[0].stockQuantity,2);assert.equal(f.register.lookupInventoryReceipt({receiptId:receipt.id}),null);
});
test('stale catalog editing cannot overwrite a received count, inactive approved items retain their original identity',async()=>{
  const f=await orderFixture(),before=f.register.catalog({manager:true});const current=await f.register.saveCatalog(request({expectedRevision:before.revision,items:before.items.map(row=>({...row,active:false}))}));const stale=f.register.catalog({manager:true}),result=await f.call('/orders/'+f.order.id+'/receive',receive(f,1));assert.equal(result.status,200);assert.equal(f.register.catalog({manager:true}).items[0].stockQuantity,3);await assert.rejects(f.register.saveCatalog(request({expectedRevision:stale.revision,items:stale.items})),{code:'REGISTER_CHANGED'});assert.equal(current.items[0].active,false);
});
test('catalog tracking changes fail closed with a pending receipt instead of adding untracked stock',async()=>{
  const f=await orderFixture(),before=f.register.catalog({manager:true});await f.register.saveCatalog(request({expectedRevision:before.revision,items:before.items.map(row=>({...row,trackStock:false}))}));assert.equal((await f.call('/orders/'+f.order.id+'/receive',receive(f,1))).code,'REGISTER_INVENTORY_ITEM_CHANGED');assert.equal(f.storage.snapshot().receipts[0].status,'posting');assert.equal(f.register.catalog({manager:true}).items[0].stockQuantity,2);
});
test('queued mutations recheck current staff and owner authorization, with no browser actor accepted',async()=>{
  const f=await orderFixture(),original=f.session.counterPermissionCheck;let count=0;f.session.counterPermissionCheck=async function(...args){const actor=await original.apply(this,args);if(++count===2)this.expired=true;return actor;};await assert.rejects(f.call('/orders/'+f.order.id+'/receive',receive(f,2)),{code:'STAFF_SIGN_IN_REQUIRED'});assert.equal(f.storage.snapshot().receipts.length,0);assert.equal(f.register.catalog().items[0].stockQuantity,2);
});
test('cross-file validation rejects missing, altered, orphaned and forged inventory receipts while preserving old empty compatibility',async()=>{
  const f=await orderFixture();await f.call('/orders/'+f.order.id+'/receive',receive(f,1));const state=f.storage.snapshot(),register=f.register.read();for(const change of [s=>s.receipts=[],s=>s.receipts[0].proof.totalAcceptedCostCents++,s=>s.orders[0].lines[0].quantity++]){const changed=structuredClone(state);change(changed);assert.throws(()=>validateInventoryPurchasingLinks({purchasing:changed,registerState:register}));}const orphan=structuredClone(register);delete orphan.inventoryReceipts[Object.keys(orphan.inventoryReceipts)[0]];assert.throws(()=>validateInventoryPurchasingLinks({purchasing:state,registerState:orphan}));assert.equal(purchasingWithoutCosts({unitCostCents:1,nested:{totalCostCents:2,quantity:3}}).nested.quantity,3);
});
test('owner CSV exports contain exact integer costs, explicit local states, and neutralized spreadsheet formula names',async()=>{
  const f=await orderFixture();await f.call('/orders/'+f.order.id+'/receive',receive(f,1));const saved=await f.call('/suppliers',request({id:f.supplier.id,expectedRevision:0,name:'=ISOLATED formula',active:false}));assert.equal(saved.status,200);const csv=await f.call('/export/receipts'),suppliers=await f.call('/export/suppliers');assert.ok(csv.csvText.includes('123'));assert.ok(csv.csvText.includes('posted'));assert.ok(suppliers.csvText.includes("'=ISOLATED formula"));assert.equal((await f.call('/export/orders')).filename,'ShipSimple-orders.csv');
});
test('bounded original-reader link validation preserves purchasing proofs and refuses missing canonical delivery or product',async()=>{
 const f=await orderFixture();await f.call('/orders/'+f.order.id+'/receive',receive(f,1));const purchasing=f.storage.snapshot(),original=f.register.read();assert.equal(validateInventoryPurchasingLinks({purchasing,registerState:original}),true);assert.equal(await validateInventoryPurchasingLinksReader({purchasing,registerReader:await f.register.financialSnapshot()}),true);
 for(const change of [state=>{delete state.inventoryReceipts[Object.keys(state.inventoryReceipts)[0]];},state=>{state.inventoryReceipts[Object.keys(state.inventoryReceipts)[0]].totalAcceptedCostCents++;},state=>{state.catalog.items=[];}]){const state=structuredClone(original);change(state);assert.throws(()=>validateInventoryPurchasingLinks({purchasing,registerState:state}));await assert.rejects(validateInventoryPurchasingLinksReader({purchasing,registerReader:createLegacyFinancialReader({state})}));}
 const missing=structuredClone(purchasing);missing.receipts=[];assert.throws(()=>validateInventoryPurchasingLinks({purchasing:missing,registerState:original}));await assert.rejects(validateInventoryPurchasingLinksReader({purchasing:missing,registerReader:await f.register.financialSnapshot()}));
});

function cipherForTest(){const key=randomBytes(32);return {id:'isolated-purchasing-aes',async encrypt(value){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(value),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(value){const bytes=Buffer.from(value,'base64'),d=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));d.setAuthTag(bytes.subarray(-16));return Buffer.concat([d.update(bytes.subarray(12,-16)),d.final()]).toString();}};}
test('protected two-store disk restart preserves original stock additions and accepts no delivery history rewrite',async t=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'shipsimple-purchasing-'));t.after(()=>rm(directory,{recursive:true,force:true}));const cipher=cipherForTest(),register=await createRegisterStore({directory:path.join(directory,'register'),cipher,restrictPermissions:false}),storage=await createInventoryPurchasingStore({directory:path.join(directory,'purchasing'),cipher,restrictPermissions:false});const f=await fixture({register,storage});f.catalog={id:randomUUID(),name:'ISOLATED disk box',category:'packing',unitPriceCents:999,unitCostCents:888,trackStock:true,stockQuantity:0,reorderPoint:5,active:true};await register.saveCatalog(request({expectedRevision:0,items:[f.catalog]}));const supplier=await f.call('/suppliers',request({name:'ISOLATED disk supplier'})),draft=await f.call('/orders',request({supplierId:supplier.supplier.id,lines:[{itemId:f.catalog.id,quantity:5,unitCostCents:100}]})),approved=await f.call('/orders/'+draft.order.id+'/approve',request({expectedRevision:0,confirmed:true}));f.order=approved.order;const payload=receive(f,3);await f.call('/orders/'+f.order.id+'/receive',payload);const reopened=await createRegisterStore({directory:path.join(directory,'register'),cipher,restrictPermissions:false}),purchase=await createInventoryPurchasingStore({directory:path.join(directory,'purchasing'),cipher,restrictPermissions:false});assert.equal(reopened.catalog().items[0].stockQuantity,3);assert.equal(validateInventoryPurchasingLinks({purchasing:purchase.snapshot(),registerState:reopened.read()}),true);const envelope=await readFile(path.join(directory,'purchasing','state.protected.json'),'utf8');assert.ok(!envelope.includes('ISOLATED disk supplier'));assert.equal(purchase.snapshot().receipts[0].proof.receiptId,payload.requestId);await assert.rejects(purchase.update(state=>{state.audit=[];}),{code:'PURCHASING_STORAGE_UNAVAILABLE'});await writeFile(path.join(directory,'purchasing','state.protected.json'),'corrupt');await assert.rejects(createInventoryPurchasingStore({directory:path.join(directory,'purchasing'),cipher,restrictPermissions:false}),{code:'PURCHASING_STORAGE_UNAVAILABLE'});
});
