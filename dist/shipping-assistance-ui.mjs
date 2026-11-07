import {createSavedTrackingPanel,initTrackingInbox} from './tracking-ui.mjs';
const el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(css)n.className=css;return n;};
let installed,trackingInbox,reviewRequired=false;
export const deliveryAddressNeedsReview=()=>reviewRequired;
export function initShippingAssistance({api,getContext,refreshContext}){
  const css=el('link');css.rel='stylesheet';css.href='./shipping-assistance-ui.css';document.head.append(css);
  const $=id=>document.getElementById(id),panel=el('section',undefined,'address-verification'),status=el('p');panel.id='delivery-address-check';panel.hidden=true;panel.setAttribute('aria-live','polite');panel.append(status);$('destination-details')?.after(panel);
  const fields={street1:'destinationStreet',street2:'destinationStreet2',city:'destinationCity',state:'destinationState',postalCode:'destination',countryCode:'country'},accepted=new Set();let timer,sequence=0,applying=false,lastKey='',pending=false;
  const address=()=>Object.fromEntries(Object.entries(fields).map(([key,id])=>[key,$(id)?.value.trim()||'']));
  const fingerprint=()=>JSON.stringify(address());
  const active=()=>{const c=getContext().state;return !!c?.shippingAssistance?.verifyDeliveryAddress&&c.shippingAssistance.providerConnected&&c.shippingAssistance.environment==='production'&&!c.staff?.signInRequired;};
  function review(value){reviewRequired=value;document.dispatchEvent(new CustomEvent('shipsimple:address-review',{detail:{requiresReview:value}}));}
  function reset(){clearTimeout(timer);sequence++;pending=false;lastKey='';review(false);panel.hidden=true;panel.replaceChildren(status);}
  function line(value){return [value.street1,value.street2,[value.city,value.state,value.postalCode].filter(Boolean).join(' '),value.countryCode].filter(Boolean).join(' · ');}
  async function check(){const input=address(),key=fingerprint();if(!active()||accepted.has(key)||key===lastKey||!input.street1||!input.city||!input.countryCode||['US','CA'].includes(input.countryCode)&&(!input.state||!input.postalCode))return;lastKey=key;pending=true;const own=++sequence;panel.hidden=false;status.textContent='Checking the delivery address…';panel.replaceChildren(status);try{const result=await api('/api/addresses/verify',{address:input});if(own!==sequence||fingerprint()!==key||!active())return;const typeChanged=typeof result.suggested?.residential==='boolean'&&result.suggested.residential!==($('addressType').value==='residential');status.textContent=result.status==='verified'?'Delivery address checked.':result.message;if(result.environment!=='production'){status.textContent='A Live connection is needed to check real delivery addresses.';return;}if(result.status==='verified'&&!result.changed&&!typeChanged){accepted.add(key);review(false);return;}review(true);const original=el('p','Entered: '+line(input),'address-check-line');panel.append(original);if(result.suggested&&result.status==='verified'){panel.append(el('p','Suggested: '+line(result.suggested)+(typeChanged?` · ${result.suggested.residential?'residential':'business'} address`:''),'address-check-line'));const use=el('button','Use suggested address','primary-button');use.type='button';use.id='use-verified-address';use.addEventListener('click',()=>{if(fingerprint()!==key){status.textContent='The address changed. Checking the current address again…';lastKey='';check();return;}applying=true;for(const[name,id]of Object.entries(fields)){if(name==='countryCode')continue;$(id).value=result.suggested[name]||'';$(id).dispatchEvent(new Event('input',{bubbles:true}));}if(typeChanged){$('addressType').value=result.suggested.residential?'residential':'commercial';$('addressType').dispatchEvent(new Event('change',{bubbles:true}));}applying=false;accepted.add(fingerprint());lastKey=fingerprint();review(false);panel.replaceChildren(el('p','Suggested delivery address applied. Check the apartment or suite with the customer.'));});panel.append(use);}const keep=el('button',result.status==='verified'?'Keep the address as entered':'I checked this address with the customer','secondary-button');keep.type='button';keep.id='keep-entered-address';keep.addEventListener('click',()=>{if(fingerprint()!==key)return;accepted.add(key);review(false);panel.replaceChildren(el('p','Customer-confirmed address kept. Carrier acceptance is still checked when shipping.'));});panel.append(keep);}catch(error){if(own===sequence&&fingerprint()===key){review(false);status.textContent='The address check is unavailable. Check the address with the customer. '+error.message;}}finally{if(own===sequence)pending=false;}}
  function schedule(){if(applying)return;if(!active()){reset();return;}if(fingerprint()===lastKey)return;reset();timer=setTimeout(check,1500);}
  for(const id of Object.values(fields)){const input=$(id);input?.addEventListener('input',schedule);input?.addEventListener('change',schedule);input?.addEventListener('blur',()=>{if(!pending&&active()){clearTimeout(timer);timer=setTimeout(check,250);}});}
  $('confirm-reset')?.addEventListener('click',()=>{accepted.clear();reset();});document.addEventListener('shipsimple:state',()=>{if(!active())reset();else if(!lastKey)schedule();});
  const section=el('section',undefined,'counter-manager-section'),form=el('form');
  section.append(el('h3','Address checks & tracking'),el('p','Optional EasyPost services. Address checks send street, city, state, ZIP code and country. Provider fees may apply.','field-hint'));
  function checkbox(id,label){
    const wrapper=el('label',undefined,'checkbox-label'),input=el('input');
    input.type='checkbox';input.id=id;wrapper.append(input,el('span',label));form.append(wrapper);return input;
  }
  const verify=checkbox('enable-delivery-check','Check delivery addresses automatically after typing');
  const tracking=checkbox('enable-tracking-check','Let staff check tracking from saved shipments');
  const automatic=checkbox('enable-automatic-tracking','Check recent shipments automatically');
  const automaticHelp=el('p',undefined,'field-hint');automaticHelp.id='automatic-tracking-help';automatic.setAttribute('aria-describedby',automaticHelp.id);
  const save=el('button','Save address & tracking options','secondary-button'),result=el('p',undefined,'field-hint');
  save.type='submit';result.setAttribute('role','status');form.append(automaticHelp,save,result);section.append(form);$('manager-lock')?.before(section);
  const state=()=>getContext().state?.shippingAssistance;
  function availability(){
    const live=state()?.providerConnected&&state()?.environment==='production';
    automatic.disabled=!tracking.checked||!live;
    automaticHelp.textContent=live
      ? (tracking.checked?'ShipSimple checks recent EasyPost shipments while the main store PC is running. Find alerts in Shipment history → Tracking to review.':'Allow staff tracking first to turn on automatic checks.')
      : 'Connect a live EasyPost account to use automatic tracking.';
  }
  function reflect(){const s=state();verify.checked=!!s?.verifyDeliveryAddress;tracking.checked=!!s?.tracking;automatic.checked=!!s?.automaticTracking;availability();}
  tracking.addEventListener('change',()=>{if(!tracking.checked)automatic.checked=false;availability();});
  document.addEventListener('shipsimple:state',reflect);reflect();
  form.addEventListener('submit',async event=>{
    event.preventDefault();save.disabled=true;
    try{
      await api('/api/shipping-assistance',{expectedRevision:state()?.revision||0,verifyDeliveryAddress:verify.checked,tracking:tracking.checked,automaticTracking:!automatic.disabled&&automatic.checked});
      await refreshContext({invalidateQuotes:false});result.textContent='Address and tracking options saved.';schedule();
    }catch(error){result.textContent=error.message;}finally{save.disabled=false;}
  });
  installed={api,getContext};return {check};
}

export function createTrackingPanel(job){return installed?createSavedTrackingPanel(job,installed):null;}
export function openTrackingIssues(options={}){if(!installed)return false;trackingInbox??=initTrackingInbox({...installed,...options});return trackingInbox.open();}
