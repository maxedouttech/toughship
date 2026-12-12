async page=>{
 const context=page.context(),f=context.__manualDraftFixture,result={actualFullApp:true,controlledCarrier:false,controlledHardware:false,memoryOnly:true,realStoreTouched:false,passed:0,controlledPassed:0,failed:0,checks:[],controlledChecks:[],errors:[],blocked:[]};context.__manualDraftResult=result;let clockControlled=false;const ok=(v,text)=>{if(!v)throw Error(text);(clockControlled?result.controlledChecks:result.checks).push(text);result.passed=result.checks.length;result.controlledPassed=result.controlledChecks.length;};page.setDefaultTimeout(12000);page.on('pageerror',e=>result.errors.push(e.message));await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===f.origin||['data:','blob:'].includes(u.protocol))return route.continue();result.blocked.push(u.origin);return route.abort();});const stats=()=>page.evaluate(()=>fetch('/api/manual-draft-browser').then(r=>r.json())),selection=()=>page.evaluate(async()=>(await import('/app.mjs')).getManualSelection()),values=async()=>({ups:await page.locator('#amount-ups').inputValue(),service:await page.locator('#service-ups').inputValue(),basis:await page.locator('#basis-ups').inputValue(),fedex:await page.locator('#amount-fedex').inputValue(),covered:await page.locator('#all-boxes-ups').isChecked()}),protectedState=()=>page.evaluate(async cartId=>{const api=(await import('/connected.mjs')).api;return {catalog:await api('/api/register/catalog',undefined,'GET'),cart:await api('/api/register/carts/'+cartId,undefined,'GET')};},f.protectedCartId);
 async function showStage(index){
  const stage=page.locator('#station-step-'+index);
  // Older comparison builds show all stages at once.
  if(await stage.isVisible()&&await stage.getAttribute('aria-current')!=='step')await stage.click();
 }
 async function openSavedAddress(person){
  const lookup=page.locator('.people-'+person+' .cs-address-lookup:not([open]) > summary');
  if(await lookup.isVisible())await lookup.click();
 }
 async function signIn(person){
  await page.locator('#staff-entry-person').selectOption(person.id);
  await page.locator('#staff-entry-pin').fill(person.pin);
  await page.locator('#staff-entry-submit').click();
  await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});
 }
 async function check(){await showStage(3);await page.locator('#recheck-ups').click();await page.locator('#select-ups').click();ok((await selection())?.customerTotalCents===1200,'Explicitly checking the retained carrier total restores the exact12dollar customer price.');}
 async function confirmRecipientUnit(change){
  const keep=page.locator('#destinationStreet2-review-keep');
  ok(await keep.isVisible()&&await page.locator('#recheck-ups').isDisabled(),change+' requires apartment confirmation before rechecking the price.');
  await keep.click();
  ok(await page.locator('#destinationStreet2').inputValue()==='Suite 17'&&await page.locator('#select-ups').isDisabled()&&(await selection())===null,'Confirming the apartment keeps Suite 17 and leaves the carrier price to be checked separately.');
 }
 async function setBasis(value){const field=page.locator('#basis-ups');if(!await field.isVisible())await field.locator('xpath=ancestor::details[1]').locator('summary').click();await field.selectOption(value);}
 try{
  await page.setViewportSize({width:1440,height:1000});await page.goto(f.origin+'/');await signIn(f.person);
  await openSavedAddress('sender');await page.locator('#fast-sender-search').fill('Returning');await page.locator('.fast-sender-choice').first().click();
  await page.waitForFunction(()=>document.getElementById('counter-sender-name').value.startsWith('Returning'));
  await openSavedAddress('recipient');await page.locator('#counter-customer-search').fill('Returning Sample Recipient');await page.locator('#counter-customer-search-suggestions [role=option]').first().click();
  await page.waitForFunction(()=>document.getElementById('counter-recipient-name').value==='Returning Sample Recipient');
  await showStage(2);for(const[id,value]of Object.entries({weightLb:'2',weightOz:'0',length:'12',width:'9',height:'6'}))await page.locator('#'+id).fill(value);
  await showStage(3);
  await page.locator('#service-choice-ups').selectOption('UPS Ground');await page.locator('#amount-ups').fill('10.00');await setBasis('retail');await page.locator('#service-choice-fedex').selectOption('FedEx Ground');await page.locator('#amount-fedex').fill('11.00');ok(await page.locator('#select-ups').isEnabled(),'A valid newly entered price can be used without pressing Compare carrier quotes.');await page.locator('#select-ups').click();ok((await selection())?.customerTotalCents===1200,'The unchanged10dollar UPS price receives20percent markup exactly once.');
  await showStage(2);
  if(f.before){await page.locator('#length').fill('13');ok(await page.locator('#amount-ups').inputValue()===''&&await page.locator('#amount-fedex').inputValue()==='','BEFORE: changing one dimension erases both carriers entered prices.');ok(await page.locator('#service-ups').inputValue()==='','BEFORE: the same edit also erases the selected carrier service.');return result;}
  const retailBefore=await protectedState();await page.locator('#length').fill('12');await showStage(3);ok((await selection())?.customerTotalCents===1200&&await page.locator('#recheck-ups').isHidden(),'Entering the same box size keeps the checked price usable without another confirmation.');
  const entered=await values();await showStage(2);await page.locator('#length').fill('13');await showStage(3);ok(JSON.stringify(await values())===JSON.stringify(entered),'Changing a box dimension preserves every entered carrier cost, service and price type.');ok(await page.locator('#select-ups').isDisabled()&&(await selection())===null,'The retained old price cannot be selected or charged for the changed shipment.');ok((await page.locator('#status-ups').innerText()).includes('check')&&await page.locator('#recheck-ups').isVisible(),'The screen explains why the retained price needs a carrier check.');await check();
  for(const[id,value]of [['destinationStreet','20 Changed Receiving Street'],['destinationStreet2','Suite 17'],['destinationCity','New York City'],['destinationState','NJ'],['destination','10002'],['counter-sender-street2','Suite 3'],['weightLb','4']]){
   const prior=await values();await showStage(id==='weightLb'?2:1);await page.locator('#'+id).fill(value);
   ok(JSON.stringify(await values())===JSON.stringify(prior),'Editing '+id+' keeps both carrier drafts.');
   ok((await selection())===null&&await page.locator('#select-ups').isDisabled(),'Editing '+id+' invalidates the old price before payment.');
   if(['destinationCity','destinationState','destination'].includes(id))await confirmRecipientUnit('Editing '+id);
   await check();
  }
  const domestic=await values();
  await showStage(1);await page.locator('#country').selectOption('CA');await showStage(3);
  ok(JSON.stringify(await values())===JSON.stringify(domestic)&&await page.locator('#service-ups').isVisible()&&await page.locator('#select-ups').isDisabled()&&(await selection())===null,'Changing country keeps the prior domestic service visibly editable and the old total unusable.');
  await showStage(1);await page.locator('#country').selectOption('US');ok(JSON.stringify(await values())===JSON.stringify(domestic)&&await page.locator('#select-ups').isDisabled(),'Returning to the old country does not silently approve an out-of-date carrier price.');await confirmRecipientUnit('Changing the destination country');await check();
  await showStage(2);await page.locator('#add-package-box').click();for(const[id,value]of Object.entries({weightLb:'5',weightOz:'0',length:'18',width:'13',height:'10'}))await page.locator('#box-2-'+id).fill(value);
  await showStage(3);ok(await page.locator('#amount-ups').inputValue()==='10.00'&&await page.locator('#select-ups').isDisabled(),'Adding a second differently sized box keeps the price but never treats a one-box price as the group total.');await page.locator('#recheck-ups').click();ok(await page.locator('#all-boxes-ups').isChecked()&&await page.locator('#select-ups').isEnabled(),'One explicit current two-box total check updates coverage without a duplicate confirmation click.');await page.locator('#select-ups').click();const covered=await values();
  await showStage(2);await page.locator('#box-2-weightLb').fill('6');ok(JSON.stringify(await values())===JSON.stringify(covered)&&(await selection())===null,'Editing a covered second box preserves the coverage draft while invalidating its old price approval.');await check();
  await showStage(2);await page.locator('#box-2').getByRole('button',{name:'Remove box',exact:true}).click();ok(await page.locator('#amount-ups').inputValue()==='10.00'&&await page.locator('#select-ups').isDisabled(),'Removing a box keeps the draft and requires checking its new shipment coverage.');await check();
  const beforeRefresh=await values();await page.evaluate(async()=>{await(await import('/connected.mjs')).refreshConnectedState({invalidateQuotes:false});});ok(JSON.stringify(await values())===JSON.stringify(beforeRefresh),'Refreshing store/sign-in state preserves manual carrier drafts.');
  const shipmentDraft=page.locator('#shipment-draft'),continueDraft=shipmentDraft.getByRole('button',{name:'Resume customer',exact:true});
  await page.locator('#staff-lock').click();await page.locator('#staff-entry-person').waitFor();
  ok(await page.locator('main').getAttribute('inert')!==null,'Locking the register protects the unfinished shipment behind sign-in.');
  await signIn(f.secondPerson);
  ok(await page.locator('#amount-ups').inputValue()===''&&await page.locator('#counter-recipient-name').inputValue()===''&&await page.locator('#select-ups').isDisabled()&&!await continueDraft.isVisible(),'Another employee cannot see the original employee’s private shipment, entered price or draft.');
  await page.locator('#staff-switch').click();await signIn(f.person);
  await continueDraft.click();
  const reviewDraft=shipmentDraft.getByRole('button',{name:'Check details & get current prices',exact:true});
  await reviewDraft.waitFor();
  ok(await page.locator('#amount-ups').inputValue()==='10.00'&&await page.locator('#select-ups').isDisabled()&&(await selection())===null,'Continuing the original draft restores its price as a reference without restoring approval.');
  await reviewDraft.click();await check();
  clockControlled=true;await page.clock.install({time:new Date()});await page.clock.fastForward(21*60*1000);ok((await selection())===null,'An old manual quote expires even while its entries stay visible.');await setBasis('account');await page.locator('#service-choice-ups').selectOption('UPS 2nd Day Air');ok(await page.locator('#amount-ups').inputValue()==='10.00'&&await page.locator('#select-ups').isDisabled()&&(await selection())===null,'Changing only price type or service cannot renew an expired quote.');await check();await page.clock.resume();clockControlled=false;
  const final=await stats();ok(final.buys===0&&final.prints===0&&final.calls.length===0&&Object.keys(final.register.sales).length===0,'All draft editing and reconfirmation uses no carrier request, purchase, print or saved payment.');ok(JSON.stringify(await protectedState())===JSON.stringify(retailBefore),'The unrelated unfinished retail cart and inventory remain exactly unchanged through edits and employee switching.');ok(!result.errors.length&&!result.blocked.length,'The manual quote recovery flow has no uncaught browser error or outside request.');await page.screenshot({path:'output/playwright/manual-draft-browser.png'});
 }catch(error){result.failed=1;result.error=error.stack;result.visibleErrors=await page.locator('.field-error:visible').allTextContents();await page.screenshot({path:'output/playwright/manual-draft-browser-failure.png'}).catch(()=>{});}return result;
}
