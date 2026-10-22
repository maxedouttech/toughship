import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {createAppServer} from '../server.mjs';
import {createApi} from '../lib/api.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createMemoryReportStore} from '../lib/reports.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';

const PIN='824691';
const SHIPMENT={origin:'95354',destination:'10001',country:'US',weightLb:'2',weightOz:'3',length:'12',width:'9',height:'6',shipDate:'2099-01-01',addressType:'residential',packaging:'own',contents:'Books',declaredValue:'',signature:'none',destinationStreet:'20 Example Street',destinationStreet2:'Suite 2',destinationCity:'New York',destinationState:'NY',contentsKind:'goods',customsValue:'',manufactureCountry:'US',customsConfirmed:false};
const CONTACT={name:'Alice Example',company:'Example Co',phone:'+12095550100',email:'alice@example.test',address:{streetLines:['20 Example Street','Suite 2'],city:'New York',state:'NY',postalCode:'10001',countryCode:'US',residential:true}};
async function start(t){
  const clock={value:Date.UTC(2026,9,21,18)},requests=[];
  const store=createMemoryStore({managerPinHash:await hashPin(PIN),settings:{configured:true,businessName:'Counter fixture',markupPercent:'20',flatFee:'0.00',pickupMethod:'dropoff',origin:{streetLines:['123 Origin Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact:{name:'PRIVATE SENDER',phone:'PRIVATE PHONE'}}}});
  const jobs=createMemoryShipmentStore(),reports=createMemoryReportStore(),security=createSecurity({store,now:()=>clock.value});
  const fetchImpl=async(url,options)=>{requests.push({url,options});return new Response(JSON.stringify({features:[{properties:{housenumber:'1600',street:'Pennsylvania Avenue Northwest',city:'Washington',state:'District of Columbia',postcode:'20500',countrycode:'us'}}]}),{headers:{'Content-Type':'application/json'}});};
  const apiHandler=createApi({store,security,now:()=>clock.value,fetchImpl,shipmentStore:jobs,reportStore:reports});
  const server=await createAppServer({store,security,apiHandler});server.listen(0,'127.0.0.1');await once(server,'listening');
  const base=`http://127.0.0.1:${server.address().port}`;
  t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
  function client(){let cookie='',token='';return {async request(path,payload,options={}){const method=options.method||(payload===undefined?'GET':'POST'),headers={cookie,...(method!=='GET'?{origin:base,'content-type':'application/json','x-csrf-token':token}:{}),...options.headers};const response=await fetch(base+path,{method,headers,...(method!=='GET'?{body:JSON.stringify(payload||{})}:{})});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const body=response.headers.get('content-type')?.includes('application/json')?await response.json():await response.text();if(body.csrfToken)token=body.csrfToken;return {status:response.status,body,headers:response.headers};},async unlock(){await this.request('/api/session');const r=await this.request('/api/unlock',{pin:PIN});assert.equal(r.status,200);return r;}};}
  return {clock,store,jobs,reports,requests,client};
}

test('counter APIs keep private address book out of session and protect writes with CSRF',async t=>{
  const app=await start(t),staff=app.client();await staff.request('/api/session');
  const initial=await staff.request('/api/counter');assert.equal(initial.body.onlineAddressSuggestions,false);assert.deepEqual(initial.body.boxPresets,[]);
  const rejected=await staff.request('/api/counter/contacts',CONTACT,{headers:{'x-csrf-token':'0'.repeat(64)}});assert.equal(rejected.status,403);
  const saved=await staff.request('/api/counter/contacts',CONTACT);assert.equal(saved.status,200);assert.equal(saved.body.contact.address.streetLines[1],'Suite 2');
  const state=await staff.request('/api/session');assert.ok(!JSON.stringify(state.body).includes(CONTACT.email));assert.ok(!JSON.stringify(state.body).includes(CONTACT.address.streetLines[0]));
  const suggestions=await staff.request('/api/counter/suggest',{query:'Ali',country:'US'});assert.equal(suggestions.body.contacts[0].id,saved.body.contact.id);
  const deleting=await staff.request(`/api/counter/contacts/${saved.body.contact.id}`,{},{method:'DELETE'});assert.equal(deleting.status,401);
  const manager=app.client();await manager.unlock();assert.equal((await manager.request(`/api/counter/contacts/${saved.body.contact.id}`,{},{method:'DELETE'})).status,200);
  assert.equal(app.requests.length,0,'Local customers never need an external request');
});

test('online address assistance requires manager opt-in and sends only query and country',async t=>{
  const app=await start(t),staff=app.client();await staff.request('/api/session');
  assert.equal((await staff.request('/api/address/suggest',{query:'1600 Pennsylvania Avenue',country:'US'})).status,409);assert.equal(app.requests.length,0);
  assert.equal((await staff.request('/api/counter/preferences',{onlineAddressSuggestions:true})).status,401);
  const manager=app.client(),unlocked=await manager.unlock();assert.equal(unlocked.body.manager.expiresAt,app.clock.value+300000);
  assert.equal((await manager.request('/api/counter/preferences',{onlineAddressSuggestions:true,weightLb:'2'})).status,400);
  assert.equal((await manager.request('/api/counter/preferences',{onlineAddressSuggestions:true})).status,200);
  const response=await staff.request('/api/address/suggest',{query:'1600 Pennsylvania Avenue',country:'US',name:'PRIVATE RECIPIENT',email:'PRIVATE EMAIL'});
  assert.equal(response.status,200);assert.equal(response.body.suggestions[0].address.state,'DC');assert.equal(app.requests.length,1);
  const url=new URL(app.requests[0].url);assert.equal(url.origin,'https://photon.komoot.io');assert.deepEqual([...url.searchParams.keys()].sort(),['countrycode','lang','limit','q']);assert.ok(!JSON.stringify(app.requests).includes('PRIVATE'));
  app.clock.value+=300001;assert.equal((await manager.request('/api/counter/preferences',{onlineAddressSuggestions:false})).status,401);assert.equal((await manager.request('/api/session')).body.manager.expiresAt,0);
});

test('reports cover all history, save a local snapshot and protect CSV after manager expiry',async t=>{
  const app=await start(t),staff=app.client();await staff.request('/api/session');assert.equal((await staff.request('/api/reports')).status,401);
  for(let i=0;i<125;i++)await app.jobs.create({id:randomUUID(),quoteId:randomUUID(),createdAt:'2026-10-21T18:00:00.000Z',updatedAt:'2026-10-21T18:00:00.000Z',carrier:'ups',status:'purchased',serviceName:'Ground',ticketNumber:`000${i}`,trackingNumber:`TEST-${i}`,source:'api',customerTotalCents:1200,carrierEstimateCents:950,carrierChargeCents:1000,payment:{confirmed:true,reference:'PRIVATE PAYMENT NOTE'},shipment:{destination:{contact:{email:'PRIVATE RECIPIENT'}}},printStatus:'queued'});
  const manager=app.client();await manager.unlock();
  const preview=await manager.request('/api/reports/preview',{from:'2026-10-21',to:'2026-10-21'});assert.equal(preview.status,200,JSON.stringify(preview.body));assert.equal(preview.body.rows.length,125);assert.equal(preview.body.totals.confirmedDifferenceCents,25000);assert.ok(!JSON.stringify(preview.body).includes('PRIVATE'));
  const saved=await manager.request('/api/reports/save',{ticketQuery:'000124'});assert.equal(saved.status,200);assert.equal(saved.body.rows.length,1);assert.equal(saved.body.rows[0].ticketReference,'000124');
  assert.equal((await manager.request('/api/reports')).body.reports.length,1);
  const csv=await manager.request(`/api/reports/${saved.body.id}/csv`);assert.equal(csv.status,200);assert.ok(csv.headers.get('content-disposition').includes('attachment'));assert.ok(csv.body.includes('000124'));assert.ok(!csv.body.includes('PRIVATE'));
  app.clock.value+=300001;assert.equal((await manager.request(`/api/reports/${saved.body.id}`)).status,401);assert.equal((await manager.request(`/api/reports/${saved.body.id}/csv`)).status,401);
});

test('browser helper review is session-bound and rejects changed package or store address',async t=>{
  const app=await start(t),staff=app.client();await staff.request('/api/session');
  const prepared=await staff.request('/api/helper/package',{shipment:{...SHIPMENT,recipientContact:{email:'PRIVATE RECIPIENT'},ticketNumber:'PRIVATE TICKET'}});assert.equal(prepared.status,200,JSON.stringify(prepared.body));assert.equal(prepared.body.shipment.originDetails.streetLines[0],'123 Origin Street');assert.ok(!JSON.stringify(prepared.body).includes('PRIVATE'));
  const captured=await staff.request('/api/helper/capture',{snapshotId:prepared.body.snapshotId,carrier:'ups',pageUrl:'https://www.ups.com/us/en/shipping/quote?private=SECRET',candidates:[{serviceName:'Ground',baseAmountUSD:'10.00',evidenceText:'UPS Ground USD 10.00 total'}]});assert.equal(captured.status,200);assert.ok(!JSON.stringify(captured.body).includes('SECRET'));
  const review={snapshotId:prepared.body.snapshotId,captureId:captured.body.capture.id,candidateIndex:0,confirmed:true,pricingBasis:'account',shipment:SHIPMENT};
  const other=app.client();await other.request('/api/session');assert.equal((await other.request('/api/helper/captures')).status,409);
  assert.equal((await staff.request('/api/helper/accept',{...review,shipment:{...SHIPMENT,height:'7'}})).status,409);
  await app.store.update(d=>{d.settings.origin.streetLines=['456 Changed Origin'];});assert.equal((await staff.request('/api/helper/accept',review)).status,409);
  await app.store.update(d=>{d.settings.origin.streetLines=['123 Origin Street'];});const accepted=await staff.request('/api/helper/accept',review);assert.equal(accepted.status,200,JSON.stringify(accepted.body));assert.equal(accepted.body.candidate.baseCents,1000);const repeated=await staff.request('/api/helper/accept',review);assert.equal(repeated.status,200);assert.deepEqual(repeated.body,accepted.body);
});


test('helper API keeps store origin while removing customer sender and preserving manual-return flag',async t=>{
  const app=await start(t),staff=app.client();await staff.request('/api/session');
  const sender={name:'PRIVATE CUSTOMER NAME',phone:'2095550199',address:{streetLines:['987 PRIVATE RETURN','Unit 8'],city:'Private City',state:'CA',postalCode:'90210',countryCode:'US'}};
  const prepared=await staff.request('/api/helper/package',{shipment:{...SHIPMENT,origin:'90210',originDetails:sender.address,sender,customReturnAddress:false}});
  assert.equal(prepared.status,200,JSON.stringify(prepared.body));assert.equal(prepared.body.shipment.customReturnAddress,true);
  assert.equal(prepared.body.shipment.origin,'95354');assert.equal(prepared.body.shipment.originDetails.streetLines[0],'123 Origin Street');
  for(const value of ['PRIVATE CUSTOMER NAME','2095550199','987 PRIVATE RETURN','Unit 8','Private City','90210'])assert.equal(JSON.stringify(prepared.body).includes(value),false,value);
  for(const suffix of ['', '?senderSafety=separate-v0','?senderSafety=true']){
    const legacy=await staff.request('/api/helper/package'+suffix);assert.equal(legacy.status,409);assert.equal(legacy.body.code,'HELPER_UPDATE_REQUIRED');assert.match(legacy.body.error,/0\.2\.1/);
    assert.equal(legacy.body.shipment,undefined,'Legacy helper receives no snapshot to fill');assert.equal(JSON.stringify(legacy.body).includes('123 Origin Street'),false);assert.equal(JSON.stringify(legacy.body).includes('PRIVATE'),false);
  }
  const capable=await staff.request('/api/helper/package?senderSafety=separate-v1');assert.equal(capable.status,200);assert.deepEqual(capable.body,prepared.body);
  const captured=await staff.request('/api/helper/capture',{snapshotId:prepared.body.snapshotId,carrier:'ups',pageUrl:'https://www.ups.com/us/en/shipping/quote',candidates:[{serviceName:'Ground',baseAmountUSD:'10.00',evidenceText:'UPS Ground USD 10.00 total'}]});assert.equal(captured.status,200);
  const review={snapshotId:prepared.body.snapshotId,captureId:captured.body.capture.id,candidateIndex:0,confirmed:true,pricingBasis:'account',shipment:{...SHIPMENT,sender}};
  const changed=await staff.request('/api/helper/accept',{...review,shipment:SHIPMENT});assert.equal(changed.status,409);assert.equal(changed.body.code,'STALE_HELPER_PACKAGE');
  const accepted=await staff.request('/api/helper/accept',review);assert.equal(accepted.status,200,JSON.stringify(accepted.body));assert.equal(accepted.body.candidate.baseCents,1000);
  assert.equal(app.requests.length,0,'Helper and customer details make no outbound service requests');
  await staff.request('/api/helper/package',{shipment:SHIPMENT});
  const ordinaryLegacy=await staff.request('/api/helper/package');assert.equal(ordinaryLegacy.status,200);assert.equal(ordinaryLegacy.body.shipment.customReturnAddress,false,'Old helper still supports shipments without customer return details');
});
