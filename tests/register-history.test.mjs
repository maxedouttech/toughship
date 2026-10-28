import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,mkdir,readFile,writeFile,readdir,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createRegisterStore,replayRegisterEvents,REGISTER_FORMAT} from '../lib/register-store.mjs';
import {REGISTER_CHECKPOINT_FORMAT,REGISTER_CHECKPOINT_V2_FORMAT,MAX_REGISTER_CHECKPOINT_BYTES,MAX_REGISTER_DERIVED_STATE_BYTES,buildRegisterCheckpoint,validateRegisterCheckpoint,validateRegisterHistoryRecords,rebindRegisterCheckpoint,replayRegisterCheckpointTail,applyRegisterEvent,readRegisterCheckpoint,writeRegisterCheckpoint,createRegisterPortableSeal,registerProtectedDigest,registerHistoryDigest} from '../lib/register-history.mjs';

const request=patch=>({requestId:randomUUID(),...patch});
const rules=Object.fromEntries(['products','packing','postage','services'].map(name=>[name,{exempt:true}]));
const business=()=>({businessName:'ISOLATED HISTORY FIXTURE',origin:{timeZone:'America/Los_Angeles'}});
const cash=cart=>request({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents});
function cipher(){const key=randomBytes(32);return {id:'isolated-history-aes-gcm',async encrypt(value){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(value),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(value){const bytes=Buffer.from(value,'base64'),d=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));d.setAuthTag(bytes.subarray(-16));return Buffer.concat([d.update(bytes.subarray(12,-16)),d.final()]).toString('utf8');}};}
async function temporary(t){const directory=await mkdtemp(path.join(os.tmpdir(),'shipsimple-history-isolated-'));t.after(async()=>{if(!path.resolve(directory).startsWith(path.join(os.tmpdir(),'shipsimple-history-isolated-')))throw Error('Unexpected fixture cleanup target');await rm(directory,{recursive:true,force:true});});return directory;}
async function configure(register){await register.configure(request({expectedRevision:0,taxRules:rules}));await register.saveCatalog(request({expectedRevision:0,items:[]}));}
async function sale(register){let cart=await register.createCart(request());cart=await register.addService(cart.id,request({expectedRevision:cart.revision,name:'PRIVATE ISOLATED HISTORY SERVICE',amountCents:100}));return register.pay(cart.id,cash(cart));}
async function fixture(t,{sales=42,secure=cipher()}={}){const directory=await temporary(t),options={directory,cipher:secure,restrictPermissions:false,business};const register=await createRegisterStore(options);await configure(register);const receipts=[];for(let i=0;i<sales;i++)receipts.push(await sale(register));return {directory,options,register,receipts,secure};}
async function checkpoint(f){const envelope=JSON.parse(await readFile(path.join(f.directory,'checkpoint.protected.json'),'utf8'));assert.ok([REGISTER_CHECKPOINT_FORMAT,REGISTER_CHECKPOINT_V2_FORMAT].includes(envelope.format));return readRegisterCheckpoint({directory:f.directory,cipher:f.secure});}
async function records(f){const directory=path.join(f.directory,'events'),result=[];for(const name of await readdir(directory)){if(!name.endsWith('.protected.json'))continue;const bytes=await readFile(path.join(directory,name)),envelope=JSON.parse(bytes.toString());result.push({path:'register/events/'+name,data:JSON.parse(await f.secure.decrypt(envelope.ciphertext)),protectedSha256:registerProtectedDigest(bytes)});}return result.sort((a,b)=>a.data.sequence-b.data.sequence);}

test('checkpoint keeps all original paid records and reopens with one cache decrypt plus fully validated tail',async t=>{
  const f=await fixture(t),cp=await checkpoint(f);assert.equal(cp.sequence,128);assert.equal((await readdir(path.join(f.directory,'events'))).length,128);assert.equal(JSON.stringify(JSON.parse(await readFile(path.join(f.directory,'checkpoint.protected.json'),'utf8'))).includes('PRIVATE ISOLATED'),false);
  const tail=await sale(f.register);let singles=0,batches=0;const counted={...f.secure,async decrypt(value){singles++;return f.secure.decrypt(value);},async decryptMany(values){batches++;return Promise.all(values.map(f.secure.decrypt));}};
  const reopened=await createRegisterStore({...f.options,cipher:counted,checkpointCipher:counted});assert.equal(reopened.sale(tail.id).totalCents,100);assert.equal(Object.keys(reopened.read().sales).length,43);assert.equal(singles,3);assert.equal(batches,1);assert.equal(reopened.historyStatus().sequence,128);assert.deepEqual(reopened.sale(f.receipts[0].id),f.register.sale(f.receipts[0].id));
});

test('legacy journal without a checkpoint fully replays and creates its first bounded cache',async t=>{
  const directory=await temporary(t),secure=cipher(),memory=await createRegisterStore({memory:true,business});await configure(memory);for(let i=0;i<43;i++)await sale(memory);const events=memory.journal(),eventDirectory=path.join(directory,'events');let head='';for(const event of events){if(event.patch.settings)delete event.patch.settings.requireOpenTill;event.previousHash=head;const{hash,...content}=event;event.hash=registerHistoryDigest(content);head=event.hash;}await mkdir(eventDirectory);
  for(const event of events)await writeFile(path.join(eventDirectory,event.id+'.protected.json'),JSON.stringify({format:REGISTER_FORMAT,cipher:secure.id,ciphertext:await secure.encrypt(JSON.stringify(event))}));
  const register=await createRegisterStore({directory,cipher:secure,restrictPermissions:false,business});assert.equal(Object.keys(register.read().sales).length,43);assert.equal(register.read().settings.requireOpenTill,undefined);assert.equal(register.historyStatus().sequence,131);assert.equal((await readdir(eventDirectory)).length,131);assert.deepEqual(register.read().sales,memory.read().sales);
});

test('changed prefix, deleted latest cached event, corrupt cache and incorrect cached state fail closed',async t=>{
  for(const damage of ['changed-prefix','missing-last-prefix','corrupt-cache','wrong-state']){
    const f=await fixture(t),cp=await checkpoint(f);
    if(damage==='changed-prefix'){const filename=path.join(f.directory,'events',cp.entries[0].id+'.protected.json');await writeFile(filename,(await readFile(filename,'utf8'))+' ');}
    else if(damage==='missing-last-prefix')await rm(path.join(f.directory,'events',cp.entries.at(-1).id+'.protected.json'));
    else if(damage==='corrupt-cache')await writeFile(path.join(f.directory,'checkpoint.protected.json'),'ISOLATED CORRUPTION');
    else{cp.stateHash='0'.repeat(64);await writeFile(path.join(f.directory,'checkpoint.protected.json'),JSON.stringify({format:REGISTER_CHECKPOINT_FORMAT,cipher:f.secure.id,ciphertext:await f.secure.encrypt(JSON.stringify(cp))}));}
    await assert.rejects(createRegisterStore(f.options),{code:'REGISTER_STORAGE_UNAVAILABLE'});
  }
});

test('a forged tail cannot overwrite a paid receipt or skip a sequence after a valid checkpoint',async t=>{
  for(const kind of ['rewrite','gap']){const f=await fixture(t),cp=await checkpoint(f),id=randomUUID(),content={version:1,id,sequence:kind==='gap'?130:129,previousHash:cp.headHash,createdAt:Date.now(),patch:{sales:{[f.receipts[0].id]:{...f.receipts[0],business:{name:'CHANGED'}}}}},event={...content,hash:registerHistoryDigest(content)};await writeFile(path.join(f.directory,'events',id+'.protected.json'),JSON.stringify({format:REGISTER_FORMAT,cipher:f.secure.id,ciphertext:await f.secure.encrypt(JSON.stringify(event))}));await assert.rejects(createRegisterStore(f.options),{code:'REGISTER_STORAGE_UNAVAILABLE'});}
});

test('checkpoint write failure never changes a committed payment result and later retry remains idempotent',async t=>{
  const base=cipher();let rejectCache=true;const secure={...base,async encrypt(value){const parsed=JSON.parse(value);if(rejectCache&&parsed.stateHash)throw Error('ISOLATED CACHE WRITE FAILURE');return base.encrypt(value);}};
  const f=await fixture(t,{secure});assert.equal(f.register.historyStatus().status,'unavailable');assert.equal(Object.keys(f.register.read().sales).length,42);const last=f.receipts.at(-1),paid=await f.register.pay(last.cartId,{requestId:last.requestId,expectedRevision:f.register.cart(last.cartId).revision-1,tenderType:'cash',tenderedCents:100});assert.equal(paid.id,last.id);assert.equal(Object.keys(f.register.read().sales).length,42);
  rejectCache=false;const reopened=await createRegisterStore(f.options);assert.equal(reopened.sale(last.id).totalCents,100);assert.equal(reopened.historyStatus().status,'verified');assert.equal((await readdir(path.join(f.directory,'events'))).length,128);
});

test('portable history validates every original, rejects divergent cache state and rebinds only restored ciphertext hashes',async t=>{
  const f=await fixture(t),cp=await checkpoint(f),all=await records(f);await sale(f.register);const withTail=await records(f),checked=validateRegisterHistoryRecords({events:withTail,checkpoint:cp});assert.equal(checked.sequence,131);assert.deepEqual(checked.state,f.register.read());
  assert.throws(()=>validateRegisterHistoryRecords({events:all.slice(0,-1),checkpoint:cp}),{code:'REGISTER_STORAGE_UNAVAILABLE'});
  const edited=structuredClone(cp);edited.state.sales[f.receipts[0].id].business.name='DIFFERENT';edited.stateHash=registerHistoryDigest(edited.state);assert.throws(()=>validateRegisterHistoryRecords({events:all,checkpoint:edited}),{code:'REGISTER_STORAGE_UNAVAILABLE'});
  const restoredDirectory=path.join(f.directory,'restored'),restoredEvents=path.join(restoredDirectory,'events'),replacement=cipher(),hashes=new Map();await mkdir(restoredEvents,{recursive:true});
  for(const record of withTail){const value=JSON.stringify({format:REGISTER_FORMAT,cipher:replacement.id,ciphertext:await replacement.encrypt(JSON.stringify(record.data))});await writeFile(path.join(restoredEvents,record.data.id+'.protected.json'),value);hashes.set(record.data.id,registerProtectedDigest(value));}
  const rebound=rebindRegisterCheckpoint(cp,hashes);assert.equal(rebound.stateHash,cp.stateHash);assert.equal(rebound.entries[0].eventHash,cp.entries[0].eventHash);assert.notEqual(rebound.entries[0].protectedSha256,cp.entries[0].protectedSha256);assert.equal(cp.entries[0].protectedSha256,all[0].protectedSha256);
  await writeRegisterCheckpoint({directory:restoredDirectory,cipher:replacement,state:rebound.state,sequence:rebound.sequence,hash:rebound.headHash,entries:rebound.entries,createdAt:rebound.createdAt});const reopened=await createRegisterStore({directory:restoredDirectory,cipher:replacement,restrictPermissions:false,business});assert.deepEqual(reopened.read(),f.register.read());assert.throws(()=>rebindRegisterCheckpoint(cp,new Map()),{code:'REGISTER_STORAGE_UNAVAILABLE'});
});

test('checkpoint validation stays bounded and legacy replay still rejects invalid intermediate financial history',async()=>{
  const memory=await createRegisterStore({memory:true,business});await configure(memory);const receipt=await sale(memory),events=memory.journal(),state=memory.read(),proofs=events.map(event=>({id:event.id,sequence:event.sequence,eventHash:event.hash,protectedSha256:'1'.repeat(64)}));
  const cp=buildRegisterCheckpoint({state,sequence:events.length,hash:events.at(-1).hash,entries:proofs,createdAt:Date.now()});assert.equal(validateRegisterCheckpoint(cp).sequence,events.length);assert.throws(()=>validateRegisterCheckpoint({...cp,unexpected:true}),{code:'REGISTER_STORAGE_UNAVAILABLE'});assert.throws(()=>validateRegisterCheckpoint({...cp,state:{...cp.state,oversized:'x'.repeat(MAX_REGISTER_CHECKPOINT_BYTES)}}),{code:'REGISTER_STORAGE_UNAVAILABLE'});
  const changed=structuredClone(events),saleEvent=changed.find(event=>event.patch.sales?.[receipt.id]),saleIndex=changed.indexOf(saleEvent),cartBefore=changed[saleIndex-1];cartBefore.patch.carts[receipt.cartId].status='paid';cartBefore.patch.carts[receipt.cartId].saleId=receipt.id;
  let previousHash='';for(const event of changed){event.previousHash=previousHash;const{hash,...content}=event;event.hash=registerHistoryDigest(content);previousHash=event.hash;}
  assert.throws(()=>replayRegisterEvents(changed),{code:'REGISTER_STORAGE_UNAVAILABLE'});
});

test('private replay sharing never aliases public apply inputs, event payloads or checkpoint state',async t=>{
  const f=await fixture(t),cp=await checkpoint(f);await sale(f.register);const all=await records(f),tail=all.filter(record=>record.data.sequence>cp.sequence).map(record=>record.data),before=JSON.stringify(cp),eventsBefore=JSON.stringify(tail);
  const replayed=replayRegisterCheckpointTail(cp,tail),firstSale=f.receipts[0];replayed.state.sales[firstSale.id].business.name='LOCAL RESULT ONLY';replayed.state.settings.receiptFooter='LOCAL RESULT ONLY';assert.equal(JSON.stringify(cp),before);assert.equal(JSON.stringify(tail),eventsBefore);
  const noTail=replayRegisterCheckpointTail(cp,[]);noTail.state.sales[firstSale.id].business.name='NO TAIL RESULT ONLY';assert.equal(JSON.stringify(cp),before);
  const previous=replayRegisterEvents(all.filter(record=>record.data.sequence<all.at(-1).data.sequence).map(record=>record.data)).state,event=all.at(-1).data,next=applyRegisterEvent(previous,event,{expectedSequence:event.sequence,previousHash:event.previousHash}),originalName=previous.sales[firstSale.id].business.name;next.sales[firstSale.id].business.name='NEXT STATE ONLY';assert.equal(previous.sales[firstSale.id].business.name,originalName);previous.settings.receiptFooter='PREVIOUS STATE ONLY';assert.notEqual(next.settings.receiptFooter,previous.settings.receiptFooter);
  const publicReplay=replayRegisterEvents(all.map(record=>record.data)),name=publicReplay.state.sales[firstSale.id].business.name;all.find(record=>record.data.patch.sales?.[firstSale.id]).data.patch.sales[firstSale.id].business.name='CALLER EVENT MUTATED';assert.equal(publicReplay.state.sales[firstSale.id].business.name,name);
});

test('v1 cache stays readable and its portable seal binds normalized history without derived state',async t=>{
  const f=await fixture(t),current=await checkpoint(f),legacy=buildRegisterCheckpoint({state:current.state,sequence:current.sequence,hash:current.headHash,entries:current.entries,createdAt:current.createdAt});await writeFile(path.join(f.directory,'checkpoint.protected.json'),JSON.stringify({format:REGISTER_CHECKPOINT_FORMAT,cipher:f.secure.id,ciphertext:await f.secure.encrypt(JSON.stringify(legacy))}));
  const read=await readRegisterCheckpoint({directory:f.directory,cipher:f.secure});assert.equal(read.version,1);assert.deepEqual((await createRegisterStore(f.options)).read(),f.register.read());const seal=createRegisterPortableSeal(read);assert.equal(seal.version,2);assert.equal(seal.portable,true);assert.equal(seal.state,undefined);assert.deepEqual(validateRegisterHistoryRecords({events:await records(f),checkpoint:seal}).state,f.register.read());
});

test('v2 shards derived state larger than16MiB, enforces64MiB state bounds and cleans only superseded derived parts',async t=>{
  const f=await fixture(t),cp=await checkpoint(f),state=structuredClone(cp.state),template=Object.values(state.carts)[0];
  for(let i=0;i<400;i++){const id=randomUUID();state.carts[id]={...structuredClone(template),id,status:'open',revision:0,lines:Array.from({length:200},()=>({id:randomUUID(),name:'ISOLATED LARGE DERIVED STATE '.padEnd(100,'X'),category:'services',unitPriceCents:100,quantity:1})),requests:[]};delete state.carts[id].saleId;}
  const stateBytes=Buffer.byteLength(JSON.stringify(state));assert.ok(stateBytes>MAX_REGISTER_CHECKPOINT_BYTES&&stateBytes<MAX_REGISTER_DERIVED_STATE_BYTES);await writeRegisterCheckpoint({directory:f.directory,cipher:f.secure,state,sequence:cp.sequence,hash:cp.headHash,entries:cp.entries,createdAt:cp.createdAt});const read=await checkpoint(f);assert.equal(read.version,2);assert.equal(read.stateBytes,stateBytes);assert.deepEqual(read.state,state);const directory=path.join(f.directory,'checkpoint-parts'),oldParts=new Set(await readdir(directory));assert.ok(oldParts.size>=4);
  const portable=await readRegisterCheckpoint({directory:f.directory,cipher:f.secure,portable:true});assert.equal(portable.state,undefined);assert.equal(portable.stateBytes,stateBytes);assert.throws(()=>validateRegisterCheckpoint({...portable,stateBytes:MAX_REGISTER_DERIVED_STATE_BYTES+1}),{code:'REGISTER_STORAGE_UNAVAILABLE'});
  await writeRegisterCheckpoint({directory:f.directory,cipher:f.secure,state:cp.state,sequence:cp.sequence,hash:cp.headHash,entries:cp.entries,createdAt:cp.createdAt});assert.equal((await readdir(directory)).some(name=>oldParts.has(name)),false);assert.equal((await readdir(path.join(f.directory,'events'))).length,128);
});
