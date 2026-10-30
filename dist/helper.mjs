import {getPackageSnapshot,importHelperQuote,invalidateHelperQuotes,announce,importHelperBoxDetails,setHelperBoxImportGuard} from './app.mjs';
import {api,getContext,refreshConnectedState} from './connected.mjs';
const $=id=>document.getElementById(id);
const node=(tag,value,css)=>{const element=document.createElement(tag);if(value!==undefined)element.textContent=value;if(css)element.className=css;return element;};
let packageRecord=null,listSignature='',poll=null,busy=false,refreshSequence=0,preparedFingerprint=null;
let boxImportRecord=null,boxImportSequence=0,boxImportBusy=false,boxImportFingerprint='',boxImportsHeld=false,boxImportResetting=false,boxImportResetGeneration=0;
const dismissedBoxImports=new Set();
const boxFingerprint=()=>{const shipment=getPackageSnapshot().shipment;return JSON.stringify((shipment.packages||[shipment]).map(box=>Object.fromEntries(['weightLb','weightOz','length','width','height','declaredValue'].map(key=>[key,box[key]??'']))));};
const boxImportAllowed=()=>!!getContext().state&&!getContext().state.shipping?.hold&&!boxImportsHeld&&!boxImportResetting;
setHelperBoxImportGuard(boxImportAllowed);
const importedCaptures=new Set();
const countOf=value=>value?.packageCount||value?.shipment?.packages?.length||1;
function status(message,error=false){const element=$('helper-status');if(element){element.textContent=message;element.setAttribute('role',error?'alert':'status');}}
function clearReview(message){refreshSequence++;packageRecord=null;preparedFingerprint=null;listSignature='';importedCaptures.clear();invalidateHelperQuotes();$('helper-captures')?.replaceChildren();$('helper-package-summary')?.replaceChildren();if(message)status(message);}
const needsPreparation=error=>['HELPER_PACKAGE_EXPIRED','HELPER_CAPTURE_EXPIRED','HELPER_PACKAGE_CHANGED','STALE_HELPER_PACKAGE','HELPER_GROUP_CHANGED'].includes(error?.code);
function initialize(){
  const root=$('browser-helper-content');if(!root)return;root.replaceChildren();
  root.append(node('p','Use your existing carrier logins. The helper fills supported quote fields and reads visible prices. You stay in control of getting quotes and buying labels.','notice'));
  const boxImport=node('section',undefined,'notice helper-box-import');boxImport.id='helper-box-import-review';boxImport.append(node('h2','Bring box details back from DHL'),node('p','Already entered the weights and sizes on DHL? In the carrier extension, choose Copy DHL box details to ShipSimple. Return here to check every box. You do not need to prepare a shipment first.'));
  const boxStatus=node('p','Waiting for box details from DHL.','field-hint');boxStatus.id='helper-box-import-status';boxStatus.setAttribute('role','status');const boxSummary=node('div');boxSummary.id='helper-box-import-summary';boxImport.append(boxStatus,boxSummary);root.append(boxImport);
  const steps=node('ol');for(const copy of ['Prepare this shipment, then open the carrier tab where you already signed in.','In the extension, choose all boxes together, or choose one box at a time if the site quotes separately. Click the ShipSimple helper button near the top-right of Chrome or Edge. Choose Fill package details, then check every field. Close the small helper window and use the carrier’s own button to get a fresh quote.','Reopen the helper and choose Read visible USD prices. Return to this ShipSimple window to review each price. For separate boxes, choose the same service and price type for every box; ShipSimple combines their reviewed costs.'])steps.append(node('li',copy));
  const setup=node('details');setup.append(node('summary','Helper setup (ask your manager)'));setup.append(node('p','In Edge open edge://extensions, or in Chrome open chrome://extensions. Turn on Developer mode, choose Load unpacked, and select the browser-helper folder supplied with ShipSimple. For an update, use Reload on the extension card or load the new folder. Pin its button. Keep one local ShipSimple tab open.','field-hint'));
  const reset=node('button','Start fresh helper quotes','secondary-button');reset.type='button';reset.id='helper-reset';setup.append(node('p','Starting fresh clears all captured box prices for this shipment. Fill the carrier form and request new prices again.','field-hint'),reset);reset.addEventListener('click',()=>preparePackage(true));
  const actions=node('div',undefined,'dialog-actions'),prepare=node('button','Prepare this shipment','primary-button'),refresh=node('button','Refresh captured prices','secondary-button');prepare.type=refresh.type='button';prepare.id='helper-prepare';refresh.id='helper-refresh';actions.append(prepare,refresh);
  const summary=node('div');summary.id='helper-package-summary';const message=node('p','Prepare this shipment to start.','notice');message.id='helper-status';message.setAttribute('role','status');const list=node('div');list.id='helper-captures';const back=node('button','Back to carrier prices','secondary-button full-width');back.type='button';back.id='helper-done';back.addEventListener('click',()=>$('browser-helper-dialog').close());root.append(steps,setup,actions,summary,message,list,back);
  prepare.addEventListener('click',()=>preparePackage());refresh.addEventListener('click',()=>{refreshCaptures(true);refreshBoxImports();});
}
function boxImportStatus(message,error=false){const target=$('helper-box-import-status');if(target){target.textContent=message;target.setAttribute('role',error?'alert':'status');}}
function updateBoxImportButtons(){const use=$('helper-use-box-details');if(use)use.disabled=boxImportBusy||!boxImportAllowed()||!$('helper-box-import-confirmed')?.checked;const discard=$('helper-discard-box-details');if(discard)discard.disabled=boxImportBusy;}
function renderBoxImport(record){
  const area=$('helper-box-import-summary');if(!area)return;area.replaceChildren();
  if(!record){boxImportRecord=null;boxImportFingerprint='';boxImportStatus('Waiting for box details from DHL. Read them again after starting a new shipment.');return;}
  boxImportRecord=record;boxImportFingerprint=boxFingerprint();area.append(node('h3',`Check ${record.packageCount} ${record.packageCount===1?'box':'boxes'} from DHL`));
  const list=node('ol',undefined,'helper-box-progress');record.packages.forEach((box,index)=>{const item=node('li');item.append(node('strong',`Box ${index+1}: `),document.createTextNode(`${box.weightLb} lb ${box.weightOz} oz · ${box.length} × ${box.width} × ${box.height} inches`));list.append(item);});area.append(list,node('p','Using these details replaces ALL current box weights and sizes with the boxes shown above. Names, addresses, ship date, receipt reference and packing charges stay as entered. Each matching Box 1, Box 2, etc. keeps its declared value. Newly added boxes have a blank declared value.','notice'));
  const confirm=checkbox('I checked every box above and want to replace the current box weights and sizes.');confirm.input.id='helper-box-import-confirmed';const use=node('button','Use these box details','primary-button full-width'),discard=node('button','Discard these box details','secondary-button full-width');use.id='helper-use-box-details';discard.id='helper-discard-box-details';use.type=discard.type='button';confirm.input.addEventListener('change',updateBoxImportButtons);use.addEventListener('click',()=>acceptBoxImport('apply'));discard.addEventListener('click',()=>acceptBoxImport('discard'));area.append(confirm.label,use,discard);updateBoxImportButtons();
  boxImportStatus(boxImportAllowed()?'Check every weight and size, then choose Use these box details.':'Finish or resolve the paid shipment before replacing any box details. You can discard this capture.');
}
async function refreshBoxImports(){
  if(boxImportBusy||boxImportResetting)return;const sequence=++boxImportSequence;
  try{const result=await api('/api/helper/box-import',undefined,'GET');if(sequence!==boxImportSequence||boxImportBusy||boxImportResetting)return;const pending=result.pending;if(!pending||pending.expiresAt<=Date.now()||dismissedBoxImports.has(pending.id)){if(boxImportRecord)renderBoxImport(null);return;}if(boxImportRecord?.id!==pending.id)renderBoxImport(pending);else updateBoxImportButtons();}
  catch(error){if(sequence===boxImportSequence)boxImportStatus(error.message||'Could not check for DHL box details. Use Refresh captured prices to try again.',true);}
}
async function checkBoxImportAccess(){
  await refreshConnectedState({invalidateQuotes:false});const result=await api('/api/website-workflows',undefined,'GET');boxImportsHeld=(result.workflows||[]).some(workflow=>!['completed','cancelled'].includes(workflow.phase));
  if(!boxImportAllowed())throw Error('Finish or resolve the paid shipment before replacing any box details.');
}
async function acceptBoxImport(intent){
  if(boxImportBusy||!boxImportRecord||intent==='apply'&&!$('helper-box-import-confirmed')?.checked)return;
  const reviewed=structuredClone(boxImportRecord),fingerprint=boxImportFingerprint,resetGeneration=boxImportResetGeneration;let refreshAfter=false;boxImportBusy=true;boxImportSequence++;updateBoxImportButtons();
  const stillCurrent=()=>resetGeneration===boxImportResetGeneration&&!dismissedBoxImports.has(reviewed.id);
  try{
    if(intent==='apply'){
      await checkBoxImportAccess();
      if(!stillCurrent())throw Error('A new shipment started. Read the DHL box details again for this customer; nothing was replaced.');
      if(boxImportRecord?.id!==reviewed.id||boxFingerprint()!==fingerprint){renderBoxImport(reviewed);throw Error('The current boxes changed. Check the replacement boxes again before using them.');}
    }
    await api('/api/helper/box-import/ack',{id:reviewed.id,intent});
    if(intent==='apply'){
      if(!stillCurrent()||!boxImportAllowed()||boxFingerprint()!==fingerprint){dismissedBoxImports.add(reviewed.id);renderBoxImport(null);throw Error('The boxes, shipment or paid status changed while saving. Read the box details from DHL again; nothing was replaced.');}
      importHelperBoxDetails({packages:reviewed.packages});clearReview('Box details copied. Check the shipment, then prepare fresh helper quotes if needed. No old price was imported.');
    }
    dismissedBoxImports.add(reviewed.id);renderBoxImport(null);boxImportStatus(intent==='apply'?`${reviewed.packageCount} ${reviewed.packageCount===1?'box':'boxes'} copied. Check the package section and get fresh prices.`:'DHL box details discarded. Your current shipment was kept.');announce(intent==='apply'?'DHL box details copied. Check the package and get fresh prices.':'DHL box details discarded.');
  }catch(error){if(error.code==='BOX_IMPORT_CHANGED'){renderBoxImport(null);refreshAfter=true;}boxImportStatus(error.message||'Box details could not be used. Your current shipment was kept.',true);}
  finally{boxImportBusy=false;updateBoxImportButtons();if(refreshAfter)await refreshBoxImports();}
}
async function resetBoxImport(){
  boxImportResetting=true;boxImportResetGeneration++;boxImportSequence++;if(boxImportRecord)dismissedBoxImports.add(boxImportRecord.id);renderBoxImport(null);
  try{const result=await api('/api/helper/box-import',undefined,'GET');if(result.pending){dismissedBoxImports.add(result.pending.id);await api('/api/helper/box-import/ack',{id:result.pending.id,intent:'discard'});}}
  catch{/* Exact-ID acknowledgement never removes a newer capture. The next review remains explicit. */}
  finally{boxImportResetting=false;boxImportStatus('New shipment started. Read box details from DHL again for this customer.');updateBoxImportButtons();}
}
function showPackage(record){
  const area=$('helper-package-summary');area.replaceChildren();if(!record)return;
  if(record.shipment?.customReturnAddress)area.append(node('p','CUSTOMER RETURN ADDRESS: Use helper version 0.2.1 or newer. Enter and check the store’s ship-from address and the customer’s return address separately on the carrier website. The helper leaves those fields for you to check. Use Copy customer & return address in the sender section.','notice'));
  const boxes=record.shipment?.packages||[record.shipment];area.append(node('h3',countOf(record)+' box'+(countOf(record)===1?'':'es')+' prepared'));
  const list=node('ul',undefined,'helper-box-progress');for(const[boxIndex,box]of boxes.entries())if(box)list.append(node('li','Box '+(boxIndex+1)+': '+(box.weightLb||0)+' lb '+(box.weightOz||0)+' oz · '+box.length+' × '+box.width+' × '+box.height+' inches'));area.append(list);
}
async function preparePackage(reset=false){
  if(busy)return;busy=true;$('helper-prepare').disabled=true;
  try{
    clearReview();const mode=$('mode-select');if(mode&&mode.value!=='manual'){mode.value='manual';mode.dispatchEvent(new Event('change',{bubbles:true}));}
    if(!getPackageSnapshot().ready)$('package-form').requestSubmit();
    const current=getPackageSnapshot();if(!current.ready)throw Error('Check the shipment fields first. Close this guide, fix the highlighted details, then prepare the shipment.');
    const prepared=await api('/api/helper/package',{shipment:current.shipment,...(reset?{reset:true}:{})});if(getPackageSnapshot().fingerprint!==current.fingerprint||!getPackageSnapshot().ready)throw Error('The shipment changed while preparing. Check the current details and prepare it again.');
    packageRecord=prepared;preparedFingerprint=current.fingerprint;listSignature='';showPackage(prepared);
    status(countOf(prepared)+' box'+(countOf(prepared)===1?'':'es')+' ready until '+new Date(prepared.expiresAt).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+'. In the carrier tab, choose the matching boxes, Fill, check the form, then get fresh prices.');await refreshCaptures(false);
  }catch(error){status(error.message,true);}finally{busy=false;$('helper-prepare').disabled=false;}
}
async function refreshCaptures(manual=false){
  if(busy&&manual)return;const sequence=++refreshSequence,expectedSnapshot=packageRecord?.snapshotId;
  try{
    const result=await api('/api/helper/captures',undefined,'GET');if(sequence!==refreshSequence)return;
    if(expectedSnapshot&&result.snapshotId!==expectedSnapshot){clearReview('The prepared shipment changed. Prepare it again and request fresh prices.');return;}
    if(result.expiresAt<=Date.now()){clearReview('The helper shipment expired. Prepare it again, Fill the carrier form, and request fresh prices.');return;}
    const signature=JSON.stringify(result);if(signature!==listSignature){listSignature=signature;renderCaptures(result);}
    if(manual)status(result.captures.length?'Captured prices loaded. Check each box or the complete shipment total before importing.':'No prices captured yet. Read visible USD prices from the carrier tab.');
  }catch(error){if(sequence!==refreshSequence)return;if(needsPreparation(error)){clearReview(packageRecord?'The helper shipment expired or changed. Prepare it again, Fill the carrier form, and request fresh prices.':'For shipping prices, finish the shipment details, then choose Prepare this shipment. You can copy DHL box details first.');return;}status(error.message,manual);}
}
function checkbox(copy){const label=node('label',undefined,'checkbox-label'),input=document.createElement('input');input.type='checkbox';label.append(input,document.createTextNode(' '+copy));return {label,input};}
function currentShipment(){const current=getPackageSnapshot();if(!current.ready||preparedFingerprint&&current.fingerprint!==preparedFingerprint)throw Error('The shipment changed. Prepare it again and read fresh prices.');return current;}
function importResult(result,current,key){
  if(result.importable===false||result.scope==='box'||!result.candidate)throw Error('Review a complete price for every box before importing a shipment total.');
  if(getPackageSnapshot().fingerprint!==current.fingerprint||!getPackageSnapshot().ready)throw Error('The shipment changed while importing. Prepare it again and read fresh prices.');
  const packageCount=current.shipment.packages?.length||1;
  if(packageCount>1&&result.packageCount!==packageCount)throw Error('This price does not cover every current box. Prepare the shipment again.');
  importHelperQuote({carrier:result.carrier,serviceName:result.candidate.serviceName,baseAmount:result.candidate.baseAmountUSD,pricingBasis:result.pricingBasis,packageFingerprint:current.fingerprint,packageCount,allBoxesConfirmed:packageCount>1,helperReference:key,expiresAt:result.expiresAt||packageRecord?.expiresAt});
  importedCaptures.add(key);status('Reviewed shipment total added to the carrier list. Close this guide and select the quote to see the customer price.');announce('Reviewed website quote added. Select the carrier service to continue.');
}
async function acceptReview(payload,key,button,ready,box=false){
  if(busy)return;busy=true;refreshSequence++;button.disabled=true;
  try{
    const current=currentShipment(),result=await api('/api/helper/accept',{...payload,shipment:current.shipment});
    if(getPackageSnapshot().fingerprint!==current.fingerprint||!getPackageSnapshot().ready)throw Error('The shipment changed while reviewing. Prepare it again and read fresh prices.');
    if(box){if(result.scope!=='box'||result.importable!==false)throw Error('The box review could not be confirmed. Refresh captured prices.');status('Box '+payload.packageSequenceNumber+' price saved. Review the remaining boxes with the same service and price type, then use the combined total below.');}
    else importResult(result,current,key);
    listSignature='';await refreshCaptures(false);
  }catch(error){if(needsPreparation(error))clearReview('The helper shipment expired or changed. Prepare it again and request fresh prices.');else{status(error.message,true);ready();}}finally{busy=false;}
}
function renderGroups(list,result){
  for(const group of result.groups||[]){if(importedCaptures.has(group.id))continue;const section=node('section',undefined,'notice helper-group-ready');section.append(node('h3',String(group.carrier).toUpperCase()+' · all '+group.packageCount+' boxes ready'),node('strong',group.candidate.serviceName+' · $'+group.candidate.baseAmountUSD+' USD combined carrier cost'));
    const pieces=node('ul',undefined,'helper-box-progress');for(const piece of group.components)pieces.append(node('li','Box '+piece.sequenceNumber+': $'+(piece.baseCents/100).toFixed(2)+' USD'));section.append(pieces,node('p',(group.pricingBasis==='account'?'Business / account':'Retail / public')+' prices. This is the sum of separately reviewed box quotes; a carrier multi-piece quote may differ. Store markup and handling apply once after selection.','field-hint'));
    const check=checkbox('I checked all '+group.packageCount+' boxes, the same service and extras, price type, final USD costs and shipping date. Use this combined total.'),button=node('button','Add combined price to carrier list','primary-button');button.type='button';button.disabled=true;const ready=()=>button.disabled=!check.input.checked;check.input.addEventListener('change',ready);button.addEventListener('click',()=>{if(check.input.checked)acceptReview({groupId:group.id,snapshotId:result.snapshotId,confirmed:true,confirmedAllBoxes:true},group.id,button,ready);});section.append(check.label,button);list.append(section);
  }
}
function renderCaptures(result){
  invalidateHelperQuotes([...(result.groups||[]).map(group=>group.id),...(result.captures||[]).filter(capture=>capture.status==='reviewed'&&capture.scope!=='box').map(capture=>capture.id)]);
  const list=$('helper-captures');list.replaceChildren();renderGroups(list,result);
  if(!result.captures?.length){list.append(node('p','Captured prices will appear here. You can still enter carrier quotes manually.','field-hint'));return;}
  const count=result.packageCount||countOf(packageRecord);
  if(count>1){const selections=result.selections||[];if(selections.length){const progress=node('section',undefined,'helper-progress');progress.append(node('h3','Reviewed box prices'));const items=node('ul',undefined,'helper-box-progress');for(const selection of selections)items.append(node('li',String(selection.carrier).toUpperCase()+' · Box '+selection.sequenceNumber+': '+selection.serviceName+' · $'+(selection.baseCents/100).toFixed(2)+' USD · '+(selection.pricingBasis==='account'?'account':'retail')));progress.append(items);if(!(result.groups||[]).length)progress.append(node('p','Continue with the other boxes. A combined price appears only when every box has a reviewed price for the same service and price type.','field-hint'));list.append(progress);}}
  for(const capture of result.captures){
    if(importedCaptures.has(capture.id))continue;const recovery=capture.status==='reviewed',box=capture.scope==='box';if(capture.status!=='pending_review'&&!recovery||recovery&&box)continue;
    const section=node('section',undefined,'notice');section.append(node('h3',String(capture.carrier).toUpperCase()+(box?' · Box '+capture.packageSequenceNumber+' of '+count:count>1?' · total for all '+count+' boxes':recovery?' · recover your reviewed quote':' · website prices for review')));
    const link=node('a','Carrier source ↗');link.href=capture.pageUrl;link.target='_blank';link.rel='noopener noreferrer';section.append(link);
    for(const[candidateIndex,candidate]of capture.candidates.entries()){
      if(recovery&&candidateIndex!==capture.acceptedCandidateIndex)continue;
      const card=node('div',undefined,'helper-rate-review');card.append(node('strong',candidate.serviceName+' · $'+candidate.baseAmountUSD+' USD'+(box?' for this box':count>1?' for the shipment':'')));
      const evidence=node('details');evidence.append(node('summary','Show what the carrier page displayed'),node('p',candidate.evidenceText,'field-hint'));card.append(evidence);
      const check=checkbox(box?'I checked Box '+capture.packageSequenceNumber+'’s actual weight, size, service, extras and final USD price. This price is for this box alone.':count>1?'I checked that this final USD total includes all '+count+' boxes, the correct service, fees and extras.':'I checked this exact package, service, final USD total, fees and extras against the carrier page.');
      const basisLabel=node('label','Price shown by the carrier'),basis=document.createElement('select');basis.append(new Option('Choose account or retail price',''),new Option('Business / account price','account'),new Option('Retail / public price','retail'));basisLabel.append(basis);if(recovery){basis.value=capture.acceptedPricingBasis;basis.disabled=true;}
      const button=node('button',box?'Save Box '+capture.packageSequenceNumber+' price':recovery?'Recover reviewed quote':'Add this price to carrier list','primary-button');button.type='button';button.disabled=true;const ready=()=>button.disabled=!check.input.checked||!basis.value;check.input.addEventListener('change',ready);basis.addEventListener('change',ready);
      button.addEventListener('click',()=>{if(check.input.checked&&basis.value)acceptReview({captureId:capture.id,candidateIndex,snapshotId:capture.snapshotId,confirmed:true,confirmedAllBoxes:!box&&count>1,pricingBasis:basis.value,...(box?{packageSequenceNumber:capture.packageSequenceNumber}:{})},capture.id,button,ready,box);});card.append(basisLabel,check.label,button);section.append(card);
    }list.append(section);
  }
}
document.addEventListener('shipsimple:helper-open',()=>{if(!$('helper-prepare'))initialize();clearInterval(poll);refreshCaptures(false);refreshBoxImports();poll=setInterval(()=>{if(!$('browser-helper-dialog')?.open){clearInterval(poll);return;}if(!busy)refreshCaptures(false);refreshBoxImports();},3000);});
document.addEventListener('shipsimple:invalidate',()=>{if(preparedFingerprint&&getPackageSnapshot().fingerprint!==preparedFingerprint)clearReview('The shipment changed. Prepare it again and request fresh carrier prices.');});
document.addEventListener('shipsimple:state',()=>{if(!getContext().state?.shipping?.hold)boxImportsHeld=false;updateBoxImportButtons();});
$('confirm-reset')?.addEventListener('click',resetBoxImport);
/** Prepare the same reviewed-helper snapshot without opening its manual dialog. */
export async function prepareEnterOnceShipment(){
  if(busy)throw Error('Finish the current helper action, then try again.');
  if(!$('helper-prepare'))initialize();
  busy=true;$('helper-prepare').disabled=true;
  try{
    await checkBoxImportAccess();
    clearReview();
    const current=getPackageSnapshot();
    if(!current.ready)throw Error('Finish the highlighted shipment details before getting carrier quotes.');
    const prepared=await api('/api/helper/package',{shipment:current.shipment,reset:true});
    if(getPackageSnapshot().fingerprint!==current.fingerprint||!getPackageSnapshot().ready)throw Error('The shipment changed. Check it and get quotes again.');
    packageRecord=prepared;preparedFingerprint=current.fingerprint;listSignature='';showPackage(prepared);
    status('This shipment is ready for enter-once quotes. Any separate-box prices still need review here.');
    return prepared;
  }finally{busy=false;$('helper-prepare').disabled=false;}
}
if($('weightLb'))import('./box-sync.mjs').then(module=>{module.initDhlAutoSync();return import('./quote-entry.mjs');}).then(module=>module.initQuoteEntry()).catch(()=>{});
