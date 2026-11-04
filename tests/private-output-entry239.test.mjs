import test from 'node:test';import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,readdir,rm} from 'node:fs/promises';import path from 'node:path';import os from 'node:os';
import {createShippingBrowserFixture,QA_PIN} from './shipping-browser-server.mjs';
import {createApi} from '../lib/api.mjs';import {createStaffStore} from '../lib/staff-store.mjs';import {createStaffService} from '../lib/staff.mjs';import {createImportedLabelsStore} from '../lib/imported-labels-store.mjs';import {importedLabelInput} from './imported-labels-fixtures.mjs';
import {registerContinuityWriteRoot,runContinuityOperation} from '../lib/continuity-context.mjs';
import {normalizeImportedLabel,importedLabelFingerprint} from '../lib/imported-labels.mjs';

async function fixture(t,{disk=false,delayedRead=false}={}){
 const base=await createShippingBrowserFixture({log:()=>{}}),staffStore=await createStaffStore({memory:true}),seed=createStaffService(staffStore),people=[];
 for(const [name,pin]of [['SYNTHETIC private operator A','246810'],['SYNTHETIC private operator B','369852']])people.push(await seed.savePerson({managerUnlocked:true},{requestId:randomUUID(),name,pin,role:'supervisor',active:true}));await seed.configure({managerUnlocked:true},{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:0});
 const root=disk?await mkdtemp(path.join(os.tmpdir(),'shipsimple-private-output239-')):null,key=randomBytes(32),cipher={id:'SYNTHETIC-private-output239',async encrypt(text){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(text),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(text){const b=Buffer.from(text,'base64'),c=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));c.setAuthTag(b.subarray(-16));return Buffer.concat([c.update(b.subarray(12,-16)),c.final()]).toString();}};
 const records=await createImportedLabelsStore(root?{directory:root,cipher,restrictPermissions:false}:{memory:true}),session=base.security.getSession({headers:{}},{setHeader(){}});await base.security.unlock(session,QA_PIN);
 const readEntered=Promise.withResolvers(),releaseRead=Promise.withResolvers(),recordSource=delayedRead?{then(resolve,reject){readEntered.resolve();releaseRead.promise.then(()=>resolve(records),reject);}}:records;
 const api=createApi({store:base.store,security:base.security,staffStore,importedLabelsStore:recordSource,shipmentStore:base.shipmentStore,printer:base.printer,requireStaffIdentity:true,fetchImpl:async()=>{throw Error('No external requests');}});
 t.after(()=>releaseRead.resolve());
 t.after(async()=>{await api.close();if(root){assert.equal(path.dirname(path.resolve(root)),path.resolve(os.tmpdir()));assert.ok(path.basename(root).startsWith('shipsimple-private-output239-'));await rm(root,{recursive:true,force:true});}});
 async function request(route,payload,onBody=async()=>{}){const res={setHeader(){},writeHead(status){this.status=status;},end(value){this.body=JSON.parse(value);}},req={method:payload===undefined?'GET':'POST',headers:{host:'127.0.0.1:45678',origin:'http://127.0.0.1:45678','content-type':'application/json','x-csrf-token':session.csrfToken},async *[Symbol.asyncIterator](){await onBody();yield Buffer.from(JSON.stringify(payload));}};await api(req,res,new URL('http://127.0.0.1:45678'+route),{session});return res;}
 async function signIn(index){assert.equal((await request('/api/staff/sign-in',{staffId:people[index].id,pin:index?'369852':'246810'})).status,200);}
 await signIn(0);return {base,records,session,people,request,signIn,cipher,root,readEntered,releaseRead};
}

for(const route of ['/api/imported-labels','/api/accounting-export/preview'])for(const person of [0,1])test('private output entry rejects '+(person?'another employee':'a new sign-in generation')+' before reading '+route,async t=>{
 const f=await fixture(t),payload=route.includes('accounting')?{from:'2026-01-01',to:'2026-01-02',includeStaff:false}:{requestId:randomUUID(),...importedLabelInput()};
 const result=await f.request(route,payload,()=>f.signIn(person));assert.equal(result.status,409,JSON.stringify({status:result.status,code:result.body.code}));assert.equal(result.body.code,'STAFF_SIGN_IN_CHANGED');assert.equal(f.records.list().length,0);
});

test('a reviewed accounting preview survives scoped requests but never a later sign-in generation',async t=>{
 const f=await fixture(t),preview=await f.request('/api/accounting-export/preview',{from:'2026-01-01',to:'2026-01-02',includeStaff:false});assert.equal(preview.status,200,preview.body.code);
 const payload={previewId:preview.body.previewId,captureFingerprint:preview.body.captureFingerprint,reviewed:true},download=await f.request('/api/accounting-export/download',payload);assert.equal(download.status,200,download.body.code);assert.ok(download.body.bytes>0);
 await f.signIn(0);const stale=await f.request('/api/accounting-export/download',payload);assert.equal(stale.status,409,stale.body.code);assert.equal(stale.body.code,'STAFF_SIGN_IN_CHANGED');
});

test('renewing owner access alone does not cancel an ordinary label import by the same employee',async t=>{
 const f=await fixture(t),result=await f.request('/api/imported-labels',{requestId:randomUUID(),...importedLabelInput()},async()=>{f.base.security.lock(f.session);await f.base.security.unlock(f.session,QA_PIN);});assert.equal(result.status,200,result.body.code);assert.equal(f.records.list()[0].actorName,f.people[0].name);
});

test('an employee switch after the first native page retains its queued outcome and stops the next page',async t=>{
 const f=await fixture(t);let spools=0;
 await f.base.store.update(data=>{data.shipping={...data.shipping,printerName:'SYNTHETIC private Zebra',dpi:203,widthInches:4,heightInches:6,verifiedAt:Date.now()};});
 f.base.printer.listPrinters=async()=>[{name:'SYNTHETIC private Zebra',model:'ZD421',isZebra:true,driverName:'SYNTHETIC ZD421 ZPL',dpi:203}];
 f.base.printer.printZpl=async(_request,options)=>{options.assertCurrent();spools++;await f.signIn(1);return {status:'queued',windowsJobId:700+spools};};
 const label=await f.request('/api/imported-labels',{requestId:randomUUID(),...importedLabelInput({pages:2})});assert.equal(label.status,200,label.body.code);const requestId=randomUUID(),payload={requestId,confirmed:true,reprint:false,printerChecked:false},result=await f.request('/api/imported-labels/'+label.body.id+'/print',payload);
 assert.equal(result.status,409,result.body.code);assert.equal(spools,1);const original=f.records.get(label.body.id),attempt=original.attempts[0];assert.equal(attempt.id,requestId);assert.equal(attempt.actorName,f.people[0].name);assert.equal(attempt.pages[0].status,'queued');assert.equal(attempt.pages[0].windowsJobId,701);assert.notEqual(attempt.pages[1].status,'queued');
 await f.signIn(0);const repeated=await f.request('/api/imported-labels/'+label.body.id+'/print',payload);assert.equal(repeated.status,200,repeated.body.code);assert.equal(spools,1,'Original retry only reads its earlier saved attempt');
});

test('an imported original cannot commit under a later employee after protected encryption',async t=>{
 const f=await fixture(t,{disk:true}),encrypt=f.cipher.encrypt.bind(f.cipher);let switched=false;f.cipher.encrypt=async value=>{const sealed=await encrypt(value);if(!switched){switched=true;await f.signIn(1);}return sealed;};
 const result=await f.request('/api/imported-labels',{requestId:randomUUID(),...importedLabelInput()});assert.equal(switched,true);assert.equal(result.status,409,JSON.stringify({status:result.status,code:result.body.code}));assert.equal(result.body.code,'STAFF_SIGN_IN_CHANGED');assert.equal(f.records.list().length,0);assert.equal((await readdir(f.root)).some(name=>name.endsWith('.protected.json')),false);
});

test('an original-label read cannot adopt a replacement employee while its protected store opens',{timeout:10000},async t=>{
 const f=await fixture(t,{delayedRead:true}),pending=f.request('/api/imported-labels');await f.readEntered.promise;await f.signIn(1);f.releaseRead.resolve();const result=await pending;assert.equal(result.status,409,result.body.code);assert.equal(result.body.code,'STAFF_SIGN_IN_CHANGED');assert.equal(result.body.labels,undefined);
});

test('the final imported-original write checks the original employee after the continuity record lock',{timeout:10000},async t=>{
 const f=await fixture(t,{disk:true}),entered=Promise.withResolvers(),release=Promise.withResolvers(),controller={assertWritable(){},async lockRecordWrite(){entered.resolve();await release.promise;return ()=>{};}},unregister=registerContinuityWriteRoot(f.root,controller);t.after(()=>{release.resolve();unregister();});
 const pending=runContinuityOperation(controller,{},()=>f.request('/api/imported-labels',{requestId:randomUUID(),...importedLabelInput()}));await entered.promise;await f.signIn(1);release.resolve();const result=await pending;assert.equal(result.status,409,result.body.code);assert.equal(result.body.code,'STAFF_SIGN_IN_CHANGED');assert.equal(f.records.list().length,0);assert.equal((await readdir(f.root)).some(name=>name.endsWith('.protected.json')),false);
});

test('an idempotent saved-file POST cannot reveal the original after a lazy store read and employee switch',{timeout:10000},async t=>{
 const f=await fixture(t,{delayedRead:true}),requestId=randomUUID(),payload={requestId,...importedLabelInput()},normalized=normalizeImportedLabel(payload,{dpi:203}),at='2026-11-04T12:00:00.000Z';
 await f.records.create({version:1,id:requestId,createdAt:at,updatedAt:at,actorName:'SYNTHETIC original operator',fingerprint:importedLabelFingerprint(normalized),...normalized,attempts:[]});
 const pending=f.request('/api/imported-labels',payload);await f.readEntered.promise;await f.signIn(1);f.releaseRead.resolve();const result=await pending;
 assert.equal(result.status,409,result.body.code);assert.equal(result.body.code,'STAFF_SIGN_IN_CHANGED');assert.equal(result.body.filename,undefined);assert.equal(f.records.list().length,1);
});
