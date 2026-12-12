async page=>{
 const context=page.context(),fixture=context.__returnsFixture,front=fixture?.nodes?.find(n=>n.kind==='front');
 if(!fixture?.memoryOnly||!front||[4173,4174].includes(front.port))throw Error('Disposable returns fixture required.');
 const checks=[],errors=[],requests=[],dialog=page.locator('#returns-dialog');
 const ok=(pass,message)=>{if(!pass)throw Error(message);checks.push(message);};
 const api=(path,payload)=>page.evaluate(async({path,payload})=>{
  const session=await fetch('/api/session').then(r=>r.json());
  if(path==='/api/session')return session;
  const response=await fetch(path,payload===undefined?{}:{method:'POST',headers:{'content-type':'application/json','x-csrf-token':session.csrfToken},body:JSON.stringify(payload)});
  const result=await response.json();if(!response.ok)throw Error(path+' '+result.error);return result;
 },{path,payload});
 const refresh=()=>page.evaluate(async()=>{await (await import('./connected.mjs')).refreshConnectedState({invalidateQuotes:false});});
 const signIn=async(staffId,pin)=>{await api('/api/staff/sign-in',{staffId,pin});await refresh();await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});};
 const lock=async()=>{await api('/api/staff/lock',{});await refresh();await dialog.waitFor({state:'hidden'});};
 const resume=()=>page.evaluate(()=>document.dispatchEvent(new CustomEvent('shipsimple:resume-task',{detail:{dialogId:'returns-dialog'}})));
 const stats=()=>api('/api/qa-returns/status');
 const scan=async tracking=>{const input=page.locator('#rd-batch-scan');await input.fill(tracking);await input.press('Enter');};
 const idle=()=>page.waitForFunction(()=>document.getElementById('returns-dialog')?.getAttribute('aria-busy')!=='true');
 const receive=async()=>{await page.locator('#rd-batch-checked').check();await page.locator('#rd-batch-save').click();await idle();};
 const retry=async()=>{await page.locator('#rd-batch-retry').click();await idle();};
 const capture=req=>{const url=new URL(req.url());if(url.pathname.startsWith('/api/operations/returns'))requests.push({path:url.pathname,body:req.postDataJSON(),method:req.method()});};
 page.setDefaultTimeout(8000);
 page.on('pageerror',e=>errors.push(e.message));page.on('request',capture);
 await context.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin===front.origin||url.protocol==='data:')return route.continue();
  errors.push('External request: '+url.origin);return route.abort();
 });
 const first='1Z999AA10123456951',second='719911111111';
 try{
  await page.goto(front.origin+'/');await page.locator('#station-returns').waitFor({state:'attached'});
  await context.__returnsSignIn(page,'QA');
  const {staff}=await api('/api/session');
  const clerk=staff.current,other=staff.people.find(p=>p.name==='PACK');
  await context.counterNavigation.open(page,'dropoffs');await page.locator('#rd-batch').click();
  await scan(first);await page.locator('#rd-batch-scan').fill(second);
  await page.locator('#returns-dialog .rd-extra summary').click();await page.locator('#rd-batch-note').fill('Keep this note');
  await page.locator('#rd-batch-checked').check();await lock();await signIn(other.id,'471963');await resume();
  ok(!await dialog.isVisible()&&!await page.locator('#rd-batch-scan').count(),'A different employee cannot resume a suspended batch');
  await lock();await signIn(clerk.id,'135790');await resume();await page.locator('#rd-batch-scan').waitFor();
  ok((await dialog.innerText()).includes(first)&&await page.locator('#rd-batch-scan').inputValue()===second&&await page.locator('#rd-batch-note').inputValue()==='Keep this note'&&!await page.locator('#rd-batch-checked').isChecked(),'A fresh sign-in by the same clerk restores scans and notes, requiring a fresh physical check');
  await page.locator('#rd-batch-add').click();
  await page.evaluate(()=>{window.__batchChanges=0;document.addEventListener('shipsimple:operations-changed',()=>window.__batchChanges++);});
  let failNext=true;
  const route=async request=>{
    if(failNext&&request.request().postDataJSON().carrier==='fedex'){
      failNext=false;return request.fulfill({status:503,json:{error:'Synthetic service interruption'}});
    }
    return request.continue();
  };
  await page.route('**/api/operations/returns',route);
  const before=await stats();await receive();await page.unroute('**/api/operations/returns',route);
  ok((await stats()).returnAttempts===before.returnAttempts+1&&await page.evaluate(()=>window.__batchChanges===1),'UPS updates the board before a failed FedEx write');
  await page.keyboard.press('Escape');
  ok(await dialog.isVisible()&&!await page.locator('#rd-discard').isVisible()&&(await dialog.innerText()).includes('UPS saved · FedEx needs checking')&&!await page.locator('#rd-batch-note').count(),'An unknown group cannot be discarded or edited as if nothing saved');
  await api('/api/qa-returns/lose-next-reply',{});await retry();
  ok((await stats()).returnAttempts===before.returnAttempts+2&&await page.locator('#rd-batch-retry').isVisible(),'A missing request is submitted once and its lost reply stays recoverable');
  await retry();await page.locator('#rd-batch-print').waitFor();
  const posts=requests.filter(r=>r.method==='POST'),lookups=requests.filter(r=>r.method==='GET');
  ok(posts.length===3&&posts[0].body.carrier==='ups'&&JSON.stringify(posts[1].body)===JSON.stringify(posts[2].body)&&lookups.length===2&&lookups.every(r=>r.path.endsWith(posts[1].body.requestKey)),'Only the missing carrier is resent with unchanged details, and the lost success is found by its original key');
  ok((await stats()).returnAttempts===before.returnAttempts+2&&await page.evaluate(()=>window.__batchChanges===2)&&(await dialog.innerText()).includes('2 drop-off boxes received'),'Reconciliation produces a single consolidated receipt and one board update per carrier');
  // Exercise real popup lifetimes with printing disabled before the popup is returned to the app.
  await page.evaluate(()=>{
    window.__originalBatchOpen=window.open;
    window.open=(...args)=>{
      const child=window.__originalBatchOpen(...args);
      Object.defineProperty(child,'print',{value:()=>{child.__simulatedPrint=true;}});
      return child;
    };
  });
  let popup;
  const receipts=[];
  for(const paper of ['letter','4x6','80mm','58mm']){
    await page.locator('#rd-batch-paper').selectOption(paper);
    const opened=page.waitForEvent('popup');
    await page.locator('#rd-batch-print').click();
    popup=await opened;await popup.waitForFunction(()=>window.__simulatedPrint===true);
    receipts.push(await popup.content());
  }
  await page.evaluate(()=>{window.open=window.__originalBatchOpen;});
  ok(['letter','4in 6in','80mm 297mm','58mm 297mm'].every((size,i)=>receipts[i].includes('@page{size:'+size+';')&&receipts[i].includes(first)&&receipts[i].includes(second)),'All paper options produce the requested print dimensions and both saved labels');
  await lock();
  if(!popup.isClosed())await popup.waitForEvent('close',{timeout:3000});
  ok(popup.isClosed()&&context.pages().length===1,'Locking the register closes every batch receipt popup');
  await signIn(clerk.id,'135790');await resume();await page.locator('#rd-batch-again').waitFor();
  await page.locator('#rd-batch-again').click();await scan('1Z999AA10123456952');await scan('719911111112');
  await api('/api/qa-returns/hold-next-reply',{});await page.locator('#rd-batch-checked').check();await page.locator('#rd-batch-save').click();
  await page.waitForFunction(async()=>(await fetch('/api/qa-returns/status').then(r=>r.json())).heldReply);
  await lock();await api('/api/qa-returns/release-reply',{});await signIn(clerk.id,'135790');await resume();await page.locator('#rd-batch-retry').waitFor();
  ok((await stats()).returnAttempts===before.returnAttempts+3&&(await dialog.innerText()).includes('UPS needs checking · FedEx not sent'),'A late success after locking cannot start the next carrier or display a hidden receipt');
  await page.locator('#rd-batch-checked').check();await retry();await page.locator('#rd-batch-print').waitFor();
  ok((await stats()).returnAttempts===before.returnAttempts+4,'The resumed batch checks UPS by key and only posts FedEx');
  await page.locator('#rd-batch-again').click();await scan('1Z999AA10123456953');await scan(second);await receive();
  await page.locator('#rd-close').click();
  const guard=page.locator('#returns-dialog .rd-guard');
  ok(await guard.isVisible()&&(await guard.innerText()).includes('UPS saved · FedEx not received')&&(await guard.innerText()).includes('Leave remaining boxes unreceived'),'A duplicate in the second group explains which carrier saved before allowing a deliberate exit');
  await page.locator('#rd-discard').click();await dialog.waitFor({state:'hidden'});
  await context.counterNavigation.open(page,'dropoffs');await page.locator('#rd-batch').click();
  for(let i=0;i<21;i++)await scan(String(719922220000+i));
  ok(await page.locator('#rd-batch-boxes li').count()===20&&(await page.locator('#rd-field-error').innerText()).includes('20 FedEx'),'Box 21 for one carrier is rejected immediately without losing any accepted scan');
  for(let i=0;i<5;i++)await scan('1Z999AA1012345696'+i);
  ok(await page.locator('#rd-batch-boxes li').count()===25,'Another carrier can use the remaining five slots');
  await page.locator('#rd-close').click();await page.locator('#rd-discard').click();
  ok(errors.length===0,'No browser errors during interrupted batch intake');
  return context.__returnsBatch={passed:checks.length,checks,errors,memoryOnly:true};
 }catch(error){
  context.__returnsBatch={passed:checks.length,failed:1,error:error.message,checks,errors};
  await page.screenshot({path:'output/playwright/returns-batch-failure.png'}).catch(()=>{});throw error;
 }finally{page.off('request',capture);}
}
