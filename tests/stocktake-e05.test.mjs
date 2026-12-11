import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createRegisterStore,replayRegisterEvents} from '../lib/register-store.mjs';
import {initialRegisterState,validateRegisterState} from '../lib/register.mjs';
import {registerHistoryDigest} from '../lib/register-history.mjs';
import {createStocktakeStore} from '../lib/stocktake-store.mjs';
import {createStocktakeApi,stocktakeRequestAccess} from '../lib/stocktake-api.mjs';
import {createStore} from '../lib/store.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {stocktakeHash,stocktakePostContent,validateStocktakeState,validateStocktakeLinks,validateStocktakeLinksReader} from '../lib/stocktake-format.mjs';
import {createLegacyFinancialReader} from '../lib/financial-reader.mjs';
import {isPortableBusinessRecord,checkPortableBusinessEnvelope,createBackupService,applyPendingRestore} from '../lib/backups.mjs';
import {staffPermission} from '../lib/staff-permissions.mjs';
import {isReadOnlyBusinessRequest,storeNetworkChangeDomains,continuityRequestEffects} from '../lib/business-route-effects.mjs';

test('a recount or autosave cannot replace the unfinished editor of another product', async()=>{
 const f = await fixture({items:2}), [a,b] = f.register.catalog().items;
 let session = await f.count(await f.start(false),a,3);
 const path = '/'+session.id;
 const editor = async(item,quantityText)=>({
  itemId:item.id,quantityText,stockFingerprint:(await f.call(path+'/item/'+item.id)).stockFingerprint
 });
 const saveEditor = editor=>f.call('/editor',request({...f.input(session),editor}));
 const unfinished = await editor(b,'7');
 session = await saveEditor(unfinished);
 const denied = {code:'STOCKTAKE_EDITOR_UNSAVED'};
 await assert.rejects(f.count(session,a,4),denied);
 await assert.rejects(saveEditor(await editor(a,'4')),denied);
 await assert.rejects(f.call('/post',request({...f.input(session),confirmed:true})),denied);
 const reopened = await f.call(path);
 assert.deepEqual(reopened.editor,unfinished);
 assert.equal(reopened.revision,session.revision);
 assert.equal(reopened.rows[0].quantity,3);
 assert.equal((await f.call(path+'/review')).canPost,false);
 session = await saveEditor(await editor(b,'0'));
 await assert.rejects(f.count(session,a,4),denied);
 session = await f.count(session,b,0);
 assert.equal(session.editor,null);
 session = await f.count(session,a,4);
 assert.deepEqual(session.rows.map(row=>row.quantity),[4,0]);
 session = await saveEditor(unfinished);
 session = await saveEditor(null);
 session = await f.count(session,a,5);
 assert.equal((await f.call(path+'/review')).canPost,true);
 assert.deepEqual(f.register.catalog().items.map(row=>row.stockQuantity),[10,10]);
});

const request=extra=>({requestId:randomUUID(),...extra});
const cipher=()=>{const key=randomBytes(32);return {id:'synthetic-stocktake-e05-aes',async encrypt(clear){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(clear),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(raw){const b=Buffer.from(raw,'base64'),d=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));d.setAuthTag(b.subarray(-16));return Buffer.concat([d.update(b.subarray(12,-16)),d.final()]).toString();}};};
async function directory(t){const prefix=path.join(os.tmpdir(),'shipsimple-stocktake-e05-'),dir=await mkdtemp(prefix);t.after(async()=>{assert.equal(path.dirname(dir),path.resolve(os.tmpdir()));assert.ok(path.resolve(dir).startsWith(prefix));await rm(dir,{recursive:true,force:true});});return dir;}
async function fixture({register,storage,dir,crypt=cipher(),items=30,now=Date.now}={}){
 register??=await createRegisterStore(dir?{directory:path.join(dir,'register'),cipher:crypt,restrictPermissions:false}:{memory:true});
 if(!register.catalog().items.length){await register.configure(request({expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(c=>[c,{exempt:true}]))}));await register.saveCatalog(request({expectedRevision:0,items:Array.from({length:items},(_,i)=>({id:randomUUID(),name:'Synthetic product '+(i+1),barcode:'000E05'+i,category:'products',unitPriceCents:100,trackStock:true,stockQuantity:10,reorderPoint:0,active:true,unitCostCents:25}))}));}
 storage??=await createStocktakeStore(dir?{directory:path.join(dir,'stocktakes'),cipher:crypt,restrictPermissions:false}:{memory:true});
 const api=await createStocktakeApi({store:{read:()=>({}),directory:dir},getRegister:()=>register,storage,memory:!dir,now}),who={staffId:randomUUID(),name:'Synthetic original employee',role:'owner',signInKey:randomUUID(),stationId:'11111111-1111-4111-8111-111111111111',stationName:'Synthetic left register'};let manager=true;
 const access={station:{...who,sharedStore:false},authorizeNow(permission){if(permission==='owner'&&!manager)throw Object.assign(Error('Owner ended'),{code:'manager_locked',status:401});if(!who.signInKey)throw Object.assign(Error('Staff ended'),{name:'StaffError',code:'STAFF_SIGN_IN_CHANGED',status:401});return structuredClone(who);},targetNow:id=>({staffId:id,name:'Synthetic next employee'})};
 const call=async(route,payload)=>{if(payload&&!Object.hasOwn(payload,'epoch'))payload={epoch:storage.read().epoch,...payload};let raw;await api.handle({method:payload===undefined?'GET':'POST'},{writeHead(){},end(v){raw=v;}},new URL('/api/stocktakes'+route,'http://fixture.test'),access,payload);return JSON.parse(raw);};
 const start=blind=>call('/create',request({blind})),input=s=>({sessionId:s.id,expectedRevision:s.revision,leaseId:s.leaseId}),count=async(s,item,qty)=>{const proof=await call('/'+s.id+'/item/'+item.id);return call('/count',request({...input(s),itemId:item.id,quantity:qty,stockFingerprint:proof.stockFingerprint}));};
 return {register,storage,api,who,access,call,start,input,count,crypt,manager:v=>manager=v};
}

test('scan-first thirty-product count posts one immutable journal result with exact original recovery',async()=>{
 const f=await fixture(),items=f.register.catalog().items;let s=await f.start(false);for(const item of items)s=await f.count(s,item,7);
 assert.equal(s.countedItems,30);const review=await f.call('/'+s.id+'/review');assert.equal(review.canPost,true);assert.equal(review.rows.length,30);assert.equal(review.rows[0].delta,-3);
 const before=f.register.journal().length,result=await f.call('/post',request({...f.input(s),confirmed:true}));assert.equal(result.receipt.changedItems,30);assert.equal(f.register.journal().length,before+1);const event=f.register.journal().at(-1);assert.equal(Object.keys(event.patch.stockAdjustments).length,30);assert.ok(event.patch.stocktakeReceipts[result.receipt.id]);assert.deepEqual(replayRegisterEvents(f.register.journal()).state,f.register.read());
 const saved=f.register.read();assert.ok(saved.catalog.items.every(i=>i.stockQuantity===7));assert.equal(Object.keys(saved.sales).length,0);assert.equal(Object.keys(saved.cashMovements).length,0);
 const recovered=await f.call('/post',request({...f.input(s),confirmed:true}));assert.equal(recovered.recovered,true);assert.deepEqual(recovered.receipt,result.receipt);assert.deepEqual(f.register.read(),saved);
 await assert.rejects(f.register.update(state=>{state.stocktakeReceipts[result.receipt.id].lines[0].quantity=0;}),{code:'REGISTER_STORAGE_UNAVAILABLE'});
});

test('blind counts hide saved quantities until deliberate review and scanning only selects an item',async()=>{
 const f=await fixture({items:1});let s=await f.start(true);const items=await f.call('/'+s.id+'/items?q=000E050');assert.equal(items.items.length,1);assert.equal(items.items[0].stockQuantity,undefined);assert.equal(s.countedItems,0);assert.equal(JSON.stringify(items).includes('unitCost'),false);
 s=await f.count(s,items.items[0],0);assert.equal(s.rows[0].expectedQuantity,undefined);assert.equal(s.rows[0].stockFingerprint,undefined);assert.equal((await f.call('/'+s.id+'/review')).rows[0].currentQuantity,10);f.manager(false);await assert.rejects(f.call('/post',request({...f.input(s),confirmed:true})),{code:'manager_locked'});assert.equal(f.register.catalog().items[0].stockQuantity,10);
});

test('sale and restocking refund returning to same stock quantity still force explicit recount; rejection changes no stock',async()=>{
 const f=await fixture({items:2}),items=f.register.catalog().items;let s=await f.start(false);for(const item of items)s=await f.count(s,item,8);
 let cart=await f.register.createCart(request());cart=await f.register.addItem(cart.id,request({expectedRevision:cart.revision,itemId:items[1].id,quantity:1}));const sale=await f.register.pay(cart.id,request({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents}));await f.register.refund(sale.id,request({lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'Synthetic ABA refund',restock:true}));
 assert.equal(f.register.catalog().items[1].stockQuantity,10);const review=await f.call('/'+s.id+'/review');assert.equal(review.rows[0].conflict,false);assert.equal(review.rows[1].conflict,true);const before=f.register.read();await assert.rejects(f.call('/post',request({...f.input(s),confirmed:true})),{code:'STOCKTAKE_STOCK_CHANGED'});assert.deepEqual(f.register.read(),before);
 s=await f.call('/'+s.id);s=await f.count(s,items[1],9);assert.equal((await f.call('/'+s.id+'/review')).canPost,true);await f.call('/post',request({...f.input(s),confirmed:true}));assert.deepEqual(f.register.catalog().items.map(i=>i.stockQuantity),[8,9]);
});

test('no-change count has durable original receipt after protected restart and a later stock edit',async t=>{
 const dir=await directory(t),f=await fixture({dir,items:1});let s=await f.start(false);s=await f.count(s,f.register.catalog().items[0],10);const result=await f.call('/post',request({...f.input(s),confirmed:true}));assert.equal(result.receipt.changedItems,0);assert.deepEqual(result.receipt.stockAdjustmentIds,[]);
 const catalog=f.register.catalog({manager:true});await f.register.saveInventoryItem(request({expectedRevision:catalog.revision,expectedCatalogFingerprint:catalog.fingerprint,item:{...catalog.items[0],stockQuantity:4}}),{catalogAuthorizationCheckNow(){}});
 const g=await fixture({dir,crypt:f.crypt});Object.assign(g.who,f.who);assert.deepEqual(g.register.stocktakeReceipt({requestId:result.receipt.id}),result.receipt);const again=await g.call('/post',request({...g.input(s),confirmed:true}));assert.deepEqual(again.receipt,result.receipt);assert.equal(g.register.catalog().items[0].stockQuantity,4);
 const bytes=await readFile(path.join(dir,'stocktakes','state.protected.json'),'utf8');assert.equal(bytes.includes('Synthetic original'),false);
});

test('pause/restart partial quantity retains only original employee; fresh claim revokes another register lease',async t=>{
 const dir=await directory(t),f=await fixture({dir,items:1}),item=f.register.catalog().items[0];let s=await f.start(false);const proof=await f.call('/'+s.id+'/item/'+item.id);s=await f.call('/editor',request({...f.input(s),editor:{itemId:item.id,quantityText:'12',stockFingerprint:proof.stockFingerprint}}));
 const g=await fixture({dir,crypt:f.crypt});const other=g.who.staffId;assert.equal((await g.call('/list')).sessions.length,0);await assert.rejects(g.call('/'+s.id),{code:'STOCKTAKE_NOT_FOUND'});Object.assign(g.who,f.who,{stationId:randomUUID(),stationName:'Synthetic right register',signInKey:randomUUID()});Object.assign(g.access.station,g.who);const own=await g.call('/'+s.id);assert.equal(own.editor.quantityText,'12');assert.equal(own.leaseId,null);
 const claimed=await g.call('/claim',request({sessionId:s.id,expectedRevision:own.revision,confirmed:true}));assert.ok(claimed.leaseId);assert.equal(claimed.editor.quantityText,'12');assert.notEqual(other,g.who.staffId);
 // Same canonical instance with a moved station rejects the old lease, even if idle.
 Object.assign(f.who,g.who);const moved=await f.call('/claim',request({sessionId:s.id,expectedRevision:s.revision,confirmed:true}));await assert.rejects(f.call('/editor',request({...f.input(s),editor:null})),{code:'STOCKTAKE_CHANGED'});assert.equal(moved.editor.quantityText,'12');
});

test('owner handover retains original counted-by evidence and discard retains historical rows',async()=>{
 const f=await fixture({items:1});let s=await f.start(false);s=await f.count(s,f.register.catalog().items[0],2);const original=f.who.staffId,target=randomUUID();const metadata=await f.call('/recovery');assert.equal(JSON.stringify(metadata).includes('Synthetic product'),false);
 await f.call('/handover',request({sessionId:s.id,expectedRevision:s.revision,targetStaffId:target,reason:'Original employee is unavailable',confirmed:true}));assert.equal((await f.call('/list')).sessions.length,0);await assert.rejects(f.call('/'+s.id),{code:'STOCKTAKE_NOT_FOUND'});f.who.staffId=target;f.who.name='Synthetic next employee';s=await f.call('/'+s.id);assert.equal(s.rows[0].countedBy.staffId,original);assert.equal(s.leaseId,null);s=await f.call('/claim',request({sessionId:s.id,expectedRevision:s.revision,confirmed:true}));s=await f.call('/discard',request({...f.input(s),confirmed:true}));assert.equal(s.status,'discarded');assert.equal(s.rows.length,1);assert.equal(f.storage.read().sessions[0].handovers.length,1);assert.equal(f.register.catalog().items[0].stockQuantity,10);
});

test('owner revocation during protected encryption keeps count bytes and rows unchanged',async t=>{
 const dir=await directory(t),crypt=cipher();let revoke=()=>{},hold=false;const controlled={...crypt,async encrypt(clear){const sealed=await crypt.encrypt(clear);if(hold)revoke();return sealed;}};const f=await fixture({dir,crypt:controlled,items:1});let s=await f.start(false);const before=await readFile(path.join(dir,'stocktakes','state.protected.json'));revoke=()=>{f.who.signInKey='';};hold=true;await assert.rejects(f.count(s,f.register.catalog().items[0],3),{code:'STAFF_SIGN_IN_CHANGED'});assert.deepEqual(await readFile(path.join(dir,'stocktakes','state.protected.json')),before);assert.equal(f.storage.read().sessions[0].rows.length,0);
});

test('register stocktake rejects caller JSON without trusted source and changed original request',async()=>{
 const f=await fixture({items:1});let s=await f.start(false);s=await f.count(s,f.register.catalog().items[0],3);const rows=f.storage.read().sessions[0].rows,payload=request({sessionId:s.id,contentFingerprint:stocktakeHash(stocktakePostContent(rows)),lines:stocktakePostContent(rows)}),before=f.register.read();await assert.rejects(f.register.postStocktake({...payload,stocktakeSourceNow:true},{catalogAuthorizationCheckNow(){}}));assert.deepEqual(f.register.read(),before);
 const result=await f.call('/post',request({...f.input(s),confirmed:true}));await assert.rejects(f.register.postStocktake({...payload,requestId:result.receipt.id,lines:payload.lines.map(line=>({...line,countedAt:line.countedAt+1})),contentFingerprint:stocktakeHash(payload.lines.map(line=>({...line,countedAt:line.countedAt+1})))},{catalogAuthorizationCheckNow(){},stocktakeSourceNow(){return true;}}),{code:'REGISTER_REQUEST_CONFLICT'});
});

test('legacy hashes remain unchanged before first count, strict protected count backup envelope is recognized',()=>{
 const original=initialRegisterState(),digest=registerHistoryDigest(original);validateRegisterState(original);assert.equal(Object.hasOwn(original,'stocktakeReceipts'),false);assert.equal(registerHistoryDigest(original),digest);assert.equal(isPortableBusinessRecord('stocktakes/state.protected.json'),true);assert.equal(checkPortableBusinessEnvelope('stocktakes/state.protected.json',{format:'shipsimple-stocktakes-v1',cipher:'synthetic',ciphertext:''}),true);assert.throws(()=>validateStocktakeState({version:1,revision:0,sessions:[],requests:[],pin:'1234'}));
});

test('count routes share protected read fencing and expose only owner posting/recovery/cleanup actions',()=>{
 for(const route of ['/api/stocktakes/list','/api/stocktakes/'+randomUUID()+'/review','/api/stocktakes/cleanup']){assert.equal(isReadOnlyBusinessRequest('GET',route),true);assert.equal(continuityRequestEffects('GET',route).capture,false);}
 for(const route of ['post','recovery','handover','resolve','cleanup'])assert.equal(staffPermission('POST',new URL('/api/stocktakes/'+route,'http://fixture.test')),'owner');assert.equal(staffPermission('POST',new URL('/api/stocktakes/count','http://fixture.test')),'stock_count');assert.deepEqual(storeNetworkChangeDomains('POST','/api/stocktakes/post'),['stocktakes','register']);assert.equal(continuityRequestEffects('POST','/api/stocktakes/count').recordIntent,true);
});

test('entry-captured employee and owner lease reject a later sign-in rather than adopting it',()=>{
 let current={id:randomUUID(),name:'Synthetic original',role:'owner',signedInAt:1,signInKey:randomUUID()};const session={managerLeaseId:randomUUID()},security={requireManager(){}},staffEngine={publicState:()=>({current}),authorize(){},admin:()=>({people:[]})};const access=stocktakeRequestAccess({session,staffEngine,security});access.authorizeNow();current={...current,signInKey:randomUUID()};assert.throws(()=>access.authorizeNow(),{code:'STOCKTAKE_EMPLOYEE_CHANGED'});current={...current,signInKey:randomUUID()};const next=stocktakeRequestAccess({session,staffEngine,security});session.managerLeaseId=randomUUID();assert.throws(()=>next.authorizeNow('owner'),{code:'STOCKTAKE_OWNER_CHANGED'});
});

test('noncanonical uppercase request, item and handover IDs are rejected before creating unreachable private records',async()=>{
 const f=await fixture({items:1}),before=f.storage.read();await assert.rejects(f.call('/create',{requestId:randomUUID().toUpperCase(),blind:false}),{code:'STOCKTAKE_ID_REQUIRED'});assert.deepEqual(f.storage.read(),before);const s=await f.start(false),item=f.register.catalog().items[0],source=await f.call('/'+s.id+'/item/'+item.id),saved=f.storage.read();await assert.rejects(f.call('/count',request({...f.input(s),itemId:item.id.toUpperCase(),quantity:2,stockFingerprint:source.stockFingerprint})),{code:'STOCKTAKE_ID_REQUIRED'});await assert.rejects(f.call('/handover',request({sessionId:s.id,expectedRevision:s.revision,targetStaffId:randomUUID().toUpperCase(),reason:'Synthetic target case check',confirmed:true})),{code:'STOCKTAKE_ID_REQUIRED'});assert.deepEqual(f.storage.read(),saved);assert.equal((await f.call('/'+s.id)).id,s.id);
});

test('reviewed cleanup removes only old discarded temporary notes, rotates editing epoch and keeps all posted receipts and unfinished typing',async()=>{
 let clock=Date.UTC(2099,0,1);const f=await fixture({items:1,now:()=>clock}),item=f.register.catalog().items[0];let posted=await f.start(false);posted=await f.count(posted,item,9);const saved=await f.call('/post',request({...f.input(posted),confirmed:true}));assert.deepEqual(f.storage.read().sessions.find(s=>s.id===posted.id).rows,[]);assert.equal((await f.call('/list')).sessions.find(s=>s.id===posted.id).countedItems,1);
 let discarded=await f.start(false);discarded=await f.count(discarded,item,3);await f.call('/discard',request({...f.input(discarded),confirmed:true}));let active=await f.start(false);const proof=await f.call('/'+active.id+'/item/'+item.id);active=await f.call('/editor',request({...f.input(active),editor:{itemId:item.id,quantityText:'14',stockFingerprint:proof.stockFingerprint}}));const oldEpoch=active.epoch,originalLedger=f.register.read();assert.equal((await f.call('/cleanup')).discarded.length,0);clock+=8*86400000;const preview=await f.call('/cleanup');assert.deepEqual(preview.discarded,[{sessionId:discarded.id,countedItems:1}]);const input=request({epoch:preview.epoch,expectedRevision:preview.expectedRevision,ids:preview.discarded.map(r=>r.sessionId),confirmed:true});await assert.rejects(f.call('/cleanup',{...input,ids:[active.id]}),{code:'STOCKTAKE_CLEANUP_REVIEW_REQUIRED'});const cleaned=await f.call('/cleanup',input);assert.notEqual(cleaned.epoch,oldEpoch);assert.equal(f.storage.read().sessions.some(s=>s.id===discarded.id),false);assert.deepEqual(f.register.read(),originalLedger);assert.deepEqual(f.register.stocktakeReceipt({requestId:saved.receipt.id}),saved.receipt);const kept=await f.call('/'+active.id);assert.equal(kept.editor.quantityText,'14');assert.equal(kept.leaseId,null);await assert.rejects(f.call('/editor',request({epoch:oldEpoch,...f.input(active),editor:null})),{code:'STOCKTAKE_EPOCH_CHANGED'});assert.deepEqual((await f.call('/cleanup',input)).receipt,cleaned.receipt);const claimed=await f.call('/claim',request({sessionId:kept.id,expectedRevision:kept.revision,confirmed:true}));assert.ok(claimed.leaseId);assert.equal(claimed.editor.quantityText,'14');
 const stocktakes=f.storage.read(),staff={people:[{id:f.who.staffId}]};validateStocktakeLinks({stocktakes,registerState:f.register.read(),staff});assert.equal(await validateStocktakeLinksReader({stocktakes,registerReader:await f.register.financialSnapshot(),staff}),true);const broken=structuredClone(f.register.read());delete broken.stocktakeReceipts[saved.receipt.id];assert.throws(()=>validateStocktakeLinks({stocktakes,registerState:broken,staff}));await assert.rejects(validateStocktakeLinksReader({stocktakes,registerReader:createLegacyFinancialReader({state:broken}),staff}),{code:'STOCKTAKE_LINKS_INVALID'});await assert.rejects(validateStocktakeLinksReader({stocktakes,registerReader:await f.register.financialSnapshot(),staff:{people:[]}}),{code:'STOCKTAKE_LINKS_INVALID'});
});

test('queued cleanup rejects stale review and after-encryption revocation without removing notes or changing the epoch',async t=>{
 let clock=Date.UTC(2099,0,1),revoke=()=>{},held=false;const dir=await directory(t),base=cipher(),controlled={...base,async encrypt(clear){const sealed=await base.encrypt(clear);if(held)revoke();return sealed;}},f=await fixture({dir,crypt:controlled,items:1,now:()=>clock});const s=await f.start(false);await f.call('/discard',request({...f.input(s),confirmed:true}));clock+=8*86400000;const preview=await f.call('/cleanup'),input=request({epoch:preview.epoch,expectedRevision:preview.expectedRevision,ids:preview.discarded.map(row=>row.sessionId),confirmed:true});const before=f.storage.read(),bytes=await readFile(path.join(dir,'stocktakes','state.protected.json'));held=true;revoke=()=>f.manager(false);await assert.rejects(f.call('/cleanup',input));assert.deepEqual(f.storage.read(),before);assert.deepEqual(await readFile(path.join(dir,'stocktakes','state.protected.json')),bytes);held=false;f.manager(true);await f.start(false);await assert.rejects(f.call('/cleanup',input),{code:'STOCKTAKE_CHANGED'});
});

test('portable cross-cipher recovery retains unfinished editor, discarded evidence and exact posted receipt together',async t=>{
 const root=await directory(t),dir=path.join(root,'source'),source=cipher(),store=await createStore({directory:dir,cipher:source,restrictPermissions:false}),f=await fixture({dir,crypt:source,items:2}),staffStore=await createStaffStore({directory:path.join(dir,'staff'),cipher:source,restrictPermissions:false}),staff=createStaffService(staffStore,{isOwner:()=>true}),person=await staff.savePerson({managerUnlocked:true,managerUntil:Date.now()+60000},request({name:'Synthetic backup count employee',pin:'864209',role:'supervisor',active:true}));await store.update(data=>{data.settings.businessName='Synthetic stock-count recovery store';});Object.assign(f.who,{staffId:person.id,name:person.name});const items=f.register.catalog().items;
 let posted=await f.start(false);posted=await f.count(posted,items[0],8);const result=await f.call('/post',request({...f.input(posted),confirmed:true}));let discarded=await f.start(false);discarded=await f.count(discarded,items[1],12);await f.call('/discard',request({...f.input(discarded),confirmed:true}));let active=await f.start(true);const proof=await f.call('/'+active.id+'/item/'+items[0].id);active=await f.call('/editor',request({...f.input(active),editor:{itemId:items[0].id,quantityText:'6',stockFingerprint:proof.stockFingerprint}}));
 const original=f.storage.read(),backups=await createBackupService({store,cipher:source,restrictPermissions:false});await backups.setup({folder:path.join(root,'backups'),passphrase:'Synthetic physical count recovery phrase',automatic:false});const meta=await backups.create(),backup=(await backups.download(meta.id)).bytes.toString();assert.equal(backup.includes(person.name),false);const target=path.join(root,'replacement'),targetCipher=cipher(),replacement=await createStore({directory:target,cipher:targetCipher,restrictPermissions:false}),restore=await createBackupService({store:replacement,cipher:targetCipher,restrictPermissions:false}),inspection=await restore.inspect({backup,passphrase:'Synthetic physical count recovery phrase'});await restore.stageRestore({backup,passphrase:'Synthetic physical count recovery phrase',confirmed:true,inspectionDigest:inspection.inspectionDigest});await applyPendingRestore({directory:target,cipher:targetCipher,restrictPermissions:false});
 const reopened=await createStocktakeStore({directory:path.join(target,'stocktakes'),cipher:targetCipher,restrictPermissions:false}),register=await createRegisterStore({directory:path.join(target,'register'),cipher:targetCipher,restrictPermissions:false});assert.deepEqual(reopened.read(),original);assert.deepEqual(register.stocktakeReceipt({requestId:result.receipt.id}),result.receipt);assert.equal(reopened.read().sessions.find(s=>s.id===active.id).editor.quantityText,'6');assert.equal(reopened.read().sessions.find(s=>s.id===discarded.id).rows[0].quantity,12);const g=await fixture({dir:target,crypt:targetCipher,register,storage:reopened});Object.assign(g.who,f.who,{signInKey:randomUUID()});const opened=await g.call('/'+active.id);assert.equal(opened.leaseId,null);const claimed=await g.call('/claim',request({sessionId:opened.id,expectedRevision:opened.revision,confirmed:true}));assert.equal(claimed.editor.quantityText,'6');
});
