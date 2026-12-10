// Synthetic DOM and popup only. No carrier requests, real payment, label purchase or printer.
async page=>{
  const checks=[],assert=(value,label)=>{if(!value)throw Error(label);checks.push(label);};
  await page.goto('http://127.0.0.1:4191/testing/guided-fixture.html');await page.waitForFunction(()=>typeof window.fillWebsiteAddressFields==='function');
  const result=await page.evaluate(()=>{
    const checks=[],assert=(value,label)=>{if(!value)throw Error(label);checks.push(label);};
    assert(window.checkWebsiteFillPage().ok,'Shipping form preflight allows a safe pre-purchase form');
    let boxes=window.fillQuoteFields({...window.shipment,customReturnAddress:true},{scope:'shipment'});assert(boxes.complete,'Guided grouped fill retains exact numbered box preflight');
    assert(document.getElementById('weight-1').value==='2'&&document.getElementById('weight-2').value==='7.5','Unequal box weights never reuse the first box');
    const addresses=window.fillWebsiteAddressFields(window.shipment);assert(addresses.filled.includes('recipient:name')&&addresses.filled.includes('recipient:phone'),'Recipient full contact fields are supported');
    assert(document.getElementById('recipientName').value==='Recipient Person'&&document.getElementById('recipientEmail').value==='receiver@example.test','Recipient identity and contact remain separate');
    assert(document.getElementById('storeStreet').value==='100 Store Lane'&&document.getElementById('storeZip').value==='95324','Explicit physical origin uses only protected store details');
    assert(document.getElementById('returnName').value==='Customer Sender'&&document.getElementById('returnStreet').value==='200 Return Lane'&&document.getElementById('returnPostal').value==='95350','Separate return section uses customer sender details');
    const unit=document.createElement('label');unit.innerHTML='Street address 2<input id="recipientStreet2" value="OLD APARTMENT">';document.querySelector('fieldset').append(unit);window.fillWebsiteAddressFields(window.shipment);assert(document.getElementById('recipientStreet2').value==='','A previous carrier apartment is cleared when the complete new address has no unit');
    assert(document.getElementById('ambiguousSenderName').value==='untouched'&&document.getElementById('ambiguousSenderStreet').value==='untouched','Bare sender fields are never guessed');
    assert(window.submissions===0,'Guided fill never submits the carrier form');
    window.resetFixture();const cloned=document.querySelector('input#recipientName').parentElement.cloneNode(true);document.querySelector('fieldset').append(cloned);window.fillWebsiteAddressFields(window.shipment);assert([...document.querySelectorAll('#recipientName')].every(el=>el.value===''),'Repeated full-name fields remain manual rather than picking a field');
    window.resetFixture();const label=document.createElement('label');label.innerHTML='Card number<input id="payment-card" autocomplete="cc-number" value="untouched">';document.querySelector('form').append(label);assert(!!window.checkWebsiteFillPage().error&&document.getElementById('weight-1').value==='999','Visible card fields block guided filling before any box changes');
    window.resetFixture();const password=document.createElement('input');password.type='password';document.querySelector('form').append(password);assert(!!window.checkWebsiteFillPage().error&&!!window.fillWebsiteAddressFields(window.shipment).error,'Visible sign-in fields block address filling');
    password.hidden=true;assert(window.checkWebsiteFillPage().ok,'Hidden login templates cannot block a visible shipping form');
    return checks;
  });checks.push(...result);
  const readerSource=await page.evaluate(()=>window.readPurchasedConfirmation.toString());
  // Fulfill the exact official URL entirely in memory. No carrier network is reached.
  await page.route('https://www.ups.com/**',async route=>{if(route.request().resourceType()!=='document')return route.abort();await route.fulfill({contentType:'text/html',body:'<!doctype html><html><body><h1>Shipment confirmation</h1><p>Customer PRIVATE PERSON at 45 Private Lane</p><section><h2>Box 1</h2><p>Tracking number: 1Z999AA10123456784</p></section><section><h2>Box 2</h2><p>Tracking number: 1Z999AA10123456785</p></section><p>Shipment total USD 30.00</p><section hidden><h2>Box 3</h2><p>Tracking number: 1Z999AA10123456786</p></section><div style="opacity:0"><p>Tracking number: 1Z999AA10123456787</p></div></body></html>'});});
  await page.goto('https://www.ups.com/confirmation?token=PRIVATE');await page.addScriptTag({content:'window.fixtureReader='+readerSource});
  const confirmation=await page.evaluate(()=>window.fixtureReader({carrier:'ups',packageCount:2,target:{scope:'shipment'}}));
  assert(JSON.stringify(confirmation.trackingNumbers)==='["1Z999AA10123456784","1Z999AA10123456785"]','Real visible-DOM confirmation extraction maps both numbered boxes and ignores hidden clones');
  assert(confirmation.totalUSD==='30.00'&&confirmation.pageUrl==='https://www.ups.com/confirmation','Visible-DOM extraction retains only a single labeled USD total and sanitized official path');
  assert(!/PRIVATE|Private Lane|<section|token=/.test(JSON.stringify(confirmation)),'Visible-DOM confirmation capture excludes customer identity, address, HTML and query tokens');
  await page.evaluate(()=>{const input=document.createElement('input');input.type='password';document.body.append(input);});assert(!!(await page.evaluate(()=>window.fixtureReader({carrier:'ups',packageCount:2}))).error,'Visible sign-in blocks purchase-confirmation extraction');
  await page.unroute('https://www.ups.com/**');
  // Existing popup fixture uses no local API; all runtime replies are synthetic.
  await page.addInitScript(()=>{window.__guidedMessages=[];window.__paid=true;window.chrome={runtime:{sendMessage:async message=>{
    window.__guidedMessages.push(message);
    if(message.action==='website-status')return window.__paid?{ok:true,status:{carrier:'usps',packageCount:2,phase:'ready_to_buy',targets:[{scope:'box',packageSequenceNumber:2}],activeTarget:window.__paired?{scope:'box',packageSequenceNumber:2}:null}}:{ok:false,message:'Confirm customer payment before Buy & print.'};
    if(message.action==='website-fill'){window.__paired=true;return {ok:true,message:'Paid Box 2 filled; nothing submitted.'};}
    if(message.action==='website-read')return {ok:true,message:'Tracking candidates sent. Return to ShipSimple to check and record Box 2.'};
    return {ok:false,message:'Prepare quotes in ShipSimple.'};
  }}};});
  await page.goto('http://127.0.0.1:4191/popup.html');await page.setViewportSize({width:390,height:1000});await page.waitForFunction(()=>!document.getElementById('mode-website').disabled);
  await page.locator('#mode-website').click();await page.waitForFunction(()=>!document.getElementById('fill').disabled);
  assert((await page.locator('#prepared').innerText()).includes('Customer payment recorded'),'Paid mode plainly identifies the customer payment requirement');
  assert(await page.locator('#target option').count()===1&&(await page.locator('#target option').innerText()).includes('Box 2'),'Already purchased Box 1 is absent and remaining Box 2 is explicit');
  assert((await page.locator('#fill').innerText()).includes('Box 2')&&await page.locator('#read').isDisabled(),'Paid mode requires filling the exact remaining box before reading tracking');
  await page.locator('#fill').click();await page.locator('#read').click();
  assert(await page.evaluate(()=>window.__guidedMessages.slice(-2).every(message=>message.scope==='box'&&message.packageSequenceNumber===2)&&window.__guidedMessages.at(-1).action==='website-read'),'Paid fill and confirmation capture retain the chosen box sequence');
  await page.locator('#print-guide').click();assert((await page.locator('#print-help').innerText()).includes('Zebra ZD421')&&(await page.locator('#print-help').innerText()).includes('Do not crop, shrink or stretch'),'Zebra instructions specify Windows driver, supported size and no label distortion');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Guided popup fits extension width without horizontal scrolling');
  await page.screenshot({path:'output/playwright/guided-helper-popup.png',fullPage:true});
  await page.evaluate(()=>window.__paid=false);await page.locator('#refresh').click();assert(await page.locator('#fill').isDisabled()&&await page.locator('#read').isDisabled()&&(await page.locator('#status').innerText()).includes('customer payment'),'Missing payment disables every guided carrier action');
  return {passed:checks.length,checks};
}
