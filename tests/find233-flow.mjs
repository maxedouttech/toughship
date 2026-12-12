async page=>{
 const counterNav = page.context().counterNavigation;
 const first=page.context(),f=first.__find233Fixture,browser=first.browser(),extra=[],pages=[page],r={actualFullApp:true,actualTls:true,separateBrowserContexts:true,memoryOnly:true,realStoreTouched:false,passed:0,failed:0,checks:[],controlledChecks:[],errors:[],blocked:[],geometry:[]};first.__find233Result=r;
 const ok=(value,label,controlled=false)=>{if(!value)throw Error(label);r.passed++;r.checks.push(label);if(controlled)r.controlledChecks.push(label);};
 const api=(p,path,payload)=>p.evaluate(async({path,payload})=>await(await import('/connected.mjs')).api(path,payload,payload===undefined?'GET':'POST'),{path,payload});
 const refresh=p=>p.evaluate(async()=>await(await import('/connected.mjs')).refreshConnectedState({invalidateQuotes:false}));
 const sign=async(p,person)=>{await p.locator('#staff-entry-person').selectOption(person.id);await p.locator('#staff-entry-pin').fill(person.pin);await p.locator('#staff-entry-submit').click();await p.locator('#staff-entry-dialog').waitFor({state:'hidden'});};
 const open=async p=>{if(!await p.locator('#find-anything-dialog').isVisible())await p.locator('#find-anything-open').click();await p.locator('#find-anything-query').waitFor();};
 const search=async(p,term)=>{await open(p);await p.locator('#find-anything-query').fill(term);await p.locator('#find-anything-submit').click();await p.waitForFunction(()=>document.getElementById('find-anything-results')?.getAttribute('aria-busy')==='false');};
 const row=(p,id)=>p.locator('#find-anything-results [data-find-id="'+id+'"]');
 const closeFind=async p=>{await p.locator('#find-anything-close').click();await p.locator('#find-anything-dialog').waitFor({state:'hidden'});};
 const closeChild=async(p,id)=>{const selector={register:'#register-dialog > .dialog-heading .close-button',mail:'#ms-close',customer:'#ca-close',operation:'#operations-dialog .ops-close'}[id];await p.locator(selector).click();};
 const idle=p=>p.waitForFunction(()=>document.getElementById('register-dialog')?.getAttribute('aria-busy')!=='true');
 try{
  for(let i=0;i<3;i++){
   if(i){const context=await browser.newContext({viewport:{width:1366,height:768}});extra.push(context);pages.push(await context.newPage());}
   const p=pages[i];p.setDefaultTimeout(14000);p.on('pageerror',e=>r.errors.push({station:i,message:e.message}));
   await p.context().route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===f.nodes[i].origin||u.protocol==='data:')return route.continue();r.blocked.push({station:i,origin:u.origin});return route.abort();});
   if(i)await p.goto(f.nodes[i].origin+'/');else await p.setViewportSize({width:1366,height:768});
   await p.locator('#staff-entry-dialog').waitFor();ok(await p.locator('#find-anything-open').isDisabled(),'Register '+(i+1)+' cannot search protected records before its own PIN');
   await sign(p,f.people[i]);
   const session=await api(p,'/api/session');ok(session.station.id===f.nodes[i].stationId&&session.staff.current.id===f.people[i].id,'Register '+(i+1)+' has its own actual paired station and employee session');
   ok(/^[a-f0-9]{64}$/.test(session.staff.current.signInKey||''),'Register '+(i+1)+' has a nonsecret sign-in binding for late replies');
   await search(p,f.receiptNumber);ok(await row(p,f.saleId).count()===1,'Register '+(i+1)+' finds the shared paid receipt over its ordinary local app');
   ok((await row(p,f.saleId).innerText()).includes('$6.46'),'Register '+(i+1)+' shows the saved receipt money amount');
   ok((await p.locator('#find-anything-current-employee').innerText()).includes(f.people[i].name),'Find keeps the employee name visible at Register '+(i+1));
   await row(p,f.saleId).click();await p.locator('#register-dialog .register-receipt-header').waitFor();ok((await p.locator('#register-dialog').innerText()).includes(f.receiptNumber),'Register '+(i+1)+' opens the exact original receipt');await closeChild(p,'register');
   ok(await p.locator('#find-anything-query').inputValue()===f.receiptNumber,'Closing the receipt preserves the Find query at Register '+(i+1));
   await search(p,'FIND233-RETURN-TWO');ok(await row(p,f.operationId).count()===1&&(await row(p,f.operationId).innerText()).includes('2 boxes'),'Register '+(i+1)+' finds the second box and correct count in the shared return');
   await row(p,f.operationId).click();
   const boxes=p.locator('#operations-dialog .ops-record-tracking li');
   await boxes.nth(1).waitFor();
   const tracking=await boxes.evaluateAll(items=>items.map(item=>[item.querySelector('span').textContent,item.querySelector('.ops-tracking').textContent]));
   ok(JSON.stringify(tracking)===JSON.stringify([['Box 1','FIND233-RETURN-ONE'],['Box 2','FIND233-RETURN-TWO']]),'Register '+(i+1)+' opens both saved return boxes in order');
   await closeChild(p,'operation');
   await search(p,'2095550142');await row(p,f.customerId).click();await p.locator('#ca-dialog').getByRole('heading',{name:'Synthetic Find Customer',exact:true}).waitFor();ok((await p.locator('#ca-dialog').innerText()).includes('find233@example.test'),'Register '+(i+1)+' opens the original consented customer');await closeChild(p,'customer');
   await search(p,'Synthetic Find Recipient');await row(p,f.recipientId).click();await p.locator('#find-anything-results').getByRole('heading',{name:'Synthetic Find Recipient',exact:true}).waitFor();ok((await p.locator('#find-anything-results').innerText()).includes('88 Synthetic Recipient Court'),'Register '+(i+1)+' reads the saved recipient without changing a shipment');await p.getByRole('button',{name:'Back to results',exact:true}).click();
   await search(p,'FIND233-HELD-BOX');await row(p,f.heldId).click();await p.locator('#ms-dialog').getByText('FIND233-HELD-BOX',{exact:true}).first().waitFor();ok((await p.locator('#ms-dialog').innerText()).includes('Shelf 233'),'Register '+(i+1)+' opens the held package and saved shelf');await closeChild(p,'mail');
   await search(p,'233');await row(p,f.mailboxId).click();await p.locator('#ms-dialog').getByRole('heading',{name:/Mailbox 233/}).first().waitFor();ok((await p.locator('#ms-dialog').innerText()).includes('Synthetic Rental Customer'),'Register '+(i+1)+' opens the current mailbox rental');await closeChild(p,'mail');
   await search(p,'234');await row(p,f.availableMailboxId).click();await p.locator('#ms-dialog').getByText(/Mailbox 234/).first().waitFor();ok(await p.locator('#ms-lease-customer-name').count()===0,'Opening an empty mailbox does not start or charge a new rental at Register '+(i+1));await closeChild(p,'mail');
   await search(p,'NO-SHARED-MATCH-233');ok((await p.locator('#find-anything-status').innerText()).includes('No matching records'),'Register '+(i+1)+' gives a clear no-match recovery');await closeFind(p);
  }
  const [a,b,c]=pages;ok(new Set(pages.map(p=>p.context())).size===3,'All three registers use separate browser contexts and cookies');
  // A real shared-record update travels through TLS and the app's shared-update watcher.
  await search(b,'Synthetic Find Recipient');await row(b,f.recipientId).click();await b.locator('#find-anything-results').getByRole('heading',{name:'Synthetic Find Recipient',exact:true}).waitFor();
  await c.locator('#staff-switch').click();await c.locator('#staff-entry-dialog').waitFor();await sign(c,f.people[0]);await b.waitForTimeout(3600);
  ok(await b.locator('#find-anything-query').inputValue()==='Synthetic Find Recipient'&&await b.locator('#find-anything-results').getByRole('heading',{name:'Synthetic Find Recipient',exact:true}).count()===1,'An employee switching at another register does not erase this register Find details');
  const fresh=(await api(a,'/api/customer-accounts/customers',{requestId:crypto.randomUUID(),staff:f.people[0].name,name:'Synthetic Fresh Shared Find233',phone:'2095550233',consentConfirmed:true})).customer;
  await b.waitForFunction(()=>document.getElementById('find-anything-status').textContent.includes('Store records changed'),{},{timeout:16000});
  ok(await b.locator('#find-anything-query').inputValue()==='Synthetic Find Recipient'&&await b.locator('#find-anything-results').getByRole('heading',{name:'Synthetic Find Recipient',exact:true}).count()===0,'An actual peer update clears outdated recipient details while keeping the typed query');
  await search(b,'Synthetic Fresh Shared Find233');ok(await row(b,fresh.id).count()===1,'Find retries successfully and sees the customer just saved at another register');
  const stableMatch=await row(b,fresh.id).elementHandle();await api(a,'/api/customer-accounts/customers',{requestId:crypto.randomUUID(),id:fresh.id,expectedRevision:fresh.revision,staff:f.people[0].name,name:fresh.name,company:'Updated at Register 1',phone:'2095550233',consentConfirmed:true});
  await b.waitForFunction(()=>document.getElementById('find-anything-status').textContent.includes('Store records changed'),{},{timeout:16000});
  ok(await stableMatch.evaluate(node=>node.isConnected)&&await row(b,fresh.id).count()===1,'A real shared update keeps existing result buttons stable and clickable');
  await row(b,fresh.id).click();await b.locator('#ca-dialog').getByText('Updated at Register 1',{exact:true}).waitFor();ok(true,'Opening a retained search match loads the latest canonical customer details');await closeChild(b,'customer');await closeFind(b);
  await search(c,'2095550233');ok(await row(c,fresh.id).count()===1,'The third register sees the same new customer without a separate local copy');await closeFind(c);
  // One failed source is deliberately intercepted; all other calls remain the actual APIs.
  let fail=true;await b.route('**/api/customer-accounts?query=*',route=>fail?route.fulfill({status:503,contentType:'application/json',body:'{"error":{"message":"Synthetic single-source failure"}}'}):route.continue());
  await search(b,'Synthetic');ok(await b.locator('#find-anything-results [data-find-kind="recipient"]').count()>0&&(await b.locator('#find-anything-status').innerText()).includes('Some record types'),'One unavailable source leaves working search results usable',true);
  fail=false;await b.unroute('**/api/customer-accounts?query=*');await search(b,'2095550142');ok(await row(b,f.customerId).count()===1,'Retry recovers the failed source without closing Find');await closeFind(b);
  // Controlled auth boundary: same-person reauthentication without an intermediate lock event.
  let sameHeld=false,sameRelease;const sameGate=new Promise(resolve=>sameRelease=resolve),beforeBinding=(await api(b,'/api/session')).staff.current.signInKey;
  await b.route('**/api/customer-accounts?query=*',async route=>{const response=await route.fetch();sameHeld=true;await sameGate;await route.fulfill({response});});
  await open(b);await b.locator('#find-anything-query').fill('Synthetic');await b.locator('#find-anything-submit').click();for(let i=0;i<50&&!sameHeld;i++)await b.waitForTimeout(50);if(!sameHeld)throw Error('Expected same-person held response');
  await api(b,'/api/staff/sign-in',{staffId:f.people[1].id,pin:f.people[1].pin});await refresh(b);
  ok((await api(b,'/api/session')).staff.current.signInKey!==beforeBinding&&await b.locator('#find-anything-query').inputValue()===''&&await b.locator('#find-anything-results [data-find-id]').count()===0,'Same-person reauthentication clears old matches using the new sign-in binding',true);
  sameRelease();await b.waitForTimeout(250);await b.unroute('**/api/customer-accounts?query=*');ok(await b.locator('#find-anything-results [data-find-id]').count()===0,'A same-person old-session reply cannot repopulate Find',true);await closeFind(b);
  // Hold the genuine source reply while using the actual Switch employee button.
  let held=false,release;const gate=new Promise(resolve=>release=resolve);await c.route('**/api/customer-accounts?query=*',async route=>{const response=await route.fetch();held=true;await gate;await route.fulfill({response});});
  await open(c);await c.locator('#find-anything-query').fill('Synthetic');await c.locator('#find-anything-submit').click();await c.waitForFunction(()=>document.getElementById('find-anything-results').getAttribute('aria-busy')==='true');
  for(let i=0;i<50&&!held;i++)await c.waitForTimeout(50);if(!held)throw Error('Expected a held actual search reply');
  await row(c,f.recipientId).waitFor();ok(await c.locator('#find-anything-results').getAttribute('aria-busy')==='true','Available real matches can be used before a delayed source finishes',true);
  await row(c,f.recipientId).click();await c.locator('#find-anything-results').getByRole('heading',{name:'Synthetic Find Recipient',exact:true}).waitFor();ok((await c.locator('#find-anything-results').innerText()).includes('88 Synthetic Recipient Court'),'A saved recipient opens immediately while a different source is still pending',true);
  await c.locator('#find-anything-switch-employee').click();await c.locator('#staff-entry-dialog').waitFor();ok(!await c.locator('#find-anything-dialog').isVisible()&&await c.locator('#find-anything-query').inputValue()===''&&await c.locator('#find-anything-results [data-find-id]').count()===0,'Switch employee clears and closes Find while an actual source reply is delayed',true);
  await sign(c,f.people[0]);release();await c.waitForTimeout(300);await c.unroute('**/api/customer-accounts?query=*');await open(c);ok(await c.locator('#find-anything-query').inputValue()===''&&await c.locator('#find-anything-results [data-find-id]').count()===0,'The next employee cannot receive the previous employee delayed matches',true);await search(c,'2095550142');ok(await row(c,f.customerId).count()===1,'The new employee can immediately run their own search');await closeFind(c);
  // Move a real unfinished retail sale through all three app contexts.
  await counterNav.open(a,'register');await a.locator('#register-search').fill(f.items[0].barcode);await a.locator('#register-search').press('Enter');await idle(a);
  await a.locator('#register-cash-received').fill('20.00');const cartId=await a.evaluate(async()=>await(await import('/register-ui.mjs')).getActiveRegisterCartId());
  ok(!!cartId&&(await api(a,'/api/register/carts/'+cartId)).lines.length===1,'The unfinished sale exists before receipt lookup and employee switching');
  await a.locator('#register-dialog > .dialog-heading .close-button').click();await search(a,f.receiptNumber);await row(a,f.saleId).click();await a.locator('#register-dialog .register-receipt-header').waitFor();await a.locator('#register-back-to-sale').click();await a.locator('#register-search').waitFor();
  ok(await a.evaluate(async()=>await(await import('/register-ui.mjs')).getActiveRegisterCartId())===cartId,'Opening a Find receipt returns to the exact unfinished sale');
  ok(await a.locator('#register-cash-received').inputValue()==='20.00','Receipt lookup preserves entered cash for the same employee and same sale');
  await a.locator('#register-switch-employee').click();await a.locator('#staff-entry-dialog').waitFor();await sign(a,f.people[1]);await a.locator('#register-search').waitFor();
  ok(await a.evaluate(async()=>await(await import('/register-ui.mjs')).getActiveRegisterCartId())===cartId&&(await api(a,'/api/register/carts/'+cartId)).lines.length===1,'Switching employee keeps the same saved sale and items');
  ok(await a.locator('#register-cash-received').inputValue()==='20.00','Same-register employee switching keeps the locally entered cash for this sale');
  await a.locator('#register-dialog > .dialog-heading .close-button').click();if(await a.locator('#find-anything-dialog').isVisible())await closeFind(a);
  for(const p of [b,c]){await counterNav.open(p,'register');await p.getByRole('button',{name:'Unfinished sales',exact:true}).click();await p.locator('[data-resume-cart="'+cartId+'"]').click();await p.locator('#register-search').waitFor();ok(await p.evaluate(async()=>await(await import('/register-ui.mjs')).getActiveRegisterCartId())===cartId,'The same unfinished sale moves intact to '+(p===b?'Register 2':'Register 3'));ok(await p.locator('#register-cash-received').inputValue()==='','A moved sale does not copy another register cash entry');if(p===b)await p.locator('#register-dialog > .dialog-heading .close-button').click();}
  await c.locator('#register-switch-employee').click();await c.locator('#staff-entry-dialog').waitFor();await sign(c,f.people[2]);await c.locator('#register-search').waitFor();await c.locator('#register-cash-received').fill('6.00');await c.locator('#register-pay-cash').click();await c.locator('.register-status-pill').filter({hasText:'PAID'}).waitFor();
  const paid=(await api(c,'/api/register/sales')).sales.find(s=>s.cartId===cartId);ok(paid?.stationId===f.nodes[2].stationId&&paid.actor?.staffId===f.people[2].id,'The moved sale records the actual finishing employee and Register 3');
  for(const p of pages)await api(p,'/api/unlock',{pin:f.ownerPin});const drawers=await Promise.all(pages.map(p=>api(p,'/api/register/till')));ok(drawers[0].current.expectedCashCents===2646&&drawers[1].current.expectedCashCents===3000&&drawers[2].current.expectedCashCents===4600,'Receipt lookup and handoff keep physical cash totals separate');
  const printers=await Promise.all(pages.map(p=>api(p,'/api/printers')));ok(printers.every((value,i)=>JSON.stringify(value).includes(['Main','Second','Extra-3'][i]+' Zebra')),'Every register still lists its own Zebra after moving the sale');
  await c.locator('#register-dialog > .dialog-heading .close-button').click();await search(a,paid.receiptNumber);ok(await row(a,paid.id).count()===1,'The new shared receipt is searchable from the original register');await closeFind(a);
  // Narrow screens and large text keep the new identity controls and Close reachable.
  for(const[width,height,theme,large]of [[1366,768,'light',false],[1180,768,'dark',false],[620,900,'dark',true],[320,900,'dark',true]]){
   await b.setViewportSize({width,height});await b.evaluate(({theme,large})=>{document.documentElement.dataset.counterTheme=theme;document.documentElement.dataset.counterLarge=String(large);},{theme,large});await search(b,'Synthetic');
   const geometry=await b.locator('#find-anything-dialog').evaluate(n=>{n.scrollTop=n.scrollHeight;const d=n.getBoundingClientRect(),close=document.getElementById('find-anything-close').getBoundingClientRect(),input=document.getElementById('find-anything-query').getBoundingClientRect(),switcher=document.getElementById('find-anything-switch-employee').getBoundingClientRect();return {left:d.left,right:d.right,overflow:n.scrollWidth>n.clientWidth+1,closeVisible:close.top>=0&&close.bottom<=innerHeight,closeHeight:close.height,inputWidth:input.width,switchHeight:switcher.height};});r.geometry.push({width,height,theme,large,...geometry});
   ok(geometry.left>=0&&geometry.right<=width+1&&!geometry.overflow,'Find identity and results fit '+width+'px '+theme+(large?' large text':''));ok(geometry.closeVisible&&geometry.closeHeight>=44&&geometry.switchHeight>=44&&geometry.inputWidth>=180,'Find controls stay large and Close remains reachable at '+width+'px');await b.screenshot({path:'output/playwright/find233-'+width+'-'+theme+'.png'});await b.locator('#find-anything-dialog').evaluate(n=>n.scrollTop=0);await closeFind(b);
  }
  ok(r.errors.length===0&&r.blocked.length===0,'The three-register Find workflow has no uncaught browser errors or outside requests');
 }catch(error){r.failed++;r.error=error.stack;for(let i=0;i<pages.length;i++)try{await pages[i].screenshot({path:'output/playwright/find233-failure-'+i+'.png'});}catch{}}
 finally{for(const context of extra)await context.close();r.extraContextsClosed=extra.every(context=>context.pages().length===0);r.ordinaryPassed=r.passed-r.controlledChecks.length;r.controlledPassed=r.controlledChecks.length;}
 return r;
}
