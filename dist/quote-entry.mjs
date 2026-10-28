import {api,getContext} from './connected.mjs';
import {getPackageSnapshot,prepareAutomaticQuoteShipment,announce} from './app.mjs';
import {validatePackage,parseMoneyToCents} from './quote-core.mjs';
import {validateSenderFields} from './sender-ui.mjs';
import {prepareQuoteEntryDraft} from './box-sync.mjs';
import {prepareEnterOnceShipment} from './helper.mjs';
import {COUNTER_PROFILE} from './counter-profile.mjs';

const $=id=>document.getElementById(id);
const names={dhl:'DHL',fedex:'FedEx',ups:'UPS',usps:'USPS'};
const links={dhl:'https://mydhl.express.dhl/us/en/shipment.html#/rate-and-quote',fedex:'https://www.fedex.com/en-us/online/rating.html',ups:'https://www.ups.com/us/en/shipping/quote',usps:'https://cns.usps.com/'};
const states={waiting:'Waiting',filling:'Entering shipment details',getting_quote:'Getting prices',copied:'Price received',needs_attention:'Needs help',stopped:'Paused'};
const phases=new Set(['idle','setup_needed','running','finished','stopped']);
const CHOICE_KEY='shipsimple.quote-entry.carrier.v1',DEBOUNCE_MS=1400;
const node=(tag,text,css)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(css)el.className=css;return el;};
const pending=new Map();
let initialized=false,root,retry,stop,status,setup,setupMessage,list,choice,working=false,stopping=false,generation=0,polling=false,running=false,planExpires=0,debounce,observedKey='',attemptedKey='',pausedKey='',needsRetry=false,lastPoll=0,cancelTask=null;
const selectedScope=()=>choice&&Object.hasOwn(names,choice.value)?{carrier:choice.value}:{};
const plain=value=>typeof value==='string'?value.normalize('NFKC').replace(/[\u0000-\u001f\u007f-\u009f]/g,' ').trim().slice(0,240):'';
const clearDebounce=()=>{clearTimeout(debounce);debounce=null;};
const contact=()=>Object.fromEntries(['name','phone'].map(key=>[key,$('counter-recipient-'+key)?.value.trim()||'']).filter(([,value])=>value));
function currentDraft(){
  const current=getPackageSnapshot(),state=getContext().state,shipment=current.shipment,recipient=contact();
  const key=JSON.stringify([current.fingerprint,recipient,selectedScope(),state?.settings?.origin||null]);
  const checked=validatePackage(shipment),sender=validateSenderFields();
  let ready=!!state?.settings?.configured&&checked.valid&&sender.valid&&!!shipment.destinationCity?.trim()&&(shipment.country!=='US'||!!shipment.destinationState?.trim())&&(shipment.country==='US'||shipment.customsConfirmed===true);
  let hint='Enter package details to see prices automatically.';
  if([shipment.destination,shipment.destinationCity,shipment.weightLb,shipment.length].filter(value=>value?.trim()).length>=2){
    if(!sender.valid)hint=Object.values(sender.errors)[0]||'Finish the customer’s return address to see prices.';
    else if(!checked.valid)hint=Object.values(checked.errors)[0]||hint;
    else if(!shipment.destinationCity?.trim())hint='Enter the recipient’s city to see shipping prices.';
    else if(shipment.country==='US'&&!shipment.destinationState?.trim())hint='Enter the recipient’s state to see shipping prices.';
    else if(shipment.country!=='US'&&shipment.customsConfirmed!==true)hint='Check the customs information below to see shipping prices.';
  }
  if(ready&&selectedScope().carrier==='dhl'){
    const amount=shipment.country!=='US'&&shipment.customsValue?parseMoneyToCents(shipment.customsValue):(shipment.packages||[shipment]).reduce((sum,box)=>sum+(parseMoneyToCents(box.declaredValue||'0')||0),0);
    if(!amount||amount<0){ready=false;hint='Enter the value of the contents to see DHL prices.';}
  }
  return {...current,key,recipient,ready,hint,hold:!!state?.shipping?.hold,state};
}
function request(type,extra={},timeout=8000){
  if(location.origin!=='http://127.0.0.1:4173')return Promise.reject(Error('Use the installed Windows counter in the same Chrome or Edge profile as your carrier tabs.'));
  const requestId=crypto.randomUUID();
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pending.delete(requestId);reject(Error('The helper did not answer. Reload the updated helper and this ShipSimple tab in Chrome or Edge.'));},timeout);
    pending.set(requestId,{resolve,reject,timer});window.postMessage({source:'shipsimple-counter',type,requestId,...extra},location.origin);
  });
}
window.addEventListener('message',event=>{
  const value=event.data;if(event.source!==window||event.origin!==location.origin||value?.source!=='shipsimple-helper'||value.type!=='quote-entry-response'||typeof value.requestId!=='string')return;
  const waiting=pending.get(value.requestId);if(!waiting)return;pending.delete(value.requestId);clearTimeout(waiting.timer);
  if(value.ok!==true){waiting.reject(Error(plain(value.message)||'The carrier quote check could not start.'));return;}
  const received=value.status;
  if(!received||received.helperVersion!=='0.9.1'||!phases.has(received.phase)||typeof received.permissionsReady!=='boolean'){waiting.reject(Error('Update the Carrier Helper to version 0.9.1, then reload this ShipSimple tab.'));return;}
  waiting.resolve(received);
});
function controls(){
  if(!retry)return;retry.hidden=!needsRetry||working||running||stopping||currentDraft().hold;retry.disabled=working||stopping||!getContext().state;
  stop.hidden=!running&&!working;stop.disabled=stopping;choice.disabled=stopping;
}
function attention(message,{technical=false}={}){
  needsRetry=true;running=false;root.dataset.state='attention';setupMessage.textContent=message;
  status.textContent=technical?'Automatic prices need a setup check. Ask your manager for help.':message;controls();
}
function showProgress(value){
  running=value.phase==='running';planExpires=Number.isFinite(value.expiresAt)?value.expiresAt:0;list.replaceChildren();
  const selected=selectedScope().carrier,rows=(value.carriers||[]).filter(item=>Object.hasOwn(names,item?.carrier)&&(!selected||item.carrier===selected)&&Object.hasOwn(states,item.state));
  for(const item of rows){
    const row=node('li',undefined,'quote-entry-carrier');row.dataset.state=item.state;row.append(node('strong',names[item.carrier]),node('b',states[item.state]));
    if(item.state==='needs_attention'){row.append(node('span',plain(item.message)));const link=node('a','Open '+names[item.carrier]+' ↗');link.href=links[item.carrier];link.target='_blank';link.rel='noopener noreferrer';row.append(link);}
    list.append(row);
  }
  needsRetry=!running&&(value.phase==='stopped'||rows.some(item=>item.state==='needs_attention'||item.state==='stopped'));
  status.textContent=running?(selected?'Getting '+names[selected]+' prices…':'Comparing carrier prices…'):value.phase==='finished'?(needsRetry?'Some prices need help. Choose an available price below, or ask for help.':'Prices are ready below. Choose a shipping service.'):value.phase==='stopped'?'Prices are paused. Change the shipment or choose Try again.':'Enter package details to see prices automatically.';
  root.dataset.state=running?'running':needsRetry?'attention':value.phase==='finished'?'finished':'ready';controls();
}
async function begin({force=false}={}){
  clearDebounce();if(working||stopping)return;const draft=currentDraft();
  if(draft.hold||!draft.ready||!draft.state)return;if(!force&&(attemptedKey===draft.key||pausedKey===draft.key))return;
  attemptedKey=draft.key;pausedKey='';needsRetry=false;const own=++generation,scope=selectedScope();let startRequested=false;working=true;root.dataset.state='running';status.textContent='Getting shipping prices…';controls();
  try{
    const helper=await request('quote-entry-ping',scope,3000);if(own!==generation||currentDraft().key!==draft.key)return;
    if(!helper.permissionsReady){attention('Enable automatic quotes for the selected carrier websites in the Carrier Helper.',{technical:true});return;}
    const mode=$('mode-select');if(mode&&mode.value!=='manual'){mode.value='manual';mode.dispatchEvent(new Event('change',{bubbles:true}));}
    const current=prepareAutomaticQuoteShipment();if(!current.ready||current.fingerprint!==draft.fingerprint)throw Error('Finish the shipment details above. Prices will appear automatically.');
    const draftId=await prepareQuoteEntryDraft();if(own!==generation||currentDraft().key!==draft.key)return;
    const prepared=await prepareEnterOnceShipment();if(own!==generation||currentDraft().key!==draft.key)return;
    const plan=await api('/api/helper/quote-entry',{draftId,snapshotId:prepared.snapshotId,...(Object.keys(draft.recipient).length?{recipientContact:draft.recipient}:{})});
    if(own!==generation||currentDraft().key!==draft.key)return;
    startRequested=true;const result=await request('quote-entry-start',{planId:plan.id,draftId,...scope},15000);if(own!==generation)return;
    if(!result.permissionsReady||result.phase==='setup_needed'){attention('Enable automatic quotes for the selected carrier websites in the Carrier Helper.',{technical:true});return;}
    showProgress(result);announce('Getting carrier prices. You can keep working on the shipment.');
  }catch(error){
    if(own!==generation)return;const message=error.message||'Could not get shipping prices.';
    if(startRequested){const stopped=await cancel(message,{rotate:true});if(stopped!==generation)return;}
    attention(message,{technical:/helper|reload|Chrome|Edge|version/i.test(message)});
  }finally{if(own===generation){working=false;controls();}}
}
async function cancel(message='Prices are paused. Change the shipment or choose Try again.',{rotate=false,pause=false}={}){
  clearDebounce();const own=++generation;working=false;stopping=true;running=false;planExpires=0;if(pause)pausedKey=currentDraft().key;needsRetry=pause;status.textContent=message;root.dataset.state=pause?'attention':'ready';controls();
  const cleanup=cancelTask|| (async()=>{try{await request('quote-entry-stop',{},4000);}catch{/* Draft changes and expiry also prevent stale shipment writes. */}if(rotate)try{await prepareQuoteEntryDraft();}catch{}})();cancelTask=cleanup;
  await cleanup;if(cancelTask===cleanup)cancelTask=null;
  if(own===generation){stopping=false;controls();}return own;
}
function observe(){
  if(!initialized)return;const draft=currentDraft(),changed=draft.key!==observedKey;
  if(changed){observedKey=draft.key;clearDebounce();needsRetry=false;pausedKey='';list.replaceChildren();}
  if(draft.hold){clearDebounce();needsRetry=false;if(working||running){void cancel('Finish the paid shipment before getting more prices.',{rotate:true}).then(observe);}else if(!stopping){status.textContent='Finish the paid shipment before getting more prices.';root.dataset.state='ready';controls();}return;}
  if(changed&&(working||running)){void cancel('Updating prices for the changed shipment…',{rotate:true}).then(observe);return;}
  if(working||running||stopping)return;
  if(!draft.ready){clearDebounce();needsRetry=false;status.textContent=draft.hint;root.dataset.state='ready';controls();return;}
  if(draft.key===attemptedKey||draft.key===pausedKey){controls();return;}
  if(debounce)return;status.textContent='Getting shipping prices shortly…';root.dataset.state='ready';controls();
  debounce=setTimeout(()=>{debounce=null;if(currentDraft().key===draft.key)void begin();else observe();},DEBOUNCE_MS);
}
async function poll(){
  if(!running||working||polling)return;polling=true;const own=generation;
  try{const result=await request('quote-entry-status',selectedScope());if(own===generation)showProgress(result);}
  catch(error){if(own===generation){const stopped=await cancel('Automatic prices paused.',{rotate:true});if(stopped===generation)attention(error.message||'Ask your manager to check automatic prices.',{technical:true});}}
  finally{polling=false;}
}
export function initQuoteEntry(){
  if(!COUNTER_PROFILE.automaticQuotes)return;
  if(initialized||!$('dhl-auto-sync'))return;initialized=true;
  root=node('section',undefined,'quote-entry');root.id='quote-entry';root.setAttribute('aria-labelledby','quote-entry-title');const heading=node('h2','Shipping prices');heading.id='quote-entry-title';root.append(heading);
  const carrierField=node('div',undefined,'quote-entry-choice'),carrierLabel=node('label','Compare prices from');carrierLabel.htmlFor='quote-entry-carrier';choice=node('select');choice.id='quote-entry-carrier';for(const[value,label]of [['all','All four carriers'],...Object.entries(names)]){const option=node('option',label);option.value=value;choice.append(option);}
  try{const saved=localStorage.getItem(CHOICE_KEY);if(saved==='all'||Object.hasOwn(names,saved))choice.value=saved;}catch{}
  choice.addEventListener('change',()=>{try{localStorage.setItem(CHOICE_KEY,choice.value);}catch{}observe();});carrierField.append(carrierLabel,choice);root.append(carrierField);
  status=node('p','Enter package details to see prices automatically.','quote-entry-status');status.id='quote-entry-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');list=node('ul',undefined,'quote-entry-progress');list.id='quote-entry-progress';root.append(status,list);
  const actions=node('div',undefined,'quote-entry-actions');retry=node('button','Try again','secondary-button');retry.type='button';retry.id='quote-entry-start';retry.hidden=true;retry.addEventListener('click',()=>void begin({force:true}));stop=node('button','Pause quotes','text-button');stop.type='button';stop.id='quote-entry-stop';stop.hidden=true;stop.addEventListener('click',()=>void cancel(undefined,{rotate:true,pause:true}));actions.append(retry,stop);root.append(actions);
  setup=node('details');setup.id='quote-entry-setup';setup.append(node('summary','Carrier setup — manager'));setupMessage=node('p',undefined,'field-hint');setupMessage.id='quote-entry-setup-message';setup.append(setupMessage);
  const steps=node('ol');for(const text of ['Install or reload Carrier Helper 0.9.1. Reload this ShipSimple tab too.','Open the ShipSimple helper beside the Chrome or Edge address bar. Choose the carrier websites to allow, then Enable enter-once quotes.','Approve the selected websites in the browser permission prompt. For DHL only, choose DHL here and in the helper.','Sign in directly on the carrier website if asked. Never send passwords to ShipSimple.'])steps.append(node('li',text));setup.append(steps,node('p','Only quotes are requested automatically. Save payment in the ShipSimple register before buying labels. The exact saved paid receipt is required; a checkbox is not payment proof. Sign-in, security checks and unsupported screens require help.','field-hint'));root.append(setup);
  $('dhl-auto-sync').before(root);controls();
  const changed=event=>{if(event.target.id==='silver-ticket'||event.target.closest('#packing-section'))return;observe();};$('package-form').addEventListener('input',changed);$('package-form').addEventListener('change',changed);
  document.addEventListener('shipsimple:boxes-changed',observe);document.addEventListener('shipsimple:state',observe);
  $('confirm-reset').addEventListener('click',()=>{attemptedKey='';pausedKey='';observe();});
  setInterval(()=>{observe();if(running&&planExpires&&Date.now()>=planExpires){void cancel('Prices expired. Choose Try again for current prices.',{rotate:true,pause:true});}else if(Date.now()-lastPoll>=1500){lastPoll=Date.now();void poll();}},500);
  document.dispatchEvent(new CustomEvent('shipsimple:quote-entry-ready'));observe();
}

