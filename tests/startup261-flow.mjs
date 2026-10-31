async page=>{
 const context=page.context(),fixture=context.__startup261Fixture,main=fixture.nodes.find(n=>n.kind==='fresh'),join=fixture.nodes.find(n=>n.kind==='join'),checks=[],errors=[],blocked=[];
 const ok=(value,text)=>{if(!value)throw Error(text);checks.push(text);},guide=page.locator('#setup-guide-dialog'),entry=page.locator('#staff-entry-dialog'),staff=page.locator('#staff-dialog');
 let accessibilityProof;
 page.setDefaultTimeout(12000);page.on('pageerror',error=>errors.push(error.message));
 await context.route('**/*',route=>{const url=new URL(route.request().url());if(fixture.nodes.some(n=>n.origin===url.origin)||url.protocol==='data:')return route.continue();blocked.push(url.origin);return route.abort();});
 const request=(route,payload)=>page.evaluate(async({route,payload})=>{const session=await fetch('/api/session').then(r=>r.json()),response=await fetch(route,{method:payload===undefined?'GET':'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrfToken},...(payload===undefined?{}:{body:JSON.stringify(payload)})});return {status:response.status,body:await response.json()};},{route,payload});
 const session=async()=>(await request('/api/session')).body,stats=async()=>(await request('/api/startup261/status')).body;
 const idle=()=>page.waitForFunction(()=>![...document.querySelectorAll('dialog[open]')].some(n=>n.getAttribute('aria-busy')==='true'));
 async function restart(){await request('/api/startup261/restart',{});await page.waitForTimeout(350);for(let i=0;i<150;i++){try{const response=await page.request.get(main.origin+'/api/health',{timeout:800});if(response.ok())break;}catch{}await page.waitForTimeout(100);}await page.goto(main.origin+'/');await guide.waitFor();await idle();}
 async function ownerUnlock(){await page.locator('#sg-unlock-pin').fill('824691');await page.locator('#sg-unlock').click();await idle();}
 async function setupReady(){await page.locator('#sg-staff-setup').waitFor();}
 async function closeStaff(){await page.locator('#staff-close').click();await staff.waitFor({state:'hidden'});await idle();}
 try{
  await page.setViewportSize({width:1440,height:1000});await page.goto(main.origin+'/');await guide.waitFor();await idle();
  const initial=await session(),fresh=await stats();
  ok(initial.staff.identityRequired===true&&initial.staff.signInRequired===true,'The actual disk store uses mandatory identity by default.');
  ok(initial.staff.enabled===false&&initial.staff.people.length===0&&initial.manager.configured===false&&initial.settings.configured===false,'First run starts with no owner, employee, enabled staff or store settings.');
  ok(fresh.freshProof.directoryAbsentBeforeBoot&&!fresh.freshProof.staffSeeded&&!fresh.freshProof.ownerSeeded&&!fresh.freshProof.customApi,'No identity fixture or custom API conceals the production startup behavior.');
  ok(await page.locator('#sg-start').isVisible()&&await page.locator('#sg-connect').isVisible(),'First run automatically presents first register and join existing store choices.');
  ok(!await entry.isVisible(),'A new store is not trapped behind the employee PIN screen.');
  ok(!fresh.hasPin&&!fresh.configured&&fresh.files.length===0,'Merely opening the welcome screen creates no store or business records.');
  await page.screenshot({path:'output/playwright/startup261-welcome-desktop.png'});
  await page.setViewportSize({width:390,height:844});await page.screenshot({path:'output/playwright/startup261-welcome-small.png'});
  ok(await guide.evaluate(n=>{const r=n.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1;}),'Setup fits a small screen without clipping its outer edges.');
  ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'The initial setup does not make the whole page scroll sideways.');
  await page.setViewportSize({width:1440,height:1000});await page.locator('#sg-start').click();await page.locator('#sg-store-form').waitFor();
  const values={'sg-store-name':'Synthetic First Launch Store','sg-store-street':'456 Example Avenue','sg-store-city':'Modesto','sg-store-state':'CA','sg-store-zip':'95354','sg-store-contact-name':'Synthetic Owner','sg-store-phone':'2095550100','sg-store-pin':'824691','sg-store-pin-confirm':'824690'};
  for(const[id,value]of Object.entries(values))await page.locator('#'+id).fill(value);await page.locator('#sg-store-save').click();await idle();
  ok(!(await stats()).hasPin,'Mismatched owner PINs are caught before protected setup is saved.');
  await page.locator('#sg-store-pin-confirm').fill('824691');await page.locator('#sg-store-save').click();await idle();await setupReady();
  const saved=await stats();ok(saved.configured&&saved.hasPin&&saved.settingsCipher==='windows-dpapi-current-user-v1','Store details and owner PIN save using actual Windows protected disk storage.');
  ok((await session()).staff.current===null,'Creating the owner PIN never signs in as an employee.');
  ok(!await page.locator('#sg-store-pin').count()&&!await page.locator('#sg-store-pin-confirm').count(),'Owner PIN inputs are removed after saving.');
  const denied=await request('/api/register/state');ok(denied.status===409&&denied.body.code==='STAFF_SETUP_REQUIRED','Even an unlocked owner cannot use register work before employee identity is configured.');
  ok(!await page.locator('#sg-next').isVisible()&&await page.locator('#sg-staff-setup').isVisible(),'The next action clearly asks for employee setup instead of opening an empty register.');
  await guide.locator('[data-step="register"]').click();await idle();ok(await page.locator('#sg-staff-setup').isVisible(),'Setup navigation also keeps the first employee prerequisite clear.');
  await restart();await page.locator('#sg-unlock-pin').waitFor();
  ok(await guide.isVisible()&&!await entry.isVisible(),'Interrupted configured setup automatically resumes the guide after a real protected-store reopen.');
  ok(!await page.locator('#sg-store-street').count(),'Interrupted setup hides private store details until the owner unlocks.');
  await ownerUnlock();await setupReady();ok((await session()).staff.current===null,'Owner unlock resumes setup without inventing an employee sign-in.');
  await page.locator('#sg-staff-setup').click();await staff.waitFor();const addPerson=staff.locator('button').filter({hasText:/^Add a person$/});await addPerson.waitFor();await addPerson.scrollIntoViewIfNeeded();
  // Playwright's role filter chooses the last DOM modal rather than Chromium's top layer.
  // Use an ordinary actionability-checked click, and verify Chromium AX plus keyboard focus.
  const cdp=await context.newCDPSession(page),ax=await cdp.send('Accessibility.getFullAXTree');accessibilityProof=ax.nodes.filter(n=>n.role?.value==='button'&&n.name?.value==='Add a person').map(n=>({name:n.name.value,role:n.role.value,ignored:n.ignored,ignoredReasons:n.ignoredReasons}));await cdp.detach();
  ok(accessibilityProof.some(n=>n.ignored===false),'Chromium exposes Add a person to assistive technology in the active child window.');
  await page.keyboard.press('Tab');ok(await page.evaluate(()=>!!document.activeElement?.closest('#staff-dialog')),'Keyboard Tab stays inside the active employee setup window.');
  ok(await addPerson.isVisible()&&await addPerson.isEnabled()&&await addPerson.evaluate(n=>{const r=n.getBoundingClientRect();return !n.closest('[inert],[aria-hidden="true"]')&&n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),'The employee setup button is visible, enabled and receives real pointer hits.');
  await addPerson.click();await page.locator('#staff-name').fill('Synthetic First Employee');await page.locator('#staff-new-pin').fill('246810');await staff.locator('button').filter({hasText:/^Save person$/}).click();await staff.getByText('Synthetic First Employee',{exact:true}).waitFor();
  ok(!await page.locator('#staff-new-pin').count(),'Saving the first employee clears the personal setup PIN.');
  await page.locator('#staff-enabled').check();await staff.locator('button').filter({hasText:/^Save staff settings$/}).click();await idle();await closeStaff();await page.locator('#sg-staff-sign-in').waitFor();
  const team=await session();ok(team.staff.enabled&&team.staff.people.length===1&&team.staff.current===null,'The first named employee is active and required sign-in is enabled without impersonation.');
  await page.locator('#sg-staff-sign-in').click();await entry.waitFor();await page.locator('#staff-entry-pin').fill('2468');await page.locator('#staff-entry-back').click();await entry.waitFor({state:'hidden'});await idle();
  ok(await guide.isVisible(),'The guided PIN screen has a clear return to setup.');
  ok(!await page.locator('#staff-entry-pin').count()||(await page.locator('#staff-entry-pin').inputValue())==='','Returning from guided sign-in clears a partially entered employee PIN.');
  await page.locator('#sg-staff-sign-in').click();await page.locator('#staff-entry-pin').waitFor();await page.locator('#staff-entry-pin').fill('2468');await page.keyboard.press('Escape');await entry.waitFor({state:'hidden'});await idle();ok(await guide.isVisible()&&(!await page.locator('#staff-entry-pin').count()||(await page.locator('#staff-entry-pin').inputValue())===''),'Escape from guided sign-in safely returns to setup and clears the unfinished PIN.');
  await page.locator('#sg-staff-sign-in').click();await page.locator('#staff-entry-pin').waitFor();await page.locator('#staff-entry-pin').fill('246810');await page.locator('#staff-entry-submit').click();await idle();await page.locator('#sg-open-task').waitFor();
  ok((await session()).staff.current?.name==='Synthetic First Employee','Actual personal PIN sign-in identifies the first employee.');
  ok(await guide.getByRole('heading',{name:'Review prices and tax',exact:true}).isVisible(),'After signing in, setup advances to prices and tax.');
  await page.locator('#sg-open-task').click();const register=page.locator('#register-dialog');await register.waitFor();await register.locator('button').filter({hasText:/^Save register settings$/}).waitFor();
  ok((await register.innerText()).length>150,'The first register settings task loads useful controls instead of an empty blocked window.');
  const exemptions=register.locator('.register-tax-exempt input');ok(await exemptions.count()===4,'Setup presents all four store-approved tax choices without guessing them.');for(const box of await exemptions.all())await box.check();await register.locator('button').filter({hasText:/^Save register settings$/}).click();await idle();await register.locator('button').filter({hasText:/^Back to setup guide$/}).click();await register.waitFor({state:'hidden'});await idle();
  ok((await session()).register.taxConfigured===true,'Register settings persist through the real identity gate.');
  await page.locator('#sg-later').click();await guide.waitFor({state:'hidden'});await page.locator('#staff-lock').click();await entry.waitFor();
  ok((await stats()).progress.deferred===true,'Finish later explicitly saves the unfinished guide state.');
  await page.reload();await entry.waitFor();await idle();ok(!await guide.isVisible(),'A configured deferred store opens the employee PIN screen on reload.');
  ok(!await page.locator('#staff-entry-back').isVisible(),'An established locked register has no setup-mode return that can bypass the PIN gate.');
  const locked=await request('/api/register/state');ok(locked.status===401||locked.status===403,'Counter data stays denied while the established register is locked.');
  await page.locator('#staff-entry-pin').fill('246810');await page.locator('#staff-entry-submit').click();await entry.waitFor({state:'hidden'});ok((await session()).staff.current?.name==='Synthetic First Employee','Normal employee sign-in works after reload with persisted staff records.');
  await page.goto(join.origin+'/');await guide.waitFor();await idle();const joinBefore=await stats();await page.locator('#sg-close').click();await entry.waitFor();ok(await page.locator('#staff-entry-first-setup').isVisible()&&await page.locator('main').evaluate(n=>n.inert),'Finishing later before saving a store shows an obvious Open setup guide action and keeps the counter locked.');await page.locator('#staff-entry-first-setup').click();await guide.waitFor();await idle();ok(await page.locator('#sg-start').isVisible(),'Open setup guide returns a brand-new register to both first-run choices.');await page.keyboard.press('Escape');await entry.waitFor();ok(await page.locator('#staff-entry-first-setup').isVisible(),'Escape from first-run setup also leaves a clear way to resume.');await page.locator('#staff-entry-first-setup').click();await guide.waitFor();await idle();await page.locator('#sg-connect').click();await page.locator('#store-network-dialog').waitFor();await page.locator('#join-connection-file').waitFor({state:'attached'});
  ok((await page.locator('#store-network-dialog').innerText()).includes('connection file'),'A new additional register can reach simple connection-file instructions.');
  const joinAfter=await stats();ok(!joinAfter.configured&&!joinAfter.hasPin&&joinAfter.files.length===joinBefore.files.length,'Choosing Join existing store creates no replacement store or owner PIN.');
  ok(blocked.length===0&&errors.length===0,'First-run setup has no outside browser request or uncaught page error.');
  const proof=await stats();ok(Object.values(proof.counts).every(n=>n===0),'Setup performs no carrier call, physical print, hardware scan, firewall change or address download.');
  const result={actualFullApp:true,diskProtected:true,realStoreTouched:false,passed:checks.length,checks,errors,blocked,accessibilityProof,coverage:['fresh-default-identity','owner-save','small-layout','partial-disk-reopen','team-create','guided-pin-return','actual-staff-sign-in','tax-settings','established-lock','join-existing-store','early-exit-recovery']};context.__startup261Result=result;return result;
 }catch(error){const result={actualFullApp:true,diskProtected:true,realStoreTouched:false,passed:checks.length,failed:1,error:error.message,checks,errors,blocked,dialogs:await page.locator('dialog[open]').evaluateAll(nodes=>nodes.map(n=>({id:n.id,text:n.innerText,html:n.outerHTML.slice(0,1200),modal:n.matches(':modal'),inert:n.inert,ancestors:[...function*(x){while(x){yield {tag:x.tagName,id:x.id,inert:x.inert,ariaHidden:x.getAttribute('aria-hidden')};x=x.parentElement;}}(n)]}))),staffRoles:{visible:await staff.getByRole('button',{name:'Add a person',exact:true}).count(),includingHidden:await staff.getByRole('button',{name:'Add a person',exact:true,includeHidden:true}).count()},addButtons:await staff.locator('button').evaluateAll(nodes=>nodes.filter(n=>n.textContent.includes('Add a person')).map(n=>({outer:n.outerHTML,display:getComputedStyle(n).display,visibility:getComputedStyle(n).visibility,rect:n.getBoundingClientRect().toJSON(),hit:document.elementFromPoint(n.getBoundingClientRect().x+10,n.getBoundingClientRect().y+10)?.outerHTML.slice(0,300)})))};context.__startup261Result=result;await page.screenshot({path:'output/playwright/startup261-failure.png'}).catch(()=>{});return result;}
}
