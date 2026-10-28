import {fixturePaymentLedger} from './register-test-ledger.mjs';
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

const shipment={origin:'90210',destination:'10001',country:'US',weightLb:'2',weightOz:'3',length:'12',width:'9',height:'6',shipDate:'2099-01-01',addressType:'residential',packaging:'own',contents:'Books',declaredValue:'',signature:'none',destinationStreet:'20 Example Street',destinationStreet2:'Suite 2',destinationCity:'New York',destinationState:'NY',contentsKind:'goods',customsValue:'',manufactureCountry:'US',customsConfirmed:false,sender:{name:'PRIVATE CUSTOMER SENDER',phone:'PRIVATE SENDER PHONE',address:{streetLines:['PRIVATE RETURN STREET'],city:'PRIVATE RETURN CITY',postalCode:'90210',countryCode:'US'}},recipientContact:{name:'PRIVATE LEGACY CONTACT',phone:'PRIVATE LEGACY PHONE'},ticketNumber:'PRIVATE TICKET',originDetails:{streetLines:['PRIVATE CLIENT ORIGIN']}};
async function fixture(t){
  const clock={value:Date.UTC(2026,9,21,18)},requests=[],store=createMemoryStore({managerPinHash:await hashPin('824691'),settings:{configured:true,businessName:'Counter fixture',markupPercent:'20',flatFee:'0.00',pickupMethod:'dropoff',origin:{streetLines:['123 Physical Store Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact:{name:'PRIVATE STORE CONTACT',phone:'PRIVATE STORE PHONE'}}}}),jobs=createMemoryShipmentStore(),security=createSecurity({store,now:()=>clock.value}),api=createApi({paymentLedger:fixturePaymentLedger,store,security,now:()=>clock.value,shipmentStore:jobs,reportStore:createMemoryReportStore(),fetchImpl:async(...args)=>{requests.push(args);throw new Error('No network requests are expected.');}}),server=await createAppServer({store,security,apiHandler:api});
  server.listen(0,'127.0.0.1');await once(server,'listening');const base=`http://127.0.0.1:${server.address().port}`;t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
  function client(){let cookie='',token='';return{async request(path,payload,extraHeaders={}){const method=payload===undefined?'GET':'POST',headers={cookie,...(payload!==undefined?{origin:base,'content-type':'application/json','x-csrf-token':token}:{}),...extraHeaders},response=await fetch(base+path,{method,headers,...(payload!==undefined?{body:JSON.stringify(payload)}:{})});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const body=await response.json();if(body.csrfToken)token=body.csrfToken;return{status:response.status,body,headers:response.headers};}};}
  const staff=client();await staff.request('/api/session');let draftId=null;
  async function prepare(options={}){const next=randomUUID(),registered=await staff.request('/api/helper/box-sync/register',{previousDraftId:draftId,draftId:next,...(options.legacy?{}:{protocolVersion:2})});assert.equal(registered.status,200,JSON.stringify(registered.body));draftId=next;const prepared=await staff.request('/api/helper/package',{shipment,reset:true});assert.equal(prepared.status,200,JSON.stringify(prepared.body));return{draftId,snapshotId:prepared.body.snapshotId,prepared:prepared.body};}
  return{clock,store,jobs,requests,staff,client,prepare};
}
const planPath=plan=>`/api/helper/quote-entry?planId=${plan.id}&capability=enter-once-v1`;

test('quote-entry HTTP is CSRF protected, session-bound, strict and ephemeral; the legacy helper remains contact-free',async t=>{
  const f=await fixture(t),prepared=await f.prepare(),payload={draftId:prepared.draftId,snapshotId:prepared.snapshotId,recipientContact:{name:'Alice Example',phone:'2095550100'}};
  const rejected=await f.staff.request('/api/helper/quote-entry',payload,{'x-csrf-token':'0'.repeat(64)});assert.equal(rejected.status,403);
  for(const extra of [{shipment},{sender:shipment.sender},{markupPercent:'20'},{carriers:['dhl','ups']},{origin:'90210'}])assert.equal((await f.staff.request('/api/helper/quote-entry',{...payload,...extra})).status,400);
  const result=await f.staff.request('/api/helper/quote-entry',payload);assert.equal(result.status,200,JSON.stringify(result.body));const plan=result.body;
  assert.equal(plan.shipment.origin,'95354');assert.deepEqual(plan.shipment.originDetails,{streetLines:['123 Physical Store Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US'});assert.equal(plan.shipment.customReturnAddress,true);assert.deepEqual(plan.shipment.recipientContact,payload.recipientContact);assert.ok(!JSON.stringify(plan).includes('PRIVATE'),'Store contacts, customer sender details, Silver ticket and client-injected origin never leave the helper boundary');
  const legacy=await f.staff.request('/api/helper/package?senderSafety=separate-v1');assert.equal(legacy.status,200);assert.equal(legacy.body.shipment.recipientContact,undefined);assert.ok(!JSON.stringify(legacy.body).includes('Alice Example'));assert.equal((await f.staff.request('/api/helper/package')).body.code,'HELPER_UPDATE_REQUIRED');
  const read=await f.staff.request(planPath(plan));assert.equal(read.status,200);assert.deepEqual(read.body,plan);assert.equal(read.headers.get('cache-control'),'no-store');
  const other=f.client();await other.request('/api/session');assert.equal((await other.request(planPath(plan))).status,409);
  for(const suffix of [`?planId=${plan.id}`,`?planId=${plan.id}&capability=old-v1`,`?planId=${plan.id}&capability=enter-once-v1&sender=PRIVATE`,`?planId=${plan.id}&capability=enter-once-v1&capability=enter-once-v1`,`?planId=${plan.id}&capability=enter-once-v1&__proto__=PRIVATE`])assert.equal((await f.staff.request('/api/helper/quote-entry'+suffix)).status,400);
  assert.equal((await f.staff.request(planPath(plan))).status,200,'Unsupported readers cannot revoke a current valid plan');assert.equal((await f.jobs.listAll()).length,0);assert.equal(f.requests.length,0);
});

test('quote-entry HTTP requires the new comparison UI and permanently invalidates replaced drafts, snapshots, expiry and origin changes',async t=>{
  const f=await fixture(t);let prepared=await f.prepare({legacy:true});assert.equal((await f.staff.request('/api/helper/quote-entry',{draftId:prepared.draftId,snapshotId:prepared.snapshotId})).body.code,'QUOTE_ENTRY_UPDATE_REQUIRED');
  prepared=await f.prepare();let plan=(await f.staff.request('/api/helper/quote-entry',{draftId:prepared.draftId,snapshotId:prepared.snapshotId})).body;
  await f.staff.request('/api/helper/package',{shipment:{...shipment,height:'8'},reset:true});assert.equal((await f.staff.request(planPath(plan))).body.code,'QUOTE_ENTRY_PACKAGE_CHANGED');assert.equal((await f.staff.request(planPath(plan))).body.code,'QUOTE_ENTRY_EXPIRED');
  prepared=await f.prepare();plan=(await f.staff.request('/api/helper/quote-entry',{draftId:prepared.draftId,snapshotId:prepared.snapshotId})).body;
  await f.prepare();assert.equal((await f.staff.request(planPath(plan))).body.code,'QUOTE_ENTRY_DRAFT_CHANGED');
  prepared=await f.prepare();plan=(await f.staff.request('/api/helper/quote-entry',{draftId:prepared.draftId,snapshotId:prepared.snapshotId})).body;await f.store.update(data=>{data.settings.origin.streetLines=['456 New Physical Store Street'];});assert.equal((await f.staff.request(planPath(plan))).body.code,'QUOTE_ENTRY_ORIGIN_CHANGED');
  prepared=await f.prepare();plan=(await f.staff.request('/api/helper/quote-entry',{draftId:prepared.draftId,snapshotId:prepared.snapshotId})).body;f.clock.value=plan.expiresAt;assert.equal((await f.staff.request(planPath(plan))).body.code,'QUOTE_ENTRY_EXPIRED');assert.equal(f.requests.length,0);
});

test('quote-entry HTTP blocks configured-state loss, restore flags, paid holds and incomplete paid records on every plan read',async t=>{
  const f=await fixture(t);
  for(const[state,code]of [[{shippingHold:{id:randomUUID()}},'BOX_IMPORT_SHIPMENT_HELD'],[{restoreReviewRequired:true},'RESTORE_REVIEW_REQUIRED'],[{maintenanceRestorePending:true},'RESTORE_RESTART_REQUIRED'],[{managerPinHash:null},'QUOTE_ENTRY_SETUP_REQUIRED']]){
    const prepared=await f.prepare(),plan=(await f.staff.request('/api/helper/quote-entry',{draftId:prepared.draftId,snapshotId:prepared.snapshotId})).body,prior=f.store.read();await f.store.update(data=>Object.assign(data,state));const held=await f.staff.request(planPath(plan));assert.equal(held.status,409,JSON.stringify(held.body));assert.equal(held.body.code,code);
    await f.store.update(data=>{for(const key of Object.keys(state)){if(prior[key]===undefined)delete data[key];else data[key]=prior[key];}});assert.equal((await f.staff.request(planPath(plan))).body.code,'QUOTE_ENTRY_EXPIRED');
  }
  const beforeSetupLoss=await f.prepare(),beforeSetupLossPlan=(await f.staff.request('/api/helper/quote-entry',{draftId:beforeSetupLoss.draftId,snapshotId:beforeSetupLoss.snapshotId})).body;await f.store.update(data=>{data.settings.configured=false;});assert.equal((await f.staff.request(planPath(beforeSetupLossPlan))).body.code,'QUOTE_ENTRY_SETUP_REQUIRED');await f.store.update(data=>{data.settings.configured=true;});assert.equal((await f.staff.request(planPath(beforeSetupLossPlan))).body.code,'QUOTE_ENTRY_EXPIRED');
  const prepared=await f.prepare(),plan=(await f.staff.request('/api/helper/quote-entry',{draftId:prepared.draftId,snapshotId:prepared.snapshotId})).body;await f.jobs.create({id:randomUUID(),quoteId:randomUUID(),status:'website_in_progress',source:'website'});assert.equal((await f.staff.request(planPath(plan))).body.code,'BOX_IMPORT_SHIPMENT_HELD');assert.equal((await f.staff.request('/api/helper/quote-entry',{draftId:prepared.draftId,snapshotId:prepared.snapshotId})).body.code,'BOX_IMPORT_SHIPMENT_HELD');
  assert.equal(f.requests.length,0);
});

test('quote-entry HTTP catches a restore or paid hold that begins during the saved-record policy scan',async t=>{
  const f=await fixture(t),prepared=await f.prepare(),original=f.jobs.listAll;let inject=true;f.jobs.listAll=async()=>{if(inject){inject=false;await f.store.update(data=>{data.restoreReviewRequired=true;});}return original.call(f.jobs);};
  const result=await f.staff.request('/api/helper/quote-entry',{draftId:prepared.draftId,snapshotId:prepared.snapshotId});assert.equal(result.status,409);assert.equal(result.body.code,'RESTORE_REVIEW_REQUIRED');assert.equal(f.requests.length,0);
});
