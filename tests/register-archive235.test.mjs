import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,mkdir,readFile,writeFile,readdir,rm,unlink} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createRegisterStore,REGISTER_FORMAT} from '../lib/register-store.mjs';
import {createPrinterRoutingApi} from '../lib/printer-routing.mjs';
import {readSales, readSaleReceipt} from '../lib/financial-queries.mjs';
import {receiptPrinterFixture} from './receipt-reprint-fixture.mjs';
import {REGISTER_CHECKPOINT_V3_FORMAT,registerHistoryDigest,registerProtectedDigest,readRegisterCheckpoint,writeRegisterCheckpoint,buildRegisterCheckpoint,createRegisterPortableSeal,validateRegisterHistoryRecords,materializeRegisterCheckpoint,validateRegisterCheckpoint} from '../lib/register-history.mjs';
import {REGISTER_ARCHIVE_FORMAT,REGISTER_ARCHIVE_LIMITS,readRegisterArchiveEntries,buildRegisterArchiveBlock,registerArchiveReference,validateRegisterArchiveFamily,validateRegisterEvent,assertRegisterArchiveCapacity} from '../lib/register-archive.mjs';
import {initialRegisterState} from '../lib/register.mjs';
import {createStore} from '../lib/store.mjs';
import {registerContinuityWriteRoot,runContinuityOperation} from '../lib/continuity-context.mjs';
import {createContinuitySource} from '../lib/continuity-source.mjs';
import {createContinuityReplica} from '../lib/continuity-replica.mjs';
import {createContinuitySigningIdentity,continuityGenesis,createContinuityHead,signContinuityProof} from '../lib/continuity-core.mjs';

const request=patch=>({requestId:randomUUID(),...patch});
const actor={kind:'staff',staffId:randomUUID(),name:'Synthetic owner',role:'supervisor'},stationId=randomUUID();
const archiving=patch=>request({actor,stationId,stationName:'Synthetic register',...patch});
const guard={authorizeNow:()=>true};
const business=()=>({businessName:'ISOLATED ARCHIVE FIXTURE',origin:{timeZone:'America/Los_Angeles'}});
function cipher(){const key=randomBytes(32);return {id:'isolated-archive-aes-gcm',async encrypt(value){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(value),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(value){const bytes=Buffer.from(value,'base64'),d=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));d.setAuthTag(bytes.subarray(-16));return Buffer.concat([d.update(bytes.subarray(12,-16)),d.final()]).toString();}};}
async function temporary(t){const directory=await mkdtemp(path.join(os.tmpdir(),'shipsimple-archive235-isolated-'));t.after(async()=>{const resolved=path.resolve(directory);if(!resolved.startsWith(path.join(os.tmpdir(),'shipsimple-archive235-isolated-')))throw Error('Unexpected cleanup target');await rm(resolved,{recursive:true,force:true});});return directory;}
async function fixture(t,{secure=cipher(),sales=3}={}){const directory=await temporary(t),options={directory,cipher:secure,checkpointCipher:secure,restrictPermissions:false,business},register=await createRegisterStore(options);await register.configure(request({expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(name=>[name,{exempt:true}]))}));const receipts=[];for(let i=0;i<sales;i++)receipts.push(await sale(register));return {directory,options,secure,register,receipts};}
async function sale(register){let cart=await register.createCart(request());cart=await register.addService(cart.id,request({expectedRevision:cart.revision,name:'Synthetic service',amountCents:100}));return register.pay(cart.id,request({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:100}));}
async function hotRecords(f){const entries=[];for(const name of await readdir(path.join(f.directory,'events'))){if(!name.endsWith('.protected.json'))continue;const bytes=await readFile(path.join(f.directory,'events',name)),envelope=JSON.parse(bytes);entries.push({path:'register/events/'+name,data:JSON.parse(await f.secure.decrypt(envelope.ciphertext)),protectedSha256:registerProtectedDigest(bytes)});}return entries;}

test('owner archive preserves original receipts, raw bytes, open sale and idempotent request across reopen',async t=>{
 const f=await fixture(t),cart=await f.register.createCart(request()),before=f.register.read(),originals=await hotRecords(f),input=archiving({...f.register.historyArchiveStatus(),expectedSequence:f.register.historyArchiveStatus().sequence,expectedHash:f.register.historyArchiveStatus().headHash});
 const result=await f.register.archiveHistory(input,guard);assert.equal(result.archivedActions,originals.length);assert.deepEqual(f.register.read(),before);assert.equal(f.register.storageMetrics().journalActions,0);
 const cp=await readRegisterCheckpoint({directory:f.directory,cipher:f.secure});assert.equal(cp.version,3);assert.equal(cp.entries.length,0);assert.equal(cp.historyActions[0].actor.staffId,actor.staffId);assert.equal(cp.historyActions[0].stationId,stationId);for(const record of originals)assert.equal(registerProtectedDigest(await readFile(path.join(f.directory,'events',record.data.id+'.protected.json'))),record.protectedSha256);
 const reopened=await createRegisterStore(f.options);assert.deepEqual(reopened.read(),before);assert.equal(reopened.cart(cart.id).status,'open');await sale(reopened);assert.deepEqual(await reopened.archiveHistory(input,guard),result);await assert.rejects(reopened.archiveHistory({...input,stationName:'Different register'},guard),{code:'REGISTER_ARCHIVE_REQUEST_CONFLICT'});assert.equal(Object.keys(reopened.read().sales).length,4);
 const next=await reopened.archiveHistory(archiving(),guard);assert.equal(next.archivedActions,3);const twice=await createRegisterStore(f.options);assert.equal(twice.historyArchiveStatus().archivedJournalActions,originals.length+3);assert.equal(twice.historyArchiveStatus().journalActions,0);
});

test('compact sale rows retain tender and full refund totals across archival and reopen', async t => {
  const f = await fixture(t, {sales: 1}), original = f.receipts[0];
  await f.register.refund(original.id, request({
    lines: [{lineId: original.lines[0].id, quantity: 1}], reason: 'Synthetic archive refund',
  }));
  const receipt = await readSaleReceipt(f.register, original.id);
  await f.register.archiveHistory(archiving(), guard);
  const reopened = await createRegisterStore(f.options);
  const result = await readSales(reopened, {compact: true, query: original.receiptNumber});
  assert.equal(result.sales.length, 1);
  assert.equal(result.sales[0].id, original.id);
  assert.equal(result.sales[0].totalCents, original.totalCents);
  assert.equal(result.sales[0].refundedTotalCents, original.totalCents);
  assert.deepEqual(result.sales[0].methods, ['cash']);
  assert.deepEqual(await readSaleReceipt(reopened, original.id), receipt);
});

test('a reopened archive reprints the original cash receipt without a new payment, refund, or drawer pulse', async t => {
  const f = await fixture(t, {sales: 1}), original = f.receipts[0];
  await f.register.archiveHistory(archiving(), guard);
  const reopened = await createRegisterStore(f.options), history = reopened.historyArchiveStatus(), before = reopened.read();
  const spool = receiptPrinterFixture();
  const router = createPrinterRoutingApi({
    store: {read: () => ({printerRouting: spool.routing})}, security: {rateLimit() {}},
    getRegisterStore: () => ({financialSnapshot: options => reopened.financialSnapshot(options),
      read: () => assert.fail('Reprinting must use the original financial reader')}),
    listPrintersImpl: spool.printer.listPrinters, sendRawImpl: spool.printer.sendRawPrinterBytes,
  });
  const route = new URL('/api/printer-routing/print-sale', 'http://localhost');
  const res = {writeHead: code => assert.equal(code, 200), end: body => assert.equal(JSON.parse(body).kickedDrawer, false)};
  for (const saleId of [original.id, original.receiptNumber]) await router.handle({method:'POST'},res,route,{}, {saleId});
  assert.equal(spool.jobs.length, 2);
  assert.equal(spool.jobs[0].dataBase64, spool.jobs[1].dataBase64);
  assert.ok(Buffer.from(spool.jobs[0].dataBase64, 'base64').toString('latin1').includes(original.receiptNumber));
  assert.deepEqual(reopened.historyArchiveStatus(), history);
  assert.deepEqual(reopened.read(), before);
});

test('archived originals may be absent, while changed retained originals and missing or corrupt committed blocks stop reopen',async t=>{
 for(const damage of ['missing-raw','changed-raw','missing-block','changed-block']){const f=await fixture(t),records=await hotRecords(f);await f.register.archiveHistory(archiving(),guard);const cp=await readRegisterCheckpoint({directory:f.directory,cipher:f.secure}),raw=path.join(f.directory,'events',records[0].data.id+'.protected.json'),block=path.join(f.directory,'history',cp.archives[0].id+'.protected.json');if(damage==='missing-raw')await unlink(raw);if(damage==='changed-raw')await writeFile(raw,(await readFile(raw,'utf8'))+' ');if(damage==='missing-block')await unlink(block);if(damage==='changed-block')await writeFile(block,'damaged synthetic block');if(damage==='missing-raw')assert.deepEqual((await createRegisterStore(f.options)).read(),f.register.read());else await assert.rejects(createRegisterStore(f.options),{code:'REGISTER_STORAGE_UNAVAILABLE'});}
});

test('owner loss at final checkpoint commit preserves old pointer, journal and prepared blobs; retry succeeds',async t=>{
 const base=cipher();let deny=false;const secure={...base,async encrypt(value){const data=JSON.parse(value);if(data.version===3&&data.parts)deny=true;return base.encrypt(value);}};const f=await fixture(t,{secure}),before=f.register.read(),check=()=>{if(deny)throw Object.assign(Error('Synthetic sign-out'),{code:'SYNTHETIC_SIGN_OUT'});};await assert.rejects(f.register.archiveHistory(archiving(),{authorizeNow:check}),{code:'SYNTHETIC_SIGN_OUT'});assert.deepEqual(f.register.read(),before);assert.equal(f.register.historyArchiveStatus().archivedJournalActions,0);assert.equal((await readdir(path.join(f.directory,'history'))).length,1);assert.deepEqual((await createRegisterStore(f.options)).read(),before);deny=false;secure.encrypt=base.encrypt;await f.register.archiveHistory(archiving(),{authorizeNow:check});assert.equal((await readdir(path.join(f.directory,'history'))).length,2);assert.deepEqual((await createRegisterStore(f.options)).read(),before);
});

test('portable V3 reconstructs every financial record under an independent cipher without old raw files',async t=>{
 const f=await fixture(t,{sales:42});await f.register.archiveHistory(archiving(),guard);await sale(f.register);const full=await readRegisterCheckpoint({directory:f.directory,cipher:f.secure}),archives=await readRegisterArchiveEntries({directory:f.directory,cipher:f.secure,checkpoint:full}),seal=createRegisterPortableSeal(full),hot=(await hotRecords(f)).filter(row=>row.data.sequence>seal.archivedSequence);assert.deepEqual(validateRegisterHistoryRecords({events:hot,checkpoint:seal,archives}).state,f.register.read());const cp=materializeRegisterCheckpoint({events:hot,checkpoint:seal,archives});
 const directory=path.join(f.directory,'replacement'),replacement=cipher();await mkdir(path.join(directory,'history'),{recursive:true});await mkdir(path.join(directory,'events'));for(const entry of archives)await writeFile(path.join(directory,entry.path.slice('register/'.length)),JSON.stringify({format:REGISTER_ARCHIVE_FORMAT,cipher:replacement.id,ciphertext:await replacement.encrypt(JSON.stringify(entry.data))}));for(const entry of hot)await writeFile(path.join(directory,entry.path.slice('register/'.length)),JSON.stringify({format:REGISTER_FORMAT,cipher:replacement.id,ciphertext:await replacement.encrypt(JSON.stringify(entry.data))}));await writeRegisterCheckpoint({directory,cipher:replacement,state:cp.state,sequence:cp.sequence,hash:cp.headHash,entries:cp.entries,version:3,archives:cp.archives,archivedSequence:cp.archivedSequence,archivedHeadHash:cp.archivedHeadHash,historyActions:cp.historyActions});const restored=await createRegisterStore({...f.options,directory,cipher:replacement,checkpointCipher:replacement});assert.deepEqual(restored.read(),f.register.read());assert.deepEqual(restored.sale(f.receipts[0].id),f.receipts[0]);
});

test('archive and checkpoint seals reject gaps, counterfeit records, duplicate IDs, orphan inputs and altered derived state',async t=>{
 const f=await fixture(t);await f.register.archiveHistory(archiving(),guard);const cp=await readRegisterCheckpoint({directory:f.directory,cipher:f.secure}),archives=await readRegisterArchiveEntries({directory:f.directory,cipher:f.secure,checkpoint:cp});assert.deepEqual(validateRegisterHistoryRecords({events:[],checkpoint:cp,archives}).state,f.register.read());
 for(const mutate of [v=>v.archives[0].firstSequence++,v=>v.archives[0].sha256='0'.repeat(64),v=>v.historyActions[0].toSequence--,v=>v.historyActions[0].actor.kind='disabled']){const damaged=structuredClone(cp);mutate(damaged);assert.throws(()=>validateRegisterHistoryRecords({events:[],checkpoint:damaged,archives}));}
 const changed=structuredClone(cp);changed.state.settings.receiptFooter='Counterfeit';changed.stateHash=registerHistoryDigest(changed.state);changed.stateBytes=Buffer.byteLength(JSON.stringify(changed.state));assert.throws(()=>validateRegisterHistoryRecords({events:[],checkpoint:changed,archives}),{code:'REGISTER_STORAGE_UNAVAILABLE'});
 assert.throws(()=>validateRegisterArchiveFamily({checkpoint:cp,archives:[...archives,...archives]}));const orphan=structuredClone(archives[0]);orphan.path='register/history/'+randomUUID()+'.protected.json';orphan.data.id=orphan.path.split('/').at(-1).slice(0,-15);assert.throws(()=>validateRegisterArchiveFamily({checkpoint:cp,archives:[...archives,orphan]}));
 const invalid=structuredClone(cp);invalid.entries=[{id:randomUUID(),sequence:cp.sequence,eventHash:cp.headHash,protectedSha256:'1'.repeat(64)}];assert.throws(()=>validateRegisterCheckpoint(invalid));
});

test('100000 archived logical events free the hot limit and sequence100001 uses explicit V2 event payload',async t=>{
 const rootDirectory=await temporary(t),businessDirectory=path.join(rootDirectory,'business'),directory=path.join(businessDirectory,'register'),secure=cipher(),store=await createStore({directory:businessDirectory,cipher:secure,restrictPermissions:false}),memory=await createRegisterStore({memory:true,business});await store.update(next=>{next.settings.businessName='Synthetic large archive';});await memory.configure(request({expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(name=>[name,{exempt:true}]))}));const receipts=[];for(let i=0;i<42;i++)receipts.push(await sale(memory));const refunded=await memory.refund(receipts[0].id,request({lines:[{lineId:receipts[0].lines[0].id,quantity:1}],method:'cash',reason:'Synthetic old receipt refund'}));const state=memory.read(),records=memory.journal().map(event=>({event,protectedSha256:event.hash}));let hash=records.at(-1).event.hash;for(let sequence=records.length+1;sequence<=100000;sequence++){const content={version:1,id:randomUUID(),sequence,createdAt:1,previousHash:hash,patch:{settings:{...state.settings}}},event={...content,hash:registerHistoryDigest(content)};hash=event.hash;records.push({event,protectedSha256:event.hash});}
 const blocks=[];for(let i=0;i<records.length;i+=5000)blocks.push(buildRegisterArchiveBlock({records:records.slice(i,i+5000),previousHeadHash:i?records[i-1].event.hash:'',createdAt:1}));const refs=blocks.map(registerArchiveReference),action={...archiving(),requestFingerprint:'1'.repeat(64),at:1,fromSequence:1,toSequence:100000,archiveIds:refs.map(row=>row.id),reason:''};delete action.requestId;action.requestId=randomUUID();const cp=buildRegisterCheckpoint({state,sequence:100000,hash,entries:[],version:3,archives:refs,archivedSequence:100000,archivedHeadHash:hash,historyActions:[action]});await mkdir(path.join(directory,'history'),{recursive:true});for(const block of blocks)await writeFile(path.join(directory,'history',block.id+'.protected.json'),JSON.stringify({format:REGISTER_ARCHIVE_FORMAT,cipher:secure.id,ciphertext:await secure.encrypt(JSON.stringify(block))}));await writeRegisterCheckpoint({directory,cipher:secure,state,sequence:cp.sequence,hash:cp.headHash,entries:[],version:3,archives:refs,archivedSequence:cp.archivedSequence,archivedHeadHash:cp.archivedHeadHash,historyActions:cp.historyActions});const register=await createRegisterStore({directory,cipher:secure,restrictPermissions:false,business});assert.equal(register.storageMetrics().journalActions,0);await register.configure(request({expectedRevision:state.settings.revision,taxRules:Object.fromEntries(['products','packing','postage','services'].map(name=>[name,{exempt:true}]))}));const names=await readdir(path.join(directory,'events'));assert.equal(names.length,1);const envelope=JSON.parse(await readFile(path.join(directory,'events',names[0]))),event=JSON.parse(await secure.decrypt(envelope.ciphertext));assert.equal(event.version,2);assert.equal(event.sequence,100001);assert.equal(validateRegisterEvent(event).previousHash,hash);assert.throws(()=>validateRegisterEvent({...event,version:1}));assert.equal(register.historyArchiveStatus().journalActions,1);assert.ok(refs.reduce((sum,row)=>sum+row.clearBytes,0)<=REGISTER_ARCHIVE_LIMITS.totalClearBytes);assert.equal(Object.keys(register.read().sales).length,42);assert.equal(register.read().refunds[refunded.id].saleId,receipts[0].id);
 const source=createContinuitySource({directory:businessDirectory,cipher:secure}),delta=await source.capture({force:true}),identity=createContinuitySigningIdentity(),witness=createContinuitySigningIdentity(),clusterId=randomUUID(),replacement=cipher(),replica=await createContinuityReplica({directory:path.join(rootDirectory,'replica'),clusterId,nodeId:randomUUID(),privateKey:identity.privateKey,witnessPublicKey:witness.publicKey,cipher:replacement,restrictPermissions:false}),head=createContinuityHead({clusterId,term:1,sequence:1,previousHash:continuityGenesis(clusterId).hash,manifestHash:delta.manifestHash,requestId:randomUUID(),requestFingerprint:'a'.repeat(64),createdAt:1}),proof=signContinuityProof('witness',{type:'commit',clusterId,head},witness.privateKey);await replica.stage({head,delta});await replica.confirm({proof});const target=path.join(rootDirectory,'promoted');await replica.materialize({headHash:head.hash,targetDirectory:target});const promoted=await createRegisterStore({directory:path.join(target,'register'),cipher:replacement,restrictPermissions:false,business});assert.deepEqual(promoted.read(),register.read());assert.equal(promoted.sale(receipts[0].id).refunds[0].id,refunded.id);assert.equal(promoted.historyArchiveStatus().archivedJournalActions,100000);assert.equal((await readdir(path.join(target,'register','events'))).length,1);assert.ok(store.read().settings.businessName!==undefined);
});

test('archive refuses missing or asynchronous owner authorization and stale previews without changing state',async t=>{
 const f=await fixture(t),before=f.register.read();await assert.rejects(f.register.archiveHistory(archiving()),{code:'REGISTER_ARCHIVE_OWNER_REQUIRED'});await assert.rejects(f.register.archiveHistory(archiving(),{authorizeNow:async()=>true}),{code:'REGISTER_ARCHIVE_OWNER_REQUIRED'});await assert.rejects(f.register.archiveHistory(archiving({expectedSequence:999}),guard),{code:'REGISTER_ARCHIVE_CHANGED'});assert.deepEqual(f.register.read(),before);assert.equal(f.register.historyArchiveStatus().archivedJournalActions,0);
});


test('owner and station guards run after the awaited continuity record lock before publishing the archive pointer',async t=>{
 for(const changed of ['owner','station']){const f=await fixture(t),rows=(await hotRecords(f)).sort((a,b)=>a.data.sequence-b.data.sequence),proofs=rows.map(row=>({id:row.data.id,sequence:row.data.sequence,eventHash:row.data.hash,protectedSha256:row.protectedSha256}));await writeRegisterCheckpoint({directory:f.directory,cipher:f.secure,state:f.register.read(),sequence:rows.length,hash:rows.at(-1).data.hash,entries:proofs});const filename=path.join(f.directory,'checkpoint.protected.json'),original=await readFile(filename);let allowed=true,locks=0,released=0;const controller={assertWritable(){},async lockRecordWrite(){locks++;await Promise.resolve();if(locks===4)allowed=false;return()=>released++;}},unregister=registerContinuityWriteRoot(f.directory,controller);try{await assert.rejects(runContinuityOperation(controller,{},()=>f.register.archiveHistory(archiving(),{authorizeNow:()=>{if(!allowed)throw Object.assign(Error('Synthetic '+changed+' revoked while waiting'),{code:'SYNTHETIC_REVOKED'});}})),{code:'SYNTHETIC_REVOKED'});assert.equal(locks,4);assert.equal(released,4);assert.deepEqual(await readFile(filename),original);assert.equal(f.register.historyArchiveStatus().archivedJournalActions,0);}finally{unregister();}assert.deepEqual((await createRegisterStore(f.options)).read(),f.register.read());}
});


test('archive capacity checks each existing bound without mutating records or raising a limit',()=>{
 const make=(i,patch={})=>({id:randomUUID(),sha256:'a'.repeat(64),eventCount:1,firstSequence:i+1,lastSequence:i+1,previousHeadHash:i?'b'.repeat(64):'',headHash:'b'.repeat(64),clearBytes:1,compressedBytes:1,...patch});
 const cases=[Array.from({length:129},(_,i)=>make(i)),Array.from({length:5},(_,i)=>make(i,{clearBytes:8*1024*1024,compressedBytes:8*1024*1024})),Array.from({length:17},(_,i)=>make(i,{clearBytes:8*1024*1024,compressedBytes:1}))];for(const refs of cases){const before=structuredClone(refs);assert.throws(()=>assertRegisterArchiveCapacity(refs),{code:'REGISTER_ARCHIVE_CAPACITY'});assert.deepEqual(refs,before);}const boundary=Array.from({length:16},(_,i)=>make(i,{clearBytes:8*1024*1024,compressedBytes:2*1024*1024}));assert.equal(assertRegisterArchiveCapacity(boundary).clearBytes,128*1024*1024);assert.equal(assertRegisterArchiveCapacity(boundary).compressedBytes,32*1024*1024);assert.equal(REGISTER_ARCHIVE_LIMITS.blocks,128);assert.equal(REGISTER_ARCHIVE_LIMITS.hotEvents,100000);assert.throws(()=>assertRegisterArchiveCapacity(boundary,Array(129).fill({})),{code:'REGISTER_ARCHIVE_CAPACITY'});
});
