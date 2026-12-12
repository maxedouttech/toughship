async page=>{
 const counterNav = page.context().counterNavigation;
 const f=page.context().__e06Fixture,checks=[],sessionSetup=[],errors=[];if(!f?.isolation||f.memoryOnly||f.nodes.some(n=>[4173,4174,4175].includes(Number(new URL(n.origin).port))))throw Error('Owned protected disposable station runtimes required');const ok=(v,label)=>{if(!v)throw Error(label);checks.push(label);};page.setDefaultTimeout(25000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.dismiss());await page.context().route('**/*',r=>f.nodes.some(n=>new URL(r.request().url()).origin===n.origin)?r.continue():r.abort());let secondContext;
 const install=async(target,index=0,person=f.people[0])=>{await target.goto(f.nodes[index].origin+'/');await target.locator('#staff-entry-dialog').waitFor();await target.locator('#staff-entry-person').selectOption(person.id);await target.locator('#staff-entry-pin').fill(person.pin);await target.locator('#staff-entry-submit').click();await target.locator('#staff-entry-dialog').waitFor({state:'hidden'});await target.evaluate(async ownerPin=>{const s=await fetch('/api/session').then(r=>r.json()),release=document.querySelector('meta[name=shipsimple-release]').content;const response=await fetch('/api/unlock',{method:'POST',headers:{'content-type':'application/json','x-csrf-token':s.csrfToken,'x-shipsimple-browser-release':release},body:JSON.stringify({pin:ownerPin})});if(!response.ok)throw Error(await response.text());const connected=await import('./connected.mjs');await connected.refreshConnectedState({invalidateQuotes:false});window.__e06api=(path,payload)=>connected.api(path,payload,payload===undefined?'GET':'POST');const {createCatalogIdentifiersUI}=await import('./catalog-identifiers-ui.mjs');window.__e06codes=createCatalogIdentifiersUI({api:connected.api,getContext:connected.getContext});},f.ownerPin);};
 const open=async(target,itemId=null)=>{await target.evaluate(itemId=>__e06codes.open({itemId}),itemId);await target.locator('#catalog-identifiers-dialog').waitFor();};const stats=()=>fetch(f.origin+'/api/e06/status').then(r=>r.json());
 try{
  await page.setViewportSize({width:1366,height:950});await install(page);await open(page,f.item.id);await page.getByRole('button',{name:'Add an extra barcode',exact:true}).click();await page.locator('[data-identifier-field=extra_barcode]').fill('CASE-SYNTHETIC');await page.locator('[data-identifier-field=type]').selectOption('case');const quantity=page.locator('[data-identifier-field=units_per_scan]');
  await quantity.fill('8');
  let releasePreview;
  const delayed=new Promise(resolve=>releasePreview=resolve);
  await page.route('**/identifiers/import/preview',async route=>{
   const response=await route.fetch();
   await delayed;
   await route.fulfill({response});
  },{times:1});
  await Promise.all([page.waitForRequest('**/identifiers/import/preview',{timeout:7000}),quantity.press('Enter')]);
  await quantity.fill('12');
  releasePreview();
  await page.waitForFunction(()=>document.querySelector('#catalog-identifiers-dialog .ri-status')?.textContent.includes('latest entries'));
  ok(await quantity.inputValue()==='12'&&!await page.locator('#identifiers-save').count(),'A delayed review cannot replace a newer quantity entered before the result arrives');
  await page.getByRole('button',{name:'Review codes',exact:true}).click();await page.locator('#identifiers-save').waitFor();ok((await stats()).catalog.identifierLookup===undefined,'Typing and reviewing a case code does not approve it');ok(!(await page.locator('#identifiers-reviewed').isChecked()),'A restored or rebuilt code review starts unchecked');
  ok(await page.locator('#catalog-identifiers-dialog .identifiers-import-row h3').evaluate(n=>n===document.activeElement)&&
    (await page.locator('#catalog-identifiers-dialog .identifiers-import-row').innerText()).includes('12 individual items'),
    'Review returns keyboard focus to the corrected row and displays the latest quantity');
  await page.screenshot({path:'output/playwright/catalog-identifiers-e06-review.png'});
  await page.locator('#identifiers-reviewed').check();await page.locator('#identifiers-save').click();await page.waitForFunction(()=>document.querySelector('#catalog-identifiers-dialog .ri-status')?.textContent.includes('Extra codes saved'));let state=await stats();ok(state.catalog.identifierLookup.codes.some(row=>row.code==='CASE-SYNTHETIC'&&row.unitsPerScan===12),'Explicit approval saves twelve individual units under the original stable product');ok(state.workDrafts.closed.some(row=>row.kind==='identifier_import'&&row.status==='completed'),'The original protected import draft closes against its exact immutable result');ok(state.privateEncrypted,'Unfinished CSV and code receipts are encrypted on disk');
  await page.getByRole('button',{name:'Close',exact:true}).last().click();
  await open(page,f.onlyAliasItem.id);
  await page.getByRole('button',{name:'Add an extra barcode',exact:true}).click();
  await page.locator('[data-identifier-field=extra_barcode]').fill('UNIT-ALIAS-77');
  await page.getByRole('button',{name:'Review codes',exact:true}).click();
  await page.locator('#identifiers-reviewed').check();
  await page.locator('#identifiers-save').click();
  await page.waitForFunction(()=>document.querySelector('#catalog-identifiers-dialog .ri-status')?.textContent.includes('Extra codes saved'));
  await page.locator('#catalog-identifiers-dialog').getByRole('button',{name:'Close',exact:true}).click();
  await page.evaluate(async()=>(await import('/register-ui.mjs')).openInventory());const inventorySearch=page.locator('#ri-search');await inventorySearch.waitFor();
  const aliasOnlyRow=page.locator('#ri-items article[data-item-id="'+f.onlyAliasItem.id+'"]');
  await page.locator('#ri-status-filter').selectOption('missing');
  ok(!await aliasOnlyRow.count(),'Needs a barcode excludes an item with an approved scannable extra code.');
  await page.locator('#ri-status-filter').selectOption('active');
  await inventorySearch.fill('UNIT-ALIAS-77');
  ok((await aliasOnlyRow.innerText()).includes('UNIT-ALIAS-77')&&await aliasOnlyRow.getByRole('button',{name:'Edit item',exact:true}).isVisible(),'An alias-only item displays its real scan code and the regular edit action.');
  await page.locator('#ri-status-filter').selectOption('stopped');await inventorySearch.fill(f.item.barcode);await inventorySearch.press('Enter');
  ok(await inventorySearch.isVisible()&&!await page.locator('#ri-item-name').count()&&!await page.locator('#ri-add-scanned-barcode').count(),'A scanned code hidden by the active stock filter neither opens an item nor offers a duplicate barcode.');
  await page.getByRole('button',{name:'Clear filters',exact:true}).click();ok(await inventorySearch.inputValue()===f.item.barcode&&await page.locator('#ri-items [data-item-id]').first().isVisible(),'Clearing filters keeps the scanned code and brings the matching item into view.');
  await inventorySearch.fill('CASE-SYNTHETIC');await inventorySearch.press('Enter');await page.locator('#ri-item-name').waitFor();
  ok(await page.locator('#ri-item-name').inputValue()===f.item.name,'Pressing Enter on an exact extra barcode opens the matching inventory item.');
  await page.locator('#ri-close').click();await page.locator('#retail-inventory-dialog').waitFor({state:'hidden'});
  await page.evaluate(()=>document.dispatchEvent(new CustomEvent('shipsimple:register-open')));if(!await page.locator('#register-dialog').isVisible())await counterNav.open(page,'register');await page.locator('#register-search').fill('CASE-SYNTHETIC');await page.locator('#register-search').press('Enter');await page.waitForFunction(()=>document.querySelector('#register-dialog .register-line-tools .register-qty-input')?.value==='12');ok((await page.locator('#register-dialog .register-lines').innerText()).includes('12 × $3.99'),'Scanning the approved case immediately adds twelve items at the unchanged individual price');
  await page.evaluate(()=>document.getElementById('register-dialog').close());secondContext=await page.context().browser().newContext();await secondContext.route('**/*',r=>f.nodes.some(n=>new URL(r.request().url()).origin===n.origin)?r.continue():r.abort());const second=await secondContext.newPage();second.on('pageerror',e=>errors.push(e.message));await install(second,1);const lookup=await second.evaluate(()=>__e06api('/api/register/catalog'));ok(lookup.identifierLookup.codes.some(row=>row.code==='CASE-SYNTHETIC'&&row.itemId===f.item.id&&row.unitsPerScan===12),'A separate register reads the same code and approved unit count');
  await open(second,f.item.id);const csv='item_id,current_barcode,extra_barcode,type,units_per_scan,supplier_name,supplier_sku\r\n'+f.item.id+',000123,00000077,unit,1,,\r\n'+f.item.id+',000123,CASE-REMOVED,case,bad,,\r\n';await second.locator('#identifiers-file').setInputFiles({name:'SYNTHETIC extra codes.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});await second.locator('#identifiers-save').waitFor();ok(await second.locator('#identifiers-save').isDisabled(),'An invalid case quantity blocks approval without changing any item');await second.locator('.identifiers-import-row').nth(1).getByRole('button',{name:'Edit',exact:true}).click();await second.locator('[data-identifier-field=units_per_scan]').fill('24');await second.getByRole('button',{name:'Review codes',exact:true}).click();await second.locator('#identifiers-save').waitFor();ok(await second.locator('#identifiers-save').isEnabled(),'Editing a CSV row rebuilds the review with its explicit case quantity');await second.locator('.identifiers-import-row').nth(1).getByRole('button',{name:'Remove',exact:true}).click();await second.waitForFunction(()=>document.querySelector('#catalog-identifiers-dialog .ri-list')?.textContent.includes('Removed from this import'));const before=(await stats()).catalog.identifiers.eventCount;await second.evaluate(async person=>{await __e06api('/api/staff/sign-in',{staffId:person.id,pin:person.pin});const c=await import('./connected.mjs');await c.refreshConnectedState({invalidateQuotes:false});document.dispatchEvent(new CustomEvent('shipsimple:staff',{detail:c.getContext().state.staff}));},f.people[1]);await second.locator('#catalog-identifiers-dialog').waitFor({state:'hidden'});ok((await stats()).catalog.identifiers.eventCount===before,'Switching employees hides private code typing and never approves it');
  try{await second.evaluate(async({person,pin})=>{
   const c=await import('./connected.mjs'),steps=window.__fixtureSessionSetup=[];let originalKey;
   const record=phase=>{const state=c.getContext().state;steps.push({phase,expectedEmployee:state?.staff?.current?.id===person.id,signInRequired:state?.staff?.signInRequired===true,ownerUnlocked:state?.manager?.unlocked===true,samePin:originalKey===undefined?null:state?.staff?.current?.signInKey===originalKey});return state;};
   try{record('before-sign-in');await __e06api('/api/staff/sign-in',{staffId:person.id,pin:person.pin});await c.refreshConnectedState({invalidateQuotes:false});const current=record('before-owner-unlock');if(current?.staff?.current?.id!==person.id||current.staff.signInRequired)throw Error('Fixture employee refresh did not confirm the requested sign-in before owner unlock.');originalKey=current.staff.current.signInKey;await __e06api('/api/unlock',{pin});await c.refreshConnectedState({invalidateQuotes:false});const final=record('after-owner-unlock');if(final?.staff?.current?.id!==person.id||final.staff.current.signInKey!==originalKey||final.staff.signInRequired||final.manager?.unlocked!==true)throw Error('Fixture owner refresh changed the requested employee or did not confirm owner access.');}finally{record('helper-end');}
  },{person:f.people[0],pin:f.ownerPin});}finally{sessionSetup.push(...await second.evaluate(()=>window.__fixtureSessionSetup||[]).catch(()=>[]));}await open(second);await second.locator('#catalog-identifiers-dialog .import-draft-panel').getByRole('button',{name:'Continue this import',exact:true}).click();await second.locator('#identifiers-save').waitFor();ok((await second.locator('#catalog-identifiers-dialog .ri-list').innerText()).includes('00000077'),'The original employee explicitly resumes the same leading-zero code');ok((await second.locator('#catalog-identifiers-dialog .ri-list').innerText()).includes('Removed from this import'),'CSV corrections and removed rows survive employee switching');ok(!(await second.locator('#identifiers-reviewed').isChecked()),'Returning to a private draft never restores approval');
  await second.setViewportSize({width:550,height:800});await second.screenshot({path:'output/playwright/catalog-identifiers-e06-narrow.png'});ok(await second.locator('#catalog-identifiers-dialog').evaluate(n=>n.scrollWidth<=n.clientWidth+1),'The code review fits a narrow counter screen without clipped controls');await page.screenshot({path:'output/playwright/catalog-identifiers-e06-desktop.png'});
  const codes=second.locator('#catalog-identifiers-dialog');
  const command=name=>codes.getByRole('button',{name,exact:true});
  const idle=()=>second.waitForFunction(()=>!document.getElementById('catalog-identifiers-dialog').hasAttribute('aria-busy'));
  const resumeButtons=codes.getByRole('button',{name:'Continue this import',exact:true});
  const beginning=(await stats()).workDrafts.drafts.find(row=>row.kind==='identifier_import');
  await command('Back to codes').click();
  await idle();
  ok(beginning&&await resumeButtons.count()===1,'Back immediately exposes the saved import on the codes screen');
  await command('Add an extra barcode').click();
  ok(!await resumeButtons.count(),'Other import controls cannot change the draft during code entry');
  const product=codes.locator('[data-identifier-field=item_id]');
  ok(await product.evaluate(n=>n===document.activeElement),'A new code starts with product selection when no product was supplied');
  await command('Back').click();
  await idle();
  ok((await stats()).workDrafts.drafts.length===1,'Leaving an untouched entry does not claim an empty draft');
  await command('Add an extra barcode').click();
  await product.selectOption(f.item.id);
  await codes.locator('[data-identifier-field=type]').selectOption('supplier');
  await codes.locator('[data-identifier-field=supplier_name]').fill('Sample supply');
  await codes.locator('[data-identifier-field=supplier_sku]').fill('PO-009');
  await command('Review codes').click();
  await second.locator('#identifiers-save').waitFor();
  await command('Edit').click();
  ok(await codes.locator('[data-identifier-field=supplier_name]').evaluate(n=>n===document.activeElement),'Editing a reference focuses its visible supplier field');
  await command('Back').click();
  await idle();
  const unfinished=(await stats()).workDrafts.drafts.filter(row=>row.kind==='identifier_import');
  ok(await resumeButtons.count()===2&&unfinished.some(row=>row.id===beginning.id&&row.contentFingerprint===beginning.contentFingerprint)
     &&unfinished.some(row=>row.id!==beginning.id&&JSON.stringify(row.data).includes('PO-009')),
     'A separate supplier entry never overwrites the private CSV left through Back');
  state=await stats();ok(state.unrelatedPreserved,'Original store settings are unchanged');ok(state.blockedExternal===0&&state.counters.purchases===0&&state.counters.prints===0&&state.counters.rateSearches===0,'Extra-code setup and scanning trigger no carrier, printing or external action');ok(errors.length===0,'The complete extra-code workflow has no uncaught browser errors');page.context().__e06Result={sessionSetup,actualFullApp:true,passed:checks.length,failed:0,checks,errors};
 }catch(error){page.context().__e06Result={sessionSetup,actualFullApp:true,passed:checks.length,failed:1,error:error.stack,checks,errors};throw error;}finally{await secondContext?.close();}return page.context().__e06Result;
}
