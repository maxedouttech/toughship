import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {createOperationsStore,validateOperationsSnapshot} from '../lib/operations.mjs';
import {createOperationsApi} from '../lib/operations-api.mjs';
import {createShippingService} from '../lib/shipping.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createMemoryStore,createStore} from '../lib/store.mjs';
import {createBackupService,applyPendingRestore} from '../lib/backups.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {easyPostApiFixture} from './easypost-fixture.mjs';

const receive=(extra={})=>({requestKey:randomUUID(),retailer:'amazon',carrier:'ups',trackingNumbers:['1Z999AA10123456784'],packageCount:1,customerName:'Synthetic return customer',staff:'CLIENT SPOOF',returnLabelConfirmed:true,...extra});
const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};};
const response=()=>({writeHead(){},end(){}});
const request=body=>({requestId:randomUUID(),...body});
const actor=proof=>({kind:proof.kind,staffId:proof.staffId,name:proof.name,role:proof.role});
function portableCipher(){const key=randomBytes(32);return {id:'staff-return-portable-aes-gcm',async encrypt(text){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(text),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(text){const bytes=Buffer.from(text,'base64'),c=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));c.setAuthTag(bytes.subarray(-16));return Buffer.concat([c.update(bytes.subarray(12,-16)),c.final()]).toString('utf8');}};}

async function staffFixture(){
  const clock={value:Date.UTC(2026,9,29,18)},storage=await createStaffStore({memory:true}),staff=createStaffService(storage,{now:()=>clock.value}),owner={managerUnlocked:true},session={};
  const first=await staff.savePerson(owner,request({name:'Synthetic First',role:'counter',active:true,pin:'246810'})),second=await staff.savePerson(owner,request({name:'Synthetic Second',role:'counter',active:true,pin:'135790'}));
  await staff.configure(owner,request({expectedRevision:0,enabled:true,autoLockMinutes:1}));
  await staff.signIn(session,{staffId:first.id,pin:'246810'});
  session.counterPermissionCheckNow=permission=>staff.authorize(session,permission,{touch:false});
  session.counterPermissionCheck=async permission=>staff.authorize(session,permission);
  session.counterActor=staff.authorize(session);
  return {staff,session,first,second,clock,owner};
}

async function saleFixture(options={}){
  const f=await staffFixture(),register=await createRegisterStore({memory:true,...options});await register.configure(request({expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]))}));const product={id:randomUUID(),name:'Synthetic tape',category:'products',unitPriceCents:100,active:true,trackStock:true,stockQuantity:5,reorderPoint:1};await register.saveCatalog(request({expectedRevision:0,items:[product]}));let cart=await register.createCart(request({}),f.session);cart=await register.addItem(cart.id,request({expectedRevision:cart.revision,itemId:product.id,quantity:1}),f.session);return {...f,register,product,cart,pay:()=>request({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:100})};
}

test('HTTP return receive, edit and handoff use server identities and retain the original receiver',async t=>{
  const f=await easyPostApiFixture(t,{useRealRegister:true});
  const first=(await f.request('/api/staff/people',request({name:'Synthetic First',role:'counter',active:true,pin:'246810'}))).body,second=(await f.request('/api/staff/people',request({name:'Synthetic Second',role:'counter',active:true,pin:'135790'}))).body;
  await f.request('/api/staff/settings',request({expectedRevision:0,enabled:true,autoLockMinutes:1}));await f.request('/api/lock',{});
  assert.equal((await f.request('/api/operations/returns',receive())).body.code,'STAFF_SIGN_IN_REQUIRED');
  await f.request('/api/staff/sign-in',{staffId:first.id,pin:'246810'});
  const saved=await f.request('/api/operations/returns',receive());assert.equal(saved.status,200,JSON.stringify(saved.body));const record=saved.body.record;
  assert.deepEqual(record.receivedBy,{kind:'staff',staffId:first.id,name:first.name,role:first.role});assert.deepEqual(record.events[0].actor,record.receivedBy);assert.equal(record.events[0].staff,first.name);
  f.clock.value+=1000;await f.request('/api/staff/lock',{});await f.request('/api/staff/sign-in',{staffId:second.id,pin:'135790'});
  const edited=await f.request('/api/operations/returns',receive({id:record.id,note:'Checked the physical carton'}));assert.equal(edited.status,200,JSON.stringify(edited.body));assert.deepEqual(edited.body.record.receivedBy,record.receivedBy);assert.equal(edited.body.record.events.at(-1).actor.staffId,second.id);assert.equal(edited.body.record.events.at(-1).staff,second.name);
  const handoff=await f.request(`/api/operations/intakes/${record.id}/handover`,{staff:'ANOTHER CLIENT SPOOF',actor:{kind:'owner',name:'Client'},confirmed:true,actualBoxCount:1});assert.equal(handoff.status,200,JSON.stringify(handoff.body));assert.deepEqual(handoff.body.record.receivedBy,record.receivedBy);assert.equal(handoff.body.record.handover.actor.staffId,second.id);assert.equal(handoff.body.record.handover.staff,second.name);assert.equal(handoff.body.record.events.at(-1).actor.staffId,second.id);assert.equal(handoff.body.record.handover.carrierAcceptanceVerified,false);
  const spoofed=await f.request('/api/operations/intakes',{type:'dropoff',carrier:'ups',packageCount:1,trackingNumbers:['1Z999AA10123456785'],staff:'SPOOF',actor:{kind:'owner',name:'Client'},receivedBy:{kind:'staff',staffId:first.id,name:first.name,role:first.role}});assert.equal(spoofed.status,200);assert.equal(spoofed.body.record.receivedBy.staffId,second.id);assert.equal(spoofed.body.record.events[0].staff,second.name);
});

test('a request-scoped old actor cannot be credited to a different person already using the same session',async()=>{
  const f=await staffFixture(),ops=await createOperationsStore({memory:true}),api=createOperationsApi({store:createMemoryStore(),security:{rateLimit(){}},operationsStore:ops}),proof=f.staff.authorize(f.session);
  f.clock.value++;await f.staff.signIn(f.session,{staffId:f.second.id,pin:'135790'});f.session.counterActor=f.staff.authorize(f.session);
  await assert.rejects(api.handle({method:'POST'},response(),new URL('http://127.0.0.1/api/operations/returns'),f.session,receive(),{actor:proof}),{code:'STAFF_SIGN_IN_CHANGED'});assert.equal(ops.read().intakes.length,0);
});

test('the real HTTP API binds return identity before awaiting the request body',async t=>{
  const f=await easyPostApiFixture(t,{useRealRegister:true});
  const first=(await f.request('/api/staff/people',request({name:'Synthetic First',role:'counter',active:true,pin:'246810'}))).body,second=(await f.request('/api/staff/people',request({name:'Synthetic Second',role:'counter',active:true,pin:'135790'}))).body;
  await f.request('/api/staff/settings',request({expectedRevision:0,enabled:true,autoLockMinutes:1}));await f.request('/api/lock',{});await f.request('/api/staff/sign-in',{staffId:first.id,pin:'246810'});
  const entered=deferred(),gate=deferred(),original=f.security.readJson;f.security.readJson=async(req,...args)=>{const payload=await original(req,...args);if(req.url==='/api/operations/returns'){entered.resolve();await gate.promise;}return payload;};
  const pending=f.request('/api/operations/returns',receive());await entered.promise;f.clock.value++;await f.request('/api/staff/sign-in',{staffId:second.id,pin:'135790'});gate.resolve();const result=await pending;assert.equal(result.status,409,JSON.stringify(result.body));assert.equal(result.body.code,'STAFF_SIGN_IN_CHANGED');assert.equal((await f.request('/api/operations/search',{returnsOnly:true})).body.total,0);
});

for(const change of ['switch','lock','expiry','sign in again'])test(`queued receiving fails closed after staff ${change}`,async()=>{
  const f=await staffFixture(),ops=await createOperationsStore({memory:true}),api=createOperationsApi({store:createMemoryStore(),security:{rateLimit(){}},operationsStore:ops}),entered=deferred(),gate=deferred(),blocker=ops.update(async()=>{entered.resolve();await gate.promise;});await entered.promise;
  const pending=api.handle({method:'POST'},response(),new URL('http://127.0.0.1/api/operations/returns'),f.session,receive(),{actor:f.staff.authorize(f.session)});const rejected=assert.rejects(pending,error=>['STAFF_SIGN_IN_CHANGED','STAFF_SIGN_IN_REQUIRED'].includes(error.code));await new Promise(resolve=>setImmediate(resolve));
  if(change!=='sign in again')f.clock.value++;
  if(change==='switch')await f.staff.signIn(f.session,{staffId:f.second.id,pin:'135790'});
  else if(change==='lock')await f.staff.signOut(f.session);
  else if(change==='expiry')f.clock.value+=61000;
  else{await f.staff.signOut(f.session);await f.staff.signIn(f.session,{staffId:f.first.id,pin:'246810'});}
  gate.resolve();await blocker;await rejected;assert.equal(ops.read().intakes.length,0);assert.equal(ops.read().audit.length,0);
});

test('a staff switch during an awaited shipment lookup cannot change or attribute the intake',async()=>{
  const f=await staffFixture(),ops=await createOperationsStore({memory:true}),record=await ops.saveIntake({type:'shipment',customerName:'Synthetic Sender',carrier:'ups',packageCount:1,staff:f.first.name},{actor:f.staff.authorize(f.session)}),entered=deferred(),gate=deferred(),job={id:randomUUID(),carrier:'ups',packageCount:1,status:'prepared'},shipping=createShippingService({store:createMemoryStore(),security:{}}),api=createOperationsApi({store:createMemoryStore(),security:{rateLimit(){}},operationsStore:ops,withShipmentLock:shipping.withJobLock,getShipmentStore:async()=>({async get(){entered.resolve();await gate.promise;return job;}})});
  const pending=api.handle({method:'POST'},response(),new URL(`http://127.0.0.1/api/operations/intakes/${record.id}/link`),f.session,{shipmentId:job.id,staff:'SPOOF'});const rejected=assert.rejects(pending,{code:'STAFF_SIGN_IN_CHANGED'});await entered.promise;f.clock.value++;await f.staff.signIn(f.session,{staffId:f.second.id,pin:'135790'});gate.resolve();await rejected;assert.equal(ops.get(record.id).shipmentId,null);assert.equal(ops.get(record.id).events.length,1);
});

test('new attribution and legacy operations snapshots validate; malformed staff identity is rejected',async()=>{
  const f=await staffFixture(),ops=await createOperationsStore({memory:true}),proof=f.staff.authorize(f.session),saved=await ops.saveReturn(receive(),{actor:proof});assert.deepEqual(saved.receivedBy,actor(proof));assert.equal(validateOperationsSnapshot(ops.read()).intakes.length,1);
  const legacy=structuredClone(ops.read());delete legacy.intakes[0].receivedBy;delete legacy.intakes[0].events[0].actor;delete legacy.audit[0].actor;assert.equal(validateOperationsSnapshot(legacy),legacy);
  for(const corrupt of [s=>s.intakes[0].receivedBy.staffId='not-an-id',s=>s.intakes[0].receivedBy.name='<script>',s=>s.intakes[0].events[0].actor.role='owner',s=>s.audit[0].actor.authenticated=true,s=>s.intakes[0].receivedBy={kind:'disabled',name:'Pretend name'}]){const snapshot=ops.read();corrupt(snapshot);assert.throws(()=>validateOperationsSnapshot(snapshot),{code:'OPERATIONS_STORAGE_UNAVAILABLE'});}
});

test('a staff switch during encryption preserves the previous protected record and original receiver',async t=>{
  const f=await staffFixture(),directory=await mkdtemp(path.join(tmpdir(),'ShipSimple-staff-return-'));t.after(()=>rm(directory,{recursive:true,force:true}));const key=randomBytes(32),entered=deferred(),gate=deferred();let block=false;
  const cipher={id:'staff-return-fixture-aes-gcm',async encrypt(text){if(block){entered.resolve();await gate.promise;}const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(text),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(text){const bytes=Buffer.from(text,'base64'),c=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));c.setAuthTag(bytes.subarray(-16));return Buffer.concat([c.update(bytes.subarray(12,-16)),c.final()]).toString('utf8');}};
  const ops=await createOperationsStore({directory,cipher,restrictPermissions:false}),record=await ops.saveReturn(receive(),{actor:f.staff.authorize(f.session)}),filename=path.join(directory,'state.protected.json'),before=await readFile(filename,'utf8');assert.equal(before.includes(f.first.name),false);
  block=true;const api=createOperationsApi({store:createMemoryStore(),security:{rateLimit(){}},operationsStore:ops}),pending=api.handle({method:'POST'},response(),new URL('http://127.0.0.1/api/operations/returns'),f.session,receive({trackingNumbers:['1Z999AA10123456785']}));const rejected=assert.rejects(pending,{code:'STAFF_SIGN_IN_CHANGED'});await entered.promise;f.clock.value++;await f.staff.signIn(f.session,{staffId:f.second.id,pin:'135790'});gate.resolve();await rejected;assert.equal(await readFile(filename,'utf8'),before);assert.equal(ops.read().intakes.length,1);const reopened=await createOperationsStore({directory,cipher,restrictPermissions:false});assert.deepEqual(reopened.get(record.id).receivedBy,record.receivedBy);assert.equal(reopened.get(record.id).events[0].actor.staffId,f.first.id);
});

test('legacy stores with optional staff disabled keep unattributed receiving without inventing a person',async()=>{
  const storage=await createStaffStore({memory:true}),staff=createStaffService(storage),session={counterPermissionCheckNow:()=>staff.authorize(session,'counter')},ops=await createOperationsStore({memory:true}),api=createOperationsApi({store:createMemoryStore(),security:{rateLimit(){}},operationsStore:ops});assert.equal(storage.read().settings.enabled,false);await api.handle({method:'POST'},response(),new URL('http://127.0.0.1/api/operations/returns'),session,receive({staff:'Legacy initials'}));const saved=ops.read().intakes[0];assert.deepEqual(saved.receivedBy,{kind:'disabled'});assert.equal(saved.events[0].staff,'Legacy initials');assert.deepEqual(saved.events[0].actor,{kind:'disabled'});
});

for(const change of ['switch','lock','expiry','same person same timestamp'])test(`queued sale payment preserves stock and unpaid cart after staff ${change}`,async()=>{
  const f=await saleFixture(),entered=deferred(),gate=deferred(),blocker=f.register.update(async()=>{entered.resolve();await gate.promise;});await entered.promise;const pending=f.register.pay(f.cart.id,f.pay(),f.session),rejected=assert.rejects(pending,error=>['STAFF_SIGN_IN_CHANGED','STAFF_SIGN_IN_REQUIRED'].includes(error.code));await new Promise(resolve=>setImmediate(resolve));
  if(change==='switch')await f.staff.signIn(f.session,{staffId:f.second.id,pin:'135790'});else if(change==='lock')await f.staff.signOut(f.session);else if(change==='expiry')f.clock.value+=61000;else{await f.staff.signOut(f.session);await f.staff.signIn(f.session,{staffId:f.first.id,pin:'246810'});}
  gate.resolve();await blocker;await rejected;assert.equal(f.register.sales().sales.length,0);assert.equal(f.register.cart(f.cart.id).status,'open');assert.equal(f.register.catalog().items[0].stockQuantity,5);
});

test('staff auth generation changes on same-millisecond re-login and stays out of responses and saved records',async()=>{
  const f=await saleFixture(),before=f.staff.authorize(f.session);await f.staff.signOut(f.session);const state=await f.staff.signIn(f.session,{staffId:f.first.id,pin:'246810'}),after=f.staff.authorize(f.session);assert.equal(before.signedInAt,after.signedInAt);assert.notEqual(before.authGeneration,after.authGeneration);assert.equal(JSON.stringify(state).includes('authGeneration'),false);assert.equal(JSON.stringify(f.staff.snapshot()).includes('authGeneration'),false);const saved=await f.register.pay(f.cart.id,f.pay(),f.session);assert.equal(saved.actor.staffId,f.first.id);assert.equal(JSON.stringify(saved).includes('authGeneration'),false);assert.equal(JSON.stringify(f.register.snapshot()).includes('authGeneration'),false);
});

test('the real HTTP sale request keeps its original actor while body parsing awaits and another tab switches staff',async t=>{
  const f=await easyPostApiFixture(t,{useRealRegister:true});const first=(await f.request('/api/staff/people',request({name:'Synthetic First',role:'counter',active:true,pin:'246810'}))).body,second=(await f.request('/api/staff/people',request({name:'Synthetic Second',role:'counter',active:true,pin:'135790'}))).body;
  await f.request('/api/register/settings',request({expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]))}));const product={id:randomUUID(),name:'Synthetic tape',category:'products',unitPriceCents:100,active:true,trackStock:true,stockQuantity:5,reorderPoint:1};await f.request('/api/register/catalog',request({expectedRevision:0,items:[product]}));await f.request('/api/staff/settings',request({expectedRevision:0,enabled:true,autoLockMinutes:1}));await f.request('/api/lock',{});await f.request('/api/staff/sign-in',{staffId:first.id,pin:'246810'});let cart=(await f.request('/api/register/carts',request({}))).body;cart=(await f.request(`/api/register/carts/${cart.id}/lines`,request({expectedRevision:cart.revision,itemId:product.id,quantity:1}))).body;
  const entered=deferred(),gate=deferred(),original=f.security.readJson;f.security.readJson=async(req,...args)=>{const payload=await original(req,...args);if(req.url.endsWith('/pay')){entered.resolve();await gate.promise;}return payload;};const pending=f.request(`/api/register/carts/${cart.id}/pay`,request({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:100}));await entered.promise;await f.request('/api/staff/sign-in',{staffId:second.id,pin:'135790'});gate.resolve();const result=await pending;assert.equal(result.status,409,JSON.stringify(result.body));assert.equal(result.body.code,'STAFF_SIGN_IN_CHANGED');assert.equal((await f.request('/api/register/sales')).body.sales.length,0);assert.equal((await f.request(`/api/register/carts/${cart.id}`)).body.status,'open');assert.equal((await f.request('/api/register/catalog')).body.items[0].stockQuantity,5);
});

test('a switch during a sale source lookup cannot replace the immutable performing actor',async()=>{
  const entered=deferred(),gate=deferred(),sourceId=randomUUID();let block=false;const source={sourceType:'mail-services',sourceId,name:'Synthetic service',amountCents:100,taxCategory:'services',revision:1},f=await saleFixture({resolveSource:async()=>{if(block){entered.resolve();await gate.promise;}return source;}});let cart=await f.register.createCart(request({}),f.session);cart=await f.register.addSource(cart.id,request({expectedRevision:cart.revision,sourceType:'mail-services',sourceId}),f.session);block=true;const pending=f.register.pay(cart.id,request({expectedRevision:cart.revision,tenderedCents:100}),f.session),rejected=assert.rejects(pending,{code:'STAFF_SIGN_IN_CHANGED'});await entered.promise;await f.staff.signIn(f.session,{staffId:f.second.id,pin:'135790'});gate.resolve();await rejected;assert.equal(f.register.sales().sales.length,0);assert.equal(f.register.cart(cart.id).status,'open');
});

test('queued payment uses its captured hooks even if concurrent work replaces the session hooks',async()=>{
  const f=await saleFixture(),proof=f.staff.authorize(f.session),entered=deferred(),gate=deferred(),blocker=f.register.update(async()=>{entered.resolve();await gate.promise;});await entered.promise;const pending=f.register.pay(f.cart.id,f.pay(),f.session),rejected=assert.rejects(pending,{code:'STAFF_SIGN_IN_CHANGED'});await new Promise(resolve=>setImmediate(resolve));await f.staff.signIn(f.session,{staffId:f.second.id,pin:'135790'});f.session.counterActor=proof;f.session.counterPermissionCheck=async()=>proof;f.session.counterPermissionCheckNow=()=>proof;gate.resolve();await blocker;await rejected;assert.equal(f.register.sales().sales.length,0);
});

test('queued refund does not transfer attribution or restock an item after a supervisor switch',async()=>{
  const f=await saleFixture(),sale=await f.register.pay(f.cart.id,f.pay(),f.session);for(const person of [f.first,f.second])await f.staff.savePerson(f.owner,request({id:person.id,name:person.name,role:'supervisor',active:true}));await f.staff.signIn(f.session,{staffId:f.first.id,pin:'246810'});
  const entered=deferred(),gate=deferred(),blocker=f.register.update(async()=>{entered.resolve();await gate.promise;});await entered.promise;const pending=f.register.refund(sale.id,request({lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'Synthetic return',restock:true}),f.session),rejected=assert.rejects(pending,{code:'STAFF_SIGN_IN_CHANGED'});await new Promise(resolve=>setImmediate(resolve));await f.staff.signIn(f.session,{staffId:f.second.id,pin:'135790'});gate.resolve();await blocker;await rejected;assert.equal(f.register.sale(sale.id).refunds.length,0);assert.equal(f.register.catalog().items[0].stockQuantity,4);assert.equal(f.register.sale(sale.id).actor.staffId,f.first.id);
});

test('a switch during protected sale encryption cannot add a journal event, reduce stock or mark the cart paid',async t=>{
  const directory=await mkdtemp(path.join(tmpdir(),'ShipSimple-staff-sale-'));t.after(()=>rm(directory,{recursive:true,force:true}));const secure=portableCipher(),entered=deferred(),gate=deferred();let block=false;const cipher={...secure,async encrypt(text){if(block){entered.resolve();await gate.promise;}return secure.encrypt(text);}},f=await saleFixture({memory:false,directory,cipher,restrictPermissions:false}),before=f.register.snapshot();block=true;
  const pending=f.register.pay(f.cart.id,f.pay(),f.session),rejected=assert.rejects(pending,{code:'STAFF_SIGN_IN_CHANGED'});await entered.promise;await f.staff.signIn(f.session,{staffId:f.second.id,pin:'135790'});gate.resolve();await rejected;assert.deepEqual(f.register.snapshot(),before);const reopened=await createRegisterStore({directory,cipher:secure,restrictPermissions:false});assert.equal(reopened.sales().sales.length,0);assert.equal(reopened.cart(f.cart.id).status,'open');assert.equal(reopened.catalog().items[0].stockQuantity,5);
});

test('portable backup preserves receivedBy and per-event staff after restoring with another cipher',async t=>{
  const f=await staffFixture(),root=await mkdtemp(path.join(tmpdir(),'ShipSimple-staff-return-backup-'));t.after(()=>rm(root,{recursive:true,force:true}));const directory=path.join(root,'Source'),cipher=portableCipher(),store=await createStore({directory,cipher,restrictPermissions:false}),ops=await createOperationsStore({directory:path.join(directory,'operations'),cipher,restrictPermissions:false}),record=await ops.saveReturn(receive(),{actor:f.staff.authorize(f.session)});
  f.clock.value++;await f.staff.signIn(f.session,{staffId:f.second.id,pin:'135790'});const updated=await ops.saveReturn(receive({id:record.id,note:'Second staff reviewed package'}),{actor:f.staff.authorize(f.session)}),backup=await createBackupService({store,cipher,restrictPermissions:false}),passphrase='Synthetic staff attribution recovery phrase';await store.update(data=>{data.settings.businessName='Synthetic attribution backup';});await backup.setup({folder:path.join(root,'Backups'),passphrase,automatic:false});const metadata=await backup.create(),{bytes}=await backup.download(metadata.id),portable=bytes.toString('utf8');assert.equal(portable.includes(f.first.name),false);
  const target=path.join(root,'Restored'),other=portableCipher(),targetStore=await createStore({directory:target,cipher:other,restrictPermissions:false}),recovery=await createBackupService({store:targetStore,cipher:other,restrictPermissions:false}),inspection=await recovery.inspect({backup:portable,passphrase});await recovery.stageRestore({backup:portable,passphrase,confirmed:true,inspectionDigest:inspection.inspectionDigest});await applyPendingRestore({directory:target,cipher:other,restrictPermissions:false});const restored=await createOperationsStore({directory:path.join(target,'operations'),cipher:other,restrictPermissions:false}),saved=restored.get(record.id);assert.deepEqual(saved.receivedBy,record.receivedBy);assert.deepEqual(saved.events,updated.events);assert.equal(saved.events[0].actor.staffId,f.first.id);assert.equal(saved.events.at(-1).actor.staffId,f.second.id);
});
