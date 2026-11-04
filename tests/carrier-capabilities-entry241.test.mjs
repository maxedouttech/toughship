import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {carrierCapabilityEntry} from '../lib/carrier-capabilities-access.mjs';
import {carrierLocation,carrierCapabilityInputFingerprint} from '../lib/carrier-capabilities.mjs';
import {createCarrierCapabilitiesStore} from '../lib/carrier-capabilities-store.mjs';
import {emptyCarrierPrograms} from '../dist/carrier-capability-core.mjs';
import {registerContinuityWriteRoot,runContinuityOperation} from '../lib/continuity-context.mjs';
import {PRIMARY_STATION_ID} from '../lib/station-context.mjs';
import {syntheticCipher} from './owner-health-canonical240-fixture.mjs';

const settings={origin:{streetLines:['123 Synthetic Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US'}};
const gate=()=>{const entered=Promise.withResolvers(),released=Promise.withResolvers();return {entered:entered.promise,wait:released.promise,enter:entered.resolve,release:released.resolve};};
function scope() {
  const person={id:randomUUID(),name:'Synthetic unchanged owner',role:'supervisor',signedInAt:1,signInKey:'original'};
  let policy={version:1,revision:1};
  const session={managerLeaseId:randomUUID(),managerCredentialEpoch:'synthetic-epoch'};
  const engine={publicState:()=>({current:person,permissionPolicy:policy}),authorize:()=>({kind:'owner',authenticated:true})};
  const access=carrierCapabilityEntry({session,security:{requireManager(){}},staffEngineNow:()=>engine,settingsNow:()=>settings});
  return {access,person,session,change(){policy={...policy,revision:policy.revision+1};}};
}
function record(person,revision) {
  const location=carrierLocation(settings),input={carrier:'fedex',locationFingerprint:location.fingerprint,programs:emptyCarrierPrograms(),portal:null};
  return {id:randomUUID(),requestId:randomUUID(),revision,...input,locationSummary:location.summary,recordedAt:Date.now(),owner:{staffId:person.id,name:person.name},station:{id:PRIMARY_STATION_ID,name:'Synthetic register'},inputFingerprint:carrierCapabilityInputFingerprint(input)};
}

test('original carrier scope rejects a permission-policy revision with unchanged person, PIN and owner lease',()=>{
  const f=scope(),lease=f.session.managerLeaseId;
  assert.equal(f.access.check().staffId,f.person.id);f.change();
  assert.equal(f.session.managerLeaseId,lease);
  assert.throws(f.access.check,{code:'CARRIER_PROGRAM_ACCESS_CHANGED'});
});

for(const phase of ['encryption','native publication'])test('carrier policy change during '+phase+' preserves exact protected originals',async t=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'shipsimple-carrier-entry241-'));
  let hold=false,unregister=()=>{};
  const held=gate();
  t.after(async()=>{held.release();unregister();assert.equal(path.dirname(path.resolve(root)),path.resolve(os.tmpdir()));assert.ok(path.basename(root).startsWith('shipsimple-carrier-entry241-'));await rm(root,{recursive:true,force:true});});
  const native=syntheticCipher('SYNTHETIC-carrier-entry241'),cipher={...native,async encrypt(value){if(hold&&phase==='encryption'){held.enter();await held.wait;}return native.encrypt(value);}};
  const storage=await createCarrierCapabilitiesStore({directory:root,cipher,restrictPermissions:false}),f=scope();
  await storage.append(record(f.person,1),{expectedRevision:0,authorizeNow:f.access.check});
  const filename=path.join(root,'state.protected.json'),original=await readFile(filename);
  const controller={assertWritable(){return true;},async lockRecordWrite(){if(hold&&phase==='native publication'){held.enter();await held.wait;}return ()=>{};}};
  unregister=registerContinuityWriteRoot(root,controller);
  hold=true;
  const saving=runContinuityOperation(controller,{id:randomUUID()},()=>storage.append(record(f.person,2),{expectedRevision:1,authorizeNow:f.access.check}));
  await held.entered;f.change();held.release();
  await assert.rejects(saving,{code:'CARRIER_PROGRAM_ACCESS_CHANGED'});
  assert.deepEqual(await readFile(filename),original);assert.equal(storage.read().revision,1);
  assert.deepEqual((await createCarrierCapabilitiesStore({directory:root,cipher:native,restrictPermissions:false})).read(),storage.read());
  assert.equal((await readdir(root)).some(name=>name.endsWith('.tmp')),false);
});
