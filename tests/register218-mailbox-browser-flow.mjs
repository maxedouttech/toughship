async page=>{
 const counterNav = page.context().counterNavigation;
 const home=page.context(),f=home.__mailbox218Fixture;if(!f?.memoryOnly||f.nodes.length!==3)throw Error('Three disposable stations required');const checks=[],errors=[],blocked=[],contexts=[],pages=[page],allowed=new Set(f.nodes.map(n=>n.origin)),ok=(v,label)=>{if(!v)throw Error(label);checks.push(label);};
 const report=()=>({passed:checks.length,checks,errors,blocked,memoryOnly:true,realStoreTouched:false,physicalDevices:false,fixedTrustedStationIdentities:true,pairingTlsAcceptance:false});home.__mailbox218Result=report();
 const protect=async context=>{context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));await context.route('**/*',r=>allowed.has(new URL(r.request().url()).origin)?r.continue():(blocked.push(r.request().url()),r.abort()));};
 const call=(p,path,payload)=>p.evaluate(async({path,payload})=>{const s=await fetch('/api/session').then(r=>r.json()),r=await fetch(path,{method:payload===undefined?'GET':'POST',headers:payload===undefined?{}:{'content-type':'application/json','x-csrf-token':s.csrfToken},...(payload===undefined?{}:{body:JSON.stringify(payload)})});if(!r.ok)throw Error(path+' '+r.status+' '+await r.text());return r.json();},{path,payload});
 const stats=()=>call(page,'/api/qa-mailbox218/status'),idle=p=>p.waitForFunction(()=>![...document.querySelectorAll('dialog[open]')].some(d=>d.getAttribute('aria-busy')==='true'));
 const sign=async(p,i)=>{await p.locator('#staff-entry-person').selectOption(f.people[i].id);await p.locator('#staff-entry-pin').fill(f.people[i].pin);await p.locator('#staff-entry-submit').click();await p.locator('#staff-entry-dialog').waitFor({state:'hidden'});await idle(p);};
 const openMailboxes = p => counterNav.open(p, 'mailboxes');
 try{
  await protect(home);page.on('pageerror',e=>errors.push(e.message));for(let i=0;i<3;i++){if(i){const c=await home.browser().newContext({viewport:{width:1366,height:900}});contexts.push(c);await protect(c);pages.push(await c.newPage());}pages[i].setDefaultTimeout(10000);await pages[i].goto(f.nodes[i].origin+'/');await pages[i].locator('#staff-entry-dialog').waitFor();await sign(pages[i],i);await call(pages[i],'/api/register/till/open',{requestId:crypto.randomUUID(),openingCashCents:1000*(i+1)});}const[a,b,c]=pages;
  ok((await a.locator('#staff-current-name').innerText())==='Sample Alex'&&(await b.locator('#staff-current-name').innerText())==='Sample Blair','Each station shows its own signed-in employee');
  await openMailboxes(a);await a.locator('#ms-new-lease').click();await a.locator('#ms-lease-mailbox').selectOption(f.boxId);for(const[id,value]of Object.entries({'ms-lease-name':'SYNTHETIC browser tenant','ms-lease-phone':'2095550123','ms-lease-email':'tenant@example.test','ms-lease-address':'901 Synthetic Street'}))await a.locator('#'+id).fill(value);await a.locator('#ms-lease-authorization').check();
  await a.locator('#ms-lease-name').fill('SYNTHETIC replacement');
  ok(!await a.locator('#ms-lease-authorization').isChecked(),'Changing the renter requires a new authorization check');
  await a.locator('#ms-lease-name').fill('SYNTHETIC browser tenant');
  await a.locator('#ms-lease-authorization').check();
  ok(await a.locator('#ms-lease-plan').inputValue()===f.planId,'One matching rental plan is chosen automatically');
  const start = a.locator('#ms-lease-start'), originalDate = await start.inputValue();
  await start.fill('2026-12-11');
  await a.locator('.ms-rental-extras > summary').first().click();
  const through = a.locator('#ms-lease-prorate');
  await through.fill('2026-12-21');
  const preview = a.locator('#ms-lease-price');
  ok((await preview.innerText()).includes('$3.87') && (await preview.innerText()).includes('10 of 31 days'),
    'The short first period shows the actual rounded subtotal before saving');
  await call(c,'/api/unlock',{pin:f.ownerPin});
  const refresh = p => p.evaluate(async()=>{
    const connection = await import('./connected.mjs');
    await connection.refreshConnectedState({invalidateQuotes:false});
  });
  await refresh(c);
  const revise = amountCents => call(c,'/api/mail-services/rate-plans',{
    id:f.planId,name:'Small monthly',size:'Small',periodUnit:'months',periodCount:1,amountCents,enabled:true,
  });
  await revise(2400);
  await a.getByRole('button',{name:'Save rental & show payment',exact:true}).click();
  await a.locator('#ms-error').waitFor();
  await idle(a);
  ok((await preview.innerText()).includes('$7.74') && (await stats()).mail.charges.length===0 &&
    await a.locator('#ms-lease-name').inputValue()==='SYNTHETIC browser tenant',
    'A changed plan refreshes the preview and preserves typed details without reserving or billing');
  await revise(1200);
  if (!(await through.isVisible())) await a.locator('.ms-rental-extras > summary').first().click();
  await through.fill('');
  await start.fill(originalDate);
  await a.locator('#ms-switch-employee').click();await a.locator('#staff-entry-dialog').waitFor();ok(await a.locator('#ms-dialog').isVisible()===false,'Switch employee hides customer entry behind the PIN screen');await sign(a,2);await a.locator('#ms-resumed-task').waitFor();ok(await a.locator('#ms-lease-name').inputValue()==='SYNTHETIC browser tenant'&&await a.locator('#ms-lease-address').inputValue()==='901 Synthetic Street'&&await a.locator('#ms-lease-mailbox').inputValue()===f.boxId&&await a.locator('#ms-lease-authorization').isChecked(),'Switching employee automatically restores the unfinished rental without retyping');
  ok((await a.locator('#ms-current-employee').innerText()).includes('Sample Casey'),'Mailbox header clearly names the replacement employee');await a.screenshot({path:'output/playwright/register218-mailbox-rental-desktop.png'});await a.getByRole('button',{name:'Save rental & show payment',exact:true}).click();await a.getByRole('button',{name:'Pay in register',exact:true}).waitFor();let s=await stats(),lease=s.mail.leases[0];ok(lease.events[0].staff==='Sample Casey'&&lease.status==='pending_payment'&&s.mail.charges.length===1,'Saved rental records the new employee once and waits for real register payment');
  await a.getByRole('button',{name:'Pay in register',exact:true}).click();await a.locator('#register-cash-received').waitFor();s=await stats();const rawCart=Object.values(s.register.carts).find(r=>r.lines.some(l=>l.sourceId===s.mail.charges[0].id)),cart=await call(a,'/api/register/carts/'+rawCart.id);ok(cart.totalCents===1200&&cart.stationId===f.nodes[0].id,'Mailbox payment opens its exact twelve-dollar source cart');
  await counterNav.open(b,'register');await idle(b);await b.getByRole('button',{name:'Unfinished sales',exact:true}).click();await b.locator('[data-cart-id="'+cart.id+'"]').getByRole('button',{name:'Move here',exact:true}).click();await b.locator('#register-cash-received').waitFor();s=await stats();const moved=await call(b,'/api/register/carts/'+cart.id);ok(moved.id===cart.id&&moved.totalCents===cart.totalCents&&JSON.stringify(moved.lines)===JSON.stringify(cart.lines)&&moved.stationId===f.nodes[1].id,'Move here keeps the exact mailbox charge, cart and total at the destination register');
  await b.locator('#register-cash-received').fill('20.00');await b.locator('#register-pay-cash').click();await b.locator('.register-receipt-header').waitFor();s=await stats();const sale=Object.values(s.register.sales)[0];ok(sale.actor.staffId===f.people[1].id&&sale.stationId===f.nodes[1].id&&sale.totalCents===1200&&sale.changeCents===800,'Destination receipt records Sample Blair, twelve dollars and eight dollars change');
  await b.getByRole('button',{name:/Return to packages & mailboxes|Close/,exact:true}).last().click();await openMailboxes(b);await b.locator('#ms-mailbox-view-list').click();await b.locator('.ms-record').filter({hasText:'SYNTHETIC browser tenant'}).getByRole('button',{name:'Open rental',exact:true}).first().click();await b.getByRole('button',{name:'Renew rental',exact:true}).waitFor();s=await stats();lease=s.mail.leases[0];ok(lease.status==='active'&&s.mail.charges[0].status==='paid'&&s.mail.charges[0].saleId===sale.id&&Object.values(s.register.sales).length===1,'Opening the moved paid rental reconciles the original charge without collecting again');
  await openMailboxes(c);await c.locator('#ms-mailbox-view-list').click();ok(await c.locator('.ms-record').filter({hasText:'SYNTHETIC browser tenant'}).count()===1,'Third register sees the shared rented mailbox and customer');
  const beforeEnd=lease.endDate;await b.getByRole('button',{name:'Renew rental',exact:true}).click();await b.locator('#ms-lock-register').click();await b.locator('#staff-entry-dialog').waitFor();await sign(b,0);await b.locator('#ms-resumed-task').waitFor();ok(await b.getByRole('heading',{name:'Renew this mailbox',exact:true}).isVisible()&&await b.locator('#ms-lease-plan').inputValue()===f.planId,'Locking and signing in as another employee restores the renewal period');
  await b.getByRole('button',{name:'Prepare renewal payment',exact:true}).click();await b.getByRole('button',{name:'Pay in register',exact:true}).click();await b.locator('#register-cash-received').fill('12.00');await b.locator('#register-pay-cash').click();await b.locator('.register-receipt-header').waitFor();await b.getByRole('button',{name:'Return to this mailbox',exact:true}).click();await b.getByRole('button',{name:'Renew rental',exact:true}).waitFor();s=await stats();ok(s.mail.leases[0].endDate>beforeEnd&&Object.values(s.register.sales).length===2&&Object.values(s.register.sales)[1].actor.staffId===f.people[0].id,'Renewal advances the paid period once and records the replacement employee');
  await b.locator('#ms-tab-packages').click();await b.getByRole('button',{name:'+ Receive a package',exact:true}).click();for(const[id,value]of Object.entries({'ms-receive-tracking':'SYNTHETIC-BROWSER218-PICKUP','ms-receive-name':'SYNTHETIC pickup customer','ms-receive-phone':'2095550100','ms-receive-shelf':'A1'}))await b.locator('#'+id).fill(value);await b.locator('#ms-receive-carrier').selectOption('ups');await b.locator('#ms-lock-register').click();await b.locator('#staff-entry-dialog').waitFor();await sign(b,1);await b.locator('#ms-resumed-task').waitFor();ok(await b.locator('#ms-receive-tracking').inputValue()==='SYNTHETIC-BROWSER218-PICKUP'&&await b.locator('#ms-receive-name').inputValue()==='SYNTHETIC pickup customer','Unsubmitted incoming package details survive a staff lock');
  {
   await b.locator('#ms-dialog summary').filter({hasText:'Other pickup people'}).click();
   const authorized=b.locator('#ms-receive-authorized'),approval=b.locator('#ms-receive-pickup-approval');
   await authorized.fill('Synthetic initial');
   await approval.check();
   await authorized.fill('Synthetic alternate');
   ok(!await approval.isChecked(),'Changing the authorized pickup list requires fresh approval');
   const failRead=route=>route.fulfill({status:503,json:{error:'Synthetic mail read failure'}});
   const retryEntry=b.getByRole('button',{name:'Retry opening my unfinished entry',exact:true});
   await b.locator('#ms-lock-register').click();
   await b.locator('#staff-entry-dialog').waitFor();
   await b.route('**/api/mail-services',failRead,{times:1});
   await sign(b,1);
   await retryEntry.waitFor();
   ok(!await authorized.count() && !await b.locator('#ms-receive-tracking').count(),
    'A failed resume keeps customer fields hidden until the signed-in clerk retries');
   await retryEntry.click();
   await b.locator('#ms-resumed-task').waitFor();
   ok(await authorized.inputValue()==='Synthetic alternate' && await approval.isVisible() && !await approval.isChecked(),
    'The alternate pickup list and pending approval stay visible after a staff lock');
   await approval.check();
   const writes=[];
   const trackWrites=req=>{
    const path=new URL(req.url()).pathname;
    if(req.method()==='POST'&&/^\/api\/mail-services\/packages(?:\/[^/]+\/pickup)?$/.test(path)) writes.push(path);
   };
   b.on('request',trackWrites);
   const refresh=b.getByRole('button',{name:'Refresh saved package',exact:true});
   const save=b.getByRole('button',{name:'Save received package',exact:true});
   const record=b.getByRole('button',{name:'Record completed pickup',exact:true});
   await b.route('**/api/mail-services',failRead,{times:1});
   await save.click();
   await refresh.waitFor();
   await idle(b);
   s=await stats();
   ok(s.mail.packages.length===1 && !await save.count() && (await b.locator('#ms-saved-package').innerText()).includes('Package saved'),
    'A failed list refresh after receipt leaves a saved record and no submission form');
   const setTyped=typedSignatureAllowed=>call(c,'/api/mail-services/settings',{
    storage:{initialCents:0,dailyCents:0,freeDays:0},signatureRequired:false,typedSignatureAllowed
   });
   await setTyped(true);
   await refresh.click();
   const person=b.locator('#ms-pickup-person');
   await person.waitFor();
   ok(s.mail.packages[0].events[0].staff==='Sample Blair','Package receipt records the employee who actually saved it');
   const identity=b.locator('#ms-pickup-identity'),consent=b.locator('#ms-signature-consent');
   const canvas=b.locator('#ms-pickup-signature');
   const hasInk=()=>canvas.evaluate(el=>[...el.getContext('2d').getImageData(0,0,el.width,el.height).data].some((v,i)=>i%4===3&&v>0));
   async function signPickup(){
    await identity.check();
    await consent.check();
    await canvas.scrollIntoViewIfNeeded();
    const rect=await canvas.boundingBox();
    await b.mouse.move(rect.x+30,rect.y+40);
    await b.mouse.down();
    await b.mouse.move(rect.x+100,rect.y+70,{steps:5});
    await b.mouse.up();
   }
   await person.selectOption('Synthetic alternate');
   await signPickup();
   await b.getByRole('button',{name:'Make shelf label',exact:true}).click();
   await b.locator('#ms-leave').getByRole('button',{name:'Keep editing'}).click();
   ok(await hasInk() && await identity.isChecked() && await consent.isChecked(),'Keep editing retains pickup work when a shelf label would close the draft');
   await person.selectOption('SYNTHETIC pickup customer');
   ok(!await hasInk() && !await identity.isChecked() && !await consent.isChecked(),'Switching collectors clears the previous signature, consent and identity check');
   await person.selectOption('Synthetic alternate');
   await signPickup();
   await b.locator('#ms-lock-register').click();
   await b.locator('#staff-entry-dialog').waitFor();
   const detail='/api/mail-services/packages/'+s.mail.packages[0].id;
   await call(c,detail+'/correct',{authorizedPickup:[],reason:'Synthetic pickup list correction'});
   await sign(b,1);
   await b.locator('#ms-resumed-task').waitFor();
   ok(await person.inputValue()==='SYNTHETIC pickup customer' && !await hasInk() && !await identity.isChecked() && !await consent.isChecked() &&
     (await b.locator('#ms-resumed-task').innerText()).includes('authorized pickup list changed'),
    'A collector removed by another station cannot leave a signature or consent for the remaining collector');
   const method=b.locator('#ms-pickup-signature-method'),typed=b.locator('#ms-pickup-signature-name');
   await method.selectOption('typed');
   await typed.fill('SYNTHETIC pickup customer');
   await identity.check();
   await consent.check();
   await b.locator('#ms-lock-register').click();
   await b.locator('#staff-entry-dialog').waitFor();
   await setTyped(false);
   await sign(b,1);
   await b.locator('#ms-resumed-task').waitFor();
   ok(await method.inputValue()==='drawn' && !await typed.inputValue() && !await hasInk() &&
     !await identity.isChecked() && !await consent.isChecked() &&
     (await b.locator('#ms-resumed-task').innerText()).includes('Typed signatures'),
    'A disabled typed-signature policy cannot transfer a hidden name or consent to a drawing');
   await signPickup();
   await b.locator('#ms-switch-employee').click();
   await b.locator('#staff-entry-dialog').waitFor();
   await b.route('**'+detail,failRead,{times:1});
   await sign(b,2);
   await retryEntry.waitFor();
   ok(!await canvas.count() && !await record.count(),'A failed pickup resume offers a read retry without showing a signature or release button');
   await retryEntry.click();
   await b.locator('#ms-resumed-task').waitFor();
   ok(await hasInk() && await consent.isChecked() && !await identity.isChecked(),'Pickup signature and consent survive employee change while the new employee must verify identity');
   await identity.check();
   await b.route('**'+detail,failRead,{times:1});
   await record.click();
   await refresh.waitFor();
   await idle(b);
   ok(!await record.count() && (await b.locator('#ms-saved-package').innerText()).includes('Pickup saved'),
    'A failed detail refresh after pickup leaves a saved record and no submission form');
   const savedAlert=await b.locator('#ms-error').innerText();
   ok(savedAlert.startsWith('Pickup saved.') && savedAlert.includes('Refresh saved package'),
    'The focused warning confirms the pickup and names the read-only recovery action');
   await b.screenshot({path:'output/playwright/desk-package-saved.png',animations:'disabled'});
   await refresh.click();
   await b.getByRole('heading',{name:'Pickup recorded',exact:true}).waitFor();
   b.off('request',trackWrites);
   ok(writes.length===2 && writes[0]==='/api/mail-services/packages' && writes[1]===detail+'/pickup',
    'Refreshing a saved receipt or pickup retries reads only');
   s=await stats();
   const pickup=s.mail.packages[0].pickup;
   ok(pickup.staff==='Sample Casey'&&pickup.signature.strokes.length>0 && pickup.pickedUpBy==='SYNTHETIC pickup customer','Pickup saves the preserved signature with the current employee');
   await b.locator('#ms-tab-packages').click();
   const search=b.locator('#ms-package-search');
   const shelfLookup='**/api/package-shelf-labels/lookup';
   await b.route(shelfLookup,route=>route.fulfill({json:{packageId:s.mail.packages[0].id}}),{times:2});
   let release;
   const held=new Promise(resolve=>{release=resolve;});
   await b.route('**'+detail,async route=>{await held;await route.continue();},{times:1});
   const scan=async()=>{
    await search.fill('P-A123456789ABCD');
    await search.press('Enter');
   };
   const started=b.waitForRequest('**'+detail),finished=b.waitForResponse('**'+detail);
   try {
    await scan();
    await started;
    await search.fill('replacement query');
   } finally {release();}
   await (await finished).finished();
   await b.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   ok(await search.isVisible() && await search.inputValue()==='replacement query' && !await b.getByText('Pickup recorded',{exact:true}).count(),
    'A slow shelf-label detail response cannot replace a newer package search');
   await scan();
   await b.getByRole('heading',{name:'Pickup recorded',exact:true}).waitFor();
   ok(true,'A current shelf scan opens the matching package');
   await b.locator('#ms-tab-packages').click();
   await b.getByRole('button',{name:'+ Receive a package',exact:true}).click();
   await b.locator('#ms-receive-name').fill('SYNTHETIC interrupted retry');
   await b.locator('#ms-lock-register').click();
   await b.locator('#staff-entry-dialog').waitFor();
   await b.route('**/api/mail-services',failRead,{times:1});
   await sign(b,2);
   await retryEntry.waitFor();
   await b.locator('#ms-switch-employee').click();
   await b.locator('#staff-entry-dialog').waitFor();
   await sign(b,1);
   await b.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   ok(!await retryEntry.count() && !await b.locator('#ms-dialog').isVisible() && !await b.locator('#ms-receive-name').count(),
    'A second staff change drops an interrupted retry instead of handing it to another session');
   await openMailboxes(b);
  }
  await b.locator('#ms-close').click();await openMailboxes(b);await b.locator('#ms-mailbox-view-list').click();await b.locator('.ms-record').filter({hasText:'SYNTHETIC browser tenant'}).getByRole('button',{name:'Open rental',exact:true}).first().click();await call(b,'/api/unlock',{pin:f.ownerPin});await b.evaluate(async()=>{const c=await import('./connected.mjs');await c.refreshConnectedState({invalidateQuotes:false});});await b.locator('#ms-paperwork-review').waitFor({state:'attached'});await b.locator('#ms-paperwork-review').evaluate(d=>d.open=true);await b.locator('#ms-agreement-reference').fill('SYNTHETIC-PRIVATE-OWNER-DRAFT');await b.locator('#ms-switch-employee').click();await b.locator('#staff-entry-dialog').waitFor();await sign(b,0);await b.locator('#ms-dialog').waitFor();await idle(b);ok(await b.locator('#ms-agreement-reference').count()===0&&!(await b.locator('#ms-dialog').innerText()).includes('SYNTHETIC-PRIVATE-OWNER-DRAFT'),'Employee change discards privileged paperwork drafts and returns to the current public rental');
  // A separate box exercises a reassignment while an ordinary intake is open.
  await c.locator('#ms-close').click();
  await call(a,'/api/unlock',{pin:f.ownerPin});
  const freePlan = (await call(a,'/api/mail-services/rate-plans',{
    name:'Synthetic free month',size:'Small',periodUnit:'months',periodCount:1,amountCents:0,enabled:true,
  })).ratePlan;
  const rent = async name => (await call(a,'/api/mail-services/leases',{
    requestId:crypto.randomUUID(),mailboxId:f.otherBoxId,ratePlanId:freePlan.id,startDate:'2026-12-11',
    customer:{name,email:name+'@example.test'},
  })).lease;
  const closeLease = lease => call(a,'/api/mail-services/leases/'+lease.id+'/close',{reason:'Synthetic reassignment'});
  const alpha = await rent('Alpha');
  await refresh(c);
  await openMailboxes(c);
  await c.locator('#ms-tab-packages').click();
  await c.getByRole('button',{name:'+ Receive a package',exact:true}).click();
  await c.locator('#ms-receive-tracking').fill('SYNTHETIC-SHELF-REASSIGN');
  await c.locator('#ms-receive-shelf').fill('Q7');
  await c.locator('#ms-receive-carrier').selectOption('ups');
  await c.locator('#ms-receive-kind').selectOption('mailbox');
  const selectBox = c.locator('#ms-receive-mailbox'), tenant = c.locator('#ms-receive-name');
  await selectBox.selectOption(f.otherBoxId);
  ok(await tenant.inputValue()==='Alpha','The received package is initially addressed to Alpha');
  await closeLease(alpha);
  const beta = await rent('Beta');
  await c.getByRole('button',{name:'Save received package',exact:true}).click();
  await c.locator('#ms-resumed-task').waitFor();
  await idle(c);
  ok(await selectBox.inputValue()==='' && await tenant.inputValue()==='' &&
    await c.locator('#ms-receive-shelf').inputValue()==='Q7' && (await stats()).mail.packages.length===1,
    'A stale mailbox must be reselected while the shelf and package stay on screen');
  await selectBox.selectOption(f.otherBoxId);
  ok(await tenant.inputValue()==='Beta','The current customer can be selected after reviewing a changed lease');
  await closeLease(beta);
  await rent('Gamma');
  await call(c,'/api/lock',{});
  // Shorten the next owner grant in one session reply. The real connected
  // timer will clear permissions and fetch the already-locked store session.
  await call(c,'/api/unlock',{pin:f.ownerPin});
  const expiring=await call(c,'/api/session');
  await call(c,'/api/lock',{});
  await c.route('**/api/session',route=>route.fulfill({
    json:{...expiring,manager:{...expiring.manager,expiresAt:Date.now()+350}},
  }),{times:1});
  const hiddenWhileRefreshing = await c.evaluate(async()=>{
    const connection=await import('./connected.mjs');
    let observed=false;
    const watch=()=>{
      const {state}=connection.getConnectionAccess();
      if(!state.manager.unlocked && state.staff.permissions.length===0)
        observed=!document.querySelector('#ms-receive-tracking') && document.querySelector('#ms-tab-setup')?.hidden;
    };
    document.addEventListener('shipsimple:manager',watch);
    try {
      await connection.refreshConnectedState({invalidateQuotes:false});
      for(let i=0;i<100&&!observed;i++)await new Promise(resolve=>setTimeout(resolve,25));
      return observed;
    } finally {document.removeEventListener('shipsimple:manager',watch);}
  });
  ok(hiddenWhileRefreshing,'The connected timeout hides owner fields and intake while clerk permissions are empty');
  await c.locator('#ms-resumed-task').filter({hasText:'Owner access ended'}).waitFor();
  await idle(c);
  ok(await c.locator('#ms-receive-tracking').inputValue()==='SYNTHETIC-SHELF-REASSIGN' &&
    await c.locator('#ms-receive-shelf').inputValue()==='Q7' &&
    await selectBox.inputValue()==='' && await tenant.inputValue()==='' &&
    !await c.locator('#ms-tab-setup').isVisible(),
    'Owner timeout preserves ordinary entry for the same clerk and requires review of a replacement tenant');
  await c.locator('#ms-switch-employee').click();
  await c.locator('#staff-entry-dialog').waitFor();
  await sign(c,0);
  ok(await c.locator('#ms-receive-tracking').count()===0 && !await c.locator('#ms-dialog').isVisible(),
    'A different clerk cannot inherit an intake restored at owner expiry');
for(const width of [1366,620,320])for(const theme of ['light','dark'])for(const textSize of ['standard','large']){await b.setViewportSize({width,height:1000});await b.evaluate(({theme,textSize})=>{document.documentElement.dataset.counterTheme=theme;document.documentElement.dataset.counterLarge=String(textSize==='large');document.querySelector('#ms-dialog').scrollTop=0;},{theme,textSize});await b.waitForTimeout(140);const layout=await b.locator('#ms-dialog').evaluate(d=>{const r=d.getBoundingClientRect(),controls=[...d.querySelectorAll('.ms-heading-actions button')].map(n=>{const b=n.getBoundingClientRect();return {label:n.textContent,left:b.left,right:b.right,top:b.top,bottom:b.bottom};});return {overflow:d.scrollWidth>d.clientWidth+2,left:r.left,right:r.right,controls};});ok(!layout.overflow&&layout.left>=-1&&layout.right<=width+1&&layout.controls.every(n=>n.left>=0&&n.right<=width+1&&n.top>=0&&n.bottom<=1000),'Mailbox controls fit '+width+'px '+theme+' '+textSize);if(width===320&&theme==='dark'&&textSize==='large')await b.screenshot({path:'output/playwright/register218-mailbox-narrow.png'});}
const drawers=await Promise.all(pages.map(p=>call(p,'/api/register/till')));ok(JSON.stringify(drawers.map(d=>d.current.expectedCashCents))===JSON.stringify([1000,4400,3000]),'Only the destination drawer records both twelve-dollar collections');ok(s.effects.external===0&&s.effects.devices===0&&s.effects.email===0&&s.shifts.length===0&&errors.length===0&&blocked.length===0,'Full mailbox journey sends no external, physical-device, email or time-clock actions');await b.screenshot({path:'output/playwright/register218-mailbox-completed.png'});home.__mailbox218Result=report();return report();
 }catch(error){home.__mailbox218Result={...report(),failed:1,error:error.message};await(pages.at(-1)||page).screenshot({path:'output/playwright/register218-mailbox-failure.png'}).catch(()=>{});throw error;}finally{for(const c of contexts)await c.close();}
}
