import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createBoxSync} from '../lib/box-sync.mjs';

const carriers={dhl:['https://mydhl.express.dhl/us/en/shipment.html','DHL EXPRESS DOMESTIC'],fedex:['https://www.fedex.com/en-us/online/rating.html','FedEx Ground'],ups:['https://www.ups.com/ship/guided/origin','UPS Ground'],usps:['https://cns.usps.com/label-manager','USPS Ground Advantage']};
const packages=[{weightLb:2.2,weightOz:0,length:11,width:6,height:6},{weightLb:4,weightOz:0,length:12,width:8,height:7}];
async function fixture(options={}){
  const clock={value:1000},service=createBoxSync({now:()=>clock.value,...options}),session={id:randomUUID()},draftId=randomUUID();
  await service.register(session,{previousDraftId:null,draftId,protocolVersion:2});
  const start=async(carrier,extra={})=>(await service.start(session,{draftId,carrier,includeRates:true,comparison:true,...extra})).lease;
  const all=async()=>Object.fromEntries(await Promise.all(Object.keys(carriers).map(async carrier=>[carrier,await start(carrier)])));
  return{service,session,draftId,clock,start,all};
}
function quote(lease,sequence=1,amount='52.29'){
  const[pageUrl,serviceName]=carriers[lease.carrier];
  return{leaseId:lease.id,draftId:lease.draftId,sequence,state:'quote',carrier:lease.carrier,pageUrl:pageUrl+'?account=PRIVATE#results',packages:structuredClone(packages),quote:{origin:{countryName:'United States',postalCode:'95324',city:'Hilmar'},destination:{countryName:'United States',postalCode:'68134',city:'Omaha'},shipDate:'2026-10-21',goodsValueUSD:'0.00',shipmentProtection:false,...(lease.carrier==='dhl'?{}:{addressType:'commercial'}),scope:'shipment',packageCount:2,pricingBasis:'website',candidates:[{serviceName,baseAmountUSD:amount,evidenceText:serviceName+' Whole shipment total USD '+amount+' for 2 boxes.'}]}};
}
const connection=(state,lease)=>state.connections.find(value=>value.lease.id===lease.id);
const ack=(lease,capture)=>({leaseId:lease.id,draftId:lease.draftId,captureId:capture.id});
const ping=lease=>({leaseId:lease.id,draftId:lease.draftId});

test('comparison protocol keeps all four independent connections on one draft and returns the exact started lease',async()=>{
  const f=await fixture(),leases={};
  for(const carrier of Object.keys(carriers)){
    const result=await f.service.start(f.session,{draftId:f.draftId,carrier,includeRates:true,comparison:true});
    leases[carrier]=result.lease;assert.equal(result.protocolVersion,2);assert.equal(result.lease.carrier,carrier);assert.equal(result.lease.comparison,true);assert.equal(result.lease.includeRates,true);assert.equal(result.connections.length,Object.keys(leases).length);
    for(const lease of Object.values(leases))assert.equal(connection(result,lease).lease.id,lease.id);
  }
  const state=await f.service.status(f.session);assert.deepEqual(state.connections.map(value=>value.carrier),Object.keys(carriers));assert.equal(state.lease.id,leases.usps.id);assert.equal(state.pending,null);
  state.connections[0].lease.id='Changed';assert.equal((await f.service.status(f.session)).connections[0].lease.id,leases.dhl.id,'Status snapshots cannot mutate the transport');
});

test('four simultaneous unequal multi-box quotes retain raw full-shipment prices without markup, summing, choosing or private URL parts',async()=>{
  const f=await fixture(),leases=await f.all(),amounts=['104.73','52.29','67.44','34.12'];
  await Promise.all(Object.values(leases).map((lease,index)=>f.service.capture(f.session,quote(lease,1,amounts[index]))));
  const state=await f.service.status(f.session);assert.equal(state.connections.length,4);assert.equal(state.lease.id,leases.usps.id);
  for(const[ index,lease]of Object.values(leases).entries()){
    const pending=connection(state,lease).pending;assert.equal(pending.carrier,lease.carrier);assert.deepEqual(pending.packages,packages);assert.equal(pending.packageCount,2);assert.equal(pending.quote.candidates[0].baseCents,Math.round(Number(amounts[index])*100));assert.equal(pending.quote.totalCents,undefined);assert.equal(pending.quote.selected,undefined);assert.equal(pending.expiresAt,lease.expiresAt);
  }
  assert.equal(JSON.stringify(state).includes('PRIVATE'),false);
  state.connections[0].pending.packages[0].weightLb=999;assert.equal((await f.service.status(f.session)).connections[0].pending.packages[0].weightLb,2.2);
});

test('sequences and exact capture acknowledgements are isolated between all four carriers',async()=>{
  const f=await fixture(),leases=await f.all();
  for(const lease of Object.values(leases))await f.service.capture(f.session,quote(lease,2));
  const first=await f.service.status(f.session),dhlOld=connection(first,leases.dhl).pending;
  await f.service.capture(f.session,quote(leases.dhl,3,'100.00'));
  assert.equal((await f.service.capture(f.session,quote(leases.dhl,2))).accepted,false);
  await assert.rejects(f.service.ack(f.session,ack(leases.dhl,dhlOld)),{code:'BOX_SYNC_CAPTURE_CHANGED'});
  await assert.rejects(f.service.ack(f.session,ack(leases.dhl,connection(first,leases.fedex).pending)),{code:'BOX_SYNC_CAPTURE_CHANGED'});
  await f.service.ack(f.session,ack(leases.fedex,connection(first,leases.fedex).pending));
  const state=await f.service.status(f.session);assert.equal(connection(state,leases.fedex).pending,null);assert.equal(connection(state,leases.dhl).pending.quote.candidates[0].baseCents,10000);assert.equal(connection(state,leases.ups).pending.id,connection(first,leases.ups).pending.id);assert.equal(connection(state,leases.usps).pending.id,connection(first,leases.usps).pending.id);
});

test('incomplete carrier proof clears only its own pending quote while preserving every other live price',async()=>{
  const f=await fixture(),leases=await f.all();for(const lease of Object.values(leases))await f.service.capture(f.session,quote(lease));
  const first=await f.service.status(f.session);await f.service.capture(f.session,{...ping(leases.ups),sequence:2,state:'incomplete',reason:'Show the final shipment total in USD.'});
  const state=await f.service.status(f.session),pending=connection(state,leases.ups).pending;assert.equal(pending.state,'incomplete');assert.equal(pending.reason,'Show the final shipment total in USD.');assert.equal(pending.quote,undefined);assert.equal(pending.packages,undefined);assert.equal(state.connections.length,4);
  for(const lease of[leases.dhl,leases.fedex,leases.usps])assert.deepEqual(connection(state,lease),connection(first,lease));
});

for(const invalid of['wrong carrier','malformed price','malformed measurement','unsafe reason','extra private field','invalid sequence'])test(`comparison ${invalid} revokes only the exact source capability`,async()=>{
  const f=await fixture(),leases=await f.all();for(const lease of Object.values(leases))await f.service.capture(f.session,quote(lease));const first=await f.service.status(f.session),bad=quote(leases.fedex,2);
  if(invalid==='wrong carrier')Object.assign(bad,{carrier:'ups',pageUrl:carriers.ups[0]});
  if(invalid==='malformed price')bad.quote.packageCount=1;
  if(invalid==='malformed measurement'){delete bad.state;delete bad.quote;bad.packages[0].weightLb=-1;}
  if(invalid==='unsafe reason'){for(const key of['carrier','pageUrl','packages','quote'])delete bad[key];bad.state='incomplete';bad.reason='<script>';}
  if(invalid==='extra private field')bad.password='PRIVATE';
  if(invalid==='invalid sequence')bad.sequence=0;
  await assert.rejects(f.service.capture(f.session,bad));const state=await f.service.status(f.session);assert.equal(state.connections.length,3);assert.equal(connection(state,leases.fedex),undefined);
  for(const lease of[leases.dhl,leases.ups,leases.usps])assert.deepEqual(connection(state,lease),connection(first,lease));
  await assert.rejects(f.service.capture(f.session,quote(leases.fedex,3)),{code:'BOX_SYNC_CONNECTION_CHANGED'});
});

test('same-carrier replacement rotates only its own capability and stale stops or acknowledgements cannot touch the replacement',async()=>{
  const f=await fixture(),leases=await f.all();for(const lease of Object.values(leases))await f.service.capture(f.session,quote(lease,8));const first=await f.service.status(f.session),next=await f.start('fedex');assert.notEqual(next.id,leases.fedex.id);
  let state=await f.service.status(f.session);assert.equal(state.connections.length,4);assert.equal(state.lease.id,next.id);assert.equal(connection(state,next).pending,null);for(const lease of[leases.dhl,leases.ups,leases.usps])assert.deepEqual(connection(state,lease),connection(first,lease));
  await assert.rejects(f.service.capture(f.session,quote(leases.fedex,9)),{code:'BOX_SYNC_CONNECTION_CHANGED'});await assert.rejects(f.service.ack(f.session,ack(leases.fedex,connection(first,leases.fedex).pending)),{code:'BOX_SYNC_CONNECTION_CHANGED'});assert.equal((await f.service.stop(f.session,ping(leases.fedex))).stopped,false);
  await f.service.capture(f.session,quote(next,1));assert.equal((await f.service.stop(f.session,ping(next))).stopped,true);state=await f.service.status(f.session);assert.equal(state.connections.length,3);assert.equal(state.lease.id,leases.usps.id);assert.equal(state.pending.id,connection(first,leases.usps).pending.id);
});

test('carrier watchdogs and heartbeats are independent and app polling does not keep disconnected carriers alive',async()=>{
  const f=await fixture(),leases=await f.all();for(const lease of Object.values(leases))await f.service.capture(f.session,quote(lease));f.clock.value+=30000;await f.service.ping(f.session,ping(leases.dhl));await f.service.ping(f.session,ping(leases.fedex));
  f.clock.value+=15000;let state=await f.service.status(f.session);assert.deepEqual(state.connections.map(value=>value.carrier),['dhl','fedex']);assert.equal(state.lease.id,leases.fedex.id);await assert.rejects(f.service.ping(f.session,ping(leases.ups)),{code:'BOX_SYNC_CONNECTION_CHANGED'});
  f.clock.value+=15000;await f.service.capture(f.session,quote(leases.dhl,2));f.clock.value+=15000;state=await f.service.status(f.session);assert.equal(state.connections.length,1);assert.equal(state.lease.id,leases.dhl.id);
  f.clock.value+=45000;assert.deepEqual((await f.service.status(f.session)).connections,[]);
});

test('a carrier ten-minute lease expires even with regular heartbeats while a later carrier remains connected',async()=>{
  const f=await fixture(),dhl=await f.start('dhl');f.clock.value+=1000;const fedex=await f.start('fedex');
  for(let index=0;index<19;index++){f.clock.value+=30000;await f.service.ping(f.session,ping(dhl));await f.service.ping(f.session,ping(fedex));}
  f.clock.value=dhl.expiresAt;const state=await f.service.status(f.session);assert.equal(state.connections.length,1);assert.equal(state.lease.id,fedex.id);await assert.rejects(f.service.ping(f.session,ping(dhl)),{code:'BOX_SYNC_CONNECTION_CHANGED'});
});

test('draft reset revokes all carrier capabilities and an old register cannot roll the customer back',async()=>{
  const f=await fixture(),leases=await f.all();for(const lease of Object.values(leases))await f.service.capture(f.session,quote(lease));const draftId=randomUUID(),reset=await f.service.register(f.session,{previousDraftId:f.draftId,draftId});assert.deepEqual(reset.connections,[]);assert.equal(reset.lease,null);assert.equal(reset.pending,null);
  for(const lease of Object.values(leases))await assert.rejects(f.service.capture(f.session,quote(lease,2)),{code:'BOX_SYNC_CONNECTION_CHANGED'});
  await assert.rejects(f.service.register(f.session,{previousDraftId:f.draftId,draftId:randomUUID()}),{code:'BOX_SYNC_DRAFT_CHANGED'});assert.equal((await f.service.status(f.session)).draftId,draftId);
});

test('payment hold revokes all four connections and clearing it never resumes prior quotes',async()=>{
  let held=false;const f=await fixture({isHeld:()=>held}),leases=await f.all();for(const lease of Object.values(leases))await f.service.capture(f.session,quote(lease));held=true;assert.deepEqual((await f.service.status(f.session)).connections,[]);await assert.rejects(f.start('dhl'),{code:'BOX_IMPORT_SHIPMENT_HELD'});held=false;assert.deepEqual((await f.service.status(f.session)).connections,[]);
  for(const lease of Object.values(leases))await assert.rejects(f.service.ping(f.session,ping(lease)),{code:'BOX_SYNC_CONNECTION_CHANGED'});
});

test('a rejected global payment policy revokes every connection and awaited expiry cannot publish old carrier data',async()=>{
  let rejected=false,advance=false;const clock={value:1000},service=createBoxSync({now:()=>clock.value,assertAllowed:async()=>{if(advance)clock.value+=600001;if(rejected)throw Object.assign(new Error('Resolve the paid shipment.'),{code:'BOX_IMPORT_SHIPMENT_HELD'});}}),session={id:randomUUID()},draftId=randomUUID();await service.register(session,{previousDraftId:null,draftId,protocolVersion:2});
  const start=async carrier=>(await service.start(session,{draftId,carrier,includeRates:true,comparison:true})).lease,dhl=await start('dhl'),fedex=await start('fedex');await service.capture(session,quote(dhl));await service.capture(session,quote(fedex));rejected=true;await assert.rejects(service.capture(session,quote(dhl,2)),{code:'BOX_IMPORT_SHIPMENT_HELD'});assert.deepEqual((await service.status(session)).connections,[]);
  rejected=false;const next=await start('fedex');advance=true;await assert.rejects(service.capture(session,quote(next)),{code:'BOX_SYNC_CONNECTION_CHANGED'});assert.deepEqual((await service.status(session)).connections,[]);
});

test('comparison starts require explicit boolean consent and malformed starts cannot disturb existing carriers',async()=>{
  const f=await fixture(),leases=await f.all(),first=await f.service.status(f.session);
  for(const comparison of['true',1,null,{},[]])await assert.rejects(f.start('dhl',{comparison}),{code:'INVALID_BOX_SYNC'});
  for(const includeRates of[undefined,false,'true',null])await assert.rejects(f.start('dhl',{includeRates}),{code:'INVALID_BOX_SYNC'});
  await assert.rejects(f.start('constructor'),{code:'INVALID_BOX_SYNC_CARRIER'});await assert.rejects(f.start('dhl',{token:'PRIVATE'}),{code:'INVALID_BOX_SYNC'});assert.deepEqual(await f.service.status(f.session),first);assert.equal(Object.keys(leases).length,4);
});

test('legacy starts retain single-source behavior and comparison starts stop old sources that could overwrite canonical boxes',async()=>{
  const f=await fixture();await f.all();const legacy=await f.start('dhl',{comparison:false});let state=await f.service.status(f.session);assert.equal(state.connections.length,1);assert.equal(state.lease.id,legacy.id);assert.equal(legacy.comparison,undefined);
  const fedex=await f.start('fedex');state=await f.service.status(f.session);assert.equal(state.connections.length,1);assert.equal(connection(state,legacy),undefined);assert.equal(connection(state,fedex).lease.comparison,true);await assert.rejects(f.service.capture(f.session,quote(legacy)),{code:'BOX_SYNC_CONNECTION_CHANGED'});
  const fallback=(await f.service.start(f.session,{draftId:f.draftId})).lease;state=await f.service.status(f.session);assert.equal(state.connections.length,1);assert.equal(state.lease.id,fallback.id);assert.equal(fallback.carrier,'dhl');assert.equal(fallback.includeRates,undefined);assert.equal(fallback.comparison,undefined);
});

test('comparison capabilities remain isolated from other local sessions and cannot be redirected by carrier fields',async()=>{
  const f=await fixture(),leases=await f.all(),other={id:randomUUID()};await f.service.register(other,{previousDraftId:null,draftId:f.draftId});
  await assert.rejects(f.service.capture(other,quote(leases.dhl)),{code:'BOX_SYNC_CONNECTION_CHANGED'});assert.equal((await f.service.stop(other,ping(leases.dhl))).stopped,false);assert.equal((await f.service.status(f.session)).connections.length,4);assert.deepEqual((await f.service.status(other)).connections,[]);
});

test('a new server rejects comparison for an already-open legacy counter without revoking its current box source',async()=>{
  const service=createBoxSync(),session={id:randomUUID()},draftId=randomUUID();let state=await service.register(session,{previousDraftId:null,draftId});assert.equal(state.protocolVersion,2);assert.equal(state.comparisonReady,false);
  const legacy=(await service.start(session,{draftId,carrier:'dhl'})).lease,payload=quote(legacy);delete payload.state;delete payload.quote;await service.capture(session,payload);const first=await service.status(session);
  await assert.rejects(service.start(session,{draftId,carrier:'fedex',includeRates:true,comparison:true}),{code:'COMPARE_UI_REQUIRED',message:'Reload ShipSimple before comparing carriers together.'});assert.deepEqual(await service.status(session),first,'The rejected upgrade must not clear or replace the legacy source');
  assert.equal((await service.capture(session,{...payload,sequence:2})).accepted,true,'Existing legacy box copying remains compatible');
});

test('idempotent registration cannot upgrade legacy draft readiness; only a new UI draft enables comparison',async()=>{
  const service=createBoxSync(),session={id:randomUUID()},draftId=randomUUID();await service.register(session,{previousDraftId:null,draftId});
  let state=await service.register(session,{previousDraftId:null,draftId,protocolVersion:2});assert.equal(state.comparisonReady,false);await assert.rejects(service.start(session,{draftId,carrier:'dhl',includeRates:true,comparison:true}),{code:'COMPARE_UI_REQUIRED'});
  const nextDraft=randomUUID();state=await service.register(session,{previousDraftId:draftId,draftId:nextDraft,protocolVersion:2});assert.equal(state.comparisonReady,true);assert.deepEqual(state.connections,[]);state=await service.start(session,{draftId:nextDraft,carrier:'dhl',includeRates:true,comparison:true});assert.equal(state.lease.comparison,true);
  state=await service.register(session,{previousDraftId:nextDraft,draftId:nextDraft});assert.equal(state.comparisonReady,true,'A same-draft retry cannot change the initial readiness in either direction');assert.equal(state.connections.length,1);
});

test('unsupported registration protocols cannot mutate the draft and a later legacy customer requires a fresh UI upgrade',async()=>{
  const f=await fixture();await f.all();const first=await f.service.status(f.session);assert.equal(first.comparisonReady,true);
  for(const protocolVersion of[null,1,3,'2',true,{},[]])await assert.rejects(f.service.register(f.session,{previousDraftId:f.draftId,draftId:randomUUID(),protocolVersion}),{code:'INVALID_BOX_SYNC',status:400});assert.deepEqual(await f.service.status(f.session),first);
  const legacyDraft=randomUUID(),state=await f.service.register(f.session,{previousDraftId:f.draftId,draftId:legacyDraft});assert.equal(state.comparisonReady,false);assert.deepEqual(state.connections,[]);await assert.rejects(f.service.start(f.session,{draftId:legacyDraft,carrier:'dhl',includeRates:true,comparison:true}),{code:'COMPARE_UI_REQUIRED'});
});
