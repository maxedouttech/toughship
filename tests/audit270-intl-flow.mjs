async page=>{
 const f=page.context().__audit270IntlFixture,checks=[],errors=[],blocked=[],result={actualFullApp:true,controlledCarrier:true,controlledHardware:true,memoryOnly:true,realStoreTouched:false,passed:0,failed:0,checks,errors,blocked};page.context().__audit270IntlResult=result;
 const ok=(v,label)=>{if(!v)throw Error(label);checks.push(label);result.passed=checks.length;};if(!f?.memoryOnly||!f.requireStaffIdentity)throw Error('Strict isolated fixture required');page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));await page.context().route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===f.origin||u.protocol==='data:'||u.protocol==='blob:')return route.continue();blocked.push(u.origin);return route.abort();});
 const stats=()=>page.evaluate(async()=>await fetch('/api/audit270-intl').then(r=>r.json())),read=()=>page.evaluate(async()=>({customs:(await import('/customs-entry.mjs')).getCustomsInput(),screen:(await import('/customs-entry.mjs')).getContentsScreeningInput()}));
 try{
  await page.setViewportSize({width:1440,height:1000});await page.goto(f.origin+'/');await page.locator('#staff-entry-person').selectOption(f.person.id);await page.locator('#staff-entry-pin').fill(f.person.pin);await page.locator('#staff-entry-submit').click();await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});
  await page.locator('.people-sender .cs-address-lookup > summary').click();
  await page.locator('#fast-sender-search').fill('Returning');await page.locator('.fast-sender-choice').first().click();
  await page.locator('.people-recipient .cs-address-lookup > summary').click();
  await page.locator('#counter-customer-search').fill('Returning Sample Recipient');await page.locator('#counter-customer-search-suggestions [role=option]').first().click();await page.locator('#country').selectOption('CA');
  for(const[id,value]of Object.entries({destinationStreet:'123 Synthetic Canadian Road',destinationCity:'Toronto',destinationState:'ON',destination:'M5V3L9'}))await page.locator('#'+id).fill(value);
  await page.locator('#station-next').click();
  for(const[id,value]of Object.entries({weightLb:'2',weightOz:'0',length:'12',width:'9',height:'6'}))await page.locator('#'+id).fill(value);
  await page.locator('#itemized-customs').waitFor();ok(await page.locator('#itemized-customs-title').innerText()==='International customs','The complete strict app exposes international customs for a Canadian destination.');
  await page.locator('#contents-review').click();await page.locator('#contents-category-batteries').check();await page.locator('#station-find-prices').click();
  ok((await read()).screen.answer==='review','A restricted battery answer remains a distinct review state.');ok((await stats()).buys===0&&Object.keys((await stats()).register.sales).length===0,'Restricted-content review never purchases labels or records payment.');
  await page.locator('#contents-ordinary').click();await page.locator('#customs-reason').selectOption('GIFT');await page.locator('#customs-use-sender').click();const first=page.locator('.customs-entry-box').first();
  for(const[suffix,value]of Object.entries({description:'Cotton shirts',quantity:'1',value:'10.25',weight:'4.001',hs:'610910'}))await first.locator('input[id$="-'+suffix+'"]').fill(value);await first.locator('select[id$="-country"]').selectOption('US');
  await page.locator('#customs-paperwork>summary').click();await page.locator('#customs-export-statement').fill('SYNTHETIC SHIPPER CHECKED STATEMENT');await page.locator('#customs-export-confirmed').check();await page.locator('#customs-check').check();
  ok((await read()).customs.confirmed===true,'The actual app keeps an explicit checked customs declaration.');
  await page.locator('#add-package-box').click();for(const[id,value]of Object.entries({weightLb:'5',weightOz:'0',length:'18',width:'13',height:'10'}))await page.locator('#box-2-'+id).fill(value);const second=page.locator('.customs-entry-box').nth(1);await second.getByRole('button',{name:'Copy items from Box 1',exact:true}).click();
  ok((await read()).customs.boxes.length===2&&(await read()).customs.boxes[1].items[0].description==='Cotton shirts','Each physical box keeps its own customs item list after explicit copy.');ok(!(await read()).customs.confirmed&&!(await read()).customs.exportConfirmed,'Adding and copying a second box clears both prior approvals.');
  await second.locator('input[id$="-value"]').fill('22.00');await page.locator('#customs-export-confirmed').check();
  let searches=0,interruptedId='';
  await page.route(f.origin+'/api/rate-searches',async route=>{
    searches++;
    if(searches>2)return route.continue();
    const response=await route.fetch(),data=await response.json();
    if(searches===2)interruptedId=data.requestId;
    await route.fulfill({response,json:{...data,quotes:[],completed:searches===1}});
  });
  await page.route(f.origin+'/api/rate-searches/*',route=>{
    if(route.request().method()==='GET'&&route.request().url().endsWith('/'+interruptedId)){
      return route.fulfill({status:503,json:{error:'Synthetic interrupted rate check',code:'QA_RATE_UNAVAILABLE'}});
    }
    return route.continue();
  });
  await page.locator('#customs-check').check();await page.locator('#station-find-prices').click();
  const retryPrices=page.getByRole('button',{name:'Try prices again',exact:true});
  await retryPrices.waitFor();
  ok(searches===1,'An empty result offers a retry without changing the shipment.');
  await retryPrices.click();
  await page.locator('#rates-error').filter({hasText:'Synthetic interrupted rate check'}).waitFor();
  ok(searches===2,'Retrying the same details starts one new search after an empty result.');
  await retryPrices.evaluate(button=>{
    button.click();
    button.form.requestSubmit(button);
  });
  await page.locator('.rate-option .select-quote').first().waitFor();
  ok(searches===3,'An interrupted poll can retry once and duplicate submits share the same active search.');
  ok((await page.locator('#rate-options').innerText()).includes('all 2 boxes'),'International comparison prices the entire two-box group.');ok((await stats()).buys===0,'Finding international rates does not buy postage.');
  await page.evaluate(async()=>await fetch('/api/audit270-intl/prepare-unavailable',{method:'POST'}));await page.locator('.rate-option .select-quote').first().click();await page.locator('#checkout-error').waitFor();
  ok(await page.locator('#prepare-shipment').isVisible()&&await page.locator('#recipient-phone').isVisible(),'A failed fast preparation falls back to visible shipping details and Continue rather than an empty cash pane.');
  ok((await stats()).buys===0&&Object.keys((await stats()).register.sales).length===0,'The temporary preparation failure never takes payment or buys postage.');
  ok(await page.locator('#recipient-name').isEditable(),'A rejected preparation restores the editable recipient form.');
  const submittedName=await page.locator('#recipient-name').inputValue();
  await page.locator('#recipient-name').fill('Different Synthetic Recipient');
  ok(!(await page.locator('#checkout-summary').innerText()).includes(submittedName),'The editable fallback removes the stale contact heading.');
  await page.locator('#prepare-shipment').click();
  await page.locator('#checkout-error').filter({hasText:'Find fresh prices'}).waitFor();
  ok(await page.locator('#checkout-error').evaluate(node=>node.getBoundingClientRect().top>=
    document.querySelector('#checkout-dialog .dialog-heading').getBoundingClientRect().bottom),
    'Changing an EasyPost contact requires a new quote, with a readable error below the sticky heading.');
  await page.locator('#recipient-name').fill(submittedName);
  let releasePrepare;
  const preparation=new Promise(resolve=>releasePrepare=resolve);
  await page.route(f.origin+'/api/shipments/prepare',async route=>{
    const response=await route.fetch();await preparation;await route.fulfill({response});
  },{times:1});
  await page.locator('#prepare-shipment').click();
  try{
    ok(await page.locator('#recipient-name').isDisabled()&&await page.locator('#export-reason').isDisabled(),'Pending preparation freezes recipient and customs edits.');
    await page.locator('#recipient-name').evaluate(input=>{input.value='Synthetic late edit';});
  }finally{releasePrepare();}
  await page.locator('#checkout-open-register').waitFor();
  const preparedJobs=(await stats()).jobs;
  ok(preparedJobs.length===1,'Retrying the visible detail review creates one prepared shipment.');
  const prepared=preparedJobs[0];
  ok(prepared.shipment.destination.contact.name===submittedName&&await page.locator('#counter-recipient-name').inputValue()===submittedName,'The counter retains the recipient sent to the saved shipment.');
  ok((await page.locator('#checkout-summary .checkout-contact').innerText()).includes(submittedName),'The payment heading uses the corrected recipient.');
  await page.locator('#recipient-name').evaluate(input=>{input.value='Synthetic later form edit';});
  const preview=page.locator('.shipping-preview-dialog');
  for(const box of [1,2]){
    const response=page.waitForResponse(f.origin+'/api/shipments/'+prepared.id+'/label-preview/'+box);
    if(box===1)await page.locator('#checkout-summary .shipping-preview-trigger').click();
    else await preview.locator('select').selectOption(String(box));
    const proof=await (await response).json();
    await preview.locator('.label-proof-paper').getByText('Box '+box+' of 2',{exact:true}).waitFor();
    ok(proof.deliverTo[0]===submittedName&&(await preview.locator('.label-proof-paper').innerText()).includes(submittedName),'Box '+box+' uses the saved shipment recipient in the payment preview.');
  }
  await preview.getByRole('button',{name:'Close',exact:true}).click();
  await page.locator('#checkout-close').click();await page.locator('#review-label').click();await page.locator('#fast-cash-received').waitFor();ok((await stats()).jobs.length===1,'Reopening the same prepared quote resumes its original job rather than duplicating it.');ok((await page.locator('#checkout-dialog').innerText()).includes('2 boxes'),'International checkout preserves the grouped box count.');
  const reviewResult=await page.evaluate(async()=>{const api=(await import('/connected.mjs')).api,carts=(await api('/api/register/carts',undefined,'GET')).carts,cart=carts.find(c=>c.lines.some(l=>l.shipping&&!l.shipping.manual));return api('/api/register/carts/'+cart.id+'/review',{requestId:crypto.randomUUID(),expectedRevision:cart.revision});});
  ok(reviewResult.status==='open','A second actual cart review changes its revision without taking payment.');await page.locator('#fast-cash-received').fill('200.00');await page.locator('#fast-cash-buy').click();await page.locator('#fast-cash-received').waitFor();
  ok((await stats()).buys===0&&Object.keys((await stats()).register.sales).length===0,'The stale checkout is rejected before a sale or label purchase and reloads the unpaid cart.');
  let purchaseRequests=0;
  await page.route(f.origin+'/api/shipments/'+prepared.id+'/purchase',async route=>{
    purchaseRequests++;
    if(purchaseRequests!==1)return route.abort('failed');
    const response=await route.fetch();
    ok(response.ok()&&(await response.json()).status==='purchased','The saved purchase completed before its reply was dropped.');
    await route.abort('failed');
  });
  await page.locator('#fast-cash-received').fill('210.00');await page.locator('#fast-cash-buy').click();
  const checkSaved=page.getByRole('button',{name:'Open saved shipment status',exact:true});
  await checkSaved.waitFor();
  const interrupted=await stats();
  ok(purchaseRequests===1&&interrupted.buys===1&&Object.keys(interrupted.register.sales).length===1,'The interrupted reply followed one recorded payment and one provider purchase.');
  ok(await page.locator('#fast-checkout').isHidden()&&!await page.locator('#fast-checkout button').count()&&await page.locator('#buy-label').isHidden(),'Purchase recovery retires all quick cash and purchase actions.');
  ok(await page.getByRole('button',{name:'View saved payment receipt',exact:true}).isVisible(),'Receipt review remains available during recovery.');
  await checkSaved.click();await page.locator('#saved-label-repair').waitFor();const saved=await stats();
  ok(purchaseRequests===1&&saved.buys===1&&saved.prints===2&&Object.keys(saved.register.sales).length===1,'One actual app receipt buys one controlled international group and sends two original labels to the fake printer.');
  const job=saved.jobs[0];ok(job.packageCount===2&&job.physicalLabelConfirmed!==true,'Queued international labels remain unconfirmed until a physical check.');
  ok(job.documents?.length===2||job.documents?.length===1,'International provider paperwork is kept with the saved shipment.');
  ok(saved.calls.some(c=>c.body?.order?.shipments?.every(s=>!!s.customs_info)),'Each box sends its customs information to the controlled provider.');
  const downloads=[];page.on('download',download=>downloads.push(download));const documentLink=page.locator('.document-link').first(),documentPattern='**/api/shipments/*/documents/*';
  await page.route(documentPattern,route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Synthetic customs PDF unavailable',code:'QA_DOCUMENT_UNAVAILABLE'})}),{times:1});await documentLink.click();await page.locator('#checkout-error').waitFor();
  ok(await page.locator('#checkout-dialog').isVisible()&&(await page.locator('#checkout-error').innerText()).includes('Download again'),'A customs PDF503 stays inside label review with a clear Download again message.');
  ok(downloads.length===0&&!await documentLink.getAttribute('aria-busy'),'A failed customs download creates no file and restores its original download action.');
  const downloaded=page.waitForEvent('download');await documentLink.click();ok((await downloaded).suggestedFilename()==='ToughShip-'+job.id+'-0.pdf','Retry retrieves the original saved customs PDF with its exact shipment filename.');
  ok((await stats()).buys===1&&(await stats()).prints===2,'Downloading original customs paperwork never buys or prints another label.');
  let release;const gate=new Promise(resolve=>release=resolve);await page.route(documentPattern,async route=>{await gate;await route.continue().catch(()=>{});},{times:1});const requested=page.waitForRequest(r=>r.url().includes('/documents/'));await documentLink.click();await requested;const count=downloads.length;await page.locator('#checkout-close').click();release();await page.waitForTimeout(350);
  ok(downloads.length===count&&!await page.locator('#checkout-dialog').isVisible(),'Closing label review during a held PDF cancels the request and never downloads a stale document.');
  ok(!errors.length&&!blocked.length,'The complete international workflow has no uncaught error or outside browser request.');await page.screenshot({path:'output/playwright/audit270-intl.png'});
 }catch(error){result.failed=1;result.error=error.stack;await page.screenshot({path:'output/playwright/audit270-intl-failure.png'}).catch(()=>{});}return result;
}
