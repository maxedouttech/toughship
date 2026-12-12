async page=>{
 const f=page.context().__permissionsR07Fixture,checks=[],errors=[],external=[],contexts=[];if(!f?.memoryOnly||!f.strictReleaseChecks)throw Error('Isolated strict three-register fixture required');
 const ok=(value,label)=>{if(!value)throw Error(label);checks.push(label);},api=(p,path,payload,method=payload===undefined?'GET':'POST')=>p.evaluate(async({path,payload,method})=>await(await import('/connected.mjs')).api(path,payload,method),{path,payload,method});
 async function prepare(p){p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.type()==='beforeunload'?d.accept():d.dismiss());await p.context().route('**/*',r=>f.nodes.some(n=>new URL(r.request().url()).origin===n.origin)?r.continue():(external.push(r.request().url()),r.abort()));}
 async function sign(p,person){await p.locator('#staff-entry-dialog').waitFor();await p.locator('#staff-entry-person').selectOption(person.id);await p.locator('#staff-entry-pin').fill(person.pin);await p.locator('#staff-entry-submit').click();await p.locator('#staff-entry-dialog').waitFor({state:'hidden'});}
 async function lock(p){await p.evaluate(()=>document.getElementById('staff-lock').click());await p.waitForFunction(async()=>document.querySelector('#staff-entry-dialog')?.open&&document.querySelector('#staff-entry-dialog').getAttribute('aria-busy')!=='true'&&!(await fetch('/api/staff/state').then(r=>r.json())).current);}
  const registerTab = p => p.locator('#ss3-workspace-dock [data-ss3-workspace="register"]');
  const counterWidgets = p => p.locator('#ss3-quickstart:visible,#ss3-next-step-bar:visible,#shift-kpi-bar:visible,#shipment-draft:visible');
  async function checkNavigation(p, {counter, reports}, label) {
    ok(await registerTab(p).isVisible() === counter, label + ': the Register tab matches counter access');
    if(!counter)ok(await counterWidgets(p).count()===0,label + ': the job-only screen keeps shipping prompts, drafts and register totals out of view');
    else if(await p.locator('body.ss3-easy-mode').count())ok(await p.locator('#ss3-quickstart').isVisible(),label + ': Easy Mode keeps the counter quick-start actions');
    const trigger = p.locator('#ss3-more-tools-trigger');
    await trigger.focus();
    await p.keyboard.press('ArrowDown');
    const menu = p.locator('#ss3-more-menu');
    ok(await menu.locator('[role="menuitem"]:focus').count() === 1, label + ': keyboard opens More on an available action');
    ok(await menu.getByRole('menuitem', {name: /^Sales reports/}).isVisible() === reports, label + ': More Tools reflects the Reports grant');
    await p.keyboard.press('End');
    await p.keyboard.press('Escape');
    ok(await menu.isHidden() && await trigger.evaluate(el=>el===document.activeElement), label + ': Escape returns to More');
    await p.keyboard.press('Control+k');
    const search = p.locator('#cmd-palette-input');
    const footer = await p.locator('#command-palette-dialog .cmd-footer').innerText();
    ok(footer.includes('Alt+3 Register') === counter, label + ': Quick Jump lists the Register shortcut only when available');
    await search.fill('register');
    ok(await p.locator('#cmd-palette-list [data-cmd-id="register"]').isVisible() === counter, label + ': Quick Jump reflects counter access');
    for (const alias of ['drop-off', 'return', 'Amazon QR code']) {
      await search.fill(alias);
      const returns = p.locator('#cmd-palette-list [data-cmd-id="dropoff"], #cmd-palette-list [data-cmd-id="return"]');
      ok(await returns.count() === Number(counter), label + ': ' + alias + ' uses one Returns action and the counter grant');
    }
    await search.fill('reports');
    ok(await p.locator('#cmd-palette-list [data-cmd-id="reports"]').isVisible() === reports, label + ': Quick Jump reflects Reports access');
    await p.keyboard.press('Escape');
    await p.locator('#command-palette-dialog').waitFor({state:'hidden'});
  }
 try{
  await prepare(page);await page.goto(f.nodes[0].origin+'/');await sign(page,f.people[1]);
  const current=await api(page,'/api/staff/state');ok(current.permissions.includes('discounts')&&!current.permissions.includes('cash_management'),'Counter job permits reviewed discounts without cash management');
  await checkNavigation(page, {counter: true, reports: false}, 'Cashier');
  ok((await api(page,'/api/search/stats')).persistent === false,'Counter lookup uses a temporary index');
  const counterDenied = (route, method = 'GET') => page.evaluate(async ({path, method}) => {
    const {api} = await import('/connected.mjs');
    try { await api(path, method === 'GET' ? undefined : {}, method); return false; }
    catch (error) { return error.status === 403; }
  }, {path: route, method});
  ok(await counterDenied('/api/claims/export'),'Counter access alone cannot export all claims');
  await registerTab(page).click();await page.locator('#register-search').fill(f.items[0].barcode);await page.locator('#register-search').press('Enter');await page.waitForFunction(()=>document.querySelector('.register-sale-line,.register-line'));const carts=await api(page,'/api/register/carts'),cart=carts.carts.find(c=>c.lines.some(l=>l.itemId===f.items[0].id));ok(!!cart,'Scan saves a normal counter sale with policy enabled');
  const payload={requestId:crypto.randomUUID(),expectedRevision:cart.revision,unitDiscountCents:100,reason:'Synthetic browser discount'};await page.evaluate(async({cart,payload})=>{const {requestActionApproval}=await import('/action-approval-ui.mjs');const {api,getContext}=await import('/connected.mjs');window.__r07Approval=requestActionApproval({api,getContext,action:'discount',sourceId:cart.id,lineId:cart.lines[0].id,actionPayload:payload}).then(id=>(window.__r07Grant=id),e=>(window.__r07Error=e.message));},{cart,payload});await page.locator('#action-approval-dialog').waitFor();ok((await page.locator('#action-approval-dialog .staff-clock-status').innerText()).includes('$1.00'),'Approver sees the server-calculated total savings before entering a PIN');await page.screenshot({path:'output/playwright/staff-permissions-r07-approval.png'});await page.locator('#action-approval-person').selectOption(f.people[0].id);await page.locator('#action-approval-pin').fill(f.people[0].pin);await page.locator('#action-approval-pin').press('Enter');ok((await api(page,'/api/register/carts/'+cart.id)).lines[0].discount===undefined,'Scanner-shaped Enter in the approver PIN cannot authorize or discount anything');await page.locator('#action-approval-save').focus();await page.locator('#action-approval-save').press('Enter');await page.waitForFunction(()=>!!window.__r07Grant);const grant=await page.evaluate(()=>window.__r07Grant),discounted=await api(page,'/api/register/carts/'+cart.id+'/lines/'+cart.lines[0].id+'/discount',{...payload,approvalId:grant});ok(discounted.totalCents<cart.totalCents,'Focused approval button accepts keyboard activation and exact discount saves');const saved=await api(page,'/api/register/approvals/'+grant);ok(saved.used&&saved.operator.staffId===f.people[1].id&&saved.approver.staffId===f.people[0].id,'Original approval names the separate operator and approver and is marked used');
  const saleId=cart.id;await lock(page);await sign(page,f.people[2]);const preserved=await api(page,'/api/register/carts/'+saleId);ok(preserved.lines.length===1&&preserved.lines[0].discount.approvalId===grant,'Switching employees preserves the cart and original discount approval');
  const secondContext=await page.context().browser().newContext({ignoreHTTPSErrors:true});contexts.push(secondContext);const second=await secondContext.newPage();await prepare(second);await second.goto(f.nodes[1].origin+'/');await sign(second,f.people[2]);const moved=await api(second,'/api/register/carts/'+saleId+'/resume',{requestId:crypto.randomUUID(),expectedRevision:preserved.revision});ok(moved.stationId===f.nodes[1].stationId&&moved.lines[0].discount.approvalId===grant,'Another register continues the same sale and keeps the original approval');
  await lock(page);await sign(page,f.people[3]);await page.waitForFunction(()=>document.querySelector('#station-register')?.dataset.staffHidden==='true');ok(await registerTab(page).isHidden()&&await page.locator('#staff-reports-shortcut').isVisible(),'Bookkeeper sees Reports and does not see the Register shortcut');const denied=await page.evaluate(async()=>{const {api}=await import('/connected.mjs'),out=[];for(const route of ['/api/register/catalog','/api/register/catalog?costs=1','/api/register/till'])try{await api(route,undefined,'GET');out.push(false);}catch(e){out.push(e.status===403);}return out;});ok(denied.every(Boolean),'Direct counter catalog, private-cost and drawer routes reject Bookkeeper');const report=await api(page,'/api/register/retail-reports?kind=items');const exported=await api(page,'/api/register/retail-reports?kind=items&format=csv&captureFingerprint='+report.captureFingerprint);ok(typeof exported.csv==='string'&&report.costBasis==='not_reported','Bookkeeper receives the permitted CSV report without private costs');
  await checkNavigation(page, {counter: false, reports: true}, 'Bookkeeper');
  for (const route of ['/api/search/fast?q=sample','/api/search/stats','/api/kiosk/queue','/api/claims']) {
    ok(await counterDenied(route),'Reports alone cannot read counter data from '+route);
  }
  const ticketPath = '/api/kiosk/queue/' + crypto.randomUUID();
  for (const action of ['reserve','claim']) {
    ok(await counterDenied(ticketPath + '/' + action, 'POST'),'Reports alone cannot '+action+' a walk-in ticket');
  }
  ok(await counterDenied(ticketPath, 'DELETE'),'Reports alone cannot remove a walk-in ticket');
  await page.keyboard.press('Alt+3');
  ok(!await page.locator('#register-dialog').isVisible(),'A reports-only employee cannot open the Register using the keyboard shortcut');
  await page.locator('#staff-reports-shortcut').click();await page.locator('#rh-choice-item').waitFor();
  ok(!await page.locator('#reports-hub-dialog .ss3-dialog-switcher').isVisible(),'The reports-only workspace hides counter tabs and Back to Ship');
  ok(!await page.getByText('Reports are locked',{exact:true}).isVisible(),'The signed-in Bookkeeper opens the Reports home without counter permissions');
  const itemOptions=await api(page,'/api/register/retail-reports?kind=item-options');
  const choice=itemOptions.items.find(item=>item.id===f.items[0].id);
  ok(choice?.barcode===f.items[0].barcode && choice.name===f.items[0].name &&
    itemOptions.items.every(item=>Object.keys(item).sort().join(',')==='barcode,extraBarcodes,id,name' &&
      Array.isArray(item.extraBarcodes) && item.extraBarcodes.every(code=>typeof code==='string')),
    'Report item choices expose only item identifiers, names and primary or alternate barcodes');
  await page.locator('#rh-choice-item').click();await page.locator('#rh-item-search:enabled').waitFor();
  await page.locator('#rh-item-search').fill(f.items[0].barcode);await page.locator('#rh-view').click();await page.locator('#rh-download:enabled').waitFor();
  ok((await page.locator('#rh-results').innerText()).includes(itemOptions.items.find(item=>item.barcode===f.items[0].barcode).name),'The Bookkeeper can find a product by barcode and open its report without sales access');
  await page.locator('#rh-close').click();
  ok(await page.locator('#staff-reports-shortcut').isVisible() && !await page.locator('#register-dialog').isVisible(),
    'Closing a report returns the bookkeeper to their own available tasks');
  await page.locator('#staff-reports-shortcut').click();
  await page.locator('#rh-close-the-day').click();
  const closeout=page.locator('#store-day-closeout-dialog');
  await closeout.getByRole('heading',{name:'Cash drawers',exact:true}).waitFor();
  ok(await closeout.getByRole('heading',{name:'Cash drawers',exact:true}).isVisible()&&
    await closeout.getByRole('button',{name:/unlock|square|bookkeeper/i}).count()===0,
    'Bookkeeper opens local closeout with their employee PIN and no owner or provider controls');
  await closeout.getByRole('button',{name:'Close',exact:true}).click();
  await lock(page);await sign(page,f.people[4]);await page.waitForFunction(()=>!document.querySelector('#staff-receiving-shortcut')?.hidden);await page.locator('#staff-receiving-shortcut').click();await page.locator('#ip-dialog').waitFor();await page.waitForFunction(()=>document.querySelector('#ip-dialog').getAttribute('aria-busy')!=='true');ok(await page.getByRole('button',{name:'New stock order',exact:true}).count()===0&&await page.getByRole('button',{name:'Make reorder draft',exact:true}).count()===0,'Receiving-only view has approved deliveries and no ordering dead ends');const delivery=await api(page,'/api/inventory-purchasing/orders/'+f.orderId);ok(!JSON.stringify(delivery).includes('unitCostCents')&&delivery.capabilities.canReceive&&!delivery.capabilities.canDraft,'Receiver gets approved counts with no private cost fields');ok(await registerTab(page).isHidden(),'Receiver cannot open the register shortcut');
  const thirdContext=await page.context().browser().newContext({ignoreHTTPSErrors:true});contexts.push(thirdContext);const third=await thirdContext.newPage();await prepare(third);await third.goto(f.nodes[2].origin+'/');await sign(third,f.people[1]);let lateCart=await api(third,'/api/register/carts',{requestId:crypto.randomUUID()});lateCart=await api(third,'/api/register/carts/'+lateCart.id+'/lines',{requestId:crypto.randomUUID(),expectedRevision:lateCart.revision,itemId:f.items[1].id,quantity:1});let release,accepted,delivered;const deliverySettled=new Promise(r=>delivered=r),held=new Promise(r=>release=r),acceptedReply=new Promise(r=>accepted=r);await third.route('**/api/register/approvals',async route=>{const response=await route.fetch();accepted(response.status());await held;try{await route.fulfill({response});}finally{delivered();}});await third.evaluate(async cart=>{const {requestActionApproval}=await import('/action-approval-ui.mjs'),{api,getContext}=await import('/connected.mjs');window.__r07Late=requestActionApproval({api,getContext,action:'discount',sourceId:cart.id,lineId:cart.lines[0].id,actionPayload:{requestId:crypto.randomUUID(),expectedRevision:cart.revision,unitDiscountCents:50,reason:'Synthetic late reply'}}).then(id=>window.__r07LateGrant=id,e=>window.__r07LateError=e.message);},lateCart);await third.locator('#action-approval-person').selectOption(f.people[0].id);await third.locator('#action-approval-pin').fill(f.people[0].pin);await third.locator('#action-approval-save').click();ok(await acceptedReply===200,'Controlled approval response is held only after its canonical grant is saved');await api(third,'/api/staff/sign-in',{staffId:f.people[2].id,pin:f.people[2].pin});await third.evaluate(async()=>await(await import('/connected.mjs')).refreshConnectedState({invalidateQuotes:false}));await third.waitForFunction(()=>!!window.__r07LateError);release();await deliverySettled;await third.unroute('**/api/register/approvals');await third.waitForTimeout(100);ok(!await third.evaluate(()=>!!window.__r07LateGrant)&&await third.locator('#action-approval-dialog').count()===0,'Employee change clears the approval PIN and discards a late accepted callback');ok((await api(third,'/api/register/carts/'+lateCart.id)).lines[0].discount===undefined,'A late approval callback cannot apply a discount under the next employee');
  await page.setViewportSize({width:1024,height:768});
  ok(await page.locator('#ip-dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'Receiving screen fits the supported counter width');
  await page.screenshot({path:'output/playwright/staff-permissions-r07.png'});
  await lock(page);await sign(page,f.people[5]);
  const dockIconsFit=await page.evaluate(()=>['staff-stock-orders-shortcut','staff-stock-count-shortcut'].every(id=>{
    const button=document.getElementById(id);
    const icon=button?.querySelector('svg');
    const label=button?.lastChild;
    if(!icon||!label)return false;
    const range=document.createRange();range.selectNodeContents(label);
    const bounds=button.getBoundingClientRect(),picture=icon.getBoundingClientRect(),text=range.getBoundingClientRect();
    return bounds.width>0 && picture.width>0 && bounds.left<=picture.left && picture.right<=text.left+1 && text.right<=bounds.right+1;
  }));
  ok(dockIconsFit && await counterWidgets(page).count()===0,
    'Both inventory shortcuts keep their icons beside the correct label and leave cashier widgets hidden');
  await page.locator('#staff-stock-orders-shortcut').click();
  const stockOrders=page.locator('#ip-dialog');
  await stockOrders.getByRole('button',{name:'New stock order',exact:true}).waitFor();
  ok(await registerTab(page).isHidden()&&await stockOrders.getByRole('button',{name:'New stock order',exact:true}).isVisible(),
    'Inventory manager opens stock orders without counter access');
  ok(await stockOrders.getByRole('button',{name:'Back to My tasks',exact:true}).isVisible(),
    'The stock screen names the inventory employee’s actual home screen');
  await page.locator('#ip-orders-search').fill('demo order');
  await page.locator('#ip-close').click();
  await stockOrders.waitFor({state:'hidden'});
  ok(await page.locator('#staff-stock-count-shortcut').isVisible(),'Leaving a stock search returns to inventory tasks without a discard prompt');
  await page.locator('#staff-stock-orders-shortcut').click();
  await stockOrders.getByRole('button',{name:'New stock order',exact:true}).click();
  await page.locator('#ip-order-note').fill('Keep this order note');
  await page.locator('#ip-close').click();
  await page.locator('#ip-keep-editing').click();
  ok(await page.locator('#ip-order-note').inputValue()==='Keep this order note','Closing a genuine unsaved order offers to keep editing and preserves the note');
  await page.locator('#ip-close').click();
  await page.locator('#ip-discard-changes').click();
  await stockOrders.waitFor({state:'hidden'});
  await page.locator('#staff-stock-count-shortcut').click();
  await page.locator('#stocktake-dialog').getByRole('heading',{name:'Count stock',exact:true}).waitFor();
  ok(await page.locator('#stocktake-dialog').isVisible(),'Inventory manager opens Count stock from the main navigation');
  await page.locator('#st-close').click();
  await lock(page);await sign(page,f.people[0]);await api(page,'/api/unlock',{pin:f.ownerPin});
  await page.evaluate(async()=>{
    await(await import('/connected.mjs')).refreshConnectedState({invalidateQuotes:false});
    for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
    document.getElementById('manager-staff').click();
  });
  const staffDialog=page.locator('#staff-dialog');
  await staffDialog.getByText('Approval limits',{exact:true}).click();
  await page.locator('#staff-policy-save').waitFor();
  ok(await staffDialog.getByText('Employee permissions',{exact:true}).isVisible(),
    'Owner staff setup contains one clear permissions and threshold section');
  await staffDialog.getByText('See what each job can do',{exact:true}).click();
  ok(await staffDialog.locator('.staff-access-roles').getByText('Inventory manager',{exact:true}).isVisible(),
    'Job guide explains the roles before the owner edits anyone');
  await staffDialog.getByRole('button',{name:'Edit '+f.people[1].name,exact:true}).click();
  ok(await page.locator('#staff-role option').count()===6,'Employee editor includes the six readable current and legacy job labels');
  const beforePeople=await api(page,'/api/staff/admin');
  await page.locator('#staff-new-pin').fill('123456');
  await page.locator('#staff-new-pin').press('Enter');
  const afterPeople=await api(page,'/api/staff/admin');
  ok(JSON.stringify(beforePeople.people)===JSON.stringify(afterPeople.people)&&await page.locator('#staff-person-save').isVisible(),
    'Scanner Enter in employee PIN editing cannot change a role or credential');
  await page.locator('#staff-new-pin').fill('');
  await staffDialog.getByText('Change allowed tasks',{exact:true}).click();
  const printerPermission=staffDialog.locator('#staff-staff-permission-printer_test');
  const customerPermission=staffDialog.locator('#staff-staff-permission-customer_admin');
  const accessBadge=staffDialog.locator('.staff-access-selection .staff-access-badge');
  ok(!await printerPermission.isChecked()&&!await customerPermission.isChecked()&&await accessBadge.innerText()==='Job defaults',
    'Extra counter permissions start off and the editor shows job defaults');
  const task=key=>staffDialog.locator('#staff-staff-permission-'+key);
  const restore=staffDialog.getByRole('button',{name:'Restore saved access',exact:true});
  const warning=staffDialog.locator('.staff-access-required');
  const changed=staffDialog.locator('.staff-access-changes');
  const role=staffDialog.locator('#staff-role');
  const originalRole=await role.inputValue();
  const originalName=await page.locator('#staff-name').inputValue();
  await page.locator('#staff-name').fill(originalName+' pending edit');
  await role.selectOption('inventory_manager');
  ok(await changed.getByText('Adding',{exact:true}).isVisible() &&
    await changed.getByText('Removing',{exact:true}).isVisible() &&
    (await changed.innerText()).includes('Inventory manager'),'Choosing a new job shows both added and removed permissions');
  await task('inventory_receive').uncheck();
  ok(await warning.isVisible() && (await warning.innerText()).includes('Count approved deliveries') &&
    !(await staffDialog.locator('.staff-access-granted').innerText()).includes('Prepare stock orders'),
    'The editor warns when stock orders cannot be opened with the selected tasks');
  await staffDialog.getByText('Change allowed tasks',{exact:true}).click();
  await warning.evaluate(node=>node.scrollIntoView({block:'center'}));
  await page.screenshot({path:'output/playwright/staff-permissions-r07-changes.png',animations:'disabled'});
  await warning.getByRole('button').click();
  ok(await task('inventory_receive').evaluate(node=>node===document.activeElement&&!node.checked),
    'Review required tasks focuses the missing permission without granting it');
  ok(await task('inventory_receive').evaluate(node=>{
    const box=node.getBoundingClientRect();
    return document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)===node;
  }),'The required task is visible below the fixed staff header');
  await customerPermission.check();
  ok((await warning.innerText()).includes('Archive customers') && !await task('counter').isChecked(),
    'Dependent customer tasks explain the missing counter access');
  await restore.click();
  ok(await role.inputValue()===originalRole && await task('counter').isChecked() &&
    await warning.isHidden() && await changed.innerText()==='' && await page.locator('#staff-name').inputValue()===originalName+' pending edit',
    'Restoring saved access recovers the original job without discarding name edits');
  await page.locator('#staff-name').fill(originalName);
  await printerPermission.check();
  await customerPermission.check();
  ok(await accessBadge.innerText()==='Custom access','Editing the extra permissions shows custom access immediately');
  await staffDialog.getByRole('button',{name:'Use job defaults',exact:true}).click();
  ok(!await printerPermission.isChecked()&&!await customerPermission.isChecked()&&await accessBadge.innerText()==='Job defaults',
    'Use job defaults resets the pending changes');
  await printerPermission.check();
  await customerPermission.check();
  ok(await staffDialog.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'Employee permission controls fit the supported counter width');
  await staffDialog.locator('#staff-staff-permission-reports').check();
  await page.screenshot({path:'output/playwright/staff-permissions-r07-editor.png'});
  await page.locator('#staff-person-save').click();
  await staffDialog.getByRole('button',{name:'Edit '+f.people[1].name,exact:true}).waitFor();
  await staffDialog.getByRole('button',{name:'Edit '+f.people[1].name,exact:true}).click();
  await role.selectOption('bookkeeper');
  await restore.click();
  ok(await role.inputValue()===originalRole && await printerPermission.isChecked() && await customerPermission.isChecked() &&
    await task('reports').isChecked() && await accessBadge.innerText()==='Custom access',
    'Restore saved access recovers an existing custom permission set instead of the default for its job');
  await lock(second);await sign(second,f.people[1]);
  const newGrants=await api(second,'/api/staff/state');
  await checkNavigation(second, {counter:true,reports:true}, 'Cashier with an explicit Reports grant');
  ok(!newGrants.ownerUnlocked&&newGrants.permissions.includes('printer_test')&&newGrants.permissions.includes('customer_admin'),
    'The owner’s changes take effect on a paired register when the employee enters their own PIN');
  ok((await api(second,'/api/register/carts/'+saleId)).lines[0].discount.approvalId===grant,
    'Changing another employee’s access preserves the original unfinished sale and approval');
  ok(errors.length===0,'Role changes, closeout, approval and register handover have no uncaught errors');
  ok(external.length===0,'No external account, printer, drawer or carrier was used');
  return page.context().__permissionsR07Result={passed:checks.length,checks,controlledChecks:checks.filter(label=>['Controlled approval response is held only after its canonical grant is saved','Employee change clears the approval PIN and discards a late accepted callback','A late approval callback cannot apply a discount under the next employee'].includes(label)),errors,external,actualFullApp:true,actualTls:true};
 }catch(error){page.context().__permissionsR07Result={passed:checks.length,checks,errors,external,failed:1,error:error.message};await page.screenshot({path:'output/playwright/staff-permissions-r07-failure.png'}).catch(()=>{});throw error;}finally{for(const context of contexts)await context.close();}
}
