import {quoteEntryOrigins} from './quote-entry-protocol.mjs';
const status=document.getElementById('status'),prepared=document.getElementById('prepared');
const enterOnceEnable=document.getElementById('enter-once-enable'),enterOnceStatus=document.getElementById('enter-once-status'),enterOnceCarrier=document.getElementById('enter-once-carrier');
const selectedOrigins=()=>quoteEntryOrigins(enterOnceCarrier.value==='all'?undefined:enterOnceCarrier.value);
function showEnterOnceAccess(ready){const label=enterOnceCarrier.selectedOptions[0].textContent;enterOnceEnable.hidden=ready;enterOnceStatus.textContent=ready?'Ready for '+label+'. Return to ShipSimple and enter the shipment. Prices load automatically. Keep one quote tab per selected carrier.':'Enter-once quotes are off for '+label+'. Use Enable above to allow access to the selected carrier websites. The existing manual helper still works.';}
enterOnceCarrier.addEventListener('change',async()=>{const selected=enterOnceCarrier.value;try{const ready=await chrome.permissions.contains({origins:selectedOrigins()});if(enterOnceCarrier.value===selected)showEnterOnceAccess(ready);}catch{if(enterOnceCarrier.value===selected)showEnterOnceAccess(false);}});
enterOnceEnable.addEventListener('click',()=>{
  // permissions.request must run directly from this user click, before an await.
  enterOnceEnable.disabled=true;enterOnceCarrier.disabled=true;enterOnceStatus.textContent='Choose Allow in the browser website-access prompt, or Cancel to keep manual quoting.';
  try{Promise.resolve(chrome.permissions.request({origins:selectedOrigins()})).then(showEnterOnceAccess,()=>{enterOnceStatus.textContent='Website access was not enabled. You can keep using manual carrier quotes.';}).finally(()=>{enterOnceEnable.disabled=false;enterOnceCarrier.disabled=false;});}catch{enterOnceEnable.disabled=false;enterOnceCarrier.disabled=false;enterOnceStatus.textContent='Reload the updated ShipSimple helper, then try again.';}
});
const initialEnterOnceCarrier=enterOnceCarrier.value;
try{const ready=await chrome.permissions.contains({origins:selectedOrigins()});if(enterOnceCarrier.value===initialEnterOnceCarrier)showEnterOnceAccess(ready);}catch{if(enterOnceCarrier.value===initialEnterOnceCarrier)showEnterOnceAccess(false);}
const targetField=document.getElementById('target-field'),targetSelect=document.getElementById('target'),targetHelp=document.getElementById('target-help');
const fill=document.getElementById('fill'),read=document.getElementById('read'),refresh=document.getElementById('refresh');
const quoteMode=document.getElementById('mode-quote'),websiteMode=document.getElementById('mode-website'),steps=document.getElementById('steps'),printGuide=document.getElementById('print-guide'),printHelp=document.getElementById('print-help');
const carrierNames={dhl:'DHL Express',fedex:'FedEx',ups:'UPS',usps:'USPS'};
const packageImport=document.getElementById('package-import'),readPackage=document.getElementById('read-package'),packageImportStatus=document.getElementById('package-import-status');
const autoFill=document.getElementById('auto-fill'),autoPrices=document.getElementById('auto-prices'),autoFillStatus=document.getElementById('auto-fill-status');
let snapshot=null,busy=false,mode='quote',generation=0,canImportPackages=false,canManualPackages=false,autoCarrierName='DHL',autoEnabled=false;

function selectedTarget(){return snapshot?.targets[Number(targetSelect.value)||0]||null;}
function sameTarget(left,right){return !!left&&!!right&&left.scope===right.scope&&(left.scope==='shipment'||left.packageSequenceNumber===right.packageSequenceNumber);}
function updateControls(){
  const target=selectedTarget(),count=snapshot?.packageCount||1,multiple=count>1;
  fill.disabled=busy||!target;read.disabled=busy||!target||!sameTarget(target,snapshot?.activeTarget);refresh.disabled=busy;targetSelect.disabled=busy;
  quoteMode.disabled=busy;websiteMode.disabled=busy;
  packageImport.hidden=!canImportPackages||mode!=='quote';readPackage.hidden=!canManualPackages;packageImportStatus.hidden=!canManualPackages;readPackage.disabled=busy||!canImportPackages||autoEnabled;autoFill.disabled=busy||!canImportPackages;autoPrices.disabled=busy||!canImportPackages;
  if(mode==='website'){
    fill.textContent=target?.scope==='box'?`Fill Box ${target.packageSequenceNumber} shipping details`:'Fill paid shipment details';
    read.textContent=target?.scope==='box'?`Read Box ${target.packageSequenceNumber} tracking`:'Read purchased label tracking';
    targetHelp.textContent=target?.scope==='box'?`Work only on Box ${target.packageSequenceNumber} of ${count}. Check its final cost, buy it once on the carrier site, then read its confirmation. Record this box in ShipSimple before starting the next box.`:multiple?`The carrier must have exactly ${count} clearly numbered package rows. Check every box before buying once. If unsupported, enter details and tracking manually in ShipSimple.`:'Check the addresses, package, service, extras and final cost. Buy once on the carrier site, then read its confirmation.';
    return;
  }
  if(!multiple){fill.textContent='Fill package details';read.textContent='Read visible USD prices';targetHelp.textContent='Check every field before requesting a quote. When prices appear, choose Read below.';return;}
  if(target?.scope==='box'){
    fill.textContent=`Fill Box ${target.packageSequenceNumber} details`;
    read.textContent=`Read Box ${target.packageSequenceNumber} USD prices`;
    targetHelp.textContent=`Quote only Box ${target.packageSequenceNumber} on this form. Review its prices in ShipSimple, then repeat for each box using the same carrier service. ShipSimple combines the reviewed box prices.`;
  }else{
    fill.textContent=`Fill all ${count} boxes`;read.textContent='Read all-box USD prices';
    targetHelp.textContent='Use this for a carrier form with a separate package entry for every box. Check every box and the final shipment total before reading prices. For a one-box form, choose a box above.';
  }
}
function connectionMessage(){return 'The helper could not connect. Keep one ShipSimple counter tab open at http://127.0.0.1:4173, prepare your shipment in Browser helper, then try again.';}
function validStatus(value){
  return value&&Number.isInteger(value.packageCount)&&value.packageCount>=1&&value.packageCount<=20&&Array.isArray(value.targets)&&value.targets.length>0&&value.targets.every(target=>target?.scope==='shipment'||target?.scope==='box'&&Number.isInteger(target.packageSequenceNumber)&&target.packageSequenceNumber>=1&&target.packageSequenceNumber<=value.packageCount);
}
async function loadStatus(){
  const requestGeneration=++generation,currentMode=mode;
  busy=true;snapshot=null;prepared.hidden=true;targetField.hidden=true;updateControls();status.textContent='Checking your prepared shipment…';
  try{
    const result=await chrome.runtime.sendMessage({action:currentMode==='website'?'website-status':'status'});
    if(requestGeneration!==generation||currentMode!==mode)return;
    if(!result?.ok||!validStatus(result.status)){status.textContent=result?.message||'Prepare your shipment in ShipSimple, then check again.';return;}
    snapshot=result.status;targetSelect.replaceChildren();
    snapshot.targets.forEach((target,index)=>{const option=document.createElement('option');option.value=String(index);option.textContent=target.scope==='shipment'?(snapshot.packageCount>1?`All ${snapshot.packageCount} boxes together`:'This package'):`Box ${target.packageSequenceNumber} of ${snapshot.packageCount} (${currentMode==='website'?'buy separately':'quote separately'})`;targetSelect.append(option);});
    const activeIndex=snapshot.targets.findIndex(target=>sameTarget(target,snapshot.activeTarget));
    const allIndex=snapshot.targets.findIndex(target=>target.scope==='shipment');targetSelect.value=String(activeIndex>=0?activeIndex:Math.max(0,allIndex));
    prepared.textContent=`${carrierNames[snapshot.carrier]||'Carrier'} · ${snapshot.packageCount} ${snapshot.packageCount===1?'box':'boxes'} ${currentMode==='website'?'· Customer payment recorded':'prepared'}`;
    prepared.hidden=false;targetField.hidden=snapshot.packageCount===1;
    status.textContent=currentMode==='website'?(activeIndex>=0?'This tab is paired with the paid shipment. After you buy once, use Read tracking on the carrier confirmation page.':'Customer payment is recorded. Fill/check the shipment details before using the carrier’s purchase button. Already purchased boxes are excluded.'):activeIndex>=0?'Details were filled in this tab. Check them, get a fresh carrier quote, then read its visible prices.':snapshot.packageCount>1?'Choose what this carrier form covers, then fill the details.':'Ready. Fill the package details, then get a quote on the carrier site.';
  }catch{if(requestGeneration===generation)status.textContent=connectionMessage();}
  finally{if(requestGeneration===generation){busy=false;updateControls();}}
}
async function runAction(action){
  const target=selectedTarget();if(busy||!target)return;
  if(action==='read'&&!sameTarget(target,snapshot.activeTarget))return;
  if(action==='fill')snapshot.activeTarget=null;
  busy=true;updateControls();status.textContent=action==='fill'?(mode==='website'?'Filling supported shipping fields. Nothing will be submitted…':'Filling supported quote fields…'):(mode==='website'?'Reading labeled tracking numbers from the visible purchase confirmation…':'Reading clearly identified visible USD prices…');
  try{
    const message={action:mode==='website'?'website-'+action:action,scope:target.scope};if(target.scope==='box')message.packageSequenceNumber=target.packageSequenceNumber;
    const result=await chrome.runtime.sendMessage(message);
    if(action==='fill'&&result?.ok)snapshot.activeTarget={...target};
    status.textContent=result?.message||'The helper could not confirm the action. Check the carrier page and try again.';
  }catch{status.textContent=connectionMessage();}
  finally{busy=false;updateControls();status.scrollIntoView({block:'nearest'});}
}
targetSelect.addEventListener('change',()=>{updateControls();status.textContent=mode==='website'?(sameTarget(selectedTarget(),snapshot?.activeTarget)?'After you buy once on the carrier site, read this selection’s tracking from its confirmation page.':'Fill this selected box first. Check the details, buy it once on the carrier site, then return to ShipSimple to record it.'):sameTarget(selectedTarget(),snapshot?.activeTarget)?'Details were filled for this selection. Check them and get a fresh quote before reading its prices.':'Fill this selection before reading its prices. Check the details and use the carrier’s button to get a quote.';});
fill.addEventListener('click',()=>runAction('fill'));read.addEventListener('click',()=>runAction('read'));refresh.addEventListener('click',loadStatus);
async function setMode(next){if(busy||next===mode)return;mode=next;quoteMode.setAttribute('aria-pressed',String(mode==='quote'));websiteMode.setAttribute('aria-pressed',String(mode==='website'));printGuide.hidden=mode!=='website';printHelp.hidden=true;printGuide.setAttribute('aria-expanded','false');refresh.textContent=mode==='website'?'Check paid shipment again':'Check prepared shipment again';document.querySelector('label[for="target"]').textContent=mode==='website'?'Which box are you buying?':'What does this quote cover?';steps.replaceChildren();for(const text of mode==='website'?['Confirm customer payment and open Buy & print in ShipSimple.','Fill/check the selected carrier’s shipping details. You buy once using its own button.','Read tracking from its confirmation, review it in ShipSimple, then print/check each label.']:['Prepare your shipment in ShipSimple.','Open a carrier’s quote page and sign in.','Fill the details, check them, then use the carrier’s button to get a quote.']){const li=document.createElement('li');li.textContent=text;steps.append(li);}await loadStatus();}
quoteMode.addEventListener('click',()=>setMode('quote'));websiteMode.addEventListener('click',()=>setMode('website'));printGuide.addEventListener('click',()=>{printHelp.hidden=!printHelp.hidden;printGuide.setAttribute('aria-expanded',String(!printHelp.hidden));if(!printHelp.hidden)printHelp.scrollIntoView({block:'nearest'});});
readPackage.addEventListener('click',async()=>{
  if(busy||!canImportPackages)return;busy=true;updateControls();packageImportStatus.textContent='Reading the visible DHL package weights and sizes…';
  try{const result=await chrome.runtime.sendMessage({action:'read-package'});packageImportStatus.textContent=result?.message||'The box details could not be copied. Check that every package has its weight, size and units visible.';}catch{packageImportStatus.textContent='Keep one local ShipSimple tab open in this browser, then try copying the boxes again.';}finally{busy=false;updateControls();packageImportStatus.scrollIntoView({block:'nearest'});}
});
function showAutoStatus(value,message){
  autoEnabled=value?.enabled===true;autoFill.checked=autoEnabled;autoPrices.checked=autoEnabled&&value?.includeRates===true;
  const connected=Array.isArray(value?.connectedCarriers)?[...new Set(value.connectedCarriers)].filter(carrier=>Object.hasOwn(carrierNames,carrier)):[];
  document.getElementById('auto-connected').textContent=connected.length?'Connected for prices: '+connected.map(carrier=>carrierNames[carrier]).join(', ')+' ('+connected.length+' of 4).':'No carrier price connections yet.';
  autoFillStatus.textContent=message||(autoEnabled?(value?.includeRates?'Automatic '+autoCarrierName+' price comparison is ON. Other connected carrier tabs keep working. ShipSimple shows prices only when the route, shipping day and every box match.':'Automatic box copying is ON for this '+autoCarrierName+' tab. Changed complete box measurements appear in ShipSimple automatically.')+' This tab stops after 10 minutes, if it reloads, or when you start another customer.':value?.otherTabActive?'Another '+autoCarrierName+' tab is already connected. Turn it off there first. Other carrier tabs can stay connected.':'This '+autoCarrierName+' tab is OFF. Turn on price comparison to add it beside the other carriers in ShipSimple.');
}
async function setAutomatic(wanted,includeRates){if(busy)return;busy=true;updateControls();autoFillStatus.textContent=wanted?'Connecting this '+autoCarrierName+' tab…':'Stopping this carrier connection…';try{const result=await chrome.runtime.sendMessage({action:wanted?'auto-start':'auto-stop',...(wanted&&includeRates?{includeRates:true}:{})});if(!result?.ok){let confirmed;try{confirmed=await chrome.runtime.sendMessage({action:'auto-status'});}catch{}showAutoStatus(confirmed?.autoStatus||{enabled:false},result?.message||'Automatic copying could not be confirmed. Check ShipSimple and try again.');return;}showAutoStatus(result.autoStatus,result.message);}catch{showAutoStatus({enabled:false},'Keep the same ShipSimple counter tab open, then connect this carrier again.');}finally{busy=false;updateControls();}}
autoFill.addEventListener('change',()=>setAutomatic(autoFill.checked,autoPrices.checked));
autoPrices.addEventListener('change',()=>setAutomatic(autoEnabled||autoPrices.checked,autoPrices.checked));
try{const result=await chrome.runtime.sendMessage({action:'package-status'}),info=result?.packageStatus;canManualPackages=result?.ok===true&&info?.carrier==='dhl'&&info.canImport===true;canImportPackages=result?.ok===true&&(info?.canAuto===true||canManualPackages);autoCarrierName=carrierNames[info?.carrier]||'Carrier';if(canImportPackages){document.getElementById('package-import-heading').textContent='Connect '+autoCarrierName+' to ShipSimple';document.getElementById('package-import-intro').textContent='Enter the same shipment and every box on this '+autoCarrierName+' quote page.';document.getElementById('auto-fill-label').textContent='Connect this '+autoCarrierName+' tab';document.getElementById('auto-prices-label').textContent='Compare '+autoCarrierName+' prices with our 20% markup';if(info.carrier!=='dhl')document.getElementById('auto-price-help').textContent='Keep every box, route, shipping day, declared value, options and final USD prices visible. ShipSimple checks they match your shipment. Unsupported or incomplete pages wait. You still choose the service in ShipSimple.';if(info.carrier==='ups'||info.carrier==='usps')document.getElementById('auto-price-help').textContent+=' This carrier\'s signed-in quote screen still needs a store check. If copying waits, enter the checked final price manually.';}}catch{canImportPackages=false;}
if(canImportPackages)try{const result=await chrome.runtime.sendMessage({action:'auto-status'});showAutoStatus(result?.autoStatus,result?.ok===false?result.message:undefined);}catch{showAutoStatus({enabled:false});}
await loadStatus();
