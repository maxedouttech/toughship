import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID,createHash} from 'node:crypto';
import {createRegisterStore} from '../lib/register-store.mjs';import {initialRegisterState,REGISTER_MAPS} from '../lib/register.mjs';import {validateRegisterHistoryRecords} from '../lib/register-history.mjs';
import {buildFinancialIndexPreview,openFinancialIndexPreview,FINANCIAL_INDEX_PREVIEW_LIMITS} from '../lib/financial-index-preview.mjs';
const request=value=>({requestId:randomUUID(),...value}),hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
async function fixture({edits=0}={}){
 const register=await createRegisterStore({memory:true,now:()=>1800000000000});await register.configure(request({expectedRevision:0,taxRules:{products:{percent:'8.375'},packing:{exempt:true},postage:{exempt:true},services:{exempt:true}},acceptChecks:true}));
 const item={id:randomUUID(),name:'SYNTHETIC PRIVATE item name',barcode:'SYNTHETIC-INDEX-001',category:'products',unitPriceCents:199,unitCostCents:81,active:true,trackStock:true,stockQuantity:50,reorderPoint:0};await register.saveCatalog(request({expectedRevision:0,items:[item]}));
 let paid=await register.createCart(request());paid=await register.addItem(paid.id,request({expectedRevision:paid.revision,itemId:item.id,quantity:3}));const payment=request({expectedRevision:paid.revision,tenderedCents:1000,tenderType:'cash'}),sale=await register.pay(paid.id,payment),refund=await register.refund(sale.id,request({lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'SYNTHETIC PRIVATE refund detail',restock:true}));
 let cart=await register.createCart(request());const oldest=request({expectedRevision:cart.revision,itemId:item.id,quantity:1});cart=await register.addItem(cart.id,oldest);for(let i=0;i<edits;i++)cart=await register.changeLine(cart.id,cart.lines[0].id,request({expectedRevision:cart.revision,quantity:i%2+1}));
 const events=register.journal(),head={sequence:events.length,hash:events.at(-1).hash},validated=validateRegisterHistoryRecords({events:events.map(event=>({path:'register/events/'+event.id+'.protected.json',data:event}))});assert.deepEqual(validated.state,register.read());let allowed=true;
 const options={events,head,sourceGeneration:hash(head),initialMaps:Object.keys(initialRegisterState()).filter(map=>REGISTER_MAPS.includes(map)),originalPortableBytes:Buffer.byteLength(JSON.stringify(events)),assertValidatedSourceNow:()=>allowed},preview=await buildFinancialIndexPreview(options),open=patch=>openFinancialIndexPreview(preview,{head,sourceGeneration:options.sourceGeneration,expectedDigest:preview.sha256,assertValidatedSourceNow:options.assertValidatedSourceNow,readOriginalEvent:async sequence=>events[sequence-1],...patch});return {register,item,sale,refund,payment,cart,oldest,events,head,preview,options,open,deny:()=>allowed=false};
}
test('genuine sale/refund/cart pointers return exact originals and preserve first-seen insertion order',async()=>{
 const f=await fixture(),before=JSON.stringify(f.register.journal()),index=f.open(),state=f.register.read();for(const map of REGISTER_MAPS)if(state[map]){assert.deepEqual(index.ids(map),Object.keys(state[map]),map);for(const id of Object.keys(state[map]))assert.equal(JSON.stringify(await index.get(map,id)),JSON.stringify(state[map][id]),map);}
 const sale=await index.get('sales',f.sale.id);sale.lines[0].unitPriceCents=0;assert.equal((await index.get('sales',f.sale.id)).lines[0].unitPriceCents,199);assert.equal((await index.get('refunds',f.refund.id)).taxCents,f.refund.taxCents);assert.equal(JSON.stringify(f.register.journal()),before);assert.equal(f.preview.canActivate,false);assert.equal(f.preview.coverage.canonicalGraphValidatedHere,false);assert.equal(index.absenceAuthorizesReplay,false);
 const encoded=JSON.stringify(f.preview);assert.equal(encoded.includes(f.item.name),false);assert.equal(encoded.includes('SYNTHETIC PRIVATE refund detail'),false);assert.equal(encoded.includes('unitPriceCents'),false);
});
test('a pruned recent cart window keeps its original historical request note without granting replay permission',async()=>{
 const f=await fixture({edits:205});assert.equal(f.register.read().carts[f.cart.id].requests.some(note=>note.requestId===f.oldest.requestId),false);const index=f.open(),proof=index.requestMembership(f.oldest.requestId);assert.equal(proof.found,true);assert.equal(proof.originalResultConfirmed,false);assert.equal(proof.absenceAuthorizesReplay,false);const original=proof.memberships.find(member=>member.map==='carts'&&member.slot>=0),resolved=await index.resolveMembership(f.oldest.requestId,original);assert.equal(resolved.note.requestId,f.oldest.requestId);assert.match(resolved.note.requestFingerprint,/^[a-f0-9]{64}$/);assert.equal(resolved.record.id,f.cart.id);assert.equal(index.requestMembership(randomUUID()).absenceAuthorizesReplay,false);
});
test('metadata byte accounting includes every stored payload and descriptor byte and keeps original portable budgets',async()=>{
 const f=await fixture(),{sha256,metadataBytes,shards,...descriptor}=f.preview,refs=shards.map(({payload,...reference})=>reference),total=shards.reduce((sum,shard)=>sum+Buffer.byteLength(JSON.stringify(shard.payload)),0)+Buffer.byteLength(JSON.stringify({...descriptor,metadataBytes,shards:refs,sha256}));assert.equal(metadataBytes,total);assert.ok(shards.every(shard=>shard.bytes<=FINANCIAL_INDEX_PREVIEW_LIMITS.shardBytes));
 const before=JSON.stringify(f.register.journal());await assert.rejects(buildFinancialIndexPreview({...f.options,originalPortableBytes:FINANCIAL_INDEX_PREVIEW_LIMITS.portableBytes}),{code:'INDEX_PREVIEW_BUDGET'});assert.equal(JSON.stringify(f.register.journal()),before);
});
test('missing source events, duplicate original event IDs and tampered index shards never produce usable previews',async()=>{
 const f=await fixture();await assert.rejects(buildFinancialIndexPreview({...f.options,events:f.events.filter((_,index)=>index!==2)}),{code:'REGISTER_HISTORY_INVALID'});
 const events=structuredClone(f.events),last=events.at(-1);last.id=events[0].id;const {hash:old,...content}=last;last.hash=hash(content);await assert.rejects(buildFinancialIndexPreview({...f.options,events,head:{sequence:events.length,hash:last.hash}}),{code:'INDEX_EVENT_REPEATED'});
 const altered=structuredClone(f.preview);altered.shards[0].payload.rows[0]=randomUUID();assert.throws(()=>openFinancialIndexPreview(altered,{head:f.head,sourceGeneration:f.options.sourceGeneration,expectedDigest:f.preview.sha256,readOriginalEvent:async sequence=>f.events[sequence-1],assertValidatedSourceNow:()=>true}),{code:'INDEX_SHARD_CHANGED'});
});
test('a validly hashed fork cannot replace the expected original event during a point read',async()=>{
 const f=await fixture(),index=f.open({readOriginalEvent:async sequence=>{const event=structuredClone(f.events[sequence-1]);event.createdAt++;const {hash:old,...content}=event;event.hash=hash(content);return event;}});await assert.rejects(index.get('sales',f.sale.id),{code:'INDEX_ORIGINAL_CHANGED'});
});
test('access changes after a point await or at the end of an empty source fail closed',async()=>{
 const f=await fixture(),index=f.open({readOriginalEvent:async sequence=>{f.deny();return f.events[sequence-1];}});await assert.rejects(index.get('sales',f.sale.id),{code:'INDEX_SOURCE_CHANGED'});
 let allowed=true;async function* empty(){allowed=false;}await assert.rejects(buildFinancialIndexPreview({events:empty(),head:{sequence:0,hash:''},sourceGeneration:'a'.repeat(64),initialMaps:[],originalPortableBytes:0,assertValidatedSourceNow:()=>allowed}),{code:'INDEX_SOURCE_CHANGED'});
});

test('a membership supplied for another operation is refused rather than becoming an original replay result',async()=>{
 const f=await fixture(),index=f.open(),proof=index.requestMembership(f.oldest.requestId),member=proof.memberships.find(row=>row.slot>=0);await assert.rejects(index.resolveMembership(f.payment.requestId,member),{code:'INDEX_MEMBERSHIP_CHANGED'});await assert.rejects(index.resolveMembership(f.oldest.requestId,{...member,sequence:member.sequence+1}),{code:'INDEX_MEMBERSHIP_CHANGED'});
});
test('unknown preview fields cannot conceal body copies outside the measured index metadata',async()=>{
 const f=await fixture(),altered={...structuredClone(f.preview),customerBody:{name:'SYNTHETIC private body must not enter an index'}};assert.throws(()=>openFinancialIndexPreview(altered,{head:f.head,sourceGeneration:f.options.sourceGeneration,expectedDigest:f.preview.sha256,assertValidatedSourceNow:()=>true,readOriginalEvent:async sequence=>f.events[sequence-1]}),{code:'INDEX_PREVIEW_CHANGED'});
});

test('a legacy request reused after the recent window remains two original memberships, never a guessed result',async()=>{
 const f=await fixture({edits:205});await f.register.addItem(f.cart.id,{requestId:f.oldest.requestId,expectedRevision:f.cart.revision,itemId:f.item.id,quantity:1});const events=f.register.journal(),head={sequence:events.length,hash:events.at(-1).hash};validateRegisterHistoryRecords({events:events.map(event=>({path:'register/events/'+event.id+'.protected.json',data:event}))});
 const preview=await buildFinancialIndexPreview({...f.options,events,head,sourceGeneration:hash(head),originalPortableBytes:Buffer.byteLength(JSON.stringify(events))}),index=openFinancialIndexPreview(preview,{head,sourceGeneration:hash(head),expectedDigest:preview.sha256,assertValidatedSourceNow:()=>true,readOriginalEvent:async sequence=>events[sequence-1]}),proof=index.requestMembership(f.oldest.requestId),members=proof.memberships.filter(row=>row.map==='carts'&&row.slot>=0),notes=await Promise.all(members.map(row=>index.resolveMembership(f.oldest.requestId,row)));
 assert.equal(members.length,2);assert.equal(new Set(notes.map(row=>row.note.requestFingerprint)).size,2);assert.equal(proof.originalResultConfirmed,false);assert.equal(proof.absenceAuthorizesReplay,false);
});

test('genuine settings journal updates exercise bounded multiple shards without claiming large financial acceptance',async()=>{
 const register=await createRegisterStore({memory:true,now:()=>1800000000000}),taxRules={products:{exempt:true},packing:{exempt:true},postage:{exempt:true},services:{exempt:true}};let revision=0;for(let index=0;index<4100;index++){const result=await register.configure(request({expectedRevision:revision,taxRules,acceptChecks:true}));revision=result.revision;}
 const events=register.journal(),head={sequence:events.length,hash:events.at(-1).hash};validateRegisterHistoryRecords({events:events.map(event=>({path:'register/events/'+event.id+'.protected.json',data:event}))});const preview=await buildFinancialIndexPreview({events,head,sourceGeneration:hash(head),initialMaps:Object.keys(initialRegisterState()).filter(map=>REGISTER_MAPS.includes(map)),originalPortableBytes:Buffer.byteLength(JSON.stringify(events)),assertValidatedSourceNow:()=>true});
 assert.equal(preview.counts.events,4100);assert.ok(preview.shards.filter(shard=>shard.kind==='event-hashes').length>1);assert.ok(preview.shards.every(shard=>shard.bytes<=FINANCIAL_INDEX_PREVIEW_LIMITS.shardBytes));assert.equal(preview.canActivate,false);assert.equal(preview.coverage.canonicalGraphValidatedHere,false);
});

test('opening a preview privately snapshots locators, memberships and family availability',async()=>{
 const f=await fixture({edits:2}),input=structuredClone(f.preview),index=openFinancialIndexPreview(input,{head:f.head,sourceGeneration:f.options.sourceGeneration,expectedDigest:f.preview.sha256,assertValidatedSourceNow:f.options.assertValidatedSourceNow,readOriginalEvent:async sequence=>f.events[sequence-1]}),originalCart=JSON.stringify(await index.get('carts',f.cart.id)),beforeMembership=index.requestMembership(f.oldest.requestId),ref=input.shards.filter(s=>s.kind==='identities').flatMap(s=>s.payload.rows).indexOf(f.cart.id),locator=input.shards.filter(s=>s.kind==='records:carts').flatMap(s=>s.payload.rows).find(row=>row[0]===ref),requestRef=input.shards.filter(s=>s.kind==='identities').flatMap(s=>s.payload.rows).indexOf(f.oldest.requestId),membership=input.shards.filter(s=>s.kind==='request-memberships').flatMap(s=>s.payload.rows).find(row=>row[0]===requestRef);
 locator[2]=locator[1];membership[1][0][3]=199;input.maps.length=0;assert.equal(index.has('sales'),true);assert.equal(JSON.stringify(await index.get('carts',f.cart.id)),originalCart);assert.deepEqual(index.requestMembership(f.oldest.requestId),beforeMembership);
});

test('an original membership handle cannot change while its source read waits',async()=>{
 const f=await fixture(),member=f.open().requestMembership(f.oldest.requestId).memberships.find(row=>row.slot>=0);let arrived,release;const started=new Promise(resolve=>arrived=resolve),held=new Promise(resolve=>release=resolve),index=f.open({readOriginalEvent:async sequence=>{arrived();await held;return f.events[sequence-1];}}),pending=index.resolveMembership(f.oldest.requestId,member);await started;member.slot=199;member.recordId=randomUUID();release();const resolved=await pending;assert.equal(resolved.note.requestId,f.oldest.requestId);assert.equal(resolved.record.id,f.cart.id);
});


test('a caller head cannot expand the reviewed committed prefix while events are streaming',async()=>{
 const f=await fixture(),prefix=f.events.slice(0,-1);validateRegisterHistoryRecords({events:prefix.map(event=>({path:'register/events/'+event.id+'.protected.json',data:event}))});
 const reviewed={sequence:prefix.length,hash:prefix.at(-1).hash},head={...reviewed};
 async function* changed(){for(let i=0;i<f.events.length;i++){if(i===1)Object.assign(head,f.head);yield f.events[i];}}
 await assert.rejects(buildFinancialIndexPreview({...f.options,events:changed(),head,sourceGeneration:hash(reviewed)}),{code:'INDEX_PREFIX_CHANGED'});
});

test('an original-event provider cannot mutate the verified borrowed body during the async handoff',async()=>{
 const f=await fixture();let borrowed,arm=false;const index=f.open({assertValidatedSourceNow:()=>{if(arm){arm=false;queueMicrotask(()=>{borrowed.patch.sales[f.sale.id].lines[0].unitPriceCents=198;});}return true;},readOriginalEvent:async sequence=>{borrowed=structuredClone(f.events[sequence-1]);arm=true;return borrowed;}});
 const sale=await index.get('sales',f.sale.id);assert.equal(sale.lines[0].unitPriceCents,199);assert.equal(f.register.read().sales[f.sale.id].lines[0].unitPriceCents,199);
});

test('the measured JSON metadata snapshot cannot retain a hidden body or advertise an unmeasured family',async()=>{
 const f=await fixture(),input=structuredClone(f.preview),ids=input.shards.filter(s=>s.kind==='identities').flatMap(s=>s.payload.rows),original=f.sale.id;
 for(const shard of input.shards.filter(s=>s.kind==='identities')){const i=shard.payload.rows.indexOf(original);if(i>=0)shard.payload.rows[i]={privateBody:'x'.repeat(1024*1024),toString:()=>original,toJSON:()=>original};}
 const absent=REGISTER_MAPS.find(map=>!input.maps.includes(map));assert.ok(absent);const measuredMaps=[...input.maps];input.maps.push(absent);input.maps.toJSON=()=>measuredMaps;
 const index=openFinancialIndexPreview(input,{head:f.head,sourceGeneration:f.options.sourceGeneration,expectedDigest:f.preview.sha256,assertValidatedSourceNow:()=>true,readOriginalEvent:async sequence=>f.events[sequence-1]});
 assert.ok(index.ids('sales').every(id=>typeof id==='string'));assert.equal(index.has(absent),false);assert.equal((await index.get('sales',original)).lines[0].unitPriceCents,199);assert.equal(ids.includes(original),true);
});
