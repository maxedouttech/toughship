async page=>{
 const context=page.context(),f=context.__recipient251Fixture,result={passed:0,failed:0,controlledPassed:0,controlledChecks:[],checks:[],errors:[],blocked:[],actualFullApp:true,memoryOnly:true,realStoreTouched:false};context.__recipient251Result=result;
 const ok=(value,label)=>{if(!value)throw Error(label);result.passed++;result.checks.push(label);},controlled=(value,label)=>{if(!value)throw Error(label);result.controlledPassed++;result.controlledChecks.push(label);};
 await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===f.origin||u.protocol==='data:')return route.continue();result.blocked.push(u.origin);return route.abort();});page.on('pageerror',e=>result.errors.push(e.message));page.setDefaultTimeout(10000);
 const call=(path,payload)=>page.evaluate(async({path,payload})=>{try{return {status:200,body:await(await import('/connected.mjs')).api(path,payload,payload===undefined?'GET':'POST')};}catch(e){return {status:e.status,code:e.code};}},{path,payload});
 const stats=async()=>(await call('/api/recipient251/status')).body,consent=()=>page.locator('#save-customer-consent'),status=()=>page.locator('#save-customer-status'),entry=page.locator('#staff-entry-dialog');
 async function sign(index=0){await entry.waitFor();await page.locator('#staff-entry-person').selectOption(f.people[index].id);await page.locator('#staff-entry-pin').fill(f.people[index].pin);await page.locator('#staff-entry-submit').click();await entry.waitFor({state:'hidden'});}
 async function recipient(name,street='451 Example Lane'){await page.locator('#counter-recipient-name').fill(name);await page.locator('#counter-recipient-phone').fill('2095550199');await page.locator('#destinationStreet').fill(street);await page.locator('#destinationStreet2').fill('');await page.locator('#destination').fill('95354');await page.locator('#destinationCity').fill('Modesto');await page.locator('#destinationState').fill('CA');await page.locator('#country').selectOption('US');}
 async function saved(){await page.waitForFunction(()=>document.getElementById('save-customer-status').textContent.includes('saved for next time'));}
 let releaseHeld;
 try{
  await page.setViewportSize({width:1366,height:900});await sign();await consent().waitFor();
  ok(await consent().count()===1&&await consent().isVisible(),'There is exactly one visible recipient-save checkbox');
  ok(await consent().evaluate(n=>!n.closest('details'))&&await page.locator('#save-customer').count()===0,'The recipient-save choice has no dropdown and no separate Save button');
  ok((await consent().locator('..').innerText()).trim()==='Save recipient for next time','The checkbox uses one short clear label');
  await recipient('Synthetic Checkbox Recipient');await page.waitForTimeout(450);let s=await stats();
  ok(s.contacts.length===0&&s.mutations.filter(p=>p==='/api/counter/contacts').length===0,'Typing recipient details without checking does not save anyone');
  await consent().check();await saved();s=await stats();
  ok(s.contacts.length===1&&s.mutations.filter(p=>p==='/api/counter/contacts').length===1,'Checking once saves exactly one recipient using the actual contact API');
  ok(s.contacts[0].name==='Synthetic Checkbox Recipient'&&s.contacts[0].phone==='2095550199'&&s.contacts[0].address.streetLines[0]==='451 Example Lane'&&s.contacts[0].address.city==='Modesto'&&s.contacts[0].address.postalCode==='95354'&&s.contacts[0].consent?.granted===true,'The saved record contains the entered recipient address and explicit permission');
  ok(await consent().isChecked()&&!await consent().isDisabled()&&(await status().innerText()).includes('Recipient saved for next time.'),'A successful save stays checked and shows clear confirmation');
  await page.screenshot({path:'output/playwright/recipient251-desktop.png',fullPage:true});await page.locator('.people-recipient').screenshot({path:'output/playwright/recipient251-checkbox.png'});
  await page.setViewportSize({width:620,height:900});await page.locator('.people-recipient').screenshot({path:'output/playwright/recipient251-checkbox-narrow.png'});ok(await consent().evaluate(n=>{const row=n.closest('.customer-save-row'),r=row.getBoundingClientRect();return row.scrollWidth<=row.clientWidth+1&&r.left>=0&&r.right<=innerWidth+1;}),'The checkbox and confirmation fit the recipient section on a narrower screen');await page.setViewportSize({width:1366,height:900});
  await consent().uncheck();s=await stats();ok(s.contacts.length===1&&s.mutations.filter(p=>p==='/api/counter/contacts').length===1,'Unchecking the choice never deletes an existing saved recipient');
  await page.locator('#counter-recipient-name').fill('Synthetic Edited Recipient');ok(!await consent().isChecked()&&(await status().innerText())==='','Editing the recipient clears the previous saved indication');
  await page.locator('#destinationStreet').fill('');await consent().check();await page.waitForFunction(()=>!document.getElementById('save-customer-consent').disabled&&!document.getElementById('save-customer-consent').checked);
  ok((await status().innerText()).length>10&&!(await status().innerText()).includes('saved for next time'),'An incomplete address is not saved and receives a useful message');
  s=await stats();ok(s.contacts.length===1,'A failed save leaves the existing address book intact');
  await page.locator('.people-recipient .cs-address-lookup > summary').click();
  await page.locator('#counter-customer-search').fill('Synthetic Checkbox');await page.locator('#counter-customer-search-suggestions [role=option]').first().waitFor();await page.locator('#counter-customer-search').press('ArrowDown');await page.locator('#counter-customer-search').press('Enter');
  await page.waitForFunction(()=>document.getElementById('counter-recipient-name').value==='Synthetic Checkbox Recipient');
  ok(await page.locator('#counter-recipient-name').inputValue()==='Synthetic Checkbox Recipient'&&await page.locator('#destinationStreet').inputValue()==='451 Example Lane'&&!await consent().isChecked(),'The saved recipient can be chosen again without inheriting new consent');
  await consent().check();await saved();await page.locator('#destinationStreet2').fill('Suite 4');ok(!await consent().isChecked()&&(await status().innerText())==='','Editing the apartment or suite clears the saved indication too');
  await recipient('Synthetic Reset Recipient');await consent().check();await saved();await page.locator('#new-package').click();await page.locator('#reset-dialog').waitFor();await page.locator('#confirm-reset').click();
  ok(!await consent().isChecked()&&(await status().innerText())===''&&await page.locator('#counter-recipient-name').inputValue()==='','New shipment clears the name and the recipient-save checkbox together');
  await recipient('Synthetic Delayed Recipient');let armed=true,held=false;
  await context.route('**/api/counter/contacts',async route=>{if(route.request().method()!=='POST'||!armed)return route.continue();armed=false;const response=await route.fetch();held=true;await new Promise(resolve=>releaseHeld=resolve);await route.fulfill({response});});
  await consent().check();for(let i=0;i<100&&!held;i++)await page.waitForTimeout(20);if(!held)throw Error('Controlled saved response did not reach its hold');await page.locator('#counter-recipient-name').fill('Synthetic New Fields');releaseHeld();releaseHeld=null;await page.waitForTimeout(300);
  controlled(!await consent().isChecked()&&(await status().innerText())===''&&await page.locator('#counter-recipient-name').inputValue()==='Synthetic New Fields','A delayed saved response cannot mark newly edited recipient fields as saved');
  await context.unroute('**/api/counter/contacts');
  await recipient('Synthetic Employee Recipient');armed=true;held=false;
  await context.route('**/api/counter/contacts',async route=>{if(route.request().method()!=='POST'||!armed)return route.continue();armed=false;const response=await route.fetch();held=true;await new Promise(resolve=>releaseHeld=resolve);await route.fulfill({response});});
  await consent().check();for(let i=0;i<100&&!held;i++)await page.waitForTimeout(20);if(!held)throw Error('Controlled saved response did not reach its employee hold');await page.locator('#staff-switch').click();await entry.waitFor();releaseHeld();releaseHeld=null;await sign(1);await page.waitForTimeout(250);
  controlled(!await consent().isChecked()&&(await status().innerText())===''&&await page.locator('#staff-current-name').innerText()===f.people[1].name,'A response from the previous employee does not restore consent after switching employees');await context.unroute('**/api/counter/contacts');
  s=await stats();ok(JSON.stringify(s.original)===JSON.stringify(s.preserved),'Saving recipients leaves inventory, sales, drawers, presets, preferences and shipments unchanged');
  ok(s.external===0&&s.smtpSend===0&&!s.counters.purchases&&!s.counters.prints,'The workflow uses no outside network, carrier purchase, email or printer');
  ok(result.errors.length===0&&result.blocked.length===0,'The checkbox workflow produces no browser errors or outside requests');
 }catch(e){result.failed++;result.error=e.stack;await page.screenshot({path:'output/playwright/recipient251-failure.png',fullPage:true});}
 finally{releaseHeld?.();}
 return result;
}
