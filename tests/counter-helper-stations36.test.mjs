import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {createAppServer} from '../server.mjs';
import {createApi} from '../lib/api.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {PRIMARY_STATION_ID as A,SECONDARY_STATION_ID as B} from '../lib/station-context.mjs';
const shipment={origin:'95354',destination:'10001',country:'US',weightLb:'2',weightOz:'3',length:'12',width:'9',height:'6',shipDate:'2099-01-01',addressType:'residential',packaging:'own',contents:'Books',declaredValue:'',signature:'none',destinationStreet:'20 Example Street',destinationCity:'New York',destinationState:'NY',contentsKind:'goods',customsValue:'',manufactureCountry:'US',customsConfirmed:false};
const capture={carrier:'dhl',pageUrl:'https://mydhl.express.dhl/ship',packages:[{weightLb:2,weightOz:0,length:12,width:9,height:6}]};
const website=(stationId=B,phase='review',extra={})=>({id:randomUUID(),quoteId:randomUUID(),source:'website',status:'website_in_progress',stationId,websiteWorkflow:{version:1,canonicalPayment:true,phase},...extra});
async function fixture(t,{rows=[],state={},scan}={}){
 let tick=Date.UTC(2026,9,21,18),external=0;const store=createMemoryStore({managerPinHash:await hashPin('824691'),settings:{configured:true,businessName:'SYNTHETIC station helper checks',markupPercent:'20',flatFee:'0.00',pickupMethod:'dropoff',origin:{streetLines:['123 Synthetic Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles'}},...state}),jobs=createMemoryShipmentStore();
 for(const row of rows)await jobs.create(row);const originalScan=jobs.listAll;
 // Incomplete index entries describe a failed disk write, not a persisted job
 // property. Reproduce that index-only marker at this memory-store seam.
 const incomplete=new Set(rows.filter(row=>row.storageStatus==='incomplete').map(row=>row.id));jobs.listAll=async()=>{await scan?.(store);return (await originalScan.call(jobs)).map(row=>incomplete.has(row.id)?{...row,storageStatus:'incomplete'}:row);};
 const security=createSecurity({store,now:()=>tick}),originalSession=security.getSession.bind(security);security.getSession=(req,res)=>originalSession(req,res,{stationId:A,stationName:'Synthetic Front',sharedStore:true,assertCurrent:()=>true});
 const api=createApi({store,security,now:()=>tick,shipmentStore:jobs,fetchImpl:async()=>{external++;throw Error('No external requests allowed');}}),server=await createAppServer({store,security,apiHandler:api});server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;assert.notEqual(server.address().port,4173);assert.notEqual(server.address().port,4174);t.after(async()=>{await api.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
 let cookie='',csrf='',draftId=null;
 const request=async(path,payload,headers={})=>{const response=await fetch(origin+path,{method:payload===undefined?'GET':'POST',headers:{...(cookie?{cookie}:{}),...(payload===undefined?{}:{origin,'content-type':'application/json','x-csrf-token':csrf}),...headers},...(payload===undefined?{}:{body:JSON.stringify(payload)})});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const body=await response.json();if(body.csrfToken)csrf=body.csrfToken;return {status:response.status,body};};await request('/api/session');
 const prepare=async()=>{const next=randomUUID(),registered=await request('/api/helper/box-sync/register',{previousDraftId:draftId,draftId:next,protocolVersion:2});assert.equal(registered.status,200,JSON.stringify(registered.body));draftId=next;const saved=await request('/api/helper/package',{shipment,reset:true});assert.equal(saved.status,200,JSON.stringify(saved.body));return {draftId,snapshotId:saved.body.snapshotId};};
 return {store,jobs,request,prepare,external:()=>external};
}

test('normal receipt-backed website lanes at another station allow local box import and automatic quote entry without touching saved work',async t=>{
 for(const phase of ['review','ready_to_buy','purchased','printed']){const f=await fixture(t,{rows:[website(B,phase)]}),before=f.store.read(),saved=await f.jobs.listAll();assert.equal((await f.request('/api/helper/box-import',capture)).status,200);const prepared=await f.prepare(),plan=await f.request('/api/helper/quote-entry',prepared);assert.equal(plan.status,200,JSON.stringify(plan.body));assert.equal((await f.request('/api/helper/quote-entry?planId='+plan.body.id+'&capability=enter-once-v1')).status,200);assert.deepEqual(f.store.read(),before);assert.deepEqual(await f.jobs.listAll(),saved);assert.equal(f.external(),0);}
});

test('the same station remains blocked and client-supplied station names or IDs cannot bypass its protected lane',async t=>{
 const f=await fixture(t,{rows:[website(A)]}),prepared=await f.prepare();for(const headers of [{},{'x-shipsimple-station':B,'x-station-id':B}]){const imported=await f.request('/api/helper/box-import',capture,headers);assert.equal(imported.status,409);assert.equal(imported.body.code,'BOX_IMPORT_SHIPMENT_HELD');assert.equal((await f.request('/api/helper/quote-entry',prepared,headers)).body.code,'BOX_IMPORT_SHIPMENT_HELD');}
 assert.notEqual((await f.request('/api/helper/quote-entry',{...prepared,stationId:B})).status,200);assert.notEqual((await f.request('/api/helper/box-import',{...capture,stationId:B})).status,200);assert.equal(f.external(),0);
});

test('uncertain canonical website purchases at any station keep the global helper stop even without hold metadata',async t=>{
 for(const station of [A,B]){const f=await fixture(t,{rows:[website(station,'purchase_unknown')]}),prepared=await f.prepare();assert.equal((await f.request('/api/helper/box-import',capture)).body.code,'BOX_IMPORT_SHIPMENT_HELD');assert.equal((await f.request('/api/helper/quote-entry',prepared)).body.code,'BOX_IMPORT_SHIPMENT_HELD');assert.equal(f.external(),0);}
});

test('legacy website shipments at another station still block imports and quote entry globally',async t=>{
 const f=await fixture(t,{rows:[website(B,'review',{websiteWorkflow:{version:1,phase:'review'}})]}),prepared=await f.prepare();assert.equal((await f.request('/api/helper/box-import',capture)).body.code,'BOX_IMPORT_SHIPMENT_HELD');assert.equal((await f.request('/api/helper/quote-entry',prepared)).body.code,'BOX_IMPORT_SHIPMENT_HELD');assert.equal(f.external(),0);
});

test('incomplete or malformed canonical lane metadata fails closed instead of allowing another quote',async t=>{
 for(const extra of [{stationId:undefined},{stationId:'not-a-register'},{websiteWorkflow:{canonicalPayment:true,phase:'review'}},{websiteWorkflow:{version:1,canonicalPayment:true,phase:'not-a-real-phase'}},{websiteWorkflow:{version:1,canonicalPayment:'true',phase:'review'}}]){const f=await fixture(t,{rows:[website(B,'review',extra)]}),prepared=await f.prepare();assert.equal((await f.request('/api/helper/box-import',capture)).status,409);assert.equal((await f.request('/api/helper/quote-entry',prepared)).body.code,'BOX_IMPORT_SHIPMENT_HELD');assert.equal(f.external(),0);}
 for(const result of [null,'corrupt','changed']){const f=await fixture(t,{rows:[website(B)]}),prepared=await f.prepare(),get=f.jobs.get;f.jobs.get=async id=>{if(result==='corrupt')throw Error('Synthetic unreadable record');if(result==='changed')return {...await get(id),status:'completed'};return null;};assert.equal((await f.request('/api/helper/box-import',capture)).body.code,'BOX_IMPORT_SHIPMENT_HELD');assert.equal((await f.request('/api/helper/quote-entry',prepared)).body.code,'BOX_IMPORT_SHIPMENT_HELD');assert.equal(f.external(),0);}
});

test('API purchases and incomplete saved records remain store-wide helper stops',async t=>{
 for(const row of [{status:'purchasing',stationId:B},{status:'purchase_unknown',stationId:B},{status:'prepared',stationId:B,storageStatus:'incomplete'}]){const f=await fixture(t,{rows:[{id:randomUUID(),quoteId:randomUUID(),source:'api',...row}]}),prepared=await f.prepare();assert.equal((await f.request('/api/helper/box-import',capture)).body.code,'BOX_IMPORT_SHIPMENT_HELD');assert.equal((await f.request('/api/helper/quote-entry',prepared)).body.code,'BOX_IMPORT_SHIPMENT_HELD');assert.equal(f.external(),0);}
});

test('global holds including deferred unknown results and restore flags still block every quote entry',async t=>{
 for(const state of [{shippingHold:{id:randomUUID(),carrier:'ups'}},{shippingHold:{id:randomUUID(),carrier:'ups',deferredUnknown:[{id:randomUUID(),carrier:'fedex',at:Date.now(),type:'website_workflow',uncertain:true,pendingUnknown:true}]}},{restoreReviewRequired:true},{maintenanceRestorePending:true}]){const f=await fixture(t,{rows:[website(B)],state});if(state.maintenanceRestorePending){assert.equal((await f.request('/api/helper/package',{shipment,reset:true})).status,409);continue;}const prepared=await f.prepare(),result=await f.request('/api/helper/quote-entry',prepared);assert.equal(result.status,409);assert.ok(['BOX_IMPORT_SHIPMENT_HELD','RESTORE_REVIEW_REQUIRED'].includes(result.body.code));assert.equal(f.external(),0);}
});

test('an existing quote plan is revoked when its own station begins a paid website lane while another normal lane can coexist',async t=>{
 const f=await fixture(t),prepared=await f.prepare(),plan=await f.request('/api/helper/quote-entry',prepared),path='/api/helper/quote-entry?planId='+plan.body.id+'&capability=enter-once-v1';assert.equal(plan.status,200);await f.jobs.create(website(B));assert.equal((await f.request(path)).status,200);await f.jobs.create(website(A));assert.equal((await f.request(path)).body.code,'BOX_IMPORT_SHIPMENT_HELD');assert.equal((await f.request(path)).body.code,'QUOTE_ENTRY_EXPIRED');assert.equal(f.external(),0);
});

test('a global hold arising during the asynchronous shipment scan still wins over the other-station allowance',async t=>{
 let armed=false;const f=await fixture(t,{rows:[website(B)],scan:async store=>{if(armed){armed=false;await store.update(data=>{data.shippingHold={id:randomUUID(),carrier:'ups'};});}}}),prepared=await f.prepare();armed=true;assert.equal((await f.request('/api/helper/quote-entry',prepared)).body.code,'BOX_IMPORT_SHIPMENT_HELD');assert.equal(f.external(),0);
 const other=await fixture(t,{rows:[website(B)]}),next=await other.prepare(),get=other.jobs.get;other.jobs.get=async id=>{const row=await get(id);await other.store.update(data=>{data.shippingHold={id:randomUUID(),carrier:'ups'};});return row;};assert.equal((await other.request('/api/helper/quote-entry',next)).body.code,'BOX_IMPORT_SHIPMENT_HELD');assert.equal(other.external(),0);
});
