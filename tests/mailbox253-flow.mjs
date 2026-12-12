async page=>{
 const counterNav = page.context().counterNavigation;
 const context=page.context(),f=context.__mailbox253Fixture,result={passed:0,failed:0,controlledPassed:0,checks:[],errors:[],blocked:[],palettes:[],actualFullApp:true,memoryOnly:true,realStoreTouched:false};context.__mailbox253Result=result;
 const ok=(v,label)=>{if(!v)throw Error(label);result.passed++;result.checks.push(label);};
 await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===f.origin||u.protocol==='data:')return route.continue();result.blocked.push(u.origin);return route.abort();});page.on('pageerror',e=>result.errors.push(e.message));page.setDefaultTimeout(10000);
 const call=(path,payload)=>page.evaluate(async({path,payload})=>await(await import('/connected.mjs')).api(path,payload,payload===undefined?'GET':'POST'),{path,payload}),stats=()=>call('/api/mailbox253/status'),wall=()=>page.locator('#mw-wall'),door=n=>page.locator('#mw-grid [data-mailbox-id="'+f.info.boxes[n]+'"]');
 async function open(){await counterNav.open(page,'mailboxes');await wall().waitFor();}
 async function back(){await page.getByRole('button',{name:'Back to mailboxes',exact:true}).click();await wall().waitFor();}
 const palette=()=>page.locator('#mw-grid .mw-door').evaluateAll(nodes=>{
  const rgb=s=>(s.match(/[\d.]+/g)||[]).map(Number).slice(0,3),mix=(a,b,t)=>a.map((x,i)=>x*t+b[i]*(1-t)),lum=c=>c.map(n=>{n/=255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4;}).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0),ratio=(a,b)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
  const grid=rgb(getComputedStyle(nodes[0].parentElement).backgroundColor);
  return nodes.map(n=>{const s=getComputedStyle(n),badge=n.querySelector('.mw-status'),face=n.querySelector('.mw-door-face'),number=n.querySelector('.mw-number'),bs=getComputedStyle(badge),fs=getComputedStyle(face),ns=getComputedStyle(number),opacity=Number(s.opacity)||1;return {id:n.dataset.mailboxId,status:n.dataset.status,visual:n.dataset.visualStatus,tile:s.backgroundColor,face:fs.backgroundColor,edge:s.borderTopColor,text:badge.textContent,statusContrast:ratio(mix(rgb(bs.color),grid,opacity),mix(rgb(bs.backgroundColor),grid,opacity)),numberContrast:ratio(mix(rgb(ns.color),grid,opacity),mix(rgb(fs.backgroundColor),grid,opacity))};});
 });
 try{
  await page.setViewportSize({width:1440,height:1000});await page.locator('#staff-entry-dialog').waitFor();await page.locator('#staff-entry-person').selectOption(f.people[0].id);await page.locator('#staff-entry-pin').fill(f.people[0].pin);await page.locator('#staff-entry-submit').click();await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});await open();
  ok(await page.locator('#staff-current-name').innerText()===f.people[0].name,'Mailbox status colors are available through the actual employee PIN flow');
  ok(await page.locator('#mw-grid .mw-door').count()===24,'Every physical mailbox remains in its saved position');
  const projection=await call('/api/mail-services/mailbox-wall'),box=n=>projection.mailboxes.find(b=>b.id===f.info.boxes[n]);
  ok(box('011').daysUntilDue===1&&box('012').daysUntilDue===7&&box('013').daysUntilDue===8,'The displayed renewal categories use authoritative store-calendar days');
  ok(await door('001').getAttribute('data-visual-status')==='available'&&(await door('001').innerText()).includes('Available'),'An open mailbox is clearly labeled Available');
  ok(await door('002').getAttribute('data-visual-status')==='rented'&&(await door('002').innerText()).includes('Occupied'),'A current rental is clearly labeled Occupied');
  ok(await door('011').getAttribute('data-visual-status')==='renewal_soon'&&await door('012').getAttribute('data-visual-status')==='renewal_soon','Renewals due in1through7days have their own visual state');
  ok(await door('013').getAttribute('data-visual-status')==='rented','A rental due in8days stays in the ordinary occupied state');
  ok(await door('011').getAttribute('data-status')==='rented'&&box('011').status==='rented','Renewal coloring does not change actual rental or availability status');
  ok((await door('011').locator('.mw-status').innerText())==='Renewal soon'&&(await door('011').getAttribute('aria-label')).includes(box('011').endDate),'Renewal soon has a written label and an accessible renewal date');
  ok(await door('003').getAttribute('data-visual-status')==='renewal_due'&&await door('004').getAttribute('data-visual-status')==='renewal_due','Overdue and due-today mailboxes keep the more urgent renewal-due state');
  ok(box('014').renewalSoon===true&&await door('014').getAttribute('data-visual-status')==='payment_needed','A payment issue takes precedence over an approaching renewal');
  ok(await door('006').getAttribute('data-visual-status')==='payment_review'&&(await door('006').innerText()).includes('Payment'),'A refunded payment remains a clear payment-review issue');
  ok(await door('007').getAttribute('data-visual-status')==='inactive'&&await door('007').isDisabled(),'An inactive mailbox remains disabled and distinct');
  ok(await page.locator('.mw-legend[role=list] .mw-key').count()===5&&(await page.locator('.mw-legend').innerText()).includes('Renewal soon'),'A five-color written legend includes renewal soon');
  ok(await page.locator('#mw-wall').evaluate(n=>!!(n.querySelector('.mw-legend').compareDocumentPosition(n.querySelector('#mw-grid'))&Node.DOCUMENT_POSITION_FOLLOWING))&&(await wall().innerText()).includes('Renewal soon = due within 7 days.'),'The legend and seven-day explanation appear above the mailbox map');
  const order=await page.locator('#mw-grid .mw-door').evaluateAll(ns=>ns.map(n=>n.dataset.mailboxId));await page.locator('#mw-status-filter').selectOption('renewal_soon');
  ok(await door('011').evaluate(n=>!n.classList.contains('mw-muted'))&&await door('012').evaluate(n=>!n.classList.contains('mw-muted'))&&await door('014').evaluate(n=>n.classList.contains('mw-muted')),'The Renewal soon filter highlights only that clear status, keeping payment issues separate');
  ok(await door('007').evaluate(n=>n.classList.contains('mw-muted')&&Number(getComputedStyle(n).opacity)<.5),'An inactive nonmatching box dims with the other filtered-out mailboxes');
  ok(JSON.stringify(order)===JSON.stringify(await page.locator('#mw-grid .mw-door').evaluateAll(ns=>ns.map(n=>n.dataset.mailboxId))),'Filtering preserves the physical mailbox wall positions');await page.locator('#mw-status-filter').selectOption('all');
  for(const theme of ['light','dark']){
   await page.evaluate(theme=>document.documentElement.dataset.counterTheme=theme,theme);await page.waitForTimeout(80);const colors=await palette(),by=n=>colors.find(c=>c.id===f.info.boxes[n]);result.palettes.push({theme,colors});
   if(theme==='light')result.ruleProof=await door('001').evaluate(n=>{const rows=[];function scan(rules,href){for(const r of rules){if(r.selectorText){try{if(n.matches(r.selectorText)&&(r.style.background||r.style.backgroundColor))rows.push({href,selector:r.selectorText,css:r.style.cssText});}catch{}}else if(r.cssRules&&(!r.conditionText||!r.media||matchMedia(r.conditionText).matches))scan(r.cssRules,href);}}for(const sheet of document.styleSheets){try{scan(sheet.cssRules,sheet.href);}catch{}}return {inline:n.getAttribute('style'),rows};});
   ok(new Set(['001','002','011','003','007'].map(n=>by(n).tile)).size===5,'All five mailbox tile colors stay distinct in '+theme+' mode');
   ok(colors.every(c=>c.statusContrast>=4.5&&c.numberContrast>=3),'Every status label and mailbox number has readable contrast in '+theme+' mode');
   ok(by('003').face===by('005').face&&by('005').face===by('006').face&&by('006').face===by('014').face,'Overdue and payment issues share the urgent color in '+theme+' mode');
   await door('011').hover();ok(await door('011').evaluate(n=>getComputedStyle(n).backgroundColor)!==by('002').tile,'Hovering keeps renewal soon visually distinct in '+theme+' mode');
   await door('011').focus();await page.keyboard.press('Tab');await page.keyboard.press('Shift+Tab');ok(await door('011').evaluate(n=>n.matches(':focus-visible')&&getComputedStyle(n).outlineStyle!=='none'),'Keyboard focus is clearly visible in '+theme+' mode');
   await page.locator('#mw-grid').scrollIntoViewIfNeeded();await page.screenshot({path:'output/playwright/mailbox253-'+theme+'.png'});
  }
  ok(result.palettes.every(p=>{const color=n=>p.colors.find(c=>c.id===f.info.boxes[n]).face.match(/[0-9.]+/g).map(Number),g=color('001'),b=color('002'),a=color('011'),r=color('003'),x=color('007');return g[1]>g[0]&&g[1]>g[2]&&b[2]>b[0]&&b[2]>b[1]&&a[0]>a[1]&&a[1]>a[2]&&r[0]>r[1]&&r[0]>r[2]&&Math.max(...x)-Math.min(...x)<=25;}),'Both themes use green available, blue occupied, amber soon, red attention and neutral gray inactive');
  const wallSearch=page.locator('#mw-search'),wallFilter=page.locator('#mw-status-filter');
  const focused=locator=>locator.evaluate(n=>n===document.activeElement);
  const idle=()=>page.waitForFunction(()=>document.querySelector('#ms-dialog')?.getAttribute('aria-busy')!=='true');
  const failRead=route=>route.fulfill({status:503,json:{error:'Synthetic mailbox read interrupted'}});
  await wallFilter.selectOption('rented');
  await wallSearch.fill('renter');
  await wallSearch.press('Enter');
  ok(await focused(door('002')),'Enter reaches the first matching rented door');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  ok(await focused(door('010')),'Tab skips muted doors without changing the wall layout');
  await page.keyboard.press('End');
  ok(await focused(door('018')),'End focuses the last matching renter');
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  ok(await focused(door('010')),'Arrow keys travel between matching doors in physical order');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.route('**/api/mail-services/leases/'+f.info.leases['002'],failRead,{times:1});
  await page.keyboard.press('Enter');
  await page.locator('#ms-error').waitFor();
  await idle();
  ok(await wallSearch.inputValue()==='renter' && await door('002').isEnabled(),
    'A failed rental read leaves the wall and its search available for retry');
  await door('002').click();
  await page.locator('#ms-rental-next').waitFor();
  await page.route('**/api/mail-services/mailbox-wall',failRead,{times:1});
  await page.getByRole('button',{name:'Back to mailboxes',exact:true}).click();
  const retryWall=page.getByRole('button',{name:'Retry opening mailbox wall',exact:true});
  await retryWall.waitFor();
  await idle();
  ok(await retryWall.isEnabled() && !await page.getByText('Opening your mailbox wall…',{exact:true}).count(),
    'A failed return trip offers a wall retry instead of an endless loading message');
  await retryWall.click();
  await wall().waitFor();
  await idle();
  ok(await wallFilter.inputValue()==='rented' && await wallSearch.inputValue()==='renter' && await focused(door('002')),
    'Retry restores the previous tenant search and focuses the original rental');
  await page.screenshot({path:'output/playwright/mailbox253-return-focus.png'});
  await page.locator('#ms-mailbox-view-list').click();
  await idle();
  ok(await page.locator('#ms-mailbox-search').inputValue()==='renter' &&
    await page.locator('.ms-mailbox-filters [data-filter=rented]').getAttribute('aria-pressed')==='true',
    'Switching to the list preserves the renter query and matching status filter');
  await page.locator('#ms-mailbox-view-wall').click();
  await wall().waitFor();
  await idle();
  ok(await wallSearch.inputValue()==='renter' && await wallFilter.inputValue()==='rented' && await focused(wallSearch),
    'Switching back to the wall restores the matching doors and focuses search');
  await page.locator('#mw-clear-search').click();
  await page.locator('#ms-new-lease').click();
  const choices=await page.locator('#ms-lease-mailbox option').evaluateAll(options=>options.map(option=>option.value));
  ok(choices.includes(f.info.boxes['001'])&&!choices.includes(f.info.boxes['017']),'The rental form offers available boxes with saved prices and skips unpriced sizes');
  await back();
  await page.locator('#ms-mailbox-view-list').click();
  const unpriced=page.locator('#ms-mailbox-list article').filter({has:page.getByRole('heading',{name:'Mailbox 017',exact:true})});
  await unpriced.waitFor();
  for(const theme of ['light','dark']){
   await page.evaluate(theme=>document.documentElement.dataset.counterTheme=theme,theme);
   const readable=await page.locator('#ms-mailbox-list .ms-badge').evaluateAll(badges=>{
    const luminance=color=>color.match(/[\d.]+/g).slice(0,3).map(n=>{
     n/=255;
     return n<=.04045?n/12.92:((n+.055)/1.055)**2.4;
    }).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
    return badges.length>0 && badges.every(b=>{
     const style=getComputedStyle(b),a=luminance(style.color),c=luminance(style.backgroundColor);
     return (Math.max(a,c)+.05)/(Math.min(a,c)+.05)>=4.5;
    });
   });
   ok(readable,'Mailbox occupancy, renewal and payment badges stay legible in '+theme+' mode');
  }
  const listSearch=page.locator('#ms-mailbox-search'),includeClosed=page.locator('#ms-mailbox-include-closed');
  const historyStatus=page.locator('#ms-mailbox-search-status');
  const former=page.locator('#ms-mailbox-list .ms-record').filter({hasText:'Synthetic former tenant'});
  const openFormer=former.getByRole('button',{name:'Open rental',exact:true});
  const backToList=async()=>{
   await page.getByRole('button',{name:'Back to mailboxes',exact:true}).click();
   await listSearch.waitFor();
   await idle();
  };
  await listSearch.fill('former');
  await includeClosed.check();
  await openFormer.waitFor();
  ok(await page.locator('.ms-mailbox-filters [data-filter=all]').innerText()==='All mailboxes · 1',
    'Filter counts include matching closed tenants and exclude nonmatching mailboxes');
  await openFormer.click();
  await backToList();
  ok(await listSearch.inputValue()==='former' && await includeClosed.isChecked() && await focused(openFormer),
    'Back reloads closed rentals and restores the exact prior tenant and controls');
  await page.route('**/api/mail-services/search',failRead,{times:1});
  await listSearch.fill('former tenant');
  ok(!await former.count(),'Typing a narrower search immediately retires the previous closed-rental buttons');
  await listSearch.press('Enter');
  await historyStatus.filter({hasText:'could not load'}).waitFor();
  ok(!await former.count() && await focused(listSearch),'An interrupted history search keeps the query ready to retry without stale matches');
  await listSearch.press('Enter');
  await openFormer.waitFor();
  ok(!await historyStatus.filter({hasText:'could not load'}).count(),'Retry reloads closed tenants and retires the earlier error');
  let release;
  const held=new Promise(resolve=>{release=resolve;});
  await page.route('**/api/mail-services/search',async route=>{await held;await failRead(route);},{times:1});
  const started=page.waitForRequest('**/api/mail-services/search'),finished=page.waitForResponse('**/api/mail-services/search');
  try{
   await listSearch.press('Enter');
   await started;
   await listSearch.fill('current renter');
   await listSearch.press('Enter');
   await historyStatus.filter({hasText:'Closed rentals included'}).waitFor();
  }finally{release();}
  await (await finished).finished();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const rented=page.locator('.ms-mailbox-filters [data-filter=rented]');
  await rented.click();
  const currentRental=page.locator('#ms-mailbox-list .ms-record').filter({hasText:'Synthetic current renter'}).getByRole('button',{name:'Open rental'});
  ok(await currentRental.isVisible() && !await page.locator('#ms-error').isVisible() &&
    !(await historyStatus.innerText()).includes('could not load'),'A late failed search cannot cover the next tenant with an obsolete error');
  await currentRental.click();
  await backToList();
  ok(await rented.getAttribute('aria-pressed')==='true' && await listSearch.inputValue()==='current renter' && await focused(currentRental),
    'The list keeps the search, active status filter and keyboard position after reviewing a rental');
  await page.screenshot({path:'output/playwright/mailbox253-list-search.png'});
  await currentRental.click();
  await page.locator('#ms-rental-next').waitFor();
  await page.locator('#ms-switch-employee').click();
  await page.locator('#staff-entry-dialog').waitFor();
  await page.locator('#staff-entry-person').selectOption(f.people[1].id);
  await page.locator('#staff-entry-pin').fill(f.people[1].pin);
  await page.locator('#staff-entry-submit').click();
  await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});
  await page.locator('#ms-rental-next').waitFor();
  await backToList();
  ok(!await listSearch.inputValue() && !await includeClosed.isChecked() && await rented.getAttribute('aria-pressed')==='false',
    'Changing employees clears the previous mailbox search and closed-rental selection');
  ok((await unpriced.innerText()).includes('Rental price needed')&&!await unpriced.getByRole('button',{name:'Rent this mailbox',exact:true}).count(),'The mailbox list explains why an unpriced mailbox cannot be rented yet');
  await page.locator('#ms-mailbox-view-wall').click();await wall().waitFor();
  await door('018').click();await page.locator('#ms-rental-next').waitFor();
  ok((await page.locator('#ms-content').innerText()).includes('Rental price needed to renew')&&!await page.getByRole('button',{name:'Renew rental',exact:true}).count()&&!(await page.locator('#ms-rental-next').innerText()).includes('Future renewal plan'),'An active rental with a retired price stays visible and directs staff to the owner');
  await back();
  await door('001').click();await page.locator('#ms-lease-mailbox').waitFor();ok(await page.locator('#ms-lease-mailbox').inputValue()===f.info.boxes['001'],'Choosing an available mailbox opens that exact rental form without saving');await back();
  await door('002').click();await page.getByRole('button',{name:'Back to mailboxes',exact:true}).waitFor();ok((await page.locator('#ms-dialog').innerText()).includes('Synthetic current renter'),'Choosing an occupied mailbox opens its existing customer rental');await back();
  await page.setViewportSize({width:620,height:900});await page.evaluate(()=>document.documentElement.dataset.counterLarge='true');ok(await page.locator('#ms-dialog').evaluate(n=>n.scrollWidth<=n.clientWidth+1),'The mailbox legend and map keep a narrow large-text window inside the dialog');
  const s=await stats();ok(JSON.stringify(s.original)===JSON.stringify(s.preserved),'Color views, filters and opening boxes leave rentals, subscriptions, payments and saved records unchanged');ok(s.external===0&&s.deviceCalls===0&&s.wallWrites===0,'Mailbox color checks use no outside service, printer or saved layout write');ok(result.errors.length===0&&result.blocked.length===0,'The mailbox workflow has no browser errors or outside requests');
 }catch(e){result.failed++;result.error=e.stack;await page.screenshot({path:'output/playwright/mailbox253-failure.png',fullPage:true});}return result;
}
