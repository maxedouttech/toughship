import {METTLER_VENDOR_ID,SCALE_USAGE_PAGE,SCALE_USAGE,compileHidScaleDescriptor,isMettlerHidScale,parseHidScaleReport} from './hid-scale-core.mjs';

/** Read-only, physical-register-local HID connection. Construction opens nothing. */
export function createHidScaleClient({hid=globalThis.navigator?.hid,onChange=()=>{},now=Date.now,monotonicNow=()=>globalThis.performance?.now?.()??Date.now(),setTimer=setTimeout,clearTimer=clearTimeout,staleAfterMs=6000}={}){
 if(!Number.isFinite(staleAfterMs)||staleAfterMs<250||staleAfterMs>30000)throw new TypeError('Choose a short USB weight freshness limit.');
 const supported=!!hid?.requestDevice&&!!hid?.getDevices,listeners=new Set([onChange]);let device=null,lastDevice=null,lastReport=null,reportCount=0,layout=null,generation=0,disposed=false,staleTimer=null,sequence=0,receivedMono=null,connecting=false,autoEnabled=false;
 let state={status:supported?'permission_required':'unsupported',connected:false,deviceName:'',message:supported?'Connect this register’s USB scale once to allow automatic readings.':'Open ShipSimple in Microsoft Edge or Google Chrome to connect this USB scale.'};
 const copy=value=>structuredClone(value);
 function snapshot(){const elapsed=receivedMono===null?NaN:monotonicNow()-receivedMono;if(state.status==='stable'&&(!Number.isFinite(elapsed)||elapsed<0||elapsed>staleAfterMs))return {...copy(state),status:'stale',reading:undefined,message:'Waiting for a new weight. Lift the box, then place it on the scale again.'};return copy(state);}
 function emit(next){state=next;for(const listener of listeners)try{listener(snapshot());}catch{}}
 function clearReading(){clearTimer(staleTimer);staleTimer=null;receivedMono=null;}
 function invalid(status,message){clearReading();emit({status,connected:!!device?.opened,deviceName:layout?.deviceName||state.deviceName||'',message});}
 async function release(){clearReading();const prior=device;device=null;layout=null;if(prior){prior.removeEventListener('inputreport',input);try{if(prior.opened)await prior.close();}catch{}}}
 function input(event){
  if(disposed||event.device!==device||!device?.opened)return;
  reportCount++;lastReport={reportId:event.reportId,bytes:event.data?.byteLength||0};
  try{const value=parseHidScaleReport(layout,event);if(value.status==='ignored')return;clearReading();if(value.status!=='stable'){emit({...value,connected:true,deviceName:layout.deviceName});return;}
   receivedMono=monotonicNow();if(!Number.isFinite(receivedMono)){invalid('invalid','The scale reading could not be timed. Reconnect the scale before using its weight.');return;}const reading={...value.reading,receivedAt:now(),sequence:++sequence};emit({...value,reading,connected:true,deviceName:layout.deviceName});
   const own=generation;staleTimer=setTimer(()=>{if(!disposed&&own===generation&&state.status==='stable')invalid('stale','Waiting for a new weight. Lift the box, then place it on the scale again.');},staleAfterMs+1);staleTimer?.unref?.();
  }catch(error){invalid('invalid',error.message||'The scale’s reading could not be confirmed. Check its display.');}
 }
 async function attach(next,own){
  lastDevice=next;lastReport=null;reportCount=0;const descriptor=compileHidScaleDescriptor(next);await release();if(disposed||own!==generation)return snapshot();device=next;layout=descriptor;
  emit({status:'connecting',connected:false,deviceName:layout.deviceName,message:'Connecting to this register’s scale…'});device.addEventListener('inputreport',input);
  try{if(!next.opened)await next.open();if(disposed||own!==generation){if(device===next)await release();else if(next.opened)await next.close();return snapshot();}if(state.status==='connecting')emit({status:'waiting',connected:true,deviceName:layout.deviceName,message:'Put a box on the scale and wait for its weight to stop changing.'});}
  catch(error){if(own===generation){await release();emit({status:'busy',connected:false,deviceName:descriptor.deviceName,message:'The scale could not open. Close other shipping software using it, check the USB cable, then connect again.'});}}return snapshot();
 }
 async function connect(){
  if(disposed||!supported)return snapshot();if(connecting)return snapshot();autoEnabled=true;connecting=true;const own=++generation;
  // requestDevice must run directly in the real Connect button gesture, before
  // awaiting any application/session work. No browser permission is bypassed.
  let chosen;try{chosen=hid.requestDevice({filters:[{vendorId:METTLER_VENDOR_ID,usagePage:SCALE_USAGE_PAGE,usage:SCALE_USAGE}]});clearReading();invalid('choosing','In the browser window, select the scale and click the blue Connect button. “Paired” means the browser remembers permission; it is not a weight reading.');}catch(error){connecting=false;invalid('permission_required','Choose the Mettler Toledo scale in the connection window.');return snapshot();}
  try{const devices=await chosen;if(disposed||own!==generation)return snapshot();if(!Array.isArray(devices)||devices.length!==1){if(!device)invalid('permission_required','No scale was selected. Choose Connect scale when you are ready.');return snapshot();}return await attach(devices[0],own);}
  catch(error){if(!disposed&&own===generation){await release();emit({status:error.code==='SCALE_DESCRIPTOR_UNSUPPORTED'?'unsupported_report':'permission_required',connected:false,deviceName:'',message:error.code?.startsWith('SCALE_')?error.message:'Scale access was not allowed. Choose Connect scale and allow this register’s Mettler Toledo scale.'});}return snapshot();}finally{connecting=false;}
 }
 async function resume(){
  if(disposed||!supported||connecting||device?.opened)return snapshot();autoEnabled=true;connecting=true;const own=++generation;
  try{const granted=(await hid.getDevices()).filter(isMettlerHidScale);if(disposed||own!==generation)return snapshot();if(granted.length!==1){invalid(granted.length?'choice_required':'permission_required',granted.length?'More than one scale is allowed. Choose Connect scale to select the scale at this register.':'Connect this register’s USB scale once to allow automatic readings.');return snapshot();}return await attach(granted[0],own);}
  catch(error){if(!disposed&&own===generation){await release();emit({status:'unsupported_report',connected:false,deviceName:'',message:error.code?.startsWith('SCALE_')?error.message:'The scale could not reconnect. Choose Connect scale or enter the display weight.'});}return snapshot();}finally{connecting=false;}
 }
 async function disconnect(){autoEnabled=false;const own=++generation;await release();if(!disposed&&own===generation)emit({status:'disconnected',connected:false,deviceName:'',message:'Scale disconnected. You can enter the weight shown on its display.'});return snapshot();}
 const unplug=event=>{if(event.device===device){const own=++generation;void release().then(()=>{if(!disposed&&own===generation)emit({status:'disconnected',connected:false,deviceName:'',message:'Check this register’s scale USB cable. Weight entry is still available.'});});}},plug=()=>{if(!disposed&&autoEnabled&&!device&&!connecting)void resume();};if(supported){hid.addEventListener?.('disconnect',unplug);hid.addEventListener?.('connect',plug);}
 async function dispose(){if(disposed)return;disposed=true;generation++;hid?.removeEventListener?.('disconnect',unplug);hid?.removeEventListener?.('connect',plug);await release();listeners.clear();}
 function currentReading(){const current=snapshot();return current.status==='stable'&&current.reading?copy(current.reading):null;}
 function diagnostics(){const current=snapshot(),fields=['reportSize','reportCount','isArray','isRange','isAbsolute','isConstant','isBufferedBytes','logicalMinimum','logicalMaximum','unitExponent','usageMinimum','usageMaximum','usages'];return {version:1,browserHidAvailable:supported,status:current.status,connected:current.connected,message:current.message,reportCount,lastReport:lastReport?{...lastReport}:null,device:lastDevice?{name:String(lastDevice.productName||'').slice(0,100),vendorId:lastDevice.vendorId,productId:lastDevice.productId,opened:lastDevice.opened,collections:(lastDevice.collections||[]).slice(0,16).map(c=>({usagePage:c.usagePage,usage:c.usage,inputReports:(c.inputReports||[]).slice(0,32).map(r=>({reportId:r.reportId,items:(r.items||[]).slice(0,64).map(item=>Object.fromEntries(fields.filter(k=>item[k]!==undefined).map(k=>[k,Array.isArray(item[k])?item[k].slice(0,128):item[k]])))}))}))}:null};}
 return {supported,connect,resume,disconnect,dispose,snapshot,currentReading,diagnostics,subscribe(listener){if(typeof listener!=='function')throw new TypeError('A scale listener is required.');listeners.add(listener);listener(snapshot());return ()=>listeners.delete(listener);}};
}
