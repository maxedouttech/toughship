// Main API and protected stores with explicit legacy optional-staff fixture policy,
// reopened with a new session. Strict staff policy has separate HTTP coverage.
// The injected AES cipher, provider and printer are synthetic: no Windows
// credentials, live carrier, customer funds or physical devices are involved.
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,rm,readFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createStore} from '../lib/store.mjs';
import {createShipmentStore} from '../lib/shipment-store.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {createEasyPostFixture,settings,shipping,readyPrinter,liveKey,accountIds,packageDetails,recipientContact} from './easypost-fixture.mjs';

test('main API protected restart retains original paid cash receipt but lost quote session cannot trigger a new carrier purchase',async t=>{
  const directory=await mkdtemp(path.join(tmpdir(),'shipsimple-fast-api-restart-')),key=randomBytes(32),clock=()=>Date.UTC(2099,0,2,16);
  const cipher={id:'isolated-fast-api-aes',async encrypt(value){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(value),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(value){const b=Buffer.from(value,'base64'),d=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));d.setAuthTag(b.subarray(-16));return Buffer.concat([d.update(b.subarray(12,-16)),d.final()]).toString();}};
  const provider=createEasyPostFixture();let prints=0,current;
  const stop=async()=>{if(!current)return;const previous=current;current=null;await previous.api.close();previous.server.closeAllConnections();await new Promise(resolve=>previous.server.close(resolve));};
  t.after(async()=>{await stop();assert.equal(path.dirname(directory),tmpdir());assert.ok(path.basename(directory).startsWith('shipsimple-fast-api-restart-'));await rm(directory,{recursive:true,force:true});});
  async function start(){
    const store=await createStore({directory,cipher,restrictPermissions:false}),shipmentStore=await createShipmentStore({directory:path.join(directory,'shipments'),cipher,restrictPermissions:false,now:clock}),security=createSecurity({store,now:clock});
    const api=createApi({store,security,requireStaffIdentity:false,shipmentStore,fetchImpl:provider.fetchImpl,now:clock,registerCipher:cipher,staffCipher:cipher,customerAccountsCipher:cipher,printer:{listPrinters:async()=>[readyPrinter],printZpl:async()=>({status:'queued',windowsJobId:++prints}),createTestLabel:()=>''}}),server=await createAppServer({store,security,apiHandler:api});server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;let cookie='',csrf='';
    const request=async(route,payload)=>{const method=payload===undefined?'GET':'POST',r=await fetch(base+route,{method,headers:{cookie,...(method==='GET'?{}:{origin:base,'content-type':'application/json','x-csrf-token':csrf})},...(method==='GET'?{}:{body:JSON.stringify(payload)})});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];const body=await r.json();if(body.csrfToken)csrf=body.csrfToken;return {status:r.status,body};};
    current={store,shipmentStore,api,server,request};await request('/api/session');return current;
  }
  let app=await start();assert.equal((await app.request('/api/setup',{pin:'824691',settings})).status,200);await app.store.update(d=>{d.shipping=structuredClone(shipping);});
  assert.equal((await app.request('/api/providers/easypost',{apiKey:liveKey,environment:'production',carrierAccounts:accountIds,resaleConfirmed:true})).status,200);
  assert.equal((await app.request('/api/register/settings',{requestId:randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(k=>[k,{exempt:true}]))})).status,200);
  const rates=await app.request('/api/rates',packageDetails);assert.equal(rates.status,200,JSON.stringify(rates.body));const quote=rates.body.quotes.find(v=>v.carrier==='ups');
  const prepared=await app.request('/api/shipments/prepare',{quoteId:quote.id,recipientContact,contentsAllowed:true});assert.equal(prepared.status,200,JSON.stringify(prepared.body));const job=prepared.body;
  const view=await app.request('/api/register/shipping-checkout',{action:'begin',shipmentId:job.id});assert.equal(view.status,200,JSON.stringify(view.body));
  const payload={action:'pay',requestId:randomUUID(),shipmentId:job.id,cartId:view.body.cart.id,expectedRevision:view.body.cart.revision,expectedSubtotalCents:view.body.cart.subtotalCents,expectedTaxCents:view.body.cart.taxCents,expectedTotalCents:view.body.cart.totalCents,checkoutSnapshot:view.body.checkoutSnapshot,tenderedCents:13000};
  const paid=await app.request('/api/register/shipping-checkout',payload);assert.equal(paid.status,200,JSON.stringify(paid.body));assert.equal(paid.body.receipt.changeCents,1000);assert.equal(provider.buyCount(),0);assert.equal(prints,0);
  const eventsDirectory=path.join(directory,'register','events'),events=await readdir(eventsDirectory);assert.ok(events.length>0);const raw=(await Promise.all(events.filter(name=>name.endsWith('.protected.json')).map(name=>readFile(path.join(eventsDirectory,name),'utf8')))).join('');assert.ok(!raw.includes('Test Recipient')&&!raw.includes(paid.body.receipt.receiptNumber),'Protected disk journal contains no plain receipt or recipient');
  await stop();app=await start();assert.equal((await app.request('/api/unlock',{pin:'824691'})).status,200);
  const reopened=await app.request('/api/register/shipping-checkout',{action:'begin',shipmentId:job.id});assert.equal(reopened.status,200,JSON.stringify(reopened.body));assert.equal(reopened.body.phase,'paid');assert.equal(reopened.body.receipt.id,paid.body.receipt.id);
  const recovered=await app.request('/api/register/shipping-checkout',payload);assert.equal(recovered.status,200,JSON.stringify(recovered.body));assert.equal(recovered.body.recovered,true);assert.equal(recovered.body.receipt.id,paid.body.receipt.id);
  const sales=await app.request('/api/register/sales');assert.equal(sales.body.sales.length,1);
  const purchase=await app.request('/api/shipments/'+job.id+'/purchase',{saleId:paid.body.receipt.id,customerTotalCents:job.customerTotalCents});assert.notEqual(purchase.status,200,JSON.stringify(purchase.body));assert.match(purchase.body.code,/QUOTE|REVIEW|STALE/);assert.equal(provider.buyCount(),0);assert.equal(prints,0);assert.equal((await app.request('/api/register/sales')).body.sales.length,1);
});
