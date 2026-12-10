async page=>{
 const counterNav = page.context().counterNavigation;
 const context=page.context(),f=context.__ownerPinRecovery2412Fixture;
 if(!f?.memoryOnly||!f.actualTls||f.nodes.length!==3||f.nodes.some(row=>[4173,4174,4175].includes(Number(new URL(row.origin).port))))throw Error('Use the isolated original three-register fixture');
 const result={passed:0,failed:0,checks:[],controlledChecks:[],controlledPassed:0,errors:[],blocked:[],trace:[],observationOnly:f.before,softwareQualificationEligible:!f.before,actualFullApp:true,actualTls:true,memoryOnly:true,realStoreTouched:false};context.__ownerPinRecovery2412Result=result;
 const ok=(value,label,controlled=false)=>{if(!value)throw Error(label);result.checks.push(label);result.passed=result.checks.length;if(controlled){result.controlledChecks.push(label);result.controlledPassed=result.controlledChecks.length;}};
 const api=(path,payload)=>page.evaluate(async({path,payload})=>(await import('/connected.mjs')).api(path,payload,payload===undefined?'GET':'POST'),{path,payload});
 const attempt=(path,payload)=>page.evaluate(async({path,payload})=>{try{return {ok:true,value:await(await import('/connected.mjs')).api(path,payload,payload===undefined?'GET':'POST')};}catch(error){return {ok:false,status:error.status,code:error.code};}},{path,payload});
 const refresh=()=>page.evaluate(async()=>await(await import('/connected.mjs')).refreshConnectedState({invalidateQuotes:false}));
 const idle=()=>page.waitForFunction(()=>document.getElementById('owner-access-dialog')?.getAttribute('aria-busy')!=='true');
 const recovery=()=>page.locator('#owner-access-dialog'),close=()=>recovery().getByRole('button',{name:'Close',exact:true}),noKey=()=>recovery().getByRole('heading',{name:'No recovery key is set up',exact:true});
 const ownerPosts=[],gates=[];
 page.setDefaultTimeout(15000);page.on('pageerror',error=>result.errors.push(error.message));
 page.on('request',request=>{const url=new URL(request.url());if(request.method()==='POST'&&url.pathname.startsWith('/api/owner-security/'))ownerPosts.push(url.pathname);});
 await context.route('**/*',route=>f.nodes.some(row=>new URL(route.request().url()).origin===row.origin)?route.continue():(result.blocked.push(new URL(route.request().url()).origin),route.abort()));
 async function bounded(promise,label){let deadline;return Promise.race([promise,new Promise((_,reject)=>deadline=setTimeout(()=>reject(Error(label+' did not settle within fifteen seconds')),15000))]).finally(()=>clearTimeout(deadline));}
 async function heldStatus({beforeFetch=false,lose=false}={}){
  let enter,release,finish,count=0;const entered=new Promise(resolve=>enter=resolve),gate=new Promise(resolve=>release=resolve),finished=new Promise(resolve=>finish=resolve),evidence={beforeFetch,lose,requests:0};
  const handler=async route=>{if(route.request().method()!=='GET'||++count!==1)return route.continue();evidence.requests=count;
   try{if(beforeFetch){enter({intercepted:true});await gate;await route.abort('aborted');evidence.cancelledBeforeFetch=true;return;}
    const response=await route.fetch();evidence.httpStatus=response.status();evidence.originalBody=await response.json();enter({status:response.status(),body:evidence.originalBody});await gate;
    if(lose){await route.abort('failed');evidence.deliberatelyLost=true;}else{try{await route.fulfill({response});evidence.delivered=true;}catch(error){evidence.cancelledDelivery=error.message;}}
   }catch(error){evidence.transportError=error.message;enter({error:error.message});}finally{finish();}
  };
  await page.route('**/api/owner-security/recovery-status',handler);const held={entered,release,evidence,async done(){release();await bounded(finished,'Original held recovery status');await page.unroute('**/api/owner-security/recovery-status',handler);result.trace.push(evidence);}};gates.push(held);return held;
 }
 async function responsive(){const before=await page.evaluate(()=>({ticks:window.__ownerPinRecovery2412Ticks,events:window.__ownerPinRecovery2412OpenEvents.length}));await page.waitForTimeout(200);return page.evaluate(before=>window.__ownerPinRecovery2412Ticks>before.ticks&&window.__ownerPinRecovery2412OpenEvents.length-before.events<4,before);}
 async function managerFromPin(){await page.locator('#staff-entry-store-settings').click();await page.locator('#manager-dialog').waitFor();await page.locator('#unlock-pin').waitFor();}
 async function openNoKey(){await page.locator('#owner-forgot-pin').click();await noKey().waitFor();await idle();}
 async function closeRecovery(){await close().click();await recovery().waitFor({state:'hidden'});}
 async function closeManager(){await page.locator('#manager-close').click();await page.locator('#manager-dialog').waitFor({state:'hidden'});}
 try{
  await page.goto(f.nodes[0].origin+'/');await page.locator('#staff-entry-dialog').waitFor();
  await page.evaluate(()=>{window.__ownerPinRecovery2412Ticks=0;window.__ownerPinRecovery2412OpenEvents=[];window.__ownerPinRecovery2412Timer=setInterval(()=>window.__ownerPinRecovery2412Ticks++,50);window.__ownerPinRecovery2412Observer=new MutationObserver(records=>{for(const record of records)if(record.target instanceof HTMLDialogElement&&window.__ownerPinRecovery2412OpenEvents.length<200)window.__ownerPinRecovery2412OpenEvents.push({id:record.target.id,open:record.target.open,at:performance.now()});});window.__ownerPinRecovery2412Observer.observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});});
  const initial=await api('/api/session');
  ok(!initial.staff.current&&initial.staff.signInRequired===true&&await page.locator('main').evaluate(node=>node.inert),'A configured store begins at the real employee PIN screen with private counter work inaccessible.');
  await managerFromPin();const first=await heldStatus({beforeFetch:true});await page.locator('#owner-forgot-pin').click();await bounded(first.entered,'First unsigned recovery status');
  ok(first.evidence.beforeFetch&&await recovery().isVisible(),'The actual Forgot owner PIN entry starts its initial recovery-status request without an employee sign-in.',true);
  ok(await close().isEnabled()&&await recovery().locator('.owner-access-body').innerText().then(value=>value.trim().length>0),'The initial recovery read shows helpful loading text and leaves ordinary Close enabled while the network is pending.',true);
  ok(await responsive()&&await recovery().evaluate(node=>node.matches(':modal')),'Unsigned recovery keeps browser timers responsive and its modal stable during the held initial read.',true);
  await page.keyboard.press('Escape');await recovery().waitFor({state:'hidden'});
  ok(await page.locator('#unlock-pin').isEnabled()&&await page.locator('#manager-dialog').isVisible(),'Escape can leave a pending recovery read and returns directly to the locked owner-PIN window.');
  await first.done();await openNoKey();
  ok(await close().isEnabled()&&await responsive(),'Reopening after cancelling a pending read loads the real no-key explanation and working Close control.');
  ok(await recovery().getByLabel('Saved recovery key',{exact:true}).count()===0&&(await recovery().innerText()).includes('no universal recovery PIN'),'A store with no saved recovery key explains the limit and offers no invented recovery credential or reset form.');
  await closeRecovery();
  ok(await page.locator('#unlock-pin').isVisible()&&!(await api('/api/session')).manager.unlocked,'Closing no-key guidance leaves normal owner authentication locked and available.');
  await openNoKey();await page.keyboard.press('Escape');await recovery().waitFor({state:'hidden'});
  ok(await page.locator('#manager-dialog').isVisible()&&ownerPosts.length===0,'Repeated real recovery entry and Escape perform no owner-security mutation.');
  await closeManager();
  const deniedStatus=await attempt('/api/owner-security/status');
  ok(deniedStatus.ok===false&&[401,403].includes(deniedStatus.status),'The anonymous recovery entry does not grant access to private owner-security history.');
  const deniedChange=await attempt('/api/owner-security/change',{requestId:crypto.randomUUID(),expectedEpoch:crypto.randomUUID(),currentPin:f.ownerPin,newPin:'Synthetic forbidden replacement 2412',repeatPin:'Synthetic forbidden replacement 2412',confirmed:true});
  ok(deniedChange.ok===false&&[401,403].includes(deniedChange.status),'Knowing a synthetic current PIN in a request does not bypass the required owner approval for a credential change.');
  ok(await page.locator('#staff-entry-dialog').isVisible()&&await page.locator('main').evaluate(node=>node.inert)&&!(await api('/api/session')).staff.current,'Leaving recovery and settings restores the employee PIN screen without exposing a sale or signing anyone in.');

  await managerFromPin();const old=await heldStatus();await page.locator('#owner-forgot-pin').click();const accepted=await bounded(old.entered,'Accepted original recovery status');
  ok(accepted.status===200&&accepted.body.configured===true&&accepted.body.recoveryReady===false,'A genuine successful original recovery-status response is held before delivery.',true);
  await closeRecovery();await openNoKey();await page.evaluate(()=>window.__ownerPinRecovery2412FreshBody=document.querySelector('#owner-access-dialog .owner-access-body').firstElementChild);
  ok(await recovery().locator('.owner-access-body').evaluate(node=>!!node.firstElementChild)&&await close().isEnabled(),'A new deliberate entry mounts its own real recovery view while an older response remains held.');
  await old.done();await page.waitForTimeout(200);
  ok(await recovery().locator('.owner-access-body').evaluate(node=>node.firstElementChild===window.__ownerPinRecovery2412FreshBody)&&await close().isEnabled()&&await noKey().isVisible()&&await responsive(),'The old accepted response cannot replace, close, disable or freeze the newer recovery view.',true);
  await closeRecovery();const lost=await heldStatus({lose:true});await page.locator('#owner-forgot-pin').click();const lostAccepted=await bounded(lost.entered,'Recovery status selected for transport loss');await lost.done();await recovery().locator('[role=alert]').waitFor();await idle();
  ok(lostAccepted.status===200&&lost.evidence.deliberatelyLost===true,'A recovery read can lose a genuine successful response without substituting a fake server result.',true);
  ok(await close().isEnabled()&&await responsive()&&(await recovery().locator('[role=alert]').innerText()).trim().length>0,'A failed initial read shows a useful error and keeps recovery responsive and easy to close.');
  ok(/connect|network|try|again|offline/i.test(await recovery().innerText())&&await recovery().getByRole('button',{name:/retry|try again/i}).isVisible(),'Failed recovery gives plain connection guidance and a visible retry action.');
  await recovery().getByRole('button',{name:/retry|try again/i}).click();await noKey().waitFor();await idle();
  ok(await close().isEnabled()&&await responsive(),'The real Retry action fetches fresh status and restores the usable no-key screen.');
  ok(!(await api('/api/session')).manager.unlocked&&!(await api('/api/session')).staff.current&&await page.locator('main').evaluate(node=>node.inert),'Retrying public recovery neither signs in an employee nor unlocks owner-only work.');
  await closeRecovery();await closeManager();

  await page.locator('#staff-entry-person').selectOption(f.people[0].id);await page.locator('#staff-entry-pin').fill(f.people[0].pin);await page.locator('#staff-entry-submit').click();await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});
  await api('/api/unlock',{pin:f.ownerPin});await refresh();const originalOwner=await api('/api/owner-security/status');
  await api('/api/register/till/open',{requestId:crypto.randomUUID(),openingCashCents:0,note:'Synthetic opening count for recovery checks'});
  let cart=await api('/api/register/carts',{requestId:crypto.randomUUID()});cart=await api('/api/register/carts/'+cart.id+'/lines',{requestId:crypto.randomUUID(),expectedRevision:cart.revision,itemId:f.items[1].id,quantity:1});
  const snapshot=async()=>{const value={cart:await api('/api/register/carts/'+cart.id),catalog:(await api('/api/register/catalog?costs=1')).items,sales:(await api('/api/register/sales')).sales,till:await api('/api/register/till'),people:(await api('/api/staff/admin')).people};if(!Array.isArray(value.cart?.lines)||!Array.isArray(value.catalog)||!Array.isArray(value.sales)||!Array.isArray(value.people))throw Error('Complete original financial and staff projections required');return value;};
  const original=await snapshot();await page.evaluate(async cartId=>await(await import('/register-ui.mjs')).openRegister({cartId}),cart.id);await page.locator('#register-cash-received').waitFor();await page.locator('#register-cash-received').fill('25.00');
  await api('/api/lock',{});await refresh();await page.evaluate(async()=>await(await import('/connected.mjs')).openManager());await openNoKey();
  ok(await close().isEnabled()&&await responsive()&&(await api('/api/session')).staff.current.id===f.people[0].id,'Recovery also opens normally for the actual signed-in employee while their genuine unpaid cash sale remains pending.');
  await closeRecovery();await closeManager();
  const line=page.locator('#register-dialog .register-line').filter({has:page.locator('[data-discount-line="'+original.cart.lines[0].id+'"]')});
  ok(await line.count()===1&&await line.locator('strong').first().innerText()===original.cart.lines[0].name&&await page.locator('#register-cash-received').inputValue()==='25.00','Leaving signed-in recovery returns to the exact original cart line and keeps the unsent $25.00 cash typing.');
  const wrong=await attempt('/api/owner-security/recover',{requestId:crypto.randomUUID(),recoveryKey:'SSRK-SYNTHETIC-INCORRECT-KEY-NEVER-VALID',newPin:'Synthetic invalid-key replacement 2412',repeatPin:'Synthetic invalid-key replacement 2412',confirmed:true});
  ok(wrong.ok===false&&wrong.status===401&&wrong.code==='owner_recovery_invalid','The real server refuses a wrong or unavailable recovery key without replacing owner access.');
  await api('/api/unlock',{pin:f.ownerPin});await refresh();const afterOwner=await api('/api/owner-security/status');
  ok(JSON.stringify(originalOwner)===JSON.stringify(afterOwner),'The original owner PIN still works and every owner credential, recovery and audit projection is unchanged after entry, cancellation and rejected recovery.');
  const final=await snapshot();
  ok(JSON.stringify(original)===JSON.stringify(final)&&await page.locator('#register-cash-received').inputValue()==='25.00','All recovery paths preserve exact original cart, inventory, staff, saved sales, drawer and unsaved cash-entry data.');
  await page.locator('#register-dialog > .dialog-heading .close-button').click();await page.locator('#register-dialog').waitFor({state:'hidden'});await counterNav.open(page,'register');await page.locator('#register-cash-received').waitFor();
  ok(await line.count()===1&&await page.locator('#register-cash-received').inputValue()==='25.00'&&JSON.stringify(await api('/api/register/carts/'+cart.id))===JSON.stringify(original.cart),'Ordinary register Close and its real counter entry recover the same unpaid sale and unsent cash typing after the whole recovery workflow.');
  ok(result.errors.length===0&&result.blocked.length===0&&ownerPosts.filter(path=>path==='/api/owner-security/recover').length===1,'The focused workflow has no uncaught script error, external request or duplicate recovery submission.');
  await page.screenshot({path:'output/playwright/'+f.label+'-final.png'});
 }catch(error){result.failed=1;result.error=error.stack;await page.screenshot({path:'output/playwright/'+f.label+'-failure.png'}).catch(()=>{});}
 finally{for(const gate of gates)gate.release();await page.evaluate(()=>{clearInterval(window.__ownerPinRecovery2412Timer);window.__ownerPinRecovery2412Observer?.disconnect();}).catch(()=>{});result.trace.push(await page.evaluate(()=>({openEvents:window.__ownerPinRecovery2412OpenEvents||[],heartbeatTicks:window.__ownerPinRecovery2412Ticks||0})).catch(()=>({unavailable:true})));}
 return result;
}
