async page=>{
 const f=page.context().__audit270LabelFixture,checks=[],errors=[],blocked=[],result={actualFullApp:true,controlledHardware:true,memoryOnly:true,realStoreTouched:false,passed:0,failed:0,checks,errors,blocked};page.context().__audit270LabelResult=result;
 const ok=(v,label)=>{if(!v)throw Error(label);checks.push(label);result.passed=checks.length;};if(!f?.memoryOnly||!f.requireStaffIdentity)throw Error('Strict isolated fixture required');page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));await page.context().route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===f.origin||u.protocol==='data:')return route.continue();blocked.push(u.origin);return route.abort();});
 const api=(path,payload)=>page.evaluate(async({path,payload})=>await(await import('/connected.mjs')).api(path,payload,payload===undefined?'GET':'POST'),{path,payload}),stats=()=>api('/api/audit270-label-repair/status'),idle=()=>page.waitForFunction(()=>document.getElementById('checkout-dialog')?.getAttribute('aria-busy')!=='true');
 const select=async()=>{const detail=page.locator('#saved-label-repair');if(!await detail.evaluate(n=>n.open))await detail.locator('summary').click();await page.locator('[data-reprint-box="2"]').check();await page.getByRole('checkbox',{name:'I checked the printer and Windows queue. These copies are still needed.',exact:true}).check();await page.getByRole('checkbox',{name:'The damaged copies are removed. These labels are for the same original boxes still in the store.',exact:true}).check();};
 try{
  await page.goto(f.origin+'/');await page.locator('#staff-entry-person').selectOption(f.person.id);await page.locator('#staff-entry-pin').fill(f.person.pin);await page.locator('#staff-entry-submit').click();await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});await page.evaluate(async id=>await(await import('/checkout.mjs')).openSavedShipment(id),f.labelJobId);await page.locator('#saved-label-repair').waitFor();await select();
  ok((await stats()).spools.length===0,'Opening an original saved label does not print or buy another label.');await api('/api/audit270-label-repair/interrupt',{});await page.locator('#saved-label-reprint').click();await idle();
  const first=await stats();ok(first.spools.length===1&&first.printRequests.length===1,'The controlled first reprint reaches the fake spool once before its reply is lost.');
  ok(await page.locator('#saved-label-reprint').isDisabled(),'An uncertain print reply prevents blind repeated print requests.');
  await page.locator('#saved-label-status').click();await idle();ok((await stats()).spools.length===1,'Checking saved status alone never prints another copy.');
  await select();await page.locator('#saved-label-reprint').click();await idle();const second=await stats();
  ok(second.spools.length===2,'After checking saved status and confirming copies are still needed, a new explicit reprint queues a new copy.');
  ok(second.spools.every(p=>p.operation.sequenceNumber===2),'Both explicitly requested copies retain the original selected box number.');
  ok(JSON.stringify(second.originalLabels)===JSON.stringify(second.labelJob.labels)&&second.counters.purchases===0,'Repair keeps original labels and tracking and never purchases postage.');
  ok(JSON.stringify(second.original)===JSON.stringify(second.preserved),'Label-repair recovery preserves unrelated inventory, sales, drawers and store settings.');
  ok(second.external===0&&!errors.length&&!blocked.length,'Controlled label repair has no external request or uncaught browser error.');
  await page.screenshot({path:'output/playwright/audit270-label-repair.png'});
 }catch(error){result.failed=1;result.error=error.stack;await page.screenshot({path:'output/playwright/audit270-label-repair-failure.png'}).catch(()=>{});}return result;
}
