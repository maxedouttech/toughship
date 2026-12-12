async page=>{
 const context=page.context(),f=context.__dialogReopen241Fixture;
 const result={passed:0,failed:0,checks:[],controlledChecks:[],controlledPassed:0,errors:[],blocked:[],trace:{},observationOnly:f.before,softwareQualificationEligible:!f.before,actualFullApp:true,memoryOnly:true,realStoreTouched:false};context.__dialogReopen241Result=result;
 const ok=(value,label,controlled=false)=>{if(!value)throw Error(label);result.checks.push(label);result.passed=result.checks.length;if(controlled){result.controlledChecks.push(label);result.controlledPassed=result.controlledChecks.length;}};
 const api=(path,payload)=>page.evaluate(async({path,payload})=>(await import('/connected.mjs')).api(path,payload,payload===undefined?'GET':'POST'),{path,payload});
 const actor=()=>page.evaluate(async()=>(await import('/connected.mjs')).getContext().state.staff.current.id);
 const idle=id=>page.waitForFunction(id=>document.getElementById(id)?.getAttribute('aria-busy')!=='true',id);
 async function trace(id,bodySelector,key){await page.evaluate(({id,bodySelector,key})=>{
  const dialog=document.getElementById(id),body=dialog.querySelector(bodySelector);if(!dialog||!body)throw Error('Actual mounted dialog/body required');
  window.__dialogReopen241Traces??={};window.__dialogReopen241Handles??=[];const row={dialogId:id,events:[]};window.__dialogReopen241Traces[key]=row;
  const log=(kind,data={})=>{if(row.events.length<100)row.events.push({kind,at:performance.now(),open:dialog.open,bodyChildren:body.childElementCount,...data});};
  const closed=event=>log('native-close',{trusted:event.isTrusted,eventPhase:event.eventPhase});dialog.addEventListener('close',closed,true);
  const observer=new MutationObserver(records=>log('body-mutation',{records:records.length}));observer.observe(body,{childList:true});
  window.__dialogReopen241Handles.push({dialog,closed,observer});log('observing');
 },{id,bodySelector,key});}
 async function sameTurn(id,entry,key,typing){await page.evaluate(({id,entry,key,typing})=>{
  const dialog=document.getElementById(id),button=entry==='retained-shelf-button'?window.__dialogReopen241ShelfEntry:document.getElementById(entry)||document.querySelector(entry),row=window.__dialogReopen241Traces[key];if(!dialog?.open||!button||!row)throw Error('Original open dialog and real entry control required');
  row.events.push({kind:'before-same-turn-close',at:performance.now(),open:dialog.open});
  dialog.close();button.click();
  if(typing){const input=document.querySelector(typing.selector);if(!input||!dialog.contains(input))throw Error('The actual reopened input is required');input.value=typing.value;input.dispatchEvent(new Event('input',{bubbles:true}));}
  row.events.push({kind:'after-same-turn-open',at:performance.now(),open:dialog.open,entryConnected:button.isConnected,entryId:button.id||null,retainedOriginalShelfControl:entry==='retained-shelf-button'});
 },{id,entry,key,typing});await page.waitForFunction(key=>window.__dialogReopen241Traces?.[key]?.events.some(event=>event.kind==='native-close'),key);}
 async function nativeCloseObserved(key){return page.evaluate(key=>window.__dialogReopen241Traces[key].events.some(event=>event.kind==='native-close'&&event.trusted&&event.open),key);}
 async function awaitOrdinaryClose(id,key){await page.waitForFunction(({id,key})=>!document.getElementById(id).open&&window.__dialogReopen241Traces[key].events.filter(event=>event.kind==='native-close').length>=2,{id,key});}
 async function openEntry(entry){await page.evaluate(entry=>(document.getElementById(entry)||document.querySelector(entry)).click(),entry);}
 async function normalClose(id,key,closeSelector){
  const count=await page.evaluate(key=>window.__dialogReopen241Traces[key].events.filter(event=>event.kind==='native-close').length,key);
  if(closeSelector)await page.locator('#'+id).locator(closeSelector).click();else await page.locator('#'+id).getByRole('button',{name:'Close',exact:true}).first().click();
  if(key==='pricing')await page.locator('#pricing-dialog').getByRole('button',{name:'Discard changes',exact:true}).click();
  await page.waitForFunction(({id,key,count})=>!document.getElementById(id).open&&window.__dialogReopen241Traces[key].events.filter(event=>event.kind==='native-close').length>count,{id,key,count});
 }
 const gates=[];
 async function heldPricing(){
  let release,accept,done,requests=0;const gate=new Promise(resolve=>release=resolve),accepted=new Promise(resolve=>accept=resolve),settled=new Promise(resolve=>done=resolve);
  const handler=async route=>{if(route.request().method()!=='GET')return route.continue();const order=++requests,response=await route.fetch();if(order===1){accept(response.status());await gate;}try{await route.fulfill({response});}finally{if(order===1)done();}};
  await page.route('**/api/shipping-pricing',handler);const row={accepted,release,requests:()=>requests,async finish(){release();await settled;await page.unroute('**/api/shipping-pricing',handler);}};gates.push(row);return row;
 }
 page.setDefaultTimeout(15000);page.on('pageerror',error=>result.errors.push(error.message));
 await context.route('**/*',route=>{const origin=new URL(route.request().url()).origin;if(f.nodes.some(row=>row.origin===origin))return route.continue();result.blocked.push(origin);return route.abort();});
 try{
  await page.goto(f.nodes[0].origin+'/');await page.locator('#staff-entry-dialog').waitFor();await page.locator('#staff-entry-person').selectOption(f.people[0].id);await page.locator('#staff-entry-pin').fill(f.people[0].pin);await page.locator('#staff-entry-submit').click();await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});
  await api('/api/unlock',{pin:f.ownerPin});await page.evaluate(async()=>await(await import('/connected.mjs')).refreshConnectedState({invalidateQuotes:false}));
  let cart=await api('/api/register/carts',{requestId:crypto.randomUUID()});cart=await api('/api/register/carts/'+cart.id+'/lines',{requestId:crypto.randomUUID(),expectedRevision:cart.revision,itemId:f.items[1].id,quantity:1});
  // Cash typing is disabled until this synthetic register has an opening count.
  await api('/api/register/till/open',{requestId:crypto.randomUUID(),openingCashCents:0});
  // Seed one invented incoming package and an unprinted store-label preview
  // through the real memory-only APIs before taking preservation snapshots.
  const incoming=await api('/api/mail-services/packages',{requestId:crypto.randomUUID(),staff:f.people[0].name,trackingNumber:'1Z999AA10123456784',carrier:'ups',customerName:'Synthetic Reopen Shelf Customer',customerPhone:'2095550100',customerEmail:'',shelf:'QA Shelf B2',kind:'hold',authorizedPickup:[],authorizationConfirmed:false}),packageId=incoming.package.id;
  await api('/api/package-shelf-labels/preview',{requestId:crypto.randomUUID(),packageId});
  const snapshot=async()=>{
   const mail=await api('/api/mail-services/packages/'+packageId),value={cart:await api('/api/register/carts/'+cart.id),catalog:(await api('/api/register/catalog?costs=1')).items,people:(await api('/api/staff/admin')).people,sales:(await api('/api/register/sales')).sales,till:await api('/api/register/till'),mail:{package:mail.package,charges:mail.charges},shelf:(await api('/api/package-shelf-labels?packageId='+packageId)).job,pricing:await api('/api/shipping-pricing')};
   if(!Array.isArray(value.catalog)||!Array.isArray(value.people)||!Array.isArray(value.sales)||!Array.isArray(value.cart?.lines)||!Array.isArray(value.mail.charges)||!Array.isArray(value.pricing?.rules)||value.mail.package?.id!==packageId||!value.shelf?.id)throw Error('Complete original business projections are required before preservation comparison');
   return value;
  };
  const original=await snapshot();
  await page.evaluate(()=>document.getElementById('station-inventory').click());await page.locator('#ri-search').waitFor();await idle('retail-inventory-dialog');
  await page.locator('[data-item-id="'+f.items[0].id+'"] button[data-item-id]').click();await page.locator('#ri-item-name').fill('Synthetic same-turn inventory typing');
  await trace('retail-inventory-dialog','.ri-body','inventory');await sameTurn('retail-inventory-dialog','station-inventory','inventory');
  ok(await nativeCloseObserved('inventory'),'A trusted inventory close event is delivered while the real inventory entry has already reopened its dialog.');
  await page.locator('#ri-search').waitFor();await idle('retail-inventory-dialog');
  ok((await page.locator('#retail-inventory-dialog .ri-body').innerText()).trim().length>0,'The reopened inventory finishes loading its real list instead of leaving a blank window.');
  await page.locator('#ri-private-recovery').getByRole('button',{name:'Continue item edits',exact:true}).click();
  ok(await page.locator('#ri-item-name').inputValue()==='Synthetic same-turn inventory typing'&&await actor()===f.people[0].id,'Only the original employee explicitly restores the original unsaved item typing after immediate reopen.');
  await page.locator('#ri-close').click();await page.locator('#retail-inventory-dialog').getByRole('button',{name:'Discard changes',exact:true}).click();await awaitOrdinaryClose('retail-inventory-dialog','inventory');
  await page.evaluate(()=>document.getElementById('manager-staff').click());await page.locator('#staff-body').getByRole('button',{name:'Add a person',exact:true}).waitFor();await idle('staff-dialog');
  await page.locator('#staff-body').getByRole('button',{name:'Add a person',exact:true}).click();await page.locator('#staff-name').fill('Synthetic same-turn non-PIN staff typing');await page.locator('#staff-new-pin').fill('684215');await page.evaluate(()=>window.__dialogReopen241OldPin=document.getElementById('staff-new-pin'));
  await trace('staff-dialog','#staff-body','staff');await sameTurn('staff-dialog','manager-staff','staff');
  ok(await nativeCloseObserved('staff'),'A trusted staff close event is delivered while the real staff-setup entry has already reopened its dialog.');
  await page.locator('#staff-body').getByRole('button',{name:'Add a person',exact:true}).waitFor();await idle('staff-dialog');
  ok((await page.locator('#staff-body').innerText()).trim().length>0,'The reopened staff setup finishes loading actual employee controls instead of leaving a blank window.');
  await page.locator('#staff-private-recovery').getByRole('button',{name:'Continue staff details',exact:true}).click();
  ok(await page.locator('#staff-name').inputValue()==='Synthetic same-turn non-PIN staff typing'&&await actor()===f.people[0].id,'The original employee can explicitly recover the original non-PIN staff name after immediate reopen.');
  ok(await page.evaluate(()=>window.__dialogReopen241OldPin.value==='')&&await page.locator('#staff-new-pin').inputValue()===''&&await page.locator('#staff-body input[type=password]').evaluateAll(inputs=>inputs.every(input=>input.value==='')),'The detached original PIN input is cleared and no PIN is restored into the recovered staff form.');
  await page.locator('#staff-close').click();await page.locator('#staff-discard').click();await awaitOrdinaryClose('staff-dialog','staff');
  const final=await snapshot();
  ok(JSON.stringify(original)===JSON.stringify(final)&&result.errors.length===0&&result.blocked.length===0,'Unsaved-view recovery changes no item, employee, sale, cash-drawer or original unfinished cart records and has no outside requests or page errors.');
  const cases=[
   {id:'pricing-dialog',entry:'.pricing-shortcut button',body:':scope > div:last-child',ready:'#pricing-dialog .pricing-actions',key:'pricing',name:'Shipping price rules'},
   {id:'mi-dialog',entry:'manager-mailbox-id-report',body:'.mi-body',ready:'#mi-summary',key:'mailbox-id',name:'Mailbox ID report'},
   {id:'ld-dialog',entry:'manager-label-designer',body:'.ld-body',ready:'#ld-dialog .ld-body .ld-note',key:'label-designer',name:'Store label designer'},
   {id:'carrier-closeout-dialog',entry:'manager-carrier-paperwork',body:'#carrier-closeout-content',ready:'#cc-owner-settings',key:'paperwork',name:'Carrier paperwork'},
   {id:'mail-services-extras-dialog',entry:'ms-tab-extras',body:'.me-body',ready:'#mail-services-extras-dialog .me-summary',key:'mail-extras',name:'Mailbox renewals'},
   {id:'psl-dialog',entry:'retained-shelf-button',body:'.psl-body',ready:'#psl-reviewed',key:'shelf',name:'Package shelf label'},
   {id:'imported-labels-dialog',entry:'cu-import-label',body:'.il-body',ready:'#il-file',key:'imported-labels',name:'Existing-label import'},
   {id:'device-check-dialog',entry:'station-devices',body:'.dc-body',ready:'#dc-test-scanner',close:'#dc-close',key:'devices',name:'Register equipment'},
   {id:'owner-health-dialog',entry:'manager-owner-health',body:'#sh-body',ready:'#sh-issues',key:'health',name:'Owner health and support'},
   {id:'returns-dialog',entry:'station-returns',body:'.rd-body',ready:'#rd-label',close:'#rd-close',key:'returns',name:'Returns'},
   {id:'find-anything-dialog',entry:'find-anything-open',body:'.find-body',ready:'#find-anything-query',close:'#find-anything-close',key:'find',name:'Find anything',typing:{selector:'#find-anything-query',value:'Synthetic new query after reopening'}},
   {id:'ms-dialog',entry:'station-mail-services',body:'#ms-content',ready:'#ms-package-list .ms-record',close:'#ms-close',key:'mail-services',name:'Incoming packages'}
  ];
  for(const item of cases){
   if(item.key==='mail-extras'){
    await openEntry('station-mail-services');await page.locator('#ms-dialog').waitFor();await idle('ms-dialog');await page.locator('#ms-tab-extras').click();
   }else if(item.key==='shelf'){
    await openEntry('station-mail-services');await page.locator('#ms-dialog').waitFor();await idle('ms-dialog');await page.locator('#ms-content').getByRole('button',{name:'Open package',exact:true}).first().click();
    const entry=page.locator('#ms-content').getByRole('button',{name:'Make shelf label',exact:true});await entry.waitFor();await entry.evaluate(button=>window.__dialogReopen241ShelfEntry=button);await entry.click();
   }else await openEntry(item.entry);
   await page.locator('#'+item.id).waitFor();await page.locator(item.ready).first().waitFor();await idle(item.id);await trace(item.id,item.body,item.key);
   await sameTurn(item.id,item.entry,item.key,item.typing);
   ok(await nativeCloseObserved(item.key),item.name+' receives its native queued close after the existing real opener has reopened the same dialog.');
   await page.locator(item.ready).first().waitFor();await idle(item.id);
   let rendered=(await page.locator('#'+item.id).locator(item.body).innerText()).trim().length>0;
   if(item.key==='find')rendered&&=await page.locator('#find-anything-query').inputValue()===item.typing.value&&await page.locator('#find-anything-submit').isEnabled();
   if(item.key==='returns')rendered&&=await page.locator('#rd-qr').isVisible();
   if(item.key==='health')rendered&&=await page.locator('#sh-refresh').isVisible();
   ok(rendered,item.key==='find'?'Find anything keeps new post-open query typing and an enabled Find control after the older native close event.':item.name+' renders its actual current content after same-turn close and reopen.');
   if(item.key==='pricing'){
    await page.evaluate(()=>window.__dialogReopen241EarlierPriceForm=document.querySelector('#pricing-dialog form'));
    const held=await heldPricing();await sameTurn(item.id,item.entry,item.key);let timer;const status=await Promise.race([held.accepted,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('The original price-rule response was not received within the fixed fifteen-second wait')),15000))]).finally(()=>clearTimeout(timer));
    await openEntry(item.entry);await page.waitForFunction(()=>{const form=document.querySelector('#pricing-dialog form');return form&&form!==window.__dialogReopen241EarlierPriceForm;});
    await page.locator('#pricing-dialog').getByRole('button',{name:'Add a carrier price rule',exact:true}).click();await page.locator('#pricing-dialog').getByLabel('Markup (%)',{exact:true}).fill('27');
    await page.evaluate(()=>window.__dialogReopen241NewPriceForm=document.querySelector('#pricing-dialog form'));
    ok(status===200&&held.requests()>=2,'The first genuine price-rule response is held while a later genuine read mounts a new editable form.',true);
    await held.finish();await page.waitForTimeout(100);
    ok(await page.evaluate(()=>document.querySelector('#pricing-dialog form')===window.__dialogReopen241NewPriceForm)&&await page.locator('#pricing-dialog').getByLabel('Markup (%)',{exact:true}).inputValue()==='27','A delayed older price-rule reply cannot lock or replace the newer form or discard its unsaved markup typing.',true);
   }
   await normalClose(item.id,item.key,item.close);
  }
  // Reopen the original unpaid sale without submitting a payment or changing
  // its cart. The cash entry is unsaved typing, not cash received by the store.
  await page.evaluate(async cartId=>await(await import('/register-ui.mjs')).openRegister({cartId}),cart.id);
  await page.locator('#register-cash-received').waitFor();await idle('register-dialog');await page.locator('#register-cash-received').fill('25.00');
  await trace('register-dialog','#register-content','register');await sameTurn('register-dialog','#ss3-workspace-dock [data-ss3-workspace="register"]','register');
  ok(await nativeCloseObserved('register'),'The register receives a trusted native close while its real counter entry has already reopened the original unpaid sale.');
  await page.locator('#register-cash-received').waitFor();await idle('register-dialog');
  const sameLine=page.locator('#register-dialog .register-line').filter({has:page.locator('[data-discount-line="'+original.cart.lines[0].id+'"]')});
  ok(await sameLine.count()===1&&await sameLine.locator('strong').first().innerText()===original.cart.lines[0].name&&await page.locator('#register-dialog .register-lines > .register-line').count()===original.cart.lines.length&&await page.locator('#register-cash-received').inputValue()==='25.00'&&await actor()===f.people[0].id,'The same original cart line and employee remain visible and the unsent $25.00 cash typing survives immediate reopen without payment.');
  // Use the production manager entry and its original setup handler to prove
  // that the already-open register is promoted above the newer manager modal.
  await page.evaluate(async()=>await(await import('/connected.mjs')).openManager());await page.locator('#manager-dialog').waitFor();
  await page.locator('#settings-search').fill('Register tax & payments');const registerSetupEntry=page.locator('#settings-task-register-setup');await registerSetupEntry.waitFor();
  const registerCloseCount=await page.evaluate(()=>window.__dialogReopen241Traces.register.events.filter(event=>event.kind==='native-close').length);
  await registerSetupEntry.evaluate(button=>window.__dialogReopen241Traces.register.events.push({kind:'manager-register-setup-entry',at:performance.now(),entryConnected:button.isConnected,entryText:button.textContent}));await registerSetupEntry.click();
  await page.locator('#register-settings-form').waitFor();await page.locator('#register-tax-products').waitFor();await idle('register-dialog');
  await page.waitForFunction(count=>window.__dialogReopen241Traces.register.events.filter(event=>event.kind==='native-close').length>count,registerCloseCount);
  const promoted=await page.evaluate(()=>{const dialog=document.getElementById('register-dialog'),manager=document.getElementById('manager-dialog'),close=dialog.querySelector(':scope > .dialog-heading .close-button'),r=close.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return dialog.matches(':modal')&&manager.matches(':modal')&&dialog.dataset.registerView==='settings'&&r.width>0&&r.height>0&&r.top>=0&&r.bottom<=innerHeight&&hit?.closest('dialog')===dialog;});
  ok(promoted,'Opening register setup above an already-open sale promotes the real settings modal above manager settings and keeps its visible Close control reachable.');
  await normalClose('register-dialog','register');await page.locator('#manager-close').click();await page.locator('#manager-dialog').waitFor({state:'hidden'});
  // Ordinary manager Close locks the synthetic owner session. Restore the
  // original authorization solely to read the same protected projections.
  await api('/api/unlock',{pin:f.ownerPin});await page.evaluate(async()=>await(await import('/connected.mjs')).refreshConnectedState({invalidateQuotes:false}));
  const afterShelf=await snapshot();
  ok(JSON.stringify(original.mail)===JSON.stringify(afterShelf.mail)&&JSON.stringify(original.shelf)===JSON.stringify(afterShelf.shelf),'Repeated shelf-label opening reuses the exact saved unprinted preview and changes no package custody, charge or label job.');
  ok(JSON.stringify(original)===JSON.stringify(afterShelf)&&result.errors.length===0&&result.blocked.length===0,'All additional views and delayed reads preserve the original catalog, staff, unpaid sale, money, price rules and saved package; no print, purchase or external request is made.');
  await page.screenshot({path:'output/playwright/'+f.label+'-final.png'});
 }catch(error){result.failed=1;result.error=error.stack;await page.screenshot({path:'output/playwright/'+f.label+'-failure.png'}).catch(()=>{});}
 finally{for(const gate of gates)gate.release();result.trace=await page.evaluate(()=>{for(const {dialog,closed,observer}of window.__dialogReopen241Handles||[]){dialog.removeEventListener('close',closed,true);observer.disconnect();}return window.__dialogReopen241Traces||{};}).catch(()=>({unavailable:true}));}
 return result;
}
