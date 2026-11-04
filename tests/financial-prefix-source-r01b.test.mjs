import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv,createHash} from 'node:crypto';
import {mkdtemp,readdir,readFile,writeFile,rm,unlink,mkdir} from 'node:fs/promises';
import path from 'node:path';import os from 'node:os';
import {createRegisterStore,resolveCapturedRegisterPrefix,REGISTER_FORMAT} from '../lib/register-store.mjs';
import {buildFinancialIndexPreview} from '../lib/financial-index-preview.mjs';
import {openFinancialIndexSourcePreview} from '../lib/financial-index-source-preview.mjs';
import {readRegisterCheckpoint,writeRegisterCheckpoint,registerProtectedDigest,registerHistoryDigest,buildRegisterCheckpoint,REGISTER_CHECKPOINT_FORMAT} from '../lib/register-history.mjs';
import {runContinuityOperation} from '../lib/continuity-context.mjs';
const request=patch=>({requestId:randomUUID(),...patch}),hash=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
const rules=Object.fromEntries(['products','packing','postage','services'].map(name=>[name,{exempt:true}]));
function cipher(){const key=randomBytes(32);return {id:'synthetic-prefix-aes-gcm',async encrypt(value){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(value),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(value){const bytes=Buffer.from(value,'base64'),d=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));d.setAuthTag(bytes.subarray(-16));return Buffer.concat([d.update(bytes.subarray(12,-16)),d.final()]).toString('utf8');}};}
async function tree(directory){const out={};async function walk(relative=''){for(const entry of await readdir(path.join(directory,relative),{withFileTypes:true})){const name=path.join(relative,entry.name);if(entry.isDirectory())await walk(name);else out[name]=hash(await readFile(path.join(directory,name),'utf8'));}}await walk();return out;}
async function fixture(t,{sales=3}={}){
  const directory=await mkdtemp(path.join(os.tmpdir(),'shipsimple-prefix-r01b-'));t.after(async()=>{const target=path.resolve(directory);assert.equal(path.dirname(target).toLowerCase(),path.resolve(os.tmpdir()).toLowerCase());assert.ok(path.basename(target).startsWith('shipsimple-prefix-r01b-'));await rm(target,{recursive:true,force:true});});
  const base=cipher(),control={held:null},secure={...base,async encrypt(value){if(control.encryptHeld){const hold=control.encryptHeld;control.encryptHeld=null;hold.entered();await hold.wait;}return base.encrypt(value);},async decrypt(value){if(control.held){const hold=control.held;control.held=null;hold.entered();await hold.wait;}return base.decrypt(value);}},options={directory,cipher:secure,checkpointCipher:secure,restrictPermissions:false,business:()=>({businessName:'SYNTHETIC PREFIX ONLY',origin:{timeZone:'America/Los_Angeles'}})},register=await createRegisterStore(options);
  let actor={kind:'owner',authenticated:true,name:'Synthetic owner',authGeneration:1},allowed=true;
  const session={managerLeaseId:randomUUID(),managerCredentialEpoch:randomUUID(),counterPermissionCheckNow(){if(!allowed)throw Object.assign(Error('Synthetic original owner ended'),{code:'SYNTHETIC_ACCESS_ENDED'});return actor;}},capture=()=>register.captureOriginalPrefix({session,authorizeNow:()=>allowed});
  await register.configure(request({expectedRevision:0,taxRules:rules}));const receipts=[];
  async function sale(){let cart=await register.createCart(request());cart=await register.addService(cart.id,request({expectedRevision:cart.revision,name:'Synthetic café 📦 service',amountCents:199}));const paid=await register.pay(cart.id,request({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:200}));return paid;}
  for(let i=0;i<sales;i++)receipts.push(await sale());
  const preview=async(handle)=>{handle??=await capture();const source=resolveCapturedRegisterPrefix(handle),index=await buildFinancialIndexPreview({events:source.events(),head:source.head,sourceGeneration:source.sourceGeneration,initialMaps:source.initialMaps,originalPortableBytes:source.originalPortableBytes,assertValidatedSourceNow:source.checkCurrent});return {handle,index,source,expectedDigest:index.sha256};};
  return {directory,register,options,secure,control,session,capture,preview,sale,receipts,deny:()=>allowed=false,changeActor:()=>actor={...actor,name:'Replacement owner',authGeneration:2},reauth:()=>actor={...actor,authGeneration:actor.authGeneration+1}};
}
async function hot(f){const rows=[];for(const name of await readdir(path.join(f.directory,'events'))){const bytes=await readFile(path.join(f.directory,'events',name)),envelope=JSON.parse(bytes);rows.push({name,bytes,event:JSON.parse(await f.secure.decrypt(envelope.ciphertext))});}return rows.sort((a,b)=>a.event.sequence-b.event.sequence);}
const archive=register=>register.archiveHistory(request({actor:{kind:'owner',name:'Synthetic owner'},stationId:'00000000-0000-4000-8000-000000000001',stationName:'Synthetic register'}),{authorizeNow:()=>true});

test('only a protected canonical store can mint the branded owner-bound original prefix',async t=>{
  const f=await fixture(t),before=await tree(f.directory),memory=await createRegisterStore({memory:true});assert.throws(()=>memory.captureOriginalPrefix({}),{code:'REGISTER_PREFIX_DISK_REQUIRED'});assert.throws(()=>f.register.captureOriginalPrefix({authorizeNow:()=>true}),{code:'REGISTER_PREFIX_OWNER_REQUIRED'});
  await assert.rejects(openFinancialIndexSourcePreview({protocol:1,head:f.register.financialHead()},{}),{code:'REGISTER_PREFIX_HANDLE_REQUIRED'});
  const handle=await f.capture();assert.ok(Object.isFrozen(handle));assert.equal(handle.canActivate,false);assert.equal(typeof handle.sourceGeneration,'string');assert.deepEqual(await tree(f.directory),before);
});

test('genuine originals provide bounded pages, exact normalized logical JSON framing and map absence without read/journal copies',async t=>{
  const f=await fixture(t,{sales:5}),sale=f.receipts[0];await f.register.refund(sale.id,request({lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'Synthetic original refund'}));const before=f.register.read(),files=await tree(f.directory);f.register.read=()=>{throw Error('Do not clone the full projection');};f.register.journal=()=>{throw Error('Do not copy the complete journal');};
  const p=await f.preview(),source=await openFinancialIndexSourcePreview(p.handle,p.index,{expectedDigest:p.expectedDigest}),rows=[];for await(const page of source.scan('sales',{pageSize:2,pageBytes:4000})){assert.ok(page.length<=2);assert.ok(Buffer.byteLength(JSON.stringify(page))<=4000);rows.push(...page);}
  assert.deepEqual(rows,Object.values(before.sales));assert.equal(source.has('invoiceStockReservations'),false);assert.equal(source.has('carts'),true);assert.deepEqual(source.working(),{settings:before.settings,catalog:before.catalog});assert.deepEqual(source.logicalStateProof(),{complete:true,bytes:Buffer.byteLength(JSON.stringify(before)),sha256:hash(before),basis:'captured-canonical-v3-json'});
  assert.equal(source.absenceAuthorizesReplay,false);assert.equal(source.requestMembership(randomUUID()).absenceAuthorizesReplay,false);assert.deepEqual(await tree(f.directory),files);
  await assert.rejects(async()=>{for await(const page of source.scan('sales',{pageBytes:100}))void page;},{code:'REGISTER_INDEX_PAGE_BUDGET'});
});

test('committed v3 blocks work without retained archived raw files and exclude prepared archive/part files untouched',async t=>{
  const f=await fixture(t),raw=await hot(f);await archive(f.register);const cp=await readRegisterCheckpoint({directory:f.directory,cipher:f.secure});for(const row of raw)await unlink(path.join(f.directory,'events',row.name));await f.sale();
  const orphan=path.join(f.directory,'history',randomUUID()+'.protected.json');await writeFile(orphan,'SYNTHETIC PREPARED UNREFERENCED ARCHIVE');await mkdir(path.join(f.directory,'checkpoint-parts'),{recursive:true});const orphanPart=path.join(f.directory,'checkpoint-parts',randomUUID()+'.protected.json');await writeFile(orphanPart,'SYNTHETIC PREPARED PART');await writeFile(path.join(f.directory,'events','.register-'+randomUUID()+'.tmp'),'SYNTHETIC UNCOMMITTED ORIGINAL');const before=await tree(f.directory),p=await f.preview(),source=await openFinancialIndexSourcePreview(p.handle,p.index,{expectedDigest:p.expectedDigest});
  assert.equal((await source.get('sales',f.receipts[0].id)).id,f.receipts[0].id);let events=0;for await(const page of p.source.originalRange({pageSize:3,pageBytes:6000})){assert.ok(page.length<=3);assert.ok(Buffer.byteLength(JSON.stringify(page))<=6000);events+=page.length;}assert.equal(events,f.register.financialHead().sequence);assert.ok(cp.archives.length);assert.deepEqual(await tree(f.directory),before);
});

test('missing, changed and validly rehashed forked protected originals never produce a source',async t=>{
  for(const damage of ['missing','ciphertext','fork']){const f=await fixture(t),p=await f.preview(),row=(await hot(f))[0],filename=path.join(f.directory,'events',row.name);if(damage==='missing')await unlink(filename);else if(damage==='ciphertext')await writeFile(filename,Buffer.concat([row.bytes,Buffer.from(' ')]));else{row.event.createdAt++;const{hash:old,...content}=row.event;row.event.hash=registerHistoryDigest(content);await writeFile(filename,JSON.stringify({format:REGISTER_FORMAT,cipher:f.secure.id,ciphertext:await f.secure.encrypt(JSON.stringify(row.event))}));}
    await assert.rejects(openFinancialIndexSourcePreview(p.handle,p.index,{expectedDigest:p.expectedDigest}),{code:'REGISTER_PREFIX_INVALID'});
  }
});

test('a captured prefix never adopts a later committed head or an unexplained extra original',async t=>{
  const f=await fixture(t),p=await f.preview();await f.sale();assert.throws(()=>resolveCapturedRegisterPrefix(p.handle),{code:'REGISTER_PREFIX_CHANGED'});
  const fresh=await f.preview(),last=(await hot(f)).at(-1).event,content={version:1,id:randomUUID(),sequence:last.sequence+1,previousHash:last.hash,createdAt:last.createdAt,patch:{settings:f.register.readWorking().settings}},event={...content,hash:registerHistoryDigest(content)};await writeFile(path.join(f.directory,'events',event.id+'.protected.json'),JSON.stringify({format:REGISTER_FORMAT,cipher:f.secure.id,ciphertext:await f.secure.encrypt(JSON.stringify(event))}));await assert.rejects(fresh.source.verifyFiles(),{code:'REGISTER_PREFIX_INVALID'});
});

test('original employee access is captured before queue/lazy waits and checked after disk decryption and empty scans',async t=>{
  const f=await fixture(t),p=await f.preview(),before=await tree(f.directory);let entered,release;const started=new Promise(resolve=>entered=resolve),wait=new Promise(resolve=>release=resolve);f.control.held={entered,wait};const pending=p.source.readOriginalEvent(1);await started;f.changeActor();release();await assert.rejects(pending,{code:'STAFF_SIGN_IN_CHANGED'});assert.deepEqual(await tree(f.directory),before);
  const other=await fixture(t),opened=await other.preview(),source=await openFinancialIndexSourcePreview(opened.handle,opened.index,{expectedDigest:opened.expectedDigest});other.deny();await assert.rejects(async()=>{for await(const page of source.scan('invoiceStockReservations'))void page;},{code:'SYNTHETIC_ACCESS_ENDED'});
});

test('a caller cannot substitute its own digest or mutate the captured head or opened index pointers',async t=>{
  const f=await fixture(t),p=await f.preview(),input=structuredClone(p.index);await assert.rejects(openFinancialIndexSourcePreview(p.handle,input,{expectedDigest:'0'.repeat(64)}),{code:'INDEX_PREVIEW_CHANGED'});const source=await openFinancialIndexSourcePreview(p.handle,input,{expectedDigest:p.expectedDigest}),sale=await source.get('sales',f.receipts[0].id);input.shards.length=0;assert.throws(()=>{p.handle.head.sequence++;},TypeError);assert.deepEqual(await source.get('sales',sale.id),sale);
});

test('cached valid schema with changed body cannot masquerade as exact original logical-state bytes',async t=>{
  const f=await fixture(t),rows=await hot(f),state=f.register.read(),changedId=f.receipts[0].id;state.sales[changedId].business.name='CHANGED SYNTHETIC CACHED NAME';const head=f.register.financialHead(),proofs=rows.map(row=>({id:row.event.id,sequence:row.event.sequence,eventHash:row.event.hash,protectedSha256:registerProtectedDigest(row.bytes)}));await writeRegisterCheckpoint({directory:f.directory,cipher:f.secure,state,sequence:head.sequence,hash:head.hash,entries:proofs});
  const reopened=await createRegisterStore(f.options),handle=await reopened.captureOriginalPrefix({session:f.session,authorizeNow:()=>true}),captured=resolveCapturedRegisterPrefix(handle),preview=await buildFinancialIndexPreview({events:captured.events(),head:captured.head,sourceGeneration:captured.sourceGeneration,initialMaps:captured.initialMaps,originalPortableBytes:captured.originalPortableBytes,assertValidatedSourceNow:captured.checkCurrent});await assert.rejects(openFinancialIndexSourcePreview(handle,preview,{expectedDigest:preview.sha256}),{code:'REGISTER_INDEX_LOGICAL_INCOMPLETE'});
});


test('owner lease loss at a point await and employee replacement behind the write queue reject the original capture',async t=>{
  const f=await fixture(t),p=await f.preview();let entered,release;const started=new Promise(resolve=>entered=resolve),wait=new Promise(resolve=>release=resolve);f.control.held={entered,wait};const pending=p.source.readOriginalEvent(1);await started;f.session.managerLeaseId=randomUUID();release();await assert.rejects(pending,{code:'REGISTER_READER_ACCESS_CHANGED'});
  const queued=await fixture(t);let arrived,finish;const began=new Promise(resolve=>arrived=resolve),held=new Promise(resolve=>finish=resolve);queued.control.encryptHeld={entered:arrived,wait:held};const writing=queued.register.createCart(request());await began;const capture=queued.capture();queued.changeActor();finish();await writing;await assert.rejects(capture,{code:'STAFF_SIGN_IN_CHANGED'});
});

test('bounded source filtering keeps exact originals and rejects unsupported order or asynchronous predicates',async t=>{
  const f=await fixture(t),sale=f.receipts[0];await f.register.refund(sale.id,request({lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'Synthetic selected refund'}));const p=await f.preview(),source=await openFinancialIndexSourcePreview(p.handle,p.index,{expectedDigest:p.expectedDigest}),rows=[];for await(const page of source.scan('refunds',{where:{saleId:sale.id},predicate:row=>{row.reason='Mutated callback clone';return true;}}))rows.push(...page);assert.equal(rows.length,1);assert.equal(rows[0].reason,'Synthetic selected refund');await assert.rejects(async()=>{for await(const page of source.scan('sales',{order:'createdAt:asc'}))void page;},{code:'REGISTER_INDEX_ORDER_UNAVAILABLE'});await assert.rejects(async()=>{for await(const page of source.scan('sales',{predicate:async()=>true}))void page;},{code:'REGISTER_INDEX_PAGE'});
});


test('legacy omitted settings fields keep their exact JSON framing without invented defaults',async t=>{
  const f=await fixture(t),rows=await hot(f);let previous='';for(const row of rows){if(row.event.patch.settings)delete row.event.patch.settings.requireOpenTill;row.event.previousHash=previous;const{hash:old,...content}=row.event;row.event.hash=registerHistoryDigest(content);previous=row.event.hash;await writeFile(path.join(f.directory,'events',row.name),JSON.stringify({format:REGISTER_FORMAT,cipher:f.secure.id,ciphertext:await f.secure.encrypt(JSON.stringify(row.event))}));}
  const reopened=await createRegisterStore(f.options),before=reopened.read();assert.equal(Object.hasOwn(before.settings,'requireOpenTill'),false);const handle=await reopened.captureOriginalPrefix({session:f.session,authorizeNow:()=>true}),source=resolveCapturedRegisterPrefix(handle),preview=await buildFinancialIndexPreview({events:source.events(),head:source.head,sourceGeneration:source.sourceGeneration,initialMaps:source.initialMaps,originalPortableBytes:source.originalPortableBytes,assertValidatedSourceNow:source.checkCurrent}),opened=await openFinancialIndexSourcePreview(handle,preview,{expectedDigest:preview.sha256});assert.equal(opened.logicalStateBytes(),Buffer.byteLength(JSON.stringify(before)));assert.equal(opened.logicalStateProof().sha256,hash(before));assert.equal(Object.hasOwn(opened.working().settings,'requireOpenTill'),false);
});

test('same employee reauthentication ends an original handle and a missing committed archive ends its point read',async t=>{
  const f=await fixture(t),p=await f.preview();f.reauth();assert.throws(()=>p.source.checkCurrent(),{code:'STAFF_SIGN_IN_CHANGED'});
  const archived=await fixture(t);await archive(archived.register);const cp=await readRegisterCheckpoint({directory:archived.directory,cipher:archived.secure}),preview=await archived.preview(),source=await openFinancialIndexSourcePreview(preview.handle,preview.index,{expectedDigest:preview.expectedDigest});await unlink(path.join(archived.directory,'history',cp.archives[0].id+'.protected.json'));await assert.rejects(source.get('sales',archived.receipts[0].id),{code:'REGISTER_PREFIX_INVALID'});
});


test('legacy v1 bounded checkpoint validation remains explicit and does not activate a cold full-state fallback',async t=>{
  const f=await fixture(t),rows=await hot(f),state=f.register.read(),head=f.register.financialHead(),entries=rows.map(row=>({id:row.event.id,sequence:row.event.sequence,eventHash:row.event.hash,protectedSha256:registerProtectedDigest(row.bytes)})),legacy=buildRegisterCheckpoint({state,sequence:head.sequence,hash:head.hash,entries,version:1});assert.ok(Buffer.byteLength(JSON.stringify(legacy))<16*1024*1024);await writeFile(path.join(f.directory,'checkpoint.protected.json'),JSON.stringify({format:REGISTER_CHECKPOINT_FORMAT,cipher:f.secure.id,ciphertext:await f.secure.encrypt(JSON.stringify(legacy))}));
  const reopened=await createRegisterStore(f.options),handle=await reopened.captureOriginalPrefix({session:f.session,authorizeNow:()=>true}),prefix=resolveCapturedRegisterPrefix(handle),preview=await buildFinancialIndexPreview({events:prefix.events(),head:prefix.head,sourceGeneration:prefix.sourceGeneration,initialMaps:prefix.initialMaps,originalPortableBytes:prefix.originalPortableBytes,assertValidatedSourceNow:prefix.checkCurrent}),source=await openFinancialIndexSourcePreview(handle,preview,{expectedDigest:preview.sha256});assert.equal(source.canActivate,false);assert.equal(source.logicalStateBytes(),Buffer.byteLength(JSON.stringify(state)));assert.deepEqual(await source.get('sales',f.receipts[0].id),state.sales[f.receipts[0].id]);
});

test('source identity binds canonical path and exact protected bytes rather than a filesystem inode',async t=>{
  const f=await fixture(t),p=await f.preview(),row=(await hot(f))[0],filename=path.join(f.directory,'events',row.name),before=await tree(f.directory);assert.equal(path.dirname(filename),path.join(f.directory,'events'));await unlink(filename);await writeFile(filename,row.bytes);assert.equal(await p.source.verifyFiles(),true);const source=await openFinancialIndexSourcePreview(p.handle,p.index,{expectedDigest:p.expectedDigest});assert.equal((await source.get('sales',f.receipts[0].id)).id,f.receipts[0].id);assert.deepEqual(await tree(f.directory),before);
});


test('the mandatory trusted current-authority callback cannot be bypassed across an original read await',async t=>{
  const f=await fixture(t);let authorityCurrent=true;const handle=await f.register.captureOriginalPrefix({session:f.session,authorizeNow:()=>authorityCurrent}),prefix=resolveCapturedRegisterPrefix(handle);let entered,release;const started=new Promise(resolve=>entered=resolve),wait=new Promise(resolve=>release=resolve);f.control.held={entered,wait};const reading=prefix.readOriginalEvent(1);await started;authorityCurrent=false;release();await assert.rejects(reading,{code:'REGISTER_PREFIX_ACCESS_CHANGED'});
});


test('read-only original continuity scope remains exact without controller write fencing or renewal',async t=>{
  const f=await fixture(t),before=await tree(f.directory),permit={id:randomUUID(),term:1,expiresAt:100},controller={nodeId:randomUUID(),clusterId:randomUUID(),assertWritable(){throw Error('Never call the controller write-only fence');}},operation={requestId:randomUUID(),open:true,readOnly:true,assertWritable:()=>permit};
  await runContinuityOperation(controller,operation,async()=>{const p=await f.preview(),source=await openFinancialIndexSourcePreview(p.handle,p.index,{expectedDigest:p.expectedDigest});permit.expiresAt=200;assert.equal(source.checkCurrent(),true);assert.equal((await source.get('sales',f.receipts[0].id)).id,f.receipts[0].id);operation.open=false;assert.throws(()=>source.checkCurrent(),{code:'REGISTER_PREFIX_AUTHORITY_CHANGED'});});assert.deepEqual(await tree(f.directory),before);
});

test('scope, lease, term, node and unsupported managed permits cannot be adopted by a captured prefix',async t=>{
  for(const change of ['lease','term','node','scope','promise']){const f=await fixture(t),permit={id:randomUUID(),term:1},controller={nodeId:randomUUID(),clusterId:randomUUID()},operation={requestId:randomUUID(),open:true,readOnly:true,assertWritable:()=>permit};
    await runContinuityOperation(controller,operation,async()=>{const p=await f.preview();if(change==='lease')permit.id=randomUUID();if(change==='term')permit.term++;if(change==='node')controller.nodeId=randomUUID();if(change==='promise')operation.assertWritable=async()=>permit;
      if(change==='scope')await runContinuityOperation(controller,{...operation,requestId:randomUUID()},async()=>assert.throws(()=>p.source.checkCurrent(),{code:'REGISTER_PREFIX_AUTHORITY_CHANGED'}));else assert.throws(()=>p.source.checkCurrent(),{code:'REGISTER_PREFIX_AUTHORITY_CHANGED'});
    });
  }
  const f=await fixture(t),p=await f.preview();await runContinuityOperation({nodeId:randomUUID(),clusterId:randomUUID()},{requestId:randomUUID(),open:true,assertWritable:()=>({id:randomUUID(),term:1})},async()=>assert.throws(()=>p.source.checkCurrent(),{code:'REGISTER_PREFIX_AUTHORITY_CHANGED'}));assert.throws(()=>runContinuityOperation({nodeId:randomUUID(),clusterId:randomUUID()},{requestId:randomUUID(),open:true},()=>f.capture()),{code:'REGISTER_PREFIX_AUTHORITY_CHANGED'});
});
