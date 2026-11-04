import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,lstat,realpath,readFile,rm} from 'node:fs/promises';
import {randomBytes,randomUUID,createCipheriv,createDecipheriv,createHash} from 'node:crypto';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {createShipmentStore,createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {registerContinuityWriteRoot,runContinuityOperation} from '../lib/continuity-context.mjs';

const sha=value=>createHash('sha256').update(value).digest('hex');
const record=()=>({id:randomUUID(),quoteId:randomUUID(),carrier:'ups',status:'void_requested',serviceName:'SYNTHETIC Ground',customerTotalCents:1200,carrierEstimateCents:1000,printStatus:'not_printed',shipment:{recipient:{name:'SYNTHETIC ORIGINAL RECIPIENT'}},labels:[],documents:[],events:[]});
function cipher(){const key=randomBytes(32);return {id:'synthetic-cancellation-s05-aes',async encrypt(value){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(value,'utf8'),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(value){const raw=Buffer.from(value,'base64'),c=createDecipheriv('aes-256-gcm',key,raw.subarray(0,12));c.setAuthTag(raw.subarray(-16));return Buffer.concat([c.update(raw.subarray(12,-16)),c.final()]).toString('utf8');}};}
async function owned(t){const root=await mkdtemp(path.join(tmpdir(),'shipsimple-cancellation-native-s05-')),identity=await lstat(root);assert.equal(await realpath(root),root);assert.equal(identity.isSymbolicLink(),false);t.after(async()=>{const current=await lstat(root);assert.equal(current.ino,identity.ino);assert.equal(current.dev,identity.dev);assert.equal(current.isSymbolicLink(),false);assert.equal(await realpath(root),root);await rm(root,{recursive:true,force:true});await assert.rejects(lstat(root),{code:'ENOENT'});});return {root,directory:path.join(root,'shipments'),cipher:cipher()};}

for(const phase of [1,2])test('source/employee revocation during protected encryption '+phase+' keeps the original record and an honest recoverable index',async t=>{
 const o=await owned(t),storage=await createShipmentStore({...o,restrictPermissions:false}),original=await storage.create(record()),filename=path.join(o.directory,original.id+'.protected.json'),indexFile=path.join(o.directory,'index.protected.json'),before=await readFile(filename),beforeIndex=await readFile(indexFile),encrypt=o.cipher.encrypt;let calls=0,alive=true;
 o.cipher.encrypt=async value=>{const result=await encrypt(value);if(++calls===phase)alive=false;return result;};
 await assert.rejects(storage.update(original.id,next=>{next.message='SYNTHETIC new observation';},{authorizeNow:()=>alive}),{code:'SHIPMENT_AUTHORIZATION_REQUIRED'});
 assert.equal(sha(await readFile(filename)),sha(before));
 if(phase===1)assert.equal(sha(await readFile(indexFile)),sha(beforeIndex));else{const envelope=JSON.parse(await readFile(indexFile,'utf8')),index=JSON.parse(await o.cipher.decrypt(envelope.ciphertext));assert.equal(index.records[0].storageStatus,'incomplete');}
 o.cipher.encrypt=encrypt;const reopened=await createShipmentStore({...o,restrictPermissions:false});assert.equal((await reopened.get(original.id)).message,undefined);assert.equal((await reopened.list())[0].storageStatus,undefined);
});
for(const phase of [1,2])test('original authorization is checked after continuity native-lock wait '+phase,async t=>{
 const o=await owned(t),storage=await createShipmentStore({...o,restrictPermissions:false}),original=await storage.create(record()),filename=path.join(o.directory,original.id+'.protected.json'),before=await readFile(filename);let calls=0,alive=true;const operation={open:true},controller={assertWritable(op){assert.equal(op,operation);},async lockRecordWrite(op){assert.equal(op,operation);if(++calls===phase)alive=false;return ()=>{};}},remove=registerContinuityWriteRoot(o.directory,controller);t.after(remove);
 await assert.rejects(runContinuityOperation(controller,operation,()=>storage.update(original.id,next=>{next.message='SYNTHETIC refused observation';},{authorizeNow:()=>alive})),{code:'SHIPMENT_AUTHORIZATION_REQUIRED'});
 assert.equal(sha(await readFile(filename)),sha(before));remove();const reopened=await createShipmentStore({...o,restrictPermissions:false});assert.equal((await reopened.get(original.id)).message,undefined);
});
test('known accepted record and final index survive employee loss immediately after native publication',async t=>{
 const o=await owned(t),storage=await createShipmentStore({...o,restrictPermissions:false}),original=await storage.create(record());let calls=0,alive=true;const operation={open:true},controller={assertWritable(op){assert.equal(op,operation);},async lockRecordWrite(){const phase=++calls;return ()=>{if(phase===2)alive=false;};}},remove=registerContinuityWriteRoot(o.directory,controller);t.after(remove);
 const accepted=await runContinuityOperation(controller,operation,()=>storage.update(original.id,next=>{next.message='SYNTHETIC known accepted observation';},{authorizeNow:()=>alive}));assert.equal(alive,false);assert.equal(calls,3);assert.equal(accepted.message,'SYNTHETIC known accepted observation');remove();const reopened=await createShipmentStore({...o,restrictPermissions:false});assert.equal((await reopened.get(original.id)).message,accepted.message);assert.equal((await reopened.list())[0].storageStatus,undefined);
 // Existing trusted carrier/native-outcome callers do not acquire this new
 // optional live-actor check after an external effect has already happened.
 await reopened.update(original.id,next=>{next.message='SYNTHETIC retained original provider result';});assert.equal((await reopened.get(original.id)).message,'SYNTHETIC retained original provider result');
});
test('memory updates reject an asynchronous proof and recheck after an awaited mutator',async()=>{
 const storage=createMemoryShipmentStore(),original=await storage.create(record());let alive=true;
 await assert.rejects(storage.update(original.id,async next=>{next.message='SYNTHETIC denied';await Promise.resolve();alive=false;},{authorizeNow:()=>alive}),{code:'SHIPMENT_AUTHORIZATION_REQUIRED'});assert.equal((await storage.get(original.id)).message,undefined);
 await assert.rejects(storage.update(original.id,next=>{next.message='SYNTHETIC denied';},{authorizeNow:()=>({then(_resolve,reject){reject(Error('Synthetic asynchronous authorization'));}})}),{code:'SHIPMENT_AUTHORIZATION_REQUIRED'});await new Promise(resolve=>setImmediate(resolve));assert.equal((await storage.get(original.id)).message,undefined);
});
