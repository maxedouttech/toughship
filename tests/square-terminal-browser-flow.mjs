async page=>{
 const counterNav = page.context().counterNavigation;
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
    await counterNav.open(page,'register');
    await control('register-square-start').waitFor({state:'visible'});
    check(await control('register-square-start').isDisabled(),'The card option is visible on an empty sale and cannot send a payment');
    await page.getByText('Add a custom service or one-time price',{exact:true}).click();
    await control('register-service-name').fill('Sample service');
    await control('register-service-price').fill('7.97');
    await page.getByRole('button',{name:'Add charge',exact:true}).click();
    await control('register-square-start').waitFor({state:'visible'});
    check(await control('register-square-terminal').getByRole('heading',{name:'Card payment',exact:true}).isVisible()&&
      await control('register-square-start').isEnabled()&&
      await control('register-card-setup').count()===0,'A paired reader is ready in the visible Card payment section');
    check((await control('register-square-terminal').innerText()).includes('$7.97 to Front Terminal'),'The exact total and paired terminal are shown');
    check(await control('register-pay-cash').isVisible(),'Cash remains available when no card payment is pending');
    check(await page.getByText('Customer is paying by check',{exact:true}).isVisible(),'Check remains available when it is enabled for the store');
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
    await counterNav.open(page,'register');
    await control('register-square-status').filter({hasText:'Waiting for the customer'}).waitFor({state:'visible'});
    check(await control('register-square-check').isVisible(),'Reopening the register restores the original card request');
    await control('register-square-cancel').click();
    await page.getByText('Square confirmed the card request was canceled.',{exact:false}).waitFor({state:'visible'});
    check(await control('register-pay-cash').isEnabled(),'The original sale is payable after Square confirms cancellation');

    await control('register-square-start').click();
    await page.getByText('Square Terminal payment: $7.97',{exact:true}).waitFor({state:'visible'});
    check(await page.getByText('PAID',{exact:true}).isVisible(),'A verified Square payment opens a paid ShipSimple receipt');
    await page.evaluate(() => {
      window.receiptCopies = [];
      window.print = () => window.receiptCopies.push(document.getElementById('register-content').innerText);
    });
    await control('register-print-receipt').click();
    await control('register-print-receipt').click();
    const copies = await page.evaluate(() => window.receiptCopies);
    check(copies.length === 2 && copies[0] === copies[1] && copies[0].includes('Square Terminal payment: $7.97'),
      'Two prints of the same Square receipt show the original payment and amount');
    const cardReceipt=page.getByRole('link',{name:'Open Square card receipt',exact:true});
    check(await page.getByText('Card: Visa ending in 4242',{exact:true}).isVisible()&&
      await cardReceipt.getAttribute('href')==='https://squareup.com/receipt/preview/SampleCardReceipt'&&
      await cardReceipt.getAttribute('rel')==='noopener noreferrer','The saved receipt shows masked card details and the verified customer receipt link');
    await page.getByText('Return or refund items',{exact:true}).click();
    check(!await page.getByRole('button',{name:'Record cash refund',exact:true}).isVisible(),'A Square receipt offers a card refund, never a cash refund');
    await page.getByLabel(/Sample service — quantity to return/).fill('1');
    await control('register-refund-reason').fill('Test refund');
    await page.getByRole('button',{name:'Refund original card',exact:true}).click();
    await page.getByText('Card refund needs a check',{exact:true}).waitFor();
    check(await page.getByText('Square is still checking the $7.97 refund.',{exact:true}).isVisible(),'Pending card refund shows its original amount');
    await page.getByRole('button',{name:'Check card refund',exact:true}).click();
    await page.getByText('Card refund confirmed',{exact:true}).waitFor();
    check(await page.getByText('Square confirmed $7.97 to the original card.',{exact:true}).isVisible(),'The confirmed refund does not instruct staff to return cash');

    await page.getByRole('button',{name:'View updated receipt',exact:true}).click();
    await page.getByRole('button',{name:'New sale',exact:true}).click();
    await page.getByText('Add a custom service or one-time price',{exact:true}).click();
    await control('register-service-name').fill('Held sale test');
    await control('register-service-price').fill('7.97');
    await page.getByRole('button',{name:'Add charge',exact:true}).click();
    await control('register-square-start').click();
    await control('register-square-status').filter({hasText:'The payment needs a check'}).waitFor();
    check(!await control('register-pay-cash').isVisible(),'A timeout keeps the original sale held against a second payment');
    page.once('dialog',dialog=>dialog.accept());
    await control('register-square-leave-held').click();
    await page.getByText('Ready for the next customer',{exact:true}).waitFor();
    check(!await control('register-square-start').isVisible()&&
      await page.getByText('Check the original payment in Unfinished sales',{exact:true}).isVisible(),
      'Leaving a held sale opens a separate empty sale while reserving the card reader for the original payment');
    await page.getByRole('button',{name:'Unfinished sales',exact:true}).click();
    await page.locator('.register-draft-row').filter({hasText:'Held sale test'}).getByRole('button',{name:'Check card payment',exact:true}).click();
    await control('register-square-terminal').getByText('Owner review',{exact:true}).click();
    await control('register-square-recovery-payment').fill('FixturePayment3');
    await control('register-square-recover').click();
    await control('unlock-pin').fill('824691');
    await control('unlock-form').getByRole('button',{name:'Unlock settings',exact:true}).click();
    await page.getByText('Square Terminal payment: $7.97',{exact:true}).waitFor();
    check(await page.getByText('PAID',{exact:true}).isVisible(),'Owner verification reopens the exact original sale as paid');
    check(errors.length===0&&outside.length===0,'No uncaught errors or browser requests outside the fixture');
    return {passed:true,checks};
  }catch(error){return {passed:false,checks,error:error.message+' '+(await control('register-message').textContent({timeout:1000}).catch(()=>'')),errors,outside};}
}
