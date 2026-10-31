async page=>{
 const context=page.context(),f=context.__usbScale262Fixture,result={actualFullApp:true,controlledHardware:true,memoryOnly:true,realStoreTouched:false,passed:0,failed:0,checks:[],errors:[],blocked:[]};context.__usbScale262Result=result;
 const ok=(value,label)=>{if(!value)throw Error(label);result.passed++;result.checks.push(label);};
 const call=(path,payload)=>page.evaluate(async({path,payload})=>{const session=await fetch('/api/session').then(r=>r.json()),response=await fetch(path,{method:payload===undefined?'GET':'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrfToken},...(payload===undefined?{}:{body:JSON.stringify(payload)})});return {status:response.status,body:await response.json()};},{path,payload});
 await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===f.origin||u.protocol==='data:')return route.continue();result.blocked.push(u.origin);return route.abort();});page.on('pageerror',error=>result.errors.push(error.message));page.setDefaultTimeout(10000);
 await page.addInitScript(({descriptor})=>{
  class Scale extends EventTarget{constructor(){super();Object.assign(this,descriptor);this.opened=false;this.opens=0;this.closes=0;}async open(){this.opens++;if(this.failOpen)throw Error('Synthetic other shipping program holds USB');this.opened=true;}async close(){this.opened=false;this.closes++;}}
  const scale=new Scale(),hid=new EventTarget();hid.granted=false;hid.requests=0;hid.lookups=0;hid.getDevices=async()=>{hid.lookups++;return hid.granted?[scale]:[];};hid.requestDevice=options=>{hid.requests++;hid.options=options;hid.granted=true;return Promise.resolve([scale]);};
  const send=(values={})=>{const {status=4,unit=12,scaling=-2,weight=525}=values,bytes=new Uint8Array(6);let cursor=3;for(const[value,bits]of [[status,8],[unit,8],[scaling<0?256+scaling:scaling,8],[weight,16]])for(let bit=0;bit<bits;bit++,cursor++)if((Math.floor(value/2**bit)&1)!==0)bytes[cursor>>3]|=1<<(cursor&7);const event=new Event('inputreport');Object.assign(event,{device:scale,reportId:17,data:new DataView(bytes.buffer)});scale.dispatchEvent(event);};
  const connection=type=>{const event=new Event(type);event.device=scale;hid.dispatchEvent(event);};
  Object.defineProperty(navigator,'hid',{configurable:true,value:hid});window.__usbHidQa={scale,hid,send,connection};localStorage.removeItem('shipsimple.usb-scale.connected.v1');
 },{descriptor:f.descriptor});
 const entry=page.locator('#staff-entry-dialog'),connect=page.locator('#usb-scale-connect'),status=page.locator('#usb-scale-status'),use=index=>page.locator('[data-usb-scale-use][data-box-index="'+index+'"]');
 async function sign(index=0){await entry.waitFor();await page.locator('#staff-entry-person').selectOption(f.people[index].id);await page.locator('#staff-entry-pin').fill(f.people[index].pin);await page.locator('#staff-entry-submit').click();await entry.waitFor({state:'hidden'});}
 const send=values=>page.evaluate(v=>window.__usbHidQa.send(v),values),stats=()=>page.evaluate(()=>({requests:window.__usbHidQa.hid.requests,lookups:window.__usbHidQa.hid.lookups,opens:window.__usbHidQa.scale.opens,closes:window.__usbHidQa.scale.closes,opened:window.__usbHidQa.scale.opened}));
 try{
  await page.goto(f.origin+'/');await entry.waitFor();await page.setViewportSize({width:1440,height:1000});
  ok((await stats()).requests===0&&(await stats()).opens===0,'A locked register never asks for hardware permission or opens the USB scale.');
  await sign();await page.waitForTimeout(100);
  ok((await stats()).requests===0&&(await stats()).opens===0,'Signing in alone leaves USB access untouched until the employee chooses Connect.');
  ok(await connect.isVisible()&&await connect.isEnabled(),'The signed-in employee has one clearly named Connect USB scale action.');
  await connect.click();await page.waitForFunction(()=>window.__usbHidQa.scale.opened===true);
  ok((await stats()).requests===1&&(await stats()).opens===1,'Connect uses the controlled browser chooser once and opens the actual HID client.');
  ok(await page.evaluate(()=>JSON.stringify(window.__usbHidQa.hid.options.filters)==='[{"vendorId":3768,"usagePage":141,"usage":1}]'),'The chooser requests the Mettler weighing collection rather than keyboards or unrelated USB devices.');
  await send();await use(0).waitFor({state:'visible'});await page.waitForFunction(()=>!document.querySelector('[data-usb-scale-use]').disabled);
  ok((await status.innerText()).includes('5 lb 4 oz'),'A real client input event with descriptor-defined report ID17 and bit padding displays 5 lb 4 oz.');
  await use(0).click();
  ok(await page.locator('#weightLb').inputValue()==='5'&&await page.locator('#weightOz').inputValue()==='4','Use scale applies the reviewed pounds and ounces to Box1 through the existing shipping event.');
  ok(await use(0).isDisabled(),'A used reading is consumed so an accidental repeated click cannot reuse it.');
  await page.locator('#add-package-box').click();await use(1).waitFor();
  ok(await use(1).isDisabled(),'Adding a second box does not reuse the reading consumed by Box1.');
  await send({weight:225});await page.waitForFunction(()=>!document.querySelector('[data-usb-scale-use][data-box-index="1"]').disabled);await use(1).click();
  const second=await page.evaluate(async()=>{const m=await import('/packages-ui.mjs');return {lb:m.packageField('packages.1.weightLb').value,oz:m.packageField('packages.1.weightOz').value};});
  ok(second.lb==='2'&&second.oz==='4'&&await page.locator('#weightLb').inputValue()==='5','A separate fresh reading fills only Box2 and keeps Box1 unchanged.');
  for(const[scaleStatus,label]of [[3,'moving'],[2,'zero'],[6,'overload']]){await send({status:scaleStatus});ok(await use(0).isDisabled()&&await use(1).isDisabled(),'The '+label+' scale state disables every box weight action.');}
  await send({weight:100});await page.waitForFunction(()=>!document.querySelector('[data-usb-scale-use]').disabled);await page.waitForTimeout(6200);
  ok(await use(0).isDisabled()&&await use(1).isDisabled()&&(await status.innerText()).includes('new weight'),'An old steady reading expires and cannot be used after six seconds.');
  await send({weight:300});await page.waitForFunction(()=>!document.querySelector('[data-usb-scale-use]').disabled);await page.evaluate(()=>window.__usbHidQa.connection('disconnect'));await page.waitForFunction(()=>!window.__usbHidQa.scale.opened);
  ok(await use(0).isDisabled()&&await use(1).isDisabled(),'Unplugging the controlled USB device clears every available weight.');
  await page.evaluate(()=>window.__usbHidQa.connection('connect'));await page.waitForFunction(()=>window.__usbHidQa.scale.opened);ok((await stats()).requests===1,'A remembered device reconnects after its cable returns without another chooser.');
  await send({weight:400});await page.waitForFunction(()=>!document.querySelector('[data-usb-scale-use]').disabled);const beforeLock=await stats();await page.locator('#staff-lock').click();await entry.waitFor();await page.waitForFunction(()=>!window.__usbHidQa.scale.opened);
  ok((await stats()).closes>beforeLock.closes,'Locking the register closes this employee’s USB scale handle.');
  await send({weight:600});ok(await page.locator('#weightLb').inputValue()==='5','Reports after locking cannot overwrite the unfinished shipment.');
  await sign(1);await page.waitForFunction(()=>window.__usbHidQa.scale.opened);await send({weight:125});await page.waitForFunction(()=>!document.querySelector('[data-usb-scale-use]').disabled);await use(0).click();
  ok(await page.locator('#staff-current-name').innerText()===f.people[1].name&&await page.locator('#weightLb').inputValue()==='1'&&await page.locator('#weightOz').inputValue()==='4','The next employee reconnects locally and can apply only their new reading.');
  await page.locator('#package-boxes>.package-box').nth(1).getByRole('button',{name:'Remove box',exact:true}).click();ok(await page.locator('[data-usb-scale-use]').count()===1&&await page.locator('#weightLb').inputValue()==='1','Removing an extra box removes its old scale action and keeps Box1 unchanged.');
  await page.locator('#add-package-box').click();await use(1).waitFor();await send({weight:200});await page.waitForFunction(()=>!document.querySelector('[data-usb-scale-use][data-box-index="1"]').disabled);await use(1).click();
  ok(await page.evaluate(async()=>{const m=await import('/packages-ui.mjs');return m.packageField('packages.1.weightLb').value==='2'&&m.packageField('packages.1.weightOz').value==='0';}),'A replacement second box receives the weight through its current input identity.');
  await page.setViewportSize({width:620,height:900});await page.evaluate(()=>document.documentElement.dataset.counterTheme='dark');await page.screenshot({path:'output/playwright/usb-scale262-dark-narrow.png'});ok(await page.locator('#usb-scale-panel').evaluate(n=>n.getBoundingClientRect().right<=innerWidth+1),'The USB scale connection panel fits a narrow large-control screen.');
  await page.setViewportSize({width:1440,height:1000});await page.evaluate(()=>document.documentElement.dataset.counterTheme='light');await page.screenshot({path:'output/playwright/usb-scale262-desktop.png'});
  await page.locator('#usb-scale-disconnect').click();await page.waitForFunction(()=>!window.__usbHidQa.scale.opened);const manual=await stats();await page.evaluate(()=>window.__usbHidQa.connection('connect'));await page.waitForTimeout(100);ok((await stats()).opens===manual.opens&&await use(0).isDisabled(),'Disconnect remains disconnected even when another device connection event arrives.');
  const proof=(await call('/api/usb-scale262/status')).body;ok(JSON.stringify(proof.original)===JSON.stringify(proof.preserved),'Scale actions leave the store, inventory, saved sale, drawer and shipment records unchanged.');ok(proof.external===0&&proof.smtpSend===0&&!proof.counters.purchases&&!proof.counters.prints,'Controlled USB checks make no carrier, payment, email or physical printer request.');ok(!result.errors.length&&!result.blocked.length,'The scale workflow has no uncaught browser error or outside network request.');
 }catch(error){result.failed++;result.error=error.stack;await page.screenshot({path:'output/playwright/usb-scale262-failure.png'}).catch(()=>{});}return result;
}
