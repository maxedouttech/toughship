async page=>{
 const context=page.context(),f=context.__packing221Fixture,checks=[],errors=[],blocked=[],ok=(value,label)=>{if(!value)throw Error(label);checks.push(label);};context.__packing221Result={passed:0,checks,errors,blocked};
 if(!f?.memoryOnly||[4173,4174].includes(f.port))throw Error('Disposable strict fixture required');
 page.on('pageerror',e=>errors.push(e.message));await context.route('**/*',route=>new URL(route.request().url()).origin===f.origin?route.continue():(blocked.push(route.request().url()),route.abort()));
 try{
  await page.setViewportSize({width:1366,height:900});await page.locator('#staff-entry-person').selectOption(f.people[0].id);await page.locator('#staff-entry-pin').fill(f.people[0].pin);await page.locator('#staff-entry-submit').click();await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});
  await page.locator('#station-step-2').click();
  await page.locator('#packing-section > summary').click();await page.getByRole('button',{name:'Add one Small box',exact:true}).waitFor();ok(await page.getByRole('button',{name:'Add one Small box',exact:true}).isEnabled(),'Saved packing prices load after employee sign-in without opening owner setup');await page.locator('#packing-setup-link').click();await page.locator('#packing-manager-dialog').waitFor();ok(await page.locator('#packing-unlock-form').isVisible(),'Stock links stay behind the owner unlock');await page.locator('#packing-manager-pin').fill(f.ownerPin);await page.locator('#packing-unlock-form button').click();await page.locator('#packing-catalog-form').waitFor({state:'visible'});
  const row=page.locator('[data-item-id="box-small"]');await row.locator('[data-field=price]').fill('3.50');await row.locator('summary').click();const pick=row.locator('[data-field=inventory]'),names=await pick.locator('option').allTextContents();ok(names[0]==='Do not count stock'&&names.some(s=>s.includes('Small supply box')),'Packing setup offers one optional stock link with the current shared count');ok(!names.some(s=>/Uncounted labor|Hidden old box/.test(s)),'Untracked labor and inactive items cannot be picked');const id=await pick.locator('option').nth(1).getAttribute('value');await pick.selectOption(id);
  ok((await row.innerText()).includes('Each paid charge takes 1'),'The owner sees exactly when and how much stock will be used');
  for(const width of [1366,620,320])for(const theme of ['light','dark'])for(const large of [false,true]){await page.setViewportSize({width,height:900});await page.evaluate(({theme,large})=>{document.documentElement.dataset.counterTheme=theme;document.documentElement.dataset.counterLarge=String(large);},{theme,large});await row.scrollIntoViewIfNeeded();ok(await page.locator('#packing-manager-dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'Stock options fit '+width+'px '+theme+' '+large);ok(await page.locator('#packing-save-catalog').evaluate(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;}),'Save stays visible at '+width+'px '+theme+' '+large);}
  await page.evaluate(()=>{document.documentElement.dataset.counterTheme='light';document.documentElement.dataset.counterLarge='false';});await page.setViewportSize({width:1366,height:900});await page.screenshot({path:'output/playwright/packing221-stock-link-desktop.png'});await page.locator('#packing-save-catalog').click();await page.locator('#packing-manager-dialog').waitFor({state:'hidden'});
  let catalog=await page.evaluate(()=>fetch('/api/packing/catalog').then(r=>r.json()));ok(catalog.items.find(x=>x.id==='box-small').inventoryItemId===id,'Save stores the chosen supply link');ok((await page.evaluate(()=>fetch('/api/session').then(r=>r.json()))).manager.unlocked===false,'Saving closes temporary owner access');
  const section=page.locator('#packing-section');if(!await section.evaluate(e=>e.open))await section.locator('summary').click();await page.getByRole('button',{name:'Add one Small box',exact:true}).click();ok(await page.locator('#packing-summary-total').innerText()==='$3.50','The clerk adds the same simple packing charge with no extra stock step');const status=await page.evaluate(()=>fetch('/api/packing-qa/status').then(r=>r.json()));ok(status.registerHash===status.originalRegisterHash,'Adding an unpaid charge does not deduct stock or change any saved sale');
  const qty=page.getByRole('spinbutton',{name:'Small box quantity'}),addSmall=page.getByRole('button',{name:'Add one Small box',exact:true});
  await qty.fill('2');
  await qty.press('Enter');
  ok(await qty.evaluate(n=>document.activeElement===n&&n.value==='2'),'Enter keeps quantity focus');
  await qty.fill('');
  await qty.press('Enter');
  ok(await qty.inputValue()==='2'&&await page.locator('#packing-summary-total').innerText()==='$7.00','Blank quantity cannot remove an existing charge');
  await qty.press('ControlOrMeta+a');
  await qty.pressSequentially('2e');
  await qty.press('Enter');
  ok(await qty.inputValue()==='2'&&await page.locator('#packing-error').innerText().then(t=>t.includes('whole')),'A partial exponent preserves the prior charge');
  await qty.fill('3');
  await addSmall.click();
  ok(await qty.inputValue()==='4'&&await addSmall.evaluate(n=>document.activeElement===n),'Blur commits typed quantity and the next click adds one without replacing the button');
  await qty.fill('1');
  await qty.press('Enter');
  await page.locator('#packing-setup-link').click();await page.locator('#packing-manager-pin').fill(f.ownerPin);await page.locator('#packing-unlock-form button').click();await page.locator('#packing-catalog-form').waitFor({state:'visible'});const reopened=page.locator('[data-item-id="box-small"]');await reopened.locator('summary').click();ok(await reopened.locator('[data-field=inventory]').inputValue()===id,'The saved link is clear when setup is opened again');await reopened.locator('[data-field=inventory]').selectOption('');
  const cost=reopened.locator('[data-field=cost]'),search=page.locator('#packing-catalog-search');
  await cost.fill('1.222');
  await reopened.locator('summary').click();
  await search.fill('No matching packing charge');
  await page.locator('#packing-save-catalog').click();
  await page.waitForFunction(()=>document.activeElement?.dataset.field==='cost');
  ok(await cost.isVisible()&&await search.inputValue()===''&&await cost.getAttribute('aria-invalid')==='true','Invalid cost reopens hidden stock options and clears the filter');
  await cost.fill('1.25');
  await cost.press('Escape');
  const decision=page.locator('#packing-discard-panel');
  await decision.waitFor();
  ok(await decision.getByText('Keep editing').evaluate(n=>document.activeElement===n),'Escape offers a safe default for unsaved edits');
  await page.screenshot({path:'output/playwright/packing221-discard.png'});
  await page.keyboard.press('Escape');
  ok(await cost.evaluate(n=>document.activeElement===n&&n.value==='1.25'),'Keeping edits restores the focused cost field');
  await page.locator('#packing-manager-close').click();
  await decision.getByText('Keep editing').click();
  ok(await reopened.locator('[data-field=inventory]').inputValue()==='','Close protects pending stock links too');
  await page.locator('#packing-cancel').click();await page.locator('#packing-manager-dialog').waitFor({state:'hidden'});catalog=await page.evaluate(()=>fetch('/api/packing/catalog').then(r=>r.json()));ok(catalog.items.find(x=>x.id==='box-small').inventoryItemId===id,'Cancel keeps the saved link unchanged');
  await page.locator('#packing-setup-link').click();await page.locator('#packing-manager-pin').fill(f.ownerPin);await page.locator('#packing-unlock-form button').click();await page.locator('#packing-catalog-form').waitFor({state:'visible'});await page.locator('[data-item-id="box-small"] summary').click();await page.locator('[data-item-id="box-small"] [data-field=inventory]').selectOption('');await page.locator('#packing-save-catalog').click();await page.locator('#packing-manager-dialog').waitFor({state:'hidden'});catalog=await page.evaluate(()=>fetch('/api/packing/catalog').then(r=>r.json()));ok(!catalog.items.find(x=>x.id==='box-small').inventoryItemId,'Choosing Do not count stock and saving removes the link');
  await page.getByRole('button',{name:'Add one Small box',exact:true}).click();const changed=await page.evaluate(()=>fetch('/api/packing-qa/change-prices',{method:'POST'}).then(r=>r.json())),controlledLabel='Controlled second-register price change updates only the synthetic catalog';ok(changed.isolated===true,controlledLabel);await section.locator('summary').first().click();await section.locator('summary').first().click();await page.getByText('$4.50 each',{exact:true}).waitFor();ok(await page.locator('#packing-summary-total').innerText()==='Optional','Reopening packing loads another register’s price change for the same signed-in employee');ok((await page.locator('#packing-error').innerText()).includes('old packing charges were cleared'),'Changed prices explicitly explain that old charges need to be added again');await page.getByRole('button',{name:'Add one Small box',exact:true}).click();ok(await page.locator('#packing-summary-total').innerText()==='$4.50','The clerk can add the current charge immediately without reloading or switching employees');
  ok(errors.length===0&&blocked.length===0,'The whole setup and counter flow completes without browser errors or outside requests');context.__packing221Result={passed:checks.length,controlledPassed:1,controlledChecks:[controlledLabel],checks,errors,blocked,memoryOnly:true,realStoreTouched:false};return context.__packing221Result;
 }catch(error){await page.screenshot({path:'output/playwright/packing221-ui-failure.png'});context.__packing221Result={passed:checks.length,failed:1,checks,errors,blocked,error:error.stack};throw error;}
}
