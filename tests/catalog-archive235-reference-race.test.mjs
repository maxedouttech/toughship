import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {once} from 'node:events';
import {createMemoryStore} from '../lib/store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createCustomerAccountsStore} from '../lib/customer-accounts-store.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {usesCatalogReferenceGate} from '../lib/catalog-reference-gate.mjs';

const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};},request=patch=>({requestId:randomUUID(),...patch});
test('actual HTTP retirement waits for a stock order already in protected encryption and sees its newly committed reference',async t=>{
 const prefix=path.join(os.tmpdir(),'shipsimple-catalog235-race-'),directory=await mkdtemp(prefix),key=randomBytes(32),entered=deferred(),release=deferred();let armed=false,blocked=false,external=0;
 const cipher={id:'synthetic-catalog235-reference-window',async encrypt(value){const parsed=JSON.parse(value);if(armed&&!blocked&&parsed.orders?.length){blocked=true;entered.resolve();await release.promise;}const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(value),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(value){const bytes=Buffer.from(value,'base64'),d=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));d.setAuthTag(bytes.subarray(-16));return Buffer.concat([d.update(bytes.subarray(12,-16)),d.final()]).toString('utf8');}};
 const register=await createRegisterStore({memory:true}),item={id:randomUUID(),name:'SYNTHETIC concurrent stock reference',category:'products',unitPriceCents:100,barcode:'REF-RACE-235',active:true,trackStock:true,stockQuantity:0,reorderPoint:0};await register.saveCatalog(request({expectedRevision:0,items:[item]}));
 const store=createMemoryStore({managerPinHash:await hashPin('824691')});store.directory=directory;const security=createSecurity({store}),api=createApi({store,security,registerStore:register,registerCipher:cipher,customerAccountsStore:await createCustomerAccountsStore({memory:true}),staffStore:await createStaffStore({memory:true}),requireStaffIdentity:false,restrictPermissions:false,fetchImpl:async()=>{external++;throw Error('External network forbidden in synthetic catalog race');}}),server=await createAppServer({store,security,apiHandler:api});server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;assert.equal([4173,4174,4175].includes(port),false);const origin='http://127.0.0.1:'+port;let cookie='',csrf='';
 t.after(async()=>{release.resolve();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await api.close();assert.equal(external,0);if(path.dirname(path.resolve(directory))!==path.resolve(os.tmpdir())||!path.resolve(directory).startsWith(prefix))throw Error('Unexpected fixture cleanup target');await rm(directory,{recursive:true,force:true});});
 async function call(route,payload){const response=await fetch(origin+route,{method:payload===undefined?'GET':'POST',headers:{...(cookie?{cookie}:{}),...(payload===undefined?{}:{origin,'content-type':'application/json','x-csrf-token':csrf})},...(payload===undefined?{}:{body:JSON.stringify(payload)})});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const body=await response.json();if(body.csrfToken)csrf=body.csrfToken;return {status:response.status,body};}const ok=async(route,payload)=>{const value=await call(route,payload);assert.equal(value.status,200,JSON.stringify(value));return value.body;};
 await ok('/api/session');await ok('/api/unlock',{pin:'824691'});const supplier=await ok('/api/inventory-purchasing/suppliers',request({name:'SYNTHETIC race supplier'}));armed=true;const savingOrder=call('/api/inventory-purchasing/orders',request({supplierId:supplier.supplier.id,lines:[{itemId:item.id,quantity:1,unitCostCents:100}]}));await entered.promise;
 let catalog=await ok('/api/register/catalog?costs=1');await ok('/api/register/inventory/items',request({expectedRevision:catalog.revision,expectedCatalogFingerprint:catalog.fingerprint,item:{...catalog.items[0],active:false}}));catalog=await ok('/api/register/catalog?costs=1');let retirementSettled=false;const retiring=call('/api/register/inventory/retire',request({itemId:item.id,expectedRevision:catalog.revision,expectedCatalogFingerprint:catalog.fingerprint,reason:'SYNTHETIC race retirement',confirmed:true})).finally(()=>{retirementSettled=true;});
 // A read completes while both writes are in flight, proving that the queued
 // request is not merely hidden behind a blocked HTTP server or global sleep.
 assert.equal((await ok('/api/register/catalog?costs=1')).items.length,1);assert.equal(retirementSettled,false);release.resolve();assert.equal((await savingOrder).status,200);const blockedRetirement=await retiring;assert.equal(blockedRetirement.status,409);assert.equal(blockedRetirement.body.code,'REGISTER_RETIRE_OPEN_ORDER');assert.equal(register.read().catalog.items[0].id,item.id);assert.equal(register.read().catalogRetirements,undefined);assert.equal((await ok('/api/inventory-purchasing')).orders.length,1);
});

test('every current API path creating a cross-store catalog obligation uses the reference gate',()=>{
 for(const path of ['/api/register/inventory/retire','/api/inventory-purchasing/orders','/api/inventory-purchasing/orders/00000000-0000-4000-8000-000000000235/receive','/api/customer-accounts/invoices','/api/customer-accounts/invoices/00000000-0000-4000-8000-000000000235/void','/api/packing/catalog'])assert.equal(usesCatalogReferenceGate('POST',path),true,path);
 assert.equal(usesCatalogReferenceGate('GET','/api/customer-accounts/options'),false);assert.equal(usesCatalogReferenceGate('POST','/api/register/carts'),false);
});
