async page=>{
 const f=page.context().__sessionReplyFixture,result={actualFullApp:true,actualTls:true,memoryOnly:true,realStoreTouched:false,passed:0,failed:0,checks:[],controlledChecks:[],errors:[],blocked:[]};page.context().__sessionReplyResult=result;
 const ok=(value,label,controlled=false)=>{if(!value)throw Error(label);result.passed++;result.checks.push(label);if(controlled)result.controlledChecks.push(label);};
 const call=(path,payload)=>page.evaluate(async({path,payload})=>(await import('/connected.mjs')).api(path,payload,payload===undefined?'GET':'POST'),{path,payload});
 const refresh=()=>page.evaluate(async()=>(await import('/connected.mjs')).refreshConnectedState({invalidateQuotes:false}));
 const current=()=>page.evaluate(async()=>{const s=(await import('/connected.mjs')).getContext().state;return {id:s.staff.current?.id,key:s.staff.current?.signInKey,owner:s.manager.unlocked,lease:s.manager.leaseId};});
 const sign=async person=>{await page.locator('#staff-entry-dialog').waitFor();await page.locator('#staff-entry-person').selectOption(person.id);await page.locator('#staff-entry-pin').fill(person.pin);await page.locator('#staff-entry-submit').click();await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});};
 let release,settle,held=false,holdOnce=true;const gate=new Promise(resolve=>release=resolve),settled=new Promise(resolve=>settle=resolve);page.setDefaultTimeout(12000);
 page.on('pageerror',error=>result.errors.push(error.message));
 await page.context().route('**/*',route=>{const url=new URL(route.request().url());if(f.nodes.some(node=>url.origin===node.origin)||url.protocol==='data:')return route.continue();result.blocked.push(url.origin);return route.abort();});
 try{
  await sign(f.people[0]);ok((await current()).id===f.people[0].id,'Original employee signs in through the actual PIN screen');
  await page.route('**/api/session',async route=>{if(!holdOnce)return route.fallback();holdOnce=false;const response=await route.fetch();const body=await response.json();if(!response.ok()||body.staff?.current?.id!==f.people[0].id)throw Error('The held reply must genuinely belong to the original employee');held=true;try{await gate;await route.fulfill({response});}finally{settle();}});
  await page.evaluate(()=>{window.__sessionReplyPending={settled:false};import('/connected.mjs').then(m=>m.refreshConnectedState({invalidateQuotes:false})).then(()=>window.__sessionReplyPending={settled:true,ok:true}).catch(error=>window.__sessionReplyPending={settled:true,ok:false,code:error.code});});
  for(let i=0;i<200&&!held;i++)await page.waitForTimeout(10);ok(held,'An actual original-employee session reply is held before the browser receives it',true);
  await call('/api/staff/lock',{});await refresh();await sign(f.people[2]);const newer=await current();ok(newer.id===f.people[2].id,'Replacement employee is current before the old response is released',true);
  await page.locator('#counter-recipient-name').fill('SYNTHETIC newer employee recipient');
  release();await settled;await page.waitForFunction(()=>window.__sessionReplyPending?.settled===true);result.after=await current();result.newer=newer;result.oldRefresh=await page.evaluate(()=>window.__sessionReplyPending);
  const actual=await page.request.get(f.nodes[2].origin+'/api/session').then(response=>response.json());ok(actual.staff.current.id===f.people[2].id,'The actual authenticated server employee remains the replacement',true);
  ok(result.after.id===newer.id&&result.after.key===newer.key,'A delayed full session reply cannot replace the newer employee or PIN identity',true);
  ok(await page.locator('#counter-recipient-name').inputValue()==='SYNTHETIC newer employee recipient','The newer employee keeps their typed shipment details',true);
  ok(result.errors.length===0&&result.blocked.length===0,'No browser errors or outside requests occur');
 }catch(error){result.failed++;result.error=error.message;}
 finally{release?.();if(held)await settled;await page.unroute('**/api/session');}
 return result;
}
