async page=>{
 const context=page.context(),f=context.__findAnything232Fixture,r={actualFullApp:true,memoryOnly:true,realStoreTouched:false,passed:0,failed:0,checks:[],controlledChecks:[],errors:[],blocked:[],geometry:[]};context.__findAnything232Result=r;
 const ok=(v,s,controlled=false)=>{if(!v)throw Error(s);r.passed++;r.checks.push(s);if(controlled)r.controlledChecks.push(s);};
 page.on('pageerror',e=>r.errors.push(e.message));await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===f.origin||u.protocol==='data:')return route.continue();r.blocked.push(u.origin);return route.abort();});page.setDefaultTimeout(12000);
 const api=(path,payload)=>page.evaluate(async({path,payload})=>await(await import('/connected.mjs')).api(path,payload,payload===undefined?'GET':'POST'),{path,payload});
 const refresh=()=>page.evaluate(async()=>await(await import('/connected.mjs')).refreshConnectedState({invalidateQuotes:false}));
 const dialog=page.locator('#find-anything-dialog'),query=page.locator('#find-anything-query'),results=page.locator('#find-anything-results');
 const sign=async person=>{await page.locator('#staff-entry-person').selectOption(person.id);await page.locator('#staff-entry-pin').fill(person.pin);await page.locator('#staff-entry-submit').click();await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});};
 const open=async()=>{if(!await dialog.isVisible())await page.locator('#find-anything-open').click();await query.waitFor();};
 const search=async term=>{await open();await query.fill(term);await page.locator('#find-anything-submit').click();await page.waitForFunction(()=>document.getElementById('find-anything-results')?.getAttribute('aria-busy')==='false');};
 const closeChild=async id=>{const child=page.locator('#'+id);await child.waitFor();const heading=child.locator(':scope>.dialog-heading,:scope>header,:scope>.easy-dialog-heading').first();await heading.getByRole('button',{name:/^Close\b|Back to counter/i}).last().click();await child.waitFor({state:'hidden'});};
 try{
  await page.setViewportSize({width:1366,height:768});ok(await page.locator('#find-anything-open').isDisabled(),'Find anything is unavailable before the real employee PIN');
  const locked=await page.evaluate(()=>fetch('/api/register/sales?query=Synthetic').then(r=>r.status));ok(locked===401,'The existing search APIs still require an employee identity');
  await sign(f.people[0]);ok(await page.locator('#find-anything-open').isEnabled(),'The actual signed-in employee can use Find anything');await open();ok(await query.evaluate(n=>document.activeElement===n),'Opening Find anything focuses the scan or type field');
  const before=await api('/api/find-anything232/status');await query.fill('A');await page.waitForTimeout(550);ok(await results.locator('[data-find-id]').count()===0,'A short unfinished name does not list every store record');
  await search(f.receiptNumber);ok(await results.locator('[data-find-kind="receipt"][data-find-id="'+f.saleId+'"]').count()===1,'A receipt number finds the actual paid receipt');ok((await results.innerText()).includes('$6.46'),'Receipt matches show the saved money amount');
  await results.locator('[data-find-id="'+f.saleId+'"]').click();await page.locator('#register-dialog .register-receipt-header').waitFor();ok((await page.locator('#register-dialog').innerText()).includes(f.receiptNumber),'The receipt shortcut opens that exact saved receipt');await closeChild('register-dialog');ok(await dialog.isVisible(),'Closing the receipt returns to the same search');
  await search(f.trackingNumbers[1]);ok(await results.locator('[data-find-kind="shipment"][data-find-id="'+f.shipmentId+'"]').count()===1,'A second box tracking number finds its original multi-box shipment');await results.locator('[data-find-id="'+f.shipmentId+'"]').click();await page.locator('#checkout-dialog').waitFor();ok((await page.locator('#checkout-dialog').innerText()).includes(f.trackingNumbers[0]),'The shipment shortcut opens the saved two-box shipping record');await closeChild('checkout-dialog');
  await search('FIND-RETURN-TWO');ok(await results.locator('[data-find-kind="operation"][data-find-id="'+f.operationId+'"]').count()===1,'A return or drop-off second tracking number finds its original custody record');ok((await results.innerText()).includes('2 boxes'),'The return match retains its real multi-box count');await results.locator('[data-find-id="'+f.operationId+'"]').click();await page.locator('#operations-dialog').waitFor();ok((await page.locator('#operations-dialog').innerText()).includes('FIND-RETURN-TWO'),'Opening a drop-off shows its original second box');await closeChild('operations-dialog');
  await search('ROOMIER-QA-HOLD-1');ok(await results.locator('[data-find-kind="package"]').count()>0,'A held package can be found without knowing the Mailboxes menu');const picked=results.locator('[data-find-kind="package"]').first(),pickedTracking=await picked.locator('small').first().innerText();await picked.click();await page.locator('#ms-dialog').getByText(pickedTracking,{exact:true}).first().waitFor();ok((await page.locator('#ms-dialog').innerText()).includes(pickedTracking),'The held-package shortcut opens the selected package');await closeChild('ms-dialog');
  await search('001');ok(await results.locator('[data-find-kind="mailbox"][data-find-id="'+f.mailboxId+'"]').count()===1,'A mailbox number finds the current saved mailbox');await results.locator('[data-find-id="'+f.mailboxId+'"]').click();await page.locator('#ms-dialog').getByText(/Mailbox 001/).first().waitFor();ok((await page.locator('#ms-dialog').innerText()).includes('Mailbox 001'),'A rented mailbox opens the actual rental');await closeChild('ms-dialog');
  await search('024');await results.locator('[data-find-id="'+f.availableMailboxId+'"]').click();await page.locator('#ms-dialog').getByText(/Mailbox 024/).first().waitFor();ok((await page.locator('#ms-dialog').innerText()).includes('024'),'An available mailbox opens its saved card without starting a rental');await closeChild('ms-dialog');
  await search('2095550142');ok(await results.locator('[data-find-kind="customer"][data-find-id="'+f.customerId+'"]').count()===1,'A phone number finds a consented customer account');await results.locator('[data-find-id="'+f.customerId+'"]').click();await page.locator('#ca-dialog').getByRole('heading',{name:'Synthetic Find Customer',exact:true}).waitFor();ok((await page.locator('#ca-dialog').innerText()).includes('Synthetic Find Customer'),'The customer shortcut opens that customer rather than a new form');await closeChild('ca-dialog');
  await search('Synthetic Find Recipient');ok(await results.locator('[data-find-kind="recipient"][data-find-id="'+f.recipientId+'"]').count()===1,'The single search also finds saved shipping recipients');await results.locator('[data-find-id="'+f.recipientId+'"]').click();await results.getByRole('heading',{name:'Synthetic Find Recipient',exact:true}).waitFor();ok((await results.innerText()).includes('88 Synthetic Recipient Court'),'A saved recipient can be read without changing the current shipment');await results.getByRole('button',{name:'Back to results'}).click();ok(await results.locator('[data-find-id="'+f.recipientId+'"]').count()===1,'Back to results restores the original matches');await results.locator('[data-find-id="'+f.recipientId+'"]').click();await results.getByRole('heading',{name:'Synthetic Find Recipient',exact:true}).waitFor();await page.evaluate(()=>document.dispatchEvent(new CustomEvent('shipsimple:shared-update',{detail:{domains:['all']}})));ok(await query.inputValue()==='Synthetic Find Recipient'&&await results.locator('[data-find-id]').count()===0,'A shared-record update clears recipient details but retains the search text',true);await page.locator('#find-anything-submit').click();await page.waitForFunction(()=>document.getElementById('find-anything-results').getAttribute('aria-busy')==='false');ok(await results.locator('[data-find-id="'+f.recipientId+'"]').count()===1,'Find works again after a shared update interrupted the recipient detail view',true);
  await search('NO-SYNTHETIC-MATCH-232');ok((await page.locator('#find-anything-status').innerText()).includes('No matching records'),'A no-match search gives a clear correction path');
  const savedRecipient = results.locator('[data-find-kind="recipient"][data-find-id="'+f.recipientId+'"]');
  const contactRoute = '**/api/counter/contacts/'+f.recipientId;
  const lookup = Promise.withResolvers(), releaseContact = Promise.withResolvers();
  await page.route(contactRoute,async route=>{
    const response=await route.fetch();
    lookup.resolve();
    await releaseContact.promise;
    await route.fulfill({response});
  },{times:1});
  try {
    await search('Synthetic Find Recipient');
    await savedRecipient.click();
    await Promise.race([lookup.promise,page.waitForTimeout(6000).then(()=>{throw Error('Recipient lookup was not requested');})]);
    await page.evaluate(()=>document.dispatchEvent(new CustomEvent('shipsimple:shared-update',{detail:{domains:['counter']}})));
    const late=page.waitForResponse(response=>response.url().endsWith('/api/counter/contacts/'+f.recipientId));
    releaseContact.resolve();
    await (await late).finished();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    ok(!await results.getByRole('heading',{name:'Synthetic Find Recipient',exact:true}).count() &&
      (await page.locator('#find-anything-status').innerText()).includes('Store records changed'),
      'A late recipient reply cannot restore details after a shared update',true);
  } finally { releaseContact.resolve(); }
  await search('Synthetic Find Recipient');
  await savedRecipient.click();
  await results.getByRole('button',{name:'Back to results'}).click();
  ok(await savedRecipient.evaluate(n=>n===document.activeElement),'Back to results returns focus to the same saved recipient');
  await search('Synthetic');
  await dialog.evaluate(n=>n.scrollTop=0);
  const type=page.locator('#find-anything-type');
  const status=page.locator('#find-anything-status');
  const all=await results.locator('[data-find-id]:visible').count();
  ok(await type.isVisible() && all>8 && (await type.locator('option').count())>=4,'A broad search offers record types with result counts');
  await type.selectOption('packages');
  const shown=results.locator('[data-find-id]:visible');
  ok(await shown.count()===8 && !await savedRecipient.isVisible(),'The record type filter isolates held packages');
  await query.focus();
  await page.keyboard.press('ArrowDown');
  ok(await shown.first().evaluate(n=>document.activeElement===n),'Arrow Down moves from the search field to the first visible match');
  await page.keyboard.press('ArrowDown');
  ok(await shown.nth(1).evaluate(n=>document.activeElement===n),'The next arrow focuses the next visible match');
  await page.screenshot({path:'output/playwright/lookup-packages.png',animations:'disabled'});
  await type.selectOption('');
  ok(await shown.count()===all,'All record types restores every group without another search');

  let recipientReads=0;
  const listens=req=>{if(new URL(req.url()).pathname==='/api/counter/suggest')recipientReads++;};
  page.on('request',listens);
  await page.route('**/api/customer-accounts?query=*',route=>route.fulfill({status:503,json:{error:'Temporarily unavailable'}}),{times:1});
  await search('Synthetic');
  const retry=page.locator('#find-anything-retry');
  const retained=await savedRecipient.elementHandle();
  ok(await retry.isVisible() && (await status.innerText()).includes('Some record types'),'A partial failure leaves other records available',true);
  await page.screenshot({path:'output/playwright/lookup-retry.png',animations:'disabled'});
  await retry.click();
  await results.locator('[data-find-id="'+f.customerId+'"]').waitFor();
  ok(recipientReads===1 && await retained.evaluate(n=>n.isConnected) && !await retry.isVisible(),
    'Retry reads the unavailable source alone and keeps existing matches intact',true);
  page.off('request',listens);

  await type.selectOption('recipients');
  await query.fill('Synthetic Find Recipient');
  ok(await type.isHidden() && !await shown.count(),'Editing resets the type filter and removes the previous matches');
  await query.press('Enter');
  await savedRecipient.waitFor();
  await savedRecipient.click();
  await results.getByRole('button',{name:'Back to results'}).waitFor();
  await page.screenshot({path:'output/playwright/lookup-recipient.png',animations:'disabled'});
  await query.fill('');
  for(const [text,id] of [[f.trackingNumbers[1],f.shipmentId],['FIND-RETURN-TWO',f.operationId]]) {
    await query.pressSequentially(text);
    await query.press('Enter');
    await results.locator('[data-find-id="'+id+'"]').waitFor();
    ok(await query.inputValue()===text && await query.evaluate(n=>n===document.activeElement &&
      n.selectionStart===0 && n.selectionEnd===n.value.length),'The next barcode replaces the previous scan and finds '+text);
  }
  for(const[width,height,theme,large]of [[1366,768,'light',false],[1180,768,'dark',false],[1920,1080,'light',false],[620,900,'dark',true],[320,900,'dark',true]]){
   await page.setViewportSize({width,height});await page.evaluate(({theme,large})=>{document.documentElement.dataset.counterTheme=theme;document.documentElement.dataset.counterLarge=String(large);},{theme,large});await search('Synthetic');const g=await dialog.evaluate(n=>{const b=n.getBoundingClientRect(),q=document.getElementById('find-anything-query').getBoundingClientRect(),close=document.getElementById('find-anything-close').getBoundingClientRect();n.scrollTop=n.scrollHeight;const scrolled=document.getElementById('find-anything-close').getBoundingClientRect();return {width:innerWidth,left:b.left,right:b.right,overflow:n.scrollWidth>n.clientWidth+1,inputWidth:q.width,closeHeight:close.height,closeVisible:scrolled.top>=0&&scrolled.bottom<=innerHeight};});r.geometry.push({width,height,theme,large,...g});ok(g.left>=0&&g.right<=width+1&&!g.overflow,'Find results fit '+width+'px '+theme+(large?' large text':''));ok(g.closeVisible&&g.closeHeight>=44,'Find Close stays reachable after scrolling at '+width+'px');ok(g.inputWidth>=180,'Find scan entry stays usable at '+width+'px');await dialog.evaluate(n=>n.scrollTop=0);await page.screenshot({path:'output/playwright/find-anything232-'+width+'-'+theme+'.png'});
  }
  await page.setViewportSize({width:1366,height:768});await page.evaluate(()=>{document.documentElement.dataset.counterTheme='light';document.documentElement.dataset.counterLarge='false';});
  await search('Synthetic');await page.evaluate(async()=>{document.body.dataset.hubOffline='true';await new Promise(resolve=>queueMicrotask(resolve));});ok(!await dialog.isVisible()&&await query.inputValue()===''&&await results.locator('[data-find-id]').count()===0,'A store-connection failure immediately clears and closes Find without waiting for a state event',true);await page.evaluate(()=>document.body.dataset.hubOffline='false');await refresh();await open();ok(await query.inputValue()==='','Reconnecting starts with a clean search',true);let fail=true;await page.route('**/api/customer-accounts?query=*',async route=>{if(fail)return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{message:'Synthetic group unavailable'}})});return route.continue();});await search('Synthetic');ok(await results.locator('[data-find-kind="shipment"]').count()>0&&(await page.locator('#find-anything-status').innerText()).includes('Some record types'),'One failed source keeps other actual results usable and explains retry',true);fail=false;await page.unroute('**/api/customer-accounts?query=*');await page.locator('#find-anything-submit').click();await page.waitForFunction(()=>document.getElementById('find-anything-results').getAttribute('aria-busy')==='false');ok(await results.locator('[data-find-kind="customer"]').count()>0,'A failed source can be retried using the same search');
  let held=false,release;const gate=new Promise(resolve=>release=resolve);await page.route('**/api/customer-accounts?query=*',async route=>{const response=await route.fetch();held=true;await gate;await route.fulfill({response});});await query.fill('Synthetic');await page.locator('#find-anything-submit').click();await page.waitForTimeout(400);if(!held)throw Error('Expected actual held response');await api('/api/staff/lock',{});await refresh();await page.locator('#staff-entry-dialog').waitFor();ok(!await dialog.isVisible()&&await query.inputValue()===''&&await results.locator('[data-find-id]').count()===0,'Lock clears the search, closes it and removes all previous result details',true);release();await page.waitForTimeout(250);await page.unroute('**/api/customer-accounts?query=*');await sign(f.people[1]);await open();ok(await query.inputValue()===''&&await results.locator('[data-find-id]').count()===0,'The next employee starts with no previous employee search or stale response',true);
  await search('FIND-RETURN-TWO');const operationNow=(await api('/api/operations/search',{query:f.operationId,includeClosed:true})).records[0];ok(JSON.stringify(operationNow)===JSON.stringify(f.operationInitial),'Searching and opening a two-box drop-off does not change its custody record');
  await page.locator('#find-anything-close').click();
  if(!await page.locator('#settings-button').isVisible())await page.locator('#fast-more-summary').click();
  await page.locator('#settings-button').click();
  await page.locator('#unlock-pin').fill(f.ownerPin);
  await page.getByRole('button',{name:'Unlock settings',exact:true}).click();
  await page.locator('#settings-search').fill('Check store setup');
  await page.locator('#settings-task-store-check').click();
  await page.locator('#readiness-store-trial').click();
  const trial=page.locator('#store-trial-dialog');
  await trial.waitFor();
  ok(await trial.locator('.store-trial-card').count()===8,'Store setup offers the eight-step human-led store trial');
  ok((await trial.innerText()).includes('Opening a step does not mark it completed'),'The guide does not imply unperformed device or live-account verification');
  const card=await trial.locator('.store-trial-card').filter({hasText:'Check the card reader'}).innerText();
  ok(card.includes('Square Terminal')&&card.includes('Stripe Terminal')&&card.includes('physical reader'),
    'The card guide identifies both terminal choices and still requires a physical reader check');
  await page.locator('[data-trial-action=devices]').click();
  await page.locator('#device-check-dialog').waitFor();
  const back=page.locator('#dc-close').filter({hasText:'Back to checklist'});
  await back.click();
  ok(await trial.isVisible()&&(await api('/api/session')).manager.unlocked,'Equipment checks opened from the guide return directly to the owner checklist');
  await api('/api/find-anything232/expire-owner',{});
  await refresh();
  ok(!await trial.isVisible(),'Owner expiry closes the store trial and its print action',true);
  const final=await api('/api/find-anything232/status');ok(JSON.stringify(before.original)===JSON.stringify(final.preserved),'Find and trial navigation preserve the unpaid cart, receipts, stock, mailboxes, customers and shipments');ok(!final.counters.purchases&&!final.counters.prints&&!final.counters.testPrints&&!final.smtpSend&&final.external===0,'Find and the trial guide make no carrier purchase, print or external call');ok(r.errors.length===0&&r.blocked.length===0,'Find and trial workflows have no uncaught browser errors or outside requests');
 }catch(error){r.failed++;r.error=error.stack;await page.screenshot({path:'output/playwright/find-anything232-failure.png'});}return r;
}
