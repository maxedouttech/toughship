// Synthetic DHL DOM fulfilled entirely offline, plus synthetic extension popup messages.
async page=>{
  const checks=[],assert=(ok,label)=>{if(!ok)throw Error(label);checks.push(label);};
  await page.goto('http://127.0.0.1:4191/testing/dhl-import-fixture.html');await page.waitForFunction(()=>typeof window.readDhlPackageDetails==='function');
  assert(!!(await page.evaluate(()=>window.readDhlPackageDetails())).error,'DHL reader rejects a nonofficial origin before inspecting package values');
  const source=await page.evaluate(()=>window.readDhlPackageDetails.toString()),markup=await page.locator('#form-fixture').innerHTML();
  await page.route('https://mydhl.express.dhl/**',route=>route.request().resourceType()==='document'?route.fulfill({contentType:'text/html',body:'<!doctype html><html><body><h1>Package fixture</h1><p>PRIVATE CUSTOMER 100 Private Lane</p><div id="fixture">'+markup+'</div></body></html>'}):route.abort());
  await page.goto('https://mydhl.express.dhl/us/en/home.html?private=TOKEN#/shipment-type');await page.addScriptTag({content:'window.reader='+source});
  const result=await page.evaluate(()=>{
    const checks=[],assert=(ok,label)=>{if(!ok)throw Error(label);checks.push(label);},root=document.getElementById('fixture'),base=root.innerHTML,read=()=>window.reader(),reset=()=>{root.innerHTML=base;history.replaceState({},'','/us/en/home.html?private=TOKEN#/shipment-type');};
    let result=read();assert(result.packages.length===1&&result.packages[0].weightLb===2.5,'DHL preset packaging reads the visible own-row packed pounds');
    assert(JSON.stringify([result.packages[0].length,result.packages[0].width,result.packages[0].height])==='[10.08,5.55,5.47]','Preset packaging dimensions come from visible rowModel text, not hidden precision or private state');
    assert(result.pageUrl==='https://mydhl.express.dhl/us/en/home.html'&&!/PRIVATE|TOKEN|Private Lane|address|packagingName/.test(JSON.stringify(result)),'Box copy excludes addresses, packaging names, queries, fragments and page text');
    document.querySelector('input[name="quantity"]').value='3';result=read();assert(result.packages.length===3&&result.packages.every(box=>box.weightLb===2.5&&box.length===10.08),'Quantity expands identical full-weight boxes without dividing the packed weight');
    reset();const second=document.querySelector('[ewf-packaging-row]').cloneNode(true);second.querySelector('input[name="weight"]').value='8.25';second.querySelector('input[name="quantity"]').value='2';second.querySelector('[ewf-packaging-row-edit-dimensions]').innerHTML='<label>Length<input name="length" value="21"></label><label>Width<input name="width" value="12"></label><label>Height<input name="height" value="9"></label><span class="select-units">in</span>';root.append(second);result=read();assert(result.packages.length===3&&result.packages[0].weightLb===2.5&&result.packages[1].weightLb===8.25&&result.packages[2].length===21,'Multiple unequal DHL rows read their own dimensions, weight and quantity in visible order');
    second.querySelector('input[name="width"]').value='';assert(!!read().error&&read().packages.length===0,'An incomplete later row rejects the whole copy rather than silently importing the first box');
    for(const quantity of ['','0','21','1.5','-1']){reset();document.querySelector('input[name="quantity"]').value=quantity;assert(!!read().error,'Invalid quantity '+JSON.stringify(quantity)+' is rejected');}
    reset();document.querySelector('input[name="quantity"]').value='20';const overflow=document.querySelector('[ewf-packaging-row]').cloneNode(true);overflow.querySelector('input[name="quantity"]').value='1';root.append(overflow);assert(!!read().error,'Expanded quantities above twenty boxes are rejected');
    for(const weight of ['0','-2','NaN','10001','']){reset();document.querySelector('input[name="weight"]').value=weight;assert(!!read().error,'Invalid packed weight '+JSON.stringify(weight)+' is rejected');}
    reset();document.querySelector('[ewf-packaging-row-weight] .select-units').textContent='kg';document.querySelector('[ewf-packaging-row-edit-dimensions] .select-units').textContent='cm';assert(/lb.*in/.test(read().error),'Metric DHL units require staff to switch to pounds and inches before copying');
    reset();document.querySelector('[ewf-packaging-row-weight] .select-units').textContent='lb kg';assert(!!read().error,'Mixed weight units are rejected');
    reset();document.querySelector('[ewf-packaging-row-edit-dimensions] .select-units').remove();assert(!!read().error,'Missing dimensions unit is rejected');
    reset();document.querySelector('strong').textContent='0';assert(!!read().error,'Zero dimensions cannot be imported');
    reset();const conflicting=document.querySelector('strong').cloneNode(true);conflicting.textContent='11';document.querySelector('[ewf-packaging-row-edit-dimensions]').append(conflicting);assert(!!read().error,'Conflicting visible preset dimension text cannot be guessed');
    reset();const hidden=document.querySelector('[ewf-packaging-row]').cloneNode(true);hidden.hidden=true;hidden.querySelector('input[name="weight"]').value='999';root.append(hidden);const transparent=hidden.cloneNode(true);transparent.hidden=false;transparent.style.opacity='0';root.append(transparent);assert(read().packages.length===1&&read().packages[0].weightLb===2.5,'Hidden and transparent duplicate summary rows cannot add boxes');
    reset();document.querySelector('input[name="quantity"]').remove();assert(!!read().error,'Rows without an explicit quantity are not assumed to contain one box');
    reset();root.innerHTML='<p>2 packages, 2.5 lb, 10 × 8 × 6 in</p>';assert(/edit|Edit/.test(read().error),'Unstructured price summaries instruct staff to edit package details');
    reset();const password=document.createElement('input');password.type='password';root.append(password);assert(!!read().error,'Visible login controls block reading package values');
    reset();history.replaceState({},'','/us/en/checkout.html');assert(!!read().error,'Checkout and payment routes are never read');
    return checks;
  });checks.push(...result);await page.unroute('https://mydhl.express.dhl/**');
  await page.addInitScript(()=>{window.__dhlMessages=[];window.chrome={runtime:{sendMessage:async message=>{window.__dhlMessages.push(message);if(message.action==='package-status')return {ok:true,packageStatus:{carrier:'dhl',canImport:true}};if(message.action==='read-package')return {ok:true,message:'Two DHL boxes copied. Return to ShipSimple to check and use them.'};return {ok:false,message:'No prepared shipment. Enter box details or copy them from DHL.'};}}};});
  await page.goto('http://127.0.0.1:4191/popup.html');await page.setViewportSize({width:390,height:1000});await page.waitForFunction(()=>!document.getElementById('read-package').disabled);
  assert(await page.locator('#fill').isDisabled()&&!await page.locator('#read-package').isDisabled(),'DHL copy remains available when no ShipSimple shipment has been prepared');
  await page.locator('#read-package').click();assert((await page.locator('#package-import-status').innerText()).includes('Return to ShipSimple'),'Copy success clearly directs staff to review measurements in ShipSimple');
  assert(await page.evaluate(()=>window.__dhlMessages.at(-1).action==='read-package'),'Copy button sends its independent read-only package action');
  assert(await page.locator('#read').isDisabled(),'Copying boxes does not enable price reading without a prepared shipment');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'DHL copy button fits the normal extension popup width');
  await page.screenshot({path:'output/playwright/dhl-import-popup.png',fullPage:true});
  return {passed:checks.length,checks};
}
