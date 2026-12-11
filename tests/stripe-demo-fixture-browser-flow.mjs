async page=>{
 const counterNav = page.context().counterNavigation;
  const origin=new URL(page.url()).origin,checks=[],errors=[],outside=[];
  const control=id=>page.locator('#'+id);
  const button=name=>control('register-dialog').getByRole('button',{name,exact:true});
  const text=value=>control('register-dialog').getByText(value,{exact:true});
  const settled=()=>page.waitForFunction(()=>document.getElementById('register-dialog')?.getAttribute('aria-busy')!=='true');
  const check=(passed,message)=>{if(!passed)throw Error(message);checks.push(message);};
  await page.context().route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===origin||['data:','blob:'].includes(url.protocol))return route.continue();
    outside.push(url.origin);
    return route.abort();
  });
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(12000);
  await page.setViewportSize({width:1366,height:768});
  await page.goto(origin);
  await control('staff-entry-person').selectOption({label:'Demo Cashier'});
  await control('staff-entry-pin').fill('246810');
  await control('staff-entry-submit').click();
  await control('staff-entry-dialog').waitFor({state:'hidden'});
  await counterNav.open(page,'register');
  async function addCharge(name,total){
    await text('Add a custom service or one-time price').click();
    await control('register-service-name').fill(name);
    await control('register-service-price').fill(total);
    await button('Add charge').click();
  }
  await addCharge('Demo reconnect exercise','7.77');
  const simulate=button('Simulate card payment');
  await simulate.waitFor();
  check(await simulate.isVisible(),'Checkout labels the reader action as a simulation');
  await text('Cash + Card calculator (estimate only)').click();
  await control('register-card-calculator-cash').fill('2.00');
  check((await control('register-dialog').locator('.register-split-helper').innerText()).includes(
    '$5.77 would remain. No cash has been recorded. Pay by card uses the full $7.77.'
  ) && !(await control('register-cash-received').inputValue()),
  'The estimate leaves cash blank and explains the full amount sent to the simulated reader.');
  await simulate.click();
  await settled();
  await control('register-stripe-check').waitFor();
  check(!await control('register-pay-cash').isVisible(),'The lost reply keeps the original demo card payment on hold');
  await control('register-stripe-check').click();
  await text('Stripe Terminal payment: $7.77').waitFor();
  check(await text('PAID').isVisible(),'Checking the original payment produces one paid receipt');
  const details=control('register-dialog').locator('.card-receipt-fields');
  check((await details.innerText()).includes('Visa ending in 4242')&&(await details.innerText()).includes('A0000000031010'),
    'The receipt shows only masked card and safe chip details');
  check(await control('register-dialog').getByRole('link',{name:'Open Stripe card receipt',exact:true}).count()===0,
    'The simulated receipt stays local without a Stripe receipt link');
  await text('Return or refund items').click();
  await control('register-dialog').getByLabel(/Demo reconnect exercise — quantity to return/).fill('1');
  await control('register-refund-reason').fill('Demo return');
  await button('Refund original card').click();
  await text('Card refund confirmed').waitFor();
  check(await text('Stripe confirmed $7.77 to the original card.').isVisible(),'The demo refunds the original card and shows the confirmed amount');
  await button('View updated receipt').click();
  await text('Refunds already recorded').waitFor();
  await page.evaluate(() => {
    window.receiptCopies = [];
    window.print = () => window.receiptCopies.push(document.getElementById('register-content').innerText);
  });
  await control('register-print-receipt').click();
  await control('register-print-receipt').click();
  const copies = await page.evaluate(() => window.receiptCopies);
  check(copies.length === 2 && copies[0] === copies[1] && copies[0].includes('Stripe Terminal payment: $7.77') &&
    copies[0].includes('Demo return'), 'Two prints of a refunded Stripe receipt preserve the original payment and refund');
  await button('New sale').click();
  await addCharge('Demo waiting reader','7.78');
  await control('register-stripe-start').click();
  await text('Waiting for the customer').waitFor();
  await settled();
  await control('register-stripe-cancel').click();
  await text('Stripe confirmed the card request was canceled. Choose a payment method when ready.').waitFor();
  check(await control('register-pay-cash').isEnabled(),'Confirmed reader cancellation returns to the same payable cart');
  check(errors.length===0&&outside.length===0,'No browser errors or traffic outside the fixture');
  return {checks};
}
