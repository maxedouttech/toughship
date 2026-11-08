async page=>{
 let stage='opening';try{
 page.setDefaultTimeout(10000);
 const fixture=page.context().__labelProofFixture;if(!fixture?.memoryOnly||[4173,4174].includes(fixture.port))throw Error('Disposable fixture required');const checks=[],controlledChecks=[],errors=[],blocked=[],ok=(v,s)=>{if(!v)throw Error(s);checks.push(s);};page.on('pageerror',e=>errors.push(e.message));await page.context().route('**/*',route=>{const url=new URL(route.request().url());if(url.origin===fixture.origin||url.protocol==='data:')return route.continue();blocked.push(url.origin);return route.abort();});await page.setViewportSize({width:1366,height:1000});await page.goto(fixture.origin);await page.locator('#station-returns').waitFor({state:'attached'});await page.locator('#staff-entry-person').selectOption(fixture.staffId);await page.locator('#staff-entry-pin').fill('246810');await page.locator('#staff-entry-submit').click();await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});
 if(!await page.locator('#station-returns').isVisible())await page.locator('#fast-more-tools > summary').click();await page.locator('#station-returns').click();await page.locator('#rd-history').click();await page.locator('#rd-history-results button').first().click();await page.locator('#operations-dialog').waitFor();await page.getByRole('button',{name:'Print drop-off receipt',exact:true}).waitFor();
 ok((await page.locator('#operations-dialog').innerText()).includes('20 boxes'),'Actual saved return opens all20physical boxes');
 await page.evaluate(()=>{window.__labelProofNativePrints=0;window.print=()=>window.__labelProofNativePrints++;document.documentElement.dataset.counterTheme='dark';document.documentElement.dataset.counterLarge='true';});
 const receipts=[];
 const paperOptions=['letter','4x6','80mm','58mm'];
 for(const [paperIndex,paper] of paperOptions.entries()){
  await page.locator('#ops-custodyPaper').selectOption(paper);
  await page.getByRole('button',{name:'Print drop-off receipt',exact:true}).click();
  await page.waitForFunction(expected=>window.__labelProofNativePrints===expected,paperIndex+1);
  const receipt=page.locator('#ops-custody-receipt');
  await receipt.waitFor({state:'attached'});
  const text=await receipt.innerText();
  ok(fixture.trackingNumbers.every(number=>text.includes(number)),paper+' receipt contains every box tracking number');
  ok(text.includes('Received by: '+fixture.staffName),paper+' receipt shows the saved original employee');
  await page.emulateMedia({media:'print'});
  const note=receipt.locator('.ops-custody-notes');
  ok(await note.isVisible()&&(await note.innerText()).includes('does not confirm carrier acceptance')&&
   (await note.innerText()).includes('does not confirm a refund')&&text.includes('Amazon'),paper+' prints the store custody and retailer notes');
  ok(await receipt.locator('tbody tr').count()===fixture.trackingNumbers.length,paper+' keeps a separate tracking row for every box');
  await page.pdf({path:'output/pdf/returns-label-proof-'+paper+'.pdf',preferCSSPageSize:true,printBackground:true});
  await page.screenshot({path:'output/playwright/returns-label-proof-'+paper+'-print.png',fullPage:true});
  receipts.push({paper,text,trackingCount:fixture.trackingNumbers.length});
  await page.emulateMedia({media:'screen'});
  await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
  ok(!await receipt.count(),'Afterprint removes the transient '+paper+' receipt and restores the app');
 }


 stage='cancel';ok(await page.locator('#ops-staff').inputValue()===fixture.staffName.slice(0,40),'Return work uses the authenticated employee without retyped initials');await page.locator('#ops-return-options > summary').click();await page.locator('#ops-returnCancelConfirmed').check();await page.locator('#ops-return-cancel').click();await page.waitForFunction(()=>/cancelled/i.test(document.querySelector('#operations-dialog .ops-record-heading')?.textContent||''));ok(!await page.locator('#ops-return-cancel').count(),'Cancel closes the saved return without offering another cancel or carrierhandoff');await page.locator('#ops-custodyPaper').selectOption('letter');await page.getByRole('button',{name:'Print drop-off receipt',exact:true}).click();await page.waitForFunction(expected=>window.__labelProofNativePrints===expected,paperOptions.length+1);const cancelledText=await page.locator('#ops-custody-receipt').innerText();ok(cancelledText.includes('CANCELLED')&&cancelledText.includes('Do not use this copy as an active drop-off receipt.'),'Cancelled receipt clearly identifies the closed receive record');await page.emulateMedia({media:'print'});await page.pdf({path:'output/pdf/returns-label-proof-cancelled-letter.pdf',preferCSSPageSize:true,printBackground:true});await page.emulateMedia({media:'screen'});await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));ok(!await page.locator('#ops-custody-receipt').count(),'Cancelled receipt cleanup restores its closedrecord view');
 stage='label import';await page.locator('#operations-dialog .ops-close').click();if(!await page.locator('#station-returns').isVisible())await page.locator('#fast-more-tools > summary').click();await page.locator('#station-returns').click();await page.locator('#rd-label').click();await page.locator('#rd-import').click();await page.locator('#imported-labels-dialog').waitFor();await page.locator('#il-file').setInputFiles({name:'SAMPLE-two-Code128-labels.pdf',mimeType:'application/pdf',buffer:Buffer.from(fixture.pdfBase64,'base64')});await page.waitForFunction(()=>document.getElementById('imported-labels-dialog').getAttribute('aria-busy')==='false');
 ok(await page.locator('.il-label-pages canvas').count()===2,'Actual return label importer renders both original Code128 PDF pages');ok(await page.locator('.il-label-pages canvas').evaluateAll(nodes=>nodes.every(n=>n.width===812&&n.height===1218)),'Imported Code128 pages keep exact203dpi4x6bitmapgeometry');
 for(let i=0;i<2;i++){const downloadPromise=page.waitForEvent('download');await page.evaluate(index=>{const canvas=document.querySelectorAll('.il-label-pages canvas')[index],a=document.createElement('a');a.href=canvas.toDataURL('image/png');a.download='sample-raster-'+index+'.png';a.click();},i);const download=await downloadPromise;await download.saveAs('output/playwright/returns-label-proof-native-raster-'+(i+1)+'.png');}
 const stats=()=>page.evaluate(async()=>await(await fetch('/api/qa-label-proof/status')).json());
 ok((await stats()).prints===0,'Importing and rendering real barcode pixels never auto-prints');
 stage='match pages before printing';
 await page.locator('#il-print').click();
 ok((await stats()).prints===0&&await page.locator('#il-match-page-1').getAttribute('aria-invalid')==='true','Printing with blank matches focuses the first page and queues nothing');
 const [first,second]=fixture.labelTrackingNumbers;
 await page.locator('#il-match-page-1').fill(first);
 await page.locator('#il-match-page-2').fill(first);
 await page.locator('#il-print').click();
 ok((await stats()).prints===0&&await page.locator('#il-match-page-2').getAttribute('aria-invalid')==='true','The same number cannot be printed for two label pages');
 await page.locator('#il-match-page-2').fill(second);
 await page.locator('#il-print').click();
 await page.waitForFunction(()=>document.getElementById('imported-labels-dialog').getAttribute('aria-busy')==='false');
 ok((await stats()).prints===2,'One explicit match and print queues both pages through the real API and fake Windows boundary');
 ok(await page.locator('#il-print').isDisabled(),'A second full label group stays blocked until staff check the printer');
 ok(await page.locator('#il-match-page-1').inputValue()===first&&await page.locator('#il-match-page-2').inputValue()===second,'Printing keeps the reviewed match for each preview');
 await page.locator('#il-use-matches').click();
 await page.locator('#imported-labels-dialog').waitFor({state:'hidden'});
 ok((await page.locator('#rd-boxes li').first().innerText()).includes(first)&&(await page.locator('#rd-boxes li').nth(1).innerText()).includes('Page 2'),'Each reviewed page returns to its own box and tracking number');
 await page.locator('#rd-label-checked').check();
 await page.locator('#rd-save').click();
 await page.locator('#rc-add-printing').click();
 ok(await page.locator('#rc-print-quantity').inputValue()==='2','The same return suggests its two labels for reviewed printing fees');
 const final=await page.evaluate(async()=>await(await fetch('/api/qa-label-proof/status')).json());
 ok(final.prints===2&&final.records[0].attempts===1,'Matching and receiving the two pages never prints or retries the existing job');
 const count=await page.evaluate(()=>window.__labelProofNativePrints);if(count!==paperOptions.length+1)throw Error('Expected a print request for every selected receipt surface');controlledChecks.push('Each explicit receipt selection reaches the controlled browser print boundary without native printing');
 ok(errors.length===0&&blocked.length===0,'Receipt views have no browser exception or outbound request');const result={passed:checks.length,checks,controlledPassed:controlledChecks.length,controlledChecks,receipts,errors,blocked,memoryOnly:true,physicalPrinting:false};page.context().__labelProofResult=result;return result;
 }catch(error){await page.screenshot({path:'output/playwright/returns-label-proof-failure.png'});throw Error(stage+': '+error.message);}
}
