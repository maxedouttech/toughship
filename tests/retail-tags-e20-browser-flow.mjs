async page=>{
 const f=page.context().__e20Fixture,checks=[],controlledChecks=[],errors=[],blocked=[];
 if(!f?.fakeNativeOnly||f.memoryOnly||[4173,4174,4175].includes(f.port))throw Error('Owned protected E20 fixture with fake native printing required');
 const ok=(value,label)=>{if(!value)throw Error(label);checks.push(label);},controlled=(value,label)=>{ok(value,label);controlledChecks.push(label);};
 const stats=()=>fetch(f.origin+'/api/e20/status').then(r=>r.json());page.setDefaultTimeout(30000);page.on('pageerror',error=>errors.push(error.message));
 const prepareContext=async context=>context.route('**/*',route=>{const u=new URL(route.request().url());if(f.nodes.some(row=>u.origin===row.origin)||['blob:','data:'].includes(u.protocol))return route.continue();blocked.push(u.origin);return route.abort();});
 await prepareContext(page.context());let secondContext;
 const helpers=target=>target.evaluate(async()=>{const c=await import('./connected.mjs');window.__e20api=(path,payload)=>c.api(path,payload,payload===undefined?'GET':'POST');});
 const sign=async(target,person)=>{await target.locator('#staff-entry-dialog').waitFor();await target.locator('#staff-entry-person').selectOption(person.id);await target.locator('#staff-entry-pin').fill(person.pin);await target.locator('#staff-entry-submit').click();await target.locator('#staff-entry-dialog').waitFor({state:'hidden'});};
 const unlock=async target=>target.evaluate(async pin=>{await __e20api('/api/unlock',{pin});await(await import('./connected.mjs')).refreshConnectedState({invalidateQuotes:false});},f.ownerPin);
 const idle=()=>page.waitForFunction(()=>document.getElementById('retail-tag-batches-dialog')?.getAttribute('aria-busy')!=='true');
 const open=async()=>{await page.evaluate(()=>document.dispatchEvent(new CustomEvent('shipsimple:retail-tag-batches-open')));await page.locator('#retail-tag-batches-dialog').waitFor();await idle();};
 try{
  await page.setViewportSize({width:1366,height:1000});await page.goto(f.origin+'/');await sign(page,f.people[0]);await helpers(page);await unlock(page);
  await page.evaluate(async()=>await(await import('./register-ui.mjs')).openInventory());await page.locator('#ri-batch-tags').waitFor();await page.locator('#ri-batch-tags').click();await page.locator('#rtb-product-search').waitFor();
  ok(!await page.locator('#retail-inventory-dialog').isVisible(),'Items & stock opens one clear batch-tag screen without stacked inventory windows');
  await idle();
  const search=page.locator('#rtb-product-search'),matches=page.locator('.rtb-matches button'),review=page.locator('#rtb-review');
  ok(await search.evaluate(node=>node===document.activeElement)&&await review.isDisabled(),
    'A new empty batch waits for a scan with the search field focused');
  await search.fill(f.items[0].barcode.slice(1));await search.press('Enter');
  ok(await matches.count()===1&&await matches.first().evaluate(node=>node===document.activeElement)&&await review.isDisabled(),
    'A shortened barcode requires an explicit choice even with one match');
  await page.keyboard.press('Escape');
  ok(await search.evaluate(node=>node===document.activeElement)&&!await matches.count(),
    'Escape dismisses suggestions without leaving the batch');
  await search.fill('SYNTHETIC Item');
  await search.press('ArrowDown');await page.keyboard.press('ArrowDown');
  ok(await matches.nth(1).evaluate(node=>node===document.activeElement)&&
     (await matches.nth(1).innerText()).includes(f.items[1].barcode),'Keyboard choices include the barcode for each item');
  await page.keyboard.press('Enter');
  await page.locator('.rtb-selected button').click();
  ok(await search.evaluate(node=>node===document.activeElement)&&await review.isDisabled(),'Removing a product returns focus to the scanner');
  await page.locator('#rtb-product-search').fill('CASE-E20');await page.locator('#rtb-product-search').press('Enter');
  ok(await page.locator('[data-item-id="'+f.items[0].id+'"]',).inputValue()==='1','Scanning a reviewed case code selects its product without multiplying the tag copies');
  const firstQuantity=page.locator('input[data-item-id="'+f.items[0].id+'"]');
  await firstQuantity.fill('101');
  ok(await review.isDisabled()&&await firstQuantity.getAttribute('aria-invalid')==='true'&&
      (await page.locator('#rtb-total').innerText()).includes('1 to 100'),'Invalid copies identify their row and prevent review');
  await firstQuantity.fill('2');
  await search.fill('SYNTHETIC Item');
  await page.screenshot({path:'output/playwright/retail-tags-e20-picking.png',animations:'disabled'});
  for(const item of f.items.slice(1)){await page.locator('#rtb-product-search').fill(item.barcode);await page.locator('#rtb-product-search').press('Enter');await page.locator('input[data-item-id="'+item.id+'"]').fill(String(item.copies));}
  ok((await page.locator('#rtb-total').innerText()).includes('6 tags · 3 products'),'Three product copy counts2/3/1 clearly total six tags');
  await page.locator('input[data-item-id="'+f.items[1].id+'"]').press('Enter');
  ok((await stats()).spools.length===0&&(await stats()).tags.batches.length===0,'Scanner Enter in a copy field cannot create or print a tag batch');
  await page.locator('#rtb-media').selectOption('3x2');await page.locator('#rtb-review').click();await page.getByRole('button',{name:'Print 6 tags',exact:true}).waitFor();await idle();
  let state=await stats(),first=state.tags.batches[0];
  ok(first.items.reduce((n,row)=>n+row.quantity,0)===6&&first.items[0].barcode===f.items[0].barcode&&state.spools.length===0,'Review saves immutable primary barcodes, prices and copies without spooling');
  ok((await page.locator('#rtb-body').innerText()).includes('$1.99')&&(await page.locator('#rtb-body').innerText()).includes('$2.99'),'Every saved selling price is displayed with a dollar sign and two decimals');
  await page.getByRole('button',{name:'Print 6 tags',exact:true}).click();
  ok((await stats()).spools.length===0&&(await page.locator('#rtb-status').innerText()).includes('loaded tag size'),'The loaded-stock and price review is required before a first print');
  await page.screenshot({path:'output/playwright/retail-tags-e20-review.png'});
  let releaseReply,acceptedReply,settledReply;const held=new Promise(r=>releaseReply=r),accepted=new Promise(r=>acceptedReply=r),settled=new Promise(r=>settledReply=r);
  await page.route('**/api/retail-tag-batches/batches/*/print',async route=>{const response=await route.fetch();acceptedReply(response.status());await held;try{await route.fulfill({response});}finally{settledReply();}});
  await page.locator('#rtb-loaded').check();await page.getByRole('button',{name:'Print 6 tags',exact:true}).click();
  controlled(await accepted===200,'A controlled print reply is held only after the original three fake Windows jobs finish');
  state=await stats();
  controlled(JSON.stringify(state.spools.map(row=>row.quantity))===JSON.stringify([2,3,1])&&state.tags.batches[0].commands[0].staff.staffId===f.people[0].id,'The held original requests six tags and records the employee who actually sent it');
  await page.evaluate(async()=>{await __e20api('/api/staff/sign-out',{});await(await import('./connected.mjs')).refreshConnectedState({invalidateQuotes:false});});await page.locator('#staff-entry-dialog').waitFor();
  controlled(await page.locator('#rtb-body').innerText()==='','An external-tab lock immediately removes the busy tag view before the PIN handover');
  await sign(page,f.people[1]);await open();await page.locator('#rtb-owner-pin').fill(f.ownerPin);await page.locator('#rtb-owner-pin').press('Enter');
  controlled(await page.locator('#rtb-owner-pin').isVisible(),'Scanner-shaped Enter in the owner PIN cannot unlock tag tools');
  await page.locator('#rtb-owner-unlock').click();await page.getByRole('button',{name:'Count good tags / reprint missing',exact:true}).waitFor();await idle();releaseReply();await settled;await page.unroute('**/api/retail-tag-batches/batches/*/print');await idle();
  controlled((await page.locator('.rtb-identity').innerText()).includes(f.people[1].name)&&(await stats()).spools.length===3,'The old accepted reply cannot repaint the replacement employee view or print another copy');
  await page.getByRole('button',{name:'Start another batch',exact:true}).click();await page.locator('#rtb-review').waitFor();await page.locator('#rtb-review').click();await page.getByRole('button',{name:'Print 6 tags',exact:true}).waitFor();await idle();
  state=await stats();const staleBatch=state.tags.batches[1];await page.evaluate(()=>__e20api('/api/e20/change-price',{}));await page.locator('#rtb-loaded').check();await page.getByRole('button',{name:'Print 6 tags',exact:true}).click();await idle();
  controlled((await stats()).spools.length===3&&(await stats()).tags.batches[1].commands.length===0,'A controlled price change during review blocks printing before a queue command is saved');
  await page.locator('#rtb-check-original').click();await page.getByRole('button',{name:'Refresh prices & review a new batch',exact:true}).waitFor();await page.getByRole('button',{name:'Refresh prices & review a new batch',exact:true}).click();await page.locator('#rtb-review').waitFor();await page.locator('#rtb-review').click();await page.getByRole('button',{name:'Print 6 tags',exact:true}).waitFor();await idle();
  state=await stats();const current=state.tags.batches[2];
  controlled(current.items[1].unitPriceCents===599&&state.tags.batches[1].fingerprint===staleBatch.fingerprint&&state.tags.batches[1].items[1].unitPriceCents===299,'Explicit refresh creates a current-price batch while keeping the original reviewed prices unchanged');
  await page.evaluate(()=>__e20api('/api/e20/lose-native',{}));await page.locator('#rtb-loaded').check();await page.getByRole('button',{name:'Print 6 tags',exact:true}).click();await page.getByRole('button',{name:'Count good tags / reprint missing',exact:true}).waitFor();await idle();
  state=await stats();
  controlled(state.spools.length===4&&state.tags.batches[2].attempts.length===1&&state.tags.batches[2].attempts[0].status==='unknown','An injected unknown fake spool result stops before any later product');
  await page.reload();await page.waitForFunction(()=>document.getElementById('station-new-shipment'));await helpers(page);await open();
  controlled((await stats()).spools.length===4&&(await page.locator('#rtb-body').innerText()).includes('Check the original print result'),'Reload opens the saved interrupted batch without retrying its original attempt');
  await page.getByRole('button',{name:'Count good tags / reprint missing',exact:true}).click();await page.locator('input[data-line-id="'+current.items[0].id+'"]').fill('1');
  controlled(await page.locator('input[data-line-id="'+current.items[1].id+'"]').inputValue()==='0','Products never attempted default to zero good tags without pretending a queued tag physically printed');
  await page.locator('#rtb-queue-checked').check();
  const firstGood=page.locator('input[data-line-id="'+current.items[0].id+'"]');
  await firstGood.fill('0');
  ok(!await page.locator('#rtb-queue-checked').isChecked(),'Changing the good tag count invalidates the previous queue and count review');
  await firstGood.fill('1');
  await page.locator('#rtb-queue-checked').check();await page.locator('#rtb-save-counts').click();await page.getByRole('button',{name:'Print remaining 5 tags',exact:true}).waitFor();await idle();
  controlled((await stats()).spools.length===4&&!await page.locator('#rtb-loaded').isChecked(),'Saving physical counts does not print and clears the loaded-stock approval for the remainder');
  await page.locator('#rtb-loaded').check();await page.getByRole('button',{name:'Print remaining 5 tags',exact:true}).click();await page.getByRole('button',{name:'Count good tags / reprint missing',exact:true}).waitFor();await idle();state=await stats();
  controlled(JSON.stringify(state.spools.map(row=>row.quantity))===JSON.stringify([2,3,1,2,1,3,1])&&state.tags.batches[2].attempts[0].status==='unknown','Explicit remainder sends1/3/1 copies and keeps the original unknown attempt instead of replaying the full batch');
  ok(state.tags.batches[0].attempts.every(row=>row.staff.staffId===f.people[0].id)&&state.tags.batches[2].attempts.every(row=>row.staff.staffId===f.people[1].id),'Each original and replacement attempt keeps the correct signed-in employee');
  ok(state.spools.every(row=>row.printerName==='SYNTHETIC E20 Zebra'&&row.operation.sourceKind==='utility'&&row.zpl.includes('^BC')&&row.zpl.includes('^PQ'+row.quantity)),'The fake queue receives the existing Code128 tag renderer and the exact per-product copy command');
  secondContext=await page.context().browser().newContext();await prepareContext(secondContext);const second=await secondContext.newPage();second.on('pageerror',error=>errors.push(error.message));await second.goto(f.nodes[1].origin+'/');await sign(second,f.people[1]);await helpers(second);await unlock(second);
  const cross=await second.evaluate(async id=>{try{const value=await __e20api('/api/retail-tag-batches/batches/'+id);const result=await __e20api('/api/retail-tag-batches/batches/'+id+'/print',{requestId:crypto.randomUUID(),expectedFingerprint:value.batch.fingerprint,type:'reprint',reviewId:value.batch.reviews.at(-1)?.id,confirmed:true,stockLoaded:true,printerChecked:true});return {unexpected:result};}catch(error){return {code:error.code};}},current.id);
  ok(cross.code==='TAG_ORIGINAL_REGISTER_REQUIRED'&&(await stats()).spools.length===7,'A second register can read shared history but cannot redirect the original tag attempt to its own printer');
  await page.getByRole('button',{name:'Count good tags / reprint missing',exact:true}).click();
  for(const line of current.items)await page.locator('input[data-line-id="'+line.id+'"]').fill(String(line.quantity));
  await page.locator('#rtb-queue-checked').check();await page.locator('#rtb-save-counts').click();await idle();
  await page.getByText('Print extra original copies',{exact:true}).click();
  const reprint=page.getByRole('button',{name:'Print all 6 original tags again',exact:true});await reprint.click();
  ok(await page.locator('#rtb-loaded').isVisible()&&(await stats()).spools.length===7,'Full original reprint remains reachable after all copies are reported good and still requires a fresh loaded-stock check');
  await page.locator('#rtb-loaded').check();await reprint.click();await page.getByRole('button',{name:'Count good tags / reprint missing',exact:true}).waitFor();await idle();
  ok((await stats()).spools.length===10&&JSON.stringify((await stats()).spools.slice(-3).map(row=>row.quantity))===JSON.stringify([2,3,1]),'An explicit reviewed full-original reprint sends exactly2/3/1 copies once without erasing earlier attempts');
  await page.getByRole('button',{name:'Saved batches',exact:true}).click();await page.locator('#rtb-history-search').fill(f.people[1].name);await page.getByRole('button',{name:'Find saved batches',exact:true}).click();await idle();
  ok((await page.locator('#rtb-body').innerText()).includes('2 saved batches'),'Saved-batch search finds original employee records without changing merchandise or queue history');
  await page.locator('#rtb-body').getByRole('button',{name:'Open original batch',exact:true}).first().click();await idle();
  await page.setViewportSize({width:550,height:850});await page.screenshot({path:'output/playwright/retail-tags-e20-narrow.png'});
  ok(await page.locator('#retail-tag-batches-dialog').evaluate(n=>n.scrollWidth<=n.clientWidth+1),'The saved batch fits a narrow counter screen without horizontal clipping');
  await page.setViewportSize({width:1366,height:1000});await page.screenshot({path:'output/playwright/retail-tags-e20-finished.png'});state=await stats();
  ok(state.privateEncrypted&&state.unrelatedPreserved,'Tag history is encrypted and leaves the unrelated sale, stock, private costs and store settings intact');
  ok(state.fakeNativeOnly&&state.physicalPrintersUsed===false&&state.external===0&&state.counters.purchases===0&&state.counters.prints===0,'Only the synthetic queue is used; no physical printer, carrier, account or outside service is touched');
  ok(!errors.length&&!blocked.length,'The full batch, price-change, staff-handover and original-recovery flow has no uncaught browser error or outside request');
  page.context().__e20Result={actualFullApp:true,passed:checks.length,controlledPassed:controlledChecks.length,failed:0,checks,controlledChecks,errors,blocked};
 }catch(error){page.context().__e20Result={actualFullApp:true,passed:checks.length,controlledPassed:controlledChecks.length,failed:1,error:error.stack,checks,controlledChecks,errors,blocked};await page.screenshot({path:'output/playwright/retail-tags-e20-failure.png'}).catch(()=>{});throw error;}
 finally{await secondContext?.close();}
 return page.context().__e20Result;
}
