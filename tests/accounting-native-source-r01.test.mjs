import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import path from 'node:path';import os from 'node:os';
import {createStore,createMemoryStore} from '../lib/store.mjs';
import {createShipmentStore,createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createAccountingReaderSources} from '../lib/accounting-reader-context.mjs';
import {createAccountingExportReaderApi} from '../lib/accounting-export-reader-api.mjs';
import {createAccountingSources} from '../lib/accounting-context.mjs';
import {buildAccountingExport} from '../lib/accounting-export.mjs';
import {buildAccountingExportReader} from '../lib/accounting-export-reader.mjs';
import {createInventoryPurchasingStore} from '../lib/inventory-purchasing-store.mjs';
import {notificationFixture,base} from './notifications-fixture.mjs';
import {registerContinuityWriteRoot,runContinuityOperation} from '../lib/continuity-context.mjs';

const range={from:'2026-10-28',to:'2026-10-28',includeStaff:false};
const gate=()=>{let enter,release;return {entered:new Promise(r=>enter=r),wait:new Promise(r=>release=r),enter:()=>enter(),release:()=>release()};};
const job=()=>({id:randomUUID(),quoteId:'SYNTHETIC-'+randomUUID(),createdAt:base,carrier:'ups',status:'prepared',serviceName:'SYNTHETIC Ground',carrierChargeCents:123,events:[],labels:[],shipment:{recipient:{name:'PRIVATE recipient not in export',street:'PRIVATE destination'}}});
async function native(t,{disk=true}={}){
 let clock=base,encryptGate=null,decryptGate=null;const key=randomBytes(32),cipher={id:'SYNTHETIC-native-accounting-'+randomUUID(),async encrypt(text){const held=encryptGate;if(held){encryptGate=null;held.enter();await held.wait;}const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(text),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(text){const held=decryptGate;if(held){decryptGate=null;held.enter();await held.wait;}const b=Buffer.from(text,'base64'),d=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));d.setAuthTag(b.subarray(-16));return Buffer.concat([d.update(b.subarray(12,-16)),d.final()]).toString('utf8');}};
 let root;if(disk){root=await mkdtemp(path.join(os.tmpdir(),'shipsimple-accounting-native-r01-'));t.after(async()=>{assert.equal(path.dirname(path.resolve(root)),path.resolve(os.tmpdir()));assert.ok(path.basename(root).startsWith('shipsimple-accounting-native-r01-'));await rm(root,{recursive:true,force:true});});}
 const store=disk?await createStore({directory:path.join(root,'business'),cipher,restrictPermissions:false}):createMemoryStore();await store.update(data=>{data.settings.businessName='SYNTHETIC original native store';});
 const jobs=disk?await createShipmentStore({directory:path.join(root,'shipments'),cipher,restrictPermissions:false,now:()=>clock}):createMemoryShipmentStore([],{now:()=>clock});
 return {store,jobs,root,cipher,setClock:v=>clock=v,holdEncryption(){const held=gate();encryptGate=held;return held;},holdDecryption(){const held=gate();decryptGate=held;return held;}};
}
async function sources(t,options={}){
 const n=await native(t,options),f=await notificationFixture(),purchasing=await createInventoryPurchasingStore({memory:true}),actor={kind:'owner',authenticated:true,name:'SYNTHETIC original owner'},session={managerUnlocked:true,managerLeaseId:randomUUID(),managerCredentialEpoch:randomUUID(),counterActor:actor,counterPermissionCheckNow:()=>actor,counterPermissionCheck:async()=>actor},settings=()=>n.store.read().settings,config={getSettings:settings,getSettingsReadGuard:n.store.captureAccountingReadGuard,getRegister:()=>f.register,getAccounts:()=>f.accounts,getPurchasing:()=>purchasing,getShipments:()=>n.jobs,authorizeNow:()=>true},getSources=createAccountingReaderSources(config);
 return {...n,...f,purchasing,session,config,getSources,legacy:createAccountingSources(config)};
}
async function apiFixture(t,options={}){
 const f=await sources(t,options);let calls=0,afterSource=0,held=null,heldAt=3;
 const api=createAccountingExportReaderApi({security:{requireManager(){},assertMutation(){},rateLimit(){}},now:()=>base,authorizeOwner:async()=>{if(held&&calls===heldAt&&++afterSource===2){held.enter();await held.wait;}return f.session.counterActor;},getSources:(input,s)=>{calls++;return f.getSources(input,s);}});t.after(()=>api.close());
 async function request(route,payload){let status,body;try{await api.handle({method:'POST'},{writeHead:n=>status=n,end:value=>body=JSON.parse(value)},new URL('http://localhost/api/accounting-export/'+route),f.session,payload);return {status,...body};}catch(error){return {status:error.status||500,code:error.code};}}
 return {...f,api,request,holdFinal(at=3){heldAt=at;afterSource=0;held=gate();return held;}};
}
const download=p=>({previewId:p.previewId,captureFingerprint:p.captureFingerprint,reviewed:true});
async function overwriteOriginal(f,saved,mutate){const filename=path.join(f.root,'shipments',saved.id+'.protected.json'),record=structuredClone(saved);mutate(record);await writeFile(filename,JSON.stringify({format:'shipsimple-shipment-store-v1',kind:'record',cipher:f.cipher.id,ciphertext:await f.cipher.encrypt(JSON.stringify(record))}));return record;}

for(const disk of [false,true])test('native '+(disk?'protected':'memory')+' settings guards preserve noops/unrelated facts and fence semantic ABA',async t=>{
 const f=await native(t,{disk}),original=f.store.captureAccountingReadGuard();assert.deepEqual(Object.keys(original),[]);await f.store.update(()=>{});await f.store.update(data=>{data.settings.markupPercent='25';data.managerPinHash='SYNTHETIC unrelated private setting';});assert.equal(original.assertCurrent(),true);assert.equal(f.store.captureAccountingReadGuard().digest,original.digest);
 await f.store.update(data=>{data.settings.businessName='SYNTHETIC temporary name';});await f.store.update(data=>{data.settings.businessName='SYNTHETIC original native store';});assert.throws(()=>original.assertCurrent(),{code:'SOURCE_SNAPSHOT_CHANGED'});assert.notEqual(f.store.captureAccountingReadGuard().digest,original.digest);const current=f.store.captureAccountingReadGuard();await f.store.update(data=>{data.settings.origin.timeZone='UTC';});assert.throws(()=>current.assertCurrent(),{code:'SOURCE_SNAPSHOT_CHANGED'});
});

for(const disk of [false,true])test('native '+(disk?'protected':'memory')+' shipment guards retain original semantic facts without label/party payloads',async t=>{
 const f=await native(t,{disk}),created=await f.jobs.create(job()),original=f.jobs.captureAccountingReadGuard();await f.jobs.update(created.id,value=>{value.shipment.recipient.name='PRIVATE changed party';value.labels=[{dataBase64:'PRIVATE changed label'}];});assert.equal(original.assertCurrent(),true,'The fixed clock leaves every original accounting fact byte-identical.');assert.equal(f.jobs.captureAccountingReadGuard().digest,original.digest);
 await f.jobs.update(created.id,value=>{value.carrierChargeCents=999;});await f.jobs.update(created.id,value=>{value.carrierChargeCents=123;});assert.throws(()=>original.assertCurrent(),{code:'SOURCE_SNAPSHOT_CHANGED'});const now=f.jobs.captureAccountingReadGuard();await f.jobs.create(job());assert.throws(()=>now.assertCurrent(),{code:'SOURCE_SNAPSHOT_CHANGED'});assert.equal(JSON.stringify(now),'{}');
});

for(const kind of ['settings','shipments'])test('queued and held native '+kind+' writes refuse capture before the mutator and retain accepted source',async t=>{
 const f=await native(t),created=await f.jobs.create(job()),storage=kind==='settings'?f.store:f.jobs,old=storage.captureAccountingReadGuard(),held=gate(),write=kind==='settings'?storage.update(async value=>{held.enter();await held.wait;value.settings.businessName='SYNTHETIC changed';}):storage.update(created.id,async value=>{held.enter();await held.wait;value.carrierChargeCents=456;});
 assert.throws(()=>storage.captureAccountingReadGuard(),{code:'SOURCE_SNAPSHOT_CHANGED'},'Queue intent is visible synchronously, before its mutator.');await held.entered;assert.throws(()=>old.assertCurrent(),{code:'SOURCE_SNAPSHOT_CHANGED'});held.release();await write;assert.throws(()=>old.assertCurrent(),{code:'SOURCE_SNAPSHOT_CHANGED'});assert.equal(storage.captureAccountingReadGuard().assertCurrent(),true);
});

for(const kind of ['settings','shipments'])test('native '+kind+' encryption and final record-lock waits fence old export captures without blocking the save',async t=>{
 const f=await native(t),created=await f.jobs.create(job()),storage=kind==='settings'?f.store:f.jobs,old=storage.captureAccountingReadGuard(),held=f.holdEncryption(),update=()=>kind==='settings'?f.store.update(value=>{value.settings.businessName='SYNTHETIC encrypted rename';}):f.jobs.update(created.id,value=>{value.carrierChargeCents++;});let write=update();await held.entered;assert.throws(()=>old.assertCurrent(),{code:'SOURCE_SNAPSHOT_CHANGED'});held.release();await write;
 const second=storage.captureAccountingReadGuard(),rename=gate();let released=0;const controller={assertWritable:()=>true,async lockRecordWrite(){rename.enter();await rename.wait;return ()=>released++;}},unregister=registerContinuityWriteRoot(kind==='settings'?path.join(f.root,'business'):path.join(f.root,'shipments'),controller);
 try{write=runContinuityOperation(controller,{},update);await rename.entered;assert.throws(()=>second.assertCurrent(),{code:'SOURCE_SNAPSHOT_CHANGED'});rename.release();await write;assert.ok(released>=1);assert.equal(storage.captureAccountingReadGuard().assertCurrent(),true);}finally{unregister();rename.release();}
 if(kind==='settings'){const reopened=await createStore({directory:path.join(f.root,'business'),cipher:f.cipher,restrictPermissions:false});assert.deepEqual(reopened.read(),f.store.read());}else{const reopened=await createShipmentStore({directory:path.join(f.root,'shipments'),cipher:f.cipher,restrictPermissions:false,now:()=>base});assert.deepEqual(await reopened.get(created.id),await f.jobs.get(created.id));}
});

test('original settings capture precedes the first lazy dependency and cannot adopt a later store name',async t=>{
 const f=await sources(t),held=gate();f.config.getRegister=async()=>{held.enter();await held.wait;return f.register;};const pending=createAccountingReaderSources(f.config)(range,f.session),rejected=assert.rejects(pending,{code:'ACCOUNTING_SOURCE_CHANGED'});await held.entered;await f.store.update(data=>{data.settings.businessName='SYNTHETIC changed while dependency opens';});held.release();await rejected;
});

test('shipment capture is bound when its lazy dependency resolves, before an unrelated dependency finishes',async t=>{
 const f=await sources(t),held=gate(),jobsOpened=gate();f.config.getAccounts=async()=>{held.enter();await held.wait;return f.accounts;};f.config.getShipments=()=>{jobsOpened.enter();return f.jobs;};const pending=createAccountingReaderSources(f.config)(range,f.session),rejected=assert.rejects(pending,{code:'ACCOUNTING_SOURCE_CHANGED'});await held.entered;await jobsOpened.entered;await new Promise(resolve=>setImmediate(resolve));await f.jobs.create(job());held.release();await rejected;
});

for(const phase of ['settings','new shipment','shipment cost','shipment event','settings ABA','pending settings','pending shipment'])test('final post-base64 owner await refuses protected '+phase+' change and preserves all financial bytes',async t=>{
 const f=await apiFixture(t),saved=await f.jobs.create(job()),before=JSON.stringify(f.register.read()),p=await f.request('preview',range);assert.equal(p.status,200,JSON.stringify(p));const held=f.holdFinal(),pending=f.request('download',download(p));await held.entered;let write,writeGate;
 if(phase==='settings')await f.store.update(value=>{value.settings.businessName='SYNTHETIC late name';});
 else if(phase==='new shipment')await f.jobs.create(job());
 else if(phase==='shipment cost')await f.jobs.update(saved.id,value=>{value.carrierChargeCents++;});
 else if(phase==='shipment event')await f.jobs.update(saved.id,value=>{value.events.push({at:base,action:'SYNTHETIC late event',status:'review'});});
 else if(phase==='settings ABA'){await f.store.update(value=>{value.settings.businessName='SYNTHETIC temporary';});await f.store.update(value=>{value.settings.businessName='SYNTHETIC original native store';});}
 else{writeGate=gate();write=phase==='pending settings'?f.store.update(async value=>{writeGate.enter();await writeGate.wait;value.settings.businessName='SYNTHETIC pending name';}):f.jobs.update(saved.id,async value=>{writeGate.enter();await writeGate.wait;value.carrierChargeCents++;});await writeGate.entered;}
 held.release();const result=await pending;assert.equal(result.status,409,JSON.stringify(result));assert.equal(result.code,'ACCOUNTING_SOURCE_CHANGED');assert.equal(result.base64,undefined);assert.equal(JSON.stringify(f.register.read()),before);if(writeGate){writeGate.release();await write;}assert.equal((await f.jobs.get(saved.id)).id,saved.id);assert.equal(f.api.isBusy(),false);
});

test('protected unchanged/noop sources retain the exact independently generated legacy whole ZIP',async t=>{
 const f=await apiFixture(t),saved=await f.jobs.create(job()),p=await f.request('preview',range);assert.equal(p.status,200);const held=f.holdFinal(),pending=f.request('download',download(p));await held.entered;await f.store.update(value=>{value.settings.markupPercent='30';});await f.jobs.update(saved.id,value=>{value.shipment.recipient.name='PRIVATE unrelated destination';});held.release();const result=await pending;assert.equal(result.status,200,JSON.stringify(result));const old=buildAccountingExport(await f.legacy(range,f.session),range,{capturedAt:base});assert.deepEqual(Buffer.from(result.base64,'base64'),old.bytes);assert.equal(result.sha256,old.sha256);assert.equal(result.captureFingerprint,p.captureFingerprint);assert.equal(result.privateCaptureBinding,undefined);assert.equal(result.authorityBinding,undefined);assert.equal(JSON.stringify(old.manifest).includes('PRIVATE unrelated'),false);
});

test('native protected publication replacement cannot be adopted by an older capture, while exact-byte settings replacement is safe',async t=>{
 const f=await native(t),filename=path.join(f.root,'business','settings.protected.json'),original=f.store.captureAccountingReadGuard(),bytes=await readFile(filename);await writeFile(filename,bytes);assert.equal(original.assertDeliveryCurrent(),true);const data=f.store.read();data.settings.businessName='SYNTHETIC external replacement';await writeFile(filename,JSON.stringify({format:'shipsimple-secure-store-v1',cipher:f.cipher.id,ciphertext:await f.cipher.encrypt(JSON.stringify(data))}));assert.throws(()=>original.assertDeliveryCurrent(),{code:'SOURCE_SNAPSHOT_CHANGED'});assert.throws(()=>f.store.captureAccountingReadGuard(),{code:'SOURCE_SNAPSHOT_CHANGED'});const reopened=await createStore({directory:path.join(f.root,'business'),cipher:f.cipher,restrictPermissions:false});assert.equal(reopened.read().settings.businessName,'SYNTHETIC external replacement');assert.equal((await readdir(path.join(f.root,'business'))).filter(name=>name.endsWith('.tmp')).length,0);
});

for(const kind of ['settings','shipments'])test('owner preview during a queued native '+kind+' save returns a clear409 and succeeds after the original save',async t=>{
 const f=await apiFixture(t),saved=await f.jobs.create(job()),held=gate(),write=kind==='settings'?f.store.update(async value=>{held.enter();await held.wait;value.settings.businessName='SYNTHETIC original pending save';}):f.jobs.update(saved.id,async value=>{held.enter();await held.wait;value.carrierChargeCents++;});await held.entered;
 const result=await f.request('preview',range);assert.equal(result.status,409,JSON.stringify(result));assert.equal(result.code,'ACCOUNTING_SOURCE_CHANGED');assert.equal(result.base64,undefined);assert.equal(result.previewId,undefined);held.release();await write;const current=await f.request('preview',range);assert.equal(current.status,200,JSON.stringify(current));assert.equal((await f.jobs.get(saved.id)).id,saved.id);
});

for(const disk of [false,true])test('native '+(disk?'protected':'memory')+' accepted legacy shipment saves cannot fail because a read-only export projection is unsupported',async t=>{
 const f=await native(t,{disk}),created=await f.jobs.create({...job(),events:{legacy:'SYNTHETIC unsupported old export shape'}}),original=f.jobs.captureAccountingReadGuard(),saved=await f.jobs.update(created.id,value=>{value.printStatus='printed';});assert.equal(saved.printStatus,'printed');assert.equal((await f.jobs.get(created.id)).printStatus,'printed');assert.throws(()=>original.assertCurrent(),{code:'SOURCE_SNAPSHOT_CHANGED'});assert.equal(f.jobs.captureAccountingReadGuard().assertCurrent(),true);if(disk){const reopened=await createShipmentStore({directory:path.join(f.root,'shipments'),cipher:f.cipher,restrictPermissions:false,now:()=>base});assert.deepEqual(await reopened.get(saved.id),saved);}
});

test('native selected original file checks detect in-place event changes even when the shipment index and cached record stay unchanged',async t=>{
 const f=await native(t),saved=await f.jobs.create(job()),index=await readFile(path.join(f.root,'shipments','index.protected.json')),capture=f.jobs.captureAccountingReadGuard();assert.deepEqual(await capture.read(saved.id),saved);await overwriteOriginal(f,saved,value=>{value.events.push({at:base,action:'SYNTHETIC in-place original change',status:'review'});});assert.equal((await f.jobs.get(saved.id)).events.length,0,'Ordinary cache demonstrates the original concrete gap.');assert.deepEqual(await readFile(path.join(f.root,'shipments','index.protected.json')),index);assert.equal(capture.assertCurrent(),true,'Cheap runtime checks do not pretend to sweep original files.');assert.throws(()=>capture.assertDeliveryCurrent(),{code:'SOURCE_SNAPSHOT_CHANGED'});
 const current=f.jobs.captureAccountingReadGuard(),fresh=await current.read(saved.id);assert.equal(fresh.events.length,1,'The guarded reader never substitutes the earlier cached original.');assert.equal(current.assertDeliveryCurrent(),true);const reopened=await createShipmentStore({directory:path.join(f.root,'shipments'),cipher:f.cipher,restrictPermissions:false,now:()=>base});assert.deepEqual(await reopened.get(saved.id),fresh);
});

for(const phase of ['event','cost'])test('final ZIP response refuses an in-place selected shipment '+phase+' change with unchanged index',async t=>{
 const f=await apiFixture(t),saved=await f.jobs.create(job()),index=await readFile(path.join(f.root,'shipments','index.protected.json')),p=await f.request('preview',range);assert.equal(p.status,200);const held=f.holdFinal(),pending=f.request('download',download(p));await held.entered;await overwriteOriginal(f,saved,value=>{if(phase==='event')value.events.push({at:base,action:'SYNTHETIC final file event',status:'review'});else value.carrierChargeCents=987;});held.release();const result=await pending;assert.equal(result.status,409,JSON.stringify(result));assert.equal(result.code,'ACCOUNTING_SOURCE_CHANGED');assert.equal(result.base64,undefined);assert.deepEqual(await readFile(path.join(f.root,'shipments','index.protected.json')),index);
});

test('a file changed before a new capture is read fresh and cannot download the earlier reviewed fingerprint',async t=>{
 const f=await apiFixture(t),saved=await f.jobs.create(job()),p=await f.request('preview',range);assert.equal(p.status,200);await overwriteOriginal(f,saved,value=>{value.events.push({at:base,action:'SYNTHETIC changed before capture',status:'review'});});const result=await f.request('download',download(p));assert.equal(result.status,409,JSON.stringify(result));assert.equal(result.code,'ACCOUNTING_SOURCE_CHANGED');assert.equal(result.base64,undefined);assert.equal((await f.jobs.get(saved.id)).events.length,1);
});

for(const phase of ['settings','original file'])test('preview summary checks '+phase+' after its final owner authorization await',async t=>{
 const f=await apiFixture(t),saved=await f.jobs.create(job()),held=f.holdFinal(2),pending=f.request('preview',range);await held.entered;if(phase==='settings')await f.store.update(value=>{value.settings.businessName='SYNTHETIC changed before summary';});else await overwriteOriginal(f,saved,value=>{value.events.push({at:base,action:'SYNTHETIC changed before summary',status:'review'});});held.release();const result=await pending;assert.equal(result.status,409,JSON.stringify(result));assert.equal(result.code,'ACCOUNTING_SOURCE_CHANGED');assert.equal(result.summary,undefined);assert.equal(result.previewId,undefined);assert.equal(result.base64,undefined);
});

test('native semantic noops refresh only checked original-file evidence, and final sweeps are bounded per result rather than per source row',async t=>{
 const f=await sources(t),rows=[];for(let n=0;n<30;n++)rows.push(await f.jobs.create(job()));let sweeps=0,reads=0;f.config.getShipments=()=>({...f.jobs,captureAccountingReadGuard(){const original=f.jobs.captureAccountingReadGuard(),guard={};for(const key of ['digest','assertCurrent','forget'])Object.defineProperty(guard,key,{value:original[key]});Object.defineProperty(guard,'read',{value:id=>{reads++;return original.read(id);}});Object.defineProperty(guard,'assertDeliveryCurrent',{value:()=>{sweeps++;return original.assertDeliveryCurrent();}});return guard;}});
 const source=await createAccountingReaderSources(f.config)(range,f.session);assert.equal(reads,30);assert.equal(sweeps,1,'One bounded source completion sweep, not one for every read/row.');await f.jobs.update(rows[0].id,value=>{value.shipment.recipient.name='PRIVATE checked noop';});assert.equal(source.assertDeliveryCurrent(),true);const built=await buildAccountingExportReader(source,range,{capturedAt:base});assert.equal(sweeps,3,'One explicit review check and one renderer final sweep; financial loops remain cheap.');const old=buildAccountingExport(await f.legacy(range,f.session),range,{capturedAt:base});assert.deepEqual(built.bytes,old.bytes);
});

test('a selected original changed during held protected decryption returns the clear source-review error rather than a mixed source or generic500',async t=>{
 const f=await sources(t),saved=await f.jobs.create(job()),held=f.holdDecryption(),pending=f.getSources(range,f.session),rejected=assert.rejects(pending,{code:'ACCOUNTING_SOURCE_CHANGED'});await held.entered;await overwriteOriginal(f,saved,value=>{value.events.push({at:base,action:'SYNTHETIC changed during decryption',status:'review'});});held.release();await rejected;
});
