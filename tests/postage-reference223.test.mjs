import test from 'node:test';import assert from 'node:assert/strict';import {readFile,mkdtemp,mkdir,rm} from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {parseUspsReference,postageReferenceView,createPostageReferenceService,POSTAGE_REFERENCE_URL,POSTAGE_REFRESH_MS} from '../lib/postage-reference.mjs';
const html=await readFile(new URL('./fixtures/usps-reference223.html',import.meta.url),'utf8'),checkedAt=Date.parse('2026-10-30T20:00:00Z'),settings={configured:true,markupPercent:'20',flatFee:'0.00',origin:{timeZone:'America/Los_Angeles'}};
test('official USPS sections produce separate current retail postage and extra-service fees in integer cents',()=>{const s=parseUspsReference(html,{checkedAt});assert.equal(s.effectiveDate,'2026-10-04');assert.equal(s.rows.length,38);for(const[id,cents]of [['letter-1',82],['letter-3.5',169],['flat-13',524],['postcard',65],['priority-small',1465],['express-envelope',3825],['certified',555],['return-electronic',291],['international-letter',175]])assert.equal(s.rows.find(r=>r.id===id).priceCents,cents);assert.equal(s.sourceUrl,POSTAGE_REFERENCE_URL);});
test('guide uses the saved pricing rule once and never turns references or extra fees into purchasable quotes',()=>{const s=parseUspsReference(html,{checkedAt}),view=postageReferenceView(s,{settings,now:checkedAt});assert.equal(view.referenceOnly,true);assert.equal(view.stale,false);assert.equal(view.rows.find(r=>r.id==='letter-1').storePriceCents,98);assert.equal(view.rows.find(r=>r.id==='certified').storePriceCents,null);assert.ok(!view.quoteId);const priced=postageReferenceView(s,{settings:{...settings,flatFee:'2.00'},pricing:{revision:1,rules:[]},now:checkedAt});assert.equal(priced.rows.find(r=>r.id==='letter-1').storePriceCents,298);assert.equal(postageReferenceView(s,{settings,now:checkedAt+POSTAGE_REFRESH_MS+1}).stale,true);assert.throws(()=>postageReferenceView({...s,effectiveDate:'2027-01-01'},{settings,now:checkedAt}));});
test('changed or incomplete USPS markup is refused rather than mixing tables or guessing prices',()=>{for(const source of [html.replace('Notice 123','Notice missing'),html.replace('$0.82','$82.00'),html.replace('<td>3.5</td>','<td>8</td>'),html.replace('Return Receipt<a','Unknown Receipt<a')]){if(source.includes('$82.00')){const s=parseUspsReference(source,{checkedAt});assert.equal(s.rows.find(r=>r.id==='letter-1').priceCents,8200);}else assert.throws(()=>parseUspsReference(source,{checkedAt}));}assert.throws(()=>parseUspsReference('x'.repeat(2*1024*1024+1)));});
test('automatic updates use one fixed public URL, share an in-flight check, cache locally and retain old data on failures',async t=>{const directory=await mkdtemp(path.join(os.tmpdir(),'shipsimple-reference223-'));t.after(async()=>{assert.equal(path.dirname(directory),os.tmpdir());await rm(directory,{recursive:true,force:true});});let clock=checkedAt+POSTAGE_REFRESH_MS+1,calls=0,release;const response=new Promise(r=>release=r),fetchImpl=async(url,options)=>{assert.equal(url,POSTAGE_REFERENCE_URL);assert.equal(options.redirect,'error');assert.deepEqual(options.headers,{accept:'text/html'});calls++;return response;},bundled=parseUspsReference(html,{checkedAt}),service=await createPostageReferenceService({directory,fetchImpl,now:()=>clock,bundled});t.after(()=>service.close());const view=await service.view({settings});assert.equal(view.refreshing,true);const extra=service.refresh();assert.equal(calls,1);release(new Response(html,{headers:{'content-type':'text/html'}}));await extra;assert.equal((await service.view({settings})).stale,false);await service.close();const reopened=await createPostageReferenceService({directory,now:()=>clock,autoRefresh:false,bundled,fetchImpl:async()=>{throw Error('No network');}});assert.equal((await reopened.view({settings})).checkedAt,clock);clock+=POSTAGE_REFRESH_MS+1;await reopened.refresh();const failed=await reopened.view({settings});assert.equal(failed.rows.find(r=>r.id==='letter-1').priceCents,82);assert.match(failed.message,/could not be checked/);await reopened.close();});
test('a future published price list is held until its effective store date',async()=>{let clock=checkedAt;const service=await createPostageReferenceService({bundled:parseUspsReference(html,{checkedAt}),now:()=>clock,autoRefresh:false,fetchImpl:async()=>new Response(html.replace('October 04, 2026','November 01, 2026').replace('$0.82','$0.84'),{headers:{'content-type':'text/html'}})});await service.refresh();assert.equal((await service.view({settings})).rows.find(r=>r.id==='letter-1').priceCents,82);assert.equal((await service.view({settings})).nextEffectiveDate,'2026-11-01');clock=Date.parse('2026-11-01T20:00:00Z');assert.equal((await service.view({settings})).rows.find(r=>r.id==='letter-1').priceCents,84);await service.close();});
test('same-size reordered flat-rate or extra-service rows are rejected rather than assigned another product price',()=>{for(const heading of ['<h2>Flat Rate—Domestic','<h4>Return Receipt']){const at=html.indexOf(heading);assert.ok(at>=0);const start=html.indexOf('<tbody>',at),end=html.indexOf('</tbody>',start),body=html.slice(start+7,end),rows=[...body.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)].map(m=>m[0]);assert.ok(rows.length>=2);const reordered=body.replace(rows[0],'__FIRST_PRICE_ROW__').replace(rows[1],rows[0]).replace('__FIRST_PRICE_ROW__',rows[1]),source=html.slice(0,start+7)+reordered+html.slice(end);assert.throws(()=>parseUspsReference(source,{checkedAt}),/table changed/);}});
test('a store west of Los Angeles keeps its effective guide until midnight in its own timezone',async()=>{let clock=Date.parse('2026-11-01T07:30:00Z');const hawaii={...settings,origin:{timeZone:'Pacific/Honolulu'}},service=await createPostageReferenceService({bundled:parseUspsReference(html,{checkedAt}),now:()=>clock,autoRefresh:false,fetchImpl:async()=>new Response(html.replace('October 04, 2026','November 01, 2026').replace('$0.82','$0.84'),{headers:{'content-type':'text/html'}})});assert.equal((await service.view({settings:hawaii})).rows.find(r=>r.id==='letter-1').priceCents,82);await service.refresh();assert.equal((await service.view({settings:hawaii})).rows.find(r=>r.id==='letter-1').priceCents,82);clock=Date.parse('2026-11-01T10:00:00Z');assert.equal((await service.view({settings:hawaii})).rows.find(r=>r.id==='letter-1').priceCents,84);await service.close();});
test('a manual check refuses an older list and keeps the next verified schedule',async t=>{
 let clock=checkedAt,calls=0,source=html.replace('October 04, 2026','November 01, 2026').replace('$0.82','$0.84');
 const service=await createPostageReferenceService({bundled:parseUspsReference(html,{checkedAt}),now:()=>clock,autoRefresh:false,fetchImpl:async()=>{
  calls++;return new Response(source,{headers:{'content-type':'text/html'}});
 }});
 t.after(()=>service.close());
 await service.refresh();
 await service.refresh();
 assert.equal(calls,1,'Repeated clicks share the recent USPS result');
 assert.equal((await service.view({settings})).nextEffectiveDate,'2026-11-01');
 clock+=61000;
 source=html.replace('October 04, 2026','October 03, 2026').replace('$0.82','$0.81');
 await service.refresh();
 const retained=await service.view({settings});
 assert.equal(retained.effectiveDate,'2026-10-04');
 assert.equal(retained.nextEffectiveDate,'2026-11-01');
 assert.equal(retained.rows.find(row=>row.id==='letter-1').priceCents,82);
 assert.match(retained.message,/saved prices/);
 clock=Date.parse('2026-11-01T20:00:00Z');
 assert.equal((await service.view({settings})).rows.find(row=>row.id==='letter-1').priceCents,84);
});
test('an unsuccessful cache write leaves the last saved prices in use',async t=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'shipsimple-reference223-'));
 t.after(async()=>{
  assert.equal(path.dirname(directory),os.tmpdir());
  await rm(directory,{recursive:true,force:true});
 });
 const service=await createPostageReferenceService({directory,bundled:parseUspsReference(html,{checkedAt}),now:()=>checkedAt+61000,autoRefresh:false,fetchImpl:async()=>new Response(html.replace('$0.82','$0.84'),{headers:{'content-type':'text/html'}})});
 try{
  await mkdir(path.join(directory,'usps-retail-v1.json'));
  await service.refresh();
  const view=await service.view({settings});
  assert.equal(view.checkedAt,checkedAt);
  assert.equal(view.rows.find(row=>row.id==='letter-1').priceCents,82);
  assert.match(view.message,/saved prices/);
 }finally{await service.close();}
});
