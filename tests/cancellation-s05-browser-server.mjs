import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {randomUUID,createHash} from 'node:crypto';
import {createCanonicalHealthFixture} from './owner-health-canonical240-fixture.mjs';
import {createEasyPostFixture,liveKey,accountIds,packageDetails,boxes,recipientContact} from './easypost-fixture.mjs';
export async function createCancellationBrowserFixture(){
const network=createEasyPostFixture({refunded:true}),control={ready:false,statuses:['submitted','refunded'],calls:[],hold:false,holdBody:false,waiting:false,release:null,missing:false},json=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
const fixture=await createCanonicalHealthFixture({shipments:0,tempPrefix:'shipsimple-cancellation-s05-',additionalTestFiles:['tests/easypost-fixture.mjs','tests/cancellation-s05-browser-server.mjs','tests/cancellation-s05-browser-flow.mjs','tests/cancellation-s05-run.mjs'],fixtureExtension:{
 async fetch(url,options){
  if(!control.ready)return network.fetchImpl(url,options);
  const parsed=new URL(url);assert.equal(parsed.origin,'https://api.easypost.com');assert.equal(options.method,'GET');control.calls.push(parsed.pathname);
  if(control.hold){control.hold=false;control.waiting=true;await new Promise(r=>control.release=r);control.waiting=false;}
  if(control.missing)return new Response('{}',{status:404,headers:{'content-type':'application/json'}});
  for(const value of network.objects.values()){if(parsed.pathname==='/v2/orders/'+value.root.id)return json(value.root);for(const [index,child]of(value.root.shipments||[value.root]).entries())if(parsed.pathname==='/v2/shipments/'+child.id){const result={...structuredClone(child),refund_status:control.statuses[index],updated_at:new Date().toISOString()};if(control.holdBody){control.holdBody=false;const bytes=new TextEncoder().encode(JSON.stringify(result));let phase=0;return new Response(new ReadableStream({async pull(controller){if(phase++===0){controller.enqueue(bytes.subarray(0,8));return;}if(phase===2){control.waiting=true;await new Promise(r=>control.release=r);control.waiting=false;controller.enqueue(bytes.subarray(8));return;}controller.close();}}),{headers:{'content-type':'application/json'}});}return json(result);}}
  throw Error('Only exact original fake provider IDs are available');
 },
 async prepare({request,store,jobs}){
  await request(0,'/api/providers/easypost',{apiKey:liveKey,environment:'production',carrierAccounts:accountIds,resaleConfirmed:true});
  await request(0,'/api/register/till/open',{requestId:randomUUID(),openingCashCents:5000});
  const rates=await request(0,'/api/rates',{...packageDetails,shipDate:new Date(Date.now()+86400000).toISOString().slice(0,10),packages:boxes}),q=rates.quotes.find(row=>row.carrier==='ups');assert.ok(q);
  const prepared=await request(0,'/api/shipments/prepare',{quoteId:q.id,recipientContact,contentsAllowed:true}),begin=await request(0,'/api/register/shipping-checkout',{action:'begin',shipmentId:prepared.id}),paid=await request(0,'/api/register/shipping-checkout',{requestId:randomUUID(),action:'pay',shipmentId:prepared.id,cartId:begin.cart.id,expectedRevision:begin.cart.revision,expectedSubtotalCents:begin.cart.subtotalCents,expectedTaxCents:begin.cart.taxCents,expectedTotalCents:begin.cart.totalCents,checkoutSnapshot:begin.checkoutSnapshot,tenderedCents:begin.cart.totalCents});
  assert.equal(paid.phase,'paid');const bought=await request(0,'/api/shipments/'+prepared.id+'/purchase',{saleId:paid.receipt.id,customerTotalCents:prepared.customerTotalCents});assert.equal(bought.status,'purchased');
  const saved=await jobs.get(prepared.id),root=network.objects.get(saved.shipment.carrierOptions.remoteId).root;for(const [index,child]of root.shipments.entries())child.tracker={id:'trk_SYNTHETIC000'+index,mode:'production',carrier:'UPS',tracking_code:child.tracking_code,shipment_id:child.id,status:'pre_transit',tracking_details:[]};
  const cancelled=await request(0,'/api/shipments/'+prepared.id+'/void',{requestId:randomUUID(),confirmed:true,unusedConfirmed:true,labelsRemovedConfirmed:true,carrierAccountChecked:true,reason:'SYNTHETIC unused original labels before pickup'});assert.equal(cancelled.status,'void_requested');
  // Reopen the historical first-box-only outcome this workflow must continue to handle.
  await jobs.update(prepared.id,record=>{record.status='voided';});
  const baseline={buys:network.buyCount(),calls:network.calls.length,receipt:JSON.stringify(await request(0,'/api/register/sales/'+paid.receipt.id))};control.ready=true;
  return {metadata:{shipmentId:prepared.id,saleId:paid.receipt.id,canonicalCashPaid:true,originalBoxes:2,baselineBuys:baseline.buys,baselineProviderCalls:baseline.calls},
   async status(){const current=await jobs.get(prepared.id);return {calls:control.calls.length,waiting:control.waiting,buys:network.buyCount(),originalProviderCalls:network.calls.length,externalEffectsPreserved:network.buyCount()===baseline.buys&&network.calls.length===baseline.calls,moneyPreserved:JSON.stringify(await request(0,'/api/register/sales/'+paid.receipt.id))===baseline.receipt,job:{id:current.id,status:current.status,checks:current.cancellationChecks?.length||0,actors:(current.cancellationChecks||[]).map(row=>row.actor.staffId),requestIds:(current.cancellationChecks||[]).map(row=>row.requestId),voidRequestId:current.voidReview.requestId,labelsDigest:createHash('sha256').update(JSON.stringify(current.labels)).digest('hex')}};},
   release(){control.release?.();},
   async control(req,res){const path=req.url;if(!path.startsWith('/scenario/'))return false;if(path==='/scenario/hold')control.hold=true;else if(path==='/scenario/hold-body')control.holdBody=true;else if(path==='/scenario/release'){control.release?.();control.release=null;}else if(path==='/scenario/refunded'){control.statuses=['refunded','refunded'];control.missing=false;}else if(path==='/scenario/rejected'){control.statuses=['refunded','rejected'];control.missing=false;}else if(path==='/scenario/missing')control.missing=true;else{res.writeHead(404);res.end('{}');return true;}res.setHeader('content-type','application/json');res.end('{}');return true;}
  };
 }
}});
return fixture;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){const fixture=await createCancellationBrowserFixture();console.log(JSON.stringify(fixture.metadata));for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>fixture.stop().then(()=>process.exit(0)));
}
