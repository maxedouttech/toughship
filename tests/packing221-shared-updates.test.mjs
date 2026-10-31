import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createMemoryStore} from '../lib/store.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {createStoreNetworkRuntime} from '../lib/store-network-runtime.mjs';

test('a committed packing-price change publishes a shared update, while a rejected stale save does not',async t=>{
 const store=createMemoryStore({managerPinHash:await hashPin('824691')}),security=createSecurity({store}),runtime=await createStoreNetworkRuntime({store,security,memory:true,hosts:()=>[],createIdentity:async()=>{throw Error('No native certificate needed');},allowFirewall:async()=>{throw Error('No firewall changes allowed');},printer:{listPrinters:async()=>[],printZpl:async()=>{throw Error('No physical printing');}}}),api=createApi({store,security,storeNetwork:runtime,requireStaffIdentity:false,fetchImpl:async()=>{throw Error('No external calls');}}),server=await createAppServer({store,security,storeNetworkRuntime:runtime,apiHandler:api});
 server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;assert.ok(![4173,4174].includes(server.address().port));t.after(async()=>{await runtime.close();await api.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
 let cookie='',csrf='';const call=async(route,body)=>{const response=await fetch(origin+route,{method:body?'POST':'GET',headers:{cookie,...(body?{'content-type':'application/json','x-csrf-token':csrf,origin}:{})},...(body?{body:JSON.stringify(body)}:{})});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const value=await response.json();if(value.csrfToken)csrf=value.csrfToken;return {status:response.status,value};};
 assert.equal((await call('/api/session')).status,200);assert.equal((await call('/api/unlock',{pin:'824691'})).status,200);const before=runtime.changes(0).revision,payload={expectedRevision:0,items:[{id:'small-box',name:'Small box',enabled:true,unitPriceCents:350,unitCostCents:null}]};assert.equal((await call('/api/packing/catalog',payload)).status,200);const changed=runtime.changes(before);assert.deepEqual(changed.domains,['packing']);assert.ok(changed.revision>before);assert.equal((await call('/api/packing/catalog',payload)).status,409);assert.equal(runtime.changes(changed.revision).revision,changed.revision);assert.deepEqual(runtime.changes(changed.revision).domains,[]);
});
