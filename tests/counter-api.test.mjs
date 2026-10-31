import {fixturePaymentLedger} from './register-test-ledger.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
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
  const fetchImpl=async(url,options)=>{requests.push({url,options});return new Response(JSON.stringify(new URL(url).hostname==='api.zippopotam.us'?{'country abbreviation':'US','post code':'95354',places:[{'place name':'Modesto','state abbreviation':'CA'}]}:{features:[{properties:{housenumber:'1600',street:'Pennsylvania Avenue Northwest',city:'Washington',state:'District of Columbia',postcode:'20500',countrycode:'us'}}]}),{headers:{'Content-Type':'application/json'}});};
  const apiHandler=createApi({paymentLedger:fixturePaymentLedger,store,security,now:()=>clock.value,fetchImpl,shipmentStore:jobs,reportStore:reports});
  const server=await createAppServer({store,security,apiHandler});server.listen(0,'127.0.0.1');await once(server,'listening');
  const base=`http://127.0.0.1:${server.address().port}`;
  t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
  function client(){let cookie='',token='';return {async request(path,payload,options={}){const method=options.method||(payload===undefined?'GET':'POST'),headers={cookie,...(method!=='GET'?{origin:base,'content-type':'application/json','x-csrf-token':token}:{}),...options.headers};const response=await fetch(base+path,{method,headers,...(method!=='GET'?{body:JSON.stringify(payload||{})}:{})});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const body=response.headers.get('content-type')?.includes('application/json')?await response.json():await response.text();if(body.csrfToken)token=body.csrfToken;return {status:response.status,body,headers:response.headers};},async unlock(){await this.request('/api/session');const r=await this.request('/api/unlock',{pin:PIN});assert.equal(r.status,200);return r;}};}
  return {clock,store,jobs,reports,requests,client};
}

test('offline locality API works with online help off, preserves store data and never sends a lookup outside the PC',async t=>{const app=await start(t),staff=app.client();await staff.request('/api/session');const before=app.store.read();const blocked=await staff.request('/api/address/postal/local',{country:'US',postalCode:'95354'},{headers:{'x-csrf-token':'0'.repeat(64)}});assert.equal(blocked.status,403);for(const [country,postalCode,city]of [['US','95354','Modesto'],['CA','M5V2T6','Toronto']]){const result=await staff.request('/api/address/postal/local',{country,postalCode});assert.equal(result.status,200);assert.equal(result.body.source,'offline');assert.ok(result.body.places.some(row=>row.city===city));}assert.equal((await staff.request('/api/address/postal/local',{country:'US',postalCode:'95354',email:'PRIVATE_EMAIL'})).status,400);const unknown=await staff.request('/api/address/postal/local',{country:'US',postalCode:'00000'});assert.equal(unknown.status,200);assert.deepEqual(unknown.body.places,[]);assert.deepEqual(app.store.read(),before);assert.equal(app.requests.length,0);});

test('counter APIs keep private address book out of session and protect writes with CSRF',async t=>{
  const app=await start(t),staff=app.client();const session=await staff.request('/api/session'),health=await staff.request('/api/health'),metadata=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
  assert.equal(session.body.version,health.body.version,'Installed session and launcher health must identify the same release');assert.equal(session.body.version,metadata.version,'Both APIs must match the installed package version');
  const initial=await staff.request('/api/counter');assert.equal(initial.body.onlineAddressSuggestions,false);assert.deepEqual(initial.body.boxPresets,[]);
  const rejected=await staff.request('/api/counter/contacts',CONTACT,{headers:{'x-csrf-token':'0'.repeat(64)}});assert.equal(rejected.status,403);
  const saved=await staff.request('/api/counter/contacts',CONTACT);assert.equal(saved.status,200);assert.equal(saved.body.contact.address.streetLines[1],'Suite 2');
  const state=await staff.request('/api/session');assert.ok(!JSON.stringify(state.body).includes(CONTACT.email));assert.ok(!JSON.stringify(state.body).includes(CONTACT.address.streetLines[0]));
  const suggestions=await staff.request('/api/counter/suggest',{query:'Ali',country:'US'});assert.equal(suggestions.body.contacts[0].id,saved.body.contact.id);
  const deleting=await staff.request(`/api/counter/contacts/${saved.body.contact.id}`,{},{method:'DELETE'});assert.equal(deleting.status,401);
  const manager=app.client();await manager.unlock();assert.equal((await manager.request(`/api/counter/contacts/${saved.body.contact.id}`,{},{method:'DELETE'})).status,200);
  assert.equal(app.requests.length,0,'Local customers never need an external request');
});

test('online address assistance requires manager opt-in and sends only street/locality fields',async t=>{
  const app=await start(t),staff=app.client();await staff.request('/api/session');
  assert.equal((await staff.request('/api/address/suggest',{query:'1600 Pennsylvania Avenue',country:'US'})).status,409);assert.equal(app.requests.length,0);
  assert.equal((await staff.request('/api/counter/preferences',{onlineAddressSuggestions:true})).status,401);
  const manager=app.client(),unlocked=await manager.unlock();assert.equal(unlocked.body.manager.expiresAt,app.clock.value+1800000);
  assert.equal((await manager.request('/api/counter/preferences',{onlineAddressSuggestions:true,weightLb:'2'})).status,400);
  assert.equal((await manager.request('/api/counter/preferences',{onlineAddressSuggestions:true})).status,200);
  const response=await staff.request('/api/address/suggest',{query:'1600 Pennsylvania Avenue',country:'US',postalCode:'20500',name:'PRIVATE RECIPIENT',email:'PRIVATE EMAIL',street2:'PRIVATE UNIT'});
  assert.equal(response.status,200);assert.equal(response.body.suggestions[0].address.state,'DC');assert.equal(app.requests.length,1);
  const url=new URL(app.requests[0].url);assert.equal(url.origin,'https://photon.komoot.io');assert.equal(url.pathname,'/structured');assert.deepEqual([...url.searchParams.keys()].sort(),['countrycode','housenumber','lang','layer','limit','postcode','street']);assert.ok(!JSON.stringify(app.requests).includes('PRIVATE'));
  app.clock.value+=1800001;assert.equal((await manager.request('/api/counter/preferences',{onlineAddressSuggestions:false})).status,401);assert.equal((await manager.request('/api/session')).body.manager.expiresAt,0);
});

test('address-only local API filters aliases before its cap and returns no contact identity or external requests',async t=>{
  const app=await start(t),staff=app.client();await staff.request('/api/session');
  for(let i=0;i<10;i++)await staff.request('/api/counter/contacts',{...CONTACT,name:`1010 Tenth Street identity ${i}`,address:{...CONTACT.address,streetLines:['1010 10th Street'],city:'Modesto',state:'CA',postalCode:'95351'}});
  const correct=await staff.request('/api/counter/contacts',{...CONTACT,name:'PRIVATE MATCHING CUSTOMER',address:{...CONTACT.address,streetLines:['1010 10th Street','Suite 3'],city:'Modesto',state:'CA',postalCode:'95354'}});
  const found=await staff.request('/api/counter/suggest',{query:'1010 Tenth St',country:'US',postalCode:'95354',city:'Modesto',state:'CA',addressOnly:true});assert.equal(found.status,200);assert.deepEqual(found.body.contacts,[{id:correct.body.contact.id,address:correct.body.contact.address}]);
  for(const privateValue of ['PRIVATE MATCHING CUSTOMER',CONTACT.email,CONTACT.phone])assert.equal(JSON.stringify(found.body).includes(privateValue),false);
  assert.deepEqual((await staff.request('/api/counter/suggest',{query:'PRIVATE MATCHING CUSTOMER',country:'US',postalCode:'95354',addressOnly:true})).body.contacts,[]);
  assert.equal((await staff.request('/api/counter/suggest',{query:'PRIVATE MATCHING CUSTOMER'})).body.contacts[0].name,'PRIVATE MATCHING CUSTOMER');
  assert.equal(app.requests.length,0,'Both address-only and ordinary local searches remain entirely offline');
});

test('postal city/state API preserves opt-in, CSRF, private fields and independent retry hints',async t=>{
  const app=await start(t),staff=app.client();await staff.request('/api/session');
  assert.equal((await staff.request('/api/address/postal',{country:'US',postalCode:'95354'})).status,409);assert.equal(app.requests.length,0);
  const manager=app.client();await manager.unlock();await manager.request('/api/counter/preferences',{onlineAddressSuggestions:true});
  assert.equal((await staff.request('/api/address/postal',{country:'US',postalCode:'95354'},{headers:{'x-csrf-token':'0'.repeat(64)}})).status,403);
  const postal=await staff.request('/api/address/postal',{country:'US',postalCode:'95354-1234',street:'PRIVATE STREET',name:'PRIVATE CUSTOMER',phone:'PRIVATE PHONE'});
  assert.equal(postal.status,200);assert.deepEqual(postal.body.places,[{city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US'}]);assert.equal(app.requests.length,1);assert.equal(app.requests[0].url,'https://api.zippopotam.us/us/95354');assert.ok(!JSON.stringify(app.requests).includes('PRIVATE'));
  const cached=await staff.request('/api/address/postal',{country:'US',postalCode:'95354'});assert.equal(cached.status,200);assert.equal(app.requests.length,1);
  const busy=await staff.request('/api/address/postal',{country:'US',postalCode:'95351'});assert.equal(busy.status,429);assert.equal(busy.body.code,'ADDRESS_LOOKUP_BUSY');assert.equal(busy.body.retryAfterMs,1100);
  const street=await staff.request('/api/address/suggest',{query:'1600 Pennsylvania Avenue',country:'US',postalCode:'20500'});assert.equal(street.status,200);assert.equal(street.body.suggestions.length,1);assert.equal(app.requests.length,2);
  const streetBusy=await staff.request('/api/address/suggest',{query:'1601 Pennsylvania Avenue',country:'US',postalCode:'20500'});assert.equal(streetBusy.status,429);assert.equal(streetBusy.body.retryAfterMs,1100);
  await manager.request('/api/counter/preferences',{onlineAddressSuggestions:false});assert.equal((await staff.request('/api/address/postal',{country:'US',postalCode:'95354'})).status,409);assert.equal(app.requests.length,2);
});

test('reports cover all history, save a local snapshot and protect CSV after manager expiry',async t=>{
  const app=await start(t),staff=app.client();await staff.request('/api/session');assert.equal((await staff.request('/api/reports')).status,401);
  for(let i=0;i<125;i++)await app.jobs.create({id:randomUUID(),quoteId:randomUUID(),createdAt:'2026-10-21T18:00:00.000Z',updatedAt:'2026-10-21T18:00:00.000Z',carrier:'ups',status:'purchased',serviceName:'Ground',ticketNumber:`000${i}`,trackingNumber:`TEST-${i}`,source:'api',customerTotalCents:1200,carrierEstimateCents:950,carrierChargeCents:1000,payment:{confirmed:true,reference:'PRIVATE PAYMENT NOTE'},shipment:{destination:{contact:{email:'PRIVATE RECIPIENT'}}},printStatus:'queued'});
  const manager=app.client();await manager.unlock();
  const preview=await manager.request('/api/reports/preview',{from:'2026-10-21',to:'2026-10-21'});assert.equal(preview.status,200,JSON.stringify(preview.body));assert.equal(preview.body.rows.length,125);assert.equal(preview.body.totals.confirmedDifferenceCents,25000);assert.ok(!JSON.stringify(preview.body).includes('PRIVATE'));
  const saved=await manager.request('/api/reports/save',{ticketQuery:'000124'});assert.equal(saved.status,200);assert.equal(saved.body.rows.length,1);assert.equal(saved.body.rows[0].ticketReference,'000124');
  assert.equal((await manager.request('/api/reports')).body.reports.length,1);
  const csv=await manager.request(`/api/reports/${saved.body.id}/csv`);assert.equal(csv.status,200);assert.ok(csv.headers.get('content-disposition').includes('attachment'));assert.ok(csv.body.includes('000124'));assert.ok(!csv.body.includes('PRIVATE'));
  app.clock.value+=1800001;assert.equal((await manager.request(`/api/reports/${saved.body.id}`)).status,401);assert.equal((await manager.request(`/api/reports/${saved.body.id}/csv`)).status,401);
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

test('DHL boxes can be reviewed before any package is prepared; CSRF, session isolation, holds and exact acknowledgements remain enforced',async t=>{
  const app=await start(t),staff=app.client();await staff.request('/api/session');const payload={carrier:'dhl',pageUrl:'https://mydhl.express.dhl/us/en/shipment.html?secret=PRIVATE',packages:[{weightLb:2.2,weightOz:0,length:12,width:9,height:6},{weightLb:0,weightOz:14.5,length:8,width:6,height:4}]};
  assert.equal((await staff.request('/api/helper/box-import')).body.pending,null);assert.equal((await staff.request('/api/helper/box-import',payload,{headers:{'x-csrf-token':'0'.repeat(64)}})).status,403);const first=await staff.request('/api/helper/box-import',payload);assert.equal(first.status,200,JSON.stringify(first.body));assert.equal(first.body.pending.packageCount,2);assert.equal(first.body.pending.pageUrl,'https://mydhl.express.dhl/us/en/shipment.html');assert.equal(first.body.pending.packages[0].weightLb,2.2);assert.equal((await app.jobs.listAll()).length,0);assert.equal(app.requests.length,0);
  assert.equal((await staff.request('/api/helper/package')).status,409,'A carrier measurement read does not prepare a quote package');const other=app.client();await other.request('/api/session');assert.equal((await other.request('/api/helper/box-import')).body.pending,null);assert.equal((await other.request('/api/helper/box-import/ack',{id:first.body.pending.id,intent:'apply'})).status,409);
  const latest=await staff.request('/api/helper/box-import',{...payload,packages:[payload.packages[0]]});assert.equal((await staff.request('/api/helper/box-import/ack',{id:first.body.pending.id,intent:'apply'})).status,409);assert.equal((await staff.request('/api/helper/box-import')).body.pending.id,latest.body.pending.id);
  await app.store.update(data=>{data.shippingHold={id:randomUUID(),type:'website_workflow'};});assert.equal((await staff.request('/api/helper/box-import',payload)).status,409);assert.equal((await staff.request('/api/helper/box-import/ack',{id:latest.body.pending.id,intent:'apply'})).status,409);assert.equal((await staff.request('/api/helper/box-import/ack',{id:latest.body.pending.id,intent:'discard'})).status,200);assert.equal((await staff.request('/api/helper/box-import')).body.pending,null);
  await app.store.update(data=>{delete data.shippingHold;});await app.jobs.create({id:randomUUID(),quoteId:'paid-guided-import-guard',source:'website',status:'website_in_progress'});assert.equal((await staff.request('/api/helper/box-import',payload)).status,409,'An active paid record blocks import even if its hold metadata is missing');assert.equal(app.requests.length,0);
});

test('carrier box import rechecks a purchase hold that begins while shipment metadata is loading',async t=>{
  const app=await start(t),staff=app.client();await staff.request('/api/session');const original=app.jobs.listAll;let inject=true;app.jobs.listAll=async()=>{if(inject){inject=false;await app.store.update(data=>{data.shippingHold={id:randomUUID()};});}return original.call(app.jobs);};const result=await staff.request('/api/helper/box-import',{carrier:'dhl',pageUrl:'https://mydhl.express.dhl/ship',packages:[{weightLb:2,weightOz:0,length:12,width:9,height:6}]});assert.equal(result.status,409);assert.equal(result.body.code,'BOX_IMPORT_SHIPMENT_HELD');assert.equal((await staff.request('/api/helper/box-import')).body.pending,null);
});

test('automatic DHL HTTP transport requires CSRF and the registered customer, keeps OFF status cheap and revokes on paid holds',async t=>{
  const app=await start(t),staff=app.client();await staff.request('/api/session');const original=app.jobs.listAll;let scans=0;app.jobs.listAll=async()=>{scans++;return original.call(app.jobs);};
  const draftId=randomUUID();assert.equal((await staff.request('/api/helper/box-sync/status')).body.draftId,null);assert.equal((await staff.request('/api/helper/box-sync/register',{previousDraftId:null,draftId},{headers:{'x-csrf-token':'0'.repeat(64)}})).status,403);assert.equal((await staff.request('/api/helper/box-sync/register',{previousDraftId:null,draftId})).status,200);for(let i=0;i<5;i++)await staff.request('/api/helper/box-sync/status');assert.equal(scans,0);
  const first=await staff.request('/api/helper/box-sync/start',{draftId});assert.equal(first.status,200);const lease=first.body.lease,payload={leaseId:lease.id,draftId,sequence:1,carrier:'dhl',pageUrl:'https://mydhl.express.dhl/shipment',packages:[{weightLb:2.2,weightOz:0,length:12,width:9,height:6}]},captured=await staff.request('/api/helper/box-sync/capture',payload);assert.equal(captured.status,200);assert.equal(captured.body.draftId,draftId);assert.equal(captured.body.lease.id,lease.id);assert.equal(captured.body.pending.packages[0].weightLb,2.2);assert.equal((await staff.request('/api/helper/package')).status,409,'Auto measurements do not prepare a quote');
  const other=app.client();await other.request('/api/session');assert.equal((await other.request('/api/helper/box-sync/status')).body.lease,null);assert.equal((await other.request('/api/helper/box-sync/capture',payload)).status,409);
  await app.store.update(data=>{data.shippingHold={id:randomUUID(),type:'website_workflow'};});const held=await staff.request('/api/helper/box-sync/status');assert.equal(held.body.lease,null);assert.equal(held.body.pending,null);assert.equal((await staff.request('/api/helper/box-sync/ack',{leaseId:lease.id,draftId,captureId:captured.body.pending.id})).status,409);assert.equal((await staff.request('/api/helper/box-sync/start',{draftId})).status,409);await app.store.update(data=>{delete data.shippingHold;});assert.equal((await staff.request('/api/helper/box-sync/status')).body.lease,null);assert.equal((await app.jobs.listAll()).length,0);assert.equal(app.requests.length,0);
});

test('automatic DHL price HTTP transport needs explicit consent and CSRF and never prepares, chooses, rates or buys a shipment',async t=>{
  const app=await start(t),staff=app.client();await staff.request('/api/session');const draftId=randomUUID(),base='/api/helper/box-sync';await staff.request(base+'/register',{previousDraftId:null,draftId});let lease=(await staff.request(base+'/start',{draftId})).body.lease;
  const quote={origin:{countryName:'United States',postalCode:'95354',city:'Modesto'},destination:{countryName:'United States',postalCode:'10001',city:'New York'},shipDate:'2026-10-21',goodsValueUSD:'50.00',shipmentProtection:false,scope:'shipment',packageCount:1,pricingBasis:'website',candidates:[{serviceName:'DHL EXPRESS DOMESTIC',baseAmountUSD:'132.76',evidenceText:'DHL EXPRESS DOMESTIC · Whole shipment total 132.76 USD for 1 box.'}]};
  const capture=sequence=>({leaseId:lease.id,draftId,sequence,state:'quote',carrier:'dhl',pageUrl:'https://mydhl.express.dhl/us/en/shipment.html?secret=PRIVATE',packages:[{weightLb:2.2,weightOz:0,length:10.08,width:5.55,height:5.47}],quote});
  assert.equal((await staff.request(base+'/capture',capture(1))).status,409);assert.equal((await staff.request(base+'/start',{draftId,includeRates:'true'})).status,400);assert.equal((await staff.request(base+'/start',{draftId,includeRates:true},{headers:{'x-csrf-token':'0'.repeat(64)}})).status,403);
  lease=(await staff.request(base+'/start',{draftId,includeRates:true})).body.lease;assert.equal(lease.includeRates,true);assert.equal((await staff.request(base+'/capture',capture(1),{headers:{'x-csrf-token':'0'.repeat(64)}})).status,403);const captured=await staff.request(base+'/capture',capture(1));assert.equal(captured.status,200,JSON.stringify(captured.body));assert.equal(captured.body.pending.quote.candidates[0].baseCents,13276);assert.equal(captured.body.pending.quote.totalCents,undefined);assert.equal(captured.body.pending.expiresAt,lease.expiresAt);assert.ok(!JSON.stringify(captured.body).includes('PRIVATE'));assert.equal((await staff.request('/api/helper/package')).status,409);
  const other=app.client();await other.request('/api/session');assert.equal((await other.request(base+'/status')).body.pending,null);assert.equal((await other.request(base+'/capture',capture(2))).status,409);const ack=await staff.request(base+'/ack',{leaseId:lease.id,draftId,captureId:captured.body.pending.id});assert.equal(ack.status,200);assert.equal(ack.body.pending,null);assert.equal((await app.jobs.listAll()).length,0);assert.equal(app.requests.length,0);
});

test('automatic FedEx, UPS and USPS HTTP quotes use the same isolated CSRF and payment guards without carrier API requests',async t=>{
  const app=await start(t),staff=app.client(),other=app.client(),base='/api/helper/box-sync';await staff.request('/api/session');await other.request('/api/session');
  const draftId=randomUUID();await staff.request(base+'/register',{previousDraftId:null,draftId});
  const sources={fedex:['https://www.fedex.com/en-us/online/rating.html','FedEx Ground'],ups:['https://www.ups.com/ship/guided/origin','UPS Ground'],usps:['https://cns.usps.com/label-manager','USPS Ground Advantage']};
  for(const [carrier,[pageUrl,serviceName]] of Object.entries(sources)){
    assert.equal((await staff.request(base+'/start',{draftId,carrier,includeRates:true},{headers:{'x-csrf-token':'0'.repeat(64)}})).status,403);
    let lease=(await staff.request(base+'/start',{draftId,carrier})).body.lease;
    const capture=()=>({leaseId:lease.id,draftId,sequence:1,state:'quote',carrier,pageUrl:pageUrl+'?account=PRIVATE#results',packages:[{weightLb:2.2,weightOz:0,length:10.08,width:5.55,height:5.47},{weightLb:7,weightOz:0,length:20,width:9,height:6}],quote:{origin:{countryName:'United States',postalCode:'95354',city:'Modesto'},destination:{countryName:'United States',postalCode:'10001',city:'New York'},shipDate:'2026-10-21',goodsValueUSD:'50.00',shipmentProtection:false,addressType:'commercial',scope:'shipment',packageCount:2,pricingBasis:'website',candidates:[{serviceName,baseAmountUSD:'104.73',evidenceText:serviceName+' Whole shipment total USD 104.73 for 2 boxes.'}]}});
    assert.equal((await staff.request(base+'/capture',capture())).body.code,'CARRIER_PRICE_CONSENT_REQUIRED');
    lease=(await staff.request(base+'/start',{draftId,carrier,includeRates:true})).body.lease;assert.equal(lease.carrier,carrier);assert.equal(lease.includeRates,true);
    assert.equal((await staff.request(base+'/capture',capture(),{headers:{'x-csrf-token':'0'.repeat(64)}})).status,403);assert.equal((await other.request(base+'/capture',capture())).status,409);
    const result=await staff.request(base+'/capture',capture());assert.equal(result.status,200,JSON.stringify(result.body));assert.equal(result.body.pending.carrier,carrier);assert.equal(result.body.pending.quote.candidates[0].baseCents,10473);assert.equal(result.body.pending.packageCount,2);assert.equal(result.body.pending.pageUrl,pageUrl);assert.equal(JSON.stringify(result.body).includes('PRIVATE'),false);
    const waiting=await staff.request(base+'/capture',{leaseId:lease.id,draftId,sequence:2,state:'incomplete',reason:'  Show the carrier total in USD.  '});assert.equal(waiting.status,200);assert.equal(waiting.body.pending.reason,'Show the carrier total in USD.');assert.equal(waiting.body.pending.quote,undefined);assert.equal(waiting.body.pending.packages,undefined);assert.equal((await staff.request(base+'/status')).body.pending.reason,'Show the carrier total in USD.');
    assert.equal((await staff.request('/api/helper/package')).status,409,'Automatic quote transport does not prepare or choose a shipment');
    await app.store.update(data=>{data.shippingHold={id:randomUUID(),type:'website_workflow'};});assert.equal((await staff.request(base+'/status')).body.lease,null);assert.equal((await staff.request(base+'/ack',{leaseId:lease.id,draftId,captureId:result.body.pending.id})).status,409);assert.equal((await staff.request(base+'/start',{draftId,carrier,includeRates:true})).status,409);await app.store.update(data=>{delete data.shippingHold;});
    assert.equal((await staff.request(base+'/status')).body.lease,null,'Resolving payment work never resumes automatically');
  }
  assert.equal((await app.jobs.listAll()).length,0);assert.equal(app.requests.length,0,'The browser helper transport never calls a carrier or an address provider');
});
test('a paid shipment revokes pending automatic DHL prices and stops late price acknowledgement',async t=>{
  const app=await start(t),staff=app.client();await staff.request('/api/session');const draftId=randomUUID(),base='/api/helper/box-sync';await staff.request(base+'/register',{previousDraftId:null,draftId});const lease=(await staff.request(base+'/start',{draftId,includeRates:true})).body.lease;
  const capture=await staff.request(base+'/capture',{leaseId:lease.id,draftId,sequence:1,state:'quote',carrier:'dhl',pageUrl:'https://mydhl.express.dhl/us/en/shipment.html',packages:[{weightLb:2.2,weightOz:0,length:10.08,width:5.55,height:5.47}],quote:{origin:{countryName:'United States',postalCode:'95354',city:'Modesto'},destination:{countryName:'United States',postalCode:'10001',city:'New York'},shipDate:'2026-10-21',goodsValueUSD:'50.00',shipmentProtection:false,scope:'shipment',packageCount:1,pricingBasis:'website',candidates:[{serviceName:'DHL EXPRESS DOMESTIC',baseAmountUSD:'132.76',evidenceText:'DHL EXPRESS DOMESTIC · Whole shipment total 132.76 USD for 1 box.'}]}});assert.equal(capture.status,200);
  await app.store.update(data=>{data.shippingHold={id:randomUUID(),type:'website_workflow'};});const state=(await staff.request(base+'/status')).body;assert.equal(state.lease,null);assert.equal(state.pending,null);assert.equal((await staff.request(base+'/ack',{leaseId:lease.id,draftId,captureId:capture.body.pending.id})).status,409);assert.equal((await staff.request(base+'/start',{draftId,includeRates:true})).status,409);assert.equal((await app.jobs.listAll()).length,0);assert.equal(app.requests.length,0);
});

test('parallel four-carrier HTTP comparison keeps exact session and CSRF boundaries and independently acknowledges full multi-box quotes',async t=>{
  const app=await start(t),staff=app.client(),other=app.client(),base='/api/helper/box-sync',draftId=randomUUID();await staff.request('/api/session');await other.request('/api/session');await staff.request(base+'/register',{previousDraftId:null,draftId,protocolVersion:2});
  const sources={dhl:['https://mydhl.express.dhl/us/en/shipment.html','DHL EXPRESS DOMESTIC','104.73'],fedex:['https://www.fedex.com/en-us/online/rating.html','FedEx Ground','52.29'],ups:['https://www.ups.com/ship/guided/origin','UPS Ground','67.44'],usps:['https://cns.usps.com/label-manager','USPS Ground Advantage','34.12']},leases={};
  for(const carrier of Object.keys(sources)){
    const payload={draftId,carrier,includeRates:true,comparison:true};assert.equal((await staff.request(base+'/start',payload,{headers:{'x-csrf-token':'0'.repeat(64)}})).status,403);
    const result=await staff.request(base+'/start',payload);assert.equal(result.status,200);assert.equal(result.body.protocolVersion,2);assert.equal(result.body.lease.carrier,carrier);leases[carrier]=result.body.lease;
  }
  for(const[carrier,[pageUrl,serviceName,amount]]of Object.entries(sources)){
    const payload={leaseId:leases[carrier].id,draftId,sequence:1,state:'quote',carrier,pageUrl:pageUrl+'?account=PRIVATE',packages:[{weightLb:2.2,weightOz:0,length:11,width:6,height:6},{weightLb:4,weightOz:0,length:12,width:8,height:7}],quote:{origin:{countryName:'United States',postalCode:'95354',city:'Modesto'},destination:{countryName:'United States',postalCode:'10001',city:'New York'},shipDate:'2026-10-21',goodsValueUSD:'0.00',shipmentProtection:false,...(carrier==='dhl'?{}:{addressType:'commercial'}),scope:'shipment',packageCount:2,pricingBasis:'website',candidates:[{serviceName,baseAmountUSD:amount,evidenceText:serviceName+' Whole shipment total USD '+amount+' for 2 boxes.'}]}};
    assert.equal((await staff.request(base+'/capture',payload,{headers:{'x-csrf-token':'0'.repeat(64)}})).status,403);assert.equal((await other.request(base+'/capture',payload)).status,409);assert.equal((await staff.request(base+'/capture',payload)).status,200);
  }
  let state=(await staff.request(base+'/status')).body;assert.equal(state.connections.length,4);assert.equal(state.lease.id,leases.usps.id);assert.equal(JSON.stringify(state).includes('PRIVATE'),false);
  for(const source of state.connections){assert.equal(source.pending.packageCount,2);assert.equal(source.pending.packages[1].weightLb,4);assert.equal(source.pending.quote.candidates[0].baseCents,Math.round(Number(sources[source.carrier][2])*100));}
  const fedex=state.connections.find(value=>value.carrier==='fedex'),ack={leaseId:fedex.lease.id,draftId,captureId:fedex.pending.id};assert.equal((await staff.request(base+'/ack',ack,{headers:{'x-csrf-token':'0'.repeat(64)}})).status,403);assert.equal((await staff.request(base+'/ack',ack)).status,200);
  state=(await staff.request(base+'/status')).body;assert.equal(state.connections.find(value=>value.carrier==='fedex').pending,null);for(const carrier of['dhl','ups','usps'])assert.equal(state.connections.find(value=>value.carrier===carrier).pending.state,'quote');
  await app.store.update(data=>{data.shippingHold={id:randomUUID(),type:'website_workflow'};});state=(await staff.request(base+'/status')).body;assert.deepEqual(state.connections,[]);assert.equal(state.lease,null);assert.equal(state.pending,null);assert.equal((await app.jobs.listAll()).length,0);assert.equal(app.requests.length,0,'Comparing website quotes never calls carrier APIs or purchases a label');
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
