import {api,getContext} from './connected.mjs';
import {getPackageSnapshot,announce} from './app.mjs';
import {prepareQuoteEntryDraft} from './box-sync.mjs';
import {prepareEnterOnceShipment} from './helper.mjs';

const $=id=>document.getElementById(id);
const names={dhl:'DHL',fedex:'FedEx',ups:'UPS',usps:'USPS'};
const links={dhl:'https://mydhl.express.dhl/us/en/shipment.html#/rate-and-quote',fedex:'https://www.fedex.com/en-us/online/rating.html',ups:'https://www.ups.com/us/en/shipping/quote',usps:'https://cns.usps.com/'};
const states={waiting:'Waiting',filling:'Filling the form',getting_quote:'Getting prices',copied:'Prices received — check below',needs_attention:'Needs attention',stopped:'Stopped'};
const phases=new Set(['idle','setup_needed','running','finished','stopped']);
const node=(tag,text,css)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(css)el.className=css;return el;};
const pending=new Map();
let initialized=false,root,start,stop,status,setup,list,choice,working=false,stopping=false,generation=0,polling=false,running=false,planExpires=0;
const selectedScope=()=>choice&&Object.hasOwn(names,choice.value)?{carrier:choice.value}:{};
const plain=value=>typeof value==='string'?value.normalize('NFKC').replace(/[\u0000-\u001f\u007f-\u009f]/g,' ').trim().slice(0,240):'';
function request(type,extra={},timeout=8000){
  if(location.origin!=='http://127.0.0.1:4173')return Promise.reject(Error('Use the installed Windows counter in the same Chrome or Edge profile as your carrier tabs.'));
  const requestId=crypto.randomUUID();
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pending.delete(requestId);reject(Error('The helper did not answer. Reload the updated helper and this ShipSimple tab in Chrome or Edge.'));},timeout);
    pending.set(requestId,{resolve,reject,timer});
    window.postMessage({source:'shipsimple-counter',type,requestId,...extra},location.origin);
  });
}
window.addEventListener('message',event=>{
  const value=event.data;
  if(event.source!==window||event.origin!==location.origin||value?.source!=='shipsimple-helper'||value.type!=='quote-entry-response'||typeof value.requestId!=='string')return;
  const waiting=pending.get(value.requestId);if(!waiting)return;pending.delete(value.requestId);clearTimeout(waiting.timer);
  if(value.ok!==true){waiting.reject(Error(plain(value.message)||'The helper could not start. Check its setup and try again.'));return;}
  const received=value.status;
  if(!received||received.helperVersion!=='0.9.0'||!phases.has(received.phase)||typeof received.permissionsReady!=='boolean'){waiting.reject(Error('Update the Carrier Helper to version 0.9.0, then reload this ShipSimple tab.'));return;}
  waiting.resolve(received);
});
function controls(){if(!start)return;start.disabled=working||stopping||!getContext().state;choice.disabled=stopping;stop.hidden=!running&&!working;start.textContent=stopping?'Stopping carrier forms…':working?'Preparing your shipment…':running?'Get fresh quotes again':selectedScope().carrier?'Fill '+names[choice.value]+' form & get quote':'Fill carrier forms & get quotes';}
function showSetup(message){setup.open=true;status.textContent=message;root.dataset.state='attention';}
function showProgress(value){
  running=value.phase==='running';planExpires=Number.isFinite(value.expiresAt)?value.expiresAt:0;
  list.replaceChildren();
  for(const carrier of Object.keys(names)){
    const item=Array.isArray(value.carriers)?value.carriers.find(entry=>entry?.carrier===carrier):null;
    if(!item||!Object.hasOwn(states,item.state))continue;
    const row=node('li',undefined,'quote-entry-carrier');row.dataset.state=item.state;row.append(node('strong',names[carrier]),node('b',states[item.state]),node('span',plain(item.message)));
    if(item.state==='needs_attention'){const link=node('a','Open '+names[carrier]+' ↗');link.href=links[carrier];link.target='_blank';link.rel='noopener noreferrer';row.append(link);}
    list.append(row);
  }
  status.textContent=running?'Working on the carrier quote forms. Keep this ShipSimple tab open.':value.phase==='finished'?'Carrier checks finished. Compare the prices below. Follow any Needs attention message.':value.phase==='stopped'?'Automatic form entry stopped. Your ShipSimple details were kept.':'Enter the shipment above, then get carrier quotes here.';
  root.dataset.state=running?'running':value.phase==='finished'?'finished':'ready';controls();
}
async function begin(){
  if(working||stopping)return;const own=++generation,scope=selectedScope();let startRequested=false;working=true;controls();
  try{
    if(!getContext().state)throw Error('Open the installed Windows counter in Chrome or Edge. This feature is unavailable in the web preview.');
    if(getContext().state?.shipping?.hold)throw Error('Finish the paid shipment before getting new quotes.');
    const helper=await request('quote-entry-ping',scope,3000);if(own!==generation)return;
    if(!helper.permissionsReady){showSetup('One-time manager setup needed. Enable enter-once quotes in the Carrier Helper, then try again.');return;}
    const mode=$('mode-select');if(mode&&mode.value!=='manual'){mode.value='manual';mode.dispatchEvent(new Event('change',{bubbles:true}));}
    $('package-form').requestSubmit();
    const current=getPackageSnapshot();if(!current.ready)throw Error('Finish the highlighted shipment details above, then get quotes again.');
    const draftId=await prepareQuoteEntryDraft();if(own!==generation)return;
    const prepared=await prepareEnterOnceShipment();if(own!==generation||getPackageSnapshot().fingerprint!==current.fingerprint)throw Error('The shipment changed. Check it and get quotes again.');
    const recipientContact={};for(const key of ['name','phone']){const value=$('counter-recipient-'+key)?.value.trim();if(value)recipientContact[key]=value;}
    const plan=await api('/api/helper/quote-entry',{draftId,snapshotId:prepared.snapshotId,...(Object.keys(recipientContact).length?{recipientContact}:{})});
    if(own!==generation||getPackageSnapshot().fingerprint!==current.fingerprint)throw Error('The shipment changed. Check it and get quotes again.');
    startRequested=true;const result=await request('quote-entry-start',{planId:plan.id,draftId,...scope},15000);if(own!==generation)return;
    if(!result.permissionsReady||result.phase==='setup_needed'){showSetup('Enable enter-once quotes in the Carrier Helper, then try again.');return;}
    setup.open=false;showProgress(result);announce('Carrier form entry started. Follow the progress in the shipping prices section.');
  }catch(error){if(own!==generation)return;const message=error.message||'Could not start carrier quotes.';if(startRequested){const stopped=await cancel(message,{rotate:true});if(stopped!==generation)return;}status.textContent=message;root.dataset.state='attention';if(/helper|reload|Chrome|Edge/i.test(message))setup.open=true;}
  finally{if(own===generation){working=false;controls();}}
}
async function cancel(message='Automatic form entry stopped. Your shipment details were kept.',{rotate=false}={}){
  const own=++generation;working=false;stopping=true;running=false;planExpires=0;status.textContent=message;root.dataset.state='ready';controls();
  try{await request('quote-entry-stop',{},4000);}catch{/* The backend draft and expiry also prevent old shipment data from being used. */}
  if(rotate&&own===generation)try{await prepareQuoteEntryDraft();}catch{}
  if(own===generation){stopping=false;controls();}return own;
}
async function poll(){
  if(!running||working||polling)return;polling=true;const own=generation;
  try{const result=await request('quote-entry-status',selectedScope());if(own===generation)showProgress(result);}
  catch(error){if(own===generation)await cancel(error.message||'The helper connection stopped. Your shipment details were kept.');}
  finally{polling=false;}
}
export function initQuoteEntry(){
  if(initialized||!$('dhl-auto-sync'))return;initialized=true;
  root=node('section',undefined,'quote-entry');root.id='quote-entry';root.setAttribute('aria-labelledby','quote-entry-title');
  const heading=node('h2','Enter once. Get carrier quotes.');heading.id='quote-entry-title';
  root.append(heading,node('p','Use the shipment above to fill supported carrier quote forms. Check all four carriers, or choose one below. Matching quotes come back here with your store markup.'));
  const carrierField=node('div',undefined,'quote-entry-choice'),carrierLabel=node('label','Get quotes from');carrierLabel.htmlFor='quote-entry-carrier';choice=node('select');choice.id='quote-entry-carrier';for(const[value,label]of [['all','All four carriers'],...Object.entries(names)]){const option=node('option',label);option.value=value;choice.append(option);}choice.addEventListener('change',()=>{if(running||working)cancel('The carrier choice changed. The previous request stopped. Start a new quote request.');else{list.replaceChildren();status.textContent='Carrier choice updated. Use the button above to get quotes.';controls();}});carrierField.append(carrierLabel,choice);root.append(carrierField);
  const actions=node('div',undefined,'quote-entry-actions');start=node('button','Fill carrier forms & get quotes','primary-button');start.type='button';start.id='quote-entry-start';start.addEventListener('click',begin);stop=node('button','Stop getting quotes','secondary-button');stop.type='button';stop.id='quote-entry-stop';stop.hidden=true;stop.addEventListener('click',()=>cancel(undefined,{rotate:true}));actions.append(start,stop);root.append(actions);
  status=node('p','One-time helper setup is required. Keep ShipSimple and the carrier tabs in the same Chrome or Edge profile.','quote-entry-status');status.id='quote-entry-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');list=node('ul',undefined,'quote-entry-progress');list.id='quote-entry-progress';root.append(status,list);
  setup=node('details');setup.id='quote-entry-setup';setup.append(node('summary','One-time helper setup — ask your manager'));
  const steps=node('ol');for(const text of ['Install or reload Carrier Helper 0.9.0. Reload this ShipSimple tab too.','Click the ShipSimple helper beside the Chrome or Edge address bar. Choose which carrier to allow, then Enable enter-once quotes.','Approve only the selected carrier websites in the browser permission prompt. For a DHL-only check, choose DHL in both places.','Sign in directly on any carrier that asks, then return here and try again. Never send passwords to ShipSimple.'])steps.append(node('li',text));setup.append(steps);root.append(setup,node('p','A sign-in, CAPTCHA, missing field or unsupported screen pauses that carrier. One-box-only forms still use the reviewed per-box helper workflow. Check each final service and total. Silver payment confirmation still comes before buying labels.','field-hint'));
  $('dhl-auto-sync').before(root);controls();
  const changed=event=>{if(!running&&!working||event.target.id==='silver-ticket'||event.target.closest('#packing-section'))return;cancel('The shipment changed. Form entry stopped. Check the details, then get quotes again.');};
  $('package-form').addEventListener('input',changed);$('package-form').addEventListener('change',changed);
  document.addEventListener('shipsimple:boxes-changed',()=>{if(running||working)cancel('The boxes changed. Check them, then get quotes again.');});
  $('confirm-reset').addEventListener('click',()=>{if(running||working)cancel('New customer started. Old carrier form entry stopped.');});
  document.addEventListener('shipsimple:state',()=>{controls();if(getContext().state?.shipping?.hold&&(running||working))cancel('A paid shipment is open. Form entry stopped.');});
  setInterval(()=>{if(running&&planExpires&&Date.now()>=planExpires)cancel('The quote request expired. Check the shipment and get fresh quotes.');else poll();},1500);
}
