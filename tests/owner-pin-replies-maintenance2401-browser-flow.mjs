async page=>{
 const f=page.context().__canonicalHealth240,prior=page.context().__canonicalHealth240Result,checks=[...prior.checks],controlledChecks=[...prior.controlledChecks],contexts=[],releases=[],errors=[],blocked=[];
 const ok=(value,label)=>{if(!value)throw Error(label);checks.push(label);},controlled=(value,label)=>{ok(value,label);controlledChecks.push(label);};
 const api=(p,path,payload)=>p.evaluate(async({path,payload})=>(await import('/connected.mjs')).api(path,payload,payload===undefined?'GET':'POST'),{path,payload}),refresh=p=>p.evaluate(async()=>(await import('/connected.mjs')).refreshConnectedState({invalidateQuotes:false}));
 const sign=async(p,person)=>{await p.locator('#staff-entry-dialog').waitFor();await p.locator('#staff-entry-person').selectOption(person.id);await p.locator('#staff-entry-pin').fill(person.pin);await p.locator('#staff-entry-pin').press('Enter');await p.locator('#staff-entry-dialog').waitFor({state:'hidden'});};
 const open=p=>p.evaluate(async()=>await(await import('/connected.mjs')).openManager());
 const identity=p=>p.evaluate(async()=>{const s=(await import('/connected.mjs')).getContext().state;return {id:s.staff.current?.id,key:s.staff.current?.signInKey,name:s.staff.current?.name,header:document.getElementById('staff-current-name').textContent};});
 const fresh=async(origin=f.nodes[0].origin)=>{const c=await page.context().browser().newContext({viewport:{width:1366,height:1000}});contexts.push(c);const p=await c.newPage();p.setDefaultTimeout(30000);p.on('pageerror',e=>errors.push(e.message));await c.route('**/*',r=>{const u=new URL(r.request().url());if(f.nodes.some(n=>n.origin===u.origin)||['blob:','data:'].includes(u.protocol))return r.continue();blocked.push(u.origin);return r.abort();});await p.goto(origin+'/');await sign(p,f.people[0]);await open(p);await p.locator('#unlock-pin').waitFor();return p;};
 const holdUnlock=async(p,count=1)=>{const gates=Array.from({length:count},()=>({entered:Promise.withResolvers(),release:Promise.withResolvers(),delivered:Promise.withResolvers()}));let index=0;for(const g of gates)releases.push(g.release.resolve);await p.route('**/api/unlock',async route=>{const g=gates[index++];if(!g)return route.continue();try{const response=await route.fetch();g.entered.resolve();await g.release.promise;await route.fulfill({response});g.delivered.resolve();}catch(error){g.delivered.reject(error);}});return gates;};
 const switchTo=async(p,person)=>{await api(p,'/api/staff/sign-out',{});await refresh(p);await sign(p,person);await open(p);await p.locator('#unlock-pin').waitFor();return identity(p);};
 const submit=async(p,value)=>{await p.locator('#unlock-pin').fill(value);await p.locator('#unlock-pin').press('Enter');};
 try{
  if(prior.failed)throw Error('Maintenance textbox controls must pass first');
  for(const [index,samePerson]of [true,false].entries()){
   const p=await fresh(f.nodes[index].origin),before=await identity(p),[g]=await holdUnlock(p);await submit(p,f.ownerPin);await g.entered.promise;const expected=await switchTo(p,f.people[samePerson?0:1]);await p.locator('#unlock-pin').fill(f.ownerPin.slice(0,2));g.release.resolve();await g.delivered.promise;await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));const after=await identity(p);
   controlled(after.id===expected.id&&after.key===expected.key&&after.header===expected.name&&(!samePerson||after.key!==before.key),'Accepted old owner reply preserves '+(samePerson?'fresh same-person PIN':'replacement employee')+' identity and header before refresh');
   controlled(await p.locator('#unlock-pin').inputValue()===f.ownerPin.slice(0,2)&&await p.locator('#unlock-form').isVisible()&&!await p.locator('#unlock-form button[type=submit]').isDisabled(),'Accepted old owner reply leaves newer '+(samePerson?'same-person':'replacement-employee')+' typing and unlocked submit control exact');
   await p.unroute('**/api/unlock');await p.context().close();contexts.pop();
  }
  {
   const p=await fresh(f.nodes[2].origin),[g]=await holdUnlock(p);await submit(p,'000000');await g.entered.promise;const expected=await switchTo(p,f.people[1]);await p.locator('#unlock-pin').fill(f.ownerPin.slice(0,2));await p.locator('#manager-close').focus();g.release.resolve();await g.delivered.promise;await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));const after=await identity(p);
   controlled(after.id===expected.id&&after.key===expected.key&&after.header===expected.name&&await p.locator('#unlock-pin').inputValue()===f.ownerPin.slice(0,2)&&await p.locator('#manager-error').innerText()===''&&await p.evaluate(()=>document.activeElement.id==='manager-close'),'Rejected old owner reply cannot clear newer typing, display an old error or steal focus before refresh');
   await p.unroute('**/api/unlock');await p.context().close();contexts.pop();
  }
  {
   const p=await fresh(f.nodes[2].origin),[old,next]=await holdUnlock(p,2);await submit(p,f.ownerPin);await old.entered.promise;const expected=await switchTo(p,f.people[1]);await submit(p,f.ownerPin);await next.entered.promise;
   old.release.resolve();await old.delivered.promise;await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));const after=await identity(p);
   controlled(after.id===expected.id&&after.key===expected.key&&after.header===expected.name&&await p.locator('#unlock-form button[type=submit]').isDisabled()&&await p.locator('#unlock-pin').inputValue()===f.ownerPin,'Old finally cannot enable or clear a newer pending owner-PIN submission');
   next.release.resolve();await next.delivered.promise;await p.waitForFunction(()=>document.getElementById('unlock-form').hidden);const accepted=await identity(p);
   controlled(accepted.id===expected.id&&accepted.key===expected.key&&accepted.header===expected.name&&await p.locator('#unlock-pin').inputValue()===''&&!await p.locator('#unlock-form button[type=submit]').isDisabled(),'Legitimate unchanged-view owner approval succeeds after the old reply without replaying or losing the new employee');
   await p.unroute('**/api/unlock');await p.context().close();contexts.pop();
  }
  ok(errors.length===0&&blocked.length===0,'Delayed owner reply controls finish without page errors or outside requests');
  page.context().__canonicalHealth240Result={...prior,passed:checks.length,controlledPassed:controlledChecks.length,checks,controlledChecks,failed:0,finished:true};
 }catch(error){page.context().__canonicalHealth240Result={...prior,passed:checks.length,controlledPassed:controlledChecks.length,checks,controlledChecks,failed:1,error:error.stack,finished:true};throw error;}
 finally{for(const release of releases)release();for(const c of contexts)await c.close();}
}
