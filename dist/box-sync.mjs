import {api,getContext,refreshConnectedState,invalidatePackage} from './connected.mjs';
import {getPackageSnapshot,importHelperBoxDetails,announce} from './app.mjs';
import {showAutomaticCarrierPrices,clearAutomaticCarrierPrices} from './carrier-price.mjs';

const $=id=>document.getElementById(id);
const carriers={dhl:'DHL',fedex:'FedEx',ups:'UPS',usps:'USPS'};
const carrierName=()=>carriers[lease?.carrier]||'carrier';
const node=(tag,text,css)=>{const element=document.createElement(tag);if(text!==undefined)element.textContent=text;if(css)element.className=css;return element;};
const measurementFields=['weightLb','weightOz','length','width','height'];
const boxes=()=>{const shipment=getPackageSnapshot().shipment;return shipment.packages||[shipment];};
const measurements=value=>JSON.stringify(value.map(box=>Object.fromEntries(measurementFields.map(key=>[key,Number(box[key]||0)]))));
const fingerprint=()=>measurements(boxes());
const shipmentFingerprint=()=>getPackageSnapshot().fingerprint;
const guardedFingerprint=()=>lease?.includeRates?shipmentFingerprint():fingerprint();
let initialized=false,booted=false,registering=false,draftId=null,wantedDraft=null,lease=null,generation=0,polling=false,applying=false,pendingSequence=0,statusSequence=0,checkingManualEdit=0;
const blockedLeases=new Set();
const locallyIssuedDrafts=new Set();
let root,message,stop;
let observedShipment='';
const same=(token,expectedDraft,expectedLease)=>token===generation&&draftId===expectedDraft&&lease?.id===expectedLease&&!blockedLeases.has(expectedLease)&&!getContext().state?.shipping?.hold;
function render(text){
  if(!root)return;const on=!!lease&&!blockedLeases.has(lease.id);root.classList.toggle('is-on',on);root.dataset.state=on?'on':'off';stop.hidden=!on;message.textContent=text||(on?`ON — ${carrierName()} weights and sizes will update automatically for this customer.`:'OFF — Open your carrier quote in Chrome, then turn on automatic copying in the ShipSimple helper.');
}
async function stopLease(reason='OFF — Automatic carrier updates stopped. Your current box details were kept.'){
  const previous=lease,expectedDraft=draftId||(registering?wantedDraft:null);generation++;statusSequence++;lease=null;pendingSequence=0;if(previous)blockedLeases.add(previous.id);clearAutomaticCarrierPrices();render(reason);
  if(expectedDraft)await registerDraft({expectedDraft,offText:reason});
}
async function registerDraft({expectedDraft=null,offText=null}={}){
  const token=++generation,nextDraft=crypto.randomUUID();locallyIssuedDrafts.add(nextDraft);wantedDraft=nextDraft;draftId=null;lease=null;pendingSequence=0;statusSequence++;registering=true;render('OFF — Getting this customer’s automatic connection ready.');
  try{
    for(let attempt=0;attempt<3;attempt++){
      const current=await api('/api/helper/box-sync/status',undefined,'GET');if(token!==generation||wantedDraft!==nextDraft)return;
      if(expectedDraft&&current.draftId!==null&&current.draftId!==expectedDraft&&!locallyIssuedDrafts.has(current.draftId))throw Error('Another ShipSimple window changed the current customer.');
      if(attempt>0&&current.draftId&&!locallyIssuedDrafts.has(current.draftId))throw Error('Another ShipSimple window changed the current customer.');
      if(current.draftId===nextDraft){draftId=nextDraft;render(offText);return;}
      try{const result=await api('/api/helper/box-sync/register',{previousDraftId:current.draftId??null,draftId:nextDraft});if(token!==generation||wantedDraft!==nextDraft)return;if(result.draftId!==nextDraft)throw Error('The automatic connection changed.');draftId=nextDraft;render(offText);return;}
      catch(error){if(error.code!=='BOX_SYNC_DRAFT_CHANGED'||attempt===2)throw error;}
    }
  }catch{if(token===generation)render('OFF — Automatic carrier updates could not connect. Use the manual copy option or reload ShipSimple.');}
  finally{if(wantedDraft===nextDraft)registering=false;}
}
async function applyPending(pending,active){
  if(!pending||pending.sequence<=pendingSequence)return;
  const name=carriers[active.carrier];
  const token=generation,expectedDraft=draftId,expectedLease=active.id,before=guardedFingerprint();
  try{
    const current=await refreshConnectedState({invalidateQuotes:false});if(!same(token,expectedDraft,expectedLease)||current.shipping?.hold)return;
    if(guardedFingerprint()!==before){await stopLease('OFF — The shipment changed in ShipSimple. Automatic updates stopped so your typing stays in control.');return;}
    await api('/api/helper/box-sync/ack',{leaseId:expectedLease,draftId:expectedDraft,captureId:pending.id});
    if(!same(token,expectedDraft,expectedLease))return;
    if(guardedFingerprint()!==before){await stopLease('OFF — The current shipment changed. Turn the carrier option on again only when you want automatic replacement.');return;}
    pendingSequence=pending.sequence;
    if(pending.state!=='incomplete'&&pending.carrier!==active.carrier)throw Error('The carrier changed. Reconnect the correct carrier tab.');
    if(pending.state==='incomplete'){
      clearAutomaticCarrierPrices();invalidatePackage();
      render(typeof pending.reason==='string'&&pending.reason.trim()?`ON — Waiting for ${name}: ${pending.reason} Previous automatic prices were cleared. Your box details were kept.`:active.includeRates?`ON — Waiting for complete ${name} boxes or a fresh USD quote. Previous automatic prices were cleared.`:`ON — Waiting for complete weights and sizes on ${name}. Current box details were kept; get fresh prices after finishing the changes.`);return;
    }
    if(!Array.isArray(pending.packages)||pending.packages.length<1||pending.packages.length>20)throw Error(`The ${name} box details are incomplete.`);
    if(measurements(boxes())!==measurements(pending.packages)){
      applying=true;try{importHelperBoxDetails({packages:pending.packages,automatic:true});}finally{applying=false;observedShipment=shipmentFingerprint();}
      document.dispatchEvent(new CustomEvent('shipsimple:box-sync-applied',{detail:{sequence:pending.sequence,packageCount:pending.packages.length}}));
    }
    if(pending.state==='quote'){
      if(!active.includeRates)throw Error('Automatic carrier prices were not enabled.');
      showAutomaticCarrierPrices(pending);render(`ON — ${name} boxes and shipping estimates are copied automatically. Check Prices copied from ${name} in the shipping prices section.`);return;
    }
    if(active.includeRates)clearAutomaticCarrierPrices();
    render(`ON — ${pending.packages.length} ${pending.packages.length===1?'box is':'boxes are'} matched to ${name}. Names, addresses and declared values stay as entered. Get fresh prices after changing boxes.`);
  }catch(error){
    if(!same(token,expectedDraft,expectedLease))return;
    if(['BOX_SYNC_CAPTURE_CHANGED'].includes(error.code))return;
    await stopLease(error.code==='BOX_IMPORT_SHIPMENT_HELD'?'OFF — A paid shipment is open. Automatic updates stopped.':'OFF — Automatic carrier updates stopped because the connection or box details changed. Check the boxes before reconnecting.');
  }
}
async function poll(){
  if(polling||registering||checkingManualEdit||!draftId)return;polling=true;const own=++statusSequence,token=generation,expectedDraft=draftId;
  try{
    const result=await api('/api/helper/box-sync/status',undefined,'GET');if(own!==statusSequence||token!==generation||draftId!==expectedDraft)return;
    if(result.draftId!==draftId){await stopLease('OFF — Another ShipSimple window started a different shipment. Reload this window before connecting a carrier.');draftId=null;return;}
    if(!result.lease){if(lease){lease=null;generation++;pendingSequence=0;clearAutomaticCarrierPrices();render('OFF — Automatic carrier updates stopped or expired. Turn the carrier option on again for this customer when needed.');}return;}
    if(blockedLeases.has(result.lease.id)){await api('/api/helper/box-sync/stop',{leaseId:result.lease.id,draftId});return;}
    if(result.lease.draftId!==draftId||!Object.hasOwn(carriers,result.lease.carrier)||result.lease.expiresAt<=Date.now())return;
    if(getContext().state?.shipping?.hold){lease=result.lease;await stopLease('OFF — A paid shipment is open. Automatic updates stopped.');return;}
    if(lease?.id!==result.lease.id){clearAutomaticCarrierPrices();lease=result.lease;generation++;pendingSequence=0;render();}
    await applyPending(result.pending,result.lease);
  }catch{if(token===generation&&lease)await stopLease('OFF — The local connection was interrupted. Your current box details were kept.');}
  finally{polling=false;}
}
export function initCarrierAutoSync(){
  if(initialized||!$('weightLb'))return;initialized=true;
  root=node('section',undefined,'dhl-auto-sync');root.id='dhl-auto-sync';root.setAttribute('aria-labelledby','dhl-auto-sync-title');const heading=node('h2','Automatic carrier copying');heading.id='dhl-auto-sync-title';message=node('p');message.id='dhl-auto-sync-status';message.setAttribute('role','status');stop=node('button','Stop automatic updates','secondary-button');stop.id='dhl-auto-sync-stop';stop.type='button';stop.addEventListener('click',()=>stopLease());root.append(heading,message,stop);
  const form=$('package-form');form.before(root);render();
  const boot=()=>{if(!booted&&getContext().state){booted=true;registerDraft();}};document.addEventListener('shipsimple:state',()=>{boot();if(getContext().state?.shipping?.hold&&lease)stopLease('OFF — Payment / shipping is in progress. Automatic box updates stopped.');});boot();
  let observedMeasurements=fingerprint();
  observedShipment=shipmentFingerprint();
  const manualReason='OFF — You changed a box in ShipSimple. Automatic updates stopped so your typing stays in control.';
  const manuallyChanged=()=>{
    observedMeasurements=fingerprint();observedShipment=shipmentFingerprint();if(applying)return;
    if(draftId||registering)stopLease(manualReason);
  };
  form.addEventListener('input',event=>{if(measurementFields.includes(event.target.id)||measurementFields.includes(event.target.dataset?.boxField))manuallyChanged();});document.addEventListener('shipsimple:boxes-changed',()=>{const next=fingerprint();if(next!==observedMeasurements)manuallyChanged();else observedMeasurements=next;});
  // Rotate even before a newly price-enabled lease is visible in this window.
  const priceEdit=event=>{if(applying||measurementFields.includes(event.target.id)||measurementFields.includes(event.target.dataset?.boxField)||event.target.id==='silver-ticket'||event.target.closest('#packing-section'))return;const current=shipmentFingerprint();if(event.type==='change'&&current===observedShipment)return;observedShipment=current;stopLease('OFF — You changed the shipment in ShipSimple. Check the carrier and turn automatic copying on again for this customer.');};
  form.addEventListener('input',priceEdit);form.addEventListener('change',priceEdit);
  for(const [carrier,name]of Object.entries(carriers)){
    const edit=async event=>{
      if(!event.target.matches('input,select'))return;
      const reason=`OFF — You entered a ${name} price or service. Automatic copying stopped so your entry stays in control.`;
      if(!lease||lease.carrier===carrier||lease.includeRates){stopLease(reason);return;}
      // A boxes-only source may coexist with a different carrier's manual quote.
      // Pause imports while checking for a rates upgrade not yet seen by this tab.
      const token=++generation,expectedDraft=draftId,expectedLease=lease.id;statusSequence++;checkingManualEdit++;
      try{const current=await api('/api/helper/box-sync/status',undefined,'GET');if(token!==generation||draftId!==expectedDraft)return;if(current.draftId!==expectedDraft||current.lease?.id!==expectedLease||current.lease?.includeRates)await stopLease(reason);}
      catch{if(token===generation)await stopLease('OFF — The local connection was interrupted. Your manual price was kept.');}
      finally{checkingManualEdit--;}
    };
    $('card-'+carrier).addEventListener('input',edit);$('card-'+carrier).addEventListener('change',edit);
  }
  document.addEventListener('click',event=>{if(event.target.closest('button')?.id==='confirm-reset'){applying=true;clearAutomaticCarrierPrices();const previous=lease;if(previous)blockedLeases.add(previous.id);registerDraft();queueMicrotask(()=>{applying=false;observedMeasurements=fingerprint();observedShipment=shipmentFingerprint();});}},true);
  document.addEventListener('shipsimple:box-import-used',()=>{if(lease)stopLease('OFF — Manual carrier details were used. Automatic updates stopped.');});
  setInterval(poll,1500);
}

// Keep compatibility with the first installed browser helper entry point.
export const initDhlAutoSync=initCarrierAutoSync;
