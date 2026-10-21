const status=document.getElementById('status'),prepared=document.getElementById('prepared');
const targetField=document.getElementById('target-field'),targetSelect=document.getElementById('target'),targetHelp=document.getElementById('target-help');
const fill=document.getElementById('fill'),read=document.getElementById('read'),refresh=document.getElementById('refresh');
const carrierNames={dhl:'DHL Express',fedex:'FedEx',ups:'UPS',usps:'USPS'};
let snapshot=null,busy=false;

function selectedTarget(){return snapshot?.targets[Number(targetSelect.value)||0]||null;}
function sameTarget(left,right){return !!left&&!!right&&left.scope===right.scope&&(left.scope==='shipment'||left.packageSequenceNumber===right.packageSequenceNumber);}
function updateControls(){
  const target=selectedTarget(),count=snapshot?.packageCount||1,multiple=count>1;
  fill.disabled=busy||!target;read.disabled=busy||!target||!sameTarget(target,snapshot?.activeTarget);refresh.disabled=busy;targetSelect.disabled=busy;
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
  busy=true;snapshot=null;prepared.hidden=true;targetField.hidden=true;updateControls();status.textContent='Checking your prepared shipment…';
  try{
    const result=await chrome.runtime.sendMessage({action:'status'});
    if(!result?.ok||!validStatus(result.status)){status.textContent=result?.message||'Prepare your shipment in ShipSimple, then check again.';return;}
    snapshot=result.status;targetSelect.replaceChildren();
    snapshot.targets.forEach((target,index)=>{const option=document.createElement('option');option.value=String(index);option.textContent=target.scope==='shipment'?(snapshot.packageCount>1?`All ${snapshot.packageCount} boxes together`:'This package'):`Box ${target.packageSequenceNumber} of ${snapshot.packageCount} (quote separately)`;targetSelect.append(option);});
    const activeIndex=snapshot.targets.findIndex(target=>sameTarget(target,snapshot.activeTarget));
    const allIndex=snapshot.targets.findIndex(target=>target.scope==='shipment');targetSelect.value=String(activeIndex>=0?activeIndex:Math.max(0,allIndex));
    prepared.textContent=`${carrierNames[snapshot.carrier]||'Carrier'} · ${snapshot.packageCount} ${snapshot.packageCount===1?'box':'boxes'} prepared`;
    prepared.hidden=false;targetField.hidden=snapshot.packageCount===1;
    status.textContent=activeIndex>=0?'Details were filled in this tab. Check them, get a fresh carrier quote, then read its visible prices.':snapshot.packageCount>1?'Choose what this carrier form covers, then fill the details.':'Ready. Fill the package details, then get a quote on the carrier site.';
  }catch{status.textContent=connectionMessage();}
  finally{busy=false;updateControls();}
}
async function runAction(action){
  const target=selectedTarget();if(busy||!target)return;
  if(action==='read'&&!sameTarget(target,snapshot.activeTarget))return;
  if(action==='fill')snapshot.activeTarget=null;
  busy=true;updateControls();status.textContent=action==='fill'?'Filling supported quote fields…':'Reading clearly identified visible USD prices…';
  try{
    const message={action,scope:target.scope};if(target.scope==='box')message.packageSequenceNumber=target.packageSequenceNumber;
    const result=await chrome.runtime.sendMessage(message);
    if(action==='fill'&&result?.ok)snapshot.activeTarget={...target};
    status.textContent=result?.message||'The helper could not confirm the action. Check the carrier page and try again.';
  }catch{status.textContent=connectionMessage();}
  finally{busy=false;updateControls();status.scrollIntoView({block:'nearest'});}
}
targetSelect.addEventListener('change',()=>{updateControls();status.textContent=sameTarget(selectedTarget(),snapshot?.activeTarget)?'Details were filled for this selection. Check them and get a fresh quote before reading its prices.':'Fill this selection before reading its prices. Check the details and use the carrier’s button to get a quote.';});
fill.addEventListener('click',()=>runAction('fill'));read.addEventListener('click',()=>runAction('read'));refresh.addEventListener('click',loadStatus);
await loadStatus();
