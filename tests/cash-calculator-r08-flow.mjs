async page=>{
 const counterNav = page.context().counterNavigation;
 const home=page.context(),f=home.__cashCalculatorFixture,label=home.__cashCalculatorLabel,result={actualFullApp:true,actualTls:true,memoryOnly:true,realStoreTouched:false,passed:0,failed:0,checks:[],controlledChecks:[],errors:[],blocked:[],posts:[],closingRequests:[]};home.__cashCalculatorResult=result;
 if(!f?.memoryOnly||f.nodes.length!==3||f.nodes.some(n=>[4173,4174,4175].includes(Number(new URL(n.origin).port))))throw Error('The reviewed disposable three-register fixture is required.');
 const ok=(value,text,controlled=false)=>{if(!value)throw Error(text);result.passed++;result.checks.push(text);if(controlled)result.controlledChecks.push(text);};
 const call=(path,payload)=>page.evaluate(async({path,payload})=>(await import('/connected.mjs')).api(path,payload,payload===undefined?'GET':'POST'),{path,payload});
 const refresh=()=>page.evaluate(async()=>(await import('/connected.mjs')).refreshConnectedState({invalidateQuotes:false}));
 const idle=()=>page.waitForFunction(()=>!document.querySelector('#register-dialog[aria-busy=true]'));
 const sign=async person=>{await page.locator('#staff-entry-dialog').waitFor();await page.locator('#staff-entry-person').selectOption(person.id);await page.locator('#staff-entry-pin').fill(person.pin);await page.locator('#staff-entry-submit').click();await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});};
 const showDrawer=async()=>{await page.evaluate(async()=>(await import('/register-ui.mjs')).openRegister({till:true}));await idle();};
 const expandCount=async()=>{const summary=page.locator('#register-dialog summary').filter({hasText:'Count cash and end this drawer shift'});if(!await summary.evaluate(n=>n.parentElement.open))await summary.click();};
 const expandCalculator=async()=>{await expandCount();if(!await page.locator('#register-cash-calculator').evaluate(n=>n.open))await page.locator('#register-cash-calculator > summary').click();};
 const quantity=id=>page.locator('#register-cash-quantity-'+id),count=()=>page.locator('#register-till-counted'),note=()=>page.locator('#register-till-close-note');
 let releaseClose;const closedGate=new Promise(resolve=>releaseClose=resolve);let lostClose=false,failLookup=false;
 page.on('pageerror',error=>result.errors.push(error.message));page.on('request',request=>{if(request.method()==='POST')result.posts.push(new URL(request.url()).pathname);});page.setDefaultTimeout(12000);
 await home.route('**/*',route=>{const url=new URL(route.request().url());if(f.nodes.some(n=>n.origin===url.origin)||url.protocol==='data:')return route.continue();result.blocked.push(url.origin);return route.abort();});
 await page.route('**/api/register/till/close',async route=>{
  result.closingRequests.push(route.request().postDataJSON());
  if(!lostClose)return route.fallback();lostClose=false;const response=await route.fetch();if(!response.ok())throw Error('The lost closing reply must have an accepted original result.');result.acceptedClosing=await response.json();result.closeHeld=true;await closedGate;failLookup=true;await route.abort('failed');
 });
 await page.route('**/api/register/till/request/*',route=>{if(failLookup){failLookup=false;return route.abort('failed');}return route.fallback();});
 try{
  await sign(f.people[0]);await counterNav.open(page,'register');await idle();await page.locator('[data-item-id="'+f.items[0].id+'"]').click();await idle();
  result.cartId=await page.evaluate(async()=>(await import('/register-ui.mjs')).getActiveRegisterCartId());const unfinished=await call('/api/register/carts/'+result.cartId);result.originalCart=JSON.stringify(unfinished);
  ok(await page.locator('#register-pay-cash').isDisabled()&&await page.locator('#register-cash-received').isDisabled()&&await page.locator('#register-exact-cash').isDisabled(),'A required count blocks entering cash while the drawer is closed.');
  await page.getByRole('button',{name:'Enter starting cash',exact:true}).click();await idle();await page.locator('#register-till-opening').fill('50.00');await page.getByRole('button',{name:'Start cash drawer shift',exact:true}).click();await idle();const drawer=await call('/api/register/till');result.shiftId=drawer.current.id;
  await expandCount();ok(!await page.locator('#register-cash-calculator').evaluate(n=>n.open),'Bills & coins starts collapsed and the manual count remains available');
  await count().fill('12.34');await note().fill('SYNTHETIC keep this closing note');await expandCalculator();const postsBeforeCalculator=result.posts.length;ok(await page.locator('#register-cash-calculator input').count()===13,'Thirteen clearly labelled bill and coin quantities are available');
  ok(await page.getByLabel('Number of $1.00 bills',{exact:true}).count()===1&&await page.getByLabel('Number of $1.00 coins',{exact:true}).count()===1,'The one-dollar bill and coin have distinct clear labels');
  const use=page.locator('#register-cash-use-total'),comparison=page.locator('#register-cash-comparison');
  ok(await use.isDisabled(),'A blank worksheet cannot overwrite a typed count');
  await quantity('bill-1').fill('0');
  ok(await use.isEnabled(),'An explicit zero remains a valid count');
  await quantity('bill-20').fill('3');await quantity('bill-1').fill('2');await quantity('coin-25').fill('7');await quantity('coin-100').fill('1');await quantity('coin-1').fill('4');
  ok(await page.locator('#register-cash-bill-total').innerText()==='$62.00'&&
    await page.locator('#register-cash-coin-total').innerText()==='$2.79','Separate bill and coin subtotals reflect entered quantities');
  ok(await page.locator('#register-cash-calculator-total').innerText()==='$64.79','Mixed bills and coins display the exact dollar total');ok(await count().inputValue()==='12.34'&&await note().inputValue()==='SYNTHETIC keep this closing note','Typing calculator quantities does not replace the manual count or note');
  await quantity('coin-1').press('Enter');ok(result.closingRequests.length===0,'Quantity-field Enter does not submit a closing count',true);
  ok(await quantity('coin-5').evaluate(n=>n===document.activeElement),'Enter advances to the next quantity');
  await quantity('coin-5').press('Shift+Enter');
  ok(await quantity('coin-1').evaluate(n=>n===document.activeElement),'Shift and Enter return to the previous quantity');
  await page.locator('#register-cash-use-total').focus();await page.locator('#register-cash-use-total').press('Enter');ok(await count().inputValue()==='64.79'&&await note().inputValue()==='SYNTHETIC keep this closing note'&&await count().evaluate(n=>document.activeElement===n),'Native Use Enter copies only the amount, keeps the note and focuses the existing count');ok(result.closingRequests.length===0&&result.posts.length===postsBeforeCalculator,'Calculator typing and Use send no POST, closing request or money action',true);
  await quantity('coin-25').fill('1.5');ok(await page.locator('#register-cash-use-total').isDisabled()&&await count().inputValue()==='64.79','A fractional quantity shows an error without replacing the count');await quantity('coin-25').fill('7');
  await quantity('bill-100').fill('10001');ok(await page.locator('#register-cash-use-total').isDisabled()&&await count().inputValue()==='64.79','An over-limit quantity cannot replace the amount');await quantity('bill-100').fill('');
  await quantity('coin-25').fill('8');
  await page.locator('#register-cash-calculator > summary').click();
  ok(await comparison.isVisible()&&(await comparison.innerText()).includes('$64.79')&&(await comparison.innerText()).includes('$65.04'),
    'A revised worksheet leaves a visible comparison beside the original count when collapsed');
  await expandCalculator();
  await quantity('coin-25').fill('7');
  ok(await comparison.isHidden(),'Returning to the same total clears the difference');
  await count().fill('64.00');
  ok(await comparison.isVisible()&&(await comparison.innerText()).includes('$64.00'),'Editing the manual amount updates the comparison');
  await page.setViewportSize({width:1366,height:1040});
  await page.locator('#register-cash-calculator').evaluate(n=>n.scrollIntoView({block:'center'}));
  ok(await comparison.evaluate(n=>n.getBoundingClientRect().right<=document.querySelector('#register-cash-calculator').getBoundingClientRect().left),
    'The wide layout keeps the entered count and worksheet side by side');
  await page.screenshot({path:'output/playwright/cash-bills-review.png'});
  await call('/api/register/state');await refresh();ok(await quantity('bill-20').inputValue()==='3','A normal same-PIN activity refresh preserves calculator typing',true);
  result.geometry=[];for(const[theme,width]of [['light',1366],['dark',1366],['dark',520]]){
   await page.setViewportSize({width,height:950});await page.evaluate(theme=>document.documentElement.dataset.counterTheme=theme,theme);
   const geometry=await page.locator('#register-cash-calculator').evaluate(root=>({theme:document.documentElement.dataset.counterTheme,width:root.clientWidth,scroll:root.scrollWidth,inputs:[...root.querySelectorAll('input')].map(n=>({height:n.getBoundingClientRect().height,width:n.getBoundingClientRect().width,label:n.getAttribute('aria-label')})),color:getComputedStyle(root).color,background:getComputedStyle(root).backgroundColor}));result.geometry.push(geometry);
   ok(geometry.scroll<=geometry.width+2&&geometry.inputs.every(n=>n.height>=44&&n.width>=90&&n.label),'The '+theme+' '+width+'px calculator has roomy labelled fields without horizontal overflow');
  }
  await page.screenshot({path:'output/playwright/'+label+'-dark-narrow.png'});await page.setViewportSize({width:1366,height:950});await page.evaluate(()=>document.documentElement.dataset.counterTheme='light');
  // These are controlled public-view changes, not server authorization tests.
  for(const[field,value]of [['policy',7],['station','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'],['device',7]]){
   await showDrawer();await expandCalculator();await count().fill('23.45');await note().fill('SYNTHETIC scope note');await quantity('bill-10').fill('2');
   await page.evaluate(({field,value})=>{const s=window.__cashCalculatorScopeState=(window.__cashCalculatorScopeState||{});return import('/connected.mjs').then(({getContext})=>{const state=getContext().state,target=field==='policy'?state.staff:state.station,key=field==='policy'?'permissionPolicy':field==='station'?'id':'deviceGeneration';s.target=target;s.key=key;s.had=Object.hasOwn(target,key);s.value=target[key];target[key]=field==='policy'?{...(target[key]||{}),revision:value}:value;window.__cashOldUse=document.getElementById('register-cash-use-total');document.dispatchEvent(new CustomEvent('shipsimple:state'));window.__cashOldUse.dispatchEvent(new MouseEvent('click',{bubbles:true}));});},{field,value});
   ok(await count().inputValue()==='23.45'&&await note().inputValue()==='SYNTHETIC scope note'&&await quantity('bill-10').inputValue()===''&&await page.locator('#register-cash-use-total').isDisabled(),'A controlled '+field+' view change clears quantities and refuses the old copy',true);
   await page.evaluate(()=>{const s=window.__cashCalculatorScopeState;if(s.had)s.target[s.key]=s.value;else delete s.target[s.key];document.dispatchEvent(new CustomEvent('shipsimple:state'));delete window.__cashCalculatorScopeState;});await refresh();
  }
  for(const[switchLabel,person]of [['a different employee',f.people[2]],['a fresh PIN for the same employee',f.people[2]]]){
   await showDrawer();await expandCalculator();await quantity('bill-5').fill('9');const originalKey=await page.evaluate(async()=>(await import('/connected.mjs')).getContext().state.staff.current.signInKey);
   await page.evaluate(()=>{window.__cashOldUse=document.getElementById('register-cash-use-total');window.__cashOldQuantity=document.getElementById('register-cash-quantity-bill-5');});await page.locator('#register-switch-employee').click();await sign(person);await showDrawer();await expandCount();await count().fill('31.00');await note().fill('SYNTHETIC newer count note');
   await page.evaluate(()=>window.__cashOldUse.dispatchEvent(new MouseEvent('click',{bubbles:true})));const key=await page.evaluate(async()=>(await import('/connected.mjs')).getContext().state.staff.current.signInKey);
   ok(key!==originalKey&&await count().inputValue()==='31.00'&&await note().inputValue()==='SYNTHETIC newer count note'&&await page.evaluate(()=>window.__cashOldQuantity.value===''),'Switching to '+switchLabel+' cannot apply the old calculator to a newer form',true);
  }
  await showDrawer();await expandCalculator();await quantity('bill-5').fill('2');await call('/api/unlock',{pin:f.ownerPin});await refresh();ok(await quantity('bill-5').inputValue()===''&&await page.locator('#register-cash-use-total').isDisabled(),'A new explicit owner approval retires the old calculator scope',true);
  await showDrawer();await expandCalculator();await count().fill('17.00');await quantity('bill-5').fill('2');await page.evaluate(async()=>{const s=(await import('/connected.mjs')).getContext().state;window.__cashOwnerDeadline=s.manager.expiresAt;s.manager.expiresAt=Date.now()-1;document.dispatchEvent(new CustomEvent('shipsimple:manager'));});
  ok(await quantity('bill-5').inputValue()===''&&await count().inputValue()==='17.00'&&await page.locator('#register-cash-use-total').isDisabled(),'A controlled expired owner deadline retires the calculator without replacing the manual count',true);
  await page.evaluate(async()=>{(await import('/connected.mjs')).getContext().state.manager.expiresAt=window.__cashOwnerDeadline;delete window.__cashOwnerDeadline;document.dispatchEvent(new CustomEvent('shipsimple:manager'));});await refresh();
  await showDrawer();await expandCalculator();await quantity('bill-5').fill('2');await call('/api/lock',{});await refresh();ok(await quantity('bill-5').inputValue()===''&&await page.locator('#register-cash-use-total').isDisabled(),'Owner locking clears the old local quantities without a cash action',true);
  await showDrawer();await expandCalculator();await count().fill('50.00');await note().fill('SYNTHETIC original closing note');await quantity('bill-20').fill('2');await quantity('bill-10').fill('1');
  ok(result.closingRequests.length===0,'All calculator and scope controls leave the drawer unclosed until the existing deliberate save',true);
  lostClose=true;await page.getByRole('button',{name:'Save count & end drawer shift',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#register-dialog')?.getAttribute('aria-busy')==='true');
  for(let i=0;i<250&&!result.closeHeld;i++)await page.waitForTimeout(10);ok(result.closeHeld,'A genuine accepted closing reply is held before delivery',true);ok(await page.locator('#register-cash-use-total').isDisabled(),'Use is disabled while the existing closing action is busy',true);
  releaseClose();await idle();ok(await page.locator('#register-cash-use-total').isDisabled()&&await count().inputValue()==='50.00'&&await note().inputValue()==='SYNTHETIC original closing note','An uncertain closing reply keeps the original amount/note and blocks calculator replacement',true);
  await page.locator('#register-cash-use-total').evaluate(n=>n.dispatchEvent(new MouseEvent('click',{bubbles:true})));ok(await count().inputValue()==='50.00'&&result.closingRequests.length===1,'Even a forced old Use event cannot alter or repeat the pending save',true);
  await page.getByRole('button',{name:'Save count & end drawer shift',exact:true}).click();await idle();const saved=await call('/api/register/till?shiftId='+result.shiftId);
  ok(result.closingRequests.length===2&&JSON.stringify(result.closingRequests[0])===JSON.stringify(result.closingRequests[1]),'Deliberate saved-result retry retains the exact original closing UUID and payload',true);
  ok(saved.current.status==='closed'&&saved.current.closure.id===result.acceptedClosing.id&&saved.current.closure.countedCashCents===5000&&saved.current.closure.note==='SYNTHETIC original closing note','Only the original accepted closure is retained with its exact count and note',true);
  ok(JSON.stringify(await call('/api/register/carts/'+result.cartId))===result.originalCart,'The unfinished sale remains byte-for-byte unchanged through counting and employee switching');
  ok(result.errors.length===0&&result.blocked.length===0,'The full calculator workflow has no uncaught browser errors or outside requests');
 }catch(error){result.failed=1;result.error=error.message;await page.screenshot({path:'output/playwright/'+label+'-failure.png'}).catch(()=>{});}
 finally{releaseClose();await page.unroute('**/api/register/till/close');await page.unroute('**/api/register/till/request/*');}
 return result;
}
