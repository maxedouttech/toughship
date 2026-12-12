async page=>{
 const f=page.context().__e14Fixture,checks=[],errors=[],blocked=[];if(!f?.explicitPermissionPolicy||f.memoryOnly||[4173,4174,4175].includes(f.port))throw Error('Owned protected E14 fixture with explicit employee policy required');const ok=(v,label)=>{if(!v)throw Error(label);checks.push(label);},stats=()=>fetch(f.origin+'/api/e14/status').then(r=>r.json());page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.stack||e.message));page.on('dialog',d=>d.dismiss());await page.context().route('**/*',r=>{const u=new URL(r.request().url());if(f.nodes.some(n=>u.origin===n.origin)||['blob:','data:'].includes(u.protocol))return r.continue();blocked.push(u.origin);return r.abort();});let secondContext;
 // A concurrent refresh may already have adopted the new identity when our GET returns.
 // Poll only session reads. A confirmed sign-in, sign-out or unlock must never be repeated.
 const refreshAccess=async(target,staffId,ownerUnlocked)=>target.waitForFunction(async expected=>{
   const connected=await import('./connected.mjs');
   try{
     const state=await connected.refreshConnectedState({invalidateQuotes:false});
     return (state.staff.current?.id??null)===expected.staffId &&
       (expected.ownerUnlocked===undefined||state.manager.unlocked===expected.ownerUnlocked);
   }catch(error){
     if(error.code==='COUNTER_REPLY_SCOPE_CHANGED'&&error.ambiguous===false)return false;
     throw error;
   }
 },{staffId,ownerUnlocked},{polling:150});
 const install=async(target,index=0,person=f.people[0],unlock=true)=>{await target.goto(f.nodes[index].origin+'/');await target.waitForFunction(()=>document.getElementById('staff-entry-dialog'));if(await target.locator('#staff-entry-dialog').isVisible()){await target.locator('#staff-entry-person').selectOption(person.id);await target.locator('#staff-entry-pin').fill(person.pin);await target.locator('#staff-entry-submit').click();await target.locator('#staff-entry-dialog').waitFor({state:'hidden'});}await target.evaluate(async({person,pin,unlock})=>{const connected=await import('./connected.mjs');window.__e14api=(path,payload)=>connected.api(path,payload,payload===undefined?'GET':'POST');if(unlock)await __e14api('/api/unlock',{pin});},{person,pin:f.ownerPin,unlock});await refreshAccess(target,person.id,unlock?true:undefined);};
 const open=async target=>{await target.evaluate(()=>document.dispatchEvent(new CustomEvent('shipsimple:stock-orders-open')));await target.locator('#ip-dialog').waitFor();await target.waitForFunction(()=>document.getElementById('ip-dialog')?.getAttribute('aria-busy')!=='true');};const idle=target=>target.waitForFunction(()=>document.getElementById('ip-dialog')?.getAttribute('aria-busy')!=='true');
 try{
  await page.setViewportSize({width:1366,height:1000});await install(page);await open(page);ok((await page.locator('#ip-dialog').innerText()).includes('1–25 of 201'),'Stock orders use a bounded page instead of hiding everything after150');await page.locator('#ip-orders-search').fill('1');await page.locator('#ip-orders-search').press('Enter');await idle(page);ok((await page.locator('#ip-dialog').innerText()).includes('Order 1 ·')&&await page.getByRole('button',{name:'Open order',exact:true}).count()===1,'Typing the old order number finds its exact order beyond the first150');
  await page.locator('#ip-tab-suppliers').click();await idle(page);await page.locator('#ip-suppliers-search').fill('201');await page.locator('#ip-suppliers-search').press('Enter');await idle(page);ok((await page.locator('#ip-dialog').innerText()).includes('SYNTHETIC Supplier 201'),'Supplier search reaches a supplier outside the first page');await page.getByRole('button',{name:'Preferred supplier references',exact:true}).click();await page.locator('#ip-preferred-product').fill('000014');await page.locator('#ip-preferred-product').press('Enter');await page.locator('#ip-preferred-supplier').selectOption(f.supplierId);await page.locator('#ip-preferred-reference').fill('SKU-E14');
  const preference=page.locator('#ip-preferred-product');
  await preference.fill(f.item.barcode);await preference.press('Enter');
  ok(await page.locator('#ip-preferred-reference').inputValue()==='SKU-E14',
    'Rescanning a preferred product keeps its edited supplier reference');
  await preference.fill(f.laterItem.barcode);await preference.press('Enter');
  ok(await page.locator('#ip-preferred-reference').inputValue()==='' && await page.locator('#ip-preferred-supplier').inputValue()==='',
    'Choosing an unlinked product cannot copy another product’s preferred supplier');
  await preference.fill(f.item.barcode);await preference.press('Enter');
  await page.locator('#ip-preferred-supplier').selectOption(f.supplierId);
  await page.locator('#ip-preferred-reference').fill('SKU-E14');await page.locator('#ip-preferred-save').click();await idle(page);ok((await stats()).purchasing.preferredSupplierItems[0].reference==='SKU-E14','The owner saves a preferred supplier SKU without changing retail or stock');
  await page.locator('#ip-tab-orders').click();await idle(page);
  const low=page.locator('#ip-dialog details').filter({has:page.locator('summary',{hasText:'Running low'})});
  await low.locator('summary').click();
  ok((await low.innerText()).includes('Barcode '+f.item.barcode) && (await low.innerText()).includes('suggested order: 5 items'),
    'Low stock identifies the barcode and the proposed reorder quantity before making a draft');
  await low.getByRole('button',{name:'Make reorder draft'}).click();
  await idle(page);
  ok(await page.locator('#ip-line-quantity-0-arrived').inputValue()==='5' &&
     await page.locator('#ip-order-supplier').inputValue()===f.supplierId,
    'A low-stock reorder starts with its own suggested quantity and preferred supplier');
  await page.locator('#ip-dialog').getByRole('button',{name:'Cancel',exact:true}).click();
  await idle(page);
  await page.getByRole('button',{name:'New stock order',exact:true}).click();
  const chooseProduct = async code=>{
    await page.locator('#ip-line-search-0').fill(code);
    await page.locator('#ip-line-search-0').press('Enter');
  };
  const cost = page.locator('#ip-line-cost-0');
  const units = page.locator('#ip-line-quantity-0-arrived');
  const cases = page.locator('#ip-line-quantity-0-cases');
  const loose = page.locator('#ip-line-quantity-0-loose');
  const supplier = page.locator('#ip-order-supplier');
  const product = page.locator('#ip-line-search-0');
  await chooseProduct(f.item.name);
  const matches=page.locator('#ip-line-search-0-results button');
  ok(await matches.count()===2 && (await matches.allInnerTexts()).some(text=>text.includes('Barcode '+f.outsideItem.barcode)) &&
    (await matches.allInnerTexts()).some(text=>text.includes('Barcode '+f.item.barcode)),
    'Identically named stock products show distinct barcodes before choosing');
  await page.screenshot({path:'output/playwright/purchasing-e14-product-picker.png',animations:'disabled'});
  await page.keyboard.press('Escape');
  ok(await product.evaluate(input=>document.activeElement===input)&&await page.locator('#ip-leave-panel').isHidden(),
    'Escape returns from the matches to the product field without leaving the draft');
  await chooseProduct(f.item.barcode);
  await units.fill('17');
  await chooseProduct(f.item.barcode);
  ok(await units.inputValue()==='17','A rescan of the same ordinary barcode keeps the entered quantity');
  await page.getByRole('button',{name:'Add another product',exact:true}).click();
  const secondPicker=page.locator('#ip-line-search-1');
  await secondPicker.fill(f.laterItem.barcode);
  await secondPicker.press('Enter');
  await product.fill('0000');
  ok(await supplier.inputValue()==='','An unfinished replacement hides the previous product’s automatic supplier');
  await chooseProduct(f.item.barcode);
  ok(await supplier.inputValue()===f.supplierId && await units.inputValue()==='17' &&
    await supplier.evaluate(select=>select.checkValidity()),
    'Rescanning the original product on a two-line order restores the supplier and preserves the count');
  const resumeOrder=async()=>{
    await page.evaluate(()=>document.dispatchEvent(new CustomEvent('shipsimple:suspend-task',{detail:{dialogId:'ip-dialog'}})));
    await page.locator('#ip-dialog').waitFor({state:'hidden'});
    await page.evaluate(()=>document.dispatchEvent(new CustomEvent('shipsimple:resume-task',{detail:{dialogId:'ip-dialog'}})));
    await page.locator('#ip-resume-reviewed').waitFor();
    await idle(page);
  };
  await resumeOrder();
  ok(await supplier.inputValue()===f.supplierId && await units.inputValue()==='17',
    'Resuming a two-line order retains the automatic supplier and entered quantity');
  await chooseProduct(f.outsideItem.barcode);
  ok(await supplier.inputValue()==='','A different product with the same name retires an automatic suggestion even after resuming');
  await page.locator('.ip-fast-order-line').nth(1).getByRole('button',{name:'Remove item',exact:true}).click();
  await chooseProduct('CASE-E14');
  await cases.fill('9');
  await loose.fill('3');
  await chooseProduct('CASE-E14');
  ok(await cases.inputValue()==='9' && await loose.inputValue()==='3',
    'A repeated approved case scan keeps both case and loose counts');
  await cost.fill('1.25');
  await chooseProduct(f.item.barcode);
  ok(await cost.inputValue()==='1.25','A rescan of the same product retains its unit cost');
  await chooseProduct(f.laterItem.barcode);
  ok(await cost.inputValue()==='' && !(await page.locator('#ip-dialog').innerText()).includes('SKU-E14'),
    'Replacing a product clears the old unit cost and supplier SKU');
  ok(await supplier.inputValue()==='' && await units.inputValue()==='1' && await cases.inputValue()==='1' &&
    await loose.inputValue()==='0','Replacement clears the suggested supplier and all old unit and case counts');
  const [explicitSupplier]=await supplier.selectOption({index:2});
  await resumeOrder();
  await chooseProduct(f.item.barcode);
  ok(await supplier.inputValue()===explicitSupplier,'A supplier chosen by the clerk survives interruptions and product changes');
  await page.getByRole('button',{name:'Use this supplier',exact:true}).click();
  await chooseProduct(f.laterItem.barcode);
  ok(await supplier.inputValue()===f.supplierId,'Choosing the suggested supplier explicitly keeps it for the whole order');
  await cost.fill('0.00');
  await chooseProduct(f.laterItem.barcode);
  ok(await cost.inputValue()==='0.00','An explicit zero cost survives a rescan of the same product');
  await chooseProduct('CASE-E14');
  ok(await cost.inputValue()==='','An explicit zero cost never carries to a different product');
  await page.locator('#ip-line-quantity-0-cases').fill('10');await page.locator('#ip-line-cost-0').fill('1.25');ok(await page.locator('#ip-order-supplier').inputValue()===f.supplierId,'A new empty draft visibly suggests the saved preferred supplier');ok((await page.locator('#ip-dialog').innerText()).includes('120 individual items to order'),'A scanned approved case shows ten times twelve as120 individual items');let releaseSave,acceptSave,settleSave;const heldSave=new Promise(r=>releaseSave=r),acceptedSave=new Promise(r=>acceptSave=r),settledSave=new Promise(r=>settleSave=r);await page.route('**/api/inventory-purchasing/orders',async route=>{if(route.request().method()!=='POST')return route.continue();const response=await route.fetch();acceptSave(response.status());await heldSave;try{await route.fulfill({response});}finally{settleSave();}});await page.locator('#ip-resume-reviewed').check();await page.getByRole('button',{name:'Save draft',exact:true}).click();ok(await acceptedSave===200,'A controlled old-owner save reply is held only after the original protected draft commits');await page.evaluate(async()=>__e14api('/api/staff/sign-out',{}));await refreshAccess(page,null,false);await page.locator('#staff-entry-dialog').waitFor();ok(await page.locator('#ip-line-cost-0').count()===0,'A confirmed external-tab lock immediately removes private supplier costs even while its old save reply is pending');await page.locator('#staff-entry-person').selectOption(f.people[1].id);await page.locator('#staff-entry-pin').fill(f.people[1].pin);await page.locator('#staff-entry-submit').click();await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});await page.locator('#ip-dialog').waitFor();await idle(page);ok(await page.locator('#ip-line-cost-0').count()===0&&(await page.locator('#ip-dialog').innerText()).includes('Sign in to continue this stock work'),'A receiving-only employee cannot see or resume the old owner ordering form before its reply arrives');releaseSave();await settledSave;await page.unroute('**/api/inventory-purchasing/orders');await idle(page);ok((await page.locator('#ip-dialog').innerText()).includes('Sign in to continue this stock work')&&await page.locator('#ip-line-cost-0').count()===0,'The old accepted callback cannot repaint, unlock or erase the replacement employee view');await page.evaluate(async person=>__e14api('/api/staff/sign-in',{staffId:person.id,pin:person.pin}),f.people[0]);await refreshAccess(page,f.people[0].id,false);await page.getByRole('button',{name:'Edit draft',exact:true}).waitFor();await page.evaluate(pin=>__e14api('/api/unlock',{pin}),f.ownerPin);await refreshAccess(page,f.people[0].id,true);let state=await stats(),created=state.purchasing.orders.find(row=>row.number===202);ok(created.lines[0].quantity===120&&created.lines[0].supplierReference==='SKU-E14'&&state.register.catalog.items[0].stockQuantity===5,'Saving a case-based draft freezes120 units and its SKU but adds no stock');
  await page.getByRole('button',{name:'Back to stock orders',exact:true}).click();await idle(page);await page.locator('#ip-orders-search').fill('1');await page.locator('#ip-orders-search').press('Enter');await idle(page);await page.getByRole('button',{name:'Open order',exact:true}).click();
  const scanner=page.locator('#ip-receive-find');
  await scanner.fill(f.outsideItem.barcode);
  await scanner.press('Enter');
  ok((await page.locator('#ip-dialog').innerText()).includes('not on the remaining order') &&
     await scanner.inputValue()===f.outsideItem.barcode && !await page.locator('#ip-receive-find-results button').count() &&
     await scanner.evaluate(input=>document.activeElement===input),
    'An exact barcode outside the order cannot jump to the open line with a similar barcode');
  await scanner.fill('CASE-E14');
  await page.locator('#ip-count-reviewed').check();
  await page.locator('#ip-receive-find-results button').click();
  ok(!await page.locator('#ip-count-reviewed').isChecked(),
    'Choosing a case after checking delivery approval requires another count review');
  await page.locator('#ip-receive-find').fill('CASE-E14');await page.locator('#ip-receive-find').press('Enter');await page.locator('#ip-receive-0-cases').fill('10');await page.locator('#ip-receive-0-damaged').fill('2');ok((await page.locator('#ip-dialog').innerText()).includes('120 arrived · 2 damaged · 118 to add'),'Damage is clearly subtracted from all cases that arrived');await page.locator('#ip-receive-0-cases').press('Enter');await idle(page);ok((await stats()).purchasing.receipts.length===0,'Scanner or keyboard Enter cannot post a delivery');await page.screenshot({path:'output/playwright/purchasing-e14-counted-cases.png'});await page.locator('#ip-count-reviewed').check();await page.evaluate(()=>__e14api('/api/e14/lose-reply',{}));await page.locator('#ip-save-delivery').click();await page.getByRole('button',{name:'Finish saving this original delivery',exact:true}).waitFor();state=await stats();ok(state.register.catalog.items[0].stockQuantity===123&&state.purchasing.receipts.length===1,'An interrupted reply after posting leaves one original118-unit stock addition');ok(state.register.catalog.items.find(row=>row.id===f.laterItem.id).stockQuantity===2&&state.purchasing.receipts[0].items.length===1,'Products that have not arrived can stay blank and are omitted from this delivery without extra typing');ok((await page.evaluate(()=>sessionStorage.getItem('shipsimple-original-receiving-v1'))).includes('requestId')&&!(await page.evaluate(()=>sessionStorage.getItem('shipsimple-original-receiving-v1'))).includes('caseCount'),'Browser recovery keeps only opaque receipt pointers, not private counts or costs');
  await page.evaluate(()=>__e14api('/api/e14/stop-case',{}));await page.reload();await page.evaluate(async()=>{const c=await import('./connected.mjs');window.__e14api=(path,payload)=>c.api(path,payload,payload===undefined?'GET':'POST');});await page.waitForFunction(()=>document.querySelector('#station-new-shipment'));await open(page);await page.getByRole('button',{name:'Finish saving this original delivery',exact:true}).waitFor();ok((await page.locator('#ip-dialog').innerText()).includes('120 arrived · 2 damaged · 118 usable · stock update pending'),'Reload finds the same original count even after its case barcode is stopped');await page.getByRole('button',{name:'Finish saving this original delivery',exact:true}).click();await idle(page);state=await stats();ok(state.register.catalog.items[0].stockQuantity===123&&state.purchasing.receipts[0].status==='posted','Explicit recovery finishes the original receipt without re-conversion or another stock addition');
  await page.locator('#ip-receive-0-arrived').fill('5');await page.locator('#ip-receive-0-damaged').fill('1');await page.locator('#ip-count-reviewed').check();await page.locator('#ip-switch').click();await page.locator('#staff-entry-dialog').waitFor();await page.locator('#staff-entry-person').selectOption(f.people[1].id);await page.locator('#staff-entry-pin').fill(f.people[1].pin);await page.locator('#staff-entry-submit').click();await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});await page.locator('#ip-receive-0-arrived').waitFor();ok(await page.locator('#ip-receive-0-arrived').inputValue()==='5'&&await page.locator('#ip-receive-0-damaged').inputValue()==='1'&&!await page.locator('#ip-count-reviewed').isChecked(),'Switching to receiving-only preserves counts and resets approval');const receiver=await page.evaluate(()=>__e14api('/api/inventory-purchasing?view=orders&offset=0&limit=25'));ok(receiver.page.total===1&&receiver.orders[0].id===f.oldOrderId&&!JSON.stringify(receiver).includes('unitCostCents')&&!JSON.stringify(receiver).includes('totalCostCents')&&!JSON.stringify(receiver).includes('orderFingerprint'),'Receiving-only pages filter before counts and disclose no supplier cost or cost hash');ok(!(await page.locator('#ip-dialog').innerText()).includes('$1.00')&&!await page.locator('#ip-tab-suppliers').isVisible(),'Receiving-only sees no owner cost or supplier-management controls');await page.locator('#ip-count-reviewed').check();
  const orderRoute = '**/api/inventory-purchasing/orders/'+f.oldOrderId+'**';
  let receivePosts=0, detailReads=0;
  await page.route(orderRoute,async route=>{
    const request=route.request();
    if(request.method()==='POST' && request.url().endsWith('/receive'))receivePosts++;
    if(request.method()==='GET' && request.url().endsWith('/'+f.oldOrderId) && ++detailReads===1){
      return route.fulfill({status:503,json:{error:'Synthetic order refresh interruption'}});
    }
    return route.continue();
  });
  await page.locator('#ip-save-delivery').click();
  await idle(page);
  const savedResult=await page.locator('#ip-dialog').innerText();
  ok(savedResult.includes('Delivery saved') && savedResult.includes('5 arrived · 1 damaged · 4 added') &&
      !savedResult.includes('definitiveRefusal') && !await page.locator('#ip-save-delivery').count(),
    'A failed post-save read keeps the posted receipt visible without a second save action');
  await page.getByRole('button',{name:'Refresh order',exact:true}).click();
  await idle(page);
  await page.unroute(orderRoute);
  ok(receivePosts===1 && detailReads===2 && !await page.evaluate(()=>sessionStorage.getItem('shipsimple-original-receiving-v1')),
    'Refresh order performs only a read and leaves no pending delivery to replay');
  state=await stats();ok(state.register.catalog.items[0].stockQuantity===127&&state.purchasing.receipts.length===2&&state.purchasing.receipts[1].staff===f.people[1].name,'The newly reviewing employee posts exactly four usable units under their own name');
  secondContext=await page.context().browser().newContext();await secondContext.route('**/*',r=>{const u=new URL(r.request().url());if(f.nodes.some(n=>u.origin===n.origin)||['blob:','data:'].includes(u.protocol))return r.continue();blocked.push(u.origin);return r.abort();});const second=await secondContext.newPage();second.on('pageerror',e=>errors.push(e.stack||e.message));await install(second,1,f.people[1],false);await open(second);ok((await second.locator('#ip-dialog').innerText()).includes('122 of 240 usable received'),'A second station reads the same received total from the shared canonical store');await second.setViewportSize({width:550,height:800});await second.screenshot({path:'output/playwright/purchasing-e14-narrow.png'});ok(await second.locator('#ip-dialog').evaluate(n=>n.scrollWidth<=n.clientWidth+1),'The receiving-only search fits a narrow counter screen');await page.screenshot({path:'output/playwright/purchasing-e14-desktop.png'});state=await stats();ok(state.privateEncrypted&&state.unrelatedPreserved,'Original sale, branding, retail price and private catalog cost stay intact while purchasing data is encrypted');ok(state.external===0&&state.counters.purchases===0&&state.counters.prints===0&&state.counters.rateSearches===0,'No supplier transmission, carrier, physical printer or outside service was used');ok(errors.length===0&&blocked.length===0,'The complete purchasing workflow has no uncaught browser error or outside request');page.context().__e14Result={actualFullApp:true,passed:checks.length,failed:0,checks,controlledChecks:checks.filter(label=>["A controlled old-owner save reply is held only after the original protected draft commits","A confirmed external-tab lock immediately removes private supplier costs even while its old save reply is pending","A receiving-only employee cannot see or resume the old owner ordering form before its reply arrives","The old accepted callback cannot repaint, unlock or erase the replacement employee view","An interrupted reply after posting leaves one original118-unit stock addition","Products that have not arrived can stay blank and are omitted from this delivery without extra typing","Browser recovery keeps only opaque receipt pointers, not private counts or costs","Reload finds the same original count even after its case barcode is stopped","Explicit recovery finishes the original receipt without re-conversion or another stock addition"].includes(label)),errors,blocked};
 }catch(error){page.context().__e14Result={actualFullApp:true,passed:checks.length,failed:1,error:error.stack,checks,errors,blocked};throw error;}finally{await secondContext?.close();}return page.context().__e14Result;
}
