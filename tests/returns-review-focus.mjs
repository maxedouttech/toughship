async page=>{
 const counterNav = page.context().counterNavigation;
 const context=page.context(),fixture=context.__returnsFixture,node=fixture?.nodes?.find(n=>n.kind==='front'),checks=[],errors=[],blocked=[];
 if(!fixture?.memoryOnly||!node||['4173','4174'].includes(String(node.port)))throw Error('Disposable returns fixture required');
 const ok=(value,text)=>{if(!value)throw Error(text);checks.push(text);},idle=()=>page.waitForFunction(()=>document.getElementById('returns-dialog')?.getAttribute('aria-busy')!=='true'),focused=id=>page.locator('#'+id).evaluate(n=>n===document.activeElement),visible=id=>page.locator('#'+id).evaluate(n=>{const r=(n.closest('label')||n).getBoundingClientRect(),head=document.querySelector('.rd-head').getBoundingClientRect();return r.top>=head.bottom&&r.bottom<=innerHeight;}),request=(path,payload)=>page.evaluate(async({path,payload})=>{const s=await fetch('/api/session').then(r=>r.json()),r=await fetch(path,{method:payload===undefined?'GET':'POST',headers:payload===undefined?{}:{'content-type':'application/json','x-csrf-token':s.csrfToken},...(payload===undefined?{}:{body:JSON.stringify(payload)})});return{status:r.status,body:await r.json()};},{path,payload});
 await context.route('**/*',route=>{const u=new URL(route.request().url());if(fixture.nodes.some(n=>n.origin===u.origin)||u.protocol==='data:')return route.continue();blocked.push(u.origin);return route.abort();});page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(10000);context.__returnsReview={passed:0,checks,errors,blocked};
 try{
  await page.setViewportSize({width:1366,height:700});await page.goto(node.origin+'/');
  await page.locator('#staff-entry-dialog').waitFor();
  await page.locator('#staff-entry-person').selectOption({label:'QA'});
  await page.locator('#staff-entry-pin').fill('135790');
  await page.locator('#staff-entry-submit').click();
  await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});
  await counterNav.open(page,'dropoffs');await page.locator('#rd-label').click();
  await page.locator('#rd-save').click();await idle();ok(await focused('rd-scan'),'Empty Receive moves directly to the missing tracking entry');ok((await page.locator('#rd-field-error').innerText()).includes('Scan at least one'),'The missing tracking instruction appears next to the scanner form');ok(await page.locator('#rd-scan').getAttribute('aria-invalid')==='true'&&(await page.locator('#rd-scan').getAttribute('aria-describedby')).split(' ').includes('rd-field-error'),'The field error is linked to the correct scanner input');
  await page.locator('#rd-scan').fill('9400111899223856986499');ok(!await page.locator('#rd-field-error').count(),'Correcting the input removes the previous error');await page.locator('#rd-scan').press('Enter');ok(await page.locator('#rd-boxes li').count()===1&&await page.locator('#rd-carrier').inputValue()==='','Ambiguous label scanning keeps one box while asking for its actual carrier');
  await page.locator('#rd-save').click();await idle();ok(await focused('rd-carrier')&&await visible('rd-carrier'),'A missing carrier receives visible focus below the sticky header');ok((await page.locator('#rd-field-error').innerText()).includes('carrier'),'The carrier instruction is beside the carrier fields');await page.locator('#rd-carrier').selectOption('usps');ok(!await page.locator('#rd-field-error').count(),'Selecting the carrier removes its old error');
  await page.locator('#rd-save').click();await idle();ok(await focused('rd-label-checked')&&await visible('rd-label-checked'),'An unchecked physical label review receives visible focus');await page.screenshot({path:'output/playwright/returns-review-check-needed.png'});ok(await page.locator('#rd-boxes li').count()===1,'Validation keeps the scanned box without asking for another scan');await page.locator('#rd-label-checked').check();
  ok(!await page.locator('#rd-staff').count() && (await page.locator('#rd-current-employee').innerText()).includes('QA'),
    'The signed-in receiver is identified without asking for duplicate initials');
  await page.locator('.rd-extra summary').click();await page.locator('#rd-note').fill('Unfinished synthetic note');await page.locator('#rd-close').click();await page.locator('#rd-keep').click();ok(await focused('rd-note')&&await page.locator('#rd-note').inputValue()==='Unfinished synthetic note','Keep entering details returns to the exact staff note being edited');
  await page.locator('#rd-scan').fill('9400111899223856986499');const before=await page.locator('#rd-add').boundingBox();await page.locator('#rd-scan').press('Enter');await idle();const after=await page.locator('#rd-add').boundingBox();ok(await focused('rd-scan')&&await page.locator('#rd-boxes li').count()===1,'Duplicate scanning returns to the scanner and preserves one physical box');ok(Math.abs(before.x-after.x)<2&&Math.abs(before.width-after.width)<2&&Math.abs(before.height-after.height)<2,'Scanner error wording does not resize or displace the Add box control within its row');await page.screenshot({path:'output/playwright/returns-review-duplicate-scan.png'});ok((await page.locator('#rd-field-error').getAttribute('id'))==='rd-field-error'&&!(await page.locator('#rd-field-error').innerText()).includes('940011'),'Error identifiers and instructions do not repeat customer tracking data');
  await page.locator('#rd-scan').fill('');await page.locator('#rd-save').click();await idle();await page.locator('#rd-receive-another').waitFor();const saved=(await request('/api/qa-returns/status')).body.results.at(-1).body.record;await page.locator('#rd-record').click();await page.locator('#operations-dialog').getByRole('button',{name:'Edit details',exact:true}).click();await page.locator('#returns-dialog').waitFor();ok((await page.locator('#returns-dialog .rd-body h3').first().innerText()).includes('Edit this saved return')&&(await page.locator('#rd-save').innerText()).includes('Save return changes'),'The heading and action both identify a saved return being edited');
  await page.locator('.rd-extra summary').click();
  await page.locator('#rd-note').fill('');
  await page.getByRole('button',{name:'Remove box 1'}).click();
  await page.locator('#rd-scan').fill('1');
  await page.locator('#rd-scan').fill('');
  await page.locator('#rd-close').click();
  ok(await page.locator('#rd-keep').isVisible() && await page.locator('#rd-boxes li').count()===0,
    'Removing the last saved box and clearing a partial replacement still protects unsaved corrections');
  await page.locator('#rd-keep').click();
  await page.locator('#rd-scan').fill(saved.trackingNumbers[0]);
  await page.locator('#rd-scan').press('Enter');
  await page.locator('#rd-customer').fill('Synthetic corrected name');await page.locator('#rd-close').click();ok((await page.locator('.rd-guard').innerText()).includes('saved return is unchanged')&&(await page.locator('#rd-discard').innerText()).includes('without saving changes'),'Leaving an edit explains unsaved corrections without pretending the package was never received');await page.locator('#rd-keep').click();ok(await focused('rd-customer'),'Keeping corrections returns to the exact customer field');await page.locator('#rd-label-checked').check();await page.locator('#rd-save').click();await idle();ok((await page.locator('#returns-dialog .rd-body h3').first().innerText()).includes('Return changes saved'),'An edited return confirms an update rather than a second receive');
  const updated=(await request('/api/operations/intakes/'+saved.id)).body.record;ok(updated.id===saved.id&&updated.customerName==='Synthetic corrected name'&&updated.trackingNumbers.length===1,'Saving corrections updates the original record without duplicating its package');
  const stats=(await request('/api/qa-returns/status')).body;ok(!stats.sales&&!stats.refunds&&!stats.tills&&!stats.external&&!stats.printers&&!stats.prints,'Validation, corrections and focused guidance do not charge, buy postage or print');ok(errors.length===0&&blocked.length===0,'The focused novice return workflow has no page error or external request');
  await page.screenshot({path:'output/playwright/returns-review-corrections-saved.png'});
  await page.locator('#rd-home').click();
  await page.locator('#rd-history').click();
  await idle();
  const query=page.locator('#rd-history-query'),matches=page.locator('#rd-history-results button');
  ok(await focused('rd-history-query') && await matches.count()>0,'Saved returns opens ready to scan with recent matches');
  await query.fill('Synthetic corrected name');
  ok(!await matches.count(),'Typing another customer immediately removes the previous result buttons');
  const searchPath='**/api/operations/search';
  let release;
  const held=new Promise(resolve=>{release=resolve;});
  await page.route(searchPath,async route=>{
    await held;
    await route.fulfill({json:{records:[updated],total:1}});
  },{times:1});
  const started=page.waitForRequest(searchPath),finished=page.waitForResponse(searchPath);
  try {
    await query.press('Enter');
    await started;
    await query.fill('No such return in this fixture');
  } finally { release(); }
  await (await finished).finished();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  ok(!await matches.count() && await focused('rd-history-query'),'A delayed result for an earlier customer cannot displace a new query');
  await page.route(searchPath,route=>route.fulfill({status:503,json:{error:'Synthetic lookup interruption'}}),{times:1});
  await query.fill(saved.trackingNumbers[0]);
  await query.press('Enter');
  await idle();
  ok(!await matches.count() && await focused('rd-history-query') &&
    (await page.locator('#rd-history-status').innerText()).includes('retry') && await query.inputValue()===saved.trackingNumbers[0],
    'An interrupted search keeps the tracking number for a keyboard retry without stale buttons');
  await query.press('Enter');
  await idle();
  ok(await matches.count()===1 && (await matches.innerText()).includes('Synthetic corrected name') &&
    (await matches.innerText()).includes('USPS') && await focused('rd-history-query') && !await page.locator('#rd-message').isVisible(),
    'Retry finds the right customer and carrier and restores scanner focus');
  ok(await query.evaluate(n=>{
    const search=n.getBoundingClientRect(),button=document.getElementById('rd-find').getBoundingClientRect();
    return Math.abs(search.bottom-button.bottom)<3 && document.querySelector('#rd-history-results button').getBoundingClientRect().bottom<=innerHeight;
  }),'The first saved return fits below the aligned search controls at 1366 × 700');
  await page.screenshot({path:'output/playwright/returns-review-saved-search.png'});
  await page.setViewportSize({width:320,height:840});
  ok(await page.locator('#returns-dialog').evaluate(n=>n.scrollWidth<=n.clientWidth+2),
    'The search field, button and matching package fit a narrow register');
  const result={passed:checks.length,checks,errors,blocked,memoryOnly:true,realStoreTouched:false};context.__returnsReview=result;return result;
 }catch(error){context.__returnsReview={passed:checks.length,failed:1,error:error.message,checks,errors,blocked,memoryOnly:true};await page.screenshot({path:'output/playwright/returns-review-failure.png'}).catch(()=>{});throw error;}
}
