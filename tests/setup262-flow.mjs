async page=>{
 const context=page.context(),fixture=context.__setup262Fixture,main=fixture.nodes.find(n=>n.kind==='fresh'),checks=[],errors=[],blocked=[];
 const ok=(value,text)=>{if(!value)throw Error(text);checks.push(text);},guide=page.locator('#setup-guide-dialog'),entry=page.locator('#staff-entry-dialog'),staff=page.locator('#staff-dialog');
 page.setDefaultTimeout(10000);page.on('pageerror',error=>errors.push(error.message));
 await context.route('**/*',route=>{const url=new URL(route.request().url());if(fixture.nodes.some(n=>n.origin===url.origin)||url.protocol==='data:')return route.continue();blocked.push(url.origin);return route.abort();});
 const request=(route,payload)=>page.evaluate(async({route,payload})=>{const session=await fetch('/api/session').then(r=>r.json()),response=await fetch(route,{method:payload===undefined?'GET':'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrfToken,'X-ShipSimple-Browser-Release':document.querySelector('meta[name="shipsimple-release"]')?.content||''},...(payload===undefined?{}:{body:JSON.stringify(payload)})});return {status:response.status,body:await response.json()};},{route,payload});
 const session=async()=>(await request('/api/session')).body,stats=async()=>(await request('/api/setup262/status')).body,idle=()=>page.waitForFunction(()=>![...document.querySelectorAll('dialog[open]')].some(n=>n.getAttribute('aria-busy')==='true'));
 const refresh=()=>page.evaluate(async()=>await(await import('/connected.mjs')).refreshConnectedState({invalidateQuotes:false}));
 const button=(scope,text)=>scope.locator('button').filter({hasText:new RegExp('^'+text+'$')});
 async function firstStore(node=main){await page.goto(node.origin+'/');await guide.waitFor();await idle();await page.locator('#sg-start').click();await page.locator('#sg-store-form').waitFor();const values={'sg-store-name':'Synthetic Employee Setup','sg-store-street':'456 Example Avenue','sg-store-city':'Modesto','sg-store-state':'CA','sg-store-zip':'95354','sg-store-contact-name':'Synthetic Owner','sg-store-phone':'2095550100','sg-store-pin':'824691','sg-store-pin-confirm':'824691'};for(const[id,value]of Object.entries(values))await page.locator('#'+id).fill(value);await page.locator('#sg-store-save').click();await idle();}
 async function personalSignIn(pin='246810'){await page.locator('#staff-entry-pin').fill(pin);await page.locator('#staff-entry-submit').click();await idle();}
 async function unlockGuide(){if(await page.locator('#sg-unlock-pin').isVisible()){await page.locator('#sg-unlock-pin').fill('824691');await page.locator('#sg-unlock').click();await idle();}}
 try{
  await page.setViewportSize({width:1440,height:1000});await firstStore();
  ok((await session()).staff.identityRequired===true,'The real protected first-run app requires employee identity by default.');
  if(fixture.mode==='printer'){
   await page.locator('#sg-later').click();await entry.waitFor();await page.locator('#staff-entry-store-settings').click();const manager=page.locator('#manager-dialog');await manager.waitFor();await page.locator('#unlock-pin').fill('824691');await button(manager,'Unlock settings').click();await page.locator('#settings-search').waitFor();
   const before=await stats();ok(before.counts.printers===0,'Opening owner settings alone does not scan or print on a device.');
   await page.locator('[data-settings-quick="shipping-printer"]').click();await page.locator('#printer-queue option').filter({hasText:'Synthetic Zebra ZD421 ZPL 203'}).waitFor({state:'attached'});
   const queues=await page.locator('#printer-queue option').evaluateAll(nodes=>nodes.map(n=>({value:n.value,label:n.textContent,disabled:n.disabled})));
   ok(queues.filter(n=>n.value).length===5,'Opening Label printer automatically loads every mocked Windows queue without an extra Refresh click.');
   ok(queues.find(n=>n.value==='Synthetic Zebra ZD421 ZPL 203')?.disabled===false&&queues.find(n=>n.value==='Synthetic Zebra ZD421 ZPL 300')?.disabled===false,'Both proven ZD421 ZPL resolutions remain selectable.');
   ok(queues.some(n=>n.value==='Synthetic Zebra ZD421 EPL'&&n.disabled&&n.label.includes('Install the ZD421 ZPL driver')),'An EPL queue stays visible with a clear disabled reason.');
   ok(queues.some(n=>n.value==='Synthetic Zebra unknown DPI'&&n.disabled&&n.label.includes('Windows did not confirm 203 or 300 DPI')),'A queue with unproven resolution explains why it cannot be selected.');
   ok(queues.some(n=>n.value==='Synthetic Microsoft Print to PDF'&&n.disabled&&n.label.includes('Not a Zebra ZD421')),'An unrelated Windows printer is listed without being offered for shipping labels.');
   await page.locator('#printer-queue').selectOption('Synthetic Zebra ZD421 ZPL 300');ok(await page.locator('#printer-dpi').inputValue()==='300','Selecting the 300 DPI queue fills its proven resolution.');
   await page.locator('#printer-queue').selectOption('Synthetic Zebra ZD421 ZPL 203');ok(await page.locator('#printer-dpi').inputValue()==='203','Changing to the 203 DPI queue updates the resolution too.');
   ok(await page.locator('#printer-discovery-help').isVisible()&&(await page.locator('#printer-discovery-help').innerText()).includes('My Zebra is missing'),'Printer setup includes an obvious path for a missing Zebra.');
   const after=await stats();ok(after.counts.printers>=1&&after.counts.prints===0,'Listing and selecting queues uses the fake inventory adapter and sends no print job.');
   ok((await session()).shipping.verified!==true&&!await page.locator('#stock-confirmed').isChecked(),'Selecting a queue never claims that physical label stock or a test print has been confirmed.');
   await page.screenshot({path:'output/playwright/setup262-printer-choices.png'});await page.locator('#manager-close').click();await entry.waitFor();await idle();ok(await page.locator('#staff-entry-resume-setup').isVisible(),'The printer page closes back to the protected setup screen.');
   const denied=await request('/api/printers');ok([401,403].includes(denied.status),'Printer discovery remains owner-PIN protected after leaving settings.');
   ok(errors.length===0&&blocked.length===0,'The printer setup has no browser errors or outside request.');const result={actualFullApp:true,diskProtected:true,realStoreTouched:false,syntheticWindowsInventory:true,noPhysicalPrinterAcceptance:true,passed:checks.length,checks,errors,blocked,coverage:['auto-printer-list','all-queues-visible','disabled-reasons','dpi-selection','no-unrequested-print','missing-printer-help']};context.__setup262Result=result;return result;
  }
  if(fixture.mode==='probe'){
   await page.locator('#sg-later').click();await entry.waitFor();await page.locator('#staff-entry-store-settings').click();const manager=page.locator('#manager-dialog');await manager.waitFor();await page.locator('#unlock-pin').fill('824691');await button(manager,'Unlock settings').click();await page.locator('#settings-search').waitFor();await page.locator('#settings-search').fill('check store setup');await page.locator('#settings-task-store-check').click();await page.waitForTimeout(500);
   const diagnostics=await page.locator('#readiness-dialog').evaluate(n=>({outer:n.outerHTML,display:getComputedStyle(n).display,visibility:getComputedStyle(n).visibility,rect:n.getBoundingClientRect().toJSON(),ancestors:[...function*(e){while(e){yield {tag:e.tagName,id:e.id,hidden:e.hidden,display:getComputedStyle(e).display,visibility:getComputedStyle(e).visibility,cls:e.className};e=e.parentElement;}}(n)]}));await page.screenshot({path:'output/playwright/setup262-readiness-probe.png'});const result={actualFullApp:true,diskProtected:true,passed:checks.length,checks,errors,blocked,diagnostics};context.__setup262Result=result;return result;
  }
  await page.locator('#sg-staff-setup').click();await staff.waitFor();
  if(fixture.mode==='before'){
   await staff.locator('button').filter({hasText:/^Add a person$/}).click();await page.locator('#staff-name').fill('Synthetic First Employee');await page.locator('#staff-new-pin').fill('246810');await staff.locator('button').filter({hasText:/^Save person$/}).click();await staff.getByText('Synthetic First Employee',{exact:true}).waitFor();await idle();
   const saved=await session();ok(saved.staff.people.length===1&&saved.staff.enabled===false&&saved.staff.current===null,'BEFORE: Save person creates a personal PIN but leaves mandatory staff sign-in disabled.');
   ok(await staff.isVisible()&&!await entry.isVisible()&&!await guide.getByRole('heading',{name:'Review prices and tax',exact:true}).isVisible(),'BEFORE: saving an employee leaves the owner in staff management without continuing to sign-in or prices and tax.');
   await page.screenshot({path:'output/playwright/setup262-before.png'});
   const result={actualFullApp:true,diskProtected:true,realStoreTouched:false,beforeReproduced:true,passed:checks.length,checks,errors,blocked,state:{enabled:saved.staff.enabled,people:saved.staff.people.length,current:saved.staff.current,guideStep:await guide.getAttribute('data-step')}};context.__setup262Result=result;return result;
  }
  await page.locator('#staff-name').waitFor();
  ok(await page.locator('#staff-person-save').innerText()==='Save employee & continue','First employee setup opens the name and PIN form directly with a clear continue action.');
  ok(!await page.locator('#staff-enabled').isVisible(),'First employee setup does not require finding a separate sign-in checkbox.');
  await page.locator('#staff-person-save').click();await idle();ok((await session()).staff.people.length===0,'Blank employee details cannot create an incomplete person.');
  await page.locator('#staff-name').fill('Synthetic First Employee');await page.locator('#staff-new-pin').fill('246810');await page.locator('#staff-person-save').click();await entry.waitFor();await idle();
  const added=await session();ok(added.staff.people.length===1&&added.staff.enabled===true,'Saving the first employee also enables the required staff sign-in.');
  ok(added.staff.current===null&&added.staff.signInRequired===true,'Saving a personal PIN does not silently authenticate an employee.');
  ok(!await staff.isVisible()&&!await page.locator('#staff-new-pin').count(),'Saving an employee clears the creation PIN and moves directly to the ordinary sign-in screen.');
  ok(await page.locator('#staff-entry-person').inputValue()===added.staff.people[0].id,'A single employee is already selected for the sign-in step.');
  ok(await guide.getAttribute('data-step')==='store','Prices and tax stay gated until an actual employee sign-in succeeds.');
  await personalSignIn('123456');await page.locator('#staff-entry-error').waitFor();
  ok((await session()).staff.current===null&&(await page.locator('#staff-entry-pin').inputValue())==='','An incorrect employee PIN is cleared and does not advance setup.');
  await page.locator('#staff-entry-pin').fill('246');await page.locator('#staff-entry-back').click();await entry.waitFor({state:'hidden'});await idle();
  ok(await page.locator('#sg-staff-sign-in').isVisible(),'Back from sign-in returns to a clear Continue to sign in action.');
  ok((await page.locator('#staff-entry-pin').inputValue())==='','Back clears a partially entered personal PIN.');
  await page.locator('#sg-staff-sign-in').click();await entry.waitFor();await personalSignIn();await page.locator('#sg-open-task').waitFor();
  ok((await session()).staff.current?.name==='Synthetic First Employee','The real sign-in records the employee whose PIN was entered.');
  ok(await guide.getAttribute('data-step')==='register'&&await guide.getByRole('heading',{name:'Review prices and tax',exact:true}).isVisible(),'A successful first employee sign-in advances directly to Prices and tax.');
  ok((await request('/api/register/state')).status===200,'The next register screen is authorized by the actual employee identity.');
  await page.screenshot({path:'output/playwright/setup262-prices-after-sign-in.png'});
  await page.locator('#sg-open-task').click();const register=page.locator('#register-dialog');await register.waitFor();await button(register,'Save register settings').waitFor();
  ok(await register.locator('.register-tax-exempt input').count()===4,'The next setup window loads all four tax choices without freezing.');
  await button(register,'Back to setup guide').click();await register.waitFor({state:'hidden'});await idle();
  ok(await guide.isVisible(),'The first tax settings window has a working return to setup.');
  const recovery=fixture.nodes.find(n=>n.kind==='recovery');await firstStore(recovery);
  for(const [name,pin]of [['Synthetic Existing One','135790'],['Synthetic Existing Two','975310']]){const saved=await request('/api/staff/people',{requestId:crypto.randomUUID(),name,pin,role:'counter',active:true});ok(saved.status===200,'An existing employee can be saved with the actual owner-only staff API: '+name);}
  const admin=(await request('/api/staff/admin')).body;await request('/api/staff/settings',{requestId:crypto.randomUUID(),expectedRevision:admin.settings.revision,enabled:false,autoLockMinutes:7});await page.reload();await guide.waitFor();await idle();
  ok((await session()).staff.people.length===2&&(await session()).staff.enabled===false,'Recovery reproduces already-added employee PINs with staff sign-in still disabled.');
  ok(await page.locator('#sg-staff-sign-in').isVisible()&&!await page.locator('#sg-staff-setup').count(),'Already-added employees have a direct continue action instead of being asked to enter their PINs again.');
  await page.locator('#sg-later').click();await guide.waitFor({state:'hidden'});await entry.waitFor();
  ok(await page.locator('main').evaluate(n=>n.inert)&&(await session()).staff.current===null,'Finish later keeps the counter protected before the first employee has signed in.');
  ok(await page.locator('#staff-entry-resume-setup').isVisible()&&await page.locator('#staff-entry-store-settings').isVisible(),'The locked screen offers clear Continue store setup and Store settings actions.');
  await page.locator('#staff-entry-store-settings').click();const manager=page.locator('#manager-dialog');await manager.waitFor();await page.locator('#unlock-pin').fill('824691');await button(manager,'Unlock settings').click();await page.locator('#settings-search').waitFor();
  ok((await session()).manager.unlocked===true&&(await session()).staff.current===null,'The owner can open setup settings without impersonating an employee.');
  await page.locator('#settings-search').fill('check store setup');await page.locator('#settings-task-store-check').click();const readiness=page.locator('#readiness-dialog');await readiness.waitFor();await readiness.locator('.readiness-summary').waitFor();
  ok(await readiness.locator('#readiness-content').innerText()!=='','Check store setup finishes loading while employee sign-in is still pending.');
  ok(await page.locator('#readiness-close').isVisible()&&await page.locator('#readiness-close').isEnabled(),'The setup check keeps an active, visible Close button.');
  ok((await request('/api/register/state')).status===409,'Opening owner setup checks does not unlock employee-only counter work.');
  await page.screenshot({path:'output/playwright/setup262-readiness-before-staff.png'});await page.locator('#readiness-close').click();await readiness.waitFor({state:'hidden'});
  ok(!await readiness.isVisible(),'Check store setup closes normally without trapping the register.');
  await page.locator('#settings-search').fill('check store setup');await page.locator('#settings-task-store-check').click();await readiness.waitFor();await readiness.locator('.readiness-summary').waitFor();await button(readiness,'Open register setup').click();await guide.waitFor();await idle();await unlockGuide();
  ok(await page.locator('#sg-staff-sign-in').isVisible()&&(await session()).staff.current===null,'Open register setup from the check returns to the saved employee prerequisite instead of an empty blocked window.');
  await page.locator('#sg-later').click();await guide.waitFor({state:'hidden'});await entry.waitFor();await page.locator('#staff-entry-resume-setup').click();await guide.waitFor();await idle();await unlockGuide();
  ok(await page.locator('#sg-staff-sign-in').isVisible(),'Continue store setup returns directly to the saved employee PIN step.');
  await page.locator('#sg-staff-sign-in').click();await entry.waitFor();await idle();const recovered=await session();
  ok(recovered.staff.enabled&&recovered.staff.people.length===2&&recovered.staff.autoLockMinutes===7,'Continue enables existing employees, preserves their names and the saved lock delay.');
  ok(recovered.staff.current===null,'Enabling already-added employees still requires their personal PIN.');
  await page.locator('#staff-entry-person').selectOption(recovered.staff.people.find(p=>p.name==='Synthetic Existing Two').id);await personalSignIn('975310');await page.locator('#sg-open-task').waitFor();
  ok((await session()).staff.current?.name==='Synthetic Existing Two','Multiple-employee recovery signs in the selected employee, not the first name in the list.');
  ok(await page.locator('#staff-current-name').innerText()==='Synthetic Existing Two','The top bar immediately shows the correct employee after recovery.');
  const failure=fixture.nodes.find(n=>n.kind==='failure');await firstStore(failure);await page.locator('#sg-staff-setup').click();await page.locator('#staff-name').waitFor();
  const csrf=(await session()).csrfToken,originalBrowserRelease=await page.locator('meta[name="shipsimple-release"]').getAttribute('content');let conflictInjected=false;
  const settingsPattern=failure.origin+'/api/staff/settings';
  const conflictingOwnerEdit=async route=>{if(!conflictInjected&&route.request().method()==='POST'){conflictInjected=true;const body=route.request().postDataJSON();const response=await page.request.post(settingsPattern,{headers:{'Content-Type':'application/json','X-CSRF-Token':csrf,'X-ShipSimple-Browser-Release':originalBrowserRelease,'Origin':failure.origin,'Referer':failure.origin+'/'},data:{requestId:crypto.randomUUID(),expectedRevision:body.expectedRevision,enabled:false,autoLockMinutes:11}});if(response.status()!==200)throw Error('Actual concurrent owner edit failed: '+response.status()+' '+await response.text());}await route.continue();};
  await context.route(settingsPattern,conflictingOwnerEdit);await page.locator('#staff-name').fill('Synthetic Saved Before Conflict');await page.locator('#staff-new-pin').fill('864209');await page.locator('#staff-person-save').click();await page.locator('#staff-error').waitFor();await idle();await context.unroute(settingsPattern,conflictingOwnerEdit);
  ok(conflictInjected,'The failure scenario uses an actual concurrent owner settings edit, not a fabricated server response.');
  const partial=await session();ok(partial.staff.people.length===1&&!partial.staff.enabled,'A settings conflict preserves the successfully saved employee once without falsely enabling sign-in.');
  ok(!await page.locator('#staff-new-pin').count()&&!await page.locator('#staff-person-save').count(),'The saved employee PIN form disappears after partial success so retry cannot create another person.');
  ok(await page.locator('#staff-setup-continue').isVisible()&&!await entry.isVisible(),'A settings save failure offers a safe Continue action instead of advancing with incomplete access.');
  await request('/api/lock',{});await page.locator('#staff-setup-continue').click();await idle();
  ok((await session()).manager.unlocked===false&&(await session()).staff.current===null&&!await entry.isVisible(),'Owner access ending during a retry cannot enable employee sign-in or silently proceed.');
  ok(!await page.locator('#staff-new-pin').count(),'No personal PIN is retained after owner access ends.');
  await page.locator('#staff-close').click();await staff.waitFor({state:'hidden'});await idle();await unlockGuide();await page.locator('#sg-staff-sign-in').click();await entry.waitFor();await idle();
  const resumed=await session();ok(resumed.staff.enabled&&resumed.staff.people.length===1&&resumed.staff.autoLockMinutes===11,'Owner unlock retries only the unfinished settings step and preserves the newer lock delay.');
  await personalSignIn('864209');await page.locator('#sg-open-task').waitFor();ok((await session()).staff.current?.name==='Synthetic Saved Before Conflict','The partially saved employee can finish setup without entering their name or creation PIN again.');
  const join=fixture.nodes.find(n=>n.kind==='join');await page.goto(join.origin+'/');await guide.waitFor();await idle();const untouched=await stats();await page.locator('#sg-connect').click();await page.locator('#join-connection-file').waitFor({state:'attached'});const joined=await stats();
  ok(!joined.configured&&!joined.hasPin&&joined.files.length===untouched.files.length,'Joining an existing store remains separate and creates no replacement store or employee PIN.');
  ok(errors.length===0&&blocked.length===0,'The guided setup and recovery screens have no browser errors or outside requests.');
  const proof=await stats();ok(Object.values(proof.counts).every(n=>n===0),'The walkthrough performs no live carrier, payment, printer, firewall, hardware or address-download action.');
  const result={actualFullApp:true,diskProtected:true,realStoreTouched:false,passed:checks.length,checks,errors,blocked,coverage:['first-employee-direct-form','save-and-continue','actual-personal-pin','wrong-pin','back-clear','prices-tax-load','existing-disabled-employees','finish-later-owner-settings','readiness-load-close','resume-setup','multiple-employee-actor','real-owner-settings-conflict','owner-lock','partial-success-no-duplicate','join-existing']};context.__setup262Result=result;return result;
 }catch(error){const result={actualFullApp:true,diskProtected:true,realStoreTouched:false,passed:checks.length,failed:1,error:error.message,checks,errors,blocked,dialogs:await page.locator('dialog[open]').evaluateAll(nodes=>nodes.map(n=>({id:n.id,text:n.innerText})))};context.__setup262Result=result;await page.screenshot({path:'output/playwright/setup262-failure.png'}).catch(()=>{});return result;}
}
