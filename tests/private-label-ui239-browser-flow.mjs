async page=>{
 const f=page.context().__privateLabelFixture,checks=[],controlled=[],sessionSetup=[],findings=[],errors=[],external=[];if(!f?.actualTls||!f.memoryOnly)throw Error('Isolated real TLS fixture required');page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));await page.context().route('**/*',route=>{const u=new URL(route.request().url());return f.nodes.some(n=>u.origin===n.origin)||['blob:','data:'].includes(u.protocol)?route.continue():(external.push(u.origin),route.abort());});
 const ok=(value,label,boundary=false)=>{checks.push(label);if(boundary)controlled.push(label);if(!value)findings.push(label);},api=(path,payload)=>page.evaluate(async({path,payload})=>(await import('/connected.mjs')).api(path,payload,payload===undefined?'GET':'POST'),{path,payload}),refresh=()=>page.evaluate(async()=>{await(await import('/connected.mjs')).refreshConnectedState({invalidateQuotes:false});}),sign=async person=>{await api('/api/staff/sign-in',{staffId:person.id,pin:person.pin});await refresh();},open=()=>page.evaluate(()=>document.getElementById('cu-import-label').click()),pause=ms=>page.waitForTimeout(ms);
 async function ready(){
  await page.goto(f.nodes[0].origin+'/');await page.locator('#staff-switch').waitFor({state:'attached'});const entry=page.locator('#staff-entry-dialog');if(!await entry.isVisible())await page.locator('#staff-switch').click();await entry.waitFor({state:'visible'});await page.waitForFunction(()=>{const d=document.getElementById('staff-entry-dialog');return d?.open&&d.getAttribute('aria-busy')!=='true'&&['staff-entry-person','staff-entry-pin','staff-entry-submit'].every(id=>{const n=document.getElementById(id);return n&&!n.disabled;});});
  await page.locator('#staff-entry-person').selectOption(f.people[0].id);await page.locator('#staff-entry-pin').fill(f.people[0].pin);await page.locator('#staff-entry-submit').click();await entry.waitFor({state:'hidden'});const setup=await page.evaluate(async expectedId=>{const s=(await import('/connected.mjs')).getContext().state;return {phase:'native-sign-in-before-owner-unlock',expectedEmployee:s?.staff?.current?.id===expectedId,signInRequired:s?.staff?.signInRequired===true,entryClosed:document.getElementById('staff-entry-dialog')?.open===false};},f.people[0].id);sessionSetup.push(setup);if(!setup.expectedEmployee||setup.signInRequired||!setup.entryClosed)throw Error('Fixture employee PIN screen did not confirm the requested employee before owner unlock.');
  await api('/api/unlock',{pin:f.ownerPin});await refresh();await page.evaluate(()=>{window.__privateDownloads=[];const click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.href.startsWith('blob:')){window.__privateDownloads.push(this.download);return;}return click.call(this);};});await open();await page.locator('#il-file').waitFor();
 }
 async function hold(pattern,method='GET'){let release,entered,finished;const gate=new Promise(r=>release=r),ready=new Promise(r=>entered=r),done=new Promise(r=>finished=r);const handler=async route=>{if(route.request().method()!==method)return route.continue();const response=await route.fetch();if(!response.ok())throw Error('Original protected label action was not accepted');entered({body:method==='GET'?null:route.request().postDataJSON(),status:response.status()});await gate;try{await route.fulfill({response});}finally{finished();}};await page.route(pattern,handler);return {ready,release:async()=>{release();await done;},remove:()=>page.unroute(pattern,handler)};}
 try{
  await ready();const selected=await hold('**/api/imported-labels/'+f.labelId);await page.getByRole('button',{name:/SYNTHETIC private original.pdf/}).click();await selected.ready;const oldLease=(await api('/api/session')).manager.leaseId;await sign(f.people[1]);ok((await api('/api/session')).manager.leaseId===oldLease,'The controlled employee replacement retains the same owner lease',true);ok(await page.locator('#imported-labels-dialog .il-recent-list').count()===0,'Changing employees masks the existing private label list during a held read',true);await selected.release();await selected.remove();await pause(250);ok(await page.locator('#imported-labels-dialog canvas').count()===0,'A late accepted label read cannot paint the replacement employee view',true);
  await ready();await page.getByRole('button',{name:/SYNTHETIC private original.pdf/}).click();await page.locator('#imported-labels-dialog canvas').waitFor();await page.getByText('Save a copy of the original file',{exact:true}).click();const original=await hold('**/api/imported-labels/'+f.labelId+'/original');await page.getByRole('button',{name:'Download original file',exact:true}).click();await original.ready;await sign(f.people.find(p=>p.id===f.bookkeeperId));ok(await page.locator('#imported-labels-dialog canvas').count()===0,'Bookkeeper replacement immediately hides an old address-label preview while its download is held',true);await sign(f.people[0]);await open();let reopened=true;try{await page.locator('#il-file').waitFor({timeout:3000});}catch{reopened=false;}ok(reopened,'The original employee can explicitly open a fresh label view before an older download finishes',true);await original.release();await original.remove();await pause(250);ok(await page.evaluate(()=>window.__privateDownloads.length)===0,'An accepted old original-file response cannot download after the employee changes',true);ok(await page.locator('#il-file').count()===1&&await page.locator('#imported-labels-dialog canvas').count()===0,'An older finally cannot clear or repaint the newer label view',true);
  await ready();let uploadId,posts=0;const upload=await hold('**/api/imported-labels','POST');await page.locator('#il-file').setInputFiles({name:'SYNTHETIC private upload.pdf',mimeType:'application/pdf',buffer:Buffer.from(f.pdfBase64,'base64')});const accepted=await upload.ready;uploadId=accepted.body.requestId;posts++;await page.evaluate(()=>window.__oldPrivateFile=document.querySelector('#il-file'));await sign(f.people.find(p=>p.id===f.bookkeeperId));ok(await page.evaluate(()=>window.__oldPrivateFile.value===''),'A selected private filename is cleared from its original input node on employee change',true);ok(await page.locator('#imported-labels-dialog canvas').count()===0&&await page.locator('#il-file').count()===0,'A replacement without label permission sees no old file editor or preview',true);await sign(f.people[0]);await open();let recovery=false;try{await page.getByRole('button',{name:'Check earlier saved label',exact:true}).waitFor({timeout:3000});recovery=true;}catch{}ok(recovery,'The original employee retains an exact saved-label recovery action while an upload reply is held',true);if(recovery){await page.getByRole('button',{name:'Check earlier saved label',exact:true}).click();await page.locator('#imported-labels-dialog canvas').waitFor();}await upload.release();await upload.remove();await pause(250);const labels=await api('/api/imported-labels');ok(labels.labels.filter(row=>row.id===uploadId).length===1&&posts===1,'The accepted original upload is saved once and recovery does not upload it again',true);ok((await api('/api/imported-labels/'+uploadId)).filename==='SYNTHETIC private upload.pdf','The recovered label keeps the original file and identifier');ok(await page.locator('#imported-labels-dialog canvas').count()===1,'A late upload callback cannot erase the original employee’s explicitly recovered label',true);ok(errors.length===0&&external.length===0,'Private label changes perform no outside request or uncaught browser error');
  await ready();await page.getByRole('button',{name:/SYNTHETIC private original.pdf/}).click();await page.locator('#imported-labels-dialog canvas').waitFor();await page.getByText('Save a copy of the original file',{exact:true}).click();await page.getByRole('button',{name:'Download original file',exact:true}).click();await pause(150);ok(await page.evaluate(()=>window.__privateDownloads.length)===1,'A deliberate original-file download still works for the current employee');
  await ready();let deniedId,attempts=0;const failUpload=async route=>{if(route.request().method()!=='POST')return route.continue();attempts++;deniedId=route.request().postDataJSON().requestId;await route.abort('failed');};await page.route('**/api/imported-labels',failUpload);await page.locator('#il-file').setInputFiles({name:'SYNTHETIC retry original.pdf',mimeType:'application/pdf',buffer:Buffer.from(f.pdfBase64,'base64')});await page.getByRole('button',{name:'Check earlier saved label',exact:true}).waitFor();await page.unroute('**/api/imported-labels',failUpload);await page.getByRole('button',{name:'Check earlier saved label',exact:true}).click();await page.getByRole('button',{name:'Retry saving the same file',exact:true}).waitFor();ok((await api('/api/imported-labels')).labels.every(label=>label.id!==deniedId),'An unaccepted upload exposes a read-only original lookup before any retry',true);let retriedId;const watchRetry=async route=>{if(route.request().method()==='POST'){attempts++;retriedId=route.request().postDataJSON().requestId;}await route.continue();};await page.route('**/api/imported-labels',watchRetry);await page.getByRole('button',{name:'Retry saving the same file',exact:true}).click();await page.locator('#imported-labels-dialog canvas').waitFor();await page.unroute('**/api/imported-labels',watchRetry);ok(retriedId===deniedId&&attempts===2,'A deliberate retry preserves the original upload request identifier',true);ok((await api('/api/imported-labels')).labels.filter(label=>label.id===deniedId).length===1,'The explicitly recovered file creates one saved label');
  await ready();const same=await hold('**/api/imported-labels/'+f.labelId);await page.getByRole('button',{name:/SYNTHETIC private original.pdf/}).click();await same.ready;await sign(f.people[0]);ok(await page.locator('#imported-labels-dialog .il-recent-list').count()===0,'Reauthenticating the same employee also masks the previous private view',true);await open();await page.locator('#il-file').waitFor();await same.release();await same.remove();await pause(150);ok(await page.locator('#il-file').count()===1&&await page.locator('#imported-labels-dialog canvas').count()===0,'An older sign-in generation cannot repaint or clear the new employee view',true);
  {
  const dialog=page.locator('#imported-labels-dialog'),file=dialog.locator('#il-file'),status=dialog.locator('#il-status');
  const idle=()=>page.locator('#imported-labels-dialog[aria-busy=false]').waitFor();
  await dialog.locator('.il-close').click();
  let failList=true,printCount=0,reads=0;
  const original=await api('/api/imported-labels/'+f.labelId);
  const printed={...original,status:'queued',requiresQueueCheck:true};
  await page.route('**/api/imported-labels',async route=>{
   if(route.request().method()!=='GET')return route.continue();
   reads++;
   if(failList){
    failList=false;
    return route.fulfill({status:503,json:{error:'Synthetic list read unavailable.'}});
   }
   const response=await route.fetch(),data=await response.json();
   data.printer={...data.printer,ready:true,dpi:203};
   if(printCount)data.labels=data.labels.map(item=>item.id===original.id?{...item,status:'queued'}:item);
   await route.fulfill({response,json:data});
  });
  await page.route('**/api/imported-labels/*/print',async route=>{
   printCount++;failList=true;
   await route.fulfill({status:200,json:printed});
  });
  await open();
  const retry=dialog.locator('#il-refresh');
  await retry.waitFor();await idle();
  ok((await status.innerText()).includes('could not be loaded')&&reads===1,'A failed initial read explains what happened and offers a local refresh.',true);
  await retry.click();await idle();await file.waitFor();
  for(const item of [
   {name:'Synthetic malformed.png',mimeType:'image/png',buffer:Buffer.from('invalid image')},
   {name:'Synthetic too large.pdf',mimeType:'application/pdf',buffer:Buffer.alloc(2*1024*1024+1)}
  ]){
   await file.setInputFiles(item);await idle();
   ok(await file.evaluate(n=>n.files.length===0)&&!await dialog.getByRole('button',{name:/^Continue with/}).count()&&await status.getAttribute('role')==='alert',
    'Rejected '+item.name+' clears the picker without keeping a stale continue action.');
  }
  const search=dialog.locator('#il-search');
  await search.fill('private original');await search.press('Enter');await idle();
  await dialog.locator('.il-result').waitFor();
  ok(await dialog.locator('.il-result h3').first().evaluate(n=>document.activeElement===n)&&await search.inputValue()==='private original',
   'Enter opens the sole matching filename, focuses the preview and preserves the filter.');
  await dialog.locator('#il-print').click();await retry.waitFor();await idle();
  ok(printCount===1&&await dialog.locator('#il-print').isDisabled()&&await dialog.locator('#il-queue-checked').isVisible()&&
    (await status.innerText()).includes('Check the printer'),'A confirmed print followed by a failed list GET cannot restore the first-print control.',true);
  await status.evaluate(n=>n.scrollIntoView({block:'center'}));
  await page.screenshot({path:'output/playwright/imported-label-retry.png'});
  await retry.click();await idle();
  ok(printCount===1&&await dialog.locator('#il-print').isDisabled()&&await dialog.locator('#il-queue-checked').isVisible(),
   'Refreshing the saved list does not print again and keeps the queue confirmation mandatory.',true);
  await dialog.getByRole('button',{name:'Choose a different label'}).click();
  ok(await file.evaluate(n=>n===document.activeElement)&&await search.inputValue()==='private original'&&!await dialog.locator('canvas').count(),
   'Changing labels clears the preview and returns focus to a clean file input without erasing search.');
  }
  ok(errors.length===0&&external.length===0,'Recovery uses no outside request and produces no uncaught browser error');
  return page.context().__privateLabelResult={sessionSetup,actualFullApp:true,actualTls:true,passed:checks.length,checks,controlledChecks:controlled,failed:findings.length,findings,errors,external};
 }catch(error){page.context().__privateLabelResult={sessionSetup,actualFullApp:true,passed:checks.length,checks,controlledChecks:controlled,failed:findings.length+1,findings,errors,external,error:error.message};throw error;}
}
