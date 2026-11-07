async page=>{
 const checks=[],errors=[],outside=[];
 const check=(value,message)=>{if(!value)throw Error(message);checks.push(message);};
 const origin=new URL(page.url()).origin;
 await page.context().route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin===origin||['data:','blob:'].includes(url.protocol))return route.continue();
  outside.push(url.origin);
  return route.abort();
 });
 page.on('pageerror',error=>errors.push(error.message));
 page.setDefaultTimeout(12000);
 try{
  const control=id=>page.locator('#'+id);
  await page.setViewportSize({width:1366,height:768});
  await page.goto(origin);
  await control('staff-entry-person').selectOption({label:'Sample Shipping Owner'});
  await control('staff-entry-pin').fill('246810');
  await control('staff-entry-submit').click();
  await control('staff-entry-dialog').waitFor({state:'hidden'});
  await control('fast-more-summary').waitFor({state:'visible'});
  const disclosures=control('settings-button').locator('xpath=ancestor::details');
  for(let i=0;i<await disclosures.count();i++)if(!await disclosures.nth(i).evaluate(element=>element.open))await disclosures.nth(i).locator(':scope > summary').click();
  await control('settings-button').click();
  await control('unlock-pin').fill('824691');
  await page.getByRole('button',{name:'Unlock settings',exact:true}).click();
  await control('settings-card-shipping').click();
  await control('settings-task-easypost-test').click();
  const key=control('easypost-test-key');
  check(await key.getAttribute('type')==='password','Test key field is masked');
  await key.fill('EZTK_SYNTHETIC_EASYPOST_TEST_KEY_ONLY');
  await control('easypost-test-get-rates').click();
  const rates=control('easypost-test-rates');
  await rates.waitFor({state:'visible'});
  const price=await rates.innerText();
  check(['$6.65','$1.33','$7.98','20%'].every(text=>price.includes(text)),'Carrier rate, markup, and customer total are shown');
  check(await key.inputValue()==='','The test key clears after sending');
  await control('easypost-test-make-label').click();
  await control('easypost-test-label-title').waitFor({state:'visible'});
  check((await control('easypost-test-printer').innerText()).includes('ISOLATED Fixture ZD421'),'Print uses this register’s configured Zebra');
  await control('easypost-test-print').click();
  await control('easypost-test-status').filter({hasText:'Windows accepted the test label'}).waitFor({state:'visible'});
  check(!await control('easypost-test-print').isVisible()||!await control('easypost-test-print').isEnabled(),'A queued test label cannot be printed twice by clicking again');
  check(errors.length===0&&outside.length===0,'The browser has no uncaught errors or outside requests');
  return {passed:true,checks};
 }catch(error){return {passed:false,checks,error:error.message+' '+(await page.locator('#easypost-test-error').textContent({timeout:1000}).catch(()=>'')),errors,outside};}
}
