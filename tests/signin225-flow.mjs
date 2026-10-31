async page=>{
 const context=page.context(),f=context.__signin225Fixture,result={passed:0,failed:0,controlledPassed:0,controlledChecks:[],checks:[],errors:[],blocked:[],geometry:[],actualFullApp:true,memoryOnly:true,realStoreTouched:false};context.__signin225Result=result;
 const ok=(v,label)=>{if(!v)throw Error(label);result.passed++;result.checks.push(label);};
 await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===f.origin||u.protocol==='data:')return route.continue();result.blocked.push(u.origin);return route.abort();});page.on('pageerror',e=>result.errors.push(e.message));page.setDefaultTimeout(10000);
 const call=(path,payload)=>page.evaluate(async({path,payload})=>{try{return {status:200,body:await(await import('/connected.mjs')).api(path,payload,payload===undefined?'GET':'POST')};}catch(e){return {status:e.status,code:e.code};}},{path,payload}),refresh=()=>page.evaluate(async()=>await(await import('/connected.mjs')).refreshConnectedState({invalidateQuotes:false}));
 const pin=()=>page.locator('#staff-entry-pin'),pad=key=>page.locator('[data-pin-key="'+key+'"]'),entry=page.locator('#staff-entry-dialog');
 async function digits(value){for(const d of value)await pad(d).click();}
 async function sign(index=0){await entry.waitFor();await page.locator('#staff-entry-person').selectOption(f.people[index].id);await pin().fill(f.people[index].pin);await page.locator('#staff-entry-submit').click();await entry.waitFor({state:'hidden'});}
 try{
  await entry.waitFor();await page.setViewportSize({width:1366,height:768});
  ok((await entry.innerText()).includes(f.branding.name),'The entrance retains the saved company name');
  ok(await entry.locator('.si-welcome-logo').count()===1,'The saved company logo has its own clear space');
  ok(await page.locator('#staff-entry-owner').innerText()==='Manage employees','Employee setup is a quiet clearly named owner link');
  ok(!(await entry.innerText()).includes('Owner: staff setup'),'The old owner-button wording is removed');
  ok(await page.locator('#staff-entry-owner').evaluate(n=>getComputedStyle(n).backgroundColor==='rgba(0, 0, 0, 0)'&&getComputedStyle(n).boxShadow==='none'),'Owner setup has a calm link style instead of a large primary button');
  ok(await page.locator('#staff-entry-submit').innerText()==='Sign in','The main sign-in action remains explicit');
  ok(await pin().getAttribute('type')==='password','PIN digits stay masked');
  ok(await page.locator('.sg-entry-keypad button').count()===12,'The number pad offers digits, Clear and Delete');
  ok(await page.locator('.sg-entry-keypad button').evaluateAll(nodes=>nodes.every(n=>n.type==='button')),'Number-pad keys cannot accidentally submit the form');
  await pad('1').click();ok(await pin().inputValue()===''&&(await page.locator('#staff-entry-error').innerText()).includes('Choose your name'),'Typing on the pad first asks for an employee without entering another person');
  await page.locator('#staff-entry-person').selectOption(f.people[0].id);await digits('123');await pad('backspace').click();ok(await pin().inputValue()==='12','Delete removes only the last PIN digit');await pad('clear').click();ok(await pin().inputValue()===''&&await page.locator('#staff-entry-person').inputValue()===f.people[0].id,'Clear empties the PIN while keeping the chosen employee');
  await digits('1234');await page.locator('#staff-entry-person').selectOption(f.people[1].id);ok(await pin().inputValue()==='','Choosing another employee clears the previous PIN');
  await page.locator('#staff-entry-person').selectOption(f.people[0].id);await digits('000000');await page.locator('#staff-entry-submit').click();await page.locator('#staff-entry-error').waitFor();ok(await entry.isVisible()&&await pin().inputValue()==='','An incorrect PIN leaves the register locked and clears its digits');
  await digits(f.people[0].pin);ok(await entry.isVisible(),'A complete PIN does not automatically sign anyone in');await page.locator('#staff-entry-submit').click();await entry.waitFor({state:'hidden'});ok(await page.locator('#staff-current-name').innerText()===f.people[0].name,'The on-screen pad signs in the exact selected employee');
  ok((await call('/api/signin225/status')).body.staffShifts.length===0,'Signing in does not invent a clock-in or shift');
  await page.locator('#staff-lock').click();await entry.waitFor();ok(await pin().inputValue()==='','Lock returns to a fresh masked PIN field');
  await page.locator('#staff-entry-person').selectOption(f.people[0].id);await pin().fill('123456');await page.locator('#staff-entry-owner').click();await page.locator('#manager-dialog').waitFor();ok(await pin().inputValue()==='','Opening employee management clears the unfinished employee PIN');
  ok(await page.locator('#manager-dialog input[type=password]').count()>=1,'Manage employees still opens the actual owner-PIN gate');
  await call('/api/unlock',{pin:f.ownerPin});await refresh();await page.locator('#staff-dialog').waitFor();await page.locator('#staff-enabled').waitFor();ok((await page.locator('#staff-dialog').innerText()).includes('employee PINs'),'Correct owner access opens protected employee setup');await page.locator('#staff-close').click();await entry.waitFor();
  ok(await entry.isVisible()&&await pin().inputValue()==='','Closing owner setup returns to clean employee sign-in');
  await call('/api/lock',{});await refresh();
  for(const [width,height,theme]of [[1366,768,'light'],[1366,768,'dark'],[900,768,'light'],[900,768,'dark'],[1440,900,'light'],[1440,900,'dark'],[620,900,'light'],[620,900,'dark'],[320,900,'light'],[320,900,'dark']]){
   await page.setViewportSize({width,height});await page.evaluate(theme=>{document.documentElement.dataset.counterTheme=theme;document.documentElement.dataset.counterLarge=String(innerWidth===1440);},theme);await page.waitForTimeout(80);
   const g=await page.evaluate(()=>{const d=document.getElementById('staff-entry-dialog'),r=d.getBoundingClientRect(),keys=[...d.querySelectorAll('.sg-pin-key')].map(n=>({r:n.getBoundingClientRect(),clip:n.scrollWidth>n.clientWidth+1})),sign=document.getElementById('staff-entry-submit').getBoundingClientRect(),owner=document.getElementById('staff-entry-owner').getBoundingClientRect();return {x:r.x,right:r.right,top:r.top,bottom:r.bottom,overflow:d.scrollWidth>d.clientWidth+1,keysFit:keys.every(k=>!k.clip&&k.r.width>=40&&k.r.height>=40),submitFits:sign.right<=r.right&&sign.left>=r.left,ownerFits:owner.right<=r.right&&owner.left>=r.left,signVisible:sign.bottom<=innerHeight&&sign.top>=0};});result.geometry.push({width,height,theme,...g});
   ok(g.x>=0&&g.right<=width+1&&!g.overflow,'PIN layout stays inside '+width+'px '+theme);
   ok(g.keysFit,'Number-pad keys are readable and comfortable at '+width+'px '+theme);
   ok(g.submitFits&&g.ownerFits,'Sign-in and owner actions align at '+width+'px '+theme);
   if(width>=900)ok(g.signVisible,'Sign in stays visible without scrolling at '+width+'px '+theme);
  }
  await page.setViewportSize({width:1366,height:768});await page.evaluate(()=>document.documentElement.dataset.counterTheme='light');await page.screenshot({path:'output/playwright/signin225-desktop.png'});await page.setViewportSize({width:620,height:900});await page.evaluate(()=>document.documentElement.dataset.counterTheme='dark');await page.screenshot({path:'output/playwright/signin225-dark-narrow.png'});
  await page.setViewportSize({width:1366,height:900});await sign(1);await page.locator('#staff-lock').click();await entry.waitFor();await page.locator('#staff-entry-person').selectOption(f.people[0].id);await pin().fill(f.people[0].pin);await pin().press('Enter');await entry.waitFor({state:'hidden'});ok(await page.locator('#staff-current-name').innerText()===f.people[0].name,'Keyboard Enter still signs in the correct employee');
  const s=(await call('/api/signin225/status')).body;ok(JSON.stringify(s.original)===JSON.stringify(s.preserved),'The new entrance leaves sales, drawers, inventory, customer records and saved work unchanged');ok(s.external===0&&s.smtpSend===0&&!s.counters.purchases&&!s.counters.prints,'Sign-in checks use no outside service, carrier purchase or printer');ok(!result.errors.length&&!result.blocked.length,'The entrance has no browser errors or outside requests');
 }catch(e){result.failed++;result.error=e.stack;await page.screenshot({path:'output/playwright/signin225-failure.png'});}return result;
}
