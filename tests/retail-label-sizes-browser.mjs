async page=>{
 const context=page.context(),fixture=context.__retailLabelFixture,checks=[],errors=[],blocked=[],previews=[],printBodies=[];
 const ok=(value,label)=>{if(!value)throw Error(label);checks.push(label);};
 if(!fixture?.isolated||!Number.isInteger(fixture.port)||fixture.port===4173)throw Error('Allocated isolated fixture required');
 const origin='http://127.0.0.1:'+fixture.port;
 context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',route=>{if(new URL(route.request().url()).origin===origin)return route.continue();blocked.push(route.request().url());return route.abort();});
 page.on('response',async response=>{if(new URL(response.url()).pathname==='/api/counter-utilities/labels/preview'){try{previews.push({status:response.status(),body:await response.json()});}catch{}}});
 page.on('request',request=>{if(new URL(request.url()).pathname==='/api/counter-utilities/labels/print')printBodies.push(request.postDataJSON());});
 const state=()=>page.evaluate(()=>fetch('/api/retail-label-sizes-qa').then(r=>r.json()));
 const idle=()=>page.waitForFunction(()=>document.getElementById('cu-dialog')?.getAttribute('aria-busy')==='false');
 const inventory=async()=>{await page.evaluate(async()=>{await(await import('/register-ui.mjs')).openInventory();});await page.locator('#ri-add-item').waitFor();};
 const openItem=async name=>{await page.locator('#ri-search').fill(name);const row=page.locator('#ri-items .ri-item').filter({hasText:name});await row.getByRole('button',{name:'Print barcode sticker',exact:true}).click();await page.locator('#cu-retail-label-size').waitFor();await idle();};
 const select=async size=>{const changed=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/counter-utilities/labels/preview'&&response.request().postDataJSON()?.labelSizeId===size);await page.locator('#cu-retail-label-size').selectOption(size);const response=await changed,body=await response.json();await idle();return body;};
 try{
  await page.setViewportSize({width:1366,height:768});await page.goto(origin+'/');await page.locator('#fast-more-summary').waitFor();
  if(!await page.locator('#settings-button').isVisible())await page.getByText('More tools',{exact:true}).click();await page.locator('#settings-button').click();await page.locator('#unlock-pin').fill('824691');await page.getByRole('button',{name:'Unlock settings',exact:true}).click();await page.getByRole('navigation',{name:'Store setting categories',exact:true}).waitFor();
  await inventory();await openItem('Synthetic packing tape');
  ok(await page.locator('#cu-retail-label-size option').count()===4,'Saved retail item offers four clear sticker sizes');
  ok((await page.locator('#cu-retail-label-size option').allTextContents()).join('|').includes('2 × 1')&&(await page.locator('#cu-retail-label-size option').allTextContents()).join('|').includes('2.25 × 1.25'),'Small sticker choices state their width and height in inches');
  ok(await page.locator('#cu-retail-label-size').inputValue()==='4x6','A new register keeps the existing 4 by 6 stock as its safe starting choice');
  ok(await page.locator('#cu-label-barcode').inputValue()==='001234567890'&&await page.locator('#cu-label-barcode').evaluate(n=>n.readOnly),'Retail sticker keeps the exact saved leading-zero barcode read-only');
  ok(await page.locator('#cu-print-zebra').isDisabled()&&!await page.locator('#cu-stock-size-confirmed').isChecked(),'Retail print waits for confirmation of the loaded label size');
  ok((await state()).spools.length===0,'Opening the size selector and preview never prints automatically');
  const small=await select('2x1');
  ok(small?.labelSizeId==='2x1'&&small.widthInches===2&&small.heightInches===1,'Choosing 2 by 1 creates a matching server-owned retail preview');
  ok(small?.label?.barcode==='001234567890','Choosing a smaller sticker does not shorten or replace the product barcode');
  ok(await page.locator('.cu-label-picture').evaluate(n=>{const r=n.getBoundingClientRect();return Math.abs(r.width/r.height-2)<.08;}),'Sticker preview changes to the wide 2 by 1 shape');
  ok(await page.locator('#cu-close').evaluate(n=>{const r=n.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;}),'Back to items remains visible on a 1366 by 768 counter screen');
  ok(await page.locator('#cu-print-zebra').evaluate(n=>{const r=n.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;}),'Small-sticker print action is visible without scrolling on the counter screen');
  await page.screenshot({path:'output/playwright/retail-label-size-2x1.png'});
  await page.locator('#cu-stock-size-confirmed').check();ok(await page.locator('#cu-print-zebra').isEnabled(),'Confirming the loaded 2 by 1 stock enables one explicit print');
  await page.locator('#cu-print-zebra').click();await idle();let after=await state();
  ok(after.spools.length===1&&after.spools[0].zpl.includes('^PW406')&&after.spools[0].zpl.includes('^LL203'),'One explicit action queues exactly one 2 by 1 fake Zebra label');
  ok(printBodies.length===1&&printBodies[0].stockSizeConfirmed===true,'The explicit print sends the loaded-stock confirmation to the server');
  ok(await page.locator('#cu-print-zebra').isDisabled(),'A completed print stays disabled to prevent accidental second copies');
  ok(after.shipping.widthInches===4&&after.shipping.heightInches===6,'Retail sticker size never rewrites 4 by 6 shipping settings');
  const medium=await select('2.25x1.25');
  ok(medium?.widthInches===2.25&&medium.heightInches===1.25,'The 2.25 by 1.25 choice prepares its own label dimensions');
  ok(!await page.locator('#cu-stock-size-confirmed').isChecked()&&await page.locator('#cu-print-zebra').isDisabled(),'Changing sticker size clears the previous stock confirmation and blocks printing');
  const large=await select('3x2');
  ok(large?.widthInches===3&&large.heightInches===2,'The 3 by 2 choice prepares its own label dimensions');
  await page.locator('#cu-close').click();await page.locator('#ri-add-item').waitFor();await openItem('Synthetic greeting card');
  ok(await page.locator('#cu-retail-label-size').inputValue()==='3x2','The same register remembers its last selected retail sticker size');
  ok(!await page.locator('#cu-stock-size-confirmed').isChecked(),'Opening a different item never carries over a stock confirmation');
  const peerContext=await context.browser().newContext({viewport:{width:1366,height:768}});try{
   await peerContext.route('**/*',route=>{if(new URL(route.request().url()).origin===origin)return route.continue();blocked.push(route.request().url());return route.abort();});const peer=await peerContext.newPage();peer.on('pageerror',e=>errors.push(e.message));await peer.goto(origin+'/');await peer.locator('#fast-more-summary').waitFor();if(!await peer.locator('#settings-button').isVisible())await peer.getByText('More tools',{exact:true}).click();await peer.locator('#settings-button').click();await peer.locator('#unlock-pin').fill('824691');await peer.getByRole('button',{name:'Unlock settings',exact:true}).click();await peer.getByRole('navigation',{name:'Store setting categories',exact:true}).waitFor();await peer.evaluate(async()=>{await(await import('/register-ui.mjs')).openInventory();});await peer.locator('#ri-add-item').waitFor();await peer.locator('#ri-search').fill('Synthetic greeting card');await peer.locator('#ri-items .ri-item').filter({hasText:'Synthetic greeting card'}).getByRole('button',{name:'Print barcode sticker',exact:true}).click();await peer.waitForFunction(()=>document.getElementById('cu-dialog')?.getAttribute('aria-busy')==='false');
   ok(await peer.locator('#cu-retail-label-size').inputValue()==='4x6','A separate register browser starts with its own label-size choice');
   ok(!await peer.locator('#cu-stock-size-confirmed').isChecked(),'A separate register browser never inherits another register stock confirmation');
  }finally{await peerContext.close();}
  ok(await page.locator('#cu-retail-label-size').inputValue()==='3x2','Another register browser does not change this register’s remembered size');
  await page.locator('#cu-close').click();await page.locator('#ri-add-item').waitFor();await openItem('Synthetic long barcode item');await select('2x1');
  await page.locator('#cu-error').waitFor({state:'visible'});ok((await page.locator('#cu-error').innerText()).toLowerCase().includes('barcode')&&(await page.locator('#cu-print-zebra').count()===0||await page.locator('#cu-print-zebra').isDisabled()),'A barcode that cannot fit a small sticker shows a clear error and cannot print');
  ok(await page.locator('#cu-label-barcode').inputValue()==='ABCDEFGHIJKLMNOPQRSTUVWX','An overlong small-label barcode is kept exactly instead of being truncated');
  await select('4x6');await page.locator('#cu-print-zebra').waitFor();ok(await page.locator('#cu-error').isHidden()&&!await page.locator('#cu-stock-size-confirmed').isChecked(),'Choosing a wider sticker recovers without changing the saved product');
  await page.setViewportSize({width:620,height:900});await page.evaluate(()=>{document.documentElement.dataset.counterTheme='dark';document.documentElement.dataset.counterLarge='true';});
  ok(await page.locator('#cu-dialog').evaluate(n=>n.scrollWidth<=n.clientWidth+1),'Large-text dark retail sticker tools fit a narrow screen without horizontal overflow');
  ok(await page.locator('.cu-preview-caption').evaluate(n=>{const rgb=v=>v.match(/[\d.]+/g).slice(0,3).map(Number),luma=v=>rgb(v).map(c=>{c/=255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;}).reduce((s,c,i)=>s+c*[.2126,.7152,.0722][i],0),foreground=luma(getComputedStyle(n).color),background=luma(getComputedStyle(n.parentElement).backgroundColor);return (Math.max(foreground,background)+.05)/(Math.min(foreground,background)+.05)>=4.5;}),'Dark-mode sticker preview caption keeps readable text contrast');
  await page.locator('#cu-dialog').evaluate(n=>n.scrollTop=n.scrollHeight);ok(await page.locator('#cu-close').evaluate(n=>{const r=n.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;}),'Back to items stays reachable while a narrow sticker dialog is scrolled');
  await page.screenshot({path:'output/playwright/retail-label-size-dark.png'});
  after=await state();ok(after.catalogHash===after.originalCatalogHash,'Size selection and label printing leave product prices, barcodes and stock unchanged');
  ok(Object.keys(after.sales).length===0&&after.counters.purchases===0&&after.counters.blockedExternalRequests===0,'Sticker workflow creates no sale, carrier purchase or external request');
  ok(after.spools.length===1&&after.spools[0].printerName.includes('ISOLATED QA'),'Only the explicit fake local printer was used once');
  ok(errors.length===0,'Retail sticker flow has no uncaught browser errors');ok(blocked.length===0,'Browser stayed entirely inside the allocated memory fixture');
  const result={passed:checks.length,checks,errors,blocked,isolated:true,physicalPrints:0,fixturePort:fixture.port};context.__retailLabelResult=result;return result;
 }catch(error){context.__retailLabelResult={passed:checks.length,failed:1,error:error.message,checks,errors,blocked,isolated:true};await page.screenshot({path:'output/playwright/retail-label-size-failure.png'}).catch(()=>{});throw error;}
}
