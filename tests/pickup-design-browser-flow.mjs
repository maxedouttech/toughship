async page=>{
 const f=page.context().__package223Fixture,result={passed:0,controlledPassed:0,checks:[],errors:[],outside:[],failed:0},ok=(v,label)=>{if(!v)throw Error(label);result.passed++;result.checks.push(label);};page.context().__package223Result=result;if(!f?.memoryOnly||!f.requireStaffIdentity)throw Error('Disposable full-app fixture required');
 await page.context().route('**/*',route=>new URL(route.request().url()).origin===f.origin?route.continue():(result.outside.push(route.request().url()),route.abort()));page.on('pageerror',error=>result.errors.push(error.message));page.setDefaultTimeout(12000);
 const call=(path,payload)=>page.evaluate(async({path,payload})=>{try{return {status:200,body:await(await import('/connected.mjs')).api(path,payload,payload===undefined?'GET':'POST')};}catch(e){return {status:e.status,code:e.code,error:e.message};}},{path,payload});
 const idle=()=>page.waitForFunction(()=>![...document.querySelectorAll('dialog[open]')].some(n=>n.getAttribute('aria-busy')==='true'));
 const sign=async i=>{await page.locator('#staff-entry-dialog').waitFor();await page.locator('#staff-entry-person').selectOption(f.people[i].id);await page.locator('#staff-entry-pin').fill(f.people[i].pin);await page.locator('#staff-entry-submit').click();await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});await idle();};
 const fit=()=>page.locator('#package-board-dialog').evaluate(n=>n.scrollWidth<=n.clientWidth+2&&n.getBoundingClientRect().right<=innerWidth&&n.getBoundingClientRect().bottom<=innerHeight);
 const hit=selector=>page.locator(selector).evaluate(n=>{const r=n.getBoundingClientRect(),at=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return n===at||n.contains(at);});
 try{
  await page.setViewportSize({width:1440,height:1000});await page.goto(f.origin+'/');await sign(0);
  for(const item of [
   {type:'dropoff',customerName:'Marina Ellis',carrier:'ups',packageCount:2,trackingNumbers:['DESIGN-UPS-BOX-1','DESIGN-UPS-BOX-2']},
   {type:'dropoff',customerName:'Daniel Morgan',carrier:'ups',packageCount:1,trackingNumbers:['DESIGN-UPS-BOX-3']},
   {type:'dropoff',customerName:'Elena Garcia',carrier:'fedex',packageCount:1,trackingNumbers:['DESIGN-FEDEX-1']},
   {type:'shipment',customerName:'Needs packing customer',carrier:'ups',packageCount:2,packedBy:'store'}]){const saved=await call('/api/operations/intakes',item);ok(saved.status===200,'Disposable intake saved for '+item.customerName);}
  await page.locator('#station-pickups').click();await page.locator('#pkg-choose-ups').waitFor();
  ok(await page.locator('.pkg-carrier-choices button').count()===4,'Carrier pickup offers four clear carrier buttons');
  ok(await page.locator('[data-select-intake]').count()===0,'No boxes can be selected before choosing a carrier');
  ok(await page.locator('.pkg-ready-total strong').innerText()==='4 boxes','Ready total is clearly labeled across all carriers');
  ok(await page.locator('.pkg-steps [aria-current=step]').innerText().then(s=>s.includes('Choose carrier')),'The first step shows the next action');
  await page.locator('#pkg-choose-ups').click();await page.waitForFunction(()=>document.querySelectorAll('[data-select-intake]').length===2);
  ok(await page.locator('#pkg-carrier').inputValue()==='ups','Carrier cards update the original saved filter');
  ok(await page.locator('#pkg-choose-ups').getAttribute('aria-pressed')==='true','Chosen carrier has an explicit selected state');
  ok(await page.locator('.pkg-attention-heading').innerText().then(s=>s.includes('Check these before pickup')),'Unready packages have a separate clear section');
  ok(await page.locator('.pkg-tracking-details:not([open])').count()===3,'Long tracking numbers stay out of the main scanning path');
  await page.waitForTimeout(350);await page.screenshot({path:'output/playwright/pickup-design-desktop.png'});await page.evaluate(()=>document.documentElement.dataset.counterTheme='dark');await page.waitForTimeout(350);await page.screenshot({path:'output/playwright/pickup-design-desktop-dark.png'});await page.evaluate(()=>document.documentElement.dataset.counterTheme='light');await page.waitForTimeout(350);
  await page.locator('#pkg-select-ready').click();
  ok(await page.locator('[data-select-intake]:checked').count()===2,'Select-ready includes both complete customer groups');
  ok(await page.locator('.pkg-package.is-selected').count()===2,'Selected package cards are visually marked');
  ok(await page.locator('#pkg-selection-total').innerText().then(s=>s.includes('3 boxes selected')&&s.includes('2 customer groups for UPS')),'Selection tray counts boxes and customer groups separately');
  ok(await hit('#pkg-review-pickup')&&await hit('#pkg-close'),'Review and Back remain clickable without scrolling');
  await page.locator('#pkg-clear-selection').click();ok(await page.locator('[data-select-intake]:checked').count()===0,'Clear selection unticks every selected group');
  await page.locator('[data-select-intake]').first().focus();await page.keyboard.press('Space');ok(await page.locator('[data-select-intake]:checked').count()===1,'Keyboard Space selects a complete customer group');
  await page.locator('#pkg-choose-fedex').click();await page.waitForFunction(()=>document.querySelectorAll('[data-select-intake]').length===1);
  ok(await page.locator('[data-select-intake]:checked').count()===0&&!await page.locator('#pkg-review-pickup').isEnabled(),'Switching carriers clears incompatible selection');
  await page.locator('#pkg-choose-ups').click();await page.waitForFunction(()=>document.querySelectorAll('[data-select-intake]').length===2);
  for(const width of [1440,820,620,320])for(const theme of ['light','dark'])for(const large of [false,true]){
   await page.setViewportSize({width,height:1000});await page.evaluate(({theme,large})=>{document.documentElement.dataset.counterTheme=theme;document.documentElement.dataset.counterLarge=String(large);},{theme,large});await page.waitForTimeout(350);
   ok(await fit(),`Pickup list fits ${width}px ${theme} ${large?'large':'standard'} text`);
   ok(await hit('#pkg-close')&&await hit('#pkg-review-pickup'),`Header and review tray remain separate at ${width}px ${theme} ${large?'large':'standard'}`);
  }
  await page.setViewportSize({width:1440,height:1000});await page.evaluate(()=>{document.documentElement.dataset.counterTheme='light';document.documentElement.dataset.counterLarge='false';});
  await page.locator('#pkg-select-ready').click();await page.screenshot({path:'output/playwright/pickup-design-selected.png'});await page.locator('#pkg-review-pickup').click();await page.locator('#pkg-actual-count').waitFor();
  ok(await page.locator('.pkg-review-group').count()===2,'Review shows the original two customer groups');ok(await hit('#pkg-save-pickup'),'Final Record action remains visible in the fixed review tray');await page.setViewportSize({width:1366,height:768});await page.waitForTimeout(350);ok(await fit()&&await hit('#pkg-save-pickup'),'Final Record action remains visible on a standard768px-high counter screen');await page.setViewportSize({width:1440,height:1000});await page.waitForTimeout(350);
  ok(await page.locator('#pkg-expected-count').innerText().then(s=>s.includes('3 boxes')),'Expected physical box count is easy to see');
  ok(await page.locator('#pkg-actual-count').inputValue()==='','Staff must count physical boxes rather than accept a prefilled number');await page.locator('#pkg-save-pickup').click();ok((await call('/api/package223/status')).body.requests.filter(r=>r.path==='/api/operations/pickups/commit').length===0,'Fixed-footer submit keeps native required-count validation');await page.locator('#pkg-actual-count').fill('3');await page.locator('#pkg-actual-count').press('Enter');ok((await call('/api/package223/status')).body.requests.filter(r=>r.path==='/api/operations/pickups/commit').length===0,'Keyboard Enter keeps the physical-collection checkbox required');
  await page.locator('#pkg-actual-count').fill('2');await page.locator('#pkg-pickup-confirmed').check();await page.locator('#pkg-pickup-note').fill('Driver: Jordan');await page.locator('#pkg-save-pickup').click();await page.locator('#pkg-message').waitFor();
  ok((await page.locator('#pkg-message').innerText()).includes('This pickup lists 3 boxes'),'Mismatched physical count has a clear correction message');
  ok(await page.locator('#pkg-pickup-note').inputValue()==='Driver: Jordan','A correction keeps the driver note');ok(await hit('#pkg-save-pickup'),'Count correction leaves Record action visible without scrolling');
  await page.locator('#pkg-actual-count').fill('3');await page.screenshot({path:'output/playwright/pickup-design-review.png'});
  await page.locator('#pkg-close').focus();await call('/api/staff/sign-out',{});await page.evaluate(async()=>await(await import('/connected.mjs')).refreshConnectedState({invalidateQuotes:false}));await page.locator('#staff-entry-dialog').waitFor();ok(!await page.locator('#package-board-dialog').isVisible(),'Lock hides the review and private tracking details');
  await sign(1);await page.locator('#pkg-actual-count').waitFor();ok(await page.locator('#pkg-actual-count').inputValue()==='3'&&await page.locator('#pkg-pickup-note').inputValue()==='Driver: Jordan','Switching employees keeps the unfinished physical count and note');ok(!await page.locator('#pkg-pickup-confirmed').isChecked(),'New employee must confirm the collection again');
  await page.locator('#pkg-pickup-confirmed').check();await call('/api/package223/interrupt',{});await page.locator('#pkg-actual-count').press('Enter');await page.getByRole('button',{name:'Check saved pickup',exact:true}).waitFor();await page.getByRole('button',{name:'Check saved pickup',exact:true}).click();await page.locator('#pkg-receipt').waitFor();await idle();
  ok(await page.locator('.pkg-success').innerText().then(s=>s.includes('3 boxes handed to UPS')&&s.includes('saved')),'Success state clearly shows saved box count and carrier');
  ok(await page.locator('#pkg-receipt').innerText().then(s=>s.includes(f.people[1].name)&&s.includes('Driver: Jordan')),'Saved receipt records the completing employee and original driver note');
  const state=(await call('/api/package223/status')).body;ok(state.requests.filter(r=>r.path==='/api/operations/pickups/commit').length===2,'One rejected count and one saved pickup write; recovery makes no additional write');
  await page.screenshot({path:'output/playwright/pickup-design-receipt.png'});
  for(const width of [1440,620,320])for(const theme of ['light','dark']){
   await page.setViewportSize({width,height:1000});await page.evaluate(theme=>document.documentElement.dataset.counterTheme=theme,theme);ok(await fit(),`Saved pickup receipt fits ${width}px ${theme}`);ok(await hit('#pkg-close')&&await hit('#pkg-print-pickup'),`Back and Print remain clickable at ${width}px ${theme}`);
  }
  await page.screenshot({path:'output/playwright/pickup-design-receipt-narrow.png'});
  ok(state.external===0&&state.counters.purchases===0&&state.counters.prints===0&&state.counters.testPrints===0,'Design review makes no carrier purchase or physical device request');
  ok(JSON.stringify(state.original)===JSON.stringify(state.preserved),'Unrelated stock, cart, money, drawers, customer holds and shipping labels are preserved');ok(!result.errors.length&&!result.outside.length,'No browser script errors or outside network calls');
 }catch(error){result.failed++;result.error=error.stack;result.layout=await page.locator('#package-board-dialog').evaluate(n=>{const base=n.getBoundingClientRect();return {dialog:{width:base.width,client:n.clientWidth,scroll:n.scrollWidth},overflows:[...n.querySelectorAll('*')].map(el=>{const r=el.getBoundingClientRect(),cs=getComputedStyle(el);return {tag:el.tagName,id:el.id,class:el.className,left:r.left,right:r.right,width:r.width,display:cs.display,flex:cs.flex,minWidth:cs.minWidth,whiteSpace:cs.whiteSpace};}).filter(r=>r.right>base.right+1)}}).catch(()=>null);await page.screenshot({path:'output/playwright/pickup-design-failure.png'}).catch(()=>{});}return result;
}
