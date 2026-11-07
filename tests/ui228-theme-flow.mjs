async page=>{
 const f=page.context().__ui226ToolsFixture,result={passed:0,failed:0,controlledPassed:0,checks:[],errors:[],blocked:[],palettes:[],geometry:[],memoryOnly:true,realStoreTouched:false};page.context().__ui226ToolsResult=result;
 const ok=(value,text)=>{if(!value)throw Error(text);result.passed++;result.checks.push(text);};
 await page.context().route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===f.origin||u.protocol==='data:')return route.continue();result.blocked.push(u.origin);return route.abort();});page.on('pageerror',e=>result.errors.push(e.message));page.setDefaultTimeout(10000);
 const call=(path,payload)=>page.evaluate(async({path,payload})=>await(await import('/connected.mjs')).api(path,payload,payload===undefined?'GET':'POST'),{path,payload});
 const refresh=()=>page.evaluate(async()=>await(await import('/connected.mjs')).refreshConnectedState({invalidateQuotes:false}));
 const more=async()=>{if(!await page.locator('#fast-more-tools').evaluate(n=>n.open))await page.locator('#fast-more-summary').click();};
 const manager=async()=>{await more();await page.locator('#settings-button').click();await page.waitForFunction(()=>document.getElementById('unlock-pin')?.getClientRects().length||document.getElementById('manager-settings')?.getClientRects().length);if(await page.locator('#unlock-pin').isVisible()){await page.locator('#unlock-pin').fill(f.ownerPin);await page.getByRole('button',{name:'Unlock settings',exact:true}).click();}await page.locator('#manager-settings').waitFor();};
 async function close(id){const d=page.locator('#'+id);const b=d.locator('button').filter({hasText:/^(Close|Back to counter)$/}).first();await b.click();await d.waitFor({state:'hidden'});}
 const sample=()=>page.evaluate(()=>{
  const pick=selector=>{const n=document.querySelector(selector);if(!n)return null;const s=getComputedStyle(n);return {background:s.backgroundColor,color:s.color,border:s.borderColor};};
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const ctx=canvas.getContext('2d');const rgb=color=>{ctx.clearRect(0,0,1,1);ctx.fillStyle=color;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data].slice(0,3);};const lum=c=>rgb(c).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
  const contrast=[];for(const selector of ['#staff-lock','#staff-switch','#manager-close','#manager-dialog .settings-overview-card','#weightLb','.cs-cart-open']){const n=document.querySelector(selector);if(!n?.getClientRects().length||n.disabled)continue;const s=getComputedStyle(n);if(s.backgroundColor==='rgba(0, 0, 0, 0)')continue;const a=lum(s.color),b=lum(s.backgroundColor);contrast.push({selector,ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)});}
  return {body:pick('body'),header:pick('.cs-topbar'),nav:pick('.cs-toolbar-band'),panel:pick('.package-box'),input:pick('#weightLb'),selected:pick('.cs-primary-nav .is-current'),dialog:pick('#manager-dialog'),card:pick('#manager-dialog .settings-overview-card'),contrast};
 });
 try{
  await page.setViewportSize({width:1366,height:950});await page.locator('#staff-entry-dialog').waitFor();await page.locator('#staff-entry-person').selectOption(f.people[0].id);await page.locator('#staff-entry-pin').fill(f.people[0].pin);await page.locator('#staff-entry-submit').click();await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});await call('/api/unlock',{pin:f.ownerPin});await refresh();
  await page.locator('#counter-recipient-name').fill('Synthetic theme draft');await page.locator('#station-step-2').click();await page.locator('#weightLb').fill('3');
  await manager();await page.locator('#settings-search').fill('company name');await page.locator('#settings-task-store-identity').click();await page.locator('#store-accent-blue').check();await page.locator('#store-identity-settings').getByRole('button',{name:'Save store look',exact:true}).click();await page.waitForFunction(()=>document.body.dataset.storeAccent==='blue');
  const saved=await call('/api/store-appearance');ok(saved.accent==='blue','Saving the real store color setting applies Harbor blue through the protected API');ok((await page.locator('.si-theme-help').innerText()).includes('whole counter'),'Store look explains that the theme covers the whole counter');
  await page.locator('#manager-close').click();ok(await page.locator('#counter-recipient-name').inputValue()==='Synthetic theme draft'&&await page.locator('#weightLb').inputValue()==='3','Changing the theme keeps the unfinished shipment and weight');
  for(const mode of ['light','dark']){
   const colors=[];
   for(const accent of ['default','blue','forest','plum','clay']){
    await manager();await page.locator('#settings-search').fill('');
    await page.evaluate(({mode,accent})=>{document.documentElement.dataset.counterTheme=mode;document.body.dataset.storeAccent=accent;},{mode,accent});
    await page.waitForTimeout(350);
    const palette=await sample();colors.push(palette);result.palettes.push({mode,accent,...palette});
    ok(palette.header.background!==palette.body.background&&palette.panel.background!==palette.body.background,accent+' '+mode+' keeps distinct page, header and package surfaces');
    ok(palette.contrast.length>=3&&palette.contrast.every(v=>v.ratio>=4.5),accent+' '+mode+' keeps text readable on employee, settings and sale controls');
    const settings=await sample();ok(settings.dialog.background===palette.body.background,accent+' '+mode+' colors the settings window from the same palette');
    await page.locator('#manager-close').click();
    await page.evaluate(({mode,accent})=>{document.documentElement.dataset.counterTheme=mode;document.body.dataset.storeAccent=accent;},{mode,accent});
    if(['blue','clay'].includes(accent)){await page.waitForTimeout(350);await page.screenshot({path:'output/playwright/ui228-theme-'+accent+'-'+mode+'.png'});}
   }
   for(const key of ['body','header','nav','panel','input'])ok(new Set(colors.map(c=>c[key]?.background)).size===5,'All five '+mode+' themes change '+key+' backgrounds, not just buttons');
  }
  for(const width of [1920,1366,1050,900,620,430,320]){
   await page.setViewportSize({width,height:950});await page.evaluate(()=>document.documentElement.dataset.counterTheme='light');
   const g=await page.locator('#counter-shell-topbar').evaluate(n=>{const r=n.getBoundingClientRect(),shown=x=>x.getClientRects().length&&getComputedStyle(x).visibility!=='hidden';const controls=[...n.querySelectorAll('button,summary')].filter(shown).map(x=>{const r=x.getBoundingClientRect();return {id:x.id,left:r.left,right:r.right,top:r.top,bottom:r.bottom,clipped:x.scrollWidth>x.clientWidth+3};});return {width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth+2,headBottom:r.bottom,controls,employee:[...n.querySelectorAll('#station-employee-name,.sg-identity-name,.sg-employee-name,.sg-identity strong')].some(shown)};});result.geometry.push(g);
   ok(!g.overflow&&g.controls.every(c=>c.left>=-1&&c.right<=width+1&&!c.clipped),'Top navigation fits '+width+'px without clipped buttons');
   await more();const menu=await page.locator('#cs-tools-content').evaluate(n=>{const r=n.getBoundingClientRect();return {left:r.left,right:r.right,overflow:n.scrollWidth>n.clientWidth+2};});ok(menu.left>=-1&&menu.right<=width+1&&!menu.overflow,'More tools fits '+width+'px');await page.locator('#fast-more-summary').click();
  }
  await page.setViewportSize({width:1366,height:950});await page.evaluate(()=>{document.documentElement.dataset.counterTheme='light';document.body.dataset.storeAccent='blue';});
  for(const [button,id]of [['station-reports','reports-hub-dialog'],['station-customers','ca-dialog'],['station-devices','device-check-dialog'],['station-inventory','retail-inventory-dialog'],['station-mailboxes','ms-dialog'],['station-utilities','cu-dialog']]){
   await more();await page.locator('#'+button).click();await page.locator('#'+id).waitFor();
   await page.waitForFunction(id=>[...document.querySelectorAll('#'+id+' .cw-heading-picture img')].every(i=>i.complete&&i.naturalWidth>0),id);const g=await page.locator('#'+id).evaluate(n=>({fits:n.scrollWidth<=n.clientWidth+2,polished:!!n.querySelector('.cw-workspace-head'),art:[...n.querySelectorAll('.cw-heading-picture img')].every(i=>i.complete&&i.naturalWidth>0)}));ok(g.fits&&g.polished&&g.art,id+' uses the matching illustrated workspace header and fits its window');
   if(id==='cu-dialog')await page.screenshot({path:'output/playwright/ui228-legacy-label-tools.png'});await close(id);
  }
  await call('/api/unlock',{pin:f.ownerPin});await refresh();await call('/api/store-appearance',{expectedRevision:(await call('/api/store-appearance')).revision,accent:'default',welcomeMessage:saved.welcomeMessage});await refresh();
  const end=await call('/api/ui228-theme/status');ok(JSON.stringify(end.original)===JSON.stringify(end.preserved),'Theme changes preserve prices, inventory, rentals, money, the saved cart and all other store settings');ok(end.smtpSend===0&&end.external===0&&end.nativeWrites===0&&end.counters.purchases===0&&end.counters.prints===0&&end.counters.testPrints===0,'Theme walkthrough makes no carrier purchase, print, email or Windows change');ok(result.errors.length===0&&result.blocked.length===0,'No script errors or outside requests occur');
 }catch(e){result.failed++;result.error=e.stack;await page.screenshot({path:'output/playwright/ui228-theme-failure.png',fullPage:true});}
 return result;
}
