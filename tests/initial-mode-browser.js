// Fresh isolated 4187 fixture only. Uses fake sandbox credentials; no carrier calls or printing.
async page=>{
  const checks=[],assert=(ok,message)=>{if(!ok)throw Error(message);checks.push(message);};
  await page.goto('http://127.0.0.1:4187');await page.setViewportSize({width:1440,height:1080});
  assert(await page.locator('#mode-select').inputValue()==='manual'&&await page.locator('.carriers-panel').isVisible()&&await page.locator('#automatic-results').isHidden(),'A fresh counter with no API connections starts on the carrier website workflow');
  await page.locator('#settings-button').click();for(const[id,value]of Object.entries({'store-name':'QA Mode Fixture','store-street':'123 Fixture Street','store-city':'Modesto','store-state':'CA','store-zip':'95354','new-manager-pin':'824691','confirm-manager-pin':'824691'}))await page.locator('#'+id).fill(value);await page.locator('#save-store').click();await page.locator('#connection-forms').waitFor({state:'visible'});
  const form=page.locator('[data-carrier=ups]');await form.locator('..').locator('summary').click();for(const[key,value]of Object.entries({clientId:'QA-FAKE-CLIENT',clientSecret:'QA-FAKE-SECRET',accountNumber:'QA-FAKE-ACCOUNT'}))await form.locator('[name='+key+']').fill(value);await form.locator('[name=environment]').selectOption('sandbox');await form.getByRole('button',{name:'Save connection',exact:true}).click();await page.waitForFunction(()=>document.getElementById('mode-select').value==='automatic');
  assert(await page.locator('#automatic-results').isVisible()&&await page.locator('.carriers-panel').isHidden(),'Saving the first API connection selects automatic rates before staff have chosen a mode');
  await page.locator('#manager-close').click();await page.locator('#manager-dialog').waitFor({state:'hidden'});await page.locator('#mode-select').selectOption('manual');
  await page.locator('#local-reports-button').click();await page.locator('#reports-dialog').waitFor({state:'visible'});await page.locator('#reports-close').click();await page.locator('#reports-dialog').waitFor({state:'hidden'});
  assert(await page.locator('#mode-select').inputValue()==='manual'&&await page.locator('.carriers-panel').isVisible(),'An explicit staff choice of website rates survives a session refresh');
  await page.locator('#settings-button').click();await page.locator('#unlock-pin').fill('824691');await page.locator('#unlock-form button').click();await page.locator('#manager-settings').waitFor({state:'visible'});await page.locator('#save-store').click();await page.waitForFunction(()=>document.getElementById('save-store').disabled===false);await page.locator('#manager-close').click();await page.locator('#manager-dialog').waitFor({state:'hidden'});
  assert(await page.locator('#mode-select').inputValue()==='manual','An explicit website choice survives manager settings save and refresh');
  return {passed:checks.length,checks,actualPurchases:0,actualPrints:0};
}
