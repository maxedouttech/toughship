async page=>{
  const checks=[],errors=[],outside=[],origin=new URL(page.url()).origin;
  const check=(value,message)=>{if(!value)throw Error(message);checks.push(message);};
  await page.context().route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===origin||['data:','blob:'].includes(url.protocol))return route.continue();
    outside.push(url.origin);
    return route.abort();
  });
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(12000);
  const control=id=>page.locator('#'+id);
  try{
    await page.setViewportSize({width:1366,height:768});
    await page.goto(origin);
    await control('staff-entry-person').selectOption({label:'Sample Counter Staff'});
    await control('staff-entry-pin').fill('246810');
    await control('staff-entry-submit').click();
    await control('staff-entry-dialog').waitFor({state:'hidden'});
    await control('station-register').click();
    await page.getByText('Add a service or one-time charge',{exact:true}).click();
    await control('register-service-name').fill('Sample service');
    await control('register-service-price').fill('7.97');
    await page.getByRole('button',{name:'Add charge',exact:true}).click();
    await control('register-square-start').waitFor({state:'visible'});
    check((await control('register-square-terminal').innerText()).includes('$7.97 to Front Terminal'),'The exact total and paired terminal are shown');
    check(await control('register-pay-cash').isVisible(),'Cash remains available when no card payment is pending');
    await page.route('**/square/start',async route=>{
      await route.fetch();
      await route.abort();
    },{times:1});
    await control('register-square-start').click();
    await control('register-square-status').filter({hasText:'Waiting for the customer'}).waitFor({state:'visible'});
    check(await control('register-square-check').isVisible(),'An interrupted start reply restores the saved Square attempt');
    check(!await control('register-pay-cash').isVisible(),'Cash is unavailable while waiting for Square');
    check(await control('register-search').evaluate(element=>element.closest('.register-add-column').inert),'The cart is locked against item changes while awaiting Square');

    await page.reload();
    await control('station-register').click();
    await control('register-square-status').filter({hasText:'Waiting for the customer'}).waitFor({state:'visible'});
    check(await control('register-square-check').isVisible(),'Reopening the register restores the original card request');
    await control('register-square-cancel').click();
    await page.getByText('Square confirmed the card request was canceled.',{exact:false}).waitFor({state:'visible'});
    check(await control('register-pay-cash').isEnabled(),'The original sale is payable after Square confirms cancellation');

    await control('register-square-start').click();
    await page.getByText('Square Terminal payment: $7.97',{exact:true}).waitFor({state:'visible'});
    check(await page.getByText('PAID',{exact:true}).isVisible(),'A verified Square payment opens a paid ShipSimple receipt');
    check(await page.getByText('Use the Square Dashboard to refund this card payment.',{exact:true}).isVisible(),'Card receipts direct refunds to Square');
    check(!await page.getByText('Return or refund items',{exact:true}).isVisible(),'The cash refund controls are unavailable for a Square sale');
    check(errors.length===0&&outside.length===0,'No uncaught errors or browser requests outside the fixture');
    return {passed:true,checks};
  }catch(error){return {passed:false,checks,error:error.message+' '+(await control('register-message').textContent({timeout:1000}).catch(()=>'')),errors,outside};}
}
