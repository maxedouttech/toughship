import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {workDraftRequestSession} from '../lib/work-draft-context.mjs';
import {prepareWorkDraftResultProof} from '../lib/work-draft-results.mjs';
import {inventoryImportSourceContent} from '../dist/import-draft-core.mjs';
import {createWorkDraftsStore} from '../lib/work-drafts-store.mjs';
import {createWorkDrafts} from '../lib/work-drafts.mjs';
const copy=value=>structuredClone(value),request=value=>({requestId:randomUUID(),...value});
const deferred=()=>{let resolve;return {promise:new Promise(done=>resolve=done),resolve};};
function authority(){const current={id:randomUUID(),name:'SYNTHETIC signed-in employee',role:'supervisor',signedInAt:1000,signInKey:'synthetic-current-generation'},target={id:randomUUID(),name:'SYNTHETIC receiving employee',role:'counter',active:true},session={stationId:randomUUID(),stationName:'SYNTHETIC register',managerUnlocked:true,managerUntil:Date.now()+60000,managerLeaseId:randomUUID()},security={requireManager(value){if(!value.managerUnlocked)throw Object.assign(Error('Owner is locked'),{status:401});}},staffEngine={publicState:()=>({current}),authorize(value,permission){if(permission==='owner')security.requireManager(value);return current;},admin:()=>({people:[{...current,active:true},target]})};return {session,security,staffEngine,current,target};}

test('an owner unlock replacement cannot revive a previously reviewed draft action for the same employee',()=>{
 const f=authority(),scoped=workDraftRequestSession(f);assert.equal(scoped.workDraftActorNow('owner').staffId,f.current.id);assert.equal(scoped.workDraftTargetNow(f.target.id).staffId,f.target.id);
 f.session.managerUnlocked=false;f.session.managerLeaseId=null;f.session.managerUnlocked=true;f.session.managerLeaseId=randomUUID();
 assert.throws(()=>scoped.workDraftActorNow('owner'),{code:'WORK_DRAFT_OWNER_CHANGED'});assert.throws(()=>scoped.workDraftTargetNow(f.target.id),{code:'WORK_DRAFT_OWNER_CHANGED'});assert.throws(()=>scoped.workDraftCapacityOwnerNow(),{code:'WORK_DRAFT_OWNER_CHANGED'});assert.equal(scoped.workDraftActorNow('counter').staffId,f.current.id);
});

test('replacing owner approval during encryption preserves the original protected private draft and ownership',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'shipsimple-draft236-audit-'));t.after(async()=>{const resolved=path.resolve(root);assert.equal(path.dirname(resolved),path.resolve(os.tmpdir()));assert.ok(path.basename(resolved).startsWith('shipsimple-draft236-audit-'));await rm(resolved,{recursive:true,force:true});});
 const entered=deferred(),release=deferred(),key=randomBytes(32);let gated=false;const cipher={id:'synthetic-owner-generation236',async encrypt(text){if(gated){entered.resolve();await release.promise;}const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(text),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(text){const bytes=Buffer.from(text,'base64'),d=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));d.setAuthTag(bytes.subarray(-16));return Buffer.concat([d.update(bytes.subarray(12,-16)),d.final()]).toString();}};
 const f=authority(),storage=await createWorkDraftsStore({directory:root,cipher,restrictPermissions:false}),service=createWorkDrafts(storage),context=()=>{const scoped=workDraftRequestSession(f);return {actor:scoped.workDraftActorNow(),authorizeNow:scoped.workDraftActorNow,targetNow:scoped.workDraftTargetNow};},created=await service.claim(request({epoch:service.read().epoch,kind:'shipment'}),context()),saved=await service.save(request({epoch:service.read().epoch,draftId:created.draft.id,kind:'shipment',expectedRevision:created.draft.revision,leaseId:created.draft.leaseId,data:{version:1,packages:[{weightLb:'2.'}],recipientContact:{name:'SYNTHETIC private recipient'}}}),context()),filename=path.join(root,'state.protected.json'),before=await readFile(filename),original=copy(storage.read());
 gated=true;const pending=service.handover(request({epoch:service.read().epoch,draftId:created.draft.id,expectedRevision:saved.receipt.revision,leaseId:saved.receipt.leaseId,targetStaffId:f.target.id,confirmed:true}),context());await entered.promise;f.session.managerLeaseId=randomUUID();release.resolve();await assert.rejects(pending,{code:'WORK_DRAFT_OWNER_CHANGED'});assert.deepEqual(storage.read(),original);assert.deepEqual(await readFile(filename),before);assert.deepEqual((await createWorkDraftsStore({directory:root,cipher,restrictPermissions:false})).read(),original);
});

test('inventory completion cannot consume partial editor typing absent from its original saved import',async()=>{
 const id=randomUUID(),sourceRows=[{line:2,editable:true,fields:{item_name:'SYNTHETIC original reviewed item',selling_price:'2.00'}}],contentFingerprint=createHash('sha256').update(JSON.stringify(inventoryImportSourceContent(sourceRows))).digest('hex'),record={requestId:id,contentFingerprint},proof=await prepareWorkDraftResultProof({result:{kind:'inventory_import',id},getRegister:async()=>({catalogImportReceipt:()=>record})}),data={version:1,sourceRows,pendingCommit:{requestId:id,contentFingerprint}};
 assert.equal(proof({kind:'inventory_import',id,data}),true);assert.equal(proof({kind:'inventory_import',id,data:{...data,editor:{line:2,fields:{item_name:'SYNTHETIC newer unsaved partial edit'}}}}),false,'Keep partial editing that was not part of the saved import.');
});
