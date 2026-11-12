async page=>{
  const context=page.context(),fixture=context.__mailbox253Fixture;
  const result={passed:0,failed:0,checks:[],errors:[],blocked:[],actualFullApp:true,memoryOnly:true,realStoreTouched:false};
  context.__mailbox253Result=result;
  const ok=(condition,check)=>{if(!condition)throw Error(check);result.checks.push(check);result.passed++;};
  if(!fixture?.memoryOnly||fixture.realStoreTouched!==false||!fixture.info?.forwarding)throw Error('An isolated forwarding history fixture is required');
  const {old,closed,expired,recentCount,cancellationReason}=fixture.info.forwarding;
  const dialog=page.locator('#mail-services-extras-dialog');
  const results=dialog.locator('#me-forwarding-results');
  const rows=results.locator('[data-forwarding-id]');
  const row=record=>results.locator('[data-forwarding-id="'+record.id+'"]');
  const search=dialog.locator('#me-forwarding-search');
  const status=dialog.locator('#me-forwarding-status');
  const button=(name,scope=dialog)=>scope.getByRole('button',{name,exact:typeof name==='string'});
  const resultIds=()=>rows.evaluateAll(items=>items.map(item=>item.dataset.forwardingId));
  const loaded=()=>dialog.locator('#me-forwarding-results[aria-busy=false]').waitFor();
  async function tool(id){
    const shortcut=page.locator('#'+id);
    if(!await shortcut.isVisible())await page.locator('#fast-more-summary').click();
    await shortcut.click();
  }
  async function openHistory(){
    await tool('station-mailboxes');
    await page.locator('#ms-tab-extras').click();
    await dialog.locator('#me-tab-forwarding').click();
    await loaded();
  }
  async function find(query,{enter=false}={}){
    await search.fill(query);
    if(enter)await search.press('Enter');
    await loaded();
  }
  async function openRequest(record){
    await button(/^Open request/,row(record)).click();
    await dialog.getByRole('heading',{name:'Forwarding details',exact:true}).waitFor();
  }
  async function back(){await button('Back to forwarding').click();await loaded();}
  async function openFromHeld(record){
    await tool('station-mail-services');
    const packageSearch=page.locator('#ms-package-search');
    await packageSearch.fill(record.tracking);
    await packageSearch.press('Enter');
    const held=page.locator('#ms-package-list article').filter({hasText:record.tracking});
    await button('Open package',held).click();
    await page.getByRole('button',{name:'Forward this package',exact:true}).click();
  }
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===fixture.origin||['data:','blob:'].includes(url.protocol))return route.continue();
    result.blocked.push(url.origin);
    return route.abort();
  });
  page.on('pageerror',error=>result.errors.push(error.message));
  page.on('dialog',popup=>popup.accept());
  page.setDefaultTimeout(12000);
  try{
    await page.setViewportSize({width:1366,height:850});
    const person=fixture.people[0];
    await page.locator('#staff-entry-person').selectOption(person.id);
    await page.locator('#staff-entry-pin').fill(person.pin);
    await page.locator('#staff-entry-submit').click();
    await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});
    await openHistory();
    const first=await resultIds();
    ok(recentCount>100&&first.length>0&&first.length<=50&&!first.includes(old.id),'The saved list loads a bounded first page with more than 100 records newer than the old request');
    await page.setViewportSize({width:390,height:800});
    ok(await dialog.evaluate(element=>element.scrollWidth<=element.clientWidth+1),'Forwarding search, rows and paging fit a narrow viewport without horizontal overflow');
    await page.setViewportSize({width:1366,height:850});
    await button('Next page').click();
    await loaded();
    const next=await resultIds();
    ok(next.length>0&&next.every(id=>!first.includes(id)),'Next page brings in a different set of saved requests');
    await button('Previous page').click();
    await loaded();
    ok(JSON.stringify(await resultIds())===JSON.stringify(first),'Previous page returns to the original set in the same order');

    await find('avery older');
    ok(JSON.stringify(await resultIds())===JSON.stringify([old.id]),'Typing the mailbox customer name finds the old request even when the recipient has a different name');
    ok((await row(old).innerText()).includes('Mailbox '+old.mailbox)&&(await row(old).innerText()).includes(old.recipient),'The result identifies both the mailbox and recipient');
    await openRequest(old);
    ok(await dialog.getByText(old.tracking,{exact:true}).isVisible()&&await button('Enter box sizes & get prices').isVisible(),'Opening the result shows the original held package and the next shipping action');
    await back();
    ok(await search.inputValue()==='avery older'&&await row(old).isVisible(),'Going back preserves the search and its matching request');
    await find(old.mailbox);
    ok(JSON.stringify(await resultIds())===JSON.stringify([old.id]),'The mailbox number can find a request independently of tracking or name');
    await find(old.tracking,{enter:true});
    ok(JSON.stringify(await resultIds())===JSON.stringify([old.id]),'Entering the incoming tracking number opens an exact search result beyond the first 100');
    await status.selectOption('cancelled');
    await loaded();
    ok(await rows.count()===0&&(await results.innerText()).includes('No requests match'),'A status filter excludes the old open request and clearly explains the empty result');
    await status.selectOption('all');
    await loaded();
    ok(await row(old).isVisible(),'Changing back to all statuses keeps the tracking search');

    await find(closed.customer);
    await openRequest(closed);
    ok(await dialog.getByText('Cancelled',{exact:true}).isVisible()&&await button('Enter box sizes & get prices').count()===0&&await button('Record outgoing handoff').count()===0,'A cancelled request opens for review without showing payment or handoff actions');
    await back();
    await find(expired.customer);
    await openRequest(expired);
    await dialog.getByText(/forwarding approval expired/i).waitFor();
    ok(await button('Enter box sizes & get prices').count()===0&&await dialog.getByText('Cancel this forwarding draft',{exact:true}).isVisible(),'An expired approval keeps shipping blocked and gives authorized staff a way to cancel the original draft');

    await button('Close').click();
    const originalLookup=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/mail-services-extras/forwarding/'+old.id);
    await openFromHeld(old);
    const original=await originalLookup;
    await dialog.getByText(old.tracking,{exact:true}).waitFor();
    ok(original.ok()&&(await original.json()).forwarding.id===old.id&&await dialog.getByText(old.tracking,{exact:true}).isVisible(),'Forward this package reopens the exact original request instead of starting a duplicate');
    const originalPrefill=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/mail-services-extras/forwarding/'+old.id+'/prefill');
    await button('Enter box sizes & get prices').click();
    const resumed=await originalPrefill;
    await page.locator('#me-active-forwarding').waitFor();
    ok(resumed.ok()&&(await resumed.json()).prefill.forwardingId===old.id&&await page.locator('#counter-sender-name').inputValue()===old.customer&&await page.locator('#counter-recipient-name').inputValue()===old.recipient,'Continuing the older request uses its original ID and saved forwarding names');
    ok(await page.locator('#counter-sender-street2').inputValue()==='PMB '+old.mailbox&&await page.locator('#destinationStreet2').inputValue()==='Apt 3'&&await page.locator('#weightLb').inputValue()==='','Resuming preserves both address lines and leaves outgoing measurements for staff to enter');
    const proof=await page.evaluate(async()=>await(await fetch('/api/mailbox253/status')).json());
    ok(JSON.stringify(proof.original)===JSON.stringify(proof.preserved)&&proof.forwarding.filter(item=>item.id===old.id&&item.status==='draft').length===1,'Finding and resuming changes no saved forwarding request, sale, or package custody record');
    await openFromHeld(expired);
    await dialog.locator('#me-cancel-reason').fill(cancellationReason);
    await button('Cancel request — keep packages in custody').click();
    await dialog.getByText('Cancelled',{exact:true}).waitFor();
    const after=await page.evaluate(async()=>await(await fetch('/api/mailbox253/status')).json());
    const cancelled=after.forwarding.find(item=>item.id===expired.id),held=after.mail.packages.find(item=>item.id===expired.packageId);
    ok(cancelled?.status==='cancelled'&&cancelled.cancelled?.reason===cancellationReason&&held?.status==='received'&&after.original.otherForwarding===after.preserved.otherForwarding&&after.original.register===after.preserved.register,'Authorized cancellation closes exactly the expired request and keeps the package held and other requests and sales unchanged');
    await button('Close').click();
    await openFromHeld(expired);
    const selected=dialog.locator('#me-package-'+expired.packageId);
    await selected.waitFor();
    ok(await selected.isChecked()&&await selected.isEnabled()&&await button('Enter box sizes & get prices').count()===0,'The held package opens a fresh forwarding form after its expired request is cancelled');
    ok(!after.external&&!after.deviceCalls&&!result.errors.length&&!result.blocked.length,'The browser flow made no external, printer, or carrier requests');
  }catch(error){result.failed=1;result.error=error.stack;throw error;}
  return result;
}
