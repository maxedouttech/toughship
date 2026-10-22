import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {normalizeCarrierBoxImport,normalizeBoxImport} from '../lib/box-import.mjs';
import {normalizeCarrierQuoteImport} from '../lib/carrier-quote-import.mjs';
import {normalizeDhlQuoteImport} from '../lib/dhl-quote-import.mjs';
import {createBoxSync} from '../lib/box-sync.mjs';

const carriers={dhl:{pageUrl:'https://mydhl.express.dhl/us/en/shipment.html',serviceName:'DHL EXPRESS DOMESTIC'},fedex:{pageUrl:'https://www.fedex.com/en-us/online/rating.html',serviceName:'FedEx Ground'},ups:{pageUrl:'https://www.ups.com/ship/guided/origin',serviceName:'UPS Ground'},usps:{pageUrl:'https://cns.usps.com/label-manager',serviceName:'USPS Ground Advantage'}};
const box={weightLb:2.2,weightOz:0,length:10.08,width:5.55,height:5.47};
function payload(carrier='fedex'){
  const {pageUrl,serviceName}=carriers[carrier];
  return {carrier,pageUrl:pageUrl+'?account=PRIVATE#quote',packages:[{...box},{...box,weightLb:7,length:20}],quote:{origin:{countryName:'United States',postalCode:'95354',city:'Modesto'},destination:{countryName:'United States',postalCode:'10001',city:'New York'},shipDate:'2026-10-21',goodsValueUSD:'50.00',shipmentProtection:false,...(carrier==='dhl'?{}:{addressType:'commercial'}),scope:'shipment',packageCount:2,pricingBasis:'website',candidates:[{serviceName,baseAmountUSD:'104.73',evidenceText:`${serviceName} · Whole shipment total USD 104.73 for 2 boxes.`}]}};
}
async function fixture(carrier,{includeRates=true,...policy}={}){
  const clock={value:1000},service=createBoxSync({now:()=>clock.value,...policy}),session={id:randomUUID()},draftId=randomUUID();
  await service.register(session,{previousDraftId:null,draftId});
  const lease=(await service.start(session,{draftId,carrier,includeRates})).lease;
  const capture=(sequence=1,source=payload(carrier))=>({leaseId:lease.id,draftId,sequence,state:'quote',...source});
  return {service,session,draftId,lease,capture,clock};
}

for(const carrier of Object.keys(carriers)){
  test(`${carrier}: official visible whole-shipment proof preserves unequal boxes and raw cents without selecting or marking up`,()=>{
    const source=payload(carrier),result=normalizeCarrierQuoteImport(source);
    assert.equal(result.carrier,carrier);assert.equal(result.pageUrl,carriers[carrier].pageUrl);assert.equal(JSON.stringify(result).includes('PRIVATE'),false);
    assert.equal(result.packageCount,2);assert.deepEqual(result.packages,source.packages);assert.equal(result.quote.candidates[0].baseCents,10473);assert.equal(result.quote.candidates[0].baseAmountUSD,'104.73');
    assert.equal(result.quote.candidates[0].totalCents,undefined);assert.equal(result.quote.selected,undefined);assert.equal(result.quote.markupPercent,undefined);
    source.packages[1].weightLb=999;source.quote.origin.city='Changed';assert.equal(result.packages[1].weightLb,7);assert.equal(result.quote.origin.city,'Modesto');
  });
  test(`${carrier}: automatic raw quotes require consent, retain source identity and reject stale acknowledgements`,async()=>{
    const f=await fixture(carrier,{includeRates:false});assert.equal(f.lease.carrier,carrier);assert.equal(f.lease.includeRates,undefined);
    await assert.rejects(f.service.capture(f.session,f.capture()),{code:carrier==='dhl'?'DHL_PRICE_CONSENT_REQUIRED':'CARRIER_PRICE_CONSENT_REQUIRED'});
    const lease=(await f.service.start(f.session,{draftId:f.draftId,carrier,includeRates:true})).lease;assert.equal(lease.includeRates,true);
    const capture=sequence=>({...f.capture(sequence),leaseId:lease.id}),first=await f.service.capture(f.session,capture(1)),latest=await f.service.capture(f.session,capture(3));
    assert.equal(latest.pending.carrier,carrier);assert.equal(latest.pending.quote.candidates[0].baseCents,10473);assert.equal(latest.pending.expiresAt,lease.expiresAt);assert.equal((await f.service.capture(f.session,capture(2))).accepted,false);
    await assert.rejects(f.service.ack(f.session,{leaseId:lease.id,draftId:f.draftId,captureId:first.pending.id}),{code:'BOX_SYNC_CAPTURE_CHANGED'});
    const incomplete=await f.service.capture(f.session,{leaseId:lease.id,draftId:f.draftId,sequence:4,state:'incomplete'});assert.equal(incomplete.pending.state,'incomplete');assert.equal(incomplete.pending.quote,undefined);
  });
  test(`${carrier}: malformed newer proof revokes a pending quote, preventing a stale price from being applied`,async()=>{
    const f=await fixture(carrier),first=await f.service.capture(f.session,f.capture()),bad=f.capture(2);bad.quote.packageCount=1;
    await assert.rejects(f.service.capture(f.session,bad),{code:carrier==='dhl'?'INVALID_DHL_QUOTE':'INVALID_CARRIER_QUOTE'});
    assert.equal((await f.service.status(f.session)).lease,null);assert.equal((await f.service.status(f.session)).pending,null);
    await assert.rejects(f.service.ack(f.session,{leaseId:f.lease.id,draftId:f.draftId,captureId:first.pending.id}),{code:'BOX_SYNC_CONNECTION_CHANGED'});
  });
  test(`${carrier}: paid holds, changed customer and orphan expiry stop automatic prices without resuming`,async()=>{
    let held=false;const f=await fixture(carrier,{isHeld:()=>held});await f.service.capture(f.session,f.capture());held=true;
    assert.equal((await f.service.status(f.session)).lease,null);held=false;assert.equal((await f.service.status(f.session)).lease,null);
    let lease=(await f.service.start(f.session,{draftId:f.draftId,carrier,includeRates:true})).lease;
    await f.service.capture(f.session,{...f.capture(),leaseId:lease.id});f.clock.value+=45000;assert.equal((await f.service.status(f.session)).pending,null);
    lease=(await f.service.start(f.session,{draftId:f.draftId,carrier,includeRates:true})).lease;const next=randomUUID();await f.service.register(f.session,{previousDraftId:f.draftId,draftId:next});
    await assert.rejects(f.service.capture(f.session,{...f.capture(),leaseId:lease.id}),{code:'BOX_SYNC_CONNECTION_CHANGED'});assert.equal((await f.service.status(f.session)).lease,null);
  });
}

test('automatic box-only imports support exactly four carriers while the original manual endpoint stays DHL-only',()=>{
  for(const carrier of Object.keys(carriers)){
    const {quote,...source}=payload(carrier),result=normalizeCarrierBoxImport(source);assert.equal(result.carrier,carrier);assert.equal(result.packageCount,2);
    if(carrier!=='dhl')assert.throws(()=>normalizeBoxImport(source),{code:'BOX_IMPORT_CARRIER_UNSUPPORTED'});
  }
  for(const carrier of ['DHL','fedEx','ontrac',null,{},'constructor','__proto__'])assert.throws(()=>normalizeCarrierBoxImport({...payload(),carrier}),{code:'BOX_IMPORT_CARRIER_UNSUPPORTED'});
  assert.throws(()=>normalizeDhlQuoteImport(payload('ups')),{code:'BOX_IMPORT_CARRIER_UNSUPPORTED'});
});

test('each automatic capture is bound to its lease carrier and cross-carrier input revokes pending boxes or prices',async()=>{
  for(const carrier of Object.keys(carriers))for(const foreign of Object.keys(carriers).filter(value=>value!==carrier))for(const kind of ['quote','boxes']){
    const f=await fixture(carrier);await f.service.capture(f.session,f.capture());const wrong=f.capture(2,payload(foreign));if(kind==='boxes'){delete wrong.state;delete wrong.quote;}
    await assert.rejects(f.service.capture(f.session,wrong),{code:'BOX_SYNC_CARRIER_CHANGED'});const state=await f.service.status(f.session);assert.equal(state.lease,null);assert.equal(state.pending,null);
  }
});

test('carrier leases validate an explicit supported carrier and replacement sources cannot reuse old capabilities',async()=>{
  const f=await fixture('fedex');for(const carrier of ['FedEx','ontrac','',null,{},'constructor','__proto__'])await assert.rejects(f.service.start(f.session,{draftId:f.draftId,carrier,includeRates:true}),{code:'INVALID_BOX_SYNC_CARRIER'});
  assert.equal((await f.service.status(f.session)).lease.id,f.lease.id);
  const changed=(await f.service.start(f.session,{draftId:f.draftId,carrier:'ups',includeRates:true})).lease;assert.equal(changed.carrier,'ups');assert.notEqual(changed.id,f.lease.id);
  await assert.rejects(f.service.capture(f.session,f.capture()),{code:'BOX_SYNC_CONNECTION_CHANGED'});assert.equal((await f.service.status(f.session)).lease.id,changed.id);
  assert.equal((await f.service.start(f.session,{draftId:f.draftId})).lease.carrier,'dhl','Old helpers retain their explicit DHL default');
});

test('all carrier quote sources enforce exact official HTTPS hosts and strip private URL parts',()=>{
  for(const carrier of Object.keys(carriers)){
    for(const pageUrl of ['http://'+new URL(carriers[carrier].pageUrl).hostname+'/quote',carriers[carrier].pageUrl.replace('.com','.com.evil.test').replace('.dhl','.dhl.evil.test'),'https://u:pw@'+new URL(carriers[carrier].pageUrl).hostname+'/quote','https://'+new URL(carriers[carrier].pageUrl).hostname+'/checkout'])assert.throws(()=>normalizeCarrierQuoteImport({...payload(carrier),pageUrl}),{code:'INVALID_CARRIER_PAGE'});
    for(const foreign of Object.keys(carriers).filter(value=>value!==carrier))assert.throws(()=>normalizeCarrierQuoteImport({...payload(carrier),pageUrl:carriers[foreign].pageUrl}),{code:'INVALID_CARRIER_PAGE'});
  }
  for(const pageUrl of ['https://wwwapps.ups.com/quote','https://cnsb.usps.com/quote'])assert.equal(normalizeCarrierQuoteImport({...payload(pageUrl.includes('ups.')?'ups':'usps'),pageUrl}).pageUrl,pageUrl);
});

test('shared non-DHL proof rejects private fields, markup, missing totals, wrong currency and incomplete dates or coverage',()=>{
  const mutations=[v=>{v.password='PRIVATE';},v=>{v.quote.origin.name='PRIVATE';},v=>{v.quote.destination.street='PRIVATE';},v=>{v.quote.candidates[0].markupPercent=20;},v=>{v.quote.candidates[0].totalCents=12568;},v=>{v.quote.scope='box';},v=>{v.quote.packageCount=1;},v=>{delete v.quote.origin.city;},v=>{v.quote.shipDate='2026-02-30';},v=>{v.quote.shipmentProtection='false';},v=>{v.quote.candidates[0].evidenceText='FedEx Ground USD 10.00';},v=>{v.quote.candidates[0].evidenceText='FedEx Ground CAD 104.73';},v=>{v.quote.candidates[0].evidenceText='FedEx Ground $104.73';},v=>{v.quote.candidates[0].baseAmountUSD='0.00';},v=>{v.quote.candidates[0].baseAmountUSD='1,000.00';},v=>{v.quote.candidates=[];},v=>{v.quote.candidates[0].serviceName='<script>';},v=>{v.quote.destination.city='＜script＞';}];
  for(const carrier of ['fedex','ups','usps'])for(const mutate of mutations){const value=payload(carrier);mutate(value);assert.throws(()=>normalizeCarrierQuoteImport(value),{code:'INVALID_CARRIER_QUOTE'});}
});

test('shared service deduplication never sums, marks up or chooses ambiguous same-service prices',()=>{
  for(const carrier of ['fedex','ups','usps']){
    const value=payload(carrier),candidate=value.quote.candidates[0];value.quote.candidates.push({...candidate,serviceName:'  '+candidate.serviceName.toUpperCase()+'™  '});assert.equal(normalizeCarrierQuoteImport(value).quote.candidates.length,1);
    value.quote.candidates.push({...candidate,baseAmountUSD:'105.00',evidenceText:candidate.serviceName+' USD 105.00'});assert.throws(()=>normalizeCarrierQuoteImport(value),{code:'INVALID_CARRIER_QUOTE'});
  }
});

test('non-DHL prices require explicit home/business delivery proof and never infer it from missing or unchecked data',()=>{
  for(const carrier of ['fedex','ups','usps']){
    for(const addressType of ['commercial','residential']){
      const value=payload(carrier);value.quote.addressType=addressType;assert.equal(normalizeCarrierQuoteImport(value).quote.addressType,addressType);
    }
    for(const addressType of [undefined,null,false,true,'home','business','poBox','',{}]){
      const value=payload(carrier);if(addressType===undefined)delete value.quote.addressType;else value.quote.addressType=addressType;
      assert.throws(()=>normalizeCarrierQuoteImport(value),{code:'INVALID_CARRIER_QUOTE'});
    }
  }
  assert.equal(normalizeDhlQuoteImport(payload('dhl')).quote.addressType,undefined,'The original DHL proof contract is unchanged');
  const changed=payload('dhl');changed.quote.addressType='commercial';assert.throws(()=>normalizeDhlQuoteImport(changed),{code:'INVALID_DHL_QUOTE'});
});

test('missing non-DHL delivery-type evidence revokes the automatic connection and earlier pending price',async()=>{
  for(const carrier of ['fedex','ups','usps']){
    const f=await fixture(carrier);await f.service.capture(f.session,f.capture());const changed=f.capture(2);delete changed.quote.addressType;
    await assert.rejects(f.service.capture(f.session,changed),{code:'INVALID_CARRIER_QUOTE'});const status=await f.service.status(f.session);assert.equal(status.pending,null);assert.equal(status.lease,null);
  }
});

test('incomplete automatic captures carry only an optional bounded normalized plain-text explanation',async()=>{
  for(const carrier of Object.keys(carriers)){
    const f=await fixture(carrier);await f.service.capture(f.session,f.capture());const incomplete={leaseId:f.lease.id,draftId:f.draftId,sequence:2,state:'incomplete',reason:'  Keep the  final USD total visible.  '};
    const result=await f.service.capture(f.session,incomplete);assert.equal(result.pending.reason,'Keep the final USD total visible.');assert.equal(result.pending.state,'incomplete');assert.equal(result.pending.quote,undefined);assert.equal(result.pending.packages,undefined);assert.equal(result.pending.carrier,undefined);
    result.pending.reason='Changed';assert.equal((await f.service.status(f.session)).pending.reason,'Keep the final USD total visible.');
    const unchanged=await f.service.capture(f.session,{leaseId:f.lease.id,draftId:f.draftId,sequence:3,state:'incomplete'});assert.equal(unchanged.pending.reason,undefined,'The original incomplete schema remains compatible');
    const bounded=await f.service.capture(f.session,{...incomplete,sequence:4,reason:'A'.repeat(240)});assert.equal(bounded.pending.reason.length,240);
  }
});

test('unsafe, oversized, non-string or compatibility-normalized markup reasons fail with 400 and revoke prior pending prices',async()=>{
  for(const reason of ['', '   ', null, undefined, false, 42, {}, [], 'A'.repeat(241),'Read\nmore','Read\tmore','\u0000value','\u007fvalue','\u0085value','\u009fvalue','<script>','＜script＞']){
    const f=await fixture('ups');await f.service.capture(f.session,f.capture());
    await assert.rejects(f.service.capture(f.session,{leaseId:f.lease.id,draftId:f.draftId,sequence:2,state:'incomplete',reason}),{code:'INVALID_BOX_SYNC_REASON',status:400});
    const status=await f.service.status(f.session);assert.equal(status.pending,null);assert.equal(status.lease,null);
  }
});

test('incomplete reason allowlist rejects all other fields and cannot be added to ready or quote payloads',async()=>{
  const f=await fixture('usps'),base={leaseId:f.lease.id,draftId:f.draftId,sequence:1,state:'incomplete',reason:'Show the final carrier total.'};
  for(const extra of [{password:'PRIVATE'},{pageUrl:carriers.usps.pageUrl},{carrier:'usps'},{packages:[box]},{quote:{}},{ticketNumber:'PRIVATE'}])await assert.rejects(f.service.capture(f.session,{...base,...extra}),{code:'INVALID_BOX_SYNC',status:400});
  const quote=f.capture();quote.reason='Read again';await assert.rejects(f.service.capture(f.session,quote),{code:'INVALID_BOX_SYNC',status:400});
  delete quote.state;delete quote.quote;await assert.rejects(f.service.capture(f.session,quote),{code:'INVALID_BOX_SYNC',status:400});
});
