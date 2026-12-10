import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {easyPostApiFixture,packageDetails,boxes} from './easypost-fixture.mjs';
import {cancellationSource} from '../lib/cancellation-checks.mjs';
export const deferred=()=>{let resolve;return {promise:new Promise(r=>resolve=r),resolve:(...args)=>resolve(...args)};};
const json=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
export async function cancellationFixture(t,{count=2,refunded=false}={}){
 const control={enabled:false,statuses:Array(count).fill('submitted'),calls:[],hold:null,missing:false,mismatch:false},f=await easyPostApiFixture(t,{refunded,useRealRegister:true,providerFetch:network=>async(url,options={})=>{
  if(!control.enabled)return network.fetchImpl(url,options);
  assert.equal(options.method,'GET','Rechecking cannot submit postage/refund requests');const parsed=new URL(url);control.calls.push(parsed.pathname);assert.equal(parsed.origin,'https://api.easypost.com');
  if(control.hold){const held=control.hold;control.hold=null;held.entered.resolve();await held.release.promise;}
  if(control.missing)return new Response('{}',{status:404,headers:{'content-type':'application/json'}});
  const entry=[...network.objects.values()].find(row=>row.root.id===parsed.pathname.split('/').at(-1));
  if(entry&&Array.isArray(entry.root.shipments))return json(entry.root);
  for(const row of network.objects.values()){const children=row.root.shipments||[row.root],index=children.findIndex(child=>child.id===parsed.pathname.split('/').at(-1));if(index>=0){const child={...structuredClone(children[index]),refund_status:control.statuses[index],updated_at:'2026-11-04T00:00:00Z'};if(control.mismatch&&index===count-1)child.tracking_code='WRONG SYNTHETIC TRACKING';return json(child);}}
  throw Error('Unknown original fake provider lookup');
 }});
 const ok=async(path,payload,options)=>{const result=await f.request(path,payload,options);assert.equal(result.status,200,JSON.stringify(result));return result.body;},people=[];
 for(const [name,pin]of [['SYNTHETIC Original Owner','246810'],['SYNTHETIC Replacement','369852']])people.push({...await ok('/api/staff/people',{requestId:randomUUID(),name,pin,active:true,role:'supervisor'}),pin});
 await ok('/api/staff/settings',{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:0});
 const sign=index=>ok('/api/staff/sign-in',{staffId:people[index].id,pin:people[index].pin}),unlock=()=>ok('/api/unlock',{pin:'824691'});
 await sign(0);await unlock();await f.configure();
 const settings=await ok('/api/register/state');await ok('/api/register/settings',{requestId:randomUUID(),expectedRevision:settings.settings.revision,taxRules:Object.fromEntries(['products','packing','postage','services'].map(k=>[k,{exempt:true}]))});
 await ok('/api/register/till/open',{requestId:randomUUID(),openingCashCents:5000});
 const prepared=await f.prepare({details:count===1?packageDetails:{...packageDetails,packages:Array.from({length:count},(_,index)=>boxes[index%2])}}),begin=await ok('/api/register/shipping-checkout',{action:'begin',shipmentId:prepared.id}),paid=await ok('/api/register/shipping-checkout',{requestId:randomUUID(),action:'pay',shipmentId:prepared.id,cartId:begin.cart.id,expectedRevision:begin.cart.revision,expectedSubtotalCents:begin.cart.subtotalCents,expectedTaxCents:begin.cart.taxCents,expectedTotalCents:begin.cart.totalCents,checkoutSnapshot:begin.checkoutSnapshot,tenderedCents:begin.cart.totalCents});
 assert.equal(paid.phase,'paid');const purchase=await ok('/api/shipments/'+prepared.id+'/purchase',{saleId:paid.receipt.id,customerTotalCents:prepared.customerTotalCents});assert.equal(purchase.status,'purchased');
 const original=await f.shipmentStore.get(prepared.id),root=f.objects.get(original.shipment.carrierOptions.remoteId).root;for(const [index,child]of(root.shipments||[root]).entries())child.tracker={id:'trk_SYNTHETIC000'+index,mode:'production',carrier:'UPS',tracking_code:child.tracking_code,shipment_id:child.id,status:'pre_transit',tracking_details:[]};
 const cancelled=await ok('/api/shipments/'+prepared.id+'/void',{requestId:randomUUID(),confirmed:true,unusedConfirmed:true,labelsRemovedConfirmed:true,carrierAccountChecked:true,reason:'SYNTHETIC unused original labels before carrier handover'});assert.equal(cancelled.status,refunded&&count===1?'voided':'void_requested');
 const job=await f.shipmentStore.get(prepared.id),baseline={buys:f.buyCount(),prints:f.prints(),providerCalls:f.calls.length,receipt:await ok('/api/register/sales/'+paid.receipt.id)};
 control.enabled=true;
 const input=async()=>{const current=await f.shipmentStore.get(job.id);return {requestId:randomUUID(),expectedCheckCount:current.cancellationChecks?.length||0,sourceBinding:cancellationSource(current).sourceBinding,confirmed:true};};
 const preserved=async()=>{assert.equal(f.buyCount(),baseline.buys);assert.equal(f.prints(),baseline.prints);assert.equal(f.calls.length,baseline.providerCalls);assert.deepEqual(await ok('/api/register/sales/'+paid.receipt.id),baseline.receipt);};
 return {...f,ok,people,sign,unlock,job,sale:paid.receipt,control,baseline,input,preserved,gate(){const value={entered:deferred(),release:deferred()};control.hold=value;return value;}};
}
