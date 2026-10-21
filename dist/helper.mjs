import {getPackageSnapshot,importHelperQuote,announce} from './app.mjs';
import {api} from './connected.mjs';
const $=id=>document.getElementById(id);
const node=(tag,value,css)=>{const element=document.createElement(tag);if(value!==undefined)element.textContent=value;if(css)element.className=css;return element;};
let packageRecord=null,listSignature='',poll=null,busy=false,refreshSequence=0,preparedFingerprint=null;
const importedCaptures=new Set();
function status(message,error=false){const element=$('helper-status');if(element){element.textContent=message;element.setAttribute('role',error?'alert':'status');}}
function clearReview(message){refreshSequence++;packageRecord=null;preparedFingerprint=null;listSignature='';$('helper-captures')?.replaceChildren();if(message)status(message);}
const needsPreparation=error=>['HELPER_PACKAGE_EXPIRED','HELPER_CAPTURE_EXPIRED','HELPER_PACKAGE_CHANGED','STALE_HELPER_PACKAGE'].includes(error?.code);
function initialize(){
  const root=$('browser-helper-content');if(!root)return;root.replaceChildren();
  root.append(node('p','The helper handles one box at a time. For a multi-box shipment, enter every box on the carrier website and enter its final combined USD total in ShipSimple.','notice'));
  const steps=node('ol');for(const copy of ['Prepare the package below, then open the carrier tab where you already signed in.','Click the browser extension: Fill package details. Check the form, then get the quote on the carrier site.','Click Read visible USD prices in the extension. Return here to review and import.'])steps.append(node('li',copy));
  const setup=node('details');setup.append(node('summary','Install the helper once'));setup.append(node('p','In Edge open edge://extensions, or in Chrome open chrome://extensions. Turn on Developer mode, choose Load unpacked, and select the browser-helper folder supplied with ShipSimple. Pin its button. Keep one local ShipSimple tab open.','field-hint'));
  const actions=node('div',undefined,'dialog-actions'),prepare=node('button','Prepare this package','primary-button'),refresh=node('button','Refresh captured prices','secondary-button');prepare.type=refresh.type='button';prepare.id='helper-prepare';refresh.id='helper-refresh';actions.append(prepare,refresh);const message=node('p','Prepare this package to start.','notice');message.id='helper-status';message.setAttribute('role','status');const list=node('div');list.id='helper-captures';root.append(steps,setup,actions,message,list);
  prepare.addEventListener('click',preparePackage);refresh.addEventListener('click',()=>refreshCaptures(true));
}
async function preparePackage(){
  if(busy)return;busy=true;$('helper-prepare').disabled=true;
  try{
    clearReview();
    const mode=$('mode-select');if(mode&&mode.value!=='manual'){mode.value='manual';mode.dispatchEvent(new Event('change',{bubbles:true}));}
    if(!getPackageSnapshot().ready)$('package-form').requestSubmit();
    const current=getPackageSnapshot();if(!current.ready)throw Error('Check the package fields first. Close this guide, fix the highlighted details, then prepare the package.');
    const prepared=await api('/api/helper/package',{shipment:current.shipment});if(getPackageSnapshot().fingerprint!==current.fingerprint||!getPackageSnapshot().ready)throw Error('The package changed while preparing. Check the current details and prepare it again.');packageRecord=prepared;preparedFingerprint=current.fingerprint;listSignature='';status('Package ready until '+new Date(prepared.expiresAt).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+'. In the carrier tab, use Fill, check the form, then get a fresh quote.');await refreshCaptures(false);
  }catch(error){status(error.message,true);}finally{busy=false;$('helper-prepare').disabled=false;}
}
async function refreshCaptures(manual=false){
  if(busy&&manual)return;
  const sequence=++refreshSequence,expectedSnapshot=packageRecord?.snapshotId;
  try{const result=await api('/api/helper/captures',undefined,'GET');if(sequence!==refreshSequence)return;if(expectedSnapshot&&result.snapshotId!==expectedSnapshot){clearReview('The prepared package changed. Prepare this package again and request fresh carrier prices.');return;}if(result.expiresAt<=Date.now()){clearReview('The helper package expired. Prepare this package again, Fill the carrier form, and request fresh prices.');return;}const signature=JSON.stringify(result);if(signature!==listSignature){listSignature=signature;renderCaptures(result);}if(manual)status(result.captures.length?'Captured prices loaded. Check a service and total before importing.':'No prices captured yet. Read visible USD prices from the carrier tab.');}
  catch(error){if(sequence!==refreshSequence)return;if(needsPreparation(error)){clearReview('The helper package expired or changed. Prepare this package again, Fill the carrier form, and request fresh prices.');return;}status(error.message,manual);}
}
function renderCaptures(result){
  const list=$('helper-captures');list.replaceChildren();
  if(!result.captures?.length){list.append(node('p','Captured prices will appear here. You can still enter carrier quotes manually.','field-hint'));return;}
  for(const capture of result.captures){if(importedCaptures.has(capture.id))continue;const recovery=capture.status==='reviewed';if(capture.status!=='pending_review'&&!recovery)continue;const section=node('section',undefined,'notice');section.append(node('h3',String(capture.carrier).toUpperCase()+(recovery?' · recover your reviewed quote':' · website prices for review')));
    const link=node('a','Carrier source ↗');link.href=capture.pageUrl;link.target='_blank';link.rel='noopener noreferrer';section.append(link);
    for(const[candidateIndex,candidate]of capture.candidates.entries()){
      if(recovery&&candidateIndex!==capture.acceptedCandidateIndex)continue;
      const card=node('div',undefined,'helper-rate-review');card.append(node('strong',candidate.serviceName+' · $'+candidate.baseAmountUSD+' USD'));
      const evidence=node('details');evidence.append(node('summary','Show what the carrier page displayed'),node('p',candidate.evidenceText,'field-hint'));card.append(evidence);
      const label=node('label',undefined,'checkbox-label'),check=document.createElement('input');check.type='checkbox';label.append(check,document.createTextNode(' I checked this exact package, service, final USD total, fees and extras against the carrier page.'));
      const basisLabel=node('label','Price shown by the carrier'),basis=document.createElement('select');basis.append(new Option('Choose account or retail price',''),new Option('Business / account price','account'),new Option('Retail / public price','retail'));basisLabel.append(basis);
      if(recovery){basis.value=capture.acceptedPricingBasis;basis.disabled=true;}
      const button=node('button',recovery?'Recover reviewed quote':'Use this reviewed quote','primary-button');button.type='button';button.disabled=true;const ready=()=>button.disabled=!check.checked||!basis.value;check.addEventListener('change',ready);basis.addEventListener('change',ready);card.append(basisLabel,label,button);
      button.addEventListener('click',async()=>{if(busy||!check.checked||!basis.value)return;busy=true;refreshSequence++;button.disabled=true;try{const current=getPackageSnapshot();if(!current.ready)throw Error('The package changed. Prepare it again and read fresh prices.');const result=await api('/api/helper/accept',{captureId:capture.id,candidateIndex,snapshotId:capture.snapshotId,confirmed:true,pricingBasis:basis.value,shipment:current.shipment});if(getPackageSnapshot().fingerprint!==current.fingerprint)throw Error('The package changed while importing. Prepare it again and read fresh prices.');importHelperQuote({carrier:result.carrier,serviceName:result.candidate.serviceName,baseAmount:result.candidate.baseAmountUSD,pricingBasis:result.pricingBasis,packageFingerprint:current.fingerprint});importedCaptures.add(capture.id);status('Reviewed quote added to the carrier list. Select the quote there to see the customer price.');announce('Reviewed website quote added. Select the carrier service to continue.');listSignature='';await refreshCaptures(false);}catch(error){if(needsPreparation(error))clearReview('The helper package expired or changed. Prepare it again and request fresh prices.');else{status(error.message,true);ready();}}finally{busy=false;}});
      section.append(card);
    }list.append(section);
  }
}
document.addEventListener('shipsimple:helper-open',()=>{if(!$('helper-prepare'))initialize();clearInterval(poll);refreshCaptures(false);poll=setInterval(()=>{if(!$('browser-helper-dialog')?.open){clearInterval(poll);return;}if(!busy)refreshCaptures(false);},3000);});
document.addEventListener('shipsimple:invalidate',()=>{if(preparedFingerprint&&getPackageSnapshot().fingerprint!==preparedFingerprint)clearReview('The package changed. Prepare this package again and request fresh carrier prices.');});
