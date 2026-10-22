// Run only against the isolated shipping fixture on 4195. No carrier or physical printer is connected.
async page=>{
  const checks=[],errors=[],assert=(ok,label)=>{if(!ok)throw Error(label);checks.push(label);};
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:4195');await page.setViewportSize({width:1440,height:1080});
  assert(await page.locator('#help-button').isVisible(),'Quick guide is visible beside Store setup');
  assert((await page.locator('#novice-next-step').innerText()).includes('Check the shipment and take payment'),'Connected mode explains the next shipping steps');
  await page.locator('#help-button').click();
  assert((await page.locator('#help-dialog .guide-list').innerText()).includes('Check shipment before payment'),'Connected quick guide explains review before taking payment');
  await page.getByRole('button',{name:'Close quick guide',exact:true}).click();
  for(const[id,value]of Object.entries({destination:'10001',destinationCity:'New York',destinationState:'NY',destinationStreet:'40 Example Street',weightLb:'2',weightOz:'0',length:'12',width:'9',height:'6'}))await page.locator('#'+id).fill(value);
  await page.locator('#add-package-box').click();for(const[id,value]of Object.entries({weightLb:'5',weightOz:'0',length:'18',width:'12',height:'10'}))await page.locator('#box-2-'+id).fill(value);
  await page.locator('#package-form button[type=submit]').click();await page.locator('#rate-options article').filter({hasText:'USPS'}).getByRole('button').click();await page.locator('#auto-total').waitFor();
  assert(await page.evaluate(async()=>{const {getContext}=await import('/connected.mjs');return getContext().automatic&&getContext().selected.purchaseSupported===false;}),'Real USPS multi-box fixture quote uses carrier website completion');
  assert(await page.locator('#review-label').isHidden(),'Unsupported grouped purchase does not offer a direct purchase review');
  assert(await page.locator('#auto-manual-complete-button').isVisible(),'Website completion offers Save finished shipment as the visible next action');
  assert((await page.locator('#novice-next-step').innerText()).includes('carrier website'),'Next-step directions switch to the carrier website for grouped USPS');
  assert((await page.locator('.quiet-card p').innerText()).includes('selected carrier website'),'Sidebar directions match website purchase and printing');
  const websitePaymentNote=await page.locator('#auto-price-content .pos-note').innerText();assert(websitePaymentNote.includes('carrier website')&&!websitePaymentNote.includes('choose Check shipment before payment'),'Fallback payment note explains website completion without pointing to a hidden review button');
  await page.locator('#help-button').click();const guide=await page.locator('#help-dialog .guide-list').innerText();
  assert(guide.includes('Save finished shipment')&&guide.includes('selected carrier website'),'Quick guide explains the actual website finish action');
  assert(!guide.includes('Click Check shipment before payment'),'Website fallback guide does not point to a hidden direct-purchase button');
  await page.getByRole('button',{name:'Close quick guide',exact:true}).click();
  await page.locator('#mode-select').selectOption('manual');
  assert(await page.locator('#browser-helper-button').isVisible()&&await page.locator('#browser-helper-button').evaluate(button=>button.closest('.carriers-panel .section-heading')!==null),'Browser helper is located with the carrier quote controls in section 02');
  assert(await page.locator('#copy-package').isVisible(),'Copy package details remains available beside the helper');
  assert((await page.locator('.quiet-card p').innerText()).includes('selected carrier website'),'Existing-login mode explains that labels are bought on the carrier website');
  await page.locator('#service-ups').fill('Novice fixture Ground');await page.locator('#amount-ups').fill('30.00');await page.locator('#all-boxes-ups').check();await page.locator('#select-ups').click();
  assert(await page.locator('#manual-complete-button').isVisible(),'Save finished shipment stays visible outside folded extra actions');
  assert(await page.locator('#website-finish-steps').isVisible(),'Website checkout steps stay visible beside the selected customer price');
  assert(await page.locator('#price-content .counter-price-details').count()===1&&await page.locator('#price-content .counter-price-details').getAttribute('open')===null,'Detailed price calculation is available without crowding the main task');
  for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:1000});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Novice guide and quote actions fit '+width+' pixels');}
  await page.locator('#mode-select').selectOption('automatic');
  await page.evaluate(async()=>{const {api,refreshConnectedState}=await import('/connected.mjs');await api('/api/unlock',{pin:'824691'});for(const id of ['dhl','fedex','ups','usps'])await api('/api/carriers/'+id,{},'DELETE');await refreshConnectedState({invalidateQuotes:true});});
  assert(await page.evaluate(async()=>{const {getContext}=await import('/connected.mjs');const context=getContext();return context.state.carriers.every(carrier=>!carrier.configured)&&context.automatic===false;}),'Removing the last connection returns explicitly selected automatic mode to carrier websites');
  assert(await page.locator('.carriers-panel').isVisible()&&await page.locator('#automatic-results').isHidden(),'Staff can continue with existing logins after connections are removed');
  assert(await page.locator('#search-mode').isHidden()&&await page.locator('#website-method-note').isVisible(),'The single available pricing method is explained without a dead-end selector');
  assert((await page.locator('#novice-next-step').innerText()).includes('Enter carrier prices below'),'Next-step directions update after the final connection is removed');
  await page.getByRole('button',{name:'Find shipment',exact:true}).click();const find=page.locator('#operations-dialog');
  assert(await find.getByRole('button',{name:'Saved labels & receipts',exact:true}).evaluate(button=>button.classList.contains('primary-button')),'Find shipment gives saved labels and receipts a prominent primary action');
  assert((await find.locator('.ops-directions').innerText()).includes('search by Silver ticket number'),'Find instructions identify where to search finished shipments by ticket');
  await find.locator('#ops-query').fill('NO-MATCH-NOVICE-FIXTURE');await find.getByRole('button',{name:'Find records',exact:true}).click();await find.locator('.ops-empty').waitFor();
  assert((await find.locator('.ops-empty').innerText()).includes('Saved labels & receipts'),'An empty customer search points to saved label history instead of a dead end');
  await find.getByRole('button',{name:'Saved labels & receipts',exact:true}).click();await page.locator('#history-dialog').waitFor();
  assert(await find.isHidden()&&await page.locator('#history-ticket').isVisible(),'Saved labels action opens the existing Silver-ticket shipment history');await page.locator('#history-close').click();
  assert(!errors.length,'Novice guide transitions produce no browser script errors');
  await page.screenshot({path:'output/playwright/novice-guide-existing-logins.png',fullPage:true});
  return {passed:checks.length,checks,errors};
}
