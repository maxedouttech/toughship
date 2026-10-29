async page=>{
  const context=page.context(),fixture=context.__receiptLogoFixture,checks=[],errors=[],blocked=[];
  if(!fixture?.isolated||!Number.isInteger(fixture.port)||fixture.port===4173)throw Error('Allocated isolated receipt fixture required');
  const origin='http://127.0.0.1:'+fixture.port,ok=(value,label)=>{if(!value)throw Error(label);checks.push(label);};
  context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));page.on('pageerror',e=>errors.push(e.message));
  await context.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin===origin||url.protocol==='data:')return route.continue();blocked.push(url.href);return route.abort();});
  const state=()=>page.evaluate(()=>fetch('/api/receipt-logo-qa').then(r=>r.json()));
  const branding=p=>p.evaluate(()=>fetch('/api/receipt-branding').then(r=>r.json()));
  const call=(p,path,payload)=>p.evaluate(async({path,payload})=>{try{return {ok:true,value:await(await import('/connected.mjs')).api(path,payload)};}catch(error){return {ok:false,status:error.status,code:error.code,error:error.message};}},{path,payload});
  const unlock=async p=>{if(!await p.locator('#settings-button').isVisible())await p.getByText('More tools',{exact:true}).click();await p.locator('#settings-button').click();await p.locator('#unlock-pin').waitFor({state:'visible'});if(await p.locator('#unlock-pin').isVisible()){await p.locator('#unlock-pin').fill('824691');await p.getByRole('button',{name:'Unlock settings',exact:true}).click();}await p.getByRole('navigation',{name:'Store setting categories',exact:true}).waitFor();await p.locator('#settings-category-store').click();await p.locator('#receipt-branding-settings').waitFor();await p.waitForFunction(()=>document.getElementById('receipt-branding-settings')?.getAttribute('aria-busy')==='false');};
  const idle=()=>page.waitForFunction(()=>document.getElementById('receipt-branding-settings')?.getAttribute('aria-busy')==='false');
  const image=p=>p.locator('img.receipt-logo,.receipt-logo img');
  const loaded=async(p,selector='img.receipt-logo,.receipt-logo img')=>{await p.locator(selector).first().waitFor();await p.waitForFunction(s=>{const n=document.querySelector(s);return n?.complete&&n.naturalWidth>0;},selector);};
  const checkPdf=(bytes,paper)=>{const text=bytes.toString('latin1'),pages=[...text.matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)],expected=paper==='4x6'?[288,432]:[612,792];return (text.match(/\/Type\s*\/Page\b/g)||[]).length===1&&pages.length>0&&pages.every(m=>Math.abs(Number(m[1])-expected[0])<1&&Math.abs(Number(m[2])-expected[1])<1)&&/\/Subtype\s*\/Image\b/.test(text);};
  let peerContext,doc;
  try{
    await page.setViewportSize({width:1366,height:768});await page.goto(origin+'/');await page.locator('#fast-more-summary').waitFor();await unlock(page);
    ok(await page.locator('#receipt-logo-choose').isVisible(),'Receipt logo setup is easy to find under Store & prices');
    ok((await page.locator('#receipt-logo-preview').innerText()).includes('No logo'),'Optional logo starts with a clear business-name fallback');
    ok(await page.locator('#receipt-logo-save').isDisabled(),'A logo is not saved before the owner chooses an image');
    const info=await state();
    doc=await context.newPage();await doc.goto(origin+`/api/register/sales/${info.saleId}/receipt?format=html&paper=letter`);
    ok(await image(doc).count()===0&&(await doc.locator('body').innerText()).includes('Total paid'),'Existing receipts remain readable without a logo');
    const files=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=800;c.height=300;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.fillStyle='#173e46';x.fillRect(20,20,160,160);x.fillStyle='#111';x.font='bold 55px sans-serif';x.fillText('SYNTHETIC LOGO',210,125);return {png:c.toDataURL('image/png').split(',')[1],jpg:c.toDataURL('image/jpeg',.8).split(',')[1]};});
    await page.locator('#receipt-logo-file').setInputFiles({name:'synthetic-logo.png',mimeType:'image/png',buffer:Buffer.from(files.png,'base64')});await idle();await page.waitForFunction(()=>document.querySelector('#receipt-logo-preview img')?.naturalWidth>0);
    ok(await page.locator('#receipt-logo-save').isEnabled(),'Choosing a PNG prepares a visible preview and enables Save logo');
    ok((await branding(page)).logo===null,'Choosing and previewing artwork does not automatically save it');
    const draft=await page.locator('#receipt-logo-preview img').evaluate(n=>({src:n.src,width:n.naturalWidth,height:n.naturalHeight}));
    ok(draft.width<=400&&draft.height<=200&&draft.src.startsWith('data:image/png;base64,'),'Large source artwork becomes a bounded local PNG preview');
    await page.locator('#receipt-logo-save').click();await idle();let saved=await branding(page);
    ok(saved.revision===1&&saved.logo?.dataUrl===draft.src,'Save logo commits the exact reviewed local image once');
    ok(await page.locator('#receipt-logo-save').isDisabled(),'Saved artwork is clearly separate from an unsaved preview');
    peerContext=await context.browser().newContext({viewport:{width:1366,height:768}});await peerContext.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin===origin||url.protocol==='data:')return route.continue();blocked.push(url.href);return route.abort();});const peer=await peerContext.newPage();peer.on('pageerror',e=>errors.push(e.message));await peer.goto(origin+'/');await peer.locator('#fast-more-summary').waitFor();await unlock(peer);const peerOld=await branding(peer);
    ok(peerOld.logo?.dataUrl===saved.logo.dataUrl,'A second counter browser reads the same saved store logo');
    for(const paper of ['letter','4x6']){
      await doc.goto(origin+`/api/register/sales/${info.saleId}/receipt?format=html&paper=${paper}`);await loaded(doc);
      ok(await image(doc).first().evaluate(n=>n.naturalWidth>0),'Paid register '+paper+' HTML loads the embedded logo under its real content policy');
      await doc.emulateMedia({media:'print'});ok(await image(doc).first().evaluate(n=>{const r=n.getBoundingClientRect();return r.width>0&&r.width<=document.body.clientWidth+1&&r.height<=101;}),'Paid register '+paper+' print logo stays within the receipt width');await doc.screenshot({path:'output/playwright/receipt-logo-register-'+paper+'.png'});await doc.emulateMedia({media:'screen'});
    }
    await doc.goto(origin+`/api/shipments/${info.shipmentId}/receipt?format=html&paper=4x6`);await loaded(doc);
    ok((await doc.locator('body').innerText()).includes('Shipment receipt')&&await image(doc).first().evaluate(n=>n.naturalWidth>0),'Shipment summary HTML prints the same saved logo');
    await page.evaluate(async id=>{await(await import('/register-ui.mjs')).openRegister({saleId:id});},info.saleId);await loaded(page,'#register-dialog img.receipt-logo,#register-dialog .receipt-logo img');
    ok((await page.locator('#register-content').innerText()).includes('$5.00'),'The in-app saved register receipt keeps its exact financial total');
    await page.evaluate(()=>{window.__receiptLogoPrintCalls=0;window.print=()=>{window.__receiptLogoPrintCalls++;};});
    for(const paper of ['letter','4x6']){
      await page.locator('#register-receipt-paper').selectOption(paper);await page.locator('#register-dialog').getByRole('button',{name:'Print receipt',exact:true}).click();await page.emulateMedia({media:'print'});
      ok(await page.locator('#register-dialog img.receipt-logo').isVisible()&&await page.locator('#register-dialog .register-grand dd').isVisible(),'Actual in-app '+paper+' print media keeps the logo and financial total visible');
      if(paper==='4x6'){await page.evaluate(()=>document.documentElement.dataset.counterTheme='dark');ok(await page.locator('#register-dialog .register-grand dd').evaluate(n=>getComputedStyle(n).color==='rgb(17, 17, 17)')&&await page.locator('#register-dialog').evaluate(n=>getComputedStyle(n).backgroundColor==='rgb(255, 255, 255)'&&getComputedStyle(document.body).backgroundColor==='rgb(255, 255, 255)'),'Dark screen preferences still produce black-on-white receipt printouts');}
      const pdf=await page.pdf({path:'output/playwright/receipt-logo-register-in-app-'+paper+'.pdf',preferCSSPageSize:true,printBackground:true});ok(checkPdf(pdf,paper),'In-app register '+paper+' PDF contains the image at the requested physical paper size');await page.screenshot({path:'output/playwright/receipt-logo-register-in-app-'+paper+'.png'});await page.emulateMedia({media:'screen'});await page.evaluate(()=>{document.documentElement.dataset.counterTheme='light';window.dispatchEvent(new Event('afterprint'));});
    }
    ok(await page.evaluate(()=>window.__receiptLogoPrintCalls)===2,'Register Print invokes only the two explicit intercepted browser print actions');await page.locator('#register-dialog .close-button').click();
    await page.evaluate(id=>document.dispatchEvent(new CustomEvent('shipsimple:receipt-open',{detail:{jobId:id}})),info.shipmentId);await loaded(page,'#customer-receipt img.receipt-logo,#customer-receipt .receipt-logo img');
    ok((await page.locator('#customer-receipt').innerText()).includes('Shipment'),'The in-app customer shipment receipt shows the saved logo with its receipt details');await page.locator('#receipt-paper').selectOption('4x6');await page.locator('#customer-print-receipt').click();await page.emulateMedia({media:'print'});ok(await page.locator('#customer-receipt img.receipt-logo').isVisible()&&await page.locator('#customer-receipt .receipt-charges').isVisible(),'Actual shipment print media keeps the logo and charge details visible');const shipmentPdf=await page.pdf({path:'output/playwright/receipt-logo-shipment-in-app-4x6.pdf',preferCSSPageSize:true,printBackground:true});ok(checkPdf(shipmentPdf,'4x6'),'The in-app shipment PDF embeds the logo on true 4 by 6 pages');await page.screenshot({path:'output/playwright/receipt-logo-shipment-in-app-4x6.png'});await page.emulateMedia({media:'screen'});await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));await page.locator('#customer-receipt-dialog').getByRole('button',{name:'Close customer receipt',exact:true}).click();
    const freshCart=await page.evaluate(async()=>{const {api}=await import('/connected.mjs');let c=await api('/api/register/carts',{requestId:crypto.randomUUID()});c=await api('/api/register/carts/'+c.id+'/service',{requestId:crypto.randomUUID(),expectedRevision:c.revision,name:'Synthetic new logo receipt',amountCents:275});return c;});
    await page.evaluate(async id=>{await(await import('/register-ui.mjs')).openRegister({cartId:id});},freshCart.id);await page.locator('#register-cash-received').fill('5.00');await page.locator('#register-pay-cash').click();await loaded(page,'#register-dialog img.receipt-logo,#register-dialog .receipt-logo img');
    ok((await page.locator('#register-content').innerText()).includes('$2.75'),'A newly paid sale receives the current logo on its first receipt view');await page.locator('#register-dialog .close-button').click();
    await page.locator('#receipt-logo-file').setInputFiles({name:'synthetic-photo.jpg',mimeType:'image/jpeg',buffer:Buffer.from(files.jpg,'base64')});await idle();await page.locator('#receipt-logo-save').click();await idle();saved=await branding(page);
    ok(saved.revision===2&&saved.logo.dataUrl.startsWith('data:image/png;base64,'),'JPG uploads are normalized to safe PNG pixels before saving');
    const stale=await call(peer,'/api/receipt-branding',{expectedRevision:peerOld.revision,logo:null});
    ok(!stale.ok&&stale.status===409&&(await branding(page)).logo?.dataUrl===saved.logo.dataUrl,'A stale second-counter update cannot erase a newer saved logo');
    const invalid=await call(page,'/api/receipt-branding',{expectedRevision:saved.revision,logo:{dataUrl:'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',width:10,height:10}});
    ok(!invalid.ok&&invalid.status===400&&(await branding(page)).revision===saved.revision,'Server validation rejects active image formats without changing receipt settings');
    await page.locator('#receipt-logo-file').setInputFiles({name:'not-an-image.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>throw 1</script></svg>')});await idle();
    ok(await page.locator('#receipt-logo-error').isVisible()&&(await branding(page)).logo?.dataUrl===saved.logo.dataUrl,'Unsupported local artwork shows a readable error and preserves the saved logo');
    await page.locator('#receipt-logo-file').setInputFiles({name:'too-large.png',mimeType:'image/png',buffer:Buffer.alloc(5*1024*1024+1)});await idle();
    ok((await page.locator('#receipt-logo-error').innerText()).includes('5 MB'),'An oversized file is rejected before any save');
    await page.locator('#receipt-logo-file').setInputFiles({name:'pending.png',mimeType:'image/png',buffer:Buffer.from(files.png,'base64')});await idle();await page.locator('#manager-close').click();
    const locked=await call(page,'/api/receipt-branding',{expectedRevision:saved.revision,logo:null});
    ok(!locked.ok&&[401,403].includes(locked.status)&&(await branding(page)).revision===saved.revision,'Owner access is required at save time and locking settings preserves the saved logo');
    await unlock(page);ok(await page.locator('#receipt-logo-save').isDisabled(),'Reopening settings discards an unfinished image selection');
    await page.setViewportSize({width:620,height:900});await page.evaluate(()=>{document.documentElement.dataset.counterTheme='dark';document.documentElement.dataset.counterLarge='true';});await page.locator('#receipt-branding-settings').scrollIntoViewIfNeeded();
    ok(await page.locator('#receipt-branding-settings').evaluate(n=>n.scrollWidth<=n.clientWidth+1),'Large-text dark logo settings fit a narrow screen without horizontal scrolling');await page.screenshot({path:'output/playwright/receipt-logo-settings-dark.png'});
    await page.locator('#receipt-logo-remove').click();await idle();const removed=await branding(page);
    ok(removed.logo===null&&removed.revision===3,'Remove logo explicitly returns receipts to the business-name layout');
    ok((await branding(peer)).logo===null,'Removing the logo is shared with the second counter browser');
    await doc.goto(origin+`/api/register/sales/${info.saleId}/receipt?format=html&paper=4x6`);
    ok(await image(doc).count()===0&&(await doc.locator('body').innerText()).includes('Total paid'),'Existing paid receipts remain printable after the logo is removed');
    await page.evaluate(async id=>{await(await import('/register-ui.mjs')).openRegister({saleId:id});},info.saleId);await page.waitForFunction(()=>!document.getElementById('register-print-receipt')?.disabled);await page.emulateMedia({media:'print'});ok(await page.locator('#register-dialog .register-grand dd').isVisible()&&await page.locator('#register-dialog img.receipt-logo').count()===0,'In-app printing without a logo still shows the saved financial total');await page.emulateMedia({media:'screen'});await page.locator('#register-dialog .close-button').click();
    const final=await state();ok(final.saleHash===final.originalSaleHash,'Uploading, replacing and removing a logo never changes the original paid sale');
    ok(final.saleCount===2&&final.counters.purchases===0&&final.counters.prints===0&&final.counters.testPrints===0&&final.externalRequests===0,'Only the deliberate synthetic test sale was added; no carrier, device or real print was used');
    ok(errors.length===0,'Logo and receipt workflows have no uncaught browser errors');ok(blocked.length===0,'All browser requests stayed inside the allocated memory fixture');
    const result={passed:checks.length,checks,errors,blocked,isolated:true,physicalPrints:0,fixturePort:fixture.port};context.__receiptLogoResult=result;return result;
  }catch(error){context.__receiptLogoResult={passed:checks.length,failed:1,error:error.message,checks,errors,blocked,isolated:true};await page.screenshot({path:'output/playwright/receipt-logo-failure.png'}).catch(()=>{});throw error;}
  finally{await doc?.close().catch(()=>{});await peerContext?.close().catch(()=>{});}
}
