async page=>{
 const f=page.context().__shipmentDraftFixture,checks=[],controlledChecks=[],errors=[],blocked=[];
 if(!f?.isolated||!f.protectedDraftsOnly||f.nodes?.length!==2||f.nodes.some(node=>[4173,4174,4175,4184].includes(node.port)))throw Error('Task-owned two-register protected draft fixture required');
 const ok=(value,label,controlled=false)=>{if(!value)throw Error(label);checks.push(label);if(controlled)controlledChecks.push(label);};
 const watch=async(browserContext,tab,origin)=>{
  await browserContext.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():(blocked.push(route.request().url()),route.abort()));
  tab.on('pageerror',error=>errors.push(error.message));tab.on('dialog',dialog=>dialog.accept());
 };
 await watch(page.context(),page,f.origin);
 const stats=()=>fetch(f.origin+'/api/shipment-draft236/status').then(response=>response.json()),saved=(tab=page)=>tab.waitForFunction(()=>document.getElementById('shipment-draft-status')?.textContent==='Draft saved'),signIn=async(id,pin,tab=page)=>{await tab.locator('#staff-entry-pin').waitFor();if(await tab.locator('#staff-entry-person').isVisible())await tab.locator('#staff-entry-person').selectOption(id);await tab.locator('#staff-entry-pin').fill(pin);await tab.locator('#staff-entry-submit').click();await tab.locator('#staff-entry-dialog').waitFor({state:'hidden'});},switchTo=async(id,pin,tab=page)=>{await tab.getByRole('button',{name:'Switch employee',exact:true}).first().click();await signIn(id,pin,tab);};
 async function verifyDraftReadAccess(){
  const before=JSON.stringify((await stats()).rows);
  const context=await page.context().browser().newContext(),tab=await context.newPage();
  const list='**/api/work-drafts/list?kind=shipment*';
  const draftRead=reply=>{const url=new URL(reply.url());return url.pathname==='/api/work-drafts/list'&&url.searchParams.get('kind')==='shipment';};
  const writes=[];let releaseRead;
  try{
   await watch(context,tab,f.origin);
   tab.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname.startsWith('/api/work-drafts/'))writes.push(request.url());});
   const held=new Promise(resolve=>{releaseRead=resolve;});
   await tab.route(list,async route=>{await held;await route.fulfill({status:403,json:{code:'STAFF_PERMISSION_DENIED',error:'SYNTHETIC delayed read denied'}});});
   const firstRead=tab.waitForRequest(draftRead);
   await tab.goto(f.origin+'/');await signIn(f.personId,'246810',tab);await firstRead;
   await tab.locator('#new-package').evaluate(button=>button.click());
   await tab.locator('#confirm-reset').click();
   releaseRead();await tab.waitForFunction(()=>document.getElementById('shipment-draft')?.dataset.errorCode==='STAFF_PERMISSION_DENIED');
   ok(errors.length===0&&writes.length===0,'A legacy cashier can request drafts, and starting a shipment during a failed read leaves saved drafts intact without an uncaught error',true);
   await tab.unroute(list);

   // Enable job permissions only after the legacy and two-register checks finish.
   await tab.getByRole('button',{name:'Switch employee',exact:true}).first().click();
   await tab.locator('#staff-entry-dialog').waitFor();
   const policy=await fetch(f.origin+'/api/shipment-draft236/enable-job-permissions',{method:'POST'}).then(response=>response.json());
   const holdReply=new Promise(resolve=>{releaseRead=resolve;});
   let reads=0;
   await tab.route(list,async route=>{
    reads++;
    if(reads!==1){await route.fallback();return;}
    const response=await route.fetch();await holdReply;await route.fulfill({response});
   });
   const permittedRead=tab.waitForRequest(draftRead);
   await signIn(f.personId,'246810',tab);await permittedRead;
   await switchTo(policy.receiverId,'482691',tab);
   await tab.waitForFunction(()=>document.body.dataset.staffJobOnly==='true');
   const delivered=tab.waitForResponse(draftRead);releaseRead();await (await delivered).finished();
   await tab.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
   ok(reads===1&&await tab.locator('#shipment-draft').evaluate(section=>section.hidden)&&await tab.locator('#counter-recipient-name').inputValue()==='',
    'A receiving employee makes no shipment-draft lookup and a delayed cashier reply cannot reveal the earlier employee’s drafts',true);
   ok(writes.length===0&&JSON.stringify((await stats()).rows)===before,
    'Changing to a receiving employee while draft reads finish leaves every protected saved draft unchanged',true);

   await tab.unroute(list);
   await switchTo(f.personId,'246810',tab);
   await tab.locator('#station-step-1').click();
   let acknowledgeSave;
   const saving=new Promise(resolve=>{acknowledgeSave=resolve;});
   const holdSave=new Promise(resolve=>{releaseRead=resolve;});
   let saveCount=0;
   await tab.route('**/api/work-drafts/save',async route=>{
    if(++saveCount!==1){await route.fallback();return;}
    const response=await route.fetch();acknowledgeSave();await holdSave;await route.fulfill({response});
   });
   const name=tab.locator('#counter-sender-name');
   await name.fill('SYNTHETIC Queued Edit');await saving;
   await name.fill('SYNTHETIC Queued Edit Complete');
   const flushing=tab.evaluate(()=>new Promise(resolve=>document.addEventListener('shipsimple:before-employee-change',()=>resolve(true),{once:true})));
   await tab.getByRole('button',{name:'Switch employee',exact:true}).first().click();
   await flushing;releaseRead();
   await signIn(policy.receiverId,'482691',tab);
   const newRows=(await stats()).rows.filter(row=>row.data?.sender?.name?.startsWith('SYNTHETIC Queued Edit'));
   ok(saveCount===2&&newRows.length===1&&newRows[0].ownerStaffId===f.personId&&newRows[0].data.sender.name==='SYNTHETIC Queued Edit Complete',
    'A staff switch flushes the final keystrokes into the original cashier’s draft when its earlier save is still finishing',true);
  }finally{releaseRead?.();await context.close();}
 }
 async function verifyRegisterHandoff(){
  const [front,packing]=f.nodes;
  const rows=async()=>(await stats()).rows;
  const readDraft=async id=>(await rows()).find(row=>row.id===id);
  const view=tab=>tab.evaluate(async()=>(await import('./app.mjs')).getShipmentDraftInput());
  const station=tab=>tab.evaluate(async()=> (await fetch('/api/session').then(reply=>reply.json())).station);
  const getRow=(tab,id)=>tab.locator('[data-draft-id="'+id+'"]');
  const reviewButton=tab=>tab.locator('#shipment-draft').getByRole('button',{name:'Check details & get current prices',exact:true});
  const rowData=data=>JSON.stringify([data.sender,data.recipientContact,data.fields,data.packages,data.manualPrices]);

  await page.locator('#station-step-1').click();
  await page.locator('#counter-sender-name').fill('SYNTHETIC Handoff Sender');
  await page.locator('#counter-sender-phone').fill('2095550123');
  await page.locator('#counter-recipient-name').fill('SYNTHETIC Handoff Recipient');
  await page.locator('#destinationStreet').fill('12 Example Street');
  await page.locator('#destinationStreet2').fill('Suite 5');
  await page.locator('#station-next').click();
  await page.locator('#weightLb').fill('2');
  await page.locator('#length').fill('11');
  await page.locator('#add-package-box').click();
  const secondBox=page.locator('#package-boxes>.package-box').nth(1);
  await secondBox.locator('[data-box-field=weightLb]').fill('5');
  await secondBox.locator('[data-box-field=width]').fill('8');
  await page.locator('#station-step-3').click();
  if(await page.getByRole('button',{name:'Use carrier website prices',exact:true}).isVisible())await page.getByRole('button',{name:'Use carrier website prices',exact:true}).click();
  await page.locator('#service-choice-ups').selectOption('UPS Ground');
  await page.locator('#amount-ups').fill('24.75');
  await saved();
  ok(await page.locator('#shipment-draft').getByText('Moving registers? Sign in there with your PIN and choose Continue here.',{exact:true}).isVisible(),'A saved draft explains how to continue with your PIN on the other register');
  const source=(await rows()).find(row=>row.data?.sender?.name==='SYNTHETIC Handoff Sender');
  ok(source?.stationId===front.id&&source.data.packages[1].weightLb==='5'&&source.data.packages[1].height===''&&source.data.manualPrices.some(q=>q.carrier==='ups'&&q.price==='24.75'),'The first register saves an incomplete address, two partial boxes, and an entered carrier cost before quoting');
  const id=source.id;
  const peerContext=await page.context().browser().newContext({viewport:{width:1366,height:1000}});
  try{
   const peer=await peerContext.newPage();
   await watch(peerContext,peer,packing.origin);
   await peer.goto(packing.origin+'/');
   await signIn(f.secondId,'369852',peer);
   await peer.locator('#shipment-draft').getByRole('button',{name:'Continue here',exact:true}).waitFor();
   ok((await station(page)).id===front.id&&(await station(peer)).id===packing.id,'The browser exercises separate register identities and independent employee sessions');
   ok(await getRow(peer,id).count()===0&&await peer.locator('#counter-recipient-name').inputValue()===''&&(await peer.evaluate(id=>fetch('/api/work-drafts/'+id).then(r=>r.status),id))===404,'A different employee on the second register cannot see or reopen the private shipment');
   await switchTo(f.personId,'246810',peer);
   const move=getRow(peer,id).getByRole('button',{name:'Continue here',exact:true});
   await move.waitFor();
   ok(await getRow(peer,id).getByText(new RegExp(front.name)).isVisible(),'The second register identifies where the unfinished shipment was saved');
   await move.click();
   await reviewButton(peer).waitFor();
   await saved(peer);
   const moved=await readDraft(id);
   ok(moved?.stationId===packing.id&&moved.originStationId===front.id&&rowData(await view(peer))===rowData(source.data),'Continue here moves the same draft to the second register with the exact addresses, apartment, two boxes and carrier cost');
   await peer.locator('#station-step-3').click();
   ok(await peer.locator('#amount-ups').inputValue()==='24.75'&&!await peer.locator('#select-ups').isEnabled()&&await peer.evaluate(async()=>(await import('./app.mjs')).getManualSelection()===null),'The carried-over price is visible for reference and still requires a fresh check before payment');
   await page.locator('#station-step-1').click();
   await page.locator('#counter-recipient-phone').fill('2095550190');
   await page.locator('#shipment-draft').getByRole('button',{name:'Show latest draft',exact:true}).waitFor();
   ok(await page.locator('#counter-recipient-phone').inputValue()==='2095550190'&&(await readDraft(id)).data.recipientContact.phone==='','Editing the old register keeps its local typing visible without overwriting the moved draft',true);
   await peer.locator('#station-step-2').click();
   await peer.locator('#package-boxes>.package-box').nth(1).locator('[data-box-field=height]').fill('13');
   await saved(peer);
   const latest=await readDraft(id);
   ok(latest.stationId===packing.id&&latest.data.packages[1].height==='13'&&latest.data.recipientContact.name==='SYNTHETIC Handoff Recipient','The second register can continue editing the original draft without losing the first register’s saved fields');
   await peer.locator('#fast-more-summary').click();
   await peer.locator('#settings-button').click();
   await peer.locator('#manager-dialog').waitFor();
   if(await peer.locator('#unlock-pin').isVisible()){
    await peer.locator('#unlock-pin').fill('824691');
    await peer.locator('#unlock-form button[type=submit]').click();
   }
   await peer.locator('#settings-search').fill('Saved history');
   await peer.locator('#settings-task-saved-history').click();
   await peer.getByRole('button',{name:'Review unfinished typing',exact:true}).click();
   const care=peer.locator('#work-draft-care-dialog');
   const transfer=care.locator('section').filter({has:peer.getByRole('heading',{name:'Shipment · SYNTHETIC Draft Employee A',exact:true})}).filter({has:peer.getByText(new RegExp(packing.name))}).last();
   await transfer.getByLabel('Who will finish this?').selectOption(f.secondId);
   await transfer.getByRole('button',{name:'Review handover',exact:true}).click();
   await care.getByRole('heading',{name:'Give this shipment to SYNTHETIC Draft Employee B?',exact:true}).waitFor();
   await care.getByRole('button',{name:'Give draft to employee',exact:true}).click();
   await care.getByText('Saved. Unfinished typing and original business records are kept.',{exact:true}).waitFor();
   ok((await readDraft(id)).ownerStaffId===f.secondId,'The owner can explicitly hand the shipment to another employee');
   await care.getByRole('button',{name:'Close',exact:true}).click();
   if(await peer.locator('#manager-dialog').isVisible())await peer.locator('#manager-close').click();
   await switchTo(f.secondId,'369852',peer);
   await getRow(peer,id).getByRole('button',{name:'Resume customer',exact:true}).click();
   await reviewButton(peer).waitFor();
   ok(rowData(await view(peer))===rowData(latest.data)&&(await page.evaluate(id=>fetch('/api/work-drafts/'+id).then(r=>r.status),id))===404,'The new employee continues the exact handed-over draft, while the earlier employee loses access');
   const final=await stats();
   ok(final.unchanged&&final.knownJobPreserved&&final.externalRequests===0&&Object.values(final.counters).every(count=>count===0),'Moving or handing over an unfinished shipment changes no sale, prior shipment, carrier, or printer records');
  }finally{await peerContext.close();}
 }
 try{
  await page.setViewportSize({width:1366,height:1000});await page.goto(f.origin+'/');await signIn(f.personId,'246810');await page.locator('#counter-sender-name').fill('SYNTHETIC Sender');await page.locator('#counter-sender-phone').fill('2095550101');await page.locator('#counter-sender-street').fill('1 Example Street');await page.locator('#counter-sender-city').fill('Modesto');await page.locator('#counter-sender-state').fill('CA');await page.locator('#counter-sender-zip').fill('95354');await page.locator('#counter-recipient-name').fill('SYNTHETIC Recipient');await page.locator('#counter-recipient-phone').fill('2095550102');await page.locator('#destinationStreet').fill('7 Example Street');await page.locator('#destinationStreet2').fill('Unit 3');await page.locator('#destinationCity').fill('Fresno');await page.locator('#destinationState').fill('CA');await page.locator('#destination').fill('93710');await page.locator('#station-step-2').click();await page.locator('#weightLb').fill('2');await page.locator('#length').fill('12');await page.locator('#width').fill('10');await page.locator('#height').fill('8');
  await page.getByRole('button',{name:/Add (another )?box/i}).first().click();await page.locator('#package-boxes > .package-box:nth-child(2) [data-box-field=weightLb]').fill('3');await page.locator('#package-boxes > .package-box:nth-child(2) [data-box-field=length]').fill('20');await page.locator('#package-boxes > .package-box:nth-child(2) [data-box-field=width]').fill('12');await page.locator('#package-boxes > .package-box:nth-child(2) [data-box-field=height]').fill('');
  await page.evaluate(async()=>{const app=await import('./app.mjs'),data=app.getShipmentDraftInput();data.manualPrices=[{carrier:'ups',price:'18.50',service:'UPS Ground',basis:'account'}];data.contentsScreening={version:1,answer:'review',categories:['batteries']};data.unitNotes={sender:'Earlier Suite 5',recipient:''};data.customs={version:1,reason:'GIFT',signer:'SYNTHETIC signer',exportStatement:'NOEEI 30.37(a)',invoiceNumber:'',boxes:[{items:[{description:'Cotton blue shirt',quantity:'2',unitValue:'7.50',unitWeightOunces:'2.125',hsCode:'610910',countryOfManufacture:'US'}]},{items:[{description:'Paper book',quantity:'1',unitValue:'5.',unitWeightOunces:'3',hsCode:'490199',countryOfManufacture:'US'}]}]};app.applyShipmentDraftInput(data,{recovered:false});document.getElementById('destinationStreet').dispatchEvent(new Event('input',{bubbles:true}));});await saved();let state=await stats(),original=state.rows.find(row=>row.ownerStaffId===f.personId);ok(!!original&&original.data.sender.name==='SYNTHETIC Sender'&&original.data.recipientContact.name==='SYNTHETIC Recipient','Separate sender and recipient typing is acknowledged by the real protected draft API');ok(original.data.packages.length===2&&original.data.packages[1].weightLb==='3'&&original.data.packages[1].height==='','Two packages retain valid partial typing without requiring a completed quote');ok(original.data.manualPrices.find(q=>q.carrier==='ups').price==='18.50','Entered carrier prices are saved only as reference text');ok(state.protectedBytes>0&&!state.plaintextLeaked,'Acknowledged drafts are encrypted in the task-owned protected file');const draftId=original.id;
  await page.reload();await page.locator('#shipment-draft').getByRole('button',{name:'Resume customer',exact:true}).waitFor();ok(await page.locator('#counter-recipient-name').inputValue()==='','Refresh offers recovery without putting private contact details into the blank form automatically');await page.locator('#shipment-draft').getByRole('button',{name:'Resume customer',exact:true}).click();await page.locator('#shipment-draft').getByRole('button',{name:'Check details & get current prices',exact:true}).waitFor();ok(await page.locator('#counter-sender-name').inputValue()==='SYNTHETIC Sender'&&await page.locator('#counter-recipient-name').inputValue()==='SYNTHETIC Recipient','One Continue action restores the original employee’s sender and recipient');ok(await page.locator('#package-boxes > .package-box:nth-child(2) [data-box-field=weightLb]').inputValue()==='3','Recovery rebuilds the second box with the original partial measurement');ok(await page.evaluate(async()=>{const app=await import('./app.mjs'),d=app.getShipmentDraftInput();return d.customs?.boxes[1]?.items[0]?.unitValue==='5.'&&d.customs.signer==='SYNTHETIC signer'&&d.unitNotes.sender==='Earlier Suite 5';}),'Partial customs item typing and an unconfirmed earlier unit remain available after restore');ok(await page.locator('#contents-category-batteries').isChecked(),'Hazard categories remain visible warnings after restore');ok(await page.evaluate(()=>document.body.dataset.shipmentDraftReview==='true'&&!document.querySelector('#box-1-packaging-confirm')?.checked&&!document.querySelector('#customs-check')?.checked),'Recovery clears physical/customs approvals and requires a fresh price review');ok(await page.evaluate(async()=>{const a=await import('./app.mjs');return a.getManualSelection()===null&&!a.getPackageSnapshot().ready;}),'Restored carrier amounts cannot become a selected or purchase-ready quote');ok((await stats()).counters.rateSearches===0&&(await stats()).counters.purchases===0&&(await stats()).counters.prints===0,'Resuming typing makes no carrier search, label purchase or print action');await saved();
  await fetch(f.origin+'/api/shipment-draft236/reopen',{method:'POST'});await page.reload();await signIn(f.personId,'246810');await page.locator('#shipment-draft').getByRole('button',{name:'Resume customer',exact:true}).click();await page.locator('#shipment-draft').getByRole('button',{name:'Check details & get current prices',exact:true}).waitFor();ok((await stats()).reopens===1&&await page.locator('#destinationStreet').inputValue()==='7 Example Street','Closing and reopening the protected store restores acknowledged typing after a fresh PIN');await saved();
  await switchTo(f.secondId,'369852');await page.waitForFunction(()=>document.getElementById('counter-recipient-name')?.value==='');ok(await page.locator('#counter-sender-name').inputValue()===''&&await page.locator('#destinationStreet').inputValue()==='','Switching employees immediately clears customer and address fields');ok(await page.locator('#shipment-draft').getByRole('button',{name:'Resume customer',exact:true}).count()===0,'Another employee cannot enumerate the original employee’s draft');const privateCheck=await page.evaluate(async id=>{const response=await fetch('/api/work-drafts/'+id);return response.status;},draftId);ok(privateCheck===404,'A second employee cannot fetch the first employee’s draft directly');await page.locator('#counter-recipient-name').fill('SYNTHETIC Employee B recipient');await saved();await switchTo(f.personId,'246810');await page.locator('#shipment-draft').getByRole('button',{name:'Resume customer',exact:true}).click();await page.locator('#shipment-draft').getByRole('button',{name:'Check details & get current prices',exact:true}).waitFor();ok(await page.locator('#counter-recipient-name').inputValue()==='SYNTHETIC Recipient','Returning with a fresh PIN resumes only the original employee’s private typing');await saved();
  let dropped=false,saveRequests=[];await page.route('**/api/work-drafts/save',async route=>{saveRequests.push(route.request().postDataJSON());if(!dropped){dropped=true;const response=await route.fetch();if(!response.ok())throw Error('Controlled lost reply must follow a real committed draft');return route.abort('failed');}return route.continue();});await page.locator('#counter-recipient-phone').fill('2095550199');await page.locator('#shipment-draft').getByRole('button',{name:'Check draft save',exact:true}).waitFor();const beforeRecover=(await stats()).rows.find(row=>row.id===draftId).revision;await page.locator('#shipment-draft').getByRole('button',{name:'Check draft save',exact:true}).click();await saved();ok((await stats()).rows.find(row=>row.id===draftId).revision===beforeRecover&&saveRequests.length===1,'A reply lost after commit is recovered by its original receipt without duplicating a save',true);await page.unroute('**/api/work-drafts/save');
  const other=await page.context().newPage();other.on('dialog',d=>d.accept());await other.goto(f.origin+'/');await other.locator('#shipment-draft').getByRole('button',{name:'Resume customer',exact:true}).click();await other.locator('#shipment-draft').getByRole('button',{name:'Check details & get current prices',exact:true}).waitFor();await page.locator('#counter-recipient-phone').fill('2095550177');await page.locator('#shipment-draft').getByRole('button',{name:'Show latest draft',exact:true}).waitFor();ok(await page.locator('#counter-recipient-phone').inputValue()==='2095550177','A second editing window causes a clear conflict while keeping this window’s latest typing',true);ok((await stats()).rows.find(row=>row.id===draftId).data.recipientContact.phone==='2095550199','The older editing lease cannot overwrite the saved draft from another window',true);await other.close();
  await page.addScriptTag({url:f.origin+'/api/shipment-draft236/axe.js'});const light=await page.evaluate(async()=>{const result=await axe.run('#shipment-draft',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}});return result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,failureSummary:n.failureSummary}))}));});ok(light.length===0,'The draft recovery bar passes scoped WCAG A and AA checks');await page.screenshot({path:'output/playwright/shipment-draft236-desktop.png'});await page.setViewportSize({width:550,height:800});await page.evaluate(()=>document.documentElement.dataset.counterTheme='dark');await page.waitForTimeout(450);ok(await page.locator('#shipment-draft').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Recovery actions fit a narrow screen without horizontal clipping');const dark=await page.evaluate(async()=>{const result=await axe.run('#shipment-draft',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}});return result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,failureSummary:n.failureSummary}))}));});ok(dark.length===0,'The narrow dark recovery bar passes the same accessibility checks');await page.screenshot({path:'output/playwright/shipment-draft236-narrow-dark.png'});
  await page.locator('#shipment-draft').getByRole('button',{name:'Show latest draft',exact:true}).click();await page.locator('#shipment-draft').getByRole('button',{name:'Use saved draft instead',exact:true}).click();await page.locator('[data-draft-id="'+draftId+'"]').getByRole('button',{name:'Resume customer',exact:true}).click();let resumeDraftSave;
  const holdDraftSave=new Promise(resolve=>{resumeDraftSave=resolve;});
  let draftSaveStarted;
  const savingDraft=new Promise(resolve=>{draftSaveStarted=resolve;});
  const holdSave=async route=>{draftSaveStarted();await holdDraftSave;await route.fallback();};
  await page.route('**/api/work-drafts/save',holdSave);
  try{
   await page.locator('#shipment-draft').getByRole('button',{name:'Save & switch shipment',exact:true}).click();
   await savingDraft;
   ok(await page.locator('.counter-layout').evaluate(element=>element.inert),'Shipment entry pauses while saving the first draft before a switch',true);
   resumeDraftSave();
   await saved();
  }finally{resumeDraftSave();await page.unroute('**/api/work-drafts/save',holdSave);}
  ok(!await page.locator('.counter-layout').evaluate(element=>element.inert),'Shipment entry is available after the switch',true);
  ok((await stats()).rows.some(row=>row.ownerStaffId===f.personId&&row.id!==draftId&&row.data.recipientContact.phone==='2095550177'),'Save & switch keeps conflicting local typing in a separate acknowledged draft',true);await page.setViewportSize({width:1366,height:1000});const sourceHint=await page.evaluate(()=>{const id=crypto.randomUUID();document.dispatchEvent(new CustomEvent('shipsimple:job-saved',{detail:{jobId:id}}));return id;});await page.locator('#shipment-draft').getByRole('button',{name:'Open saved shipment',exact:true}).waitFor();state=await stats();ok(state.rows.find(row=>row.id===draftId).data.pendingSavedShipmentId===sourceHint,'An unproven saved-job hint is durable while completion remains rejected',true);await page.reload();await page.locator('[data-draft-id="'+draftId+'"]').getByRole('button',{name:'Resume customer',exact:true}).click();await page.locator('#shipment-draft').getByRole('button',{name:'Open saved shipment',exact:true}).waitFor();ok(await page.locator('#counter-recipient-name').inputValue()===''&&await page.locator('#package-form').evaluate(el=>el.inert),'A draft linked to an original saved job cannot silently become a new shipment');await page.locator('#shipment-draft').getByRole('button',{name:'Open saved shipment',exact:true}).click();await page.locator('#shipment-draft').getByRole('button',{name:'Review earlier typing',exact:true}).waitFor();ok(await page.locator('#counter-recipient-name').inputValue()==='','A missing original job requires an explicit review action before private typing is reapplied',true);await page.locator('#shipment-draft').getByRole('button',{name:'Review earlier typing',exact:true}).click();await saved();ok(await page.locator('#counter-recipient-name').inputValue()==='SYNTHETIC Recipient'&&!await page.locator('#package-form').evaluate(el=>el.inert),'Explicit review restores editable typing while keeping current-price approval unset');const knownId=(await stats()).knownJobId;await page.evaluate(id=>document.dispatchEvent(new CustomEvent('shipsimple:job-saved',{detail:{jobId:id}})),knownId);await page.locator('#shipment-draft').getByRole('button',{name:'Open saved shipment',exact:true}).click();const savedCheckout=page.locator('#checkout-dialog');await savedCheckout.waitFor();await savedCheckout.locator('summary').filter({hasText:/shipment reference/i}).click();ok(await savedCheckout.locator('code').filter({hasText:knownId}).isVisible(),'Opening a linked known record shows that original saved shipment without creating another one',true);await page.keyboard.press('Escape');await page.locator('#checkout-dialog').waitFor({state:'hidden'});await page.locator('#shipment-draft').getByRole('button',{name:'Discard typing draft',exact:true}).click();await page.locator('#shipment-draft').getByRole('button',{name:'Keep draft',exact:true}).click();ok((await stats()).rows.some(row=>row.id===draftId),'Cancelling Discard keeps the protected typing');await page.locator('#shipment-draft').getByRole('button',{name:'Discard typing draft',exact:true}).click();await page.locator('#shipment-draft').getByRole('button',{name:'Discard draft',exact:true}).click();await page.waitForFunction(()=>document.getElementById('counter-recipient-name')?.value==='');ok(!(await stats()).rows.some(row=>row.id===draftId),'Confirmed discard removes only this temporary draft and clears its form');state=await stats();ok(state.unchanged&&state.knownJobPreserved&&state.counters.purchases===0&&state.counters.prints===0,'Unrelated register state and local print/purchase queues stay unchanged');await verifyRegisterHandoff();await verifyDraftReadAccess();ok(errors.length===0,'The full shipment recovery workflow has no uncaught browser errors');page.context().__shipmentDraftResult={actualFullApp:true,protectedStoreReopened:true,passed:checks.length,controlledPassed:controlledChecks.length,failed:0,checks,controlledChecks,errors,blockedExternal:blocked.length,axe:{light,dark}};
 }catch(error){page.context().__shipmentDraftResult={actualFullApp:true,passed:checks.length,controlledPassed:controlledChecks.length,failed:1,error:error.stack,draftBar:await page.locator('#shipment-draft').innerText().catch(()=>''),draftErrorCode:await page.locator('#shipment-draft').getAttribute('data-error-code').catch(()=>''),checks,controlledChecks,errors,blockedExternal:blocked.length};throw error;}return page.context().__shipmentDraftResult;
}
