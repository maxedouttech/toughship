async page=>{
 const f=page.context().__e20Fixture,checks=[],controlledChecks=[],errors=[],blocked=[];
 if(!f?.fakeNativeOnly||f.memoryOnly||[4173,4174,4175].includes(f.port))throw Error('Owned protected E20 fixture required');
 const ok=(value,label)=>{if(!value)throw Error(label);checks.push(label);},controlled=(value,label)=>{ok(value,label);controlledChecks.push(label);};
 page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
 await page.context().route('**/*',route=>{const u=new URL(route.request().url());if(f.nodes.some(n=>n.origin===u.origin)||['blob:','data:'].includes(u.protocol))return route.continue();blocked.push(u.origin);return route.abort();});
 const stats=()=>fetch(f.origin+'/api/e20/status').then(r=>r.json());
 const sign=async person=>{await page.locator('#staff-entry-dialog').waitFor();await page.locator('#staff-entry-person').selectOption(person.id);await page.locator('#staff-entry-pin').fill(person.pin);await page.locator('#staff-entry-submit').click();await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});};
 const refresh=()=>page.evaluate(async()=>await(await import('./connected.mjs')).refreshConnectedState({invalidateQuotes:false}));
 const unlock=()=>page.evaluate(async pin=>{const value=await __e20api('/api/unlock',{pin});await(await import('./connected.mjs')).refreshConnectedState({invalidateQuotes:false});return value;},f.ownerPin);
 const idle=()=>page.waitForFunction(()=>document.getElementById('retail-tag-batches-dialog')?.getAttribute('aria-busy')!=='true');
 const open=async()=>{await page.evaluate(()=>document.dispatchEvent(new CustomEvent('shipsimple:retail-tag-batches-open')));await page.locator('#retail-tag-batches-dialog').waitFor();};
 const holds=[];const hold=()=>{let accept,release,settle;const h={accepted:new Promise(r=>accept=r),released:new Promise(r=>release=r),settled:new Promise(r=>settle=r),accept,release,settle};holds.push(h);return h;};
 await page.route('**/api/retail-tag-batches/state**',async route=>{const h=holds.shift();if(!h)return route.continue();const response=await route.fetch();h.accept(response.status());await h.released;try{await route.fulfill({response});}finally{h.settle();}});
 try{
  await page.setViewportSize({width:1366,height:1000});await page.goto(f.origin+'/');await sign(f.people[0]);await page.evaluate(async()=>{const c=await import('./connected.mjs');window.__e20api=(path,payload)=>c.api(path,payload,payload===undefined?'GET':'POST');});
  await unlock();await open();await page.locator('#rtb-product-search').waitFor();await idle();
  ok(await page.locator('#rtb-review').isVisible(),'Current employee can explicitly open authorized price-tag tools');
  for(const item of f.items){await page.locator('#rtb-product-search').fill(item.barcode);await page.locator('#rtb-product-search').press('Enter');await page.locator('input[data-item-id="'+item.id+'"]').fill(String(item.copies));}
  await page.locator('#rtb-review').click();await page.getByRole('button',{name:'Print 6 tags',exact:true}).waitFor();await idle();
  const original=(await stats()).tags.batches[0];
  ok(original.items.reduce((n,row)=>n+row.quantity,0)===6&&(await stats()).spools.length===0,'Reviewed original batch is durably saved without printing');
  const old=hold();await page.getByRole('button',{name:'Saved batches',exact:true}).click();
  controlled(await old.accepted===200,'Original authorized history reply is held after server acceptance');
  const before=await page.evaluate(()=>__e20api('/api/session'));
  const after=await unlock();
  controlled(before.staff.current.signInKey===after.staff.current.signInKey&&before.manager.leaseId!==after.manager.leaseId&&after.manager.unlocked,'Same employee renews only the owner lease and refreshes an unlocked session');
  await page.locator('#rtb-owner-pin').waitFor();
  controlled(!(await page.locator('#rtb-body').innerText()).includes(f.items[0].name)&&!await page.locator('#rtb-loaded').count()&&await page.locator('#retail-tag-batches-dialog').getAttribute('aria-busy')==='false','Renewed owner lease immediately masks accepted busy private view and its approvals');
  await page.locator('#rtb-close').click();await page.locator('#retail-tag-batches-dialog').waitFor({state:'hidden'});
  const newer=hold();await open();controlled(await newer.accepted===200,'Explicit reopen starts a separate current-lease loading view');
  old.release();await old.settled;await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  controlled(await page.locator('#retail-tag-batches-dialog').getAttribute('aria-busy')==='true'&&!await page.locator('#rtb-product-search').count()&&!await page.locator('#rtb-loaded').count(),'Old accepted callback and finally cannot render or finish the newer loading view');
  newer.release();await newer.settled;await page.getByRole('button',{name:'Print 6 tags',exact:true}).waitFor();await idle();
  controlled(!await page.locator('#rtb-loaded').isChecked()&&(await stats()).tags.batches.length===1&&(await stats()).spools.length===0,'Current explicit reopen recovers the exact original batch without reusing review or print approval');
  // Exercise the legitimate staff-bound unlock transition, independently of the
  // arbitrary owner-lease replacement that must invalidate an existing view.
  await page.evaluate(async()=>{await __e20api('/api/lock',{});await(await import('./connected.mjs')).refreshConnectedState({invalidateQuotes:false});});
  await page.locator('#rtb-owner-pin').waitFor();await page.locator('#rtb-owner-pin').fill(f.ownerPin);await page.locator('#rtb-owner-pin').press('Enter');
  controlled(await page.locator('#rtb-owner-pin').isVisible(),'Scanner Enter cannot implicitly rebind or unlock the private tag view');
  await page.locator('#rtb-owner-unlock').click();await page.getByRole('button',{name:'Print 6 tags',exact:true}).waitFor();await idle();
  controlled(!await page.locator('#rtb-loaded').isChecked(),'Deliberate owner unlock rebinds only the same employee and opens the original saved batch');
  // Policy activation and a role/capability change are real staff mutations. No
  // owner unlock may add cost_view under the explicit permissions policy.
  await page.evaluate(async()=>{const detail=await __e20api('/api/staff/admin');await __e20api('/api/staff/permissions',{requestId:crypto.randomUUID(),expectedRevision:detail.settings.revision,enabled:true,confirmed:true,refundApprovalAboveCents:0,discountApprovalAboveCents:0});await(await import('./connected.mjs')).refreshConnectedState({invalidateQuotes:false});});
  await page.locator('#staff-entry-dialog').waitFor();
  controlled(await page.locator('#rtb-body').innerText()==='','Policy revision change immediately removes the old busy-capable private body');
  await sign(f.people[0]);await unlock();
  // With a deliberate grant the authorized current employee can reopen.
  await page.evaluate(async person=>{await __e20api('/api/staff/people',{requestId:crypto.randomUUID(),id:person.id,name:person.name,role:'supervisor',active:true,permissions:['counter','catalog','cost_view']});await(await import('./connected.mjs')).refreshConnectedState({invalidateQuotes:false});},f.people[0]);
  await sign(f.people[0]);await unlock();await open();await page.getByRole('button',{name:'Print 6 tags',exact:true}).waitFor();await idle();
  const role=hold();await page.getByRole('button',{name:'Saved batches',exact:true}).click();controlled(await role.accepted===200,'A second private reply is held under the original explicit product-price grant');
  await page.evaluate(async person=>{await __e20api('/api/staff/people',{requestId:crypto.randomUUID(),id:person.id,name:person.name,role:'bookkeeper',active:true});await(await import('./connected.mjs')).refreshConnectedState({invalidateQuotes:false});},f.people[0]);
  await page.locator('#staff-entry-dialog').waitFor();controlled(await page.locator('#rtb-body').innerText()==='','Changed employee role masks the busy body before the replacement sign-in');
  await sign(f.people[0]);await unlock();await open();await idle();
  controlled((await page.locator('#rtb-body').innerText()).includes('Your job does not include price-tag tools')&&!await page.locator('#rtb-owner-pin').count(),'Bookkeeper without cost permission gets a clear permissions message even with owner settings unlocked');
  role.release();await role.settled;await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  controlled((await page.locator('#rtb-body').innerText()).includes('Your job does not include price-tag tools')&&!await page.locator('#rtb-loaded').count(),'Old authorized reply cannot repaint the lower-permission view or restore its approval');
  const final=await stats();ok(final.tags.batches.length===1&&final.tags.batches[0].fingerprint===original.fingerprint&&final.spools.length===0,'All identity changes preserve the original tag batch and create no queue or duplicate batch');
  ok(final.privateEncrypted&&final.unrelatedPreserved,'Protected tag history, unfinished sale, inventory and private catalog costs stay intact');
  ok(final.external===0&&final.counters.purchases===0&&final.counters.prints===0&&!errors.length&&!blocked.length,'No carrier, physical device, outside request or uncaught browser error occurs');
  await page.setViewportSize({width:550,height:850});ok(await page.locator('#retail-tag-batches-dialog').evaluate(n=>n.scrollWidth<=n.clientWidth+1),'Permission guidance stays readable on a narrow counter screen');
  await page.screenshot({path:'output/playwright/retail-tags-identity-p2-narrow.png'});
  page.context().__e20Result={actualFullApp:true,passed:checks.length,controlledPassed:controlledChecks.length,failed:0,checks,controlledChecks,errors,blocked};
 }catch(error){for(const h of holds)h.release();page.context().__e20Result={actualFullApp:true,passed:checks.length,controlledPassed:controlledChecks.length,failed:1,error:error.stack,checks,controlledChecks,errors,blocked};await page.screenshot({path:'output/playwright/retail-tags-identity-p2-failure.png'}).catch(()=>{});throw error;}
 return page.context().__e20Result;
}
