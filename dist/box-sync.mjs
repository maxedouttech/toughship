import {api,getContext,refreshConnectedState,invalidatePackage} from './connected.mjs';
import {getPackageSnapshot,getCarrierComparisonQuotes,importHelperBoxDetails} from './app.mjs';
import {showAutomaticCarrierPrices,clearAutomaticCarrierPrices} from './carrier-price.mjs';
import {formatMoney} from './quote-core.mjs';
import {COUNTER_PROFILE} from './counter-profile.mjs';

const $=id=>document.getElementById(id);
const carriers={dhl:'DHL',fedex:'FedEx',ups:'UPS',usps:'USPS'};
const node=(tag,text,css)=>{const element=document.createElement(tag);if(text!==undefined)element.textContent=text;if(css)element.className=css;return element;};
const measurementFields=['weightLb','weightOz','length','width','height'];
const boxes=()=>{const shipment=getPackageSnapshot().shipment;return shipment.packages||[shipment];};
const measurements=value=>JSON.stringify(value.map(box=>Object.fromEntries(measurementFields.map(key=>[key,Number(box[key]||0)]))));
const fingerprint=()=>measurements(boxes());
const shipmentFingerprint=()=>getPackageSnapshot().fingerprint;
const guardedFingerprint=active=>active.includeRates?shipmentFingerprint():fingerprint();
const connections=result=>result.protocolVersion===2&&Array.isArray(result.connections)?result.connections:result.lease?[{carrier:result.lease.carrier,lease:result.lease,pending:result.pending}]:[];
let initialized=false,booted=false,registering=false,draftId=null,wantedDraft=null,generation=0,polling=false,applying=false,statusSequence=0,checkingManualEdit=0;
const leases=new Map(),pendingSequences=new Map(),blockedLeases=new Set(),blockedCarriers=new Set(),locallyIssuedDrafts=new Set(),badges=new Map(),summaries=new Map();
let root,message,stop,observedShipment='';
const same=(token,expectedDraft,active)=>token===generation&&draftId===expectedDraft&&leases.get(active.carrier)?.id===active.id&&!blockedLeases.has(active.id)&&!blockedCarriers.has(active.carrier)&&!getContext().state?.shipping?.hold;
function carrierStatus(carrier,state,text){const badge=badges.get(carrier);if(badge){badge.dataset.state=state;badge.textContent=text;}const summary=summaries.get(carrier);if(summary){summary.root.dataset.state=state;summary.status.textContent=text;if(state!=='ready'){summary.price.textContent='—';summary.service.textContent='';}}}
function updateManualOverviews(){
  for(const quote of getCarrierComparisonQuotes()){
    const summary=summaries.get(quote.carrier);if(!summary||quote.source.endsWith('_auto'))continue;
    if(quote.valid&&Number.isSafeInteger(quote.customerTotalCents)){
      const text=`Reviewed / entered price · all ${quote.packageCount} ${quote.packageCount===1?'box':'boxes'}`;summary.root.dataset.state='manual';summary.price.textContent=formatMoney(quote.customerTotalCents);summary.service.textContent=quote.serviceName;summary.status.textContent=text;const badge=badges.get(quote.carrier);if(badge){badge.dataset.state='manual';badge.textContent=text;}
    }else if(summary.root.dataset.state==='manual'||badges.get(quote.carrier)?.dataset.state==='manual')carrierStatus(quote.carrier,leases.has(quote.carrier)?'connected':'waiting',leases.has(quote.carrier)?'Connected — waiting for a complete quote':'Waiting — enter a checked price for every box');
  }
}
function render(text){
  if(!root)return;const count=leases.size;root.classList.toggle('is-on',count>0);root.dataset.state=count?'on':'off';stop.hidden=!count;message.textContent=text||(count?`ON — ${[...leases.keys()].map(id=>carriers[id]).join(', ')} connected (${count} of 4). Prices appear below as each carrier finishes its quote.`:'Waiting for prices — use Fill carrier forms & get quotes above, or enter checked carrier prices below.');
}
function forget(carrier){const previous=leases.get(carrier);if(previous)blockedLeases.add(previous.id);leases.delete(carrier);pendingSequences.delete(carrier);clearAutomaticCarrierPrices(carrier);carrierStatus(carrier,'waiting','Waiting for a checked carrier quote');updateManualOverviews();}
async function stopLease(reason='OFF — Automatic carrier updates stopped. Your current box details were kept.'){
  const expectedDraft=draftId||(registering?wantedDraft:null);generation++;statusSequence++;for(const carrier of Object.keys(carriers))forget(carrier);blockedCarriers.clear();render(reason);
  if(expectedDraft)await registerDraft({expectedDraft,offText:reason});
}
async function stopCarrier(carrier,reason){
  const expectedDraft=draftId,token=generation;blockedCarriers.add(carrier);statusSequence++;forget(carrier);render(leases.size?reason:`OFF — ${carriers[carrier]} automatic copying is off. Your manual entry stays in control.`);checkingManualEdit++;
  try{const current=await api('/api/helper/box-sync/status',undefined,'GET');if(token!==generation||draftId!==expectedDraft)return;if(current.draftId!==expectedDraft){await stopLease('OFF — Another ShipSimple window changed this customer. Reload before connecting carriers.');return;}const active=connections(current).find(item=>item.carrier===carrier)?.lease;if(active){blockedLeases.add(active.id);await api('/api/helper/box-sync/stop',{leaseId:active.id,draftId:expectedDraft});}}
  catch{if(token===generation)carrierStatus(carrier,'waiting','Stopped — check the local connection');}
  finally{checkingManualEdit--;}
}
async function registerDraft({expectedDraft=null,offText=null}={}){
  const token=++generation,nextDraft=crypto.randomUUID();locallyIssuedDrafts.add(nextDraft);wantedDraft=nextDraft;draftId=null;for(const carrier of Object.keys(carriers))forget(carrier);blockedCarriers.clear();statusSequence++;registering=true;render('OFF — Getting this customer’s automatic connections ready.');
  try{
    for(let attempt=0;attempt<3;attempt++){
      const current=await api('/api/helper/box-sync/status',undefined,'GET');if(token!==generation||wantedDraft!==nextDraft)return;
      if(expectedDraft&&current.draftId!==null&&current.draftId!==expectedDraft&&!locallyIssuedDrafts.has(current.draftId))throw Error('Another ShipSimple window changed the current customer.');
      if(attempt>0&&current.draftId&&!locallyIssuedDrafts.has(current.draftId))throw Error('Another ShipSimple window changed the current customer.');
      if(current.draftId===nextDraft){draftId=nextDraft;render(offText);return;}
      try{const result=await api('/api/helper/box-sync/register',{previousDraftId:current.draftId??null,draftId:nextDraft,protocolVersion:2});if(token!==generation||wantedDraft!==nextDraft)return;if(result.draftId!==nextDraft)throw Error('The automatic connection changed.');draftId=nextDraft;render(offText);return;}
      catch(error){if(error.code!=='BOX_SYNC_DRAFT_CHANGED'||attempt===2)throw error;}
    }
  }catch{if(token===generation)render('OFF — Automatic carrier updates could not connect. Use manual prices or reload ShipSimple.');}
  finally{if(wantedDraft===nextDraft)registering=false;}
}
async function applyPending(pending,active){
  if(!pending||pending.sequence<=(pendingSequences.get(active.carrier)||0))return;
  const name=carriers[active.carrier],token=generation,expectedDraft=draftId,before=guardedFingerprint(active);
  try{
    const current=await refreshConnectedState({invalidateQuotes:false});if(!same(token,expectedDraft,active)||current.shipping?.hold)return;
    if(guardedFingerprint(active)!==before){await stopLease('OFF — The shipment changed in ShipSimple. Automatic updates stopped so your typing stays in control.');return;}
    await api('/api/helper/box-sync/ack',{leaseId:active.id,draftId:expectedDraft,captureId:pending.id});
    if(!same(token,expectedDraft,active))return;
    if(guardedFingerprint(active)!==before){await stopLease('OFF — The current shipment changed. Turn the carrier options on again after checking the details.');return;}
    pendingSequences.set(active.carrier,pending.sequence);
    if(pending.state!=='incomplete'&&pending.carrier!==active.carrier)throw Error('The carrier changed.');
    if(pending.state==='incomplete'){
      clearAutomaticCarrierPrices(active.carrier);if(!active.comparison)invalidatePackage();
      const reason=typeof pending.reason==='string'&&pending.reason.trim()?pending.reason:active.includeRates?'Finish every box and get a fresh USD quote.':'Finish every box’s weight and size.';
      carrierStatus(active.carrier,'waiting',`Waiting for ${name}: ${reason}`);render(`ON — Waiting for ${name}: ${reason} Other connected carriers keep their prices. Your box details were kept.`);return;
    }
    if(!Array.isArray(pending.packages)||pending.packages.length<1||pending.packages.length>20)throw Error('The box details are incomplete.');
    // Comparison uses the operator’s ShipSimple boxes; another carrier cannot replace them.
    if(!active.comparison&&measurements(boxes())!==measurements(pending.packages)){
      applying=true;try{importHelperBoxDetails({packages:pending.packages,automatic:true});}finally{applying=false;observedShipment=shipmentFingerprint();}
      document.dispatchEvent(new CustomEvent('shipsimple:box-sync-applied',{detail:{sequence:pending.sequence,packageCount:pending.packages.length}}));
    }
    if(pending.state==='quote'){
      if(!active.includeRates)throw Error('Automatic prices were not enabled.');
      showAutomaticCarrierPrices(pending);render(`ON — ${leases.size} of 4 carriers connected. Compare the customer prices below, including your store markup.`);return;
    }
    if(active.includeRates)clearAutomaticCarrierPrices(active.carrier);
    carrierStatus(active.carrier,'connected',`Connected — waiting for a complete ${name} quote`);
    render(`ON — ${pending.packages.length} ${pending.packages.length===1?'box is':'boxes are'} matched to ${name}. Get fresh prices after changing boxes.`);
  }catch(error){
    if(!same(token,expectedDraft,active)||error.code==='BOX_SYNC_CAPTURE_CHANGED')return;
    if(error.code==='BOX_IMPORT_SHIPMENT_HELD'){await stopLease('OFF — A paid shipment is open. Automatic updates stopped.');return;}
    if(active.comparison)await stopCarrier(active.carrier,`ON — ${name} copying stopped. Check its connection and box details. Other carriers stay connected.`);
    else await stopLease('OFF — Automatic carrier updates stopped because the connection or box details changed. Check the boxes before reconnecting.');
  }
}
async function poll(){
  updateManualOverviews();
  if(polling||registering||checkingManualEdit||!draftId)return;polling=true;const own=++statusSequence,token=generation,expectedDraft=draftId;
  try{
    const result=await api('/api/helper/box-sync/status',undefined,'GET');if(own!==statusSequence||token!==generation||draftId!==expectedDraft)return;
    if(result.draftId!==draftId){await stopLease('OFF — Another ShipSimple window started a different shipment. Reload this window before connecting carriers.');draftId=null;return;}
    const live=connections(result).filter(item=>item?.lease?.draftId===draftId&&Object.hasOwn(carriers,item.carrier)&&item.lease.carrier===item.carrier&&item.lease.expiresAt>Date.now()),liveCarriers=new Set(live.map(item=>item.carrier));
    for(const carrier of blockedCarriers)if(!liveCarriers.has(carrier))blockedCarriers.delete(carrier);
    for(const carrier of [...leases.keys()])if(!liveCarriers.has(carrier)){forget(carrier);carrierStatus(carrier,'expired','Stopped or expired — enable helper again');render();}
    if(getContext().state?.shipping?.hold&&live.length){await stopLease('OFF — A paid shipment is open. Automatic updates stopped.');return;}
    for(const item of live){
      const active=item.lease;
      if(blockedLeases.has(active.id)||blockedCarriers.has(item.carrier)){await api('/api/helper/box-sync/stop',{leaseId:active.id,draftId});continue;}
      if(leases.get(item.carrier)?.id!==active.id){forget(item.carrier);leases.set(item.carrier,active);pendingSequences.set(item.carrier,0);carrierStatus(item.carrier,'connected','Connected — waiting for a complete quote');render();}
      await applyPending(item.pending,active);
      if(token!==generation||draftId!==expectedDraft)return;
    }
  }catch{if(token===generation&&leases.size)await stopLease('OFF — The local connection was interrupted. Your current box details were kept.');}
  finally{polling=false;}
}
export function initCarrierAutoSync(){
  if(initialized||!$('weightLb')||!getContext().state||!COUNTER_PROFILE.automaticQuotes)return;initialized=true;
  root=node('section',undefined,'dhl-auto-sync');root.id='dhl-auto-sync';root.setAttribute('aria-labelledby','dhl-auto-sync-title');const heading=node('h2','Compare all 4 carriers');heading.id='dhl-auto-sync-title';message=node('p');message.id='dhl-auto-sync-status';message.setAttribute('role','status');stop=node('button','Stop all automatic updates','secondary-button');stop.id='dhl-auto-sync-stop';stop.type='button';stop.addEventListener('click',()=>stopLease());root.append(heading,message,stop,node('p','Compare the matching customer totals here, then choose a shipping option below. If a carrier needs attention, finish its quote on the carrier website and enable automatic prices in its helper, or enter its checked total below.','carrier-compare-steps'));
  root.append(node('p','If a carrier prices one box at a time, use Browser helper to review each box, then compare the combined price. UPS and USPS account screens still need a store check; enter the checked price if copying waits.','carrier-compare-steps'));
  $('carrier-cards').before(root);
  const overview=node('div',undefined,'carrier-comparison-overview');overview.id='carrier-comparison-overview';overview.setAttribute('aria-label','Customer prices for all carriers');root.after(overview);
  for(const[carrier,name]of Object.entries(carriers)){const badge=node('p','Waiting for a checked carrier quote','carrier-connection-state');badge.id='carrier-connection-'+carrier;badge.dataset.state='waiting';badges.set(carrier,badge);$('card-'+carrier).querySelector('.carrier-topline').after(badge);const summary=node('article',undefined,'carrier-comparison-summary');summary.id='compare-'+carrier;summary.dataset.state='waiting';const title=node('h3',name),price=node('strong','—','comparison-customer-price'),service=node('p',''),status=node('p','Waiting for a carrier quote.','comparison-status'),link=node('a','See '+name+' prices ↓');link.href='#card-'+carrier;summary.append(title,price,service,status,link);overview.append(summary);summaries.set(carrier,{root:summary,price,service,status});}
  render();const form=$('package-form');
  const boot=()=>{if(!booted&&getContext().state){booted=true;registerDraft();}};document.addEventListener('shipsimple:state',()=>{boot();if(getContext().state?.shipping?.hold&&leases.size)stopLease('OFF — Payment / shipping is in progress. Automatic updates stopped.');});boot();
  let observedMeasurements=fingerprint();observedShipment=shipmentFingerprint();
  const manuallyChanged=()=>{observedMeasurements=fingerprint();observedShipment=shipmentFingerprint();if(!applying&&(draftId||registering))stopLease('OFF — You changed a box in ShipSimple. Automatic updates stopped so your typing stays in control.');};
  form.addEventListener('input',event=>{if(measurementFields.includes(event.target.id)||measurementFields.includes(event.target.dataset?.boxField))manuallyChanged();});document.addEventListener('shipsimple:boxes-changed',()=>{const next=fingerprint();if(next!==observedMeasurements)manuallyChanged();else observedMeasurements=next;});
  const priceEdit=event=>{if(applying||measurementFields.includes(event.target.id)||measurementFields.includes(event.target.dataset?.boxField)||event.target.id==='silver-ticket'||event.target.closest('#packing-section'))return;const current=shipmentFingerprint();if(event.type==='change'&&current===observedShipment)return;observedShipment=current;stopLease('OFF — You changed the shipment in ShipSimple. Check the carriers and turn automatic prices on again for this customer.');};
  form.addEventListener('input',priceEdit);form.addEventListener('change',priceEdit);
  for(const[carrier,name]of Object.entries(carriers)){
    const edit=event=>{if(!event.target.matches('input,select')||event.target.closest('[data-auto-carrier]')||event.target.hasAttribute('data-auto-service'))return;const reason=`OFF — You entered a ${name} price or service. Automatic copying stopped so your entry stays in control.`;const legacy=[...leases.values()].find(active=>!active.comparison);if(legacy&&(!legacy.includeRates&&legacy.carrier!==carrier)){const token=generation;checkingManualEdit++;api('/api/helper/box-sync/status',undefined,'GET').then(current=>{if(token!==generation)return;if(current.draftId!==draftId||connections(current).some(item=>item.lease.includeRates))return stopLease(reason);}).catch(()=>stopLease(reason)).finally(()=>checkingManualEdit--);return;}if(legacy)stopLease(reason);else stopCarrier(carrier,`ON — ${name} automatic prices stopped for your manual entry. Other carriers stay connected.`);};
    $('card-'+carrier).addEventListener('input',edit);$('card-'+carrier).addEventListener('change',edit);
  }
  document.addEventListener('shipsimple:carrier-price-status',event=>{const{carrier,state,message:text,totalCents,from,service}=event.detail||{};if(Object.hasOwn(carriers,carrier)){carrierStatus(carrier,state,state==='ready'?`Prices ready — ${text}`:state==='check'?`Check boxes / shipment — ${text}`:text);const summary=summaries.get(carrier);if(summary&&state==='ready'&&Number.isSafeInteger(totalCents)){summary.price.textContent=(from?'From ':'')+formatMoney(totalCents);summary.service.textContent=service;}}updateManualOverviews();});
  document.addEventListener('shipsimple:carrier-quotes-changed',updateManualOverviews);
  document.addEventListener('click',event=>{if(event.target.closest('button')?.id==='confirm-reset'){applying=true;clearAutomaticCarrierPrices();registerDraft();queueMicrotask(()=>{applying=false;observedMeasurements=fingerprint();observedShipment=shipmentFingerprint();});}},true);
  document.addEventListener('shipsimple:box-import-used',()=>{if(leases.size)stopLease('OFF — Manual carrier details were used. Automatic updates stopped.');});
  document.addEventListener('shipsimple:helper-quote-used',event=>{const carrier=event.detail?.carrier;if(!Object.hasOwn(carriers,carrier))return;if([...leases.values()].some(active=>!active.comparison))stopLease('OFF — You used a reviewed website price. Automatic updates stopped so your checked price stays in control.');else stopCarrier(carrier,`ON — ${carriers[carrier]} automatic copying stopped for your reviewed website price. Other carriers stay connected.`);});
  setInterval(poll,1500);
}
export const initDhlAutoSync=initCarrierAutoSync;

/** Rotate the customer-bound connections before sending an immutable quote plan. */
export async function prepareQuoteEntryDraft(){
  if(!initialized||!booted)throw Error('Wait for ShipSimple to connect, then try again.');
  await refreshConnectedState({invalidateQuotes:false});
  if(getContext().state?.shipping?.hold)throw Error('Finish the paid shipment before getting new quotes.');
  await stopLease('OFF — Preparing the carrier forms for this shipment.');
  if(!draftId||registering)throw Error('ShipSimple could not prepare this customer. Reload and try again.');
  return draftId;
}
