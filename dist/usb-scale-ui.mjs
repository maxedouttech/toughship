import {createHidScaleClient} from './hid-scale-client.mjs';
import {packageCount,packageField} from './packages-ui.mjs';
import {icon} from './counter-icons.mjs';
import {privateViewIdentity} from './private-view-scope.mjs';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const preference='shipsimple.usb-scale.connected.v1';
export function initUsbScale({getContext,announce=()=>{},clientFactory=createHidScaleClient}={}){
 const sheet=el('link');sheet.rel='stylesheet';sheet.href=new URL('./usb-scale-ui.css',import.meta.url).href;document.head.append(sheet);
 const panel=el('section',undefined,'usb-scale-panel');panel.id='usb-scale-panel';panel.setAttribute('aria-label','USB package scale');
 const title=el('strong','Package scale'),stateLabel=el('span','Not connected','usb-scale-state'),status=el('p','Connect this register’s Mettler Toledo scale once.','usb-scale-status');stateLabel.id='usb-scale-state';status.id='usb-scale-status';status.setAttribute('role','status');
 const connect=el('button','Connect USB scale','secondary-button'),testScale=el('button','Test scale','secondary-button'),disconnect=el('button','Disconnect','text-button');connect.type=disconnect.type=testScale.type='button';connect.id='usb-scale-connect';testScale.id='usb-scale-test';disconnect.id='usb-scale-disconnect';disconnect.hidden=true;
 const text=el('div',undefined,'usb-scale-copy'),heading=el('div',undefined,'usb-scale-identity');
 heading.append(icon('scale',18),title,stateLabel);
 text.append(heading,status);
 const buttons=el('div',undefined,'usb-scale-actions');buttons.append(connect,testScale,disconnect);panel.append(text,buttons);
 const details=el('details',undefined,'usb-scale-help'),summary=el('summary','Scale help');details.append(summary,el('p','Use Microsoft Edge or Google Chrome. Connect the scale by USB and keep HIDPOS mode selected. In the browser window, select BCA-222 or your Mettler Toledo scale, then click the blue Connect button. “Paired” only means Chrome remembers permission. After ToughShip says Connected, lift the box and place it back on the scale. Use weight becomes available only after a new, steady reading above zero. Close other shipping software if it is holding the USB connection. You can always type the weight shown on the scale. Each PC uses its own scale.'));panel.append(details);
 const scaleAnchor=document.querySelector('#station-boxes>.package-box-controls')||document.getElementById('package-boxes');scaleAnchor?.after(panel);
 const client=clientFactory(),bindings=new Map();
 let identity='',request=0,disposed=false,consumed=null;
 const copyHelp=el('button','Copy scale connection details','secondary-button'),helpResult=el('p','','usb-scale-status'),helpText=el('textarea');copyHelp.type='button';copyHelp.id='usb-scale-copy-help';helpText.readOnly=true;helpText.hidden=true;helpText.setAttribute('aria-label','Scale connection details');details.append(copyHelp,helpResult,helpText);copyHelp.addEventListener('click',async()=>{if(!access())return;const info=JSON.stringify({appVersion:getContext()?.state?.version,...client.diagnostics?.()},null,2);try{await navigator.clipboard.writeText(info);helpResult.textContent='Scale details copied. Paste them into your support message. No customer or shipment details are included.';helpText.hidden=true;}catch{helpText.value=info;helpText.hidden=false;helpText.focus();helpText.select();helpResult.textContent='These are the scale connection details. Press Ctrl+C to copy them into your support message.';}});
 const access=()=>{const s=getContext?.()?.state,p=s?.staff?.current;return !!s&&!s.staff?.signInRequired&&!!p&&(!Number.isFinite(p.expiresAt)||p.expiresAt>Date.now())&&document.body.dataset.hubOffline!=='true'&&document.body.dataset.staffEntryRequired!=='true';};
 const key=()=>access()?privateViewIdentity({...getContext().state,manager:{}}):'';
 const remember=value=>{try{localStorage.setItem(preference,value?'true':'off');}catch{}};
 const remembered=()=>{try{return localStorage.getItem(preference)!=='off';}catch{return true;}};
 const weightText=r=>r.pounds+' lb '+r.ounces+' oz';
 // Some scales keep reporting the same settled load. A new sequence number
 // alone does not mean the clerk has put another box on the scale.
 function availableWeight(snapshot){
  if(disposed||!identity||identity!==key()||!snapshot.connected)return null;
  if(snapshot.status==='moving'||snapshot.status==='zero')consumed=null;
  const reading=client.currentReading();
  if(!reading)return null;
  if(consumed&&consumed.pounds===reading.pounds&&consumed.ounces===reading.ounces)return null;
  consumed=null;
  return reading;
 }
 function takeWeight(destination){
  const reading=availableWeight(client.snapshot());
  if(!reading)return null;
  const {pounds,ounces}=reading;
  consumed={pounds,ounces,destination};
  return {pounds,ounces};
 }
 function readForShredding(event){
  if(typeof event.detail?.accept!=='function')return;
  const weight=takeWeight('shredding');
  if(weight)event.detail.accept(weight);
  render();
 }
 document.addEventListener('shipsimple:request-shredding-weight',readForShredding);
 const testDialog=el('dialog',undefined,'usb-scale-test-dialog');testDialog.id='usb-scale-test-dialog';testDialog.setAttribute('aria-labelledby','usb-scale-test-title');const testHeader=el('header',undefined,'usb-scale-test-heading'),testHeading=el('div'),testTitle=el('h2','Test your USB scale'),testClose=el('button','Done','secondary-button');testTitle.id='usb-scale-test-title';testClose.id='usb-scale-test-close';testClose.type='button';testHeading.append(icon('scale',38),testTitle);testHeader.append(testHeading,testClose);const testBody=el('div',undefined,'usb-scale-test-body'),testIntro=el('p','This test reads the scale beside this PC. It does not change any shipment weight.'),testState=el('p','','usb-scale-test-state'),testValue=el('p','Waiting for weight','usb-scale-test-value'),testMessage=el('p','','usb-scale-status'),testConnect=el('button','Connect USB scale','primary-button'),testConfirm=el('button','Yes, this matches the scale display','primary-button');testConnect.type=testConfirm.type='button';testState.id='usb-scale-test-state';testValue.id='usb-scale-test-value';testValue.setAttribute('role','status');testMessage.id='usb-scale-test-message';testConnect.id='usb-scale-test-connect';testConfirm.id='usb-scale-test-confirm';const testSteps=el('ol');for(const line of ['Connect the scale by USB and leave it in HIDPOS mode.','Put a box or a known-weight item on the scale and let it settle.','Compare the live weight here with the scale display, then confirm below.'])testSteps.append(el('li',line));testBody.append(testIntro,testSteps,testState,testValue,testMessage,testConnect,testConfirm);testDialog.append(testHeader,testBody);document.body.append(testDialog);let testViewer='',testOpener;
 function openTest(){if(!access())return;testViewer=key();testOpener=document.activeElement;if(!testDialog.open)testDialog.showModal();render();testTitle.tabIndex=-1;testTitle.focus();}
 function closeTest(){testDialog.close();}
 function renderTest(snapshot){if(!testDialog.open)return;if(!access()||testViewer!==key()){closeTest();return;}const reading=client.currentReading();testState.textContent=snapshot.connected?'USB scale connected'+(snapshot.deviceName?' · '+snapshot.deviceName:''):'Scale is not connected';testValue.textContent=reading?weightText(reading):snapshot.status==='zero'?'0 lb 0 oz — put an item on the scale':'Waiting for a steady weight';testMessage.textContent=snapshot.message;testConfirm.disabled=!reading;testConnect.hidden=!!snapshot.connected;testConnect.disabled=['choosing','connecting'].includes(snapshot.status);testConnect.textContent=snapshot.status==='choosing'?'Choose scale in browser…':snapshot.status==='connecting'?'Connecting…':'Connect USB scale';testDialog.dataset.scaleReady=String(!!reading);}
 testScale.addEventListener('click',openTest);testClose.addEventListener('click',closeTest);testDialog.addEventListener('cancel',event=>{event.preventDefault();closeTest();});testDialog.addEventListener('close',()=>{if(testDialog.open)return;testValue.textContent='Waiting for weight';testMessage.textContent='';if(access()&&testViewer===key()&&testOpener?.isConnected)testOpener.focus({preventScroll:true});testViewer='';});testConfirm.addEventListener('click',()=>{const reading=client.currentReading();if(!reading||!access()||testViewer!==key()){render();return;}document.dispatchEvent(new CustomEvent('shipsimple:usb-scale-tested',{detail:{stationId:getContext().state.station?.id||'local',at:Date.now()}}));announce('Scale display comparison confirmed on this PC. Shipment weights were not changed.');closeTest();});document.addEventListener('shipsimple:test-usb-scale',openTest);
 function syncButtons(){
  for(const [input,binding]of bindings)if(!input.isConnected){binding.button.remove();bindings.delete(input);}
  for(let index=0;index<packageCount();index++){
   const lb=packageField('packages.'+index+'.weightLb'),oz=packageField('packages.'+index+'.weightOz');if(!lb||!oz)continue;
   let row=bindings.get(lb);if(!row){const button=el('button','Use scale weight','secondary-button usb-scale-use');button.type='button';button.dataset.usbScaleUse='';row={button,lb,oz,index};bindings.set(lb,row);lb.closest('.measurements')?.after(button);
    button.addEventListener('click',()=>{
     const boxIndex=row.index;
     if(!row.lb.isConnected||!row.oz.isConnected||packageField('packages.'+boxIndex+'.weightLb')!==row.lb||packageField('packages.'+boxIndex+'.weightOz')!==row.oz)return;
     const reading=takeWeight('Box '+(boxIndex+1));
     if(!reading){render();return;}
     document.dispatchEvent(new CustomEvent('shipsimple:scale-weight',{detail:{...reading,boxIndex,boxInputId:row.lb.id}}));
     announce('Scale weight entered for Box '+(boxIndex+1)+': '+weightText(reading)+'.');
     render();
    });
   }row.index=index;row.button.dataset.boxIndex=String(index);
  }
 }
 function render(){if(disposed)return;syncButtons();const snapshot=client.snapshot(),reading=availableWeight(snapshot),used=consumed&&snapshot.status==='stable',pending=['choosing','connecting'].includes(snapshot.status);connect.hidden=!!snapshot.connected;connect.disabled=!access()||pending||snapshot.connected;connect.textContent=snapshot.connected?'USB scale connected':snapshot.status==='choosing'?'Choose scale in browser…':snapshot.status==='connecting'?'Connecting to scale…':'Connect USB scale';disconnect.hidden=!snapshot.connected;panel.dataset.scaleState=!access()?'locked':reading?'ready':snapshot.connected?'connected':pending?'connecting':'disconnected';panel.setAttribute('aria-busy',String(pending));
  stateLabel.textContent=!access()?'Sign in first':reading?'Ready to use':snapshot.connected?'Connected':snapshot.status==='choosing'?'Waiting for browser approval':snapshot.status==='connecting'?'Opening scale':'Not connected';
  status.textContent=!access()?'Sign in to connect or use this register’s scale.':reading?'Steady weight: '+weightText(reading)+'. Use it beside the correct box.':used?'Used '+weightText(consumed)+' for '+consumed.destination+'. Lift the item, then weigh the next one.':snapshot.message;
  for(const row of bindings.values()){row.button.disabled=!reading;row.button.textContent=reading?'Use '+weightText(reading):!access()?'Sign in to use scale':pending?'Finish connecting scale':!snapshot.connected?'Connect scale first':used?'Weigh the next box':snapshot.status==='moving'?'Wait for weight to settle':snapshot.status==='zero'?'Put a box on the scale':snapshot.status==='stale'?'Weigh the box again':'Waiting for steady weight';row.button.title=reading?'Enter this reading for Box '+(row.index+1):status.textContent;row.button.setAttribute('aria-label',reading?'Use '+weightText(reading)+' for Box '+(row.index+1):row.button.textContent+' for Box '+(row.index+1));}
  testScale.disabled=!access()||pending;renderTest(snapshot);
 }
 async function reflect(){const next=key();if(next!==identity){identity=next;consumed=null;const token=++request;await client.disconnect();if(token!==request||disposed)return;if(next&&remembered())await client.resume();}render();}
 async function connectScale(){if(!access())return;const owner=key(),token=++request;const pending=client.connect();render();try{await pending;if(token!==request||owner!==key()){await client.disconnect();return;}if(client.snapshot().connected)remember(true);}catch{status.textContent='The USB scale could not connect. Try again or enter its displayed weight.';}render();}connect.addEventListener('click',connectScale);testConnect.addEventListener('click',connectScale);
 disconnect.addEventListener('click',async()=>{request++;remember(false);await client.disconnect();render();});
 const stop=client.subscribe(render);const changed=()=>{reflect().catch(()=>{status.textContent='The scale is unavailable. You can still type the weight.';});};
 for(const name of ['shipsimple:state','shipsimple:staff','shipsimple:staff-entry'])document.addEventListener(name,changed);
 const boxes=()=>render();document.addEventListener('shipsimple:boxes-changed',boxes);changed();
 return {client,refresh:changed,test:openTest,async dispose(){disposed=true;request++;stop();document.removeEventListener('shipsimple:request-shredding-weight',readForShredding);for(const name of ['shipsimple:state','shipsimple:staff','shipsimple:staff-entry'])document.removeEventListener(name,changed);document.removeEventListener('shipsimple:boxes-changed',boxes);document.removeEventListener('shipsimple:test-usb-scale',openTest);await client.dispose();for(const row of bindings.values())row.button.remove();testDialog.remove();panel.remove();}};
}
