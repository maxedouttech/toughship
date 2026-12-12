async page=>{
 const counterNav = page.context().counterNavigation;
 const f=page.context().__stocktakeE05Fixture,result={actualFullApp:true,actualTls:true,memoryOnly:true,realStoreTouched:false,passed:0,failed:0,controlledPassed:0,checks:[],controlledChecks:[],errors:[],blocked:[],geometry:[]};page.context().__stocktakeE05Result=result;
 const ok=(value,label,controlled=false)=>{if(!value)throw Error(label);result.passed++;result.checks.push(label);if(controlled){result.controlledPassed++;result.controlledChecks.push(label);}};
 const browser=page.context().browser(),pages=[page];page.context().__stocktakeE05Contexts=[];
 const prepare=async(p,origin)=>{p.setDefaultTimeout(18000);p.on('pageerror',e=>result.errors.push(e.message));await p.context().route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===origin||u.protocol==='data:')return route.continue();result.blocked.push(u.origin);return route.abort();});await p.context().addInitScript(()=>{window.print=()=>{throw Error('No physical printing in stocktake QA');};});};
 const api=(p,path,payload,method=payload===undefined?'GET':'POST')=>p.evaluate(async({path,payload,method})=>{try{return {ok:true,body:await(await import('/connected.mjs')).api(path,payload,method)};}catch(e){return {ok:false,status:e.status,code:e.code,message:e.message};}},{path,payload,method});
 const must=async(p,path,payload,method)=>{const r=await api(p,path,payload,method);if(!r.ok)throw Error(path+': '+r.message);return r.body;};
 const refresh=p=>p.evaluate(async()=>await(await import('/connected.mjs')).refreshConnectedState({invalidateQuotes:false}));
 const sign=async(p,person)=>{await p.locator('#staff-entry-dialog').waitFor();await p.locator('#staff-entry-person').selectOption(person.id);await p.locator('#staff-entry-pin').fill(person.pin);await p.locator('#staff-entry-submit').click();await p.locator('#staff-entry-dialog').waitFor({state:'hidden'});};
 const idle=p=>p.waitForFunction(()=>document.querySelector('#stocktake-dialog')?.getAttribute('aria-busy')!=='true');
 const open=async p=>{await counterNav.open(p,'stocktake');await p.locator('#st-start').waitFor();await idle(p);};
 // Lock once while the test holds an old reply in flight. A read started
 // under the earlier employee may be discarded. Repeat only the read.
 const lock = async p => {
  const result = await api(p, '/api/staff/lock', {});
  if (!result.ok && result.code !== 'COUNTER_REPLY_SCOPE_CHANGED') throw Error(result.message);
  await p.waitForFunction(async () => {
   if ((await fetch('/api/staff/state').then(reply => reply.json())).current) return false;
   const {refreshConnectedState} = await import('/connected.mjs');
   try { await refreshConnectedState({invalidateQuotes: false}); }
   catch (error) { if (error.code === 'COUNTER_REPLY_SCOPE_CHANGED') return false; throw error; }
   const pin = document.getElementById('staff-entry-dialog');
   return pin?.open && pin.getAttribute('aria-busy') !== 'true';
  }, undefined, {polling: 100, timeout: 15000});
 };
 const unlock=async p=>{await must(p,'/api/unlock',{pin:f.ownerPin});await refresh(p);};
 const find=async(p,item)=>{await p.locator('#st-search').fill(item.barcode);await p.locator('#st-search').press('Enter');await p.locator('#st-selected-panel').waitFor();await idle(p);};
 const count=async(p,item,qty)=>{await find(p,item);await p.locator('#st-quantity').fill(String(qty));await p.locator('#st-save-count').click();await idle(p);await p.locator('#st-selected-panel').waitFor({state:'hidden'});};
 const own=async p=>(await must(p,'/api/stocktakes/list')).sessions;
 const continueCount=async(p,id)=>{await p.locator('#st-continue-'+id).click();await p.locator('#st-search').waitFor();await idle(p);};
 try{
  await prepare(page,f.nodes[0].origin);await page.setViewportSize({width:1366,height:900});await sign(page,f.people[0]);
  for(let i=1;i<3;i++){const context=await browser.newContext({viewport:{width:1366,height:900}});page.context().__stocktakeE05Contexts.push(context);const p=await context.newPage();pages.push(p);await prepare(p,f.nodes[i].origin);await p.goto(f.nodes[i].origin+'/');await sign(p,f.people[0]);}
  const [a,b,c]=pages;let releaseHeld,enteredHeld;const heldReady=new Promise(resolve=>enteredHeld=resolve),heldGate=new Promise(resolve=>releaseHeld=resolve);let holdFirst=true;await a.context().route('**/api/stocktakes/list*',async route=>{if(!holdFirst)return route.continue();holdFirst=false;const response=await route.fetch();enteredHeld();await heldGate;return route.fulfill({response});});await counterNav.open(a,'stocktake',{waitForReady:false});await heldReady;ok(await a.locator('#stocktake-dialog').getAttribute('aria-busy')==='true','Controlled old employee count list is held before its reply',true);await lock(a);await sign(a,f.people[1]);await open(a);ok(await a.locator('#st-start').isVisible()&&!await a.locator('#st-close').isDisabled(),'Replacement employee immediately opens a working count screen before the old reply settles',true);releaseHeld();await a.waitForTimeout(250);ok(await a.locator('#st-start').isVisible()&&!await a.locator('#st-close').isDisabled()&&(await own(a)).length===0,'Late old reply cannot clear the new view, change its busy state or expose the previous employee counts',true);await a.context().unroute('**/api/stocktakes/list*');await a.locator('#st-close').click();await lock(a);await sign(a,f.people[0]);await unlock(a);await unlock(b);await unlock(c);let catalog=await must(a,'/api/register/catalog?costs=1');const added=Array.from({length:27},(_,i)=>({id:crypto.randomUUID(),name:i<2?'Padded mailer · 6 × 10':'Synthetic cycle count '+String(i+4).padStart(2,'0'),barcode:'000E05B'+i,category:'products',unitPriceCents:100,trackStock:true,stockQuantity:40,reorderPoint:0,active:true}));catalog=await must(a,'/api/register/catalog',{requestId:crypto.randomUUID(),expectedRevision:catalog.revision,expectedCatalogFingerprint:catalog.fingerprint,items:[...catalog.items,...added],retailCategories:catalog.retailCategories});const items=catalog.items;ok(items.length===30,'Thirty real shared catalog products are available to the count');
  await open(a);ok(await a.locator('#st-start').isVisible()&&await a.locator('#st-owner-recovery').isVisible(),'Count entry has one clear start action and a separate owner recovery action');await a.locator('#st-start').click();await a.locator('#st-search').waitFor();await idle(a);const original=(await own(a))[0];
  {
   const field=a.locator('#st-search'),panel=a.locator('#st-selected-panel'),results=a.locator('#st-search-results');
   const [first,second]=added;
   const lookup=async query=>{
    await field.fill(query);
    await field.press('Enter');
    await idle(a);
   };
   const delay=async (path,action)=>{
    const started=Promise.withResolvers(),release=Promise.withResolvers();
    await a.route(path,async route=>{
     const response=await route.fetch();
     started.resolve();
     await release.promise;
     await route.fulfill({response});
    },{times:1});
    await field.fill(first.barcode);
    await field.press('Enter');
    try{
     await Promise.race([started.promise,a.waitForTimeout(6000).then(()=>{throw Error('Missing stocktake lookup '+path);})]);
     await action();
    }finally{release.resolve();}
    await idle(a);
   };
   await lookup('Padded mailer');
   const buttons=results.getByRole('button');
   ok(await buttons.count()===2 && (await a.locator('#st-find-'+first.id).innerText()).includes(first.barcode) &&
     (await a.locator('#st-find-'+second.id).innerText()).includes(second.barcode),
     'Barcodes distinguish two stock items with identical names before selecting either');
   await field.fill('next');
   ok(await buttons.count()===0,'Editing a search retires the earlier result buttons immediately');
   await delay('**/api/stocktakes/'+original.id+'/items?q='+first.barcode,()=>field.fill(second.barcode));
   ok(await panel.isHidden() && await field.inputValue()===second.barcode && await field.evaluate(n=>document.activeElement===n),
     'A delayed match cannot take focus or select an earlier barcode after typing changes',true);
   await delay('**/api/stocktakes/'+original.id+'/item/'+first.id,async()=>{
    await field.fill(second.barcode);
    await field.press('Enter');
   });
   ok(await panel.isVisible() && (await a.locator('#st-selected-code').innerText()).includes(second.barcode) &&
      await a.locator('#st-quantity').evaluate(n=>document.activeElement===n),
     'A second submitted scan while details load selects only the latest product',true);
   await lookup('No matching item here');
   ok(await panel.isHidden() && (await results.innerText()).includes('No matching stocked item'),
     'A missing barcode cannot leave the previous product ready for quantity entry');
   await lookup(first.barcode);
   await a.locator('#st-quantity').fill('14');
   await a.waitForFunction(()=>document.querySelector('#st-status').textContent.includes('Typed quantity saved'));
   await a.locator('#st-quantity').fill('');
   await lookup('No matching item here');
   ok(await panel.isHidden() && !(await must(a,'/api/stocktakes/'+original.id+'/review')).session.editor,
    'An erased quantity stays cleared after a failed match, including its saved draft');
  }
  await find(a,items[0]);ok((await own(a))[0].countedItems===0,'Scanning selects the product without assuming a physical quantity or updating inventory');await a.locator('#st-quantity').fill('35');await a.locator('#st-quantity').press('Enter');await idle(a);await a.locator('#st-selected-panel').waitFor({state:'hidden'});ok((await must(c,'/api/register/catalog')).items[0].stockQuantity===40,'Enter saves a physical count only; another register still has unchanged stock');
  {
   const counted=a.locator('#st-find-'+items[0].id);
   ok((await counted.innerText()).includes('Already counted') &&
      (await a.locator('#st-counted-list').innerText()).includes(items[0].barcode),
    'Search marks counted items and the counted list identifies each barcode');
   await counted.click();
   await idle(a);
   ok((await a.locator('#st-replacement').innerText()).includes('35 units') &&
      (await a.locator('#st-save-count').innerText()).includes('Replace count'),
    'A second selection explains exactly which physical total would be replaced');
   await a.screenshot({path:'output/playwright/stocktake-e05-recount.png',animations:'disabled'});
   await a.setViewportSize({width:375,height:760});
   ok(await a.locator('#stocktake-dialog').evaluate(n=>n.scrollWidth<=n.clientWidth+1),
    'The recount warning and actions fit the narrow counter view');
   await a.setViewportSize({width:1366,height:900});
   await a.locator('#st-search').fill('Padded mailer');
   await a.locator('#st-search').press('Enter');
   await idle(a);
   await a.screenshot({path:'output/playwright/stocktake-e05-matches.png',animations:'disabled'});
  }

  await find(a,items[1]);
  await a.locator('#st-quantity').fill('7');
  await a.locator('#st-review').click();
  await idle(a);
  await a.locator('#st-review-recount-'+items[0].id).click();
  await idle(a);
  ok(await a.locator('#st-quantity').inputValue()==='7' &&
    (await a.locator('#st-selected-name').innerText())===items[1].name &&
    (await a.locator('#st-status').innerText()).includes('Save the current count'),
    'Recounting the first item returns to the unfinished quantity for the second product');
  await a.locator('#st-close').click();
  await a.locator('#stocktake-dialog').waitFor({state:'hidden'});
  await open(a);
  await continueCount(a,original.id);
  const heldReview = await must(a,'/api/stocktakes/'+original.id+'/review');
  ok(await a.locator('#st-quantity').inputValue()==='7' &&
    heldReview.session.editor.itemId===items[1].id && !heldReview.canPost,
    'Reopening keeps the unfinished product and posting stays blocked until it is resolved');
  const eraseThenRecount=()=>a.evaluate(id=>{
    const quantity=document.querySelector('#st-quantity');
    quantity.value='';
    quantity.dispatchEvent(new Event('input',{bubbles:true}));
    document.getElementById('st-recount-'+id).click();
  },items[0].id);
  const delayedPath='**/api/stocktakes/'+original.id+'/item/'+items[0].id;
  let releaseItem,startedItem;
  const waiting=new Promise(resolve=>startedItem=resolve),release=new Promise(resolve=>releaseItem=resolve);
  await a.route(delayedPath,async route=>{
    const response=await route.fetch();
    startedItem();
    await release;
    await route.fulfill({response});
  },{times:1});
  await eraseThenRecount();
  await waiting;
  try{await a.locator('#st-quantity').fill('8');}finally{releaseItem();}
  await idle(a);
  ok(await a.locator('#st-quantity').inputValue()==='8'&&
    (await a.locator('#st-selected-name').innerText())===items[1].name,
    'Typing during a delayed recount lookup keeps the current product and new quantity',true);
  await eraseThenRecount();
  await idle(a);
  const switched=await must(a,'/api/stocktakes/'+original.id+'/review');
  ok((await a.locator('#st-selected-name').innerText())===items[0].name&&!switched.session.editor,
    'Erasing the quantity then immediately switching clears the old saved editor');
  await a.locator('#st-quantity').fill('35');
  await a.locator('#st-save-count').click();
  await idle(a);
  const recounted=await must(a,'/api/stocktakes/'+original.id+'/review');
  ok(await a.locator('#st-selected-panel').isHidden()&&recounted.rows.length===1&&
    recounted.rows[0].itemId===items[0].id&&recounted.rows[0].quantity===35,
    'The next recount saves without restoring the erased quantity on the other product');
  await find(a,items[1]);
  await a.locator('#st-quantity').fill('7');
  {
   const draftSaved=()=>a.waitForFunction(()=>document.querySelector('#st-status').textContent.includes('Typed quantity saved'));
   await draftSaved();
   const pendingClear=Promise.withResolvers(),releaseClear=Promise.withResolvers();
   await a.route('**/api/stocktakes/editor',async route=>{
    const response=await route.fetch();
    pendingClear.resolve(response.ok() && route.request().postDataJSON().editor===null);
    await releaseClear.promise;
    await route.fulfill({response});
   },{times:1});
   await a.locator('#st-clear-typed').click();
   try{
    const cleared=await Promise.race([pendingClear.promise,a.waitForTimeout(6000).then(()=>false)]);
    if(!cleared)throw Error('Expected a held Clear typed quantity reply');
    await a.locator('#st-quantity').fill('11');
   }finally{releaseClear.resolve();}
   await idle(a);
   ok(await a.locator('#st-selected-panel').isVisible() && await a.locator('#st-quantity').inputValue()==='11' &&
     (await a.locator('#st-selected-code').innerText()).includes(items[1].barcode),
     'A late clear response keeps newer typing with the same selected product',true);
   await draftSaved();
   const updated=await must(a,'/api/stocktakes/'+original.id+'/review');
   ok(updated.session.editor?.itemId===items[1].id && updated.session.editor.quantityText==='11' && !updated.canPost,
     'The newer quantity autosaves as a draft and still needs review before posting',true);
  }
  await a.locator('#st-clear-typed').click();
  await idle(a);
  for(const item of items.slice(1))await count(a,item,35);ok((await a.locator('#st-progress').innerText()).includes('30 products counted'),'Staff count thirty products through the same scan-and-quantity workspace');ok((await own(c)).find(s=>s.id===original.id).countedItems===30,'All three registers see the same acknowledged count progress for the original employee');
  await must(a,'/api/lock',{});await refresh(a);await a.locator('#st-review').click();await a.locator('#st-reviewed').waitFor();await idle(a);ok(await a.locator('#st-post').isDisabled()&&await a.locator('#st-owner-pin').isVisible(),'Review clearly requires fresh owner approval before stock can be posted');await a.locator('#st-owner-pin').fill(f.ownerPin);await a.locator('#st-owner-approve').click();await idle(a);ok(!await a.locator('#st-reviewed').isChecked()&&await a.locator('#st-post').isDisabled(),'Owner PIN approval never silently checks the stock-change confirmation');await a.locator('#st-reviewed').check();await a.locator('#st-post').click();await a.locator('#st-done').waitFor();await idle(a);const shared=await must(c,'/api/register/catalog');ok(shared.items.every(i=>i.stockQuantity===35),'One explicit posting updates the thirty counts throughout the shared store');ok((await own(b)).find(s=>s.id===original.id).status==='posted','The finished count result is shared as posted');
  await a.locator('#st-done').click();await a.locator('#st-start').waitFor();await idle(a);await a.locator('#st-blind').check();await a.locator('#st-start').click();await a.locator('#st-search').waitFor();await idle(a);const partial=(await own(a)).find(s=>s.status==='counting');await find(a,items[0]);ok(!(await a.locator('#st-selected-stock').innerText()).includes('35'),'Optional blind count hides the saved stock number');await a.locator('#st-quantity').fill('17');await a.waitForFunction(()=>document.querySelector('#st-status')?.textContent.includes('Typed quantity saved securely'));ok((await must(a,'/api/stocktakes/'+partial.id)).editor.quantityText==='17','Typed quantity is acknowledged privately before switching employees');await lock(a);ok(!await a.locator('#st-quantity').count()&&!(await a.locator('body').innerText()).includes('17 individual units'),'Lock immediately clears private count fields from the page');await sign(a,f.people[1]);await open(a);ok((await own(a)).length===0&&!await a.locator('#st-continue-'+partial.id).count(),'Replacement employee cannot list or resume the original employee’s count');await a.locator('#st-close').click();await lock(a);await sign(a,f.people[0]);await open(a);await continueCount(a,partial.id);ok(await a.locator('#st-quantity').inputValue()==='17','Fresh original employee sign-in restores the acknowledged typed quantity');
  await open(b);await continueCount(b,partial.id);ok(await b.locator('#st-quantity').inputValue()==='17','The original employee explicitly moves the same count to another register');await a.locator('#st-quantity').fill('18');await a.locator('#st-save-count').click();await idle(a);ok((await a.locator('#st-status').innerText()).includes('changed')&&(await must(c,'/api/stocktakes/'+partial.id)).rows.length===0,'An old register lease cannot overwrite the moved count');ok(await a.locator('#st-quantity').inputValue()==='18','A rejected stale save keeps the newer typed quantity visible');await a.locator('#st-close').click();await open(a);ok(await a.locator('#st-local-'+partial.id).isVisible(),'Latest unacknowledged typing remains explicitly recoverable for its original employee');await a.locator('#st-local-'+partial.id).click();await a.locator('#st-quantity').waitFor();await idle(a);ok(await a.locator('#st-quantity').inputValue()==='18','Continuing latest typing restores the rejected quantity for review');await a.locator('#st-clear-typed').click();await idle(a);ok((await must(a,'/api/stocktakes/'+partial.id)).editor===null,'Clear typed quantity also clears the protected partial editor and unblocks review');
  await count(a,items[0],33);await a.locator('#st-review').click();await a.locator('#st-reviewed').waitFor();await idle(a);const latest=await must(c,'/api/register/catalog?costs=1'),item=latest.items.find(i=>i.id===items[0].id);await must(c,'/api/register/inventory/items',{requestId:crypto.randomUUID(),expectedRevision:latest.revision,expectedCatalogFingerprint:latest.fingerprint,item:{...item,stockQuantity:34}});await unlock(a);await a.locator('#st-reviewed').check();await a.locator('#st-post').click();await idle(a);ok((await a.locator('#st-status').innerText()).includes('Recount')||(await a.locator('#st-status').innerText()).includes('recount'),'A concurrent stock change stops posting with a concrete recount message');ok((await must(c,'/api/register/catalog')).items.find(i=>i.id===item.id).stockQuantity===34,'Rejected count never overwrites another register’s stock');
  await a.locator('#st-open-latest').click();await idle(a);await a.locator('#st-review').click();await a.locator('#st-review-recount-'+item.id).waitFor();await idle(a);await a.locator('#st-review-recount-'+item.id).click();await a.locator('#st-quantity').waitFor();await idle(a);ok(await a.locator('#st-quantity').inputValue()==='','Recount asks for a fresh physical number instead of copying the old quantity');await a.locator('#st-quantity').fill('32');await a.locator('#st-save-count').click();await idle(a);await a.locator('#st-review').click();await a.locator('#st-reviewed').waitFor();await idle(a);
  let lost=true;await a.context().route('**/api/stocktakes/post',async route=>{if(lost){lost=false;const response=await route.fetch();ok(response.ok(),'Synthetic lost reply is dropped only after the server accepts the posting',true);return route.abort('connectionfailed');}return route.continue();});await a.locator('#st-reviewed').check();await a.locator('#st-post').click();await a.locator('#st-check-save').waitFor();await idle(a);ok((await must(c,'/api/register/catalog')).items.find(i=>i.id===item.id).stockQuantity===32,'Accepted posting survives a lost browser response',true);await a.locator('#st-check-save').click();await a.locator('#st-done').waitFor();await idle(a);ok((await a.locator('#st-status').innerText()).includes('not updated twice')&&(await must(c,'/api/register/catalog')).items.find(i=>i.id===item.id).stockQuantity===32,'Check original save recovers the saved receipt without a second stock adjustment',true);await a.context().unroute('**/api/stocktakes/post');
  await a.locator('#st-done').click();await idle(a);await lock(c);await sign(c,f.people[2]);await open(c);await c.locator('#st-start').click();await c.locator('#st-search').waitFor();await idle(c);await count(c,items[1],11);const abandoned=(await own(c)).find(s=>s.status==='counting');await c.locator('#st-close').click();await unlock(a);await must(a,'/api/staff/people',{requestId:crypto.randomUUID(),id:f.people[2].id,name:f.people[2].name,role:f.people[2].role,active:false});await a.locator('#st-owner-recovery').click();await a.locator('#st-handover-'+abandoned.id).waitFor();await idle(a);ok(!(await a.locator('#stocktake-dialog').innerText()).includes('11 individual units'),'Owner recovery shows unavailable-employee progress without exposing their counted rows');await a.locator('#st-target-'+abandoned.id).selectOption(f.people[0].id);await a.locator('#st-reason-'+abandoned.id).fill('Original employee is no longer active');let releaseHandover,enteredHandover;const handoverReady=new Promise(resolve=>enteredHandover=resolve),handoverGate=new Promise(resolve=>releaseHandover=resolve);await a.context().route('**/api/stocktakes/handover',async route=>{const response=await route.fetch();ok(response.ok(),'Controlled owner handover is accepted before its reply is held',true);enteredHandover();await handoverGate;return route.fulfill({response});});await a.locator('#st-handover-'+abandoned.id).click();await handoverReady;await lock(a);await sign(a,f.people[1]);await open(a);ok(await a.locator('#st-start').isVisible()&&!await a.locator('#st-close').isDisabled(),'Replacement employee opens their own count screen while old owner handover reply is held',true);releaseHandover();await a.waitForTimeout(250);ok(await a.locator('#st-start').isVisible()&&!await a.locator('#st-close').isDisabled()&&(await own(a)).length===0,'Late owner handover continuation cannot reset or replace the newer employee workspace',true);await a.context().unroute('**/api/stocktakes/handover');await a.locator('#st-close').click();await lock(a);await sign(a,f.people[0]);await unlock(a);await open(a);await continueCount(a,abandoned.id);ok((await must(a,'/api/stocktakes/'+abandoned.id)).rows[0].countedBy.staffId===f.people[2].id,'Explicit owner handover recovers a disabled employee’s count and preserves original counted-by evidence');await a.locator('#st-review').click();await a.locator('#st-discard').waitFor();await idle(a);a.once('dialog',d=>d.accept());await a.locator('#st-discard').click();await idle(a);ok((await must(a,'/api/stocktakes/'+abandoned.id)).status==='discarded'&&(await must(a,'/api/register/catalog')).items.find(i=>i.id===items[1].id).stockQuantity===35,'Reviewed discard keeps count history and leaves actual inventory unchanged');await a.locator('#st-owner-recovery').click();await a.getByText('No discarded temporary notes are old enough to remove.',{exact:true}).waitFor();await idle(a);ok(await a.locator('#st-cleanup').count()===0,'Owner cleanup clearly keeps recently discarded notes for seven days');for(const width of [1366,760,390]){await a.setViewportSize({width,height:900});const geometry=await a.locator('#stocktake-dialog').evaluate(n=>({width:innerWidth,scroll:n.scrollWidth,client:n.clientWidth,body:document.documentElement.scrollWidth,viewport:innerWidth}));result.geometry.push(geometry);ok(geometry.scroll<=geometry.client+1&&geometry.body<=geometry.viewport+1,'Count workspace has no horizontal clipping at '+width+'px');}await a.setViewportSize({width:1366,height:900});await a.screenshot({path:'output/playwright/stocktake-e05-counts.png'});ok(result.errors.length===0,'No uncaught browser errors in the complete three-register count workflow');
 }catch(error){result.failed++;result.error=error.stack;try{await page.screenshot({path:'output/playwright/stocktake-e05-failure.png'});}catch{}}
 result.finished=true;return result;
}
