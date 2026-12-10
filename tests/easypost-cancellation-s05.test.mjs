import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {easyPostApiFixture,packageDetails,boxes,liveKey} from './easypost-fixture.mjs';
import {easyPostCredentials} from '../lib/easypost.mjs';
import {readEasyPostCancellation} from '../lib/easypost-cancellation.mjs';
import {CANCELLATION_CHECK_LIMITS} from '../lib/cancellation-checks.mjs';
const json=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
async function source(t,{count=2,refunded=false}={}){
 const f=await easyPostApiFixture(t,{refunded});await f.configure();const prepared=await f.prepare({details:count===1?packageDetails:{...packageDetails,packages:Array.from({length:count},(_,index)=>boxes[index%2])}});
 const purchase=await f.request('/api/shipments/'+prepared.id+'/purchase',{paymentConfirmed:true,customerTotalCents:prepared.customerTotalCents,paymentReference:'SYNTHETIC original fixture payment'});assert.equal(purchase.body.status,'purchased');
 const original=await f.shipmentStore.get(prepared.id),root=f.objects.get(original.shipment.carrierOptions.remoteId).root,children=root.shipments||[root];children.forEach((child,index)=>child.tracker={id:'trk_SYNTHETIC000'+index,mode:'production',carrier:'UPS',tracking_code:child.tracking_code,shipment_id:child.id,status:'pre_transit',tracking_details:[]});
 const requestId=randomUUID(),cancelled=await f.request('/api/shipments/'+prepared.id+'/void',{requestId,confirmed:true,unusedConfirmed:true,labelsRemovedConfirmed:true,carrierAccountChecked:true,reason:'SYNTHETIC unused original group before carrier pickup'});assert.equal(cancelled.status,200,JSON.stringify(cancelled.body));assert.equal(cancelled.body.status,refunded&&count===1?'voided':'void_requested');
 const job=await f.shipmentStore.get(prepared.id),credentials=easyPostCredentials(f.store.read(),'ups'),baseline={buys:f.buyCount(),prints:f.prints(),providerCalls:f.calls.length};
 return {f,job,credentials,root,children,baseline};
}
function fetcher(s,{statuses=['submitted','refunded'],mutateParent,mutateChild,respond,gate}={}){
 const calls=[];let active=0,maxActive=0;
 return {calls,get maxActive(){return maxActive;},async fetchImpl(url,options){
  const parsed=new URL(url);assert.equal(parsed.origin,'https://api.easypost.com');assert.equal(options.method,'GET');assert.equal(options.redirect,'error');assert.equal(options.headers.Authorization,'Basic '+Buffer.from(liveKey+':').toString('base64'));assert.equal(options.body,undefined);calls.push(parsed.pathname);active++;maxActive=Math.max(maxActive,active);
  try{if(gate)await gate(parsed,options);if(respond){const response=await respond(parsed,options);if(response)return response;}if(parsed.pathname==='/v2/orders/'+s.root.id){const parent=structuredClone(s.root);mutateParent?.(parent);return json(parent);}const index=s.children.findIndex(child=>parsed.pathname==='/v2/shipments/'+child.id);assert.ok(index>=0,'Only exact original shipment IDs may be read');const child={...structuredClone(s.children[index]),refund_status:statuses[index%statuses.length],updated_at:'2026-11-04T00:00:00Z'};mutateChild?.(child,index);return json(child);}finally{active--;}
 }};
}
const unchanged=s=>{assert.equal(s.f.buyCount(),s.baseline.buys);assert.equal(s.f.prints(),s.baseline.prints);assert.equal(s.f.calls.length,s.baseline.providerCalls);};
test('tiny private chunks keep cheap original authority checks without rehashing the full saved label file for every chunk',async t=>{
 const s=await source(t),encoder=new TextEncoder();let full=0,access=0,chunks=0;
 const f=fetcher(s,{respond:async parsed=>{const index=s.children.findIndex(child=>parsed.pathname.endsWith('/'+child.id));if(index<0)return null;const bytes=encoder.encode(JSON.stringify({...structuredClone(s.children[index]),refund_status:'refunded'}));let offset=0;return new Response(new ReadableStream({pull(controller){if(offset>=bytes.length){controller.close();return;}controller.enqueue(bytes.subarray(offset,offset+8));offset+=8;chunks++;}}),{headers:{'content-type':'application/json'}});}});
 const result=await readEasyPostCancellation(s.job,s.credentials,{...f,assertCurrent:()=>{full++;return true;},assertAccess:()=>{access++;return true;}});assert.equal(result.aggregate,'refunded');assert.ok(chunks>100);assert.ok(access>=chunks);assert.ok(full<20,'Full original-file proof belongs at GET/reply/native boundaries');unchanged(s);
});
test('monotonic checks stop a microtask-only tiny-chunk stream before a delayed timer callback can extend its request budget',async t=>{
 const s=await source(t);let pulls=0,cancelled=0,timerTurn=false;const turn=setTimeout(()=>{timerTurn=true;},0);
 const f=fetcher(s,{respond:async()=>new Response(new ReadableStream({pull(controller){pulls++;const end=performance.now()+2;while(performance.now()<end){}controller.enqueue(new Uint8Array([32]));},cancel(){cancelled++;}}),{headers:{'content-type':'application/json'}})}),result=await readEasyPostCancellation(s.job,s.credentials,{...f,assertCurrent:()=>true,assertAccess:()=>true,requestMs:5,operationMs:100});
 clearTimeout(turn);assert.equal(timerTurn,false,'This control did not rely on yielding to the timer task queue');assert.ok(pulls<20);assert.ok(cancelled>0);assert.ok(result.boxes.every(box=>box.status==='unknown'&&box.reason==='timeout'));unchanged(s);
});
test('one original order and every original child are GET independently; first-child refunded never certifies the group',async t=>{
 const s=await source(t,{refunded:true}),f=fetcher(s,{statuses:['refunded','submitted']}),result=await readEasyPostCancellation(s.job,s.credentials,{...f,assertCurrent:()=>true});
 assert.deepEqual(f.calls,['/v2/orders/'+s.root.id,...s.children.map(child=>'/v2/shipments/'+child.id)]);assert.equal(result.aggregate,'partial');assert.deepEqual(result.boxes.map(box=>box.status),['refunded','submitted']);assert.ok(f.maxActive<=2);assert.equal(JSON.stringify(result).includes(liveKey),false);unchanged(s);
});
test('original single-box status read stays compatible when current printer DPI changes',async t=>{
 const s=await source(t,{count:1}),f=fetcher(s,{statuses:['refunded']}),result=await readEasyPostCancellation(s.job,{...s.credentials,labelDpi:300},{...f,assertCurrent:()=>true});assert.equal(result.aggregate,'refunded');assert.equal(f.calls.length,1);assert.equal(result.boxes[0].shipmentId,s.children[0].id);unchanged(s);
});
test('wrong original key/account refuses before lookup, while an original-key404 remains unknown',async t=>{
 const s=await source(t),f=fetcher(s);await assert.rejects(readEasyPostCancellation(s.job,{...s.credentials,apiKey:'EZAK_DIFFERENT_SYNTHETIC_KEY'},{...f,assertCurrent:()=>true}),{code:'ORIGINAL_CARRIER_ACCOUNT_REQUIRED'});assert.equal(f.calls.length,0);
 const missing=fetcher(s,{respond:async()=>new Response('{}',{status:404})}),result=await readEasyPostCancellation(s.job,s.credentials,{...missing,assertCurrent:()=>true});assert.equal(result.aggregate,'unknown');assert.ok(result.boxes.every(box=>box.reason==='not_found'));assert.equal(missing.calls.length,1);unchanged(s);
});
test('mismatched parent membership never starts child lookups or adopts a returned ID',async t=>{
 const s=await source(t),f=fetcher(s,{mutateParent:parent=>parent.shipments[1].id='shp_DIFFERENT000001'}),result=await readEasyPostCancellation(s.job,s.credentials,{...f,assertCurrent:()=>true});assert.equal(f.calls.length,1);assert.ok(result.boxes.every(box=>box.status==='unknown'&&box.reason==='source_mismatch'));assert.deepEqual(result.boxes.map(box=>box.shipmentId),s.children.map(child=>child.id));unchanged(s);
});
test('per-child mode, account, tracking and original order conflicts remain source unavailable against saved IDs',async t=>{
 const s=await source(t);for(const mutate of [child=>child.mode='test',child=>child.selected_rate.carrier_account_id='ca_DIFFERENT00001',child=>child.tracking_code='OTHER-TRACKING',child=>child.order_id='order_DIFFERENT0001',child=>child.to_address.street1='OTHER ADDRESS']){
  const f=fetcher(s,{statuses:['refunded'],mutateChild:(child,index)=>{if(index===1)mutate(child);}}),result=await readEasyPostCancellation(s.job,s.credentials,{...f,assertCurrent:()=>true});assert.equal(result.aggregate,'partial');assert.equal(result.boxes[0].status,'refunded');assert.equal(result.boxes[1].status,'unknown');assert.equal(result.boxes[1].reason,'source_mismatch');assert.equal(result.boxes[1].trackingNumber,s.children[1].tracking_code);
 }unchanged(s);
});
test('HTTP/JSON errors and missing refund status are explicit observations, never inferred credit',async t=>{
 const s=await source(t);for(const [status,reason]of [[429,'rate_limited'],[503,'provider_unavailable'],[401,'source_unavailable']]){const f=fetcher(s,{respond:async parsed=>parsed.pathname.includes('/shipments/')?new Response('{}',{status}):null}),result=await readEasyPostCancellation(s.job,s.credentials,{...f,assertCurrent:()=>true});assert.ok(result.boxes.every(box=>box.status==='unknown'&&box.reason===reason));}
 const missing=fetcher(s,{statuses:[null]}),result=await readEasyPostCancellation(s.job,s.credentials,{...missing,assertCurrent:()=>true});assert.ok(result.boxes.every(box=>box.reason==='not_supplied'));unchanged(s);
});
test('request and whole-operation deadlines terminate a held GET without retrying or adding external effects',async t=>{
 const s=await source(t),pending=()=>new Promise(()=>{});
 const parent=fetcher(s,{gate:parsed=>parsed.pathname.includes('/orders/')?pending():undefined}),all=await readEasyPostCancellation(s.job,s.credentials,{...parent,assertCurrent:()=>true,requestMs:10,operationMs:30});assert.ok(all.boxes.every(box=>box.reason==='timeout'));assert.equal(parent.calls.length,1);
 const children=fetcher(s,{gate:parsed=>parsed.pathname.includes('/shipments/')?pending():undefined}),partial=await readEasyPostCancellation(s.job,s.credentials,{...children,assertCurrent:()=>true,requestMs:100,operationMs:10});assert.ok(partial.boxes.every(box=>box.reason==='operation_timeout'));assert.equal(children.calls.length,3);unchanged(s);
});
test('oversized response header/body and total stream budget are bounded before retaining provider data',async t=>{
 const s=await source(t),header=fetcher(s,{respond:async parsed=>parsed.pathname.includes('/orders/')?new Response('x',{headers:{'content-type':'application/json','content-length':String(CANCELLATION_CHECK_LIMITS.responseBytes+1)}}):null}),result=await readEasyPostCancellation(s.job,s.credentials,{...header,assertCurrent:()=>true});assert.equal(header.calls.length,1);assert.ok(result.boxes.every(box=>box.reason==='response_too_large'));
 const oversized=fetcher(s,{respond:async parsed=>parsed.pathname.includes('/shipments/')?json({padding:'x'.repeat(CANCELLATION_CHECK_LIMITS.responseBytes+1)}):null}),body=await readEasyPostCancellation(s.job,s.credentials,{...oversized,assertCurrent:()=>true});assert.ok(body.boxes.every(box=>box.status==='unknown'));assert.ok(JSON.stringify(body).length<3000);unchanged(s);
 const many=await source(t,{count:6}),budget=fetcher(many,{statuses:['refunded'],mutateChild:child=>child.padding='x'.repeat(1900*1024)}),boundedResult=await readEasyPostCancellation(many.job,many.credentials,{...budget,assertCurrent:()=>true});assert.equal(boundedResult.aggregate,'partial');assert.ok(boundedResult.boxes.some(box=>box.reason==='response_too_large'));assert.ok(budget.calls.length<=7);unchanged(many);
});
test('original authority loss at a held body is latched, cancels reads and cannot become an Unknown saved result',async t=>{
 const s=await source(t);let alive=true,cancelled=false;
 const f=fetcher(s,{respond:async parsed=>{if(!parsed.pathname.includes('/shipments/'))return null;return new Response(new ReadableStream({pull(){alive=false;return new Promise(()=>{});},cancel(){cancelled=true;}}),{headers:{'content-type':'application/json'}});}});
 const denied=Object.assign(Error('SYNTHETIC original employee changed'),{code:'STAFF_SIGN_IN_CHANGED',status:409});await assert.rejects(readEasyPostCancellation(s.job,s.credentials,{...f,assertCurrent:()=>{if(!alive){alive=true;throw denied;}return true;},requestMs:20}),error=>error===denied);assert.equal(cancelled,true);unchanged(s);
});
