// Run only against tests/guided-browser-server.mjs on 4195.
// Invented addresses/tracking, memory storage, blocked network and fake printer.
// Carrier purchase/physical print actions are staff attestations in this test.
async page=>{
  const base='http://127.0.0.1:4195',checks=[],errors=[];
  const assert=(condition,message)=>{if(!condition)throw Error(message);checks.push(message);};
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  await page.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.__guidedCopied=text;}}});window.open=url=>{(window.__guidedOpened??=[]).push(String(url));return {};};window.print=()=>{window.__guidedPrintCalls=(window.__guidedPrintCalls||0)+1;};});
  const request=(path,payload)=>page.evaluate(async({path,payload})=>{
    const session=await(await fetch('/api/session')).json();
    const response=await fetch(path,{method:payload===undefined?'GET':'POST',headers:payload===undefined?{}:{'Content-Type':'application/json','X-CSRF-Token':session.csrfToken},body:payload===undefined?undefined:JSON.stringify(payload)});
    return {status:response.status,body:await response.json()};
  },{path,payload});
  const metrics=async()=>(await request('/api/qa/guided')).body;
  const active=async()=>{const list=(await request('/api/website-workflows')).body.workflows;assert(list.length===1,'Exactly one active paid website workflow');return(await request('/api/website-workflows/'+list[0].id)).body.workflow;};
  const dialog=()=>page.locator('#website-guide-dialog');
  const fill=async values=>{for(const[id,value]of Object.entries(values))await page.locator('#'+id).fill(value);};
  const newShipment=async()=>{if(await dialog().isVisible())await page.locator('#website-close').click();await page.getByRole('button',{name:'New shipment',exact:true}).click();if(await page.locator('#reset-dialog').isVisible())await page.locator('#confirm-reset').click();};
  await page.goto(base);await page.locator('#counter-sender-name').waitFor();
  const initial=(await request('/api/session')).body;
  assert(initial.carriers.every(carrier=>!carrier.configured),'Existing-login guide starts with zero API accounts');
  const cases=[
    {carrier:'ups',name:'UPS',service:'UPS Ground',count:2,packing:true,cost:'30.00',paid:4350,actual:'31.25',fault:true},
    {carrier:'usps',name:'USPS',service:'USPS Ground Advantage',count:2,cost:'20.00',paid:2400,separate:true},
    {carrier:'dhl',name:'DHL Express',service:'DHL Express Worldwide',count:2,international:true,cost:'40.00',paid:4800,native:true},
    {carrier:'fedex',name:'FedEx',service:'FedEx Ground',count:2,cost:'25.00',paid:3000},
    {carrier:'ups',name:'UPS',service:'UPS Ground',count:1,cost:'10.00',paid:1200},
    {carrier:'usps',name:'USPS',service:'USPS Ground Advantage',count:1,cost:'11.00',paid:1320},
    {carrier:'dhl',name:'DHL Express',service:'DHL Express Worldwide',count:1,international:true,cost:'21.00',paid:2520,native:true},
    {carrier:'fedex',name:'FedEx',service:'FedEx Ground',count:1,cost:'12.00',paid:1440},
  ];
  const completed=[];
  for(const[index,test]of cases.entries()) {
    if(index)await newShipment();
    if(test.international)await page.locator('#country').selectOption('CA');
    await fill({'counter-sender-name':'Fixture Sender '+index,'counter-sender-phone':'2095550144','counter-sender-street':'44 Return Lane','counter-sender-street2':'Unit 5','counter-sender-city':'Sacramento','counter-sender-state':'CA','counter-sender-zip':'95814','counter-recipient-name':'Fixture Recipient '+index,'counter-recipient-phone':'2125550199',destination:test.international?'M5V 2T6':'10001',destinationCity:test.international?'Toronto':'New York',destinationState:test.international?'ON':'NY',destinationStreet:'10 Example Street',destinationStreet2:'Suite 4',weightLb:'2',weightOz:'0',length:'12',width:'9',height:'6','silver-ticket':'SILVER-GUIDED-'+index});
    if(test.count===2){await page.locator('#add-package-box').click();for(const[key,value]of Object.entries({weightLb:'7',weightOz:'8',length:'20',width:'13',height:'11'}))await page.locator('#package-boxes .package-box').nth(1).locator('[data-box-field="'+key+'"]').fill(value);}
    if(test.international){if(!await page.locator('#contents').isVisible())await page.locator('.extra-details > summary').click();await fill({contents:'Two invented cotton shirts',customsValue:'25.00'});await page.locator('#manufactureCountry').selectOption('US');await page.locator('#customs-check').check();}
    if(test.packing){await page.locator('#packing-section summary').click();await page.getByRole('button',{name:'Add one Small box',exact:true}).click();await page.getByRole('button',{name:'Add one Padding / bubble wrap',exact:true}).click();await page.getByRole('button',{name:'Add one Padding / bubble wrap',exact:true}).click();}
    await page.locator('#service-choice-'+test.carrier).selectOption(test.service);await page.locator('#amount-'+test.carrier).fill(test.cost);if(test.count>1)await page.locator('#all-boxes-'+test.carrier).check();await page.locator('#select-'+test.carrier).click();
    assert((await page.locator('#total-price').innerText()).replace(/[^\d]/g,'')===String(test.paid),test.name+' '+test.count+' box quote applies 20 percent once and packing once');
    await page.locator('#website-begin-button').click();await dialog().waitFor({state:'visible'});
    assert((await dialog().innerText()).includes('Silver'),'Payment instructions explicitly name Silver');
    assert(await page.locator('#website-start').isDisabled(),'Starting the purchase guide is blocked before staff confirm Silver payment');
    if(index===0){
      const none=await metrics();assert(none.records.length===0&&!none.hold,'Opening unpaid review creates no purchase record or hold');
      const blocked=await request('/api/website-workflows',{requestId:crypto.randomUUID(),carrier:'ups',serviceName:'UPS Ground',carrierCostUSD:'30.00',expectedCustomerTotalCents:4350,paymentConfirmed:false});assert(blocked.status>=400,'Server independently rejects a missing payment confirmation');
      assert((await request('/api/website-workflows/helper?capability=website-label-v1&carrier=ups')).status>=400,'Helper cannot fill a paid shipment before payment is confirmed');
    }
    await page.locator('#website-paid-confirmed').check();if(index===0)await page.locator('#website-start').evaluate(button=>{button.click();button.click();});else await page.locator('#website-start').click();await page.locator('#website-review-form').waitFor();
    let workflow=await active(),id=workflow.id;
    assert(workflow.payment.confirmed&&workflow.customerTotalCents===test.paid&&workflow.ticketNumber==='SILVER-GUIDED-'+index,test.name+' freezes the exact paid total and Silver ticket');
    assert(workflow.packageCount===test.count&&workflow.shipment.sender.name==='Fixture Sender '+index,test.name+' retains sender separately from recipient');
    if(test.count===2)assert(workflow.shipment.packages[1].weightLb==='7'&&workflow.shipment.packages[1].height==='11','Unequal boxes keep their own packed weight and size');
    assert(workflow.shipment.origin==='95354'||workflow.shipment.origin?.postalCode==='95354','Website handoff uses the store location, not the customer return ZIP');
    if(index===0){
      const packet=(await request('/api/website-workflows/helper?capability=website-label-v1&carrier=ups')).body;assert(packet.workflowId===id&&packet.shipment.recipientContact.name==='Fixture Recipient 0'&&packet.packageCount===2,'Paid helper packet contains the frozen recipient and both unequal boxes');assert((await request('/api/website-workflows/helper?capability=website-label-v1&carrier=usps')).status>=400,'Helper refuses a carrier different from the paid shipment');
      await request('/api/unlock',{pin:'824691'});const pending=(await request('/api/reports/preview',{})).body;assert(pending.totals.pendingCount===1&&pending.totals.staffReportedCount===0,'A paid guide in progress is pending in reports, never a completed sale');await request('/api/lock',{});
      await page.locator('#website-close').click();await page.locator('#weightLb').fill('9');await page.locator('#counter-recipient-name').fill('Changed after payment');await page.locator('#website-resume-button').click();await page.locator('#website-review-form').waitFor();workflow=await active();assert(workflow.id===id&&workflow.shipment.weightLb==='2'&&workflow.recipientContact.name==='Fixture Recipient 0'&&workflow.customerTotalCents===4350,'Editing the main counter cannot alter the already paid shipment');
    }
    if(test.count===2)await page.locator('#website-mode').selectOption(test.separate?'separate':'together');
    await page.locator('#website-review-cost').fill(test.cost);assert(await page.locator('#website-review-submit').isDisabled(),'Carrier details review requires an explicit check');await page.locator('#website-form-reviewed').check();await page.locator('#website-review-submit').click();
    if(test.fault){
      await page.locator('#website-uncertain').click();await page.locator('#website-uncertain-note').fill('Fixture: carrier page interrupted after staff clicked purchase.');await page.locator('#website-uncertain-save').click();await page.locator('#website-resolve-form').waitFor();workflow=await active();assert(workflow.phase==='purchase_unknown','An interrupted carrier purchase is saved as uncertain');
      await page.reload();await page.locator('#website-resume-button').waitFor();await page.locator('#website-resume-button').click();await page.locator('#website-resolve-form').waitFor();workflow=await active();assert(workflow.id===id&&workflow.phase==='purchase_unknown','Reload resumes the same uncertain purchase without a second shipment');assert((await dialog().innerText()).toLowerCase().includes('do not buy'),'Recovery clearly tells a novice not to buy again');
      assert(await page.locator('#website-not-purchased-submit').isDisabled(),'Uncertain purchase cannot restart before checking carrier history');await page.locator('#website-account-checked').check();await page.locator('#website-not-purchased-submit').click();await page.locator('#website-review-form').waitFor();if(test.count===2)await page.locator('#website-mode').selectOption('together');await page.locator('#website-review-cost').fill(test.cost);await page.locator('#website-form-reviewed').check();await page.locator('#website-review-submit').click();
    }
    if(test.separate){
      for(let sequence=1;sequence<=test.count;sequence++){
        await page.locator('#website-box-purchase-'+sequence).waitFor();
        await page.locator('#website-tracking-'+sequence).fill('9400111899223'+String(index).padStart(3,'0')+String(sequence).padStart(6,'0'));await page.locator('#website-box-cost-'+sequence).fill(sequence===1?'9.00':'11.00');await page.locator('#website-box-confirmed-'+sequence).check();await page.locator('#website-record-box-'+sequence).click();
        if(sequence===1){workflow=await active();const revision=workflow.revision;assert(workflow.packages[0].purchased&&workflow.packages[0].trackingNumber,'First separate label is durably recorded before the second box');await page.reload();await page.locator('#website-resume-button').waitFor();await page.locator('#website-resume-button').click();await page.locator('#website-history-review').waitFor();assert(await page.locator('#website-history-continue').isDisabled(),'Resuming a possible carrier purchase requires another history check');await page.locator('#website-history-checked').check();await page.locator('#website-history-continue').click();await page.locator('#website-box-purchase-2').waitFor();assert(await page.locator('#website-box-purchase-1').count()===0,'Reload skips the already purchased first box');const duplicate=await request('/api/website-workflows/'+id+'/action',{action:'purchase_box',expectedRevision:revision,packageSequenceNumber:1,purchaseConfirmed:true,actualCarrierCostUSD:'9.00',trackingNumber:workflow.packages[0].trackingNumber});assert(duplicate.status>=400||duplicate.body.workflow.revision===revision&&duplicate.body.workflow.packages.filter(box=>box.purchased).length===1,'Repeating a saved box result cannot add another purchase or change its checkpoint');}
      }
    }else{
      await page.locator('#website-purchase-form').waitFor();
      for(let sequence=1;sequence<=test.count;sequence++)await page.locator('#website-tracking-'+sequence).fill('QA'+test.carrier.toUpperCase()+index+'BOX'+sequence);
      await page.locator('#website-actual-cost').fill(test.actual||test.cost);assert(await page.locator('#website-record-purchase').isDisabled(),'Purchase recording requires a separate staff confirmation');await page.locator('#website-purchased-confirmed').check();if(index===0)await page.locator('#website-record-purchase').evaluate(button=>{button.click();button.click();});else await page.locator('#website-record-purchase').click();
    }
    await page.locator('#website-print-form').waitFor();workflow=await active();
    assert(workflow.id===id&&workflow.phase==='purchased'&&workflow.packages.every(box=>box.trackingNumber),'All '+test.name+' purchased boxes have tracking on the original paid record');
    assert(workflow.customerTotalCents===test.paid,'Actual carrier charges cannot change the amount already collected in Silver');
    if(test.actual)assert(workflow.staffReportedCarrierCostCents===3125&&workflow.carrierEstimateCents===3000,'Actual carrier cost and the original estimate remain distinct');
    assert(await page.locator('#website-print-confirm').isDisabled(),'Print completion starts blocked until every physical label is checked');
    if(test.native){await page.locator('#website-print-method').selectOption('carrier_native');assert((await dialog().innerText()).toLowerCase().includes('crop'),'DHL native paper guidance prevents cropping a larger label onto 4 × 6');}else await page.locator('#website-print-method').selectOption('zebra_4x6');
    await page.locator('#website-label-size').check();
    await page.locator('#website-printed-1').check();
    if(test.count===2){assert(await page.locator('#website-print-confirm').isDisabled(),'One printed label cannot complete a two-box shipment');await page.locator('#website-printed-2').check();}
    if(test.international){assert(await page.locator('#website-print-confirm').isDisabled(),'International completion also requires the customs documents check');await page.locator('#website-documents-confirmed').check();}
    if(index===0){await page.setViewportSize({width:1920,height:1080});await dialog().evaluate(node=>node.scrollTop=0);await page.screenshot({path:'output/playwright/guided-buy-print-desktop.png'});await page.setViewportSize({width:390,height:844});await dialog().evaluate(node=>node.scrollTop=0);await page.screenshot({path:'output/playwright/guided-buy-print-mobile.png'});await page.locator('#website-print-confirm').scrollIntoViewIfNeeded();await page.screenshot({path:'output/playwright/guided-buy-print-mobile-checks.png'});for(const width of [320,390,768,1366,1920]){await page.setViewportSize({width,height:1080});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Guided print workflow fits '+width+' pixels');}await page.setViewportSize({width:1440,height:1080});}
    await page.locator('#website-print-confirm').click();await page.locator('#website-finish').waitFor();await page.locator('#website-finish').click();await page.locator('#website-open-receipt').waitFor();
    const finished=(await request('/api/website-workflows/'+id)).body.workflow;
    assert(finished.phase==='completed'&&finished.id===id&&finished.packages.every(box=>box.printed),'Completion keeps the same '+test.name+' shipment ID and each printed-box check');
    const receipt=(await request('/api/shipments/'+id+'/receipt')).body;
    assert(receipt.customerTotalCents===test.paid||receipt.totalCents===test.paid,'Customer receipt preserves the paid total for '+test.name);
    assert(receipt.ticketNumber==='SILVER-GUIDED-'+index||JSON.stringify(receipt).includes('SILVER-GUIDED-'+index),'Customer receipt retains the Silver ticket for '+test.name);
    assert(receipt.packages.length===test.count&&receipt.packages.every(box=>box.trackingNumber),'Customer receipt includes every '+test.name+' tracking number');
    const again=await request('/api/website-workflows/'+id+'/action',{action:'finish',expectedRevision:finished.revision});assert(again.status===200,'Repeat finish is idempotent');
    completed.push({id,test,tracking:finished.packages.map(box=>box.trackingNumber)});
  }
  await page.locator('#website-close').click();await request('/api/unlock',{pin:'824691'});const report=(await request('/api/reports/preview',{})).body;
  assert(report.rows.length===cases.length,'Eight carrier workflows create exactly eight report rows');
  assert(report.totals.staffReportedCount===cases.length&&report.totals.confirmedCount===0,'Reports label website costs staff reported, never API verified');
  for(const {id,test,tracking}of completed){const row=report.rows.find(row=>row.id===id);assert(row?.customerChargeCents===test.paid&&tracking.every(number=>row.trackingNumbers.includes(number)),'Report links one grouped total, Silver ticket and every box tracking for '+test.name);}
  await request('/api/lock',{});await newShipment();await fill({'counter-sender-name':'Fixture Cancelled Sender','counter-sender-phone':'2095550144','counter-sender-street':'44 Return Lane','counter-sender-city':'Sacramento','counter-sender-state':'CA','counter-sender-zip':'95814','counter-recipient-name':'Fixture Cancelled Recipient','counter-recipient-phone':'2125550199',destination:'10001',destinationCity:'New York',destinationState:'NY',destinationStreet:'10 Example Street',weightLb:'2',weightOz:'0',length:'12',width:'9',height:'6','silver-ticket':'SILVER-GUIDED-CANCEL'});await page.locator('#service-choice-ups').selectOption('UPS Ground');await page.locator('#amount-ups').fill('10.00');await page.locator('#select-ups').click();await page.locator('#website-begin-button').click();await page.locator('#website-paid-confirmed').check();await page.locator('#website-start').click();await page.locator('#website-review-form').waitFor();let cancelled=await active();
  const blockedCancel=await request('/api/website-workflows/'+cancelled.id+'/action',{action:'cancel',expectedRevision:cancelled.revision,accountChecked:true,labelsReconciled:true,silverRefundConfirmed:true,note:'Fixture cancellation: carrier checked; Silver adjusted.'});assert(blockedCancel.status===401&&blockedCancel.body.code==='manager_locked','Server requires manager authority before releasing a cancelled paid shipment');
  await dialog().getByText('Customer cancelled / cannot continue — manager',{exact:true}).click();assert(await page.locator('#website-cancel-submit').isDisabled(),'Manager cancellation stays blocked until every reconciliation check and PIN is entered');await page.locator('#website-cancel-pin').fill('824691');await page.locator('#website-cancel-account').check();await page.locator('#website-cancel-labels').check();await page.locator('#website-cancel-note').fill('Fixture: no carrier labels bought; Silver payment corrected.');assert(await page.locator('#website-cancel-submit').isDisabled(),'Missing Silver correction cannot release a paid shipment');await page.locator('#website-cancel-silver').check();await page.locator('#website-cancel-submit').click();await page.getByRole('heading',{name:'Workflow closed by the manager',exact:true}).waitFor();cancelled=(await request('/api/website-workflows/'+cancelled.id)).body.workflow;assert(cancelled.phase==='cancelled'&&cancelled.payment.totalCents===1200,'Manager closes the workflow while preserving the original paid history');assert(!(await request('/api/session')).body.manager.unlocked,'A manager PIN used only for cancellation is locked afterwards');
  const final=await metrics();assert(final.records.length===cases.length+1&&!final.hold,'Completed and manager-reconciled guides release their holds while preserving one record each');assert(Object.values(final.counters).every(value=>value===0),'No guided step calls a carrier API, postage purchase, external network or Windows printing');assert(errors.length===0,'Guided workflow has no browser exceptions');
  return {passed:checks.length,checks,realPurchases:0,physicalPrints:0};
}
