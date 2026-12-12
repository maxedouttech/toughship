async page=>{
 const context=page.context(),f=context.__usbScale262Fixture,result={actualFullApp:true,controlledHardware:true,memoryOnly:true,realStoreTouched:false,passed:0,failed:0,checks:[],errors:[],blocked:[]};context.__usbScale262Result=result;
 const ok=(value,label)=>{if(!value)throw Error(label);result.passed++;result.checks.push(label);};
 const call=(path,payload)=>page.evaluate(async({path,payload})=>{const session=await fetch('/api/session').then(r=>r.json()),response=await fetch(path,{method:payload===undefined?'GET':'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrfToken},...(payload===undefined?{}:{body:JSON.stringify(payload)})});return {status:response.status,body:await response.json()};},{path,payload});
 await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===f.origin||u.protocol==='data:')return route.continue();result.blocked.push(u.origin);return route.abort();});page.on('pageerror',error=>result.errors.push(error.message));page.setDefaultTimeout(10000);
 await page.addInitScript(({descriptor})=>{
  class Scale extends EventTarget{constructor(){super();Object.assign(this,descriptor);this.opened=false;this.opens=0;this.closes=0;}async open(){this.opens++;if(this.failOpen)throw Error('Synthetic other shipping program holds USB');this.opened=true;}async close(){this.opened=false;this.closes++;}}
  const scale=new Scale(),hid=new EventTarget();hid.granted=sessionStorage.getItem('usb-hid-fixture-granted')==='true';hid.requests=0;hid.lookups=0;hid.getDevices=async()=>{hid.lookups++;return hid.granted?[scale]:[];};hid.requestDevice=options=>{hid.requests++;hid.options=options;const selected=()=>{hid.granted=true;sessionStorage.setItem('usb-hid-fixture-granted','true');return [scale];};if(hid.waitForPermission)return new Promise(resolve=>hid.allow=()=>resolve(selected()));return Promise.resolve(selected());};
  const send=(values={})=>{const {status=4,unit=12,scaling=-2,weight=525}=values,bytes=new Uint8Array(6);let cursor=3;for(const[value,bits]of [[status,8],[unit,8],[scaling<0?256+scaling:scaling,8],[weight,16]])for(let bit=0;bit<bits;bit++,cursor++)if((Math.floor(value/2**bit)&1)!==0)bytes[cursor>>3]|=1<<(cursor&7);const event=new Event('inputreport');Object.assign(event,{device:scale,reportId:17,data:new DataView(bytes.buffer)});scale.dispatchEvent(event);};
  const connection=type=>{const event=new Event(type);event.device=scale;hid.dispatchEvent(event);};
  Object.defineProperty(navigator,'hid',{configurable:true,value:hid});window.__usbHidQa={scale,hid,send,connection};
 },{descriptor:f.descriptor});
 const entry=page.locator('#staff-entry-dialog'),connect=page.locator('#usb-scale-connect'),status=page.locator('#usb-scale-status'),use=index=>page.locator('[data-usb-scale-use][data-box-index="'+index+'"]');
 const boxes=()=>page.locator('#station-step-2').click();
 async function sign(index=0){await entry.waitFor();await page.locator('#staff-entry-person').selectOption(f.people[index].id);await page.locator('#staff-entry-pin').fill(f.people[index].pin);await page.locator('#staff-entry-submit').click();await entry.waitFor({state:'hidden'});}
 const send=values=>page.evaluate(v=>window.__usbHidQa.send(v),values),stats=()=>page.evaluate(()=>({requests:window.__usbHidQa.hid.requests,lookups:window.__usbHidQa.hid.lookups,opens:window.__usbHidQa.scale.opens,closes:window.__usbHidQa.scale.closes,opened:window.__usbHidQa.scale.opened}));
 try{
  await page.goto(f.origin+'/');await entry.waitFor();await page.setViewportSize({width:1440,height:1000});
  ok((await stats()).requests===0&&(await stats()).opens===0,'A locked register never asks for hardware permission or opens the USB scale.');
  await sign();await page.waitForTimeout(100);
  ok((await stats()).requests===0&&(await stats()).opens===0,'Signing in alone leaves USB access untouched until the employee chooses Connect.');
  ok(!await connect.isVisible(),'Scale controls are kept off the starting address screen.');
  await boxes();
  ok(await connect.isVisible()&&await connect.isEnabled(),'The signed-in employee has one clearly named Connect USB scale action.');
  await page.evaluate(()=>window.__usbHidQa.hid.waitForPermission=true);await connect.click();
  ok(await connect.isDisabled()&&(await connect.innerText()).includes('browser')&&(await status.innerText()).includes('blue Connect'),'While the chooser is open, ShipSimple explains the blue browser Connect button and prevents duplicate attempts.');
  ok(await use(0).isDisabled()&&(await use(0).innerText()).includes('Finish connecting'),'A remembered permission is never presented as an opened scale or a usable weight.');
  await page.evaluate(()=>window.__usbHidQa.hid.allow());await page.waitForFunction(()=>window.__usbHidQa.scale.opened===true);
  ok(!await connect.isVisible()&&(await page.locator('#usb-scale-state').innerText())==='Connected'&&await page.locator('#usb-scale-disconnect').isVisible(),'The opened scale shows Connected and replaces Connect with Disconnect.');
  ok(await use(0).isDisabled()&&(await use(0).innerText()).includes('steady'),'The connected scale explains that a fresh steady reading is still needed.');
  ok((await stats()).requests===1&&(await stats()).opens===1,'Connect uses the controlled browser chooser once and opens the actual HID client.');
  ok(await page.evaluate(()=>JSON.stringify(window.__usbHidQa.hid.options.filters)==='[{"vendorId":3768,"usagePage":141,"usage":1}]'),'The chooser requests the Mettler weighing collection rather than keyboards or unrelated USB devices.');
  await send();await use(0).waitFor({state:'visible'});await page.waitForFunction(()=>!document.querySelector('[data-usb-scale-use]').disabled);
  ok((await status.innerText()).includes('5 lb 4 oz'),'A real client input event with descriptor-defined report ID17 and bit padding displays 5 lb 4 oz.');
  await use(0).click();
  ok(await page.locator('#weightLb').inputValue()==='5'&&await page.locator('#weightOz').inputValue()==='4','Use scale applies the reviewed pounds and ounces to Box1 through the existing shipping event.');
  ok(await use(0).isDisabled(),'A used reading is consumed so an accidental repeated click cannot reuse it.');
  await page.locator('#station-step-1').click();await boxes();
  ok(await page.locator('#weightLb').inputValue()==='5'&&await use(0).isDisabled()&&(await stats()).opens===1,'Visiting addresses and returning to boxes preserves the entered weight and the current scale connection.');
  await page.locator('#add-package-box').click();await use(1).waitFor();
  ok(await use(1).isDisabled(),'Adding a second box does not reuse the reading consumed by Box1.');
  await send();await send();
  ok(await use(0).isDisabled()&&await use(1).isDisabled()&&(await status.innerText()).includes('Box 1'),'Repeated stable reports from an unchanged load cannot weigh another box.');
  await send({status:2});await send();
  ok(await use(1).isEnabled(),'Removing the first box permits a genuinely separate box of the same weight.');
  await use(1).click();
  await send({status:3});await send();
  ok(await use(1).isEnabled(),'An observed lift and settle also allows re-weighing when the display never reported zero.');
  await use(1).click();
  await send({weight:225});await page.waitForFunction(()=>!document.querySelector('[data-usb-scale-use][data-box-index="1"]').disabled);await use(1).click();
  const second=await page.evaluate(async()=>{const m=await import('/packages-ui.mjs');return {lb:m.packageField('packages.1.weightLb').value,oz:m.packageField('packages.1.weightOz').value};});
  ok(second.lb==='2'&&second.oz==='4'&&await page.locator('#weightLb').inputValue()==='5','A separate fresh reading fills only Box2 and keeps Box1 unchanged.');
  const quick=page.locator('#shredding-scale-dialog');
  const openQuick=async()=>{
   await page.keyboard.press('Control+k');
   await page.locator('#command-palette-dialog [data-cmd-id="notary-shredding"]').click();
   await quick.waitFor();
  };
  const readScale=quick.getByRole('button',{name:'Read Scale',exact:true}),addShred=quick.locator('#ss-add-shred-btn');
  const pounds=quick.locator('#ss-shred-lb'),ounces=quick.locator('#ss-shred-oz'),tare=quick.getByLabel('Empty bin weight (lb)');
  const closeQuick=quick.locator('.ss-head').getByRole('button',{name:'Close',exact:true});
  await openQuick();
  ok(await addShred.isDisabled()&&await pounds.inputValue()==='','Quick Services opens without a sample weight or charge.');
  await send({weight:225});await readScale.click();
  ok(await addShred.isDisabled()&&await pounds.inputValue()===''&&(await quick.locator('.ss-scale-status').innerText()).includes('No new steady'),
    'Read Scale cannot copy a typed shipment or reuse the last box reading.');
  await send({status:3});await readScale.click();
  ok(await addShred.isDisabled(),'A moving bin cannot be charged.');
  await send({weight:1250});await readScale.click();
  await tare.fill('2.5');
  ok(await pounds.inputValue()==='12'&&await ounces.inputValue()==='8'&&(await addShred.innerText()).includes('$14.90')&&await use(0).isDisabled(),
    'The live bin weight is reserved for shredding and the charge uses the actual tare.');
  await quick.locator('.ss-scale-status').scrollIntoViewIfNeeded();
  await page.screenshot({path:'output/playwright/usb-scale262-shredding.png'});
  await page.setViewportSize({width:390,height:840});
  await addShred.scrollIntoViewIfNeeded();
  ok(await quick.evaluate(n=>n.scrollWidth<=n.clientWidth+2)&&await addShred.evaluate(n=>{
    const r=n.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&n.scrollWidth<=n.clientWidth+2;
  }),'Quick Services keeps the shredding total and action readable on a narrow register.');
  await page.screenshot({path:'output/playwright/usb-scale262-shredding-narrow.png'});
  await page.setViewportSize({width:1440,height:1000});
  await readScale.click();
  ok(await pounds.inputValue()===''&&await addShred.isDisabled(),'An unsuccessful second scale read cannot leave the previous bin charge active.');
  await pounds.fill('9');await ounces.fill('16');
  ok(await addShred.isDisabled(),'Out-of-range manual ounces cannot be charged.');
  await ounces.fill('8');
  ok(await addShred.isEnabled()&&(await addShred.innerText()).includes('$10.43'),'Clerks can enter manual weight while the scale has no new reading.');
  const minimum=quick.getByLabel('Minimum ($)');
  await minimum.fill('20');
  await closeQuick.click();await openQuick();
  ok(await addShred.isDisabled()&&await pounds.inputValue()===''&&await ounces.inputValue()==='','A previous bin weight is cleared when reopening Quick Services.');
  await pounds.fill('4');
  ok(await tare.inputValue()==='0'&&Number(await minimum.inputValue())===5&&(await addShred.innerText()).includes('$5.96'),'A new job starts with its own empty bin and minimum, without the prior override.');
  await closeQuick.click();await send({weight:1250});
  ok(await use(0).isDisabled()&&await use(1).isDisabled()&&await page.locator('#weightLb').inputValue()==='5'&&
     await page.evaluate(async()=>{const m=await import('/packages-ui.mjs');return m.packageField('packages.1.weightLb').value==='2';}),
    'Shredding leaves both shipment weights unchanged and never stages the same bin as a package.');
  for(const[scaleStatus,label]of [[3,'moving'],[2,'zero'],[6,'overload']]){await send({status:scaleStatus});ok(await use(0).isDisabled()&&await use(1).isDisabled(),'The '+label+' scale state disables every box weight action.');}
  await send({weight:100});await page.waitForFunction(()=>!document.querySelector('[data-usb-scale-use]').disabled);await page.waitForTimeout(6200);
  ok(await use(0).isDisabled()&&await use(1).isDisabled()&&(await status.innerText()).includes('new weight'),'An old steady reading expires and cannot be used after six seconds.');
  await send({weight:300});await page.waitForFunction(()=>!document.querySelector('[data-usb-scale-use]').disabled);await page.evaluate(()=>window.__usbHidQa.connection('disconnect'));await page.waitForFunction(()=>!window.__usbHidQa.scale.opened);
  ok(await use(0).isDisabled()&&await use(1).isDisabled(),'Unplugging the controlled USB device clears every available weight.');
  await page.evaluate(()=>window.__usbHidQa.connection('connect'));await page.waitForFunction(()=>window.__usbHidQa.scale.opened);ok((await stats()).requests===1,'A remembered device reconnects after its cable returns without another chooser.');
  await send({weight:400});await page.waitForFunction(()=>!document.querySelector('[data-usb-scale-use]').disabled);const beforeLock=await stats();await page.locator('#staff-lock').click();await entry.waitFor();await page.waitForFunction(()=>!window.__usbHidQa.scale.opened);
  ok((await stats()).closes>beforeLock.closes,'Locking the register closes this employee’s USB scale handle.');
  await send({weight:600});ok(await page.locator('#weightLb').inputValue()===''&&await use(0).isDisabled(),'The locked register hides the employee’s weight and ignores new scale reports.');
  await sign();await page.locator('#shipment-draft').getByRole('button',{name:'Resume customer',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('weightLb').value==='5');
  ok(await page.locator('#weightOz').inputValue()==='4'&&await use(1).count()===1,'The same employee can resume both boxes with the original weight after locking.');
  await page.locator('#staff-lock').click();
  await sign(1);await boxes();await page.waitForFunction(()=>window.__usbHidQa.scale.opened);await send({weight:125});await page.waitForFunction(()=>!document.querySelector('[data-usb-scale-use]').disabled);await use(0).click();
  ok(await page.locator('#staff-current-name').innerText()===f.people[1].name&&await page.locator('#weightLb').inputValue()==='1'&&await page.locator('#weightOz').inputValue()==='4'&&await use(1).count()===0,'The next employee reconnects locally and applies a new reading to their own shipment.');
  await page.locator('#add-package-box').click();await use(1).waitFor();
  await page.locator('#package-boxes>.package-box').nth(1).getByRole('button',{name:'Remove box',exact:true}).click();ok(await page.locator('[data-usb-scale-use]').count()===1&&await page.locator('#weightLb').inputValue()==='1','Removing an extra box removes its old scale action and keeps Box1 unchanged.');
  await page.locator('#add-package-box').click();await use(1).waitFor();await send({weight:200});await page.waitForFunction(()=>!document.querySelector('[data-usb-scale-use][data-box-index="1"]').disabled);await use(1).click();
  ok(await page.evaluate(async()=>{const m=await import('/packages-ui.mjs');return m.packageField('packages.1.weightLb').value==='2'&&m.packageField('packages.1.weightOz').value==='0';}),'A replacement second box receives the weight through its current input identity.');
  await page.setViewportSize({width:620,height:900});await page.evaluate(()=>document.documentElement.dataset.counterTheme='dark');await page.screenshot({path:'output/playwright/usb-scale262-dark-narrow.png'});ok(await page.locator('#usb-scale-panel').evaluate(n=>n.getBoundingClientRect().right<=innerWidth+1),'The USB scale connection panel fits a narrow large-control screen.');
  await page.setViewportSize({width:1440,height:1000});await page.evaluate(()=>document.documentElement.dataset.counterTheme='light');await page.screenshot({path:'output/playwright/usb-scale262-desktop.png'});
  await page.locator('#usb-scale-disconnect').click();await page.waitForFunction(()=>!window.__usbHidQa.scale.opened);const manual=await stats();await page.evaluate(()=>window.__usbHidQa.connection('connect'));await page.waitForTimeout(100);ok((await stats()).opens===manual.opens&&await use(0).isDisabled(),'Disconnect remains disconnected even when another device connection event arrives.');
  await page.locator('#shipment-draft[data-state="saved"]').waitFor();
  await page.reload();await page.waitForTimeout(300);ok((await stats()).opens===0&&await use(0).isDisabled(),'An explicit Disconnect stays off after reload even when Chrome still remembers permission.');
  await page.evaluate(()=>localStorage.removeItem('shipsimple.usb-scale.connected.v1'));await page.reload();await page.waitForFunction(()=>window.__usbHidQa.scale.opened===true);await boxes();ok((await stats()).requests===0&&!await connect.isVisible()&&(await page.locator('#usb-scale-state').innerText())==='Connected','An already-paired single scale reconnects without another chooser even when an older app did not save a connection preference.');
  ok(await use(0).isDisabled(),'Automatic reconnection does not reuse an old or missing weight.');await send({weight:350});await page.waitForFunction(()=>!document.querySelector('[data-usb-scale-use]').disabled);ok((await use(0).innerText()).includes('3 lb 8 oz'),'A new stable report after automatic reconnect makes the correct weight available.');
  await page.setViewportSize({width:320,height:900});await page.evaluate(()=>{document.documentElement.dataset.counterLarge='true';document.documentElement.dataset.counterTheme='dark';});await page.locator('#usb-scale-panel details summary').click();ok(await page.locator('#usb-scale-panel').evaluate(n=>n.scrollWidth<=n.clientWidth+2),'The connection state and one-click support help fit320px with large text.');
  const unchangedWeights=()=>page.evaluate(()=>[...document.querySelectorAll('#package-boxes input[id*=weight],#weightLb,#weightOz')].map(n=>[n.id,n.value]));const beforeTest=await unchangedWeights();await send({status:3});await page.locator('#usb-scale-test').click();const scaleTest=page.locator('#usb-scale-test-dialog');await scaleTest.waitFor();ok((await scaleTest.innerText()).includes('does not change any shipment weight')&&await page.locator('#usb-scale-test-confirm').isDisabled(),'Test scale opens a clearly read-only check and cannot confirm a moving or missing weight.');
  await send({weight:350});await page.waitForFunction(()=>!document.getElementById('usb-scale-test-confirm').disabled);ok((await page.locator('#usb-scale-test-value').innerText())==='3 lb 8 oz','Test scale displays the current descriptor-parsed live pounds and ounces.');ok(JSON.stringify(await unchangedWeights())===JSON.stringify(beforeTest),'Displaying a test weight does not fill or overwrite any shipment box.');ok(await scaleTest.evaluate(n=>n.scrollWidth<=n.clientWidth+2&&n.getBoundingClientRect().right<=innerWidth+1),'The scale test remains readable at320px with dark theme and large text.');await page.screenshot({path:'output/playwright/usb-scale271-test-dark-320.png'});await scaleTest.evaluate(n=>n.scrollTop=150);ok(await scaleTest.evaluate(n=>{const r=n.getBoundingClientRect(),head=n.querySelector('.usb-scale-test-heading').getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+4);return Math.abs(head.top-r.top)<=3&&!!hit.closest('.usb-scale-test-heading')&&parseFloat(getComputedStyle(n.querySelector('.usb-scale-test-value')).fontSize)>=28;}),'The scale test header has no exposed scroll gap and large text keeps the weight prominent.');await scaleTest.evaluate(n=>n.scrollTop=0);
  await send({status:3});ok(await page.locator('#usb-scale-test-confirm').isDisabled(),'Movement immediately disables the physical-display confirmation in the test.');await send({weight:350});await page.locator('#usb-scale-test-confirm').click();await scaleTest.waitFor({state:'hidden'});ok(JSON.stringify(await unchangedWeights())===JSON.stringify(beforeTest)&&await page.evaluate(()=>Object.values(JSON.parse(localStorage.getItem('shipsimple-device-checks-v1')||'{}')).some(row=>Number.isFinite(row.scale))),'Only an explicit fresh display comparison saves this PC’s human check and leaves shipment weights unchanged.');
  await page.setViewportSize({width:1440,height:1000});await page.evaluate(()=>{document.documentElement.dataset.counterLarge='false';document.documentElement.dataset.counterTheme='light';});await page.locator('#fast-more-summary').click();await page.locator('#station-devices').click();await page.locator('#dc-test-scale').waitFor();ok((await page.locator('#device-check-dialog').innerText()).includes('Package scale'),'Printers and equipment includes a first-class Package scale card instead of an obsolete manual-only note.');await page.locator('#dc-test-scale').click();await scaleTest.waitFor();ok(await page.locator('#device-check-dialog').isVisible(),'Equipment opens the same real USB scale test while retaining its parent window.');await page.locator('#usb-scale-test-close').click();await scaleTest.waitFor({state:'hidden'});ok(await page.locator('#dc-test-scale').isVisible()&&(await page.locator('[data-check=scale]').innerText()).includes('Last confirmed'),'Done returns directly to equipment with the local comparison date visible.');await page.locator('#dc-close').click();
  await page.locator('#usb-scale-test').click();await scaleTest.waitFor();await page.locator('#usb-scale-test-dialog').evaluate(n=>n.dispatchEvent(new Event('cancel',{cancelable:true})));await scaleTest.waitFor({state:'hidden'});ok(JSON.stringify(await unchangedWeights())===JSON.stringify(beforeTest),'Cancelling the test closes it without changing a shipment or its existing weight.');
  const proof=(await call('/api/usb-scale262/status')).body;ok(JSON.stringify(proof.original)===JSON.stringify(proof.preserved),'Scale actions leave the store, inventory, saved sale, drawer and shipment records unchanged.');ok(proof.external===0&&proof.smtpSend===0&&!proof.counters.purchases&&!proof.counters.prints,'Controlled USB checks make no carrier, payment, email or physical printer request.');ok(!result.errors.length&&!result.blocked.length,'The scale workflow has no uncaught browser error or outside network request.');
 }catch(error){result.failed++;result.error=error.stack;await page.screenshot({path:'output/playwright/usb-scale262-failure.png'}).catch(()=>{});}return result;
}
