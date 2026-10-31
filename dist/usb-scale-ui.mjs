import {createHidScaleClient} from './hid-scale-client.mjs';
import {packageCount,packageField} from './packages-ui.mjs';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const preference='shipsimple.usb-scale.connected.v1';
export function initUsbScale({getContext,announce=()=>{},clientFactory=createHidScaleClient}={}){
 const sheet=el('link');sheet.rel='stylesheet';sheet.href=new URL('./usb-scale-ui.css',import.meta.url).href;document.head.append(sheet);
 const panel=el('section',undefined,'usb-scale-panel');panel.id='usb-scale-panel';panel.setAttribute('aria-label','USB package scale');
 const title=el('strong','USB scale'),status=el('p','Connect this register’s Mettler Toledo scale once.','usb-scale-status');status.id='usb-scale-status';status.setAttribute('role','status');
 const connect=el('button','Connect USB scale','secondary-button'),disconnect=el('button','Disconnect','text-button');connect.type=disconnect.type='button';connect.id='usb-scale-connect';disconnect.id='usb-scale-disconnect';disconnect.hidden=true;
 const text=el('div');text.append(title,status);const buttons=el('div',undefined,'usb-scale-actions');buttons.append(connect,disconnect);panel.append(text,buttons);
 const details=el('details'),summary=el('summary','Scale connection help');details.append(summary,el('p','Use Microsoft Edge or Google Chrome. Connect the scale by USB and keep HIDPOS mode selected. Choose your Mettler Toledo scale in the browser’s Allow window. After it connects, place the packed box on the scale and use its weight beside that box. Each PC connects to its own scale. Close another shipping program if it is holding the USB connection. You can always type the displayed weight.'));panel.append(details);
 document.getElementById('package-boxes')?.before(panel);
 const client=clientFactory(),bindings=new Map();let identity='',request=0,disposed=false,lastAppliedSequence=0;
 const access=()=>{const s=getContext?.()?.state,p=s?.staff?.current;return !!s&&!s.staff?.signInRequired&&!!p&&(!Number.isFinite(p.expiresAt)||p.expiresAt>Date.now())&&document.body.dataset.hubOffline!=='true';};
 const key=()=>access()?String(getContext().state.station?.id||'local')+':'+getContext().state.staff.current.id:'';
 const remember=value=>{try{if(value)localStorage.setItem(preference,'true');else localStorage.removeItem(preference);}catch{}};
 const remembered=()=>{try{return localStorage.getItem(preference)==='true';}catch{return false;}};
 const weightText=r=>r.pounds+' lb '+r.ounces+' oz';
 function syncButtons(){
  for(const [input,binding]of bindings)if(!input.isConnected){binding.button.remove();bindings.delete(input);}
  for(let index=0;index<packageCount();index++){
   const lb=packageField('packages.'+index+'.weightLb'),oz=packageField('packages.'+index+'.weightOz');if(!lb||!oz)continue;
   let row=bindings.get(lb);if(!row){const button=el('button','Use scale weight','secondary-button usb-scale-use');button.type='button';button.dataset.usbScaleUse='';row={button,lb,oz,index};bindings.set(lb,row);lb.closest('.measurements')?.after(button);
    button.addEventListener('click',()=>{const reading=client.currentReading(),active=key();if(!reading||reading.sequence<=lastAppliedSequence||!active||active!==identity||!row.lb.isConnected||packageField('packages.'+row.index+'.weightLb')!==row.lb){status.textContent='Check this box and wait for a fresh, steady weight.';return;}
     lastAppliedSequence=reading.sequence;const boxIndex=row.index;document.dispatchEvent(new CustomEvent('shipsimple:scale-weight',{detail:{pounds:reading.pounds,ounces:reading.ounces,boxIndex,boxInputId:row.lb.id}}));announce('Scale weight entered for Box '+(boxIndex+1)+': '+weightText(reading)+'.');status.textContent='Box '+(boxIndex+1)+' now uses '+weightText(reading)+'. Weigh each additional box separately.';render();
    });
   }row.index=index;row.button.dataset.boxIndex=String(index);
  }
 }
 function render(){if(disposed)return;syncButtons();const snapshot=client.snapshot(),latest=access()?client.currentReading():null,reading=latest&&latest.sequence>lastAppliedSequence?latest:null;connect.hidden=!!snapshot.connected;connect.disabled=!access()||snapshot.status==='connecting';disconnect.hidden=!snapshot.connected;
  status.textContent=!access()?'Sign in to connect or use this register’s scale.':reading?'Steady weight: '+weightText(reading)+'. Choose Use scale beside the correct box.':latest?'Weight entered. Weigh the next box before using another reading.':snapshot.message;
  for(const row of bindings.values()){row.button.disabled=!reading;row.button.textContent=reading?'Use '+weightText(reading):'Use scale weight';row.button.setAttribute('aria-label',reading?'Use '+weightText(reading)+' for Box '+(row.index+1):'Use scale weight for Box '+(row.index+1));}
 }
 async function reflect(){const next=key();if(next!==identity){identity=next;lastAppliedSequence=0;const token=++request;await client.disconnect();if(token!==request||disposed)return;if(next&&remembered())await client.resume();}render();}
 connect.addEventListener('click',async()=>{if(!access())return;const owner=key(),token=++request;const pending=client.connect();render();try{await pending;if(token!==request||owner!==key()){await client.disconnect();return;}remember(client.snapshot().connected);}catch{status.textContent='The USB scale could not connect. Try again or enter its displayed weight.';}render();});
 disconnect.addEventListener('click',async()=>{request++;remember(false);await client.disconnect();render();});
 const stop=client.subscribe(render);const changed=()=>{reflect().catch(()=>{status.textContent='The scale is unavailable. You can still type the weight.';});};
 for(const name of ['shipsimple:state','shipsimple:staff','shipsimple:staff-entry'])document.addEventListener(name,changed);
 const boxes=()=>render();document.addEventListener('shipsimple:boxes-changed',boxes);changed();
 return {client,refresh:changed,async dispose(){disposed=true;request++;stop();for(const name of ['shipsimple:state','shipsimple:staff','shipsimple:staff-entry'])document.removeEventListener(name,changed);document.removeEventListener('shipsimple:boxes-changed',boxes);await client.dispose();for(const row of bindings.values())row.button.remove();panel.remove();}};
}
