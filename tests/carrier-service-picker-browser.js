// Isolated, in-memory fixture on 4195. No carrier requests or physical printing.
async page=>{
  const checks=[],errors=[],assert=(ok,label)=>{if(!ok)throw Error(label);checks.push(label);};
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:4195');
  await page.locator('#mode-select').selectOption('manual');
  await page.evaluate(async()=>{const{initServicePickers}=await import('/carrier-service-picker.mjs');initServicePickers();});
  for(const carrier of ['dhl','fedex','ups','usps']){
    assert(await page.locator('#service-choice-'+carrier).isVisible(),carrier+' has a visible service dropdown before package completion');
    assert(await page.locator('#service-'+carrier).isHidden(),carrier+' hides the extra typing field until needed');
    assert(await page.locator('#service-choice-'+carrier).inputValue()==='',carrier+' never chooses a service for staff');
  }
  await page.locator('#service-choice-ups').selectOption('UPS Ground');
  assert(await page.locator('#service-ups').inputValue()==='UPS Ground','Selecting a preset updates the original quote input');
  assert(await page.locator('#amount-ups').inputValue()===''&&await page.locator('#select-ups').isDisabled(),'Choosing a name never creates a price or bypasses package details');
  for(const[id,value]of Object.entries({destination:'10001',destinationCity:'New York',destinationState:'NY',destinationStreet:'10 Example Street',weightLb:'2',weightOz:'0',length:'12',width:'9',height:'6'}))await page.locator('#'+id).fill(value);
  assert(await page.locator('#service-choice-ups').inputValue()==='','Package edits clear the old preset together with the old quote');
  await page.locator('#service-choice-ups').selectOption('UPS Ground');await page.locator('#amount-ups').fill('10.00');await page.locator('#select-ups').click();
  assert(await page.locator('#total-price').innerText()==='$12.00','A preset and fresh manual price retain the exact 20 percent markup');
  await page.locator('#service-choice-ups').selectOption('__other__');
  assert(await page.locator('#service-ups').isVisible()&&await page.locator('#service-ups').inputValue()===''&&await page.locator('#price-content').isHidden(),'Other reveals an empty typing field and invalidates the earlier selection');
  await page.locator('#service-ups').fill('UPS Ground special website name');await page.locator('#select-ups').click();
  assert(await page.locator('#selected-service').innerText()==='UPS Ground special website name','An unlisted service name is preserved exactly');
  await page.evaluate(async()=>{const app=await import('/app.mjs');app.importHelperQuote({carrier:'fedex',serviceName:'Ground',baseAmount:'18.00',pricingBasis:'account',packageFingerprint:app.getPackageSnapshot().fingerprint});});
  assert(await page.locator('#service-choice-fedex').inputValue()==='FedEx Ground'&&await page.locator('#service-fedex').inputValue()==='Ground','Known helper names select a shortcut without rewriting the imported name');
  await page.evaluate(async()=>{const app=await import('/app.mjs');app.importHelperQuote({carrier:'fedex',serviceName:'Custom helper service',baseAmount:'19.00',pricingBasis:'retail',packageFingerprint:app.getPackageSnapshot().fingerprint});});
  assert(await page.locator('#service-choice-fedex').inputValue()==='__other__'&&await page.locator('#service-fedex').isVisible()&&await page.locator('#service-fedex').inputValue()==='Custom helper service','Unknown helper service is visible without being dropped or guessed');
  await page.locator('#country').selectOption('CA');
  assert(await page.locator('#service-choice-ups').inputValue()===''&&await page.locator('#amount-ups').inputValue()==='','Changing country removes the previous name and price');
  assert(await page.locator('#service-choice-ups option[value="UPS Ground"]').count()===0&&await page.locator('#service-choice-usps option[value="Priority Mail"]').count()===0,'International lists do not retain U.S. service presets');
  assert(await page.locator('#service-choice-fedex option[value="FedEx International Ground"]').count()===1&&await page.locator('#service-choice-ups option[value="UPS Standard"]').count()===1,'Canada lists the relevant ground service names');
  assert(await page.locator('#service-choice-dhl option[value="DHL Express Worldwide"]').count()===1&&await page.locator('#service-choice-usps option[value="First-Class Package International Service"]').count()===1,'DHL and USPS have international presets');
  await page.locator('#country').selectOption('GB');
  assert(await page.locator('#service-choice-fedex option[value="FedEx International Ground"]').count()===0&&await page.locator('#service-choice-ups option[value="UPS Standard"]').count()===0,'Country-limited ground shortcuts are removed for other destinations');
  await page.locator('#country').selectOption('MX');assert(await page.locator('#service-choice-ups option[value="UPS Standard"]').count()===1,'Mexico keeps the UPS Standard shortcut');
  await page.locator('#country').selectOption('US');await page.locator('#service-choice-usps').selectOption('Media Mail');
  assert((await page.locator('#service-hint-usps').innerText()).includes('eligible books'),'Media Mail explains its contents restriction at selection');
  await page.locator('#service-choice-usps').selectOption('__other__');await page.locator('#service-usps').fill('<img src=x onerror=alert(1)>');
  assert(await page.locator('.service-picker img').count()===0,'Typed names remain plain input text');
  await page.locator('#new-package').click();await page.locator('#confirm-reset').click();
  assert(await page.locator('#service-choice-usps').inputValue()===''&&await page.locator('#service-usps').isHidden(),'New shipment returns the picker to its clear default');
  for(const width of [320,390,768,1440,1920]){
    await page.setViewportSize({width,height:1000});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Service controls fit '+width+'px without horizontal overflow');
  }
  await page.setViewportSize({width:1920,height:1080});await page.locator('#carrier-cards').screenshot({path:'output/playwright/carrier-services-desktop.png'});
  assert(!errors.length,'Service picker interactions create no browser errors');
  return {passed:checks.length,checks};
}
