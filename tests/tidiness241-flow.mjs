async page=>{
 const context=page.context(),f=context.__tidiness241Fixture;
 const result={passed:0,failed:0,checks:[],controlledChecks:[],controlledPassed:0,errors:[],blocked:[],findings:[],coverage:[],exclusions:[],geometry:[],contrast:[],screenshots:[],observationOnly:f.observe,softwareQualificationEligible:!f.observe,actualFullApp:true,memoryOnly:true,realStoreTouched:false};
 context.__tidiness241Result=result;
 const ok=(value,label)=>{if(!value)throw Error(label);result.passed++;result.checks.push(label);};
 const finding=(scope,kind,details)=>result.findings.push({scope,kind,...details});
 const variants=[{width:1366,height:900,theme:'light',large:false},{width:1920,height:1080,theme:'dark',large:false},{width:1024,height:768,theme:'light',large:true},{width:620,height:900,theme:'dark',large:true}];
 const call=(path,payload)=>page.evaluate(async({path,payload})=>await(await import('/connected.mjs')).api(path,payload,payload===undefined?'GET':'POST'),{path,payload});
 page.setDefaultTimeout(8000);page.on('pageerror',error=>result.errors.push(error.message));
 await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===f.origin||u.protocol==='data:')return route.continue();result.blocked.push(u.origin);return route.abort();});
 const visible=async selector=>await page.locator(selector).count()>0&&await page.locator(selector).first().isVisible();
 const more=async()=>{if(!await page.locator('#fast-more-tools').evaluate(n=>n.open))await page.locator('#fast-more-summary').click();};
 async function openTool(id, scope){
  if (id !== 'contents-review-history') {
   await page.context().counterNavigation.open(page, id);
   if (id === 'mailboxes' && scope === 'incoming-packages') await page.locator('#ms-tab-packages').click();
   return;
  }
  const trigger=page.locator('#'+id),inside=await trigger.evaluate(n=>!!n.closest('#fast-more-tools'));
  if(inside)await more();else if(await page.locator('#fast-more-tools').evaluate(n=>n.open))await page.locator('#fast-more-summary').click();
  const disclosures=trigger.locator('xpath=ancestor::details');
  for(let i=0;i<await disclosures.count();i++)if(!await disclosures.nth(i).evaluate(n=>n.open))await disclosures.nth(i).locator(':scope > summary').click();
  await trigger.click();
 }
 async function idle(){await page.waitForFunction(()=>![...document.querySelectorAll('dialog[open]')].some(n=>n.getAttribute('aria-busy')==='true'));await page.waitForTimeout(120);}
 async function variant(value){await page.setViewportSize({width:value.width,height:value.height});await page.evaluate(({theme,large})=>{document.documentElement.dataset.counterTheme=theme;document.documentElement.dataset.counterLarge=String(large);window.scrollTo(0,0);},value);await page.waitForTimeout(100);}
 async function screenshot(scope,value){const name='output/playwright/'+f.label+'-'+scope+'-'+value.width+'-'+value.theme+(value.large?'-large':'')+'.png';await page.screenshot({path:name});result.screenshots.push(name);}
 async function inspect(scope,selector,closeSelector,value,{capture=false}={}){
  await idle();const host=page.locator(selector);await host.waitFor();
  const geometry=await host.evaluate((root,{closeSelector})=>{
   const shown=n=>{const b=n.getBoundingClientRect(),s=getComputedStyle(n);return b.width>0&&b.height>0&&s.visibility!=='hidden'&&s.display!=='none'&&(!n.closest('details:not([open])')||!!n.closest('summary'));};
   const rect=n=>{const b=n.getBoundingClientRect();return {left:b.left,right:b.right,top:b.top,bottom:b.bottom,width:b.width,height:b.height};};
   const buttons=[...root.querySelectorAll('button')].filter(shown),close=closeSelector?root.querySelector(closeSelector):null;
   const splitWords=[];
   for(const n of root.querySelectorAll('.cw-tool-title,.settings-task-title,.settings-task-choice strong'))if(shown(n)){
    const walk=document.createTreeWalker(n,NodeFilter.SHOW_TEXT);let t;
    while((t=walk.nextNode()))for(const word of t.textContent.matchAll(/[\p{L}\p{N}]{3,}/gu)){
     const range=document.createRange();range.setStart(t,word.index);range.setEnd(t,word.index+word[0].length);const lines=new Set([...range.getClientRects()].filter(b=>b.width>0).map(b=>Math.round(b.top)));
     if(lines.size>1)splitWords.push({text:word[0],control:n.id||n.className});
    }
   }
   const scrolling=[root,...root.querySelectorAll('*')].filter(n=>shown(n)&&n.scrollHeight>n.clientHeight+8&&['auto','scroll'].includes(getComputedStyle(n).overflowY));
   const initialClose=close&&shown(close)?rect(close):null;
   for(const n of scrolling)n.scrollTop=n.scrollHeight;
   const scrolledClose=close&&shown(close)?rect(close):null;
   const closeHit=scrolledClose?document.elementFromPoint(scrolledClose.left+scrolledClose.width/2,scrolledClose.top+scrolledClose.height/2):null;
   const closeOnTop=!!closeHit&&(closeHit===close||close.contains(closeHit));
   for(const n of scrolling)n.scrollTop=0;
   return {isDialog:root.tagName==='DIALOG',root:rect(root),horizontalOverflow:root.scrollWidth>root.clientWidth+2,pageOverflow:document.documentElement.scrollWidth>innerWidth+2,unnamedButtons:buttons.filter(n=>!(n.getAttribute('aria-label')||n.getAttribute('title')||n.textContent).trim()).map(n=>n.id||n.className),smallButtons:buttons.filter(n=>{const b=n.getBoundingClientRect();return b.width<23||b.height<23;}).map(n=>({id:n.id,text:n.textContent.trim().slice(0,50),...rect(n)})),clippedButtons:buttons.filter(n=>{const s=getComputedStyle(n);return (n.scrollWidth>n.clientWidth+2&&['hidden','clip'].includes(s.overflowX))||(n.scrollHeight>n.clientHeight+2&&['hidden','clip'].includes(s.overflowY));}).map(n=>({id:n.id,text:n.textContent.trim().slice(0,70)})),splitWords,scrollingRegions:scrolling.length,initialClose,scrolledClose,closeOnTop};
  },{closeSelector});
  const contextLabel=scope+' at '+value.width+'px '+value.theme+(value.large?' large text':'');
  result.coverage.push({scope,...value});result.geometry.push({scope,...value,...geometry});
  if(geometry.horizontalOverflow||geometry.pageOverflow||geometry.root.left< -1||geometry.root.right>value.width+1)finding(contextLabel,'horizontal-overflow',{geometry});
  if(geometry.isDialog&&(geometry.root.top< -1||geometry.root.bottom>value.height+1))finding(contextLabel,'dialog-outside-viewport',{root:geometry.root});
  if(geometry.unnamedButtons.length)finding(contextLabel,'unnamed-buttons',{controls:geometry.unnamedButtons});
  if(geometry.smallButtons.length)finding(contextLabel,'button-under-24px',{controls:geometry.smallButtons});
  if(geometry.clippedButtons.length)finding(contextLabel,'clipped-button-label',{controls:geometry.clippedButtons});
  if(geometry.splitWords.length)finding(contextLabel,'split-navigation-word',{words:geometry.splitWords});
  if(closeSelector&&(!geometry.scrolledClose||geometry.scrolledClose.top<0||geometry.scrolledClose.bottom>value.height||!geometry.closeOnTop))finding(contextLabel,'close-not-reachable-after-scroll',{close:geometry.scrolledClose,hit:geometry.closeOnTop});
  const contrast=await host.evaluate(root=>{
   // CSS color-mix() commonly computes to color(srgb ...), not rgb(). Normalize
   // through a detached sRGB pixel, retaining alpha rather than guessing white.
   const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
   const pixel=canvas.getContext('2d',{willReadFrequently:true,colorSpace:'srgb'}),cache=new Map();
   if(!pixel)throw Error('The contrast instrument could not create its sRGB pixel');
   const rgb=value=>{
    if(cache.has(value))return cache.get(value);
    if(typeof value!=='string'||!CSS.supports('color',value))return null;
    if(/^(?:currentcolor|inherit|initial|unset|revert|revert-layer)$/i.test(value))throw Error('Contrast received an unresolved contextual color');
    pixel.fillStyle='#010203';pixel.fillStyle=value;const first=pixel.fillStyle;
    pixel.fillStyle='#040506';pixel.fillStyle=value;
    if(first!==pixel.fillStyle)throw Error('The sRGB pixel rejected a computed CSS color');
    pixel.clearRect(0,0,1,1);pixel.globalCompositeOperation='copy';pixel.fillRect(0,0,1,1);
    const data=pixel.getImageData(0,0,1,1).data,result=[data[0],data[1],data[2],data[3]/255];cache.set(value,result);return result;
   };
   const blend=(a,b)=>[a[0]*a[3]+b[0]*(1-a[3]),a[1]*a[3]+b[1]*(1-a[3]),a[2]*a[3]+b[2]*(1-a[3]),1];
   const lum=c=>c.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0),ratio=(a,b)=>{const x=lum(a),y=lum(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
   const shown=n=>{const b=n.getBoundingClientRect(),s=getComputedStyle(n);return b.width>0&&b.height>0&&s.visibility!=='hidden'&&s.display!=='none'&&(!n.closest('details:not([open])')||!!n.closest('summary'));};
   const background=n=>{const layers=[];for(let p=n;p;p=p.parentElement){const s=getComputedStyle(p),c=rgb(s.backgroundColor);if(s.backgroundImage!=='none')return null;if(c){layers.push(c);if(c[3]===1)break;}}return layers.reverse().reduce((base,color)=>blend(color,base),[255,255,255,1]);};
   const calibration=[['#000000',[0,0,0,1]],['#ffffff',[255,255,255,1]],['transparent',[0,0,0,0]],['color(srgb 0.2 0.4 0.6 / 0.4)',[51,102,153,.4]]].map(([value,expected])=>{const actual=rgb(value);if(!actual||actual.some((number,index)=>Math.abs(number-expected[index])>(index===3?1/255+.00001:2)))throw Error('The CSS color/alpha instrument calibration failed');return {value,actual};});
   if(Math.abs(ratio(rgb('#000000'),rgb('#ffffff'))-21)>.00001)throw Error('The contrast ratio instrument calibration failed');
   const rows=[];
   for(const button of [...root.querySelectorAll('button')].filter(n=>shown(n)&&!n.disabled&&/(?:^|[\s-])primary(?:$|[\s-])/.test(n.className))){
    const style=getComputedStyle(button),bg=background(button),fg=rgb(style.color);if(!bg||!fg)continue;
    const min=+style.fontSize.replace('px','')>=24||(+style.fontWeight>=700&&+style.fontSize.replace('px','')>=18.66)?3:4.5;
    rows.push({kind:'primary-text',id:button.id,text:button.textContent.trim().slice(0,60),ratio:ratio(blend(fg,bg),bg),minimum:min});
    const svg=button.querySelector(':scope > svg,:scope > .ss-icon svg,svg.ss-icon');
    if(svg&&shown(svg)){const shape=[...svg.querySelectorAll('path,line,polyline,polygon,rect,circle,ellipse')].find(n=>getComputedStyle(n).stroke!=='none'),color=shape&&rgb(getComputedStyle(shape).stroke);if(color)rows.push({kind:'primary-icon',id:button.id,text:button.textContent.trim().slice(0,60),ratio:ratio(blend(color,bg),bg),minimum:3});}
   }
   for(const title of root.querySelectorAll('h2,h3,.cw-tool-title,.settings-task-title'))if(shown(title)){
    const style=getComputedStyle(title),bg=background(title),fg=rgb(style.color);if(!bg||!fg)continue;
    const min=parseFloat(style.fontSize)>=24||(+style.fontWeight>=700&&parseFloat(style.fontSize)>=18.66)?3:4.5;
    rows.push({kind:'heading-text',id:title.id,text:title.textContent.trim().slice(0,60),ratio:ratio(blend(fg,bg),bg),minimum:min});
   }
   return {rows,normalization:{calibrated:true,samples:calibration,computedColorValues:cache.size}};
  });
  result.contrast.push({scope,...value,...contrast});
  const weak=contrast.rows.filter(row=>row.ratio+.01<row.minimum);if(weak.length)finding(contextLabel,'text-or-icon-contrast',{controls:weak});
  ok(true,contextLabel+' was opened, measured and inspected without saving business changes.');
  if(scope==='customer-accounts'&&value.width===620){
   const layout=await host.evaluate(root=>{
    const rect=n=>{const r=n.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,width:r.width,height:r.height};};
    const tabs=[...root.querySelectorAll(':scope>.ca-tabs>.ca-tab')].filter(n=>n.getClientRects().length).map(rect),search=root.querySelector('.ca-search'),label=search.querySelector('label'),input=label.querySelector('input');
    return {tabs,search:rect(search),label:rect(label),input:rect(input)};
   });
   (result.workspaceGeometry??=[]).push({scope,...value,...layout});
   ok(layout.tabs.length===4&&Math.abs(layout.tabs[0].top-layout.tabs[1].top)<=2&&Math.abs(layout.tabs[2].top-layout.tabs[3].top)<=2&&layout.tabs[2].top>layout.tabs[0].top&&Math.max(...layout.tabs.map(tab=>tab.height))-Math.min(...layout.tabs.map(tab=>tab.height))<=2,'Customer choices form two balanced rows with equally tall click areas in the narrow large-text view.');
   ok(Math.abs(layout.label.left-layout.search.left)<=2&&layout.label.width>=layout.search.width-2&&layout.input.width>=layout.search.width-2,'The narrow customer search label and input use the full available form width.');
  }
  if(scope==='incoming-packages'&&value.width===620){
   const actions=await host.locator('.ms-content>.ms-toolbar').evaluate(toolbar=>[...toolbar.querySelectorAll(':scope>.ms-button')].map(n=>{const r=n.getBoundingClientRect();return {text:n.textContent,top:r.top,bottom:r.bottom};}));
   (result.workspaceGeometry??=[]).push({scope,...value,actions});
   ok(actions.length===2&&actions[1].top-actions[0].bottom>=12,'Collect several packages and Receive a package have a clear gap in the narrow large-text view.');
  }
  if(scope==='owner-mailbox-setup'&&value.width===620){
   const tabs=await host.locator(':scope>.ms-tabs>.ms-tab:visible').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {top:r.top,height:r.height};}));
   ok(tabs.length===4&&Math.abs(tabs[0].top-tabs[1].top)<=2&&Math.abs(tabs[2].top-tabs[3].top)<=2&&tabs[2].top>tabs[0].top&&Math.max(...tabs.map(tab=>tab.height))-Math.min(...tabs.map(tab=>tab.height))<=2,'Mailbox setup uses two balanced rows of full-height tabs in the narrow large-text view.');
  }
  if(capture)await screenshot(scope,value);
 }
 async function closeDialog(id,closeSelector){
  const dialog=page.locator('#'+id);if(!await dialog.isVisible())return;
  const close=closeSelector?dialog.locator(closeSelector).first():dialog.getByRole('button',{name:/^(Close|Back to counter|Finish later|Pause & close)$/}).first();
  await close.click();await dialog.waitFor({state:'hidden'});
 }
 async function managerHome(){
  if(!await visible('#manager-dialog'))await openTool('settings');
  await page.waitForFunction(()=>document.getElementById('unlock-pin')?.getClientRects().length||document.getElementById('manager-settings')?.getClientRects().length);
  if(await visible('#unlock-pin')){await page.locator('#unlock-pin').fill(f.ownerPin);await page.locator('#manager-dialog').getByRole('button',{name:'Unlock settings',exact:true}).click();}
  await page.locator('#settings-search').waitFor();
  await page.locator('#settings-search').fill('');
  for(let i=0;i<4&&await page.locator('#manager-dialog').getAttribute('data-settings-view')!=='home';i++)await page.locator('#settings-back').click();
  await idle();
 }
 async function closeFor(id){
  return page.locator('#'+id).evaluate(root=>{
   const head=root.querySelector(':scope>.easy-dialog-heading,:scope>.dialog-heading,:scope>header,:scope>form>.dialog-heading');
   const buttons=head?[...head.querySelectorAll('button')].filter(n=>/close|back to|cancel|finish later|pause\s*&\s*close/i.test(n.textContent+' '+(n.getAttribute('aria-label')||''))):[];
   const button=buttons.at(-1);if(!button)throw Error('No named header exit in '+root.id);
   if(button.id)return '#'+CSS.escape(button.id);
   const parts=[];for(let n=button;n&&n!==root;n=n.parentElement)parts.unshift(n.tagName.toLowerCase()+':nth-child('+([...n.parentElement.children].indexOf(n)+1)+')');
   return ':scope > '+parts.join(' > ');
  });
 }
 async function resolvedClose(id,known){return known&&await page.locator('#'+id).locator(known).count()?known:await closeFor(id);}
 async function inspectBackupDetails(){
  const actions=page.locator('#backup-actions'),details=page.locator('#recovery-drill-details');
  if(await actions.count()&&await actions.evaluate(n=>n.hidden)&&await visible('#backup-unavailable')){
   if(!result.exclusions.some(row=>row.id==='installed-backup-recovery-test'))result.exclusions.push({id:'installed-backup-recovery-test',reason:'The memory-only fixture has no installed local backup service: backup-actions is hidden and the real backup-unavailable explanation is visible. The visible unavailable screen is inspected; recovery-kit and recovery-test controls require their separate protected/disposable backup cohorts.'});
   return;
  }
  if(!await details.count())throw Error('The available backup view has no recovery-test disclosure');
  // XPath ancestor results are in document order: operate the outer summary
  // before an inner disclosure, using their real click handlers.
  const ancestors=details.locator('xpath=ancestor::details');
  for(let i=0;i<await ancestors.count();i++)if(!await ancestors.nth(i).evaluate(n=>n.open))await ancestors.nth(i).locator(':scope > summary').click();
  if(!await details.isVisible())throw Error('Recovery-test details remain unavailable without an explained service gate');
  if(!await details.evaluate(n=>n.open))await details.locator(':scope > summary').click();
 }
 async function settingsTask(id,title){
  await managerHome();await page.locator('#settings-search').fill(title);await page.locator('#settings-task-'+id).click();await idle();
  // These existing settings first reveal a launcher panel; use its actual control.
  if(['packing-prices','backups','shipping-prices'].includes(id)&&await visible('#settings-panel-'+id+' button')){await page.locator('#settings-panel-'+id+' button').first().click();await idle();}
 }
 async function inspectReturnsIdentity(){
  ok(await page.locator('#rd-current-employee').isVisible()&&await page.locator('#rd-current-employee').textContent()==='Signed in: '+f.people[0].name,'The returns header names the employee currently handling the return.');
  await page.locator('#rd-label').click();const scan='SYNTHETIC unsaved tracking';await page.locator('#rd-scan').fill(scan);
  for(const person of [f.people[1],f.people[0]]){
   await page.locator('#rd-switch').click();await page.locator('#staff-entry-person').waitFor();await page.locator('#staff-entry-person').selectOption(person.id);await page.locator('#staff-entry-pin').fill(person.pin);await page.locator('#staff-entry-submit').click();await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});await idle();
   if(!await visible('#returns-dialog'))await openTool('dropoffs');
   await page.locator('#rd-scan').waitFor();await page.waitForFunction(name=>document.getElementById('rd-current-employee')?.textContent==='Signed in: '+name,person.name);
   ok(await page.locator('#rd-current-employee').isVisible()&&await page.locator('#rd-scan').inputValue()===scan,'Switching to '+person.name+' refreshes the returns header and keeps the unfinished tracking entry without receiving a package.');
  }
  await page.locator('#rd-scan').fill('');await page.locator('#rd-back').click();await page.locator('#rd-label').waitFor();
 }
 async function recover(scope,error){
  finding(scope,'navigation-failed',{message:error.message});await screenshot('navigation-failure-'+result.findings.length,{width:page.viewportSize().width,theme:'current'}).catch(()=>{});
  // Reload only the owned synthetic page; do not programmatically bypass any modal's leave handler.
  await page.goto(f.origin+'/');await page.locator('#ss3-workspace-dock').waitFor({state:'attached'});
  if(await visible('#staff-entry-dialog')){await page.locator('#staff-entry-person').selectOption(f.people[0].id);await page.locator('#staff-entry-pin').fill(f.people[0].pin);await page.locator('#staff-entry-submit').click();await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});}
 }
 try{
  await variant(variants[0]);await page.goto(f.origin+'/');
  await page.locator('#staff-entry-person').selectOption(f.people[0].id);await page.locator('#staff-entry-pin').fill(f.people[0].pin);await page.locator('#staff-entry-submit').click();await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});
  ok(true,'The real protected PIN screen signs a synthetic employee in.');
  for(const value of variants){
   await variant(value);await inspect('counter-header','#counter-shell-topbar',null,value);
   const headerTargets=await page.locator('#counter-shell-topbar').evaluate(root=>{
    const controls=[...root.querySelectorAll('button,summary')].filter(n=>{const r=n.getBoundingClientRect();return r.width&&r.height&&getComputedStyle(n).visibility!=='hidden'&&(!n.closest('details:not([open])')||n.tagName==='SUMMARY');});
    const rect=n=>{const r=n.getBoundingClientRect();return {id:n.id,width:r.width,height:r.height,left:r.left,right:r.right,top:r.top,bottom:r.bottom};},rows=controls.map(rect);
    return {small:rows.filter(r=>r.width<44||r.height<44),overlap:rows.flatMap((a,i)=>rows.slice(i+1).filter(b=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1).map(b=>[a.id,b.id]))};
   });
   ok(!headerTargets.small.length&&!headerTargets.overlap.length,'Header controls have separate, comfortably sized click areas at '+value.width+'px.');
   const shippingGroup=await page.locator('.counter-layout').evaluate(root=>{
    const address=document.getElementById('station-addresses').getBoundingClientRect(),layout=root.getBoundingClientRect(),payment=document.getElementById('station-payment'),price=document.querySelector('.price-panel');
    return {fullWidth:Math.abs(address.left-layout.left)<=2&&Math.abs(address.right-layout.right)<=2,oneReview:document.querySelectorAll('.price-panel').length===1&&price.parentElement===payment&&payment.dataset.shippingReview==='true',label:document.getElementById('price-title').textContent,subtitle:price.querySelector('.receipt-subtitle').textContent};
   });
   ok(shippingGroup.oneReview&&shippingGroup.label==='Shipping & packing'&&shippingGroup.subtitle.includes('Before sales tax'),'Shipping has one clearly labeled price-and-payment card at '+value.width+'px.');
   if(value.width>=1024){
    ok(shippingGroup.fullWidth,'Sender and recipient use the full counter width above packages and rates at '+value.width+'px.');
    const pairedNames=await page.evaluate(()=>{const sender=document.getElementById('counter-sender-name').getBoundingClientRect(),recipient=document.getElementById('counter-recipient-name').getBoundingClientRect();return {senderTop:sender.top,recipientTop:recipient.top};});
    ok(Math.abs(pairedNames.senderTop-pairedNames.recipientTop)<=2,'Sender and recipient name fields start on the same clear row at '+value.width+'px.');
    const town=await page.evaluate(()=>{const sender=document.getElementById('counter-sender-city').getBoundingClientRect(),recipient=document.getElementById('destinationCity').getBoundingClientRect(),region=document.getElementById('destinationState');return {senderTop:sender.top,recipientTop:recipient.top,regionLabel:document.getElementById('destination-region-label')?.textContent,regionAccessibleName:region.getAttribute('aria-label')};});
    ok(Math.abs(town.senderTop-town.recipientTop)<=3&&town.regionLabel==='State'&&town.regionAccessibleName==='Destination state, province or region','US sender and recipient town fields align and the recipient region has a clear State label at '+value.width+'px.');
    const pairedStreets=await page.evaluate(()=>{const sender=document.getElementById('counter-sender-street').getBoundingClientRect(),recipient=document.getElementById('destinationStreet').getBoundingClientRect(),captions=[...document.querySelectorAll('.cs-unit-caption')].map(node=>({text:node.textContent,field:node.closest('label')?.querySelector('input')?.id})),canvas=document.createElement('canvas'),context=canvas.getContext('2d'),placeholders=['destination','destinationState'].map(id=>{const input=document.getElementById(id),css=getComputedStyle(input);context.font=css.font;const textWidth=context.measureText(input.placeholder).width,available=input.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight);return {id,text:input.placeholder,textWidth,available,fits:textWidth<=available+1};});return {senderTop:sender.top,recipientTop:recipient.top,difference:Math.abs(sender.top-recipient.top),captions,placeholders,placeholdersFit:placeholders.every(field=>field.fits)};});
    (result.shippingAddressGeometry??=[]).push({width:value.width,theme:value.theme,large:value.large,...pairedStreets});
    ok(pairedStreets.difference<=3&&pairedStreets.captions.length===2&&new Set(pairedStreets.captions.map(caption=>caption.text)).size===1&&['counter-sender-street2','destinationStreet2'].every(id=>pairedStreets.captions.some(caption=>caption.field===id))&&pairedStreets.placeholdersFit,'Paired street fields align and postal/state prompts fit without clipping at '+value.width+'px.');
   }
   ok(await page.locator('#counter-cart-panel').isHidden()&&await page.locator('#cs-cart-shortcut').isVisible(),'An empty register sale stays out of the shipping form while its header shortcut remains available at '+value.width+'px.');
   await inspect('shipping-counter','main',null,value,{capture:true});
   await page.locator('#ss3-more-tools-trigger').click();await inspect('more-tools','#ss3-more-menu',null,value,{capture:value.width===1366||value.width===620});await page.keyboard.press('Escape');
  }
  await variant(variants[0]);await managerHome();
  const catalog=await page.evaluate(async()=>{const navigation=(await import('/settings-navigation.mjs')).initSettingsNavigation();return {groups:navigation.groups.map(({id,title})=>({id,title})),tasks:navigation.tasks()};});
  result.settingsCatalog=catalog;ok(catalog.groups.length===6&&catalog.tasks.length>=40,'The real settings catalog retains all six groups and at least forty existing tasks.');
  const discovered=new Set();
  for(const value of [variants[0],variants[3]]){
   await variant(value);await managerHome();await inspect('settings-home','#manager-dialog','#manager-close',value,{capture:true});
   for(const group of catalog.groups){
    await managerHome();await page.locator('#settings-card-'+group.id).click();await idle();
    const advanced=page.locator('#settings-task-list details.settings-more');
    for(let i=0;i<await advanced.count();i++)if(!await advanced.nth(i).evaluate(n=>n.open))await advanced.nth(i).locator(':scope > summary').click();
    for(const id of await page.locator('#settings-task-list .settings-task-choice').evaluateAll(nodes=>nodes.filter(n=>n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden').map(n=>n.dataset.settingsTask)))discovered.add(id);
    await inspect('settings-group-'+group.id,'#manager-dialog','#manager-close',value,{capture:value.width===1366});
   }
  }
  ok(catalog.tasks.filter(task=>task.id!=='remove-customer').every(task=>discovered.has(task.id)),'Every available settings task is reachable through a visible category.');
  await variant(variants[0]);
  const inspectedTasks=new Set(),excluded=new Map([['remove-customer','Destructive customer removal is not opened by a visual audit.'],['setup-guide','The first-time guide is inspected through its ordinary daily entry below.'],['practice','Practice has its own isolated E15 workflow cohort.'],['settings-open-practice','Practice has its own isolated E15 workflow cohort.']]);
  for(const task of catalog.tasks.filter(task=>!task.actionId&&!excluded.has(task.id))){
   try{
    await settingsTask(task.id,task.title);const active=page.locator('dialog[open]').last(),id=await active.getAttribute('id');
    if(id==='manager-dialog'){
     await page.locator('#settings-panel-'+task.id).waitFor();
     for(const value of [variants[0],variants[3]]){await variant(value);await inspect('setting-'+task.id,'#manager-dialog','#manager-close',value,{capture:value.width===620});}
    }else{
     const close=await closeFor(id);if(task.id==='backups')await inspectBackupDetails();
     for(const value of [variants[0],variants[3]]){await variant(value);await inspect('setting-'+task.id,'#'+id,close,value,{capture:value.width===620});}
     await closeDialog(id,close);
    }
    inspectedTasks.add(task.id);
   }
   catch(error){await recover('setting-'+task.id,error);}
  }
  await variant(variants[0]);
  await closeDialog('manager-dialog','#manager-close');
  const tools=[
   ['register','register-dialog','button.close-button','register'],
   ['dropoffs','returns-dialog','#rd-close','returns'],
   ['inventory','retail-inventory-dialog','#ri-close','items-and-stock'],
   ['stocktake','stocktake-dialog','#st-close','stock-counts'],
   ['customers','ca-dialog','#ca-close','customer-accounts'],
   ['mailboxes','ms-dialog','#ms-close','mailboxes'],
   ['mailboxes','ms-dialog','#ms-close','incoming-packages'],
   ['packages-board','package-board-dialog','#pkg-close','packages-in-store'],
   ['pickup','package-board-dialog','#pkg-close','carrier-pickups'],
   ['reports','reports-hub-dialog','#rh-close','reports'],
   ['devices','device-check-dialog','#dc-close','printers-and-equipment'],
   ['postage-prices','postage-prices-dialog','#postage-prices-close','postage-prices'],
   ['utilities','cu-dialog','#cu-close','labels-and-tools'],
   ['setup-guide','setup-guide-dialog','#sg-close','setup-guide'],
   ['contents-review-history','contents-reviews-dialog',null,'saved-contents-reviews']
  ];
  for(const [trigger,id,knownClose,scope]of tools){
   try{
    await variant(variants[0]);await openTool(trigger,scope);await page.locator('#'+id).waitFor();const close=await resolvedClose(id,knownClose);
    if(scope==='returns')await inspectReturnsIdentity();
    for(const value of variants){await variant(value);await inspect(scope,'#'+id,close,value,{capture:value.width===1366||value.width===620});}
    await closeDialog(id,close);
   }catch(error){await recover(scope,error);}
  }
  const ownerTools=[['packing-prices','Packing','packing-manager-dialog','#packing-manager-close'],['shipping-reports','Shipping sales','shipping-overview-dialog','#so-close'],['bookkeeping','Bookkeeping','accounting-export-dialog','#ae-close'],['backups','Backups','backup-dialog','#backup-close'],['customer-email','Customer email','notifications-dialog','#nt-close'],['customer-import','Import customers','customer-import-dialog','#ci-close'],['label-designer','Custom label','ld-dialog','#ld-close'],['carrier-paperwork','Carrier pickup','carrier-closeout-dialog',null],['store-check','Check store','readiness-dialog','#readiness-close'],['two-registers','Registers','store-network-dialog','#sn-close']];
  for(const [task,title,id,knownClose]of ownerTools){
   try{
    await variant(variants[0]);await settingsTask(task,title);await page.locator('#'+id).waitFor();const close=await resolvedClose(id,knownClose);if(task==='backups')await inspectBackupDetails();
    for(const value of [variants[0],variants[3]]){await variant(value);await inspect('owner-'+task,'#'+id,close,value,{capture:true});}
    await closeDialog(id,close);if(await visible('#manager-dialog'))await closeDialog('manager-dialog','#manager-close');
    inspectedTasks.add(task);
   }catch(error){await recover('owner-'+task,error);}
  }
  // These source-reviewed entries open local views. Never automatically activate
  // an unknown task, or a save, payment, print, recovery or commissioning action.
  const passiveEntries=new Set(['owner-access','app-updates','carrier-programs','owner-health','saved-history','store-continuity','return-fees','message-templates','counter-workspace','supplier-orders','mailbox-forms','mailbox-id','carrier-bills','customer-accounts','register-setup','mailbox-setup','staff-setup','report-hub','device-check','handling-labels','screen-display','shipment-reports','shipment-history','connection-help','inventory']);
  for(const task of catalog.tasks.filter(task=>task.actionId&&!inspectedTasks.has(task.id)&&discovered.has(task.id)&&!excluded.has(task.id)&&passiveEntries.has(task.id))){
   try{
    await variant(variants[0]);await managerHome();await page.locator('#settings-search').fill(task.title);
    const entry=page.locator('#settings-task-'+task.id);await entry.waitFor();
    if(await entry.isDisabled()){result.exclusions.push({id:task.id,title:task.title,reason:'The actual entry is disabled by this synthetic store configuration; its category card was inspected.'});continue;}
    await entry.click();await idle();const id=await page.locator('dialog[open]').last().getAttribute('id'),close=await closeFor(id);
    if(task.id==='connection-help')ok(id==='connections-dialog'&&await page.locator('#manager-dialog').evaluate(n=>n.open),'Carrier connection help opens its real dialog while Store settings remains open underneath.');
    if(id==='manager-dialog'&&!await visible('#settings-panel-'+task.id))throw Error('The action did not reveal its own page or dialog');
    for(const value of [variants[0],variants[3]]){await variant(value);await inspect('owner-'+task.id,'#'+id,close,value,{capture:true});}
    if(id!=='manager-dialog')await closeDialog(id,close);
    if(task.id==='connection-help')ok(await page.locator('#manager-dialog').evaluate(n=>n.open)&&await page.locator('#settings-search').inputValue()===task.title,'Closing carrier connection help returns to the same owner settings search.');
    if(await visible('#manager-dialog'))await closeDialog('manager-dialog','#manager-close');
    inspectedTasks.add(task.id);
   }catch(error){await recover('owner-'+task.id,error);}
  }
  result.inspectedSettingsTasks=[...inspectedTasks];
  for(const task of catalog.tasks){
   if(excluded.has(task.id))result.exclusions.push({id:task.id,title:task.title,reason:excluded.get(task.id)});
   else if(task.actionId&&!inspectedTasks.has(task.id)&&!passiveEntries.has(task.id))result.exclusions.push({id:task.id,title:task.title,reason:'Only its visible category card is included; this entry has not been approved as a passive local-view opener for this visual audit.'});
  }
  const end=await call('/api/audit270-owner/status');
  ok(JSON.stringify(end.original)===JSON.stringify(end.preserved),'All UI visits preserve the original unpaid cart, catalog, receipts, drawer, business settings and shipments.');
  ok(end.external===0&&end.smtpSend===0&&end.counters.purchases===0&&end.counters.prints===0&&end.counters.testPrints===0,'No carrier purchase, print, email or external request occurs during the audit.');
  ok(result.errors.length===0&&result.blocked.length===0,'The walkthrough has no uncaught page errors or attempted outside requests.');
  result.limits=['Synthetic memory fixtures; no real hardware, account or store acceptance.','Populated customer history, pickup transaction recovery and financial report values use their separate dedicated regression cohorts.','Contrast checks skip gradients instead of guessing their rendered background.','Valid scrolling regions inside tables remain allowed.'];
  if(result.findings.length){result.failed=1;result.error='The complete UI audit recorded '+result.findings.length+' unresolved findings.';}
  return result;
 }catch(error){result.failed=1;result.error=error.stack;await screenshot('failure',{width:page.viewportSize()?.width||1366,theme:'current'}).catch(()=>{});return result;}
}
