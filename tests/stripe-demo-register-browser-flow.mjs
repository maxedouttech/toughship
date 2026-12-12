async page=>{
 const counterNav = page.context().counterNavigation;
  const origin=new URL(page.url()).origin,checks=[],errors=[],outside=[];
  const control=id=>page.locator('#'+id);
  const check=(passed,message)=>{if(!passed)throw Error(message);checks.push(message);};
  await page.context().route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===origin||['data:','blob:'].includes(url.protocol))return route.continue();
    outside.push(url.origin);
    return route.abort();
  });
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(9000);
  await page.setViewportSize({width:1366,height:768});
  await page.goto(origin);
  await control('staff-entry-person').selectOption({label:'Demo Cashier'});
  await control('staff-entry-pin').fill('246810');
  await control('staff-entry-submit').click();
  await control('staff-entry-dialog').waitFor({state:'hidden'});
  await counterNav.open(page,'register');
  const card=control('register-card-payment');
  await card.getByRole('heading',{name:'Card payment',exact:true}).waitFor();
  check(await page.getByRole('button',{name:'Open Stripe test setup',exact:true}).isVisible(),'Demo checkout shows the Stripe test setup action');
  await control('register-dialog').locator('details').filter({has:control('register-service-name')}).locator('summary').click();
  await control('register-service-name').fill('Demo print charge');
  await control('register-service-price').fill('7.97');
  await page.getByRole('button',{name:'Add charge',exact:true}).click();
  await control('register-pay-cash').waitFor();
  const cart=control('register-dialog');
  const saleTotal=cart.locator('.register-session-total');
  check((await saleTotal.innerText()).includes('$7.97'),'The demo has an unfinished sale');
  await cart.getByText('Cash + Card calculator (estimate only)', {exact:true}).click();
  await control('register-card-calculator-cash').fill('2.00');
  check((await cart.locator('.register-split-helper').innerText()).includes(
    '$5.97 would remain. No cash has been recorded. Pay by card uses the full $7.97.'
  ) && !(await control('register-cash-received').inputValue()),
  'With no reader connected, the calculator only estimates a balance.');
  check(await cart.getByText('Customer is paying by check',{exact:true}).isVisible()&&
    await cart.getByRole('button',{name:/^Pay (?:by card|with Square|with Stripe)$/}).count()===0,
    'Cash and Check stay available, and the demo has no live card charge action');
  await control('register-card-setup').click();
  await control('unlock-pin').waitFor();
  check(await control('stripe-terminal-test').isHidden(),'Stripe test setup waits for the owner PIN');
  await control('unlock-pin').fill('824691');
  await page.getByRole('button',{name:'Unlock settings',exact:true}).click();
  await control('stripe-terminal-test').waitFor();
  check(await control('stripe-terminal-connect-button').isHidden(),'Stripe settings remain test-only after owner sign-in');
  await control('stripe-terminal-test').click();
  await control('stripe-terminal-token').waitFor();
  check((await control('stripe-terminal-connect-title').innerText()).toLowerCase().includes('test'),'Try a test payment opens the sandbox key form');
  await control('stripe-terminal-back').click();
  await control('manager-close').click();
  await control('dc-close').waitFor();
  check(await control('dc-close').innerText()==='Back to register','Equipment returns to the original register');
  await control('dc-close').click();
  check(await cart.getByText('Demo print charge',{exact:true}).isVisible()&&
    (await saleTotal.innerText()).includes('$7.97')&&await control('register-pay-cash').isEnabled(),
    'Returning preserves the original cart and sale total');
  check(errors.length===0&&outside.length===0,'No browser errors or traffic outside the fixture');
  return {checks};
}
