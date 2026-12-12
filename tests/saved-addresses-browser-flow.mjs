async page=>{
  const origin=new URL(page.url()).origin;
  if(new URL(origin).hostname!=='127.0.0.1') throw Error('Use a disposable local register.');
  const checks=[],errors=[],outside=[];
  const check=(ok,label)=>{if(!ok) throw Error(label); checks.push(label);};
  const id=name=>page.locator('#'+name);
  const focused=field=>field.evaluate(node=>node===document.activeElement);
  const waitText=(field,text)=>page.waitForFunction(([name,part])=>
    document.getElementById(name).textContent.includes(part),[field,text]);
  const interrupt=route=>route.fulfill({status:503,json:{error:'Sample interruption',code:'QA_OFFLINE'}});
  const delay=async (url,reply)=>{
    let start,resume,finish;
    const entered=new Promise(done=>start=done),gate=new Promise(done=>resume=done);
    const done=new Promise(resolve=>finish=resolve);
    await page.route(url,async route=>{start();await gate;await reply(route);finish();},{times:1});
    return {entered,release:async()=>{resume();await done;}};
  };
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(5500);
  await page.context().route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===origin)return route.continue();
    outside.push(url.origin);
    return route.abort();
  });
  try{
    await page.setViewportSize({width:1366,height:880});
    await page.reload();
    await id('staff-entry-person').selectOption({label:'Sample Clerk'});
    await id('staff-entry-pin').fill('246810');
    await id('staff-entry-submit').click();
    await id('staff-entry-dialog').waitFor({state:'hidden'});
    const sender=id('fast-sender-search'),recipient=id('counter-customer-search');
    const sendOptions=id('fast-sender-results').getByRole('option');
    const receiveOptions=id('counter-customer-search-suggestions').getByRole('option');
    await page.locator('.people-sender .cs-address-lookup summary').click();
    await sender.fill('Robin');
    await sendOptions.nth(3).waitFor();
    check((await sendOptions.first().innerText()).includes('Sample Paper Shop') &&
      (await sendOptions.last().innerText()).includes('Unit 4'),'Sender choices show the business and unit alongside matching names.');
    await sender.press('ArrowUp');
    check(await focused(sender) && await sender.getAttribute('aria-activedescendant')===await sendOptions.last().getAttribute('id')
      && await sendOptions.last().getAttribute('aria-selected')==='true','Up starts on the last sender without moving the caret out of search.');
    await sender.press('ArrowDown');
    check(await sendOptions.first().getAttribute('aria-selected')==='true','Down wraps to the first match.');
    await page.screenshot({path:'output/playwright/saved-addresses-sender.png'});
    await sender.press('Enter');
    await waitText('fast-sender-status','filled in');
    check(await id('counter-sender-street').inputValue()==='150 Test Lane'
      && await id('counter-sender-street2').inputValue()==='Suite 12'
      && await id('counter-sender-city').inputValue()==='Modesto','Choosing a business contact keeps the comma-formatted city and suite.');
    check(await focused(id('counter-recipient-name')) && await sender.getAttribute('aria-expanded')==='false',
      'A complete sender advances to the recipient and retires the matches.');
    const profile='**/api/customer-accounts/contact-lookup?*';
    await page.route(profile,interrupt,{times:1});
    await sender.fill('Robin');
    await sendOptions.nth(2).waitFor();
    check((await id('fast-sender-status').innerText()).includes('unavailable') && await sendOptions.count()===3,
      'A missing source is announced without hiding local contacts.');
    await sender.press('Escape');
    check(await sender.inputValue()==='Robin' && await sendOptions.count()===0 && await focused(sender),
      'Escape keeps the sender query and clears the results.');
    await sender.press('Enter');
    await sendOptions.nth(3).waitFor();
    const delayed=await delay('**/api/customer-accounts/contact-lookup?id=*',interrupt);
    await sendOptions.first().click();
    await delayed.entered;
    await sender.fill('Robin West');
    await sendOptions.first().waitFor();
    await delayed.release();
    await page.waitForFunction(()=>!document.getElementById('fast-sender-search').hasAttribute('aria-busy'));
    check(await sendOptions.count()===1 && (await id('fast-sender-status').innerText()).includes('Choose'),
      'A delayed lookup error cannot replace a newer set of matches.');
    await sendOptions.first().click();
    await page.waitForFunction(()=>document.getElementById('counter-sender-name').value==='Robin West');
    check(await id('counter-sender-street2').inputValue()==='Unit 2','An explicit local sender choice includes its own apartment.');
    const saving=await delay('**/api/customer-accounts/customers',route=>route.continue());
    await id('fast-remember-sender').check();
    await saving.entered;
    await sender.fill('Robin');
    await sendOptions.first().waitFor();
    await sender.press('Escape');
    await saving.release();
    await waitText('fast-remember-status','saved for next time');
    check(await id('fast-remember-sender').isChecked(),'Looking up another name cannot strand a completed sender save in progress.');
    await id('counter-sender-name').fill('Current Sender');
    check(!await id('fast-remember-sender').isChecked() && !await id('fast-remember-status').textContent(),
      'Editing a sender clears the previous consent and saved message.');
    await sender.fill('Bryn');
    await sendOptions.first().click();
    await waitText('fast-sender-status','complete current');
    const profiles=()=>page.evaluate(async()=>{
      const {api}=await import('/connected.mjs');
      return (await api('/api/customer-accounts/contact-lookup?query=Bryn',undefined,'GET')).customers;
    });
    const [before]=await profiles();
    for(const [field,value] of Object.entries({zip:'95354',city:'Modesto',state:'CA',street:'218 Example Lane'})){
      await id('counter-sender-'+field).fill(value);
    }
    check((await page.locator('.fast-remember').innerText()).includes('update the saved return address for Bryn Sample'),
      'Adding a missing address clearly identifies the existing profile being updated.');
    await id('fast-remember-sender').check();
    await waitText('fast-remember-status','saved for next time');
    const after=await profiles();
    check(after.length===1 && after[0].id===before.id && after[0].revision===before.revision+1 &&
      after[0].company===before.company && after[0].email===before.email && after[0].address.includes('218 Example Lane'),
      'Filling a missing return address updates one profile and keeps its company and email.');
    await id('counter-sender-name').fill('Another Name');
    check(!(await page.locator('.fast-remember').innerText()).includes('update') && !await id('fast-remember-sender').isChecked(),
      'A new name detaches the previous update target and consent.');
    await page.locator('.people-recipient .cs-address-lookup summary').click();
    await recipient.fill('Robin');
    await receiveOptions.nth(2).waitFor();
    await recipient.press('ArrowUp');
    check(await receiveOptions.last().getAttribute('aria-selected')==='true','Up starts on the last recipient.');
    await recipient.fill('Robin Young');
    await recipient.press('Enter');
    await receiveOptions.first().waitFor();
    check(!await id('counter-recipient-name').inputValue() && !await recipient.getAttribute('aria-activedescendant'),
      'Changing a highlighted query and pressing Enter cannot apply the old match.');
    await recipient.press('ArrowDown');
    await recipient.press('Enter');
    await page.waitForFunction(()=>document.getElementById('counter-recipient-name').value==='Robin Young');
    check(await id('counter-recipient-name').inputValue()==='Robin Young' &&
      await id('destinationStreet2').inputValue()==='Unit 3','A deliberate recipient selection fills the correct unit.');
    await recipient.fill('Alex Sample');
    await receiveOptions.first().waitFor();
    await page.route('**/api/counter/contacts/*',async route=>{
      const resp=await route.fetch(),data=await resp.json();
      data.contact.active=false;
      await route.fulfill({response:resp,json:data});
    },{times:1});
    await receiveOptions.first().click();
    await waitText('customer-search-status','no longer available');
    check(await id('counter-recipient-name').inputValue()==='Robin Young' &&
      await id('destinationStreet2').inputValue()==='Unit 3' && await focused(recipient),
      'Withdrawn consent between search and selection keeps the current recipient intact.');
    await recipient.press('Enter');
    await receiveOptions.first().click();
    await id('destinationStreet2-review').waitFor();
    check(await id('counter-recipient-name').inputValue()==='Alex Sample' &&
      await id('destinationStreet2').inputValue()==='' && await focused(id('destinationStreet2-review-keep')),
      'Another recipient at the same building cannot silently inherit the previous unit.');
    check(await id('destinationStreet2-review').evaluate(panel=>{
      const parent=panel.closest('.fast-delivery-street'),rect=panel.getBoundingClientRect();
      return rect.width>=parent.clientWidth-2 && [...panel.querySelectorAll('button')].every(button=>{
        const box=button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));
      });
    }),'Both unit choices are visible across the address card without a toast covering either one.');
    await page.screenshot({path:'output/playwright/saved-addresses-unit.png'});
    await id('destinationStreet2-review-clear').click();
    // Street autocomplete and saved recipients share the same endpoint.
    const suggestions='**/api/counter/suggest';
    let interruptions=0;
    const interruptRecipient=route=>{
      const body=route.request().postDataJSON();
      if(body.query!=='Robin'||body.addressOnly||body.source)return route.fallback();
      interruptions++;
      return interrupt(route);
    };
    await page.route(suggestions,interruptRecipient);
    await recipient.fill('Robin');
    await waitText('customer-search-status','retry');
    await page.unroute(suggestions,interruptRecipient);
    check(interruptions===1 && await receiveOptions.count()===0,
      'A failed recipient query shows the retry prompt without leaving selectable matches.');
    await recipient.press('Enter');
    await receiveOptions.nth(2).waitFor();
    check(await recipient.inputValue()==='Robin','Enter retries a failed saved recipient search without retyping.');
    await recipient.press('Escape');
    await sender.fill('Robin');
    await sendOptions.first().waitFor();
    await page.evaluate(()=>document.dispatchEvent(new CustomEvent('shipsimple:shipment-draft-replacing')));
    check(!await sender.inputValue() && !await recipient.inputValue() && await sendOptions.count()===0
      && !await id('fast-sender-status').textContent(),'Replacing the shipment removes prior sender and recipient search details.');
    await page.setViewportSize({width:390,height:720});
    await id('fast-paste-recipient').click();
    await id('fa-text').fill('Kelly Sample\n14 Tenth Street\nUnit 44\nModesto, CA 95354');
    await id('fa-read').click();
    check(await focused(page.locator('#fa-review h3')) && await id('counter-recipient-name').inputValue()==='Alex Sample',
      'Reading a paste moves focus into review and leaves the shipping form alone.');
    await page.keyboard.press('Tab');
    check(await focused(id('fa-name')) && await id('fast-address-dialog').evaluate(n=>n.scrollWidth<=n.clientWidth+1),
      'Tab reaches the first review field on a narrow display without horizontal scrolling.');
    await id('fa-city').fill('');
    await id('fa-use').click();
    check(await focused(id('fa-error')) && await id('counter-recipient-name').inputValue()==='Alex Sample',
      'An incomplete review focuses the explanation and keeps the current shipment.');
    await id('fa-city').fill('Modesto');
    await id('fa-use').click();
    await id('fast-address-dialog').waitFor({state:'hidden'});
    check(await id('counter-recipient-name').inputValue()==='Kelly Sample' &&
      await id('destinationStreet2').inputValue()==='Unit 44','The reviewed address and its unit are applied together.');
    check(!outside.length && !errors.length,'Search stays local and the page reports no errors.');
    return {passed:true,checks};
  }catch(error){
    return {passed:false,error:error.stack,checks,errors,outside,screen:await page.evaluate(()=>({
      active:document.activeElement?.id,sender:document.getElementById('fast-sender-status')?.textContent,
      recipient:document.getElementById('customer-search-status')?.textContent,
      saving:document.getElementById('fast-remember-status')?.textContent,
    }))};
  }
}
