async page=>{
 const context=page.context(),fixture=context.__registerSetup36Fixture,checks=[],errors=[],blocked=[],children=[];
 const check=(value,label)=>{if(!value)throw Error(label);checks.push(label);};
 if(!fixture?.memoryOnly||fixture.extraClientBases?.length!==1)throw Error('Start the isolated three-register TLS fixture.');
 const origins=[fixture.mainBase,fixture.clientBase,...fixture.extraClientBases],allow=new Set(origins);
 for(const origin of origins)if(['4173','4174'].includes(new URL(origin).port))throw Error('Real counter ports are forbidden.');
 async function protect(ctx){ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));await ctx.route('**/*',route=>allow.has(new URL(route.request().url()).origin)?route.continue():(blocked.push(route.request().url()),route.abort()));}
 await protect(context);page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(10000);
 const mainId='00000000-0000-4000-8000-000000000001',secondId='00000000-0000-4000-8000-000000000002';
 async function owner(p){if(!await p.locator('#settings-button').isVisible())await p.locator('#fast-more-summary').click();await p.locator('#settings-button').click();await p.locator('#unlock-pin').waitFor({state:'visible'});await p.locator('#unlock-pin').fill('824691');await p.getByRole('button',{name:'Unlock settings',exact:true}).click();await p.locator('#settings-panel-overview').waitFor({state:'visible'});}
 async function network(p){await p.locator('#settings-search').fill('register');await p.locator('#settings-task-two-registers').click();await p.locator('#store-network-dialog[aria-busy="false"]').waitFor();await p.locator('#hub-register-list').waitFor();}
 const row=id=>page.locator('.sn-register-row[data-station-id="'+id+'"]');
 async function rename(id,name){await row(id).getByRole('button',{name:/^Rename /}).click();await page.locator('#register-name-'+id).fill(name);await row(id).getByRole('button',{name:'Save name',exact:true}).click();await row(id).getByRole('heading',{name,exact:true}).waitFor();await page.locator('#store-network-dialog[aria-busy="false"]').waitFor();}
 async function file(id,path){const downloaded=page.waitForEvent('download');await row(id).locator('[data-connect-station]').click();const download=await downloaded;await download.saveAs(path);await page.locator('#hub-save-code').waitFor();return download.suggestedFilename();}
 async function connect(origin,path,name){const childContext=await context.browser().newContext({viewport:{width:1366,height:900}});children.push(childContext);await protect(childContext);const p=await childContext.newPage();p.setDefaultTimeout(10000);await p.goto(origin+'/');await p.getByRole('button',{name:'Register setup',exact:true}).first().waitFor();await p.getByRole('button',{name:'Register setup',exact:true}).first().click();await p.locator('#join-connection-file').setInputFiles(path);await p.waitForFunction(expected=>document.getElementById('station-identity')?.textContent===expected,name,{timeout:20000});await p.locator('#staff-pin').waitFor();await p.locator('#staff-pin').fill('654321');await p.locator('#staff-sign-in').click();await p.getByRole('button',{name:'Back to counter',exact:true}).click();await p.locator('#staff-dialog').waitFor({state:'hidden'});return p;}
 try{
  await page.setViewportSize({width:1366,height:900});await page.goto(fixture.mainBase+'/');await owner(page);await network(page);
  check(await page.getByRole('heading',{name:'Registers & devices',exact:true}).isVisible(),'Setup clearly manages registers rather than only a second PC');
  await rename(mainId,'Front counter');check(await page.locator('#station-identity').innerText()==='Front counter','Main register can be renamed before sharing is enabled');
  await page.getByRole('button',{name:'Make this the main register',exact:true}).click();await row(secondId).locator('[data-connect-station]').waitFor();
  check(await page.locator('.sn-register-row').count()===2,'Existing Register 1 and Register 2 slots survive the upgrade');
  await page.locator('#hub-new-register-name').fill('Packing counter');await page.locator('#hub-add-register').getByRole('button',{name:'Add register',exact:true}).click();await page.getByRole('heading',{name:'Packing counter',exact:true}).waitFor();
  check(await page.locator('.sn-register-row').count()===3,'Owner adds a third named register from the ordinary setup screen');
  const thirdId=await page.getByRole('heading',{name:'Packing counter',exact:true}).locator('..').locator('..').locator('..').getAttribute('data-station-id');
  check(!!thirdId&&thirdId!==mainId&&thirdId!==secondId,'New register has its own canonical identity');
  const secondName=await file(secondId,'output/playwright/register36-second-connection.txt');check(secondName==='ShipSimple-connect-Register-2.txt','Existing second-register file keeps a recognizable name');
  const second=await connect(fixture.clientBase,'output/playwright/register36-second-connection.txt','Register 2');
  check(await second.locator('#station-identity').innerText()==='Register 2','Second PC actually joins the pinned loopback TLS hub and signs in');
  await page.waitForFunction(id=>!document.querySelector('.sn-register-row[data-station-id="'+id+'"] [data-connect-station]'),secondId);
  const thirdName=await file(thirdId,'output/playwright/register36-third-connection.txt');check(thirdName==='ShipSimple-connect-Packing-counter.txt','Additional register gets its own named connection file');
  const thirdCode=await page.locator('#hub-pair-code').inputValue();await page.waitForTimeout(3800);
  check(await page.locator('#hub-save-code').isVisible()&&await page.locator('#hub-pair-code').inputValue()===thirdCode,'A pending third-register file remains available while the second register is already connected');
  const third=await connect(fixture.extraClientBases[0],'output/playwright/register36-third-connection.txt','Packing counter');
  check(await third.locator('#station-identity').innerText()==='Packing counter','A third PC joins with its owner-chosen register name');
  await page.waitForFunction(()=>document.querySelectorAll('.sn-register-row').length===3&&!document.getElementById('hub-file-actions'));
  check((await page.locator('#hub-register-list').innerText()).includes('Connection saved for this register'),'Setup distinguishes a saved connection from a physical device test');
  await rename(secondId,'Left counter');await second.waitForFunction(()=>document.getElementById('station-identity')?.textContent==='Left counter',{timeout:15000});
  check(await second.locator('#station-identity').innerText()==='Left counter'&&await third.locator('#station-identity').innerText()==='Packing counter','Renaming one register syncs its badge without renaming another');
  await page.locator('#hub-new-register-name').fill('UNFINISHED NAME');
  await page.evaluate(async id=>{const {api}=await import('/connected.mjs'),state=await api('/api/store-network/state',undefined,'GET'),station=state.stations.find(row=>row.id===id);await api('/api/store-network/stations/'+id+'/rename',{requestId:crypto.randomUUID(),expectedRevision:station.revision,name:'Packing station'});},thirdId);
  await page.waitForTimeout(3800);check(await page.locator('#hub-new-register-name').inputValue()==='UNFINISHED NAME','Background register updates keep unfinished setup typing');await page.locator('#hub-new-register-name').fill('');
  await page.waitForFunction(()=>[...document.querySelectorAll('.sn-register-row h4')].some(n=>n.textContent==='Packing station'));
  await row(thirdId).getByRole('button',{name:/^Rename /}).click();await page.locator('#register-name-'+thirdId).fill('Packing desk');
  await page.evaluate(async id=>{const {api}=await import('/connected.mjs'),state=await api('/api/store-network/state',undefined,'GET'),station=state.stations.find(row=>row.id===id);await api('/api/store-network/stations/'+id+'/rename',{requestId:crypto.randomUUID(),expectedRevision:station.revision,name:'Changed elsewhere'});},thirdId);
  await row(thirdId).getByRole('button',{name:'Save name',exact:true}).click();await page.getByText(/Your typing is still here/).waitFor();
  check(await page.locator('#register-name-'+thirdId).inputValue()==='Packing desk','A competing rename keeps typed input and requires another explicit Save');
  await row(thirdId).getByRole('button',{name:'Save name',exact:true}).click();await row(thirdId).getByRole('heading',{name:'Packing desk',exact:true}).waitFor();
  await third.waitForFunction(()=>document.getElementById('station-identity')?.textContent==='Packing desk',null,{timeout:15000});check(true,'Reviewed rename retry syncs the new name through the actual client connection');
  await page.locator('#hub-new-register-name').fill('Left counter');await page.locator('#hub-add-register').getByRole('button',{name:'Add register',exact:true}).click();await page.locator('.sn-message.sn-error').waitFor();check(await page.locator('.sn-register-row').count()===3,'Duplicate register names show an error without adding another slot');await page.locator('#hub-new-register-name').fill('');
  await page.screenshot({path:'output/playwright/register-setup36-main.png',fullPage:false});await page.setViewportSize({width:620,height:900});await page.evaluate(()=>{document.documentElement.dataset.counterTheme='dark';document.documentElement.dataset.counterLarge='true';});
  await page.locator('#store-network-dialog').evaluate(n=>n.scrollTop=n.scrollHeight);check(await page.locator('#store-network-dialog .sn-heading').evaluate(n=>{const r=n.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;}),'Long register lists keep the exit visible on a narrow large-text screen');check(await page.locator('#store-network-dialog').evaluate(n=>n.scrollWidth<=n.clientWidth+1),'Register list fits narrow screens without sideways scrolling');await page.screenshot({path:'output/playwright/register-setup36-narrow.png'});
  const stats=await page.evaluate(()=>fetch('/api/qa-network/status').then(r=>r.json()));check(stats.spools.length===0&&stats.firewalls.length===1,'Three-register setup uses fake Windows approval and never prints or buys anything');
  const native=await page.evaluate(async()=>{const {api}=await import('/connected.mjs');const state=await api('/api/store-network/state',undefined,'GET');return {stations:state.stations,devices:state.devices.map(({stationId,stationName,revoked})=>({stationId,stationName,revoked})),register:await api('/api/register/state',undefined,'GET')};});
  check(native.stations.length===3&&native.devices.filter(d=>!d.revoked).length===2&&native.register.saleCount===0,'Shared backend retains three station slots and two separate device identities without a sale');
  check(errors.length===0&&blocked.length===0,'All three real app pages run without uncaught errors or external browser requests');
  const result={passed:checks.length,checks,errors,blocked,memoryOnly:true,actualLoopbackTls:true,physicalDevices:false,real4173Touched:false,native};context.__registerSetup36Result=result;return result;
 }catch(error){context.__registerSetup36Result={passed:checks.length,failed:1,error:error.message,checks,errors,blocked,memoryOnly:true};await page.screenshot({path:'output/playwright/register-setup36-failure.png'}).catch(()=>{});throw error;}
 finally{for(const child of children.reverse())await child.close().catch(()=>{});}
}
