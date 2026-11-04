import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,symlink} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createDisposableBrowserEvidence,confirmDisposableBrowserEvidence,disposableBrowserRootRemoved,verifyDisposableBrowserSummary} from '../scripts/release/browser-isolation.mjs';

async function fixture(t){const root=await mkdtemp(path.join(os.tmpdir(),'shipsimple-shipment-draft236-'));t.after(async()=>{assert.equal(path.dirname(root),path.resolve(os.tmpdir()));assert.ok(path.basename(root).startsWith('shipsimple-shipment-draft236-'));await rm(root,{recursive:true,force:true});});return root;}
const summary=proof=>({memoryOnly:false,realStoreTouched:false,disposableRootConfirmedBeforeBrowser:true,fixture:{isolation:structuredClone(proof)},stats:{isolation:structuredClone(proof)},cleanup:{isolation:structuredClone(proof),rootRemoved:true}});
test('disk-backed browser evidence requires a checked original directory and independently removed synthetic root',async t=>{
 const root=await fixture(t),proof=await createDisposableBrowserEvidence(root);await confirmDisposableBrowserEvidence(proof);assert.equal(await disposableBrowserRootRemoved(proof),false);await assert.rejects(verifyDisposableBrowserSummary(summary(proof)),/cleanup/);
 await rm(root,{recursive:true});assert.equal(await disposableBrowserRootRemoved(proof),true);assert.equal(await verifyDisposableBrowserSummary(summary(proof)),true);
 for(const mutate of [s=>s.memoryOnly=true,s=>s.realStoreTouched=true,s=>s.disposableRootConfirmedBeforeBrowser=false,s=>s.cleanup.rootRemoved=false,s=>s.stats.isolation.nonce='another-root',s=>s.fixture.isolation.syntheticOnly=false,s=>s.fixture.isolation.root=path.join(os.tmpdir(),'real-store'),s=>s.fixture.isolation.root=path.join(root,'nested'),s=>s.fixture.isolation.identity=null]){const value=summary(proof);mutate(value);await assert.rejects(verifyDisposableBrowserSummary(value));}
});
test('disposable browser evidence refuses linked roots, substitutions and non-temporary paths',async t=>{
 const root=await fixture(t),proof=await createDisposableBrowserEvidence(root);await assert.rejects(createDisposableBrowserEvidence(process.cwd()),/temporary root/);await assert.rejects(confirmDisposableBrowserEvidence({...proof,identity:{...proof.identity,inode:'0'}}),/identity changed/);
 const link=await fixture(t);await rm(link,{recursive:true});await symlink(root,link,process.platform==='win32'?'junction':'dir');await assert.rejects(createDisposableBrowserEvidence(link),/linked/);await rm(link);await confirmDisposableBrowserEvidence(proof);
});
