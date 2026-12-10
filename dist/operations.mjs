import {recordScope} from './record-scope-copy.mjs';
import {parseScaleReading} from './scale-reading-core.mjs';
import {packageCount,packageField} from './packages-ui.mjs';
import {RECEIPT_PAPER_OPTIONS,savedReceiptPaper,saveReceiptPaper,prepareReceiptPaper,clearReceiptPaper} from './receipt-paper.mjs';
import {createReceiptLogo,waitForReceiptLogo} from './receipt-branding-ui.mjs';
import {privateViewIdentity,privateViewAllowed} from './private-view-scope.mjs';
import {api,getContext,openManager} from './connected.mjs';
import {announce} from './app.mjs';
import {formatMoney,parseMoneyToCents} from './quote-core.mjs';
import {icon} from './counter-icons.mjs';

const CARRIERS={dhl:'DHL Express',fedex:'FedEx',ups:'UPS',usps:'USPS'};
const STATUS={needs_packing:'Needs packing',ready:'Ready for a price',paid:'Payment noted by staff',labeled:'Labels ready',handed_over:'Handed to carrier · staff recorded',cancelled:'Cancelled'};
const PREPAID_STATUS={labeled:'Waiting for carrier pickup',handed_over:'Carrier handoff recorded',cancelled:'Drop-off cancelled'};
const boxCountLabel=count=>count===1?'1 box':`${count} boxes`;
const $=id=>document.getElementById(id);
let dialog,body,message,staffName='',summary={staff:[]},activeIntake=null,activeRevision=0,busy=false,currentView='today',initialized=false,viewGeneration=0,recordForView=null,previousManager=false;
let intakeSession=null,suspendedTask=null,suspending=false,leavePanel=null,pendingLeave=null,lastIntakeField=null;
const node=(tag,text,css)=>{const element=document.createElement(tag);if(text!==undefined)element.textContent=text;if(css)element.className=css;return element;};
function button(label,action,css='secondary-button'){const result=node('button',label,css);result.type='button';result.addEventListener('click',action);return result;}
function field(label,name,{type='text',value='',required=false,max=100,options,placeholder}={}){const wrapper=node('label',label),input=node(options?'select':'input');input.name=name;input.id=`ops-${name}`;if(options)for(const [value,text]of options)input.append(new Option(text,value));else{input.type=type;input.maxLength=max;if(placeholder)input.placeholder=placeholder;}input.value=value??'';input.required=required;wrapper.append(input);return {wrapper,input};}
function check(label,name,checked=false){const wrapper=node('label',undefined,'ops-check'),input=node('input');input.type='checkbox';input.name=name;input.id=`ops-${name}`;input.checked=checked;wrapper.append(input,node('span',label));return {wrapper,input};}
function formError(form,error){let existing=form.querySelector('.ops-form-error');if(existing)existing.textContent=error?.message||String(error);else{existing=node('p',error?.message||String(error),'field-error ops-form-error');existing.setAttribute('role','alert');form.append(existing);}existing.scrollIntoView({block:'nearest'});}
function clearError(form){form.querySelector('.ops-form-error')?.remove();}
function formValues(form){const data=Object.fromEntries(new FormData(form));return data;}
function signedStaffName(){const current=getContext().state?.staff?.current;return current?.id&&current.name&&(!Number.isFinite(current.expiresAt)||current.expiresAt>Date.now())?String(current.name).trim().slice(0,40):'';}
function refreshStaffIdentity(){
  const input=$('ops-staff');if(!input)return;
  const name=signedStaffName(),prior=input.dataset.signedStaffName,identity=input.closest('.ops-identity');
  if(name){input.value=name;input.dataset.signedStaffName=name;}else if(prior){input.value='';staffName='';delete input.dataset.signedStaffName;}
  input.readOnly=!!name;input.tabIndex=name?-1:0;
  input.closest('label').hidden=!!name;
  identity.querySelector('small').hidden=!!name;
  const chip=identity.querySelector('.ops-staff-chip');chip.hidden=!name;chip.querySelector('strong').textContent=name;
  identity.dataset.staffMode=name?'signed':'manual';
}
function staff(){const signed=signedStaffName();if(signed)return signed;const value=$('ops-staff')?.value.trim()||staffName;if(!value){$('ops-staff')?.focus();throw new Error('First, enter your initials or name at the top. Then try Save again.');}staffName=value;return value;}
function usesEmployeePins(){const value=getContext().state?.staff;return value?.identityRequired===true||value?.enabled===true||!!signedStaffName();}
function intakeDraftRecord(record){if(!record)return null;const keys=['id','type','customerName','customerPhone','packageCount','carrier','ticketNumber','contents','packedBy','needBy','protectionNotes','signatureNotes','addressApproved','packingApproved','trackingNumbers','note'];return Object.fromEntries(keys.filter(key=>Object.hasOwn(record,key)).map(key=>[key,structuredClone(record[key])]));}
function intakeValues(form){return [...form.querySelectorAll('input[name],select[name],textarea[id]')].map(input=>({id:input.id,value:input.value,checked:input.type==='checkbox'?input.checked:undefined}));}
function intakeDirty(){return currentView==='intake'&&intakeSession?.form?.isConnected&&JSON.stringify(intakeValues(intakeSession.form))!==intakeSession.original;}
function leaveIntake(action){if(busy)return;if(!intakeDirty()){action();return;}pendingLeave=action;intakeSession.form.inert=true;leavePanel.hidden=false;leavePanel.scrollIntoView({block:'nearest'});$('ops-keep-intake').focus();}
function suspendTask(){if(!dialog?.open||busy)return;const draft=currentView==='intake'&&intakeSession?.form?.isConnected?{type:intakeSession.type,record:intakeSession.record,requestKey:intakeSession.requestKey,values:intakeValues(intakeSession.form),details:[...intakeSession.form.querySelectorAll('details')].map((part,index)=>({index,open:part.open})),focus:lastIntakeField?.id||''}:null;if(!draft&&!['today','find','record'].includes(currentView))return;suspendedTask={view:currentView,draft,recordId:recordForView?.id||null};suspending=true;dialog.close();}
async function resumeTask(){if(!suspendedTask||busy||dialog?.open||!signedStaffName()||getContext().state?.staff?.signInRequired)return;const saved=suspendedTask;suspendedTask=null;if(saved.draft){openIntake({type:saved.draft.type,record:saved.draft.record,draft:saved.draft});message.textContent='Your unfinished details are kept. Check the boxes, then save when ready.';}else if(saved.view==='record'&&saved.recordId)await openRecord(saved.recordId);else if(saved.view==='find')await openFind();else await openToday();}
function manager(){const value=getContext().state?.manager;return value?.unlocked===true&&Number.isFinite(value.expiresAt)&&value.expiresAt>Date.now();}
function today(){const zone=getContext().state?.settings.origin?.timeZone||'America/Los_Angeles',parts=new Intl.DateTimeFormat('en-US',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()),get=key=>parts.find(p=>p.type===key).value;return `${get('year')}-${get('month')}-${get('day')}`;}
function time(value){return new Date(value).toLocaleString();}
function show(title){viewGeneration++;recordForView=null;refreshStaffIdentity();dialog.dataset.opsView=currentView;$('operations-title').textContent=title;message.textContent='';if(!dialog.open)dialog.showModal();}
async function run(form,action){if(busy)return;busy=true;dialog.setAttribute('aria-busy','true');clearError(form);const buttons=new Map([...dialog.querySelectorAll('button')].map(button=>[button,button.disabled]));for(const button of buttons.keys())button.disabled=true;try{await action();}catch(error){formError(form,error);}finally{busy=false;dialog.removeAttribute('aria-busy');for(const [button,disabled]of buttons)if(button.isConnected)button.disabled=disabled;}}
async function loadSummary(){summary=await api('/api/operations',undefined,'GET');const list=$('ops-staff-options');list.replaceChildren();for(const person of summary.staff)list.append(new Option(person.name,person.name));return summary;}
function updateActive(){activeRevision++;const banner=$('ops-active-intake');if(!banner)return;banner.replaceChildren();banner.hidden=!activeIntake;if(activeIntake){banner.append(node('span',`Shipping for: ${activeIntake.customerName} · ${activeIntake.packageCount} box${activeIntake.packageCount===1?'':'es'}`),button('View customer',()=>openRecord(activeIntake.id),'text-button'),button('Stop using this customer',()=>{activeIntake=null;updateActive();announce('Customer unselected. Their saved package record is still in Today’s packages.');},'text-button'));}}
export function getActiveIntakeId(){return activeIntake?.id||null;}
export function initOperations(){
  if(initialized||!getContext().state)return;initialized=true;
  dialog=node('dialog',undefined,'ops-dialog');dialog.id='operations-dialog';dialog.setAttribute('aria-labelledby','operations-title');
  const header=node('div',undefined,'dialog-heading'),titles=node('div');titles.append(node('p','SAVED STORE RECORDS','eyebrow'));const title=node('h2','Today’s packages');title.id='operations-title';titles.append(title);header.append(titles,button('Close',()=>leaveIntake(()=>dialog.close()),'secondary-button ops-close'));header.lastChild.setAttribute('aria-label','Close counter work');const employeeActions=node('div',undefined,'ops-employee-actions');for(const [label,target,id]of [['Switch employee','staff-switch','ops-switch-employee'],['Lock','staff-lock','ops-lock']]){const control=button(label,()=>{if(!busy)$(target)?.click();});control.id=id;employeeActions.append(control);}header.insertBefore(employeeActions,header.lastChild);dialog.append(header);
  const identity=node('div',undefined,'ops-identity'),staffField=field('Your initials or name','staff',{value:staffName,max:40,placeholder:'e.g. MW'});staffField.input.setAttribute('list','ops-staff-options');staffField.input.autocomplete='off';staffField.input.addEventListener('input',()=>staffName=staffField.input.value.trim());const list=node('datalist');list.id='ops-staff-options';
  const chip=node('div',undefined,'ops-staff-chip');chip.hidden=true;chip.append(icon('customers',18),node('span','Handled by'),node('strong'));
  identity.append(chip,staffField.wrapper,list,node('small','Enter this once so we know who received or handed over the packages.'));dialog.append(identity);
  message=node('p',undefined,'ops-message');message.setAttribute('role','status');body=node('div',undefined,'ops-body');dialog.append(message,body);dialog.addEventListener('close',()=>{viewGeneration++;recordForView=null;intakeSession=null;lastIntakeField=null;pendingLeave=null;leavePanel.hidden=true;body.replaceChildren();if(suspending)suspending=false;else suspendedTask=null;});document.body.append(dialog);
  leavePanel=node('section',undefined,'ops-leave');leavePanel.id='ops-intake-leave';leavePanel.hidden=true;leavePanel.setAttribute('aria-labelledby','ops-intake-leave-title');const leaveTitle=node('h3','Keep these unfinished details?');leaveTitle.id='ops-intake-leave-title';const keep=button('Keep entering details',()=>{leavePanel.hidden=true;pendingLeave=null;if(intakeSession?.form)intakeSession.form.inert=false;lastIntakeField?.focus();},'primary-button'),discard=button('Leave without saving',()=>{const action=pendingLeave;pendingLeave=null;leavePanel.hidden=true;if(intakeSession?.form)intakeSession.form.inert=false;intakeSession=null;action?.();});keep.id='ops-keep-intake';discard.id='ops-discard-intake';leavePanel.append(leaveTitle,node('p','These changes have not been saved. Keep working, or leave without saving them.'),keep,discard);dialog.append(leavePanel);dialog.addEventListener('cancel',event=>{event.preventDefault();leaveIntake(()=>dialog.close());});body.addEventListener('focusin',event=>{if(currentView==='intake'&&event.target.matches('input,select,textarea'))lastIntakeField=event.target;});document.addEventListener('shipsimple:suspend-task',event=>{if(event.detail?.dialogId==='operations-dialog')suspendTask();});document.addEventListener('shipsimple:resume-task',event=>{if(event.detail?.dialogId==='operations-dialog')resumeTask().catch(error=>{message.textContent=error.message;});});
  refreshStaffIdentity();for(const event of ['shipsimple:state','shipsimple:staff'])document.addEventListener(event,refreshStaffIdentity);
  const banner=node('div',undefined,'ops-active-intake');banner.id='ops-active-intake';banner.hidden=true;document.querySelector('#package-form')?.before(banner);
  $('confirm-reset')?.addEventListener('click',()=>{activeIntake=null;updateActive();});
  document.addEventListener('shipsimple:operations-open',event=>{event.detail?.view==='find'?openFind():openToday();});
  document.addEventListener('shipsimple:intake-open',event=>openIntake(event.detail||{}));
  previousManager=manager();
  const managerChanged=()=>{const unlocked=manager();if(previousManager&&!unlocked){viewGeneration++;document.querySelectorAll('[data-ops-manager]').forEach(element=>element.remove());if(dialog.open&&currentView==='settings')renderSettings();else if(dialog.open&&currentView==='record'){if(recordForView)renderRecord(recordForView);else body.replaceChildren(node('p','Manager access ended. Open the record again to continue.'),button('Back to today',openToday,'text-button'));}}previousManager=unlocked;};
  document.addEventListener('shipsimple:manager',managerChanged);document.addEventListener('shipsimple:state',managerChanged);setInterval(managerChanged,500);
  document.addEventListener('shipsimple:job-saved',async event=>{const jobId=event.detail?.jobId||event.detail?.job?.id;if(!activeIntake||!jobId)return;const intakeId=activeIntake.id,revision=activeRevision;try{const result=await api(`/api/operations/intakes/${intakeId}/link`,{shipmentId:jobId,staff:staff()});if(activeIntake?.id===intakeId&&activeRevision===revision){activeIntake=result.record;updateActive();}announce('Saved shipment connected to this package record and receipt reference.');}catch(error){announce(`Shipment saved. Intake link needs attention: ${error.message}`);}});
  // A PIN screen has no counter access. The records view also loads its own
  // current summary when opened after sign-in.
  if(privateViewAllowed(getContext().state,{capability:'counter'}))loadSummary().catch(()=>{});
}
function ensure(){if(!initialized)initOperations();if(!initialized){announce('Counter records are available in the local Windows app.');return false;}return true;}
export async function openToday(){if(!ensure())return;currentView='today';show('Today’s packages');renderList(false);}
export async function openFind(){if(!ensure())return;currentView='find';show('Find a shipment');renderList(true);}
async function renderList(find=false){
  body.replaceChildren();
  const actions=node('div',undefined,'ops-list-actions'),history=button('Saved labels & receipts',()=>{dialog.close();$('shipment-history')?.click();},'secondary-button');
  if(find){
    body.append(node('p','Find a package by name, tracking number or receipt reference.','ops-list-intro'));
    actions.append(button('Back to today',openToday,'text-button'),history);
  }else{
    const start=node('div',undefined,'ops-start-tasks');
    for(const [label,description,symbol,action]of [
      ['Add customer','Start a new shipment at the counter.','sender',()=>openIntake()],
      ['Receive prepaid package','Check in boxes that already have a shipping label.','parcel',()=>openIntake({type:'dropoff'})]
    ]){
      const task=button('',action,'secondary-button ops-start-task'),copy=node('span',undefined,'ops-start-copy');
      task.setAttribute('aria-label',label);copy.append(node('strong',label),node('small',description));
      task.append(icon(symbol,26),copy,icon('next',19));start.append(task);
    }
    body.append(start);actions.append(history);
  }
  body.append(actions);
  const filters=node('form',undefined,'ops-filter ops-list-filter'),date=field('Date','date',{type:'date',value:today()}),carrier=field('Carrier','carrier',{options:[['','All carriers'],...Object.entries(CARRIERS)]}),query=field('Name, phone, tracking or receipt reference','query',{max:120,placeholder:'Type a name or scan a barcode'}),closed=check('Include closed records for this date','includeClosed');
  if(!find)filters.append(date.wrapper,carrier.wrapper,closed.wrapper);else filters.append(query.wrapper);const search=node('button',find?'Find records':'Refresh list','secondary-button');search.type='submit';filters.append(search);body.append(filters);
  let listSequence=0;const generation=viewGeneration;const result=node('div',undefined,'ops-records');result.id='ops-records';body.append(result);if(!find)body.append(node('p','Packages from earlier days stay here until you record a handoff or cancel the record.','field-hint'));
  const settings=node('details',undefined,'ops-more'),toolsSummary=node('summary','More tools');settings.append(toolsSummary,button('Claims & follow-ups',()=>renderClaims(),'text-button'),button(usesEmployeePins()?'Packing stock':'Packing stock & staff names',()=>renderSettings(),'text-button'),button('Enter a scale reading',()=>renderScale(),'text-button'));body.append(settings);
  async function refresh(){const sequence=++listSequence;result.replaceChildren(node('p','Loading saved packages…'));try{await loadSummary();const data=await api('/api/operations/search',{date:find?'':date.input.value,carrier:find?'':carrier.input.value,query:find?query.input.value:'',includeClosed:find?true:closed.input.checked});if(generation!==viewGeneration||sequence!==listSequence||!dialog.open)return;result.replaceChildren();if(!data.records.length)result.append(node('p',find?'No matching package records.':'No package records match these filters.','ops-empty'));for(const record of data.records)result.append(recordCard(record));if(data.total>data.records.length)result.append(node('p',`Showing ${data.records.length} of ${data.total}. Search a name, tracking number or ticket to narrow results.`));message.textContent=`${summary.openCount} open package${summary.openCount===1?'':'s'}${summary.openClaims?' · '+summary.openClaims+' to follow up':''}`;}catch(error){if(generation===viewGeneration&&sequence===listSequence&&dialog.open)result.replaceChildren(node('p',error.message,'field-error'));}}
  filters.addEventListener('submit',event=>{event.preventDefault();refresh();});if(!find)await refresh();else query.input.focus();
}
function packageTitle(record){
  if(record.customerName)return record.customerName;
  if(record.type==='dropoff')return (CARRIERS[record.carrier]||'Prepaid')+' drop-off';
  return 'Customer package';
}
function statusBadge(record){
  const prepaid=record.type==='dropoff'?PREPAID_STATUS[record.status]:null;
  const badge=node('span',prepaid||STATUS[record.status]||'Package saved','ops-status-badge');
  badge.dataset.status=record.status;return badge;
}
function recordCard(record){
  const card=node('article',undefined,'ops-record'),info=node('div',undefined,'ops-card-info'),top=node('div',undefined,'ops-card-top');
  top.append(node('strong',packageTitle(record)),statusBadge(record));
  info.append(top,node('span',`${boxCountLabel(record.packageCount)} · ${CARRIERS[record.carrier]||'Carrier to choose'}`),node('small',`${time(record.createdAt)}${record.ticketNumber?' · Reference '+record.ticketNumber:''}`));
  if(record.claims.some(c=>c.status!=='resolved'))info.append(node('small','Problem or claim needs follow-up','ops-attention'));
  card.append(icon('parcel',23),info,button('View package',()=>openRecord(record.id)));return card;
}
export function openIntake({type='shipment',record=null,draft=null}={}){
  if(!ensure())return;currentView='intake';show(record?'Edit customer package':type==='dropoff'?'Receive prepaid package':'Add customer');body.replaceChildren(node('p',type==='dropoff'?'Count the boxes. Enter or scan the tracking number from each box’s existing label. Then click Save received packages.':'Enter who brought the packages and how many boxes they have. Then click Save & start shipping to enter the delivery address and get prices.','ops-directions'));
  const form=node('form',undefined,'ops-intake'),source=record||{},requestKey=draft?.requestKey||crypto.randomUUID(),current=getContext().shipment;
  const fields=[field(type==='dropoff'?'Customer name (optional)':'Customer name','customerName',{value:source.customerName,required:type!=='dropoff',max:70}),field('Customer phone (optional)','customerPhone',{type:'tel',value:source.customerPhone,max:25}),field('Number of boxes','packageCount',{type:'number',value:source.packageCount||(type==='dropoff'?1:current?.packages?.length||1),required:true}),field('Shipping company','carrier',{value:source.carrier||'',required:type==='dropoff',options:[['',type==='dropoff'?'Choose from the shipping label':'Choose later'],...Object.entries(CARRIERS)]}),field('Receipt or external reference (optional)','ticketNumber',{value:source.ticketNumber,max:80})];fields[2].input.min='1';fields[2].input.max='20';const grid=node('div',undefined,'ops-grid');grid.append(...(type==='dropoff'?[fields[2],fields[3]]:fields).map(f=>f.wrapper));form.append(grid);
  if(type==='shipment'){const contents=field('What is inside the boxes?','contents',{value:source.contents||current?.contents||'',max:500}),packed=field('Who packs the boxes?','packedBy',{value:source.packedBy||'customer',options:[['customer','Customer already packed them'],['store','Our store will pack them']]}),need=field('Requested delivery date (optional)','needBy',{type:'date',value:source.needBy}),protection=field('Coverage or item value requested (optional)','protectionNotes',{value:source.protectionNotes,max:400}),signature=field('Signature on delivery requested (optional)','signatureNotes',{value:source.signatureNotes,max:400}),address=check('Customer reviewed and approved the delivery address','addressApproved',source.addressApproved),packing=check('Customer approved packing work and charges','packingApproved',source.packingApproved);form.append(contents.wrapper,packed.wrapper);const extra=node('details',undefined,'ops-optional');extra.append(node('summary','Delivery requests (optional)'),need.wrapper,protection.wrapper,signature.wrapper,node('p','These are reminders. Check and select the matching options on the shipping company’s website.','field-hint'));if(source.needBy||source.protectionNotes||source.signatureNotes)extra.open=true;form.append(extra,node('p','Only check these after the customer has agreed. You can leave them blank and return later.','field-hint'),address.wrapper,packing.wrapper);}
  let trackingInput;if(type==='dropoff'){const label=node('label','Tracking numbers (one per line)'),input=node('textarea');input.id='ops-trackingNumbers';input.rows=4;input.value=(source.trackingNumbers||[]).join('\n');input.maxLength=2020;input.required=true;input.placeholder='First box tracking number\nSecond box tracking number';label.append(input);trackingInput=input;form.append(label,node('p','Type or scan one different tracking number for each box. Press Enter to start the next line. The receipt shows the store received the boxes; the carrier must scan them to confirm acceptance.','notice'));}
  const note=field('Note for staff (optional)','note',{value:source.note,max:1000});if(type==='dropoff'){const optional=node('details',undefined,'ops-optional');optional.id='ops-dropoff-optional';optional.append(node('summary','Customer, reference & notes (optional)'),fields[0].wrapper,fields[1].wrapper,fields[4].wrapper,note.wrapper);optional.open=!![source.customerName,source.customerPhone,source.ticketNumber,source.note].some(value=>String(value||'').trim());form.append(optional);}else form.append(note.wrapper);const actions=node('div',undefined,'ops-actions ops-form-actions'),save=node('button',record?'Save changes':type==='dropoff'?'Save received packages':'Save & start shipping','primary-button');save.type='submit';actions.append(button('Cancel',()=>leaveIntake(openToday),'secondary-button'),save);form.append(actions);body.append(form);
  intakeSession={form,type,record:intakeDraftRecord(record),requestKey,original:JSON.stringify(intakeValues(form))};if(draft){for(const saved of draft.values){const input=$(saved.id);if(input&&form.contains(input)){input.value=saved.value;if(input.type==='checkbox')input.checked=saved.checked===true;}}for(const saved of draft.details||[]){const part=form.querySelectorAll('details')[saved.index];if(part)part.open=saved.open;}if(draft.focus)queueMicrotask(()=>$(draft.focus)?.focus());}
  form.addEventListener('submit',event=>{event.preventDefault();run(form,async()=>{const payload=formValues(form);payload.type=type;payload.packageCount=Number(payload.packageCount);payload.staff=staff();payload.requestKey=requestKey;if(source.id)payload.id=source.id;payload.addressApproved=form.elements.addressApproved?.checked===true;payload.packingApproved=form.elements.packingApproved?.checked===true;if(trackingInput)payload.trackingNumbers=trackingInput.value.split(/\r?\n/).map(t=>t.trim()).filter(Boolean);const result=await api('/api/operations/intakes',payload);intakeSession=null;if(type==='shipment'){if(!source.id||activeIntake?.id===source.id){activeIntake=result.record;updateActive();}if(source.id)await openRecord(result.record.id);else{dialog.close();document.dispatchEvent(new CustomEvent('shipsimple:sender-intake',{detail:{name:result.record.customerName,phone:result.record.customerPhone}}));announce('Customer saved. Complete their return address, then enter the ship-to recipient and each box.');}}else await openRecord(result.record.id);});});(type==='dropoff'?fields[2]:fields[0]).input.focus();
}
export async function openRecord(key,{staff:callerStaff}={}){
  if(!ensure())return;const identity=getContext().state?.staff?.current?.name;if(identity||typeof callerStaff==='string'&&callerStaff.trim()){staffName=(identity||callerStaff).trim().slice(0,40);if($('ops-staff'))$('ops-staff').value=staffName;}
  currentView='record';show('Saved package');const generation=viewGeneration;body.replaceChildren(node('p','Opening saved package…'));try{const {record}=await api(`/api/operations/intakes/${key}`,undefined,'GET');if(generation!==viewGeneration||!dialog.open)return;renderRecord(record);}catch(error){if(generation===viewGeneration&&dialog.open)body.replaceChildren(node('p',error.message,'field-error'));}
}
function renderRecord(record){
  if(!dialog.open||currentView!=='record')return;
  const focusSummary=recordForView?.id!==record.id||recordForView?.status!==record.status;
  recordForView=record;
  if(activeIntake?.id===record.id){activeIntake=['handed_over','cancelled'].includes(record.status)?null:record;updateActive();}
  const prepaid=record.type==='dropoff',editable=!['handed_over','cancelled'].includes(record.status);
  body.replaceChildren();$('operations-title').textContent=prepaid?'Prepaid package':'Customer package';
  const heading=node('header',undefined,'ops-record-heading'),headline=node('div',undefined,'ops-record-headline'),title=node('h3',packageTitle(record));
  title.tabIndex=-1;headline.append(icon(prepaid?'parcel':'sender',27),title,statusBadge(record));heading.append(headline);
  const facts=node('dl',undefined,'ops-record-facts');
  for(const [label,value]of [
    ['Boxes',boxCountLabel(record.packageCount)],['Carrier',CARRIERS[record.carrier]||'Choose later'],
    [prepaid?'Received at the store':'Created',time(record.createdAt)],['Received by',record.receivedBy?.name],
    ['Customer phone',record.customerPhone],['Receipt or reference',record.ticketNumber]
  ]){
    if(!value)continue;
    const fact=node('div');fact.append(node('dt',label),node('dd',value));facts.append(fact);
  }
  heading.append(facts);
  if(record.contents)heading.append(node('p',`Contents: ${record.contents}`));
  if(record.needBy)heading.append(node('p',`Requested delivery: ${record.needBy}. Check the carrier commitment.`));
  if(!prepaid){
    heading.append(node('p',`Packed by: ${record.packedBy==='store'?'Store':'Customer'} · address ${record.addressApproved?'approved by customer':'approval not recorded'} · packing ${record.packingApproved?'approved':'approval not recorded'}`));
    for(const key of ['protectionNotes','signatureNotes','note'])if(record[key])heading.append(node('p',record[key]));
  }else if(record.note)heading.append(node('p','Staff note: '+record.note));
  if(record.returnDetails){
    const retailer={amazon:'Amazon',walmart:'Walmart',target:'Target',other:'Other retailer'}[record.returnDetails.retailer]||'Retailer';
    heading.append(node('p',`Retail return · ${retailer}`,'ops-return-retailer'),node('p','Check the retailer for refund status.','field-hint'));
  }
  body.append(heading);
  const actions=node('div',undefined,'ops-record-actions'),tools=node('div',undefined,'ops-record-tools');
  tools.append(button('Back to today',openToday,'text-button'));
  if(editable){
    tools.append(button('Edit details',()=>{if(record.returnDetails){dialog.close();document.dispatchEvent(new CustomEvent('shipsimple:return-edit',{detail:{record}}));}else openIntake({type:record.type,record});}));
    if(!prepaid)tools.append(button('Ship for this customer',()=>{activeIntake=record;updateActive();dialog.close();document.dispatchEvent(new CustomEvent('shipsimple:sender-intake',{detail:{name:record.customerName,phone:record.customerPhone}}));announce('Customer selected. Complete their shipment next. Its box count must match this record.');},'primary-button'));
  }
  if(record.returnDetails)tools.append(button('Printing & packing charges',()=>{dialog.close();document.dispatchEvent(new CustomEvent('shipsimple:return-fees',{detail:{record}}));}));
  actions.append(tools);
  if(prepaid){
    const receiptTools=node('div',undefined,'ops-receipt-tools');
    const paper=field('Receipt paper','custodyPaper',{value:savedReceiptPaper(getContext().state?.station?.id),options:RECEIPT_PAPER_OPTIONS});
    receiptTools.append(paper.wrapper,button('Print drop-off receipt',()=>printCustody(record,paper.input.value)));
    actions.append(receiptTools);
  }
  body.append(actions);
  const work=node('div',undefined,'ops-record-work');
  if(record.trackingNumbers.length){
    const tracking=node('section',undefined,'ops-record-tracking'),trackingTitle=node('h3','Box tracking'),list=node('ol',undefined,'ops-tracking-list');
    trackingTitle.prepend(icon('barcode',22));trackingTitle.id='ops-box-tracking-title';tracking.setAttribute('aria-labelledby',trackingTitle.id);
    for(const [index,number]of record.trackingNumbers.entries()){
      const item=node('li');
      item.append(node('span',`Box ${index+1}`),node('bdi',number,'ops-tracking'));
      list.append(item);
    }
    tracking.append(trackingTitle,list);work.append(tracking);
  }
  if(record.status==='labeled')renderHandover(record,work);
  if(work.children.length)body.append(work);
  if(record.handover){
    const saved=node('section',undefined,'ops-handover-saved'),savedTitle=node('h3','Carrier handoff recorded');
    savedTitle.prepend(icon('check',22));saved.append(savedTitle,node('p',`${boxCountLabel(record.handover.actualBoxCount)} handed over by ${record.handover.staff} on ${time(record.handover.at)}.`),node('p','Check the carrier’s tracking for acceptance.','field-hint'));body.append(saved);
  }
  if(editable){
    if(record.returnDetails)renderReturnOptions(record);
    else if(prepaid){
      const options=node('details',undefined,'ops-record-options');options.append(node('summary','Change or cancel this drop-off record'));
      renderStatus(record,options);body.append(options);
    }else renderStatus(record);
  }
  const details=node('details',undefined,'ops-more');details.append(node('summary','Problems, saved shipment & history'));
  if(record.type==='shipment')renderLink(record,details);renderClaim(record,details);if(manager()&&record.type==='shipment')renderReconciliation(record,details);else if(record.type==='shipment')details.append(node('p','Ask the manager to review carrier bills, refunds or saved photos.','field-hint'));
  const history=node('details');history.append(node('summary','Staff history'));
  for(const event of [...record.events].reverse()){
    const label=event.action==='silver_payment_staff_statement'?'Staff recorded payment':event.action.replaceAll('_',' ');
    history.append(node('p',`${time(event.at)} · ${event.staff} · ${label}`));
  }
  details.append(history);body.append(details);
  if(focusSummary){dialog.scrollTop=0;title.focus({preventScroll:true});}
}
function renderReturnOptions(record){
  const details=node('details',undefined,'ops-more');details.id='ops-return-options';details.append(node('summary','Cancel this received return'));
  const form=node('form'),confirmed=check('Cancel this local receive record. This does not cancel the prepaid label or issue a retailer refund.','returnCancelConfirmed');confirmed.input.required=true;
  const submit=node('button','Cancel return record','secondary-button');submit.id='ops-return-cancel';submit.type='submit';form.append(node('p','Use this only to correct a return received here by mistake. The original tracking numbers and staff history are kept.','field-hint'),confirmed.wrapper,submit);details.append(form);body.append(details);
  form.addEventListener('submit',event=>{event.preventDefault();run(form,async()=>{const result=await api(`/api/operations/intakes/${record.id}/status`,{staff:staff(),status:'cancelled',confirmed:confirmed.input.checked});renderRecord(result.record);});});
}
function renderStatus(record,container=body){
  const form=node('form',undefined,'ops-inline-form'),status=field('What has been finished?','status',{value:'',required:true,options:[['','Choose a step to record'],['needs_packing','Boxes still need packing'],['ready','Boxes are ready for a price'],['paid','Payment noted by staff'],['labeled','Every box has its shipping label'],['cancelled','Cancel this package record']]}),confirmed=check('','confirmed'),hint=node('p','Choose a step above, then click Save progress.','field-hint');
  form.append(node('h3','Update package progress'),status.wrapper,confirmed.wrapper,hint);const submit=node('button','Save progress','secondary-button');submit.type='submit';form.append(submit);container.append(form);
  const update=()=>{confirmed.input.checked=false;const value=status.input.value;confirmed.wrapper.hidden=!['paid','labeled','cancelled'].includes(value);confirmed.input.required=['paid','labeled','cancelled'].includes(value);confirmed.wrapper.querySelector('span').textContent=value==='paid'?'I checked the customer’s payment record.':value==='labeled'?`I checked that all ${record.packageCount} box${record.packageCount===1?' has':'es have'} the correct physical shipping label.`:'I want to close this package record without a carrier handoff.';hint.textContent=value==='paid'?'This saves your staff note. It does not collect payment or verify a register receipt.':value==='labeled'?'Check each physical box before saving. A saved label file alone is not enough.':value==='cancelled'?'This closes the local record. It does not cancel postage or refund the customer.':'Choose the step you have completed, then click Save progress.';submit.textContent=value==='cancelled'?'Cancel package record':'Save progress';};
  status.input.addEventListener('change',update);update();form.addEventListener('submit',event=>{event.preventDefault();run(form,async()=>{const result=await api(`/api/operations/intakes/${record.id}/status`,{staff:staff(),status:status.input.value,confirmed:confirmed.input.checked});renderRecord(result.record);});});
}
function renderHandover(record,container){
  const carrier=CARRIERS[record.carrier]||'the carrier',form=node('form',undefined,'ops-handover'),heading=node('h3','Carrier handoff');
  heading.prepend(icon('truck',22));
  const actual=field('Boxes handed over','actualBoxCount',{type:'number',required:true});
  const confirmed=check(`I handed every counted box to ${carrier} or its authorized drop-off location.`,'confirmed');
  actual.input.min='1';actual.input.max='20';confirmed.input.id='ops-handoverConfirmed';
  const count=record.packageCount===1?'this box':`all ${record.packageCount} boxes`;
  form.append(heading,node('p',`Count ${count}. Save the handoff after ${carrier} receives ${record.packageCount===1?'it':'them'}.`,'field-hint'),actual.wrapper,confirmed.wrapper);
  const submit=node('button','Record carrier handoff','primary-button');submit.type='submit';form.append(submit,node('p','Check the carrier’s tracking for acceptance.','field-hint'));
  const link=node('a',record.carrier==='usps'?'USPS SCAN form help ↗':`Open ${carrier} website ↗`,'developer-link');
  link.href={usps:'https://www.usps.com/c360/images/ClickNShip/Click-N-Ship%20-%20SCAN%20Forms.pdf',ups:'https://www.ups.com/us/en/home',fedex:'https://www.fedex.com/en-us/home.html',dhl:'https://mydhl.express.dhl/us/en/home.html'}[record.carrier];link.target='_blank';link.rel='noopener noreferrer';
  form.append(link);container.append(form);
  form.addEventListener('submit',event=>{event.preventDefault();run(form,async()=>{const result=await api(`/api/operations/intakes/${record.id}/handover`,{staff:staff(),actualBoxCount:Number(actual.input.value),confirmed:confirmed.input.checked});renderRecord(result.record);});});
}
function renderLink(record,container){const details=node('details');details.append(node('summary',record.shipmentId?'Saved shipment connected':'Connect a saved shipment'));if(record.shipmentId){details.append(node('p','This customer record is connected to the saved shipment. Find its label and receipt in Saved labels & receipts.'));container.append(details);return;}const form=node('form'),search=field('Receipt reference on the saved shipment','ticketQuery',{max:80}),result=node('div'),find=node('button','Find saved labels','secondary-button');find.type='submit';form.append(search.wrapper,find,result);details.append(form);container.append(details);form.addEventListener('submit',event=>{event.preventDefault();run(form,async()=>{if(!search.input.value.trim())throw new Error('Enter the receipt reference to find its shipment.');const data=await api('/api/shipments?ticket='+encodeURIComponent(search.input.value.trim()),undefined,'GET');result.replaceChildren();if(!data.shipments.length)result.append(node('p','No saved shipments match this ticket.'));for(const job of data.shipments){const label=`${CARRIERS[job.carrier]||'Carrier'} · ${job.serviceName||'Shipment'} · ${job.packageCount||1} box(es) · ${time(job.createdAt)}`;result.append(button(label,()=>run(form,async()=>{const data=await api(`/api/operations/intakes/${record.id}/link`,{shipmentId:job.id,staff:staff()});renderRecord(data.record);}), 'text-button'));}});});}
function renderClaim(record,container){
  const area=node('section',undefined,'ops-claims');area.append(node('h3','Problems & claims'));for(const claim of record.claims){const row=node('article',undefined,'ops-claim');row.append(node('strong',`${claim.status==='resolved'?'Resolved':claim.status==='waiting'?'Waiting':'Open problem'}${claim.followUpDate?' · follow up '+claim.followUpDate:''}`),node('p',claim.note),node('small',`${claim.carrierReference?'Carrier case '+claim.carrierReference+' · ':''}${claim.photoCount} photo(s) saved to ${recordScope(getContext()?.state).place}`));if(manager())for(const photo of claim.photos||[]){const a=node('a','View saved evidence photo ↗');a.href=`/api/operations/intakes/${record.id}/claims/${claim.id}/photos/${photo.id}`;a.target='_blank';a.rel='noopener noreferrer';a.dataset.opsManager='true';row.append(a);}row.append(button('Update this claim',()=>editClaim(claim),'text-button'));area.append(row);}
  const form=node('form',undefined,'ops-claim-form'),note=field('What happened?','claimNote',{max:2000,required:true}),reference=field('Shipping company’s case number (optional)','carrierReference',{max:100}),follow=field('Date to check again (optional)','followUpDate',{type:'date'}),status=field('Problem status','claimStatus',{options:[['open','Open'],['waiting','Waiting for carrier / customer'],['resolved','Resolved']]}),photo=field('Photo of the problem (optional, JPG or PNG, up to 2 MB)','claimPhoto',{type:'file'}),consent=check('Customer approved saving this evidence photo on this PC','photoConsent');photo.input.accept='image/jpeg,image/png';const label=node('p','Add a problem note','field-hint'),submit=node('button','Save problem note','secondary-button');submit.type='submit';form.append(label,note.wrapper,reference.wrapper,follow.wrapper,status.wrapper,photo.wrapper,consent.wrapper,submit);area.append(form);container.append(area);let claimId=null;
  function editClaim(claim){claimId=claim.id;label.textContent='Edit this problem note, then click Save problem note';note.input.value=claim.note;reference.input.value=claim.carrierReference;follow.input.value=claim.followUpDate;status.input.value=claim.status;note.input.focus();}
  form.addEventListener('submit',event=>{event.preventDefault();run(form,async()=>{const payload={staff:staff(),claimId,note:note.input.value,carrierReference:reference.input.value,followUpDate:follow.input.value,status:status.input.value};if(photo.input.files[0]){const file=photo.input.files[0];if(!['image/jpeg','image/png'].includes(file.type)||file.size>2*1024*1024)throw new Error('Use a JPEG or PNG no larger than 2 MB.');const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));payload.photo={mime:file.type,base64:btoa(binary)};payload.photoConsent=consent.input.checked;}const data=await api(`/api/operations/intakes/${record.id}/claim`,payload);renderRecord(data.record);});});
}
function renderReconciliation(record,container){const details=node('details');details.dataset.opsManager='true';details.append(node('summary','Manager · carrier invoice & refunds'));const form=node('form'),value=record.reconciliation||{},amountFields=[['actualInvoiceCostCents','Actual carrier invoice cost'],['carrierRefundCents','Carrier refund received'],['customerRefundCents','Customer refund noted by staff'],['packingCostCents','Actual packing cost']].map(([key,label])=>{const item=field(label+' · USD',key,{value:value[key]===null||value[key]===undefined?'':(value[key]/100).toFixed(2),max:12});item.input.inputMode='decimal';return [key,item];});for(const [,f]of amountFields)form.append(f.wrapper);const ref=field('Refund receipt or reference','silverRefundReference',{value:value.silverRefundReference,max:80}),note=field('Invoice / adjustment note','reconciliationNote',{value:value.note,max:1000}),save=node('button','Save reconciliation record','secondary-button');save.type='submit';form.append(ref.wrapper,note.wrapper,node('p','These are staff-entered cost and refund notes. Saving them does not charge or refund anything. This is not a profit report.','field-hint'),save);details.append(form);container.append(details);form.addEventListener('submit',event=>{event.preventDefault();run(form,async()=>{const payload={staff:staff(),silverRefundReference:ref.input.value,note:note.input.value};for(const [key,f]of amountFields){const input=f.input.value.trim();payload[key]=input?parseMoneyToCents(input):null;if(input&&payload[key]===null)throw new Error('Enter valid dollar amounts.');}const data=await api(`/api/operations/intakes/${record.id}/reconcile`,payload);renderRecord(data.record);});});}
async function renderClaims(){currentView='claims';show('Problems & follow-ups');const generation=viewGeneration;body.replaceChildren(node('p','Loading local problem records…'));try{const data=await api('/api/operations/search',{includeClosed:true,claimsOnly:true});if(generation!==viewGeneration||!dialog.open)return;body.replaceChildren(button('Back to today',openToday,'text-button'));if(!data.records.length)body.append(node('p','No open problem notes.'));for(const record of data.records)body.append(recordCard(record));if(data.total>data.records.length)body.append(node('p',`Showing ${data.records.length} of ${data.total} open problem records. Search the customer or tracking number to find older work.`));}catch(error){body.replaceChildren(node('p',error.message,'field-error'));}}
async function renderSettings(){
  currentView='settings';show(usesEmployeePins()?'Packing stock':'Stock & staff');const generation=viewGeneration;body.replaceChildren(button('Back to today',openToday,'text-button'));if(!manager()){body.append(node('p',usesEmployeePins()?'Open Store settings with the owner PIN to change packing stock.':'Unlock manager settings to edit packing stock and the staff list.'),button('Open manager settings',()=>{dialog.close();openManager();}));return;}
  try{const data=await api('/api/operations/inventory',undefined,'GET');await loadSummary();const catalogData=await api('/api/packing/catalog',undefined,'GET');if(generation!==viewGeneration||!dialog.open)return;if(!manager()){renderSettings();return;}const section=node('section');section.append(node('h3','Packing stock'),node('p','This is a separate manual shelf count. Packing charges do not change these numbers. For automatic counts, add the supply in Items & stock and link it in Packing items & prices.','field-hint'));for(const item of data.items)section.append(node('p',`${item.name}: ${item.quantity} on hand · reorder at ${item.reorderPoint}${item.quantity<=item.reorderPoint?' · LOW STOCK':''}`));const form=node('form'),catalog=catalogData.items||[],choices=[['','Choose an item'],...catalog.map(i=>[i.id,i.name])],item=field('Packing item','itemId',{options:choices}),name=field('Item name','stockName',{max:80,required:true}),custom=field('Item ID · use a short stock code if not listed','stockItemId',{max:100,placeholder:'e.g. small-box'}),qty=field('Quantity on the shelf','quantity',{type:'number',required:true}),reorder=field('Reorder at','reorderPoint',{type:'number',value:0,required:true}),reason=field('Reason for this count','reason',{max:300,required:true});qty.input.step='0.001';reorder.input.step='0.001';qty.input.min='0';reorder.input.min='0';item.input.addEventListener('change',()=>{if(item.input.value){name.input.value=item.input.selectedOptions[0].textContent;custom.input.value=item.input.value;const saved=data.items.find(i=>i.itemId===item.input.value);qty.input.value=saved?.quantity??'';reorder.input.value=saved?.reorderPoint??0;}});form.append(item.wrapper,name.wrapper,custom.wrapper,qty.wrapper,reorder.wrapper,reason.wrapper);const save=node('button','Save stock count','secondary-button');save.type='submit';form.append(save);section.append(form);body.append(section);form.addEventListener('submit',event=>{event.preventDefault();run(form,async()=>{await api('/api/operations/inventory',{itemId:custom.input.value,name:name.input.value,quantity:Number(qty.input.value),reorderPoint:Number(reorder.input.value),reason:reason.input.value,staff:staff()});await renderSettings();});});
    if(usesEmployeePins()){body.append(node('p','Employee names and PINs are managed in Store settings. The person signed in is recorded automatically.','field-hint'));return;}
    const staffSection=node('section');staffSection.append(node('h3','Staff display names'),node('p','Initials identify local entries. They do not create staff accounts or replace the manager PIN.','field-hint'));for(const person of summary.staff){const row=node('div',undefined,'ops-actions');row.append(node('span',person.name),button('Remove from selection',()=>run(staffForm,async()=>{await api('/api/operations/staff',{id:person.id,name:person.name,active:false,staff:staff()});await renderSettings();}),'text-button'));staffSection.append(row);}const staffForm=node('form'),person=field('New initials / display name','staffDisplay',{max:40,required:true}),add=node('button','Add staff name','secondary-button');add.type='submit';staffForm.append(person.wrapper,add);staffSection.append(staffForm);body.append(staffSection);staffForm.addEventListener('submit',event=>{event.preventDefault();run(staffForm,async()=>{await api('/api/operations/staff',{name:person.input.value,staff:staff()});await renderSettings();});});
  }catch(error){body.append(node('p',error.message,'field-error'));}
}
export function openScaleReading(){if(!ensure())return;renderScale();}
function renderScale(){
 currentView='scale';show('Enter a weight');const opened=getContext().state,operator=opened.staff?.current?.id,stationId=opened.station?.id;
 const targets=Array.from({length:packageCount()},(_,index)=>({index,pounds:packageField('packages.'+index+'.weightLb'),ounces:packageField('packages.'+index+'.weightOz')}));
 body.replaceChildren(button('Back to today',openToday,'text-button'),node('p','Choose the box, enter its packed weight, then check the reading before using it.','field-hint'));
 const form=node('form'),box=field('Which box?','scaleBox',{value:'0',options:targets.map(t=>[String(t.index),'Box '+(t.index+1)])}),reading=field('Scale reading','scaleReading',{required:true,max:80,placeholder:'e.g. 2.5 lb or 2 lb 8 oz'}),unit=field('Units if no unit is typed','scaleUnit',{value:'lb',options:[['lb','Pounds (lb)'],['oz','Ounces (oz)'],['kg','Kilograms (kg)'],['g','Grams (g)']]}),preview=node('p','Enter the number shown on the scale.','ops-scale-preview'),confirm=check('This matches the packed box and the scale display','scaleConfirmed'),submit=node('button','Use for Box 1','primary-button');preview.id='ops-scale-preview';preview.setAttribute('role','status');submit.id='ops-scale-apply';submit.type='submit';submit.disabled=true;reading.input.autocomplete='off';reading.input.spellcheck=false;
 const keyboard=node('details',undefined,'ops-optional');keyboard.append(node('summary','Does your scale type its weight?'),node('p','Click Scale reading, then press Send or Print on a scale that acts like a keyboard. Readings such as 2.5 lb, 40 oz, 2 lb 8 oz or 1 kg are supported. Nothing is used until you check and choose Use for Box.','field-hint'),node('p','Other USB, Bluetooth or serial scales may need their maker’s software. You can always type the number from the display.','field-hint'));
 const row=node('div',undefined,'ops-grid');row.append(box.wrapper,unit.wrapper);form.append(row,reading.wrapper,preview,confirm.wrapper,submit,keyboard);body.append(form);
 function update(reset=true){if(reset)confirm.input.checked=false;clearError(form);submit.textContent='Use for Box '+(Number(box.input.value)+1);try{const result=parseScaleReading(reading.input.value,{unit:unit.input.value});preview.textContent='Box '+(Number(box.input.value)+1)+': '+result.display+(result.sourceUnit==='kg'||result.sourceUnit==='g'?' (converted from the metric reading)':'');submit.disabled=!confirm.input.checked;}catch{preview.textContent=reading.input.value.trim()?'Check the whole reading and units. For example: 2.5 lb or 2 lb 8 oz.':'Enter the number shown on the scale.';submit.disabled=true;}}
 reading.input.addEventListener('input',()=>update());unit.input.addEventListener('change',()=>update());box.input.addEventListener('change',()=>update());confirm.input.addEventListener('change',()=>update(false));reading.input.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Enter'){event.preventDefault();update();confirm.input.focus();}});
 form.addEventListener('submit',event=>{event.preventDefault();try{const state=getContext().state,target=targets[Number(box.input.value)];if(!state||state.staff?.signInRequired||state.staff?.current?.id!==operator||state.station?.id!==stationId)throw Error('Sign in and open the weight reading again before using it.');if(!target||!target.pounds?.isConnected||!target.ounces?.isConnected||packageField('packages.'+target.index+'.weightLb')!==target.pounds)throw Error('The box list changed. Open the weight reading again and choose its box.');const result=parseScaleReading(reading.input.value,{unit:unit.input.value});if(!confirm.input.checked)throw Error('Check the packed box and scale display before using this reading.');document.dispatchEvent(new CustomEvent('shipsimple:scale-weight',{detail:{pounds:result.pounds,ounces:result.ounces,boxIndex:target.index,boxInputId:target.pounds.id}}));dialog.close();announce('Reviewed weight entered for Box '+(target.index+1)+'. Check its packed dimensions before quoting.');}catch(error){formError(form,error);}});
 reading.input.focus();
}
let custodyPrinting=false;
function custodyReceipt(record,businessName,logo){
 const cancelled=record.status==='cancelled';
 const receipt=node('section',undefined,'ops-custody-receipt');receipt.id='ops-custody-receipt';
 const header=node('header',undefined,'ops-custody-header');
 if(logo&&!logo.hidden)header.append(logo);
 const title=node('div');
 title.append(node('p',businessName,'ops-custody-store'),node('h1',cancelled?'Cancelled drop-off record':'Package drop-off receipt'));
 header.append(title);receipt.append(header);
 if(cancelled)receipt.append(node('p','CANCELLED — This receive record was cancelled. Do not use this copy as an active drop-off receipt.','ops-custody-cancelled'));
 const meta=node('div',undefined,'ops-custody-meta');
 const retailer=record.returnDetails&&({amazon:'Amazon',walmart:'Walmart',target:'Target',other:'Other retailer'}[record.returnDetails.retailer]||'Retailer');
 for(const [label,value] of [
  ['Received at the store',time(record.createdAt)],
  ['Received by',record.receivedBy?.name],
  ['Customer',record.customerName],
  ['Carrier on supplied label',CARRIERS[record.carrier]],
  ['Packages',`${record.packageCount} physical box${record.packageCount===1?'':'es'}`],
  ['Retail return',retailer]
 ]){
  if(!value)continue;
  const fact=node('p');fact.append(node('strong',label+': '),document.createTextNode(value));meta.append(fact);
 }
 receipt.append(meta);
 const table=node('table',undefined,'ops-custody-tracking-table'),thead=node('thead'),referenceRow=node('tr'),reference=node('th');
 const columns=node('colgroup');columns.append(node('col',undefined,'ops-custody-box-col'),node('col'));
 reference.colSpan=2;
 reference.append(node('span',businessName,'ops-custody-running-store'),
  node('span',`${cancelled?'CANCELLED — ':''}Drop-off reference: ${record.id}`,'ops-custody-running-reference'));
 referenceRow.append(reference);
 const labels=node('tr'),boxLabel=node('th','Box'),trackingLabel=node('th','Tracking number');
 boxLabel.scope=trackingLabel.scope='col';labels.append(boxLabel,trackingLabel);thead.append(referenceRow,labels);
 const trackingBody=node('tbody');
 for(const [index,tracking] of record.trackingNumbers.entries()){
  const row=node('tr'),box=node('th',String(index+1));box.scope='row';
  row.append(box,node('td',tracking,'ops-custody-code'));trackingBody.append(row);
 }
 table.append(columns,thead,trackingBody);receipt.append(table);
 const notes=node('div',undefined,'ops-custody-notes');
 notes.append(node('p','This receipt records that the store received the listed packages. It does not confirm carrier acceptance, postage validity, delivery date or insurance coverage.'));
 if(retailer)notes.append(node('p','The retailer decides return eligibility and refund status. This receipt does not confirm a refund.'));
 receipt.append(notes);return receipt;
}

export async function printCustody(record,paper='letter'){
 if(custodyPrinting)return;custodyPrinting=true;let cleanup;
 const viewer=()=>{const state=getContext().state;return state&&privateViewIdentity({...state,manager:{}});},startedViewer=viewer();
 const checkViewer=()=>{
  const state=getContext().state;
  if(!startedViewer||!privateViewAllowed(state,{capability:'counter'})||document.body.dataset.staffEntryRequired==='true'||document.body.dataset.hubOffline==='true'||viewer()!==startedViewer)throw Error('Sign in and reopen the saved return before printing its receipt.');
  return state;
 };
 try{
  checkViewer();
  const branding=await api('/api/receipt-branding',undefined,'GET',{timeoutMs:3500}).catch(()=>null);
  const logo=createReceiptLogo(branding?.logo);await waitForReceiptLogo(logo);
  checkViewer();
  const {record:current}=await api(`/api/operations/intakes/${encodeURIComponent(record.id)}`,undefined,'GET'),state=checkViewer();
  if(current?.id!==record.id||current.type!=='dropoff')throw Error('Open the current received-package record before printing.');
  const receipt=custodyReceipt(current,state.settings.businessName||'Shipping counter',logo);
  $('ops-custody-receipt')?.remove();document.body.append(receipt);
  saveReceiptPaper(state.station?.id,paper);prepareReceiptPaper(paper);
  document.documentElement.dataset.opsCustodyPaper=paper;document.body.classList.add('ops-print-custody');
  cleanup=()=>{clearReceiptPaper();document.body.classList.remove('ops-print-custody');delete document.documentElement.dataset.opsCustodyPaper;receipt.remove();window.removeEventListener('afterprint',cleanup);};
  window.addEventListener('afterprint',cleanup);window.print();
 }catch(error){cleanup?.();announce(error.message||'The receipt could not be checked. Open the saved return and try again.');}finally{custodyPrinting=false;}
}
