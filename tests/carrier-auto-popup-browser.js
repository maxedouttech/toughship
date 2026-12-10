async page=>{
  const checks=[],errors=[],assert=(ok,label)=>{if(!ok)throw Error(label);checks.push(label);};
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    const params=new URL(location.href).searchParams,carrier=params.get('testCarrier')||'fedex';
    window.__popupMessages=[];window.__auto=params.get('all')==='yes';window.__prices=window.__auto;
    window.__connected=window.__auto?['dhl','fedex','ups','usps']:[carrier==='dhl'?'fedex':'dhl'];
    window.chrome={runtime:{sendMessage:async message=>{
      window.__popupMessages.push(message);
      if(message.action==='package-status')return {ok:true,packageStatus:{carrier,canImport:false,canAuto:true}};
      if(message.action==='auto-start'){
        if(!message.includeRates&&window.__connected.some(other=>other!==carrier))return {ok:false,message:'Keep automatic prices on to compare carriers together. Turn off the other carrier connections before copying box measurements only.'};
        window.__auto=true;window.__prices=message.includeRates===true;if(!window.__connected.includes(carrier))window.__connected.push(carrier);
      }
      if(message.action==='auto-stop'){window.__auto=false;window.__prices=false;window.__connected=window.__connected.filter(other=>other!==carrier);}
      if(message.action.startsWith('auto-'))return {ok:true,autoStatus:{enabled:window.__auto,includeRates:window.__prices,connectedCarriers:window.__connected}};
      return {ok:false,message:'Prepare this shipment in ShipSimple.'};
    }}};
  });
  for(const [carrier,name]of Object.entries({dhl:'DHL Express',fedex:'FedEx',ups:'UPS',usps:'USPS'})){
    await page.goto('http://127.0.0.1:4191/popup.html?testCarrier='+carrier);await page.waitForFunction(()=>!document.getElementById('auto-prices').disabled);
    assert(await page.locator('#auto-prices').isHidden(),carrier+' legacy price capture stays out of the main workflow');
    await page.locator('#legacy-summary').click();
    assert((await page.locator('#package-import-heading').textContent()).includes(name),carrier+' popup names its actual carrier');
    assert((await page.locator('#auto-prices-label').textContent())==='Include visible '+name+' prices'&&(await page.locator('#auto-price-help').textContent()).includes('saved markup'),carrier+' price opt-in leaves markup to store settings');
    if(carrier==='ups'||carrier==='usps')assert((await page.locator('#auto-price-help').textContent()).includes('still needs a store check'),carrier+' honestly identifies pending signed-in-screen acceptance');
    assert(await page.locator('#read-package').isHidden(),carrier+' fixture hides unsupported manual package import');
    assert(!await page.locator('#auto-prices').isChecked(),carrier+' automatic prices start off');
    assert((await page.locator('#auto-connected').textContent()).includes('(1 of 4)'),carrier+' popup lists another connection without blocking this carrier');
    assert(await page.locator('#enter-once-carrier').inputValue()===carrier,carrier+' optional access selector initially targets this carrier');
    await page.locator('#auto-prices').check();
    assert(await page.locator('#auto-fill').isChecked()&&await page.evaluate(()=>window.__popupMessages.at(-1).includeRates===true),carrier+' price opt-in connects the current tab');
    assert((await page.locator('#auto-fill-status').textContent()).includes(name),carrier+' running status names the actual carrier');
    assert((await page.locator('#auto-connected').textContent()).includes('(2 of 4)'),carrier+' current connection joins the already connected carrier');
    await page.locator('#auto-prices').click();
    await page.waitForFunction(()=>document.getElementById('auto-prices').checked);
    assert(await page.locator('#auto-fill').isChecked()&&await page.locator('#auto-prices').isChecked(),carrier+' refused box-only downgrade restores the confirmed active switches');
    assert((await page.locator('#auto-fill-status').textContent()).includes('other carrier connections'),carrier+' downgrade message explains how to continue');
    assert((await page.locator('#auto-connected').textContent()).includes('(2 of 4)'),carrier+' refused downgrade retains both connections');
    await page.locator('#auto-fill').uncheck();
    assert(!await page.locator('#auto-prices').isChecked()&&await page.evaluate(()=>window.__popupMessages.at(-1).action==='auto-stop'),carrier+' stop turns both current-tab switches off');
    assert((await page.locator('#auto-connected').textContent()).includes('(1 of 4)'),carrier+' stopping current tab leaves the other carrier connected');
  }
  await page.goto('http://127.0.0.1:4191/popup.html?testCarrier=usps&all=yes');await page.waitForFunction(()=>!document.getElementById('auto-prices').disabled);
  assert((await page.locator('#legacy-summary').innerText()).includes('Manage active USPS connection'),'An existing connection is identified before opening optional controls');
  await page.locator('#legacy-summary').click();
  assert((await page.locator('#auto-connected').textContent())==='Connected for prices: DHL Express, FedEx, UPS, USPS (4 of 4).','Reopening the helper lists all four active price connections');
  assert(await page.locator('#auto-prices').isChecked()&&(await page.locator('#auto-fill-status').textContent()).includes('every box match'),'Reopened price connection explains common shipment validation');
  await page.setViewportSize({width:390,height:1100});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Four-carrier consent text fits a normal extension popup');
  await page.screenshot({path:'output/playwright/parallel-carrier-popup.png',fullPage:true});
  assert(errors.length===0,'Parallel carrier popup has no browser exceptions');
  return {passed:checks.length,checks};
}
