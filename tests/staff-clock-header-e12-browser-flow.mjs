async page=>{
 const f=page.context().__clockE12Fixture,checks=[],errors=[],external=[],contexts=[];if(!f?.memoryOnly||!f.strictReleaseChecks)throw Error('Isolated strict TLS fixture required');const ok=(value,label)=>{if(!value)throw Error(label);checks.push(label);},api=(p,path,payload,method=payload===undefined?'GET':'POST')=>p.evaluate(async({path,payload,method})=>await(await import('/connected.mjs')).api(path,payload,method),{path,payload,method});
 async function prepare(p){p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.type()==='beforeunload'?d.accept():d.dismiss());await p.context().route('**/*',r=>f.nodes.some(n=>new URL(r.request().url()).origin===n.origin)?r.continue():(external.push(r.request().url()),r.abort()));}
 async function sign(p,person){await p.locator('#staff-entry-dialog').waitFor();await p.locator('#staff-entry-person').selectOption(person.id);await p.locator('#staff-entry-pin').fill(person.pin);await p.locator('#staff-entry-submit').click();await p.locator('#staff-entry-dialog').waitFor({state:'hidden'});await p.waitForFunction(()=>!document.getElementById('staff-header-clock-action')?.disabled);}
 async function lock(p){await p.evaluate(()=>document.getElementById('staff-lock').click());await p.waitForFunction(async()=>document.querySelector('#staff-entry-dialog')?.open&&document.querySelector('#staff-entry-dialog').getAttribute('aria-busy')!=='true'&&!(await fetch('/api/staff/state').then(r=>r.json())).current);}
 const phase=(p,name)=>p.waitForFunction(name=>document.getElementById('staff-clock-header')?.dataset.clockPhase===name&&!document.getElementById('staff-header-clock-action')?.disabled,name);
 async function clock(p,action){const state=await api(p,'/api/staff/state');return api(p,'/api/staff/clock',{requestId:crypto.randomUUID(),action,expectedStaffId:state.current.id,expectedShiftId:state.current.shift?.id||null});}
 try{await prepare(page);await page.goto(f.nodes[0].origin+'/');await sign(page,f.people[0]);await phase(page,'out');ok((await api(page,'/api/staff/state')).current.shift===null,'Signing in shows Clocked out and never invents a shift');await page.locator('#destination').fill('95354');await page.locator('#destination').press('Enter');ok((await api(page,'/api/staff/state')).current.shift===null,'Enter in an ordinary counter field never clocks anyone in');
  const clockButton=page.locator('#staff-header-clock-action');
  let unlock,acknowledge;
  const savedResponse=new Promise(resolve=>acknowledge=resolve);
  const gate=new Promise(resolve=>unlock=resolve);
  await page.route('**/api/staff/clock',async route=>{
    const response=await route.fetch();
    acknowledge(response.status());
    await gate;
    await route.fulfill({response});
  },{times:1});
  await clockButton.focus();
  await clockButton.press('Enter');
  try {
    ok(await Promise.race([savedResponse,page.waitForTimeout(8000).then(()=>0)])===200,'Clock in is saved while its response is held');
    await page.evaluate(()=>document.dispatchEvent(new CustomEvent('shipsimple:shared-update',{detail:{domains:['staff']}})));
    ok(await clockButton.isDisabled(),'A shared update cannot make the clock button available before its own reply');
  } finally {unlock();}
  await phase(page,'working');
  ok((await clockButton.innerText()).trim()==='Time clock','A shared update during a confirmed clock action does not demand another receipt check');
  let saved=await api(page,'/api/staff/state');ok(!!saved.current.shift&&await page.locator('#staff-current-name').innerText()===f.people[0].name,'Focused Clock in button creates the actual named shift once');const shiftId=saved.current.shift.id;await page.locator('#staff-header-clock-action').click();
  const startBreak=page.locator('#staff-clock-break_start');
  await page.locator('#staff-dialog[open][aria-busy=false]').waitFor();
  const started=page.waitForResponse(r=>r.url().endsWith('/api/staff/clock')&&r.request().method()==='POST',{timeout:25000});
  await startBreak.click();
  const response=await started;
  ok(response.ok(),'Start break is accepted by the saved clock ('+response.status()+')');
  await page.locator('#staff-clock-break_end').waitFor({timeout:25000});
  await page.screenshot({path:'output/playwright/staff-time-break.png'});
  await page.locator('#staff-close').click();await phase(page,'break');ok((await page.locator('#staff-header-clock-status').innerText()).includes('Break ·'),'Saved break elapsed time is visible beside the employee name');await page.locator('#staff-header-clock-action').click();await phase(page,'working');saved=await api(page,'/api/staff/state');ok(saved.current.shift.id===shiftId&&!saved.current.shift.onBreak,'End break shortcut updates the same saved shift');
  const secondContext=await page.context().browser().newContext({ignoreHTTPSErrors:true});contexts.push(secondContext);const second=await secondContext.newPage();await prepare(second);await second.goto(f.nodes[1].origin+'/');await sign(second,f.people[0]);await phase(second,'working');ok((await api(second,'/api/staff/state')).current.shift.id===shiftId,'Same employee at another register sees the original shift');await clock(second,'break_start');await phase(page,'break');ok((await page.locator('#staff-header-clock-status').innerText()).includes('Break ·'),'A break started at another register refreshes this header');await page.locator('#staff-header-clock-action').click();await phase(page,'working');await phase(second,'working');ok(!(await api(second,'/api/staff/state')).current.shift.onBreak,'Ending a break here refreshes the other register without another clock action');
  await lock(page);await sign(page,f.people[1]);await phase(page,'out');let lost=0;await page.route('**/api/staff/clock',async route=>{await route.fetch();lost++;await route.abort('failed');});await page.locator('#staff-header-clock-action').click();await page.getByRole('button',{name:'Check saved clock action',exact:true}).waitFor();await page.unroute('**/api/staff/clock');await page.getByRole('button',{name:'Check saved clock action',exact:true}).click();await phase(page,'working');ok(lost===1&&(await api(page,'/api/staff/time')).shifts.length===1,'Lost accepted Clock in reply resolves the original receipt without duplicate shifts');
  await lock(page);await sign(page,f.people[2]);await phase(page,'out');const ids=[];let first=true;await page.route('**/api/staff/clock',async route=>{ids.push(route.request().postDataJSON().requestId);if(first){first=false;await route.abort('failed');}else await route.continue();});await page.locator('#staff-header-clock-action').click();await page.getByRole('button',{name:'Check saved clock action',exact:true}).waitFor();await page.getByRole('button',{name:'Check saved clock action',exact:true}).click();await page.getByRole('button',{name:'Retry Clock in',exact:true}).waitFor();ok(ids.length===1&&(await api(page,'/api/staff/state')).current.shift===null,'No receipt found does not automatically retry or invent a clock time');await page.getByRole('button',{name:'Retry Clock in',exact:true}).click();await phase(page,'working');ok((await clockButton.innerText()).trim()==='Time clock','Confirmed retry clears the interrupted status');await page.unroute('**/api/staff/clock');ok(ids.length===2&&ids[0]===ids[1]&&(await api(page,'/api/staff/time')).shifts.length===1,'Explicit retry keeps the original request ID and saves exactly one shift');
  const beforeOffline=await api(page,'/api/staff/time');
  // Read both responses to the synthetic offline event before the next live
  // fixture heartbeat can reconnect the page between browser round trips.
  const offline=await page.evaluate(()=>{
    document.body.dataset.hubOffline='true';
    document.dispatchEvent(new CustomEvent('shipsimple:state'));
    return {disabled:document.querySelector('#staff-header-clock-action').disabled,
      message:document.querySelector('#staff-header-clock-status').innerText};
  });
  ok(offline.disabled,'Offline clock controls pause without replaying actions');
  ok(offline.message.includes('offline'),'The header identifies the offline state explicitly');
  await page.evaluate(()=>{document.body.dataset.hubOffline='false';document.dispatchEvent(new CustomEvent('shipsimple:state'));});await phase(page,'working');ok(JSON.stringify((await api(page,'/api/staff/time')).shifts.map(({elapsedMs,workedMs,breakMs,...row})=>row))===JSON.stringify(beforeOffline.shifts.map(({elapsedMs,workedMs,breakMs,...row})=>row)),'Reconnecting never changes saved time records');
  await clock(page,'break_start');await phase(page,'break');let accepted,release,delivered;const ack=new Promise(r=>accepted=r),hold=new Promise(r=>release=r),settled=new Promise(r=>delivered=r);await page.route('**/api/staff/clock',async route=>{const response=await route.fetch();accepted(response.status());await hold;try{await route.fulfill({response});}finally{delivered();}});await page.locator('#staff-header-clock-action').click();ok(await ack===200,'Held End break reply is already one saved original action');await lock(page);await sign(page,f.people[1]);release();await settled;await page.unroute('**/api/staff/clock');await phase(page,'working');ok(await page.locator('#staff-current-name').innerText()===f.people[1].name&&(await api(page,'/api/staff/time')).shifts.length===1,'Late old employee reply cannot replace the new name or alter that employee’s shift');
  for(const width of [1366,1024]){await page.setViewportSize({width,height:768});ok(await page.locator('#counter-shell-topbar').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'Header fits '+width+'px without horizontal clipping');ok(await page.locator('#staff-lock').isVisible()&&await page.locator('#staff-switch').isVisible()&&await page.locator('#staff-header-clock-action').isVisible(),'Name, clock action, Lock and Switch remain reachable at '+width+'px');}await page.screenshot({path:'output/playwright/staff-clock-header-e12.png'});ok(errors.length===0,'Clock status, lost replies, switching and shared updates have no uncaught errors');ok(external.length===0,'No external account, time service or hardware was contacted');return page.context().__clockE12Result={passed:checks.length,checks,controlledChecks:checks.filter(label=>/Lost accepted|No receipt found|Explicit retry|Held End break|Late old employee/.test(label)),errors,external,actualFullApp:true,actualTls:true};
 }catch(error){page.context().__clockE12Result={passed:checks.length,checks,errors,external,failed:1,error:error.message,visible:await page.locator('#staff-dialog').innerText().catch(()=>''),clock:await page.locator('#staff-clock-header').innerText().catch(()=>'')};await page.screenshot({path:'output/playwright/staff-clock-header-e12-failure.png'}).catch(()=>{});throw error;}finally{for(const context of contexts)await context.close();}
}
