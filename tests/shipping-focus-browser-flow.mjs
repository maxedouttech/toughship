async page=>{
  const origin=new URL(page.url()).origin;
  if(new URL(origin).hostname!=='127.0.0.1')throw Error('An isolated shipping fixture is required.');
  const errors=[], external=[], financialWrites=[], checks=[];
  await page.context().route('**/*',route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.origin!==origin){
      external.push(url.origin);
      return route.abort();
    }
    if(request.method()!=='GET'&&/^\/api\/(?:register\/(?:shipping-checkout|sales)|shipments\/[^/]+\/purchase)(?:\/|$)/.test(url.pathname)){
      financialWrites.push(url.pathname);
      return route.abort();
    }
    return route.continue();
  });
  page.on('pageerror',error=>errors.push(error.message));
  const id=name=>page.locator('#'+name);
  const step=number=>id('station-step-'+number);
  const ok=(value,description)=>{
    if(!value)throw Error(description);
    checks.push(description);
  };
  const visible=locator=>locator.isVisible();
  const focused=locator=>locator.evaluate(node=>node===document.activeElement);
  const fitsWidth=()=>page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1);
  const next=id('station-next');
  const pricePanel=page.locator('.cs-shipping-pricing');
  const addresses=id('station-addresses'),boxes=id('station-boxes');
  const selection=()=>page.evaluate(async()=>(await import('/app.mjs')).getManualSelection());
  const setValues=async fields=>{
    for(const [name,value] of Object.entries(fields))await id(name).fill(value);
  };
  const hasValues=async fields=>{
    for(const [name,value] of Object.entries(fields)){
      if(await id(name).inputValue()!==value)return false;
    }
    return true;
  };
  const activeStage=async(number,visiblePanel,heading)=>{
    ok(await visible(step(number))&&await step(number).getAttribute('aria-current')==='step'&&await focused(id(heading)),
      'Stage '+number+' is identified as current and moves keyboard focus to its heading.');
    const panels=[addresses,boxes,pricePanel];
    const matches=await Promise.all(panels.map(async panel=>await visible(panel)===(panel===visiblePanel)));
    ok(matches.every(Boolean),'Stage '+number+' only exposes its own panel.');
  };
  try{
    await page.setViewportSize({width:1366,height:768});
    await page.reload();
    await id('staff-entry-person').selectOption({label:'Sample Clerk'});
    await id('staff-entry-pin').fill('246810');
    await id('staff-entry-submit').click();
    await id('staff-entry-dialog').waitFor({state:'hidden'});
    ok(await step(1).getAttribute('aria-current')==='step'&&await visible(addresses)&&!await visible(boxes)&&!await visible(pricePanel),
      'A fresh shipment opens on addresses, with no package or carrier forms in view.');
    ok(await visible(next)&&/Continue to boxes/i.test(await next.innerText())&&await fitsWidth(),
      'The address stage has a clear next action and fits a small register monitor.');
    await page.screenshot({path:'output/playwright/shipping-focus-addresses.png'});
    const senderSaved=id('customer-sender').locator('summary').filter({hasText:'Use a saved or copied address'});
    ok(await visible(senderSaved)&&!await visible(id('fast-sender-search'))&&!await visible(id('counter-customer-search')),
      'Saved address controls are available without competing with required fields.');
    await senderSaved.press('Enter');
    ok(await visible(id('fast-sender-search'))&&!await visible(id('counter-customer-search')),
      'Keyboard activation reveals saved-address search only in the chosen card.');
    await senderSaved.press('Enter');
    ok(!await visible(id('fast-sender-search')),'Closing address tools restores the quiet entry form.');
    await id('counter-sender-name').press('Enter');
    ok(await focused(id('counter-sender-phone')),'Enter still advances from sender name to phone.');

    await step(3).press('Enter');
    await activeStage(3,pricePanel,'carriers-title');
    ok(await visible(id('amount-ups'))&&!await visible(id('station-payment')),
      'An experienced clerk can reach website prices early while payment stays out of the way.');
    await id('amount-ups').fill('14.00');
    ok(await visible(id('new-package')) && await id('new-package').getAttribute('aria-controls')==='reset-dialog',
      'A visible New shipment action opens the confirmation from the pricing stage.');
    await id('new-package').click();
    await id('reset-dialog').waitFor();
    await id('reset-dialog').getByRole('button',{name:'Keep working on this shipment',exact:true}).click();
    ok(await id('amount-ups').inputValue()==='14.00'&&await visible(pricePanel),
      'A standalone carrier cost counts as shipment work and survives canceling a reset.');
    await step(1).click();
    await activeStage(1,addresses,'customer-sender-title');

    const people={
      'counter-sender-name':'Test Sender',
      'counter-sender-phone':'2095550102',
      'counter-sender-zip':'95380',
      'counter-sender-city':'Turlock',
      'counter-sender-state':'CA',
      'counter-sender-street':'5 Test Return Street',
      'counter-recipient-name':'Test Recipient',
      'counter-recipient-phone':'2125550101',
      destination:'10001',
      destinationCity:'New York',
      destinationState:'NY',
      destinationStreet:'2 Test Receiving Street'
    };
    await setValues(people);
    await id('destinationStreet2').press('Enter');
    ok(await focused(next),'Enter from the last address field reaches Continue to boxes.');
    await next.press('Enter');
    await activeStage(2,boxes,'cs-box-title');
    ok(await visible(next)&&/Continue to prices/i.test(await next.innerText()),
      'Website pricing has a clear next action once boxes are entered.');
    const measurements={weightLb:'2',weightOz:'8',length:'12',width:'9',height:'6'};
    await setValues(measurements);
    await id('add-same-size-box').click();
    const secondBox={'box-2-weightLb':'5','box-2-weightOz':'0','box-2-length':'12','box-2-width':'9','box-2-height':'6'};
    await setValues(secondBox);
    await page.getByRole('button',{name:'Back to addresses',exact:true}).press('Enter');
    await activeStage(1,addresses,'customer-sender-title');
    ok(await hasValues(people),'Back preserves both completed addresses.');
    await next.click();
    ok(await hasValues({...measurements,...secondBox}),'Continuing returns to both boxes with measurements intact.');
    await page.locator('#box-2 [data-box-field=declaredValue]').press('Enter');
    ok(await focused(next),'Enter from the last box field reaches Continue to prices.');
    await next.press('Enter');
    await activeStage(3,pricePanel,'carriers-title');
    await id('service-choice-ups').selectOption('UPS Ground');
    await id('amount-ups').fill('20.00');
    await id('all-boxes-ups').check();
    await id('select-ups').click();
    ok(await visible(id('station-payment'))&&(await selection())?.customerTotalCents===2400,
      'Selecting a price reveals checkout and applies the 20 percent markup once.');
    await step(2).press('Enter');
    await activeStage(2,boxes,'cs-box-title');
    await id('box-2-length').fill('13');
    await next.click();
    ok(await id('amount-ups').inputValue()==='20.00'&&await id('select-ups').isDisabled()&&(await selection())===null&&!await visible(id('station-payment')),
      'Editing a box keeps the entered carrier cost but requires checking it again before payment.');

    await page.setViewportSize({width:390,height:844});
    for(const number of [1,2,3]){
      await step(number).click();
      ok(await fitsWidth() && await visible(id('new-package')),'Stage '+number+' fits a narrow screen and exposes New shipment.');
    }
    await id('new-package').click();
    await id('reset-dialog').waitFor();
    ok(await id('reset-dialog').getAttribute('aria-describedby')==='reset-description' &&
      /draft.*sender, recipient/.test(await id('reset-description').innerText()),
      'The confirmation explains which draft and contact details will be cleared.');
    await page.screenshot({path:'output/playwright/shipping-focus-reset.png'});
    await id('reset-dialog').getByRole('button',{name:'Keep working on this shipment',exact:true}).click();
    ok(await id('amount-ups').inputValue()==='20.00'&&await visible(pricePanel),
      'Keeping an in-progress shipment preserves its price and current stage.');
    await id('new-package').click();
    await id('confirm-reset').click();
    ok(await step(1).getAttribute('aria-current')==='step'&&await visible(addresses)&&!await visible(pricePanel)&&
      await id('counter-recipient-name').inputValue()==='',
      'A confirmed new shipment clears the customer details and returns to the first stage.');
    ok(errors.length===0&&external.length===0&&financialWrites.length===0,
      'The staged flow makes no payment, postage purchase or outside request and reports no browser errors.');
    return {passed:true,checks};
  }catch(error){
    const screen=await page.evaluate(()=>{
      const controls=['station-step-1','station-step-2','station-step-3','station-next','station-addresses','station-boxes','station-prices','carriers-title','rates-title'];
      return {step:document.body.dataset.counterStep,activeElement:document.activeElement?.id,
        controls:Object.fromEntries(controls.map(id=>{
          const node=document.getElementById(id);
          return [id,node?{current:node.getAttribute('aria-current'),visible:!!node.getClientRects().length}:null];
        }))};
    });
    return {passed:false,error:error.stack,checks,errors,external,financialWrites,screen};
  }
}
