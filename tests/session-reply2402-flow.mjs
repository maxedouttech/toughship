async page=>{
 const f=page.context().__sessionReplyFixture,result={actualFullApp:true,actualTls:true,memoryOnly:true,realStoreTouched:false,passed:0,failed:0,checks:[],controlledChecks:[],errors:[],blocked:[]};page.context().__sessionReplyResult=result;
 const ok=(value,label,controlled=false)=>{if(!value)throw Error(label);result.passed++;result.checks.push(label);if(controlled)result.controlledChecks.push(label);};
 const call=(path,payload)=>page.evaluate(async({path,payload})=>(await import('/connected.mjs')).api(path,payload,payload===undefined?'GET':'POST'),{path,payload});
 const refresh=()=>page.evaluate(async()=>(await import('/connected.mjs')).refreshConnectedState({invalidateQuotes:false}));
 const current=()=>page.evaluate(async()=>{const s=(await import('/connected.mjs')).getContext().state;return {id:s.staff.current?.id,key:s.staff.current?.signInKey,owner:s.manager.unlocked,lease:s.manager.leaseId};});
 const sign=async person=>{await page.locator('#staff-entry-dialog').waitFor();await page.locator('#staff-entry-person').selectOption(person.id);await page.locator('#staff-entry-pin').fill(person.pin);await page.locator('#staff-entry-submit').click();await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});};
 const releases=[],settlements=[];page.setDefaultTimeout(12000);
 page.on('pageerror',error=>result.errors.push(error.message));
 await page.context().route('**/*',route=>{const url=new URL(route.request().url());if(f.nodes.some(node=>url.origin===node.origin)||url.protocol==='data:')return route.continue();result.blocked.push(url.origin);return route.abort();});
 try{
  await sign(f.people[0]);ok((await current()).id===f.people[0].id,'Original employee signs in through the actual PIN screen');
  async function holdReply(path,expected){let release,settle,held=false,once=true;const gate=new Promise(resolve=>release=resolve),settled=new Promise(resolve=>settle=resolve);releases.push(release);settlements.push(()=>held?settled:Promise.resolve());const pattern='**'+path;
   await page.route(pattern,async route=>{if(!once)return route.fallback();once=false;const response=await route.fetch(),body=await response.json();if(!expected(response,body))throw Error('The held actual reply does not match its original scenario');held=true;try{await gate;await route.fulfill({response});}finally{settle();}});
   await page.evaluate(path=>{window.__sessionReplyPending={settled:false};import('/connected.mjs').then(m=>path==='/api/session'?m.refreshConnectedState({invalidateQuotes:false}):m.api(path,undefined,'GET')).then(()=>window.__sessionReplyPending={settled:true,ok:true}).catch(error=>window.__sessionReplyPending={settled:true,ok:false,code:error.code});},path);
   for(let i=0;i<200&&!held;i++)await page.waitForTimeout(10);if(!held)throw Error('The actual original reply was not held');return {async finish(){release();await settled;await page.waitForFunction(()=>window.__sessionReplyPending?.settled===true);await page.unroute(pattern);return page.evaluate(()=>window.__sessionReplyPending);}};
  }
  result.cases=[];
  for(const [label,nextPerson]of [['different employee',f.people[2]],['fresh PIN for the same employee',f.people[0]]]){
   if((await current()).id!==f.people[0].id){await call('/api/staff/lock',{});await refresh();await sign(f.people[0]);}
   const original=await current(),held=await holdReply('/api/session',(response,body)=>response.ok()&&body.staff?.current?.id===f.people[0].id);ok(true,'An actual original session reply is held for '+label,true);
   await call('/api/staff/lock',{});await refresh();await sign(nextPerson);const newer=await current();ok(newer.id===nextPerson.id&&newer.key!==original.key,'A newer actual PIN identity is current for '+label,true);
   const typed='SYNTHETIC newer recipient for '+label;await page.locator('#counter-recipient-name').fill(typed);const pending=await held.finish(),after=await current(),actual=await page.request.get(f.nodes[2].origin+'/api/session').then(response=>response.json());result.cases.push({label,newer,after,pending});
   ok(actual.staff.current.id===nextPerson.id,'The authenticated server employee stays current for '+label,true);
   ok(after.id===newer.id&&after.key===newer.key&&pending.ok===false&&pending.code==='COUNTER_REPLY_SCOPE_CHANGED','The old full session reply cannot replace '+label,true);
   ok(await page.locator('#counter-recipient-name').inputValue()===typed,'Typed shipment details remain for '+label,true);
  }
  // Another tab may lock a shared cookie before this tab learns it. Do not
  // apply these raw responses to connected state: that is the actual race.
  const rawLock=path=>page.evaluate(async path=>{const s=(await import('/connected.mjs')).getContext().state,response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':s.csrfToken},body:'{}'});if(!response.ok)throw Error('The actual other-tab lock failed');return response.status;},path);
  await call('/api/unlock',{pin:f.ownerPin});await refresh();const oldOwner=await current();ok(oldOwner.owner,'An actual owner lease is active before the other-tab lock');
  await rawLock('/api/lock');const oldOwnerError=await holdReply('/api/readiness?sessionReply2402=1',(response,body)=>[401,403].includes(response.status())&&body.code==='manager_locked');ok(true,'An actual old-lease owner error is held',true);
  await call('/api/unlock',{pin:f.ownerPin});await refresh();const newOwner=await current();ok(newOwner.owner&&newOwner.lease!==oldOwner.lease,'A deliberate newer owner approval has its own actual lease',true);await oldOwnerError.finish();const afterOwner=await current();
  ok(afterOwner.owner&&afterOwner.lease===newOwner.lease,'The old owner error cannot lock the newer approval',true);
  await rawLock('/api/staff/lock');const oldStaffError=await holdReply('/api/operations/intakes/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa?sessionReply2402=1',(response,body)=>[401,403].includes(response.status())&&body.code==='STAFF_SIGN_IN_REQUIRED');ok(true,'An actual old-employee sign-in error is held',true);
  await call('/api/staff/lock',{});await refresh();await sign(f.people[2]);const newerStaff=await current();await oldStaffError.finish();await page.waitForTimeout(80);const afterStaff=await current();
  ok(afterStaff.id===newerStaff.id&&afterStaff.key===newerStaff.key&&!await page.locator('#staff-entry-dialog').evaluate(dialog=>dialog.open),'An old sign-in error cannot reopen the PIN screen for the newer employee',true);
  ok(result.errors.length===0&&result.blocked.length===0,'No browser errors or outside requests occur');
 }catch(error){result.failed++;result.error=error.message;}
 finally{for(const release of releases)release();await Promise.all(settlements.map(wait=>wait()));await page.unroute('**/api/session');}
 return result;
}
