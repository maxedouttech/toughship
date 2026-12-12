// Run with lazy-workspace-a04-run.mjs --account-balances on the disposable memory fixture.
async page=>{
  const fixture=page.context().__lazyA04Fixture;
  const context=await page.context().browser().newContext({viewport:{width:1366,height:768}});
  const tab=await context.newPage(),checks=[],errors=[],blocked=[];
  const check=(value,text)=>{if(!value)throw Error(text);checks.push(text);};
  const el=selector=>tab.locator(selector);
  const button=name=>el('#ca-dialog').getByRole('button',{name,exact:true});
  const api=(path,body)=>tab.evaluate(async({path,body})=>{
    const {api}=await import('/connected.mjs');
    return api('/api/customer-accounts'+path,body,body?'POST':'GET');
  },{path,body});
  const customer=async(company,extra={})=>(await api('/customers',{
    requestId:crypto.randomUUID(),staff:'QA',name:'Synthetic Namesake',company,address:'123 Example Street',
    consentConfirmed:true,...extra
  })).customer;
  const review=async()=>{
    await el('#ca-review-invoice').click();
    await el('#ca-save-invoice').waitFor();
    return el('#ca-invoice-preview').innerText();
  };
  try{
    tab.setDefaultTimeout(10000);
    tab.on('pageerror',error=>errors.push(error.message));
    await context.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(fixture.nodes.some(node=>node.origin===url.origin)||['data:','blob:'].includes(url.protocol))return route.continue();
      blocked.push(url.origin);
      return route.abort();
    });
    await tab.goto(fixture.nodes[0].origin+'/');
    await el('#staff-entry-person').selectOption(fixture.people[0].id);
    await el('#staff-entry-pin').fill(fixture.people[0].pin);
    await el('#staff-entry-pin').press('Enter');
    await el('#staff-entry-dialog').waitFor({state:'hidden'});
    await tab.evaluate(async pin=>{
      const {api,refreshConnectedState}=await import('/connected.mjs');
      await api('/api/unlock',{pin},'POST');
      await refreshConnectedState({invalidateQuotes:false});
    },fixture.ownerPin);
    const state=await api('');
    await api('/prices',{requestId:crypto.randomUUID(),expectedRevision:state.pricingRevision,staff:'QA',
      services:state.services.map(({id})=>({id,enabled:id==='print-bw',unitPriceCents:id==='print-bw'?110:null}))});
    const first=await customer('North Office');
    await customer('South Office');
    const balances=el('#kpi-open-ar .shift-kpi-value');
    await el('#kpi-open-ar').click();
    await button('+ Create an invoice').click();
    const picker=el('#ca-invoice-customer');
    await picker.waitFor();
    const names=await picker.locator('option').allTextContents();
    check(names.some(name=>name.includes('North Office'))&&names.some(name=>name.includes('South Office')),
      'The picker distinguishes namesakes by company');
    await picker.selectOption(first.id);
    await el('.ca-invoice-item select').selectOption('service:print-bw');
    const before=await review();
    check(before.includes('North Office')&&before.includes('123 Example Street')&&!before.includes('South Office'),
      'Review shows only the selected billing details');
    await customer('New Office',{id:first.id,expectedRevision:first.revision,address:'456 Updated Street'});
    await el('#ca-save-invoice').click();
    await el('#ca-error').waitFor();
    check((await el('#ca-error').innerText()).includes('Review the invoice')&&await el('#ca-save-invoice').count()===0,
      'An intervening customer edit requires a fresh review');
    check((await api('')).invoices.length===0,'A rejected review creates no invoice');
    const after=await review();
    check(after.includes('New Office')&&after.includes('456 Updated Street')&&!after.includes('123 Example Street')&&
      (await picker.locator('option:checked').textContent()).includes('New Office'),
      'Reviewing again uses the updated billing address');
    await el('#ca-save-invoice').click();
    await el('#ca-pay-invoice').waitFor();
    await balances.filter({hasText:'1 · $1.10'}).waitFor({state:'attached'});
    const saved=await api('');
    await tab.evaluate(()=>{
      window.print=()=>{window.__reminder=document.getElementById('ca-print-sheet').innerText;};
    });
    await button('Print reminder notice').click();
    const notice=await tab.evaluate(()=>window.__reminder);
    check(context.pages().length===1&&notice.includes(saved.invoices[0].number)&&notice.includes('$1.10'),
      'Payment reminder prints the correct balance in the same window');
    check(await el('#ca-print-sheet').textContent()===''&&await el('body.ca-printing').count()===0,
      'Print cleanup removes private reminder content before another employee can use the counter');
    check(saved.invoices.length===1&&saved.invoices[0].customer.address==='456 Updated Street'&&saved.aging.totalOpenCents===110,
      'A single issued invoice matches the new address, aging and Open A/R');
    await el('#ca-content summary').filter({hasText:'void an invoice'}).click();
    await el('#ca-void-reason').fill('Synthetic regression check');
    await button('Void invoice').click();
    await balances.filter({hasText:'$0.00'}).waitFor({state:'attached'});
    check((await api('/summary')).balanceCents===0,'A void refreshes the pill and summary without reloading');
    check(!errors.length&&!blocked.length,'No browser errors or outside requests');
    page.context().__lazyA04Result={checks,passed:checks.length,failed:0,errors,blocked};
  }catch(error){
    await tab.screenshot({path:'output/playwright/account-balances-error.png'}).catch(()=>{});
    page.context().__lazyA04Result={checks,passed:checks.length,failed:1,errors,blocked,error:error.stack};
    throw error;
  }finally{
    await context.close();
  }
}
