import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createStore} from '../lib/store.mjs';
import {createAppServer} from '../server.mjs';
import {createApi} from '../lib/api.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createCustomerAccountsStore} from '../lib/customer-accounts-store.mjs';
import {createMailServicesStore} from '../lib/mail-services-store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {settings} from './easypost-fixture.mjs';
const latch=()=>{let release;const promise=new Promise(resolve=>release=resolve);return {promise,release};};
const secret='SYNTHETIC portable recovery passphrase';
async function fixture(t){
  const root=await mkdtemp(path.join(tmpdir(),'shipsimple-counter-race-')),mailEntered=latch(),mailGate=latch(),encryptEntered=latch(),encryptGate=latch(),flags={mail:false,encrypt:false};
  // Explicit legacy optional-staff policy keeps this test focused on recovery races.
  // Strict identity policy has separate HTTP coverage; all records here are synthetic.
  // Explicit synthetic cipher: no real credentials, customers, provider or hardware.
  const cipher={id:'synthetic-counter-race-only',async encrypt(value){if(flags.encrypt&&value.includes('"restoreReviewRequired":')){encryptEntered.release();await encryptGate.promise;}return Buffer.from(value).toString('base64');},async decrypt(value){return Buffer.from(value,'base64').toString('utf8');}},store=await createStore({directory:path.join(root,'Live'),cipher,restrictPermissions:false}),mail=await createMailServicesStore({memory:true}),mailStore={...mail,async update(mutator){if(flags.mail){mailEntered.release();await mailGate.promise;}return mail.update(mutator);}},security=createSecurity({store}),api=createApi({store,security,requireStaffIdentity:false,backupCipher:cipher,registerStore:await createRegisterStore({memory:true}),staffStore:await createStaffStore({memory:true}),customerAccountsStore:await createCustomerAccountsStore({memory:true}),mailServicesStore:mailStore,shipmentStore:createMemoryShipmentStore(),fetchImpl:async()=>{throw Error('External access is forbidden in this fixture');}}),server=await createAppServer({store,security,apiHandler:api});server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;let cookie='',csrf='';
  t.after(async()=>{mailGate.release();encryptGate.release();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));const target=path.resolve(root);if(!target.startsWith(path.join(path.resolve(tmpdir()),'shipsimple-counter-race-')))throw Error('Unexpected fixture cleanup path');await rm(target,{recursive:true,force:true});});
  const request=async(route,payload)=>{const response=await fetch(base+route,{method:payload===undefined?'GET':'POST',headers:{cookie,...(payload===undefined?{}:{origin:base,'content-type':'application/json','x-csrf-token':csrf})},...(payload===undefined?{}:{body:JSON.stringify(payload)})});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const text=await response.text(),body=JSON.parse(text);if(body.csrfToken)csrf=body.csrfToken;return {status:response.status,body,text};};
  await request('/api/session');assert.equal((await request('/api/setup',{pin:'824691',settings})).status,200);assert.equal((await request('/api/backups/setup',{folder:path.join(root,'Backups'),passphrase:secret,automatic:false})).status,200);
  const receive=()=>request('/api/mail-services/packages',{requestId:randomUUID(),trackingNumber:'SYNTHETIC-CUSTODY',carrier:'ups',customerName:'Synthetic Customer',shelf:'A1',authorizedPickup:[],staff:'Synthetic Staff'});
  return {request,receive,flags,mailEntered,mailGate,encryptEntered,encryptGate,store,mail};
}
test('a pending non-register custody save blocks backup and recovery without losing the accepted mutation',{timeout:20000},async t=>{const f=await fixture(t);f.flags.mail=true;const pending=f.receive();await f.mailEntered.promise;const blocked=await f.request('/api/backups/create',{});assert.equal(blocked.status,409);assert.equal(blocked.body.code,'BACKUP_BUSY');f.mailGate.release();assert.equal((await pending).status,200);assert.equal(f.mail.read().packages.length,1);assert.equal((await f.request('/api/backups/create',{})).status,200);});
test('a staged recovery blocks a new custody mutation before its protected write begins',{timeout:20000},async t=>{const f=await fixture(t),created=await f.request('/api/backups/create',{});assert.equal(created.status,200);const backup=(await f.request('/api/backups/'+created.body.id+'/download')).text,inspection=await f.request('/api/backups/inspect',{backup,passphrase:secret});assert.equal(inspection.status,200);f.flags.encrypt=true;const pending=f.request('/api/backups/restore',{backup,passphrase:secret,confirmed:true,inspectionDigest:inspection.body.inspectionDigest});await f.encryptEntered.promise;const blocked=await f.receive();assert.equal(blocked.status,409);assert.equal(blocked.body.code,'RESTORE_RESTART_REQUIRED');assert.equal(f.mail.read().packages.length,0);f.encryptGate.release();assert.equal((await pending).status,200);assert.equal(f.store.read().maintenanceRestorePending,true);});
