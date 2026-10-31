import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID,randomBytes} from 'node:crypto';
import {prepareContinuityIdentity,continuityTopologyEntries,validateContinuityTopology,assertContinuityNetworkChange} from '../lib/continuity-topology.mjs';
import {createStoreNetworkIdentity} from '../windows/store-network-certificate.mjs';
import {normalizeNetworkClient} from '../lib/store-network-core.mjs';
import {PRIMARY_STATION_ID as A,SECONDARY_STATION_ID as B} from '../lib/station-context.mjs';
const windows={skip:process.platform!=='win32'},now=Date.now;
test('staging shared TLS identity preserves devices and supports both physical addresses without rotating the live hub',windows,async()=>{
 const identity=await createStoreNetworkIdentity({hosts:['127.0.0.1'],allowLoopbackForTests:true}),deviceId=randomUUID(),network={version:1,mode:'hub',revision:0,hub:{enabled:true,host:'127.0.0.1',port:4174,origin:'https://127.0.0.1:4174',identity,tokenKey:randomBytes(32).toString('base64url')},devices:[{id:deviceId,stationId:B,stationName:'Back counter',generation:3,createdAt:now(),expiresAt:now()+86400000,revokedAt:null}],pairings:[],stations:[{id:A,name:'Front counter',main:true,revision:0},{id:B,name:'Back counter',main:false,revision:0}],stationRequests:[]},before=structuredClone(network);
 let assertions=0;const prepared=await prepareContinuityIdentity(network,{hosts:['127.0.0.1','127.0.0.2'],standbyDeviceId:deviceId,localStationId:A,createIdentity:createStoreNetworkIdentity,allowLoopbackForTests:true,assertWritable(){assertions++;}});
 assert.deepEqual(network,before);assert.ok(assertions>=2);assert.equal(prepared.hub.tokenKey,network.hub.tokenKey);assert.equal(prepared.standbyDevice.generation,3);assert.equal(prepared.devices.length,2);assert.equal(prepared.localDevice.stationId,A);
 assert.throws(()=>normalizeNetworkClient(prepared.clientConfigs[prepared.localDevice.id],{allowLoopback:true}),{code:'NETWORK_PRIMARY_PAIRING_REFUSED'});
 for(const host of ['127.0.0.1','127.0.0.2'])assert.equal(normalizeNetworkClient({...prepared.clientConfigs[prepared.localDevice.id],hubOrigin:'https://'+host+':4174'},{allowLoopback:true,allowPrimaryStation:true}).stationId,A);
 const entries=continuityTopologyEntries({...network,hub:prepared.hub,devices:prepared.devices},{version:1,kind:'hub',revision:0,stations:{},jobs:{}});assert.equal(validateContinuityTopology(entries,{allowLoopbackForTests:true}).logical.devices.length,2);
 assert.throws(()=>validateContinuityTopology([...entries,entries[0]],{allowLoopbackForTests:true}),{code:'NETWORK_CONTINUITY_EXTRA_INVALID'});
 assert.throws(()=>validateContinuityTopology(entries),{code:'NETWORK_ADDRESS_INVALID'});
});
test('preparing a shared identity requires current owner authority before creating a certificate',async()=>{
 let created=false;const network={mode:'hub',hub:{enabled:true}};
 await assert.rejects(prepareContinuityIdentity(network,{assertWritable(){throw Object.assign(Error('Owner expired'),{code:'TEST_OWNER_EXPIRED'});},createIdentity(){created=true;}}),{code:'TEST_OWNER_EXPIRED'});assert.equal(created,false);
 await assert.rejects(prepareContinuityIdentity(network,{}),{code:'NETWORK_CONTINUITY_SETUP_REQUIRED'});
});
test('ordinary connection controls cannot detach an automatic data register or create a separate store',()=>{
 for(const action of ['configure','disable','join','resume','repair'])assert.throws(()=>assertContinuityNetworkChange({enabled:true,action}),{code:'NETWORK_CONTINUITY_MANAGED'});
 for(const protectedStationIds of [undefined,[],[A,B]])assert.throws(()=>assertContinuityNetworkChange({enabled:true,action:'revoke',stationId:B,protectedStationIds}),{code:'NETWORK_CONTINUITY_MANAGED'});
 for(const action of ['rename','stations','pair'])assert.doesNotThrow(()=>assertContinuityNetworkChange({enabled:true,action}));
 assert.doesNotThrow(()=>assertContinuityNetworkChange({enabled:true,action:'revoke',stationId:randomUUID(),protectedStationIds:[A,B]}));
 assert.doesNotThrow(()=>assertContinuityNetworkChange({enabled:false,action:'disable'}));
});
