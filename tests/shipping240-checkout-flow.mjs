async page=>{
 const home=page.context(),f=home.__shipping240Fixture,checks=[],controlledChecks=[],errors=[],blocked=[],ok=(v,label)=>{if(!v)throw Error(label);checks.push(label);},result={actualFullApp:true,memoryOnly:true,realStoreTouched:false,checks,controlledChecks,passed:0,failed:0};home.__shipping240Result=result;
 const origin=f.nodes[0].origin,call=(path,body)=>page.evaluate(async({path,body})=>{const s=await fetch('/api/session').then(r=>r.json()),r=await fetch(path,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'content-type':'application/json','x-csrf-token':s.csrfToken},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,body:await r.json()};},{path,body}),stats=async()=>(await call('/api/qa-shipping218/status')).body;
 let peerContext;
 async function sign(register,label,pin){
  await register.locator('#staff-entry-dialog').waitFor();
  await register.locator('#staff-entry-person').selectOption({label});
  await register.locator('#staff-entry-pin').fill(pin);
  await register.locator('#staff-entry-submit').click();
  await register.locator('#staff-entry-dialog').waitFor({state:'hidden'});
 }
 async function openHistory(register,query,record){
  await register.locator('#fast-more-summary').click();
  await register.locator('#station-history').click();
  await register.locator('#history-ticket').fill(query);
  await register.locator('#history-find').click();
  await register.locator('.history-job').filter({hasText:record}).getByRole('button',{name:'Open shipment',exact:true}).click();
  await register.locator('#checkout-dialog').waitFor();
 }
 try{
  if(!f.memoryOnly||f.nodes.some(n=>[4173,4174,4175].includes(Number(new URL(n.origin).port))))throw Error('Disposable shipping fixture required');await home.route('**/*',r=>f.nodes.some(n=>new URL(r.request().url()).origin===n.origin)?r.continue():(blocked.push(r.request().url()),r.abort()));page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(12000);await page.setViewportSize({width:1366,height:950});await page.goto(origin+'/');
  await sign(page,'Shipping Alex','246810');
  ok(await page.locator('#counter-sender-name').isVisible()&&await page.locator('#counter-recipient-name').isVisible(),'Sender and recipient have separate visible name fields');ok(await page.locator('#counter-sender-phone').isVisible()&&await page.locator('#counter-recipient-phone').isVisible(),'Sender and recipient have separate visible phone fields');
  await call('/api/unlock',{pin:'824691'});const configured=await call('/api/register/settings',{requestId:crypto.randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(k=>[k,{exempt:true}]))});if(configured.status!==200)throw Error(JSON.stringify(configured));await call('/api/register/till/open',{requestId:crypto.randomUUID(),openingCashCents:5000});await call('/api/lock',{});
  const fields={'counter-sender-name':'Synthetic Sender240','counter-sender-phone':'2095550198','counter-sender-street':'123 Example Lane','counter-sender-city':'Modesto','counter-sender-state':'CA','counter-sender-zip':'95354','counter-recipient-name':'Synthetic Recipient240','counter-recipient-phone':'2125550198',destinationStreet:'10 Example Street',destinationCity:'New York',destinationState:'NY',destination:'10001',weightLb:'2',weightOz:'8',length:'12',width:'9',height:'6'};for(const[id,value]of Object.entries(fields)){if(id==='weightLb')await page.locator('#station-step-2').click();await page.locator('#'+id).fill(value);}
  await page.locator('#station-step-3').click();await page.locator('.rate-option .select-quote').first().waitFor();ok((await stats()).buys===0&&(await stats()).spools.length===0,'Entering addresses and obtaining a quote does not buy postage or print');
  await page.locator('#station-step-2').click();await page.locator('#add-same-size-box').click();await page.locator('#box-2-weightLb').waitFor();ok(await page.locator('#box-2-length').inputValue()==='12'&&await page.locator('#box-2-width').inputValue()==='9'&&await page.locator('#box-2-height').inputValue()==='6','A second same-size box keeps all three dimensions');ok(await page.locator('#box-2-weightLb').inputValue()==='','A second box requires its actual weight');await page.locator('#box-2-weightLb').fill('5');await page.locator('#box-2-weightOz').fill('0');await page.locator('#station-step-3').click();await page.locator('.rate-option .select-quote').first().waitFor();ok((await page.locator('#rate-options').innerText()).includes('all 2 boxes'),'The comparison says the quote covers both boxes');
  await page.locator('.rate-option .select-quote').first().click();await page.locator('#checkout-dialog').waitFor();ok((await stats()).buys===0&&(await stats()).spools.length===0,'Selecting the service opens review without buying labels');await page.locator('#ordinary-parcel').check();await page.locator('#fast-cash-received').waitFor();ok((await stats()).buys===0&&(await stats()).spools.length===0,'Contents review and the unpaid cash total do not buy or print');
  const unpaidBeforeScan=(await call('/api/register/sales')).body.sales.length;for(const [code,label]of [['123456','numeric'],['SYNTHETIC-BOX','alphanumeric'],['150.00','typed cash']]){await page.locator('#fast-cash-received').fill('');await page.locator('#fast-cash-received').pressSequentially(code,{delay:10});await page.locator('#fast-cash-received').press('Enter');await page.waitForTimeout(250);const afterScan=await stats();ok(afterScan.buys===0&&afterScan.spools.length===0&&(await call('/api/register/sales')).body.sales.length===unpaidBeforeScan,'Enter after '+label+' in the cash field cannot record payment, buy postage or print');}ok(await page.locator('#fast-cash-buy').getAttribute('type')==='button','Quick cash requires activation of its explicit payment button');await page.locator('#fast-cash-received').fill('150.00');const beforeLock=await stats(),originalJob=beforeLock.jobs.find(j=>j.status==='prepared'),originalCarts=(await call('/api/register/carts')).body.carts.filter(c=>c.lines.some(l=>l.shipping?.shipmentId===originalJob.id));ok(originalCarts.length===1,'The two-box checkout has one exact unfinished sale before locking');await page.locator('[data-shipping-session-action="staff-lock"]').click();await sign(page,'Shipping Alex','246810');
  const continueSale=page.locator('#checkout-dialog button:visible:enabled').filter({hasText:/^(Open saved sale|Other payment or add shop items)$/});
  await continueSale.waitFor();
  ok(await page.locator('#checkout-close').isEnabled(),'Unlocking offers a usable path to the original unpaid sale');
  ok((await stats()).buys===0&&(await stats()).spools.length===0,'Unlocking the unfinished checkout never takes payment or buys labels');
  const openSavedSale=page.getByRole('button',{name:'Open saved sale',exact:true}),registerCash=page.locator('#register-cash-received');
  const original=originalCarts[0];
  async function exactOriginalSale(){
    const carts=(await call('/api/register/carts')).body.carts.filter(cart=>cart.lines.some(line=>line.shipping?.shipmentId===originalJob.id));
    return carts.length===1&&carts[0].id===original.id&&carts[0].totalCents===original.totalCents&&JSON.stringify(carts[0].lines)===JSON.stringify(original.lines);
  }
  await continueSale.click();await registerCash.waitFor();
  ok(await exactOriginalSale(),'Review resumes the exact original sale without a second cart');
  await registerCash.fill('150.00');
  await page.locator('#register-dialog .close-button').click();
  await page.locator('[data-shipping-session-action="staff-lock"]').click();
  await sign(page,'Shipping Blair','135790');
  await openSavedSale.waitFor();
  ok(await exactOriginalSale()&&!await registerCash.isVisible(),'A second PIN lock and employee change still offer the exact original unpaid sale');
  await page.locator('#checkout-close').click();
  await openHistory(page,'Synthetic Recipient240',originalJob.id);
  await openSavedSale.click();await registerCash.waitFor();
  ok(await exactOriginalSale(),'Shipment history reopens the same original unpaid sale');
  ok(await registerCash.inputValue()==='150.00','The unsubmitted amount typed in the standard register stays visible for review at that register');
  ok((await call('/api/register/sales')).body.sales.length===unpaidBeforeScan&&(await stats()).buys===0&&(await stats()).spools.length===0,'Repeated recovery never records the unfinished cash or buys or prints labels');
  await registerCash.fill('150.00');await page.locator('#register-pay-cash').click();await page.locator('.register-receipt-header').waitFor();ok((await stats()).buys===0&&(await stats()).spools.length===0,'The saved cash receipt precedes any carrier purchase or label print');

  peerContext=await home.browser().newContext({viewport:{width:1366,height:950}});
  await peerContext.route('**/*',r=>f.nodes.some(n=>new URL(r.request().url()).origin===n.origin)?r.continue():(blocked.push(r.request().url()),r.abort()));
  const peer=await peerContext.newPage();
  peer.on('pageerror',e=>errors.push(e.message));peer.setDefaultTimeout(12000);
  await peer.goto(f.nodes[1].origin+'/');
  await sign(peer,'Shipping Casey','369852');
  await openHistory(peer,'Synthetic Recipient240',originalJob.id);
  const ownerNotice=peer.locator('#shipment-result').getByText('This shipment is at another register (Front counter).',{exact:false});
  await ownerNotice.waitFor();
  ok(!await peer.locator('#resume-paid-shipment').isVisible()&&!await peer.locator('#register-cash-received').isVisible(),'The other register names the right register and offers neither payment nor a second label purchase');
  await peer.getByRole('button',{name:/View (?:paid register|payment) receipt/}).click();
  await peer.locator('.register-receipt-header').getByText('Handled by: Shipping Blair',{exact:true}).waitFor();
  ok((await stats()).buys===0&&(await stats()).spools.length===0,'The other register can read the original employee’s receipt without buying or printing');
  await peer.locator('#register-dialog .close-button').click();
  await peer.locator('#checkout-close').click();

  await page.getByRole('button',{name:'Continue shipping labels',exact:true}).click();
  const buyLabels=page.getByRole('button',{name:'Buy & print 2 paid labels',exact:true});
  await buyLabels.click();
  await page.locator('#checkout-title').getByText('Postage purchased',{exact:true}).waitFor();
  const bought=await stats(),job=bought.jobs.find(j=>j.saleId);
  ok(bought.buys===1,'One deliberate cash action purchases the grouped shipment exactly once');
  ok(bought.spools.length===2&&bought.spools.every(s=>s.printerName==='Front counter Zebra'),'Both fake labels go only to this register’s Zebra queue');
  ok(job.packageCount===2&&job.labels.length===2,'The saved shipment retains a separate label for each box');
  ok(job.physicalLabelConfirmed===false,'Queued labels still require the physical label check');
  await openHistory(peer,job.trackingNumber,job.trackingNumber);
  await ownerNotice.waitFor();
  ok(!await peer.locator('#saved-label-repair').isVisible()&&!await peer.getByRole('button',{name:'All labels checked — finish shipment',exact:true}).isVisible(),'The second register shows where the purchased labels are and cannot reprint or confirm them');
  await peer.locator('#checkout-close').click();
  const receipt=(await call('/api/register/sales/'+job.saleId+'/receipt')).body;ok(receipt.actor.name==='Shipping Blair','The original receipt identifies the employee who took payment after the handoff');ok(receipt.totalCents===12000&&receipt.changeCents===3000,'Two boxes have one 20 percent markup and exact thirty-dollar change');ok(job.packages.every(p=>p.trackingNumber)&&job.packages[0].trackingNumber!==job.packages[1].trackingNumber,'Each saved box keeps a distinct original tracking number');await page.screenshot({path:'output/playwright/shipping240-checkout-purchased.png'});
  await page.getByRole('button',{name:'All labels checked — finish shipment',exact:true}).click();await page.locator('#checkout-dialog').waitFor({state:'hidden'});const reopened=await call('/api/shipments/'+job.id);ok(reopened.body.physicalLabelConfirmed===true&&reopened.body.documentsConfirmed===true,'Only the deliberate all-labels check records the staff completion attestation');ok(reopened.status===200&&reopened.body.id===job.id,'The grouped shipment remains available under its original identifier');const final=await stats();ok(final.buys===1&&final.spools.length===2&&!final.outside&&!final.nativeWrites,'Checking the original saved result does not repeat purchase or print');ok((await call('/api/register/sales')).body.sales.length===unpaidBeforeScan+1,'The two-register review keeps exactly one paid receipt');ok(errors.length===0&&blocked.length===0,'The complete shipping checkout has no module errors or outside browser requests');result.passed=checks.length;return result;
 }catch(error){result.passed=checks.length;result.failed=1;result.error=error.message;await page.screenshot({path:'output/playwright/shipping240-checkout-failure.png'}).catch(()=>{});throw error;}
 finally{await peerContext?.close();}
}
