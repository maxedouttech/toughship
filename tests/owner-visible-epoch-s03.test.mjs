import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {createMemoryStore} from '../lib/store.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {createOwnerSecurity} from '../lib/owner-security.mjs';
import {ownerCredentialEpoch,publicOwnerCredentialEpoch} from '../lib/owner-security-format.mjs';
import {withOwnerAuthorization} from '../lib/owner-authorization.mjs';
import {isCounterSession} from '../dist/counter-session-core.mjs';

const OLD='Synthetic initial owner phrase',NEW='Synthetic changed owner phrase',NEXT='Synthetic next owner phrase',RECOVERED='Synthetic recovered owner phrase';
test('public owner epoch reveals only a persisted opaque UUID or explicit legacy null',()=>{
 const hash='SYNTHETIC PRIVATE HASH';assert.equal(publicOwnerCredentialEpoch({managerPinHash:hash}),null);assert.equal(publicOwnerCredentialEpoch({}),null);const epoch=randomUUID();assert.equal(publicOwnerCredentialEpoch({ownerSecurity:{epoch}}),epoch);
 for(const value of [null,undefined,'',hash,'legacy:'+ 'a'.repeat(64),[epoch],{},123,epoch.toUpperCase()])assert.throws(()=>publicOwnerCredentialEpoch({ownerSecurity:{epoch:value}}),{code:'owner_security_invalid'});
});
test('actual locked observer sees legacy upgrade, UUID rotation and recovery without receiving credential material or authority',async t=>{
 const store=createMemoryStore({managerPinHash:await hashPin(OLD)}),security=createSecurity({store}),api=createApi({store,security,fetchImpl:async()=>{throw Error('Outside network forbidden');}}),server=await createAppServer({store,security,apiHandler:api});server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await api.close();});
 function client(){let cookie,csrfToken;return {async request(route,payload){const response=await fetch(origin+route,{method:payload===undefined?'GET':'POST',headers:{...(cookie?{cookie}:{}),origin,'Content-Type':'application/json',...(csrfToken?{'x-csrf-token':csrfToken}:{})},...(payload===undefined?{}:{body:JSON.stringify(payload)})}),value=await response.json();cookie=response.headers.get('set-cookie')?.split(';')[0]||cookie;csrfToken=value.csrfToken||csrfToken;return {status:response.status,value};},session(){return security.getSession({headers:{cookie}},{setHeader(){}});}};}
 const owner=client(),observer=client();await owner.request('/api/session');const original=(await observer.request('/api/session')).value;assert.equal(original.manager.credentialEpoch,null);assert.equal(original.manager.unlocked,false);assert.equal(isCounterSession(original),true);const internalLegacy=ownerCredentialEpoch(store.read());assert.match(internalLegacy,/^legacy:/);assert.ok(!JSON.stringify(original).includes(internalLegacy));assert.ok(!JSON.stringify(original).includes(store.read().managerPinHash));
 assert.equal((await owner.request('/api/unlock',{pin:OLD})).status,200);const observedUpgrade=(await observer.request('/api/session')).value;assert.equal(observedUpgrade.manager.unlocked,false);assert.match(observedUpgrade.manager.credentialEpoch,/^[a-f0-9-]{36}$/);assert.notEqual(observedUpgrade.manager.credentialEpoch,original.manager.credentialEpoch);await owner.request('/api/unlock',{pin:OLD});assert.equal((await observer.request('/api/session')).value.manager.credentialEpoch,observedUpgrade.manager.credentialEpoch);const service=createOwnerSecurity({store,security});
 const change=async(currentPin,newPin)=>withOwnerAuthorization(()=>service.change(owner.session(),{requestId:randomUUID(),expectedEpoch:ownerCredentialEpoch(store.read()),currentPin,newPin,repeatPin:newPin,confirmed:true}));
 await change(OLD,NEW);const upgraded=(await observer.request('/api/session')).value;assert.equal(upgraded.manager.unlocked,false);assert.match(upgraded.manager.credentialEpoch,/^[a-f0-9-]{36}$/);assert.equal(upgraded.manager.credentialEpoch,store.read().ownerSecurity.epoch);assert.notEqual(upgraded.manager.credentialEpoch,observedUpgrade.manager.credentialEpoch);
 await owner.request('/api/unlock',{pin:NEW});await change(NEW,NEXT);const rotated=(await observer.request('/api/session')).value;assert.equal(rotated.manager.unlocked,false);assert.notEqual(rotated.manager.credentialEpoch,upgraded.manager.credentialEpoch);
 await owner.request('/api/unlock',{pin:NEXT});const pending=await withOwnerAuthorization(()=>service.prepareRecovery(owner.session(),{requestId:randomUUID(),expectedEpoch:ownerCredentialEpoch(store.read()),currentPin:NEXT}));await withOwnerAuthorization(()=>service.confirmRecovery(owner.session(),{requestId:randomUUID(),expectedEpoch:ownerCredentialEpoch(store.read()),enrollmentId:pending.enrollmentId,recoveryKey:pending.recoveryKey,savedOutsideStore:true,confirmed:true}));
 await withOwnerAuthorization(()=>service.recover(observer.session(),{requestId:randomUUID(),recoveryKey:pending.recoveryKey,newPin:RECOVERED,repeatPin:RECOVERED,confirmed:true}));const recovered=(await observer.request('/api/session')).value;assert.equal(recovered.manager.unlocked,false);assert.notEqual(recovered.manager.credentialEpoch,rotated.manager.credentialEpoch);assert.equal(store.read().ownerSecurity.recovery,null);
 for(const value of [upgraded,rotated,recovered]){assert.equal(isCounterSession(value),true);for(const secret of [OLD,NEW,NEXT,RECOVERED,pending.recoveryKey,store.read().managerPinHash,internalLegacy])assert.ok(!JSON.stringify(value).includes(secret));}
 const rejected=await observer.request('/api/unlock',{pin:recovered.manager.credentialEpoch});assert.equal(rejected.status,401);assert.equal(rejected.value.code,'incorrect_pin');assert.equal((await observer.request('/api/session')).value.manager.unlocked,false);
 for(const epoch of [undefined,'legacy:'+'a'.repeat(64),'secret',[],[randomUUID()],{},0,true])assert.equal(isCounterSession({...recovered,manager:{...recovered.manager,credentialEpoch:epoch}}),false);
});
