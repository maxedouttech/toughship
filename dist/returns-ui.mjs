import {RECEIPT_PAPER_OPTIONS,savedReceiptPaper,saveReceiptPaper} from './receipt-paper.mjs';
import {icon} from './counter-icons.mjs';
import {classifyReturnTracking} from './return-labels-core.mjs';
import {
 groupBatchDropoffs,prepareBatchDropoffs,receiveBatchDropoffs,renderConsolidatedDropoffReceiptHtml,
 MAX_BATCH_DROPOFF_BOXES,MAX_BOXES_PER_CARRIER
} from './batch-dropoff-core.mjs';
import {mountReturnCharges} from './return-charges-ui.mjs';
import {privateViewIdentity,privateViewCurrent,privateViewAllowed} from './private-view-scope.mjs';

const CARRIERS={ups:'UPS',fedex:'FedEx',usps:'USPS',dhl:'DHL'},RETAILERS={amazon:'Amazon',walmart:'Walmart',target:'Target',other:'Other retailer'};
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;};
const btn=(text,id,action,primary=false)=>{const n=el('button',text,'rd-button'+(primary?' rd-primary':''));n.type='button';if(id)n.id=id;n.addEventListener('click',action);return n;};
const link=(text,url)=>{const n=el('a',text,'rd-button');n.href=url;n.target='_blank';n.rel='noopener noreferrer';return n;};

export function initReturns({api,getContext,openImportedLabel,openRecord,printReceipt,openRegister}={}){
 const css=el('link');css.rel='stylesheet';css.href='./returns-ui.css';document.head.append(css);
 const dialog=el('dialog',undefined,'rd-dialog');dialog.id='returns-dialog';dialog.setAttribute('aria-labelledby','rd-title');
 const head=el('header',undefined,'rd-head'),title=el('h2','Returns & drop-offs');title.id='rd-title';title.tabIndex=-1;const headingCopy=el('div',undefined,'rd-heading-copy'),signedIn=el('p',undefined,'rd-current-employee');signedIn.id='rd-current-employee';signedIn.hidden=true;headingCopy.append(title,el('p','Start with the label or code the customer brought.','rd-subtitle'),signedIn);const headActions=el('div',undefined,'rd-head-actions');for(const[label,id,target]of [['Switch employee','rd-switch','staff-switch'],['Lock register','rd-lock','staff-lock']]){const action=btn(label,id,()=>document.getElementById(target)?.click());action.setAttribute('aria-label',id==='rd-lock'?'Lock register and keep this return':'Switch employee and keep this return');headActions.append(action);}headActions.append(btn('Close','rd-close',()=>leave(()=>dialog.close())));head.append(headingCopy,headActions);
 const message=el('p',undefined,'rd-message');message.id='rd-message';message.hidden=true;message.setAttribute('role','status');
 const guard=el('section',undefined,'rd-guard');guard.hidden=true;guard.append(el('h3','Keep this unfinished return?'),el('p','These package details have not been received into the store yet.'),btn('Keep entering details','rd-keep',()=>{guard.hidden=true;pendingLeave=null;(lastEdited?.isConnected?lastEdited:document.getElementById('rd-scan'))?.focus();},true),btn('Leave without receiving','rd-discard',()=>{const next=pendingLeave;reset();next?.();}));
 const body=el('div',undefined,'rd-body');dialog.append(head,message,guard,body);document.body.append(dialog);
 function fit(){const zoom=Number.parseFloat(getComputedStyle(document.documentElement).zoom)||1,width=Math.max(240,document.documentElement.clientWidth/zoom-20);dialog.style.setProperty('--rd-zoom',String(zoom));dialog.style.maxWidth=Math.min(1120,width)+'px';dialog.style.maxHeight=Math.max(180,innerHeight/zoom-20)+'px';dialog.dataset.compact=String(width<760);}fit();window.addEventListener('resize',fit);new MutationObserver(fit).observe(document.documentElement,{attributes:true,attributeFilter:['style']});
 let view='home',rows=[],carrier='',retailer='amazon',customer='',note='',staffName='',confirmed=false,busy=false,generation=0,pendingLeave=null,pending=null,record=null,editId=null,chargePanel=null,dirty=false,lastEdited=null,invalidInput=null,pendingFocus=null,suspended=null,suspending=false,pendingCheck=false,feeDraft=null,receiptPaper=savedReceiptPaper(getContext()?.state?.station?.id);
 let labelDocument=null;
 const local=()=>!!getContext()?.state,access=()=>local()&&!getContext().state.staff?.signInRequired&&document.body.dataset.hubOffline!=='true';
 function say(text,error=false){message.hidden=!text;message.textContent=text||'';message.classList.toggle('rd-error',error);message.setAttribute('role',error?'alert':'status');if(error)message.scrollIntoView({block:'nearest'});}
 function clearFieldError(){document.getElementById('rd-field-error')?.remove();if(invalidInput){const {input,invalid,described}=invalidInput;if(invalid===null)input.removeAttribute('aria-invalid');else input.setAttribute('aria-invalid',invalid);if(described===null)input.removeAttribute('aria-describedby');else input.setAttribute('aria-describedby',described);invalidInput=null;}pendingFocus=null;}
 function showFieldError(text,id){clearFieldError();const input=document.getElementById(id);if(!input){say(text,true);return;}say('');const hint=el('p',text,'rd-field-error');hint.id='rd-field-error';hint.setAttribute('role','alert');invalidInput={input,invalid:input.getAttribute('aria-invalid'),described:input.getAttribute('aria-describedby')};input.setAttribute('aria-invalid','true');input.setAttribute('aria-describedby',[invalidInput.described,'rd-field-error'].filter(Boolean).join(' '));(input.closest('.rd-scan-form,.rd-grid')||input.closest('label')||input).after(hint);pendingFocus=input;if(!busy)focusError();}
 function focusError(){const input=pendingFocus;pendingFocus=null;if(input?.isConnected&&!input.disabled){input.focus({preventScroll:true});(input.closest('label')||input).scrollIntoView({block:'nearest'});}}
 function invalid(text,id){throw Object.assign(new Error(text),{returnField:id});}
 const batchDrafts=new Map();
 let batch=null,receiptWindow=null;
 function closeBatchReceipt(){
  const win=receiptWindow;receiptWindow=null;
  if(win&&!win.closed)win.close();
 }
 function reset(){closeBatchReceipt();chargePanel?.destroy();chargePanel=null;clearFieldError();batch=null;rows=[];carrier='';retailer='amazon';customer='';note='';confirmed=false;pending=null;pendingCheck=false;feeDraft=null;labelDocument=null;receiptPaper=savedReceiptPaper(getContext()?.state?.station?.id);record=null;editId=null;dirty=false;pendingLeave=null;lastEdited=null;guard.hidden=true;say('');}
 function suspend(){
  if(!dialog.open)return;
  if(batch){
    // Keep only in memory. A fresh sign-in by the same clerk may have a
    // different session key, but must match the clerk and station.
    batchDrafts.set(batch.owner,structuredClone({batch,staffName,dirty,receiptPaper}));
  }else{
    suspended=structuredClone({view,rows,carrier,retailer,customer,note,pending,record,editId,dirty,receiptPaper,labelDocument,scan:document.getElementById('rd-scan')?.value||'',fees:chargePanel?.snapshot?.()||feeDraft});
  }
  suspending=true;generation++;setBusy(false);dialog.close();reset();staffName='';body.replaceChildren();
 }
 function resume(){
  if(!access()||dialog.open||busy)return;
  const owner=batchOwner(),draft=batchDrafts.get(owner);
  if(draft){
    if(!canReceiveBatch())return;
    generation++;reset();batchDrafts.delete(owner);
    ({batch,staffName,dirty,receiptPaper}=draft);
    batch.identity=privateViewIdentity(getContext().state);
    dialog.showModal();
    if(batch.groups?.every(group=>group.record)){dirty=false;batchReceivedView();}
    else if(batch.groups)batchProgressView();
    else renderBatchDraft();
    return;
  }
  if(!suspended)return;
  const saved=suspended;suspended=null;generation++;reset();({rows,carrier,retailer,customer,note,pending,record,editId,dirty,receiptPaper,labelDocument}=saved);pendingCheck=!!pending;feeDraft=saved.fees;dialog.showModal();if(pending)unknownView();else if(saved.view==='received'&&record)receivedView();else if(saved.view==='label'){labelView();document.getElementById('rd-scan').value=saved.scan;say('Your return details are kept. Check the labels before receiving as '+signedName()+'.');}else home();}
 function leave(action){
  if(busy)return;
  if(batch?.groups?.some(group=>group.status==='unknown')){
    say(batchStatus()+'. Check the saved boxes before leaving.',true);
    document.getElementById('rd-batch-retry')?.focus();return;
  }
  if(chargePanel?.isBusy?.()){say('Finishing the return-fee action. Wait for its result before leaving.');return;}if(pending){say('Check the saved return first. Its receive request may already have reached the store.',true);document.getElementById('rd-retry')?.focus();return;}const feeDraft=chargePanel?.hasDraft?.();if(!dirty&&!feeDraft){action();return;}pendingLeave=action;guard.querySelector('h3').textContent=feeDraft?'Keep your printing or packing fees?':editId?'Keep your unsaved changes?':'Keep this unfinished return?';guard.querySelector('p').textContent=feeDraft?'These fees have not been added to the sale yet. Keep entering them, or leave without adding them.':editId?'The saved return is unchanged. Keep editing, or leave without saving these corrections.':'These package details have not been received into the store yet.';document.getElementById('rd-discard').textContent=feeDraft?'Leave without adding fees':editId?'Leave without saving changes':'Leave without receiving';
  if(batch?.groups?.some(group=>group.record)){
    guard.querySelector('h3').textContent='Leave the remaining boxes unreceived?';
    guard.querySelector('p').textContent=batchStatus()+'. Saved boxes will stay on the package board.';
    document.getElementById('rd-discard').textContent='Leave remaining boxes unreceived';
  }
  guard.hidden=false;guard.scrollIntoView({block:'nearest'});document.getElementById('rd-keep').focus();
 }
 function select(id,label,entries,value,onChange){const wrap=el('label',label,'rd-field'),input=el('select');input.id=id;for(const[v,text]of entries)input.append(new Option(text,v));input.value=value;input.addEventListener('change',()=>onChange(input.value));wrap.append(input);return wrap;}
 function text(id,label,value,max,onInput){const wrap=el('label',label,'rd-field'),input=el('input');input.id=id;input.maxLength=max;input.value=value;input.autocomplete='off';input.addEventListener('input',()=>onInput(input.value));wrap.append(input);return wrap;}
 function signedName(){const staff=getContext()?.state?.staff;return staff?.current?.name||(staff?.ownerUnlocked?'Owner':'');}
 function refreshIdentity(){const staff=getContext()?.state?.staff,name=staff?.signInRequired?'':staff?.current?.name;signedIn.textContent=name?'Signed in: '+name:'';signedIn.hidden=!name;}
 function setBusy(value){busy=value;dialog.setAttribute('aria-busy',String(value));for(const n of dialog.querySelectorAll('button,input,select')){if(value){if(!n.hasAttribute('data-rd-disabled'))n.dataset.rdDisabled=String(n.disabled);n.disabled=true;}else if(n.hasAttribute('data-rd-disabled')){n.disabled=n.dataset.rdDisabled==='true';delete n.dataset.rdDisabled;}}}
 async function run(action){
  if(busy)return;
  const token=generation;
  clearFieldError();setBusy(true);say('');
  try{await action();}
  catch(error){
    if(token!==generation)return;
    if(error.returnField)showFieldError(error.message,error.returnField);
    else say(error.message||'This return could not be confirmed. Check saved returns before receiving it again.',true);
  }finally{
    if(token===generation){
      setBusy(false);focusError();
      if(batch&&local()&&!batchCurrent())suspend();
    }
  }
 }
 function heading(text){
  if(view==='history')dialog.setAttribute('aria-busy','false');
  chargePanel?.destroy();chargePanel=null;clearFieldError();view=text;body.replaceChildren();lastEdited=null;guard.hidden=true;say('');refreshIdentity();dialog.scrollTop=0;title.focus({preventScroll:true});}
 function home(){reset();heading('home');body.append(el('p','What did the customer bring?','rd-intro'));const choices=el('div',undefined,'rd-choices');for(const[id,name,copy,picture,action]of [['rd-label','A shipping label','Scan each box. Record it once. Give a receipt.','barcode',labelView],['rd-batch','Batch drop-off (mixed carriers)','Rapid-scan UPS, FedEx, USPS & DHL boxes together for one receipt.','parcel',batchView],['rd-qr','A QR code or return code','Check which approved drop-off system handles it.','label',qrView],['rd-start-return','No return started yet','Help the customer get return instructions first.','parcel',startView]]){const card=btn('',id,()=>leave(action));card.replaceChildren(icon(picture,46),el('strong',name),el('span',copy));choices.append(card);}body.append(choices,el('p','A store receipt records custody of the packages. The carrier scans acceptance; the retailer decides the customer’s refund.','rd-muted'),btn('Find a saved return','rd-history',history));if(!local())body.prepend(el('p','Web preview: use the Windows app to save returns and print on the store’s Zebra.','rd-note'));}
 function back(){return btn('Back','rd-back',()=>leave(home));}
 function matchLabelFile(){
  if(!local()){say('Open the Windows app to print an existing label.');return;}
  if(document.getElementById('rd-scan')?.value.trim()){showFieldError('Add or clear the tracking number in this field before opening a file.','rd-scan');return;}
  const epoch=generation,identity=privateViewIdentity(getContext().state);confirmed=false;
  const checked=document.getElementById('rd-label-checked');if(checked)checked.checked=false;
  openImportedLabel?.({returnTo:'returns',onMatched:documentMatch=>{
    if(!dialog.open||view!=='label'||epoch!==generation||!access()||!privateViewCurrent(getContext().state,identity,{}))return 'Reopen this return with your employee PIN.';
    const incoming=documentMatch.pages.map(page=>page.trackingNumber),candidates=Object.keys(CARRIERS).filter(value=>incoming.every(number=>classifyReturnTracking(number).candidates.includes(value)));
    if(!candidates.length||carrier&&!candidates.includes(carrier))return 'Choose a file with labels for the same carrier as this return.';
    if(rows.some(number=>!incoming.includes(number)))return 'These pages do not match the boxes already in this return. Check the file or go back to review the boxes.';
    carrier=carrier||(candidates.length===1?candidates[0]:'');rows=[...rows,...incoming.filter(number=>!rows.includes(number))];
    labelDocument=documentMatch;dirty=true;labelView();say('Page matches added. Attach the labels and check every box before saving.');
    return null;
  }});
 }
 function labelView(){heading('label');body.append(back(),el('h3',editId?'Edit this saved return':'Scan the shipping label on each box'),el('p',editId?'Review the saved boxes and make any corrections. Check the physical labels again before saving your changes.':'The parcel must already have a readable prepaid carrier label attached. A retailer QR code is a different step.','rd-intro'));
  if(!labelDocument)body.append(btn('Print the customer’s label from a file','rd-import',matchLabelFile));
  else{
    body.append(el('p',`${labelDocument.pages.length} label page${labelDocument.pages.length===1?'':'s'} matched. Check the label on each physical box.`,'rd-note'));
    if(!editId)body.append(btn('Clear page matches','rd-clear-matches',()=>{labelDocument=null;confirmed=false;labelView();}));
  }
  const grid=el('div',undefined,'rd-grid');grid.append(select('rd-retailer','Return for',Object.entries(RETAILERS),retailer,v=>{retailer=v;dirty=true;uncheck();}),select('rd-carrier','Carrier printed on the label',[['','Choose the carrier'],...Object.entries(CARRIERS)],carrier,v=>{carrier=v;dirty=true;uncheck();}));body.append(grid);
  const scanForm=el('form',undefined,'rd-scan-form'),scanLabel=el('label','Scan or type the tracking number','rd-field'),scan=el('input');scan.id='rd-scan';scan.maxLength=150;scan.autocomplete='off';scan.spellcheck=false;scanLabel.append(scan);const add=btn('Add box','rd-add',()=>addScan(),true);scanForm.append(scanLabel,add);scanForm.addEventListener('submit',e=>{e.preventDefault();addScan();});scan.addEventListener('input',()=>{dirty=!!editId&&dirty||rows.length>0||!!scan.value.trim()||!!customer||!!note;});body.append(scanForm);
  scanForm.hidden=!!labelDocument;scan.disabled=!!labelDocument;add.disabled=!!labelDocument;
  const list=el('ol',undefined,'rd-boxes');list.id='rd-boxes';body.append(list);
  function drawRows(){list.replaceChildren();for(const[number,value]of rows.entries()){
    const row=el('li'),page=labelDocument?.pages.find(match=>match.trackingNumber===value);
    row.append(el('strong','Box '+(number+1)+(page?' · Page '+page.pageNumber:'')),el('span',value));
    if(!page){const remove=btn('Remove',null,()=>{clearFieldError();rows.splice(number,1);dirty=!!editId||rows.length>0||!!scan.value.trim()||!!customer||!!note;uncheck();drawRows();scan.focus();});remove.setAttribute('aria-label','Remove box '+(number+1));row.append(remove);}
    list.append(row);
  }count.textContent=rows.length?`${rows.length} box${rows.length===1?'':'es'} ready to check`:'No boxes added yet';}
  function addScan(){clearFieldError();say('');if(pending)return;const result=classifyReturnTracking(scan.value);if(result.kind!=='tracking'){showFieldError(result.message,'rd-scan');return;}if(rows.includes(result.normalized)){showFieldError('That box is already in this return. Scan the next box.','rd-scan');scan.select();return;}if(rows.length>=20){showFieldError('Receive up to 20 boxes at a time.','rd-scan');return;}if(carrier&&!result.candidates.includes(carrier)){showFieldError('This tracking format does not match the selected carrier. Check the carrier name and tracking number on the label.','rd-scan');return;}if(!carrier&&result.candidates.length===1){carrier=result.candidates[0];document.getElementById('rd-carrier').value=carrier;}rows.push(result.normalized);scan.value='';dirty=true;uncheck();drawRows();if(result.barcodeFormat)say(result.message);scan.focus();}
  const count=el('p','','rd-count');count.id='rd-count';body.append(count);
  const extra=el('details',undefined,'rd-extra');extra.append(el('summary','Customer name or staff note (optional)'),text('rd-customer','Customer name',customer,70,v=>{customer=v;dirty=true;}),text('rd-note','Staff note',note,1000,v=>{note=v;dirty=true;}));body.append(extra);
  const identity=signedName();if(!identity)body.append(text('rd-staff','Your initials or name',staffName,40,v=>staffName=v));else body.append(el('p','Receiving as '+identity,'rd-muted'));
  const check=el('label',undefined,'rd-check'),checked=el('input');checked.type='checkbox';checked.id='rd-label-checked';checked.checked=confirmed;checked.addEventListener('change',()=>{confirmed=checked.checked;});check.append(checked,el('span','I checked every box: the prepaid label is attached, and its carrier and tracking number match.'));body.append(check);
  function uncheck(){confirmed=false;const input=document.getElementById('rd-label-checked');if(input)input.checked=false;}
  body.append(btn(editId?'Save return changes':'Receive packages','rd-save',()=>run(receive),true),el('p','No new postage is bought. Any packing or print charges are collected separately in the register.','rd-muted'));
  document.getElementById('rd-save').disabled=!access();drawRows();queueMicrotask(()=>{if(!labelDocument)scan.focus();});
 }
 async function receive(){if(!access())throw Error('Connect to the store and sign in before receiving packages.');if(document.getElementById('rd-scan')?.value.trim())invalid('Choose Add box or press Enter to add this tracking number.','rd-scan');if(!rows.length)invalid('Scan at least one physical shipping label first.','rd-scan');if(!carrier)invalid('Choose the carrier printed on the label.','rd-carrier');if(!confirmed)invalid('Check the label on every box, then tick the confirmation.','rd-label-checked');if(!(signedName()||staffName).trim())invalid('Enter your initials or name.','rd-staff');pending={requestKey:crypto.randomUUID(),...(editId?{id:editId}:{}),retailer,carrier,trackingNumbers:[...rows],packageCount:rows.length,customerName:customer.trim(),note:note.trim(),staff:(signedName()||staffName).trim(),returnLabelConfirmed:true,...(labelDocument?{labelDocument:structuredClone(labelDocument)}:{})};await sendPending();}
 async function sendPending(){const token=generation;try{let result;if(pendingCheck){result=await api('/api/operations/returns/requests/'+pending.requestKey,undefined,'GET');if(token!==generation||!dialog.open||!access())return;}if(!result?.record)result=await api('/api/operations/returns',pending);if(token!==generation||!dialog.open||!access())return;if(!result?.record?.id)throw Error('The saved return reply could not be read.');record=result.record;pending=null;pendingCheck=false;dirty=false;rows=[];confirmed=false;receivedView();document.dispatchEvent(new CustomEvent('shipsimple:operations-changed'));}catch(error){if(token!==generation||!dialog.open||!access())return;if(error.status&&error.status<500){pending=null;pendingCheck=false;labelView();throw error;}pendingCheck=true;unknownView();say('The receive reply was interrupted. Check the saved result below before entering or receiving these boxes again.',true);}}
 function unknownView(){heading('unknown');body.append(el('h3','Check this return before continuing'),el('p','Your package list is kept here. Checking again uses the same receive request, so a successful first save is reused.','rd-intro'));for(const t of pending.trackingNumbers)body.append(el('p',t,'rd-tracking'));body.append(btn('Check saved return','rd-retry',()=>run(sendPending),true));}
 function receivedView(){heading('received');body.append(icon('receipt',48),el('h3',editId?'Return changes saved':'Packages received at the store'),el('p',`${record.packageCount} box${record.packageCount===1?'':'es'} · ${CARRIERS[record.carrier]} · ${RETAILERS[record.returnDetails?.retailer]||'Return'}`,'rd-intro'));
  if(record.receivedBy?.name)body.append(el('p','Received by: '+record.receivedBy.name,'rd-note'));
  const receiptActions=el('section',undefined,'rd-receipt-actions'),paper=select('rd-paper','Receipt paper',RECEIPT_PAPER_OPTIONS,receiptPaper,value=>{receiptPaper=value;saveReceiptPaper(getContext()?.state?.station?.id,value);});receiptActions.setAttribute('aria-label','Receipt and next return');receiptActions.append(paper,btn('Print drop-off receipt','rd-print',()=>printReceipt?.(record,document.getElementById('rd-paper').value),true),btn('Receive another return','rd-receive-another',()=>leave(()=>{reset();labelView();})));body.append(receiptActions);
  chargePanel=mountReturnCharges(body,{record,api,getContext,openRegister,getStaff:()=>signedName()||staffName,draft:feeDraft});feeDraft=null;
  for(const t of record.trackingNumbers)body.append(el('p',t,'rd-tracking'));body.append(el('p',editId?'The existing return record is updated. This does not receive another package, confirm carrier acceptance or issue a retailer refund.':'Saved once in the shared package records. This is a store custody record; it does not confirm carrier acceptance or a retailer refund.','rd-note'));
  body.append(btn('View package & carrier handoff','rd-record',()=>{const id=record.id,staff=signedName()||staffName;leave(()=>{dialog.close();openRecord?.(id,{staff});});}),btn('Back to returns','rd-home',()=>leave(home)));}
 function batchOwner(){
  const state=getContext()?.state,staff=state?.staff,station=state?.station||state?.register?.station;
  return JSON.stringify([staff?.enabled===true,staff?.current?.id??null,station?.id??station?.stationId??null,station?.deviceId??null,state?.practice?.id??!!state?.practice]);
 }
 function canReceiveBatch(){
  const state=getContext()?.state;
  return access()&&(!state.staff?.enabled||!!state.staff.current?.id)&&privateViewAllowed(state,{capability:'counter'});
 }
 function batchCurrent(){
  return !!batch&&dialog.open&&canReceiveBatch()&&batch.owner===batchOwner()
    &&privateViewCurrent(getContext().state,batch.identity,{capability:'counter'});
 }
 function batchView(){
  closeBatchReceipt();
  batch={owner:batchOwner(),identity:privateViewIdentity(getContext()?.state),items:[],hint:'',scan:'',customerName:'',note:'',groups:null};
  confirmed=false;dirty=false;renderBatchDraft();
 }
 function batchCheck(){
  const check=el('label',undefined,'rd-check'),checked=el('input');
  checked.type='checkbox';checked.id='rd-batch-checked';checked.checked=confirmed;
  checked.addEventListener('change',()=>{confirmed=checked.checked;});
  check.append(checked,el('span','I checked every physical box. Each prepaid label is attached and matches its carrier and tracking number.'));
  body.append(check);
 }
 function renderBatchDraft(){
  heading('batch');
  const {items}=batch;
  body.append(back(),el('h3','Quick batch drop-off (mixed carriers)'),el('p',`Scan up to ${MAX_BATCH_DROPOFF_BOXES} prepaid boxes, with up to ${MAX_BOXES_PER_CARRIER} per carrier. Each carrier saves separately and appears on one customer receipt.`,'rd-intro'));
  const scanForm=el('form',undefined,'rd-scan-form');
  const scanLabel=el('label','Scan tracking barcode','rd-field'),scan=el('input');
  scan.id='rd-batch-scan';scan.maxLength=150;scan.autocomplete='off';scan.spellcheck=false;scan.placeholder='Scan UPS, FedEx, USPS, or DHL barcode…';
  scanLabel.append(scan);
  scan.value=batch.scan;
  scan.addEventListener('input',()=>{batch.scan=scan.value;dirty=true;});
  const carrierPick=select('rd-batch-carrier','Carrier (auto-detects)',[['','Auto-detect carrier'],...Object.entries(CARRIERS)],batch.hint,v=>{batch.hint=v;});
  const addBtn=btn('Add box','rd-batch-add',()=>addBatchScan(),true);
  scanForm.append(scanLabel,carrierPick,addBtn);
  scanForm.addEventListener('submit',e=>{e.preventDefault();addBatchScan();});
  body.append(scanForm);
  const list=el('ol',undefined,'rd-boxes');list.id='rd-batch-boxes';
  const countLine=el('p','No boxes scanned yet','rd-count');countLine.id='rd-batch-count';
  body.append(list,countLine);
  const extra=el('details',undefined,'rd-extra');
  extra.open=!!(batch.customerName||batch.note);
  extra.append(el('summary','Customer name or note (optional)'),
    text('rd-batch-customer','Customer name',batch.customerName,70,v=>{batch.customerName=v;dirty=true;}),
    text('rd-batch-note','Staff note',batch.note,1000,v=>{batch.note=v;dirty=true;}));
  body.append(extra);
  const identity=signedName();if(!identity)body.append(text('rd-batch-staff','Your initials or name',staffName,40,v=>staffName=v));else body.append(el('p','Receiving as '+identity,'rd-muted'));
  batchCheck();
  const saveBtn=btn('Receive all boxes','rd-batch-save',()=>run(saveBatch),true);
  saveBtn.disabled=!canReceiveBatch();
  body.append(saveBtn);

  function drawBatch(){
    list.replaceChildren();
    const counts={};
    for(const[i,item]of items.entries()){
      counts[item.carrier]=(counts[item.carrier]||0)+1;
      const li=el('li');
      li.append(el('strong',`#${i+1} · ${CARRIERS[item.carrier]}`),el('span',item.trackingNumber));
      const rem=btn('Remove',null,()=>{
        clearFieldError();items.splice(i,1);confirmed=false;document.getElementById('rd-batch-checked').checked=false;
        dirty=!!(items.length||batch.scan||batch.customerName||batch.note);drawBatch();scan.focus();
      });
      rem.setAttribute('aria-label','Remove box '+(i+1));li.append(rem);list.append(li);
    }
    const breakdown=Object.entries(counts).map(([k,v])=>`${v} ${CARRIERS[k]}`).join(' · ');
    countLine.textContent=items.length?`${items.length} box${items.length===1?'':'es'} ready (${breakdown})`:'No boxes scanned yet';
  }
  function addBatchScan(){
    clearFieldError();say('');
    const result=classifyReturnTracking(scan.value);
    if(result.kind!=='tracking'){showFieldError(result.message,'rd-batch-scan');return;}
    const chosen=batch.hint||(result.candidates.length===1?result.candidates[0]:'');
    if(!chosen){showFieldError('This tracking number could match multiple carriers. Pick the carrier printed on the label, then click Add box.','rd-batch-carrier');return;}
    if(result.candidates?.length&&!result.candidates.includes(chosen)){showFieldError(`This tracking format does not match ${CARRIERS[chosen]}. Check the label.`,'rd-batch-scan');return;}
    const item={carrier:chosen,trackingNumber:result.normalized};
    // Test the proposed scan against the same limits as the final save.
    try{groupBatchDropoffs([...items,item]);}
    catch(error){showFieldError(error.message,'rd-batch-scan');scan.select();return;}
    items.push(item);
    scan.value='';batch.scan='';batch.hint='';document.getElementById('rd-batch-carrier').value='';
    confirmed=false;document.getElementById('rd-batch-checked').checked=false;
    dirty=true;drawBatch();scan.focus();
  }
  async function saveBatch(){
    if(!batchCurrent())throw Error('Connect to the store and sign in before receiving packages.');
    if(scan.value.trim())invalid('Add or clear the tracking number in the scan box first.','rd-batch-scan');
    if(!items.length)invalid('Scan at least one prepaid box first.','rd-batch-scan');
    if(!confirmed)invalid('Check every physical box and tick the confirmation box first.','rd-batch-checked');
    const staff=(signedName()||staffName).trim();
    if(!staff)invalid('Enter your initials or name.','rd-batch-staff');
    batch.groups=prepareBatchDropoffs(items,{customerName:batch.customerName,note:batch.note,staff});
    await finishBatch();
  }
  drawBatch();queueMicrotask(()=>scan.focus());
 }

 function batchStatus(){
  return batch.groups.map(({request,status})=>{
    const label={ready:'not sent',saved:'saved',unknown:'needs checking',rejected:'not received'}[status];
    return CARRIERS[request.carrier]+' '+label;
  }).join(' · ');
 }
 function batchProgressView(){
  heading('batch-progress');
  const unknown=batch.groups.some(group=>group.status==='unknown');
  body.append(back(),el('h3','Finish this drop-off'),el('p',batchStatus(),'rd-note'));
  for(const {request} of batch.groups){
    body.append(el('strong',CARRIERS[request.carrier]+' ('+request.packageCount+')'),
      ...request.trackingNumbers.map(t=>el('p',t,'rd-tracking')));
  }
  body.append(el('p','Saved boxes will stay on the package board. Only the remaining carriers will be received.','rd-muted'));
  if(!confirmed)batchCheck();
  body.append(btn(unknown?'Check saved boxes and finish':'Receive remaining boxes','rd-batch-retry',()=>run(finishBatch),true));
 }
 async function finishBatch(){
  if(!batchCurrent())throw Error('Connect to the store and sign in before receiving packages.');
  if(!confirmed)invalid('Check every physical box and tick the confirmation box first.','rd-batch-checked');
  const token=generation,groups=batch.groups;
  const current=()=>token===generation&&batchCurrent();
  try{
    await receiveBatchDropoffs(groups,{api,current,onSaved:()=>{
      say(batchStatus());
      document.dispatchEvent(new CustomEvent('shipsimple:operations-changed'));
    }});
  }catch(error){
    if(!current())return;
    if(groups.some(group=>group.status==='unknown')){
      batchProgressView();
      say('The receive reply was interrupted. Check the saved boxes here before entering them again.',true);
    }else{
      if(groups.some(group=>group.record))batchProgressView();
      else{batch.groups=null;renderBatchDraft();}
      throw error;
    }
    return;
  }
  if(!current())return;
  dirty=false;confirmed=false;batchReceivedView();
 }
 function batchReceivedView(){
    const savedRecords=batch.groups.map(group=>group.record);
    const {customerName,note,staff:who}=batch.groups[0].request;
    heading('batch-received');
    const total=savedRecords.reduce((n,r)=>n+r.packageCount,0);
    body.append(icon('receipt',48),el('h3',`${total} drop-off box${total===1?'':'es'} received`),el('p',savedRecords.map(r=>`${CARRIERS[r.carrier]}: ${r.packageCount}`).join(' · '),'rd-intro'));
    const actions=el('section',undefined,'rd-receipt-actions');
    const paper=select('rd-batch-paper','Receipt paper',RECEIPT_PAPER_OPTIONS,receiptPaper,v=>{receiptPaper=v;saveReceiptPaper(getContext()?.state?.station?.id,v);});
    const printConsolidated=btn('Print consolidated drop-off receipt','rd-batch-print',()=>{
      if(!batchCurrent()){suspend();return;}
      const settings=getContext()?.state?.settings||{};
      const addr=settings.origin?[...(settings.origin.streetLines||[]),[settings.origin.city,settings.origin.state,settings.origin.postalCode].filter(Boolean).join(', ')].filter(Boolean).join(' · '):'';
      const html=renderConsolidatedDropoffReceiptHtml({businessName:settings.businessName||'ToughShip',businessAddress:addr,staffName:who,customerName,note,records:savedRecords,paper:document.getElementById('rd-batch-paper')?.value||receiptPaper});
      closeBatchReceipt();
      const win=window.open('','_blank','width=480,height=720');
      if(!win){say('Allow pop-ups to print the consolidated drop-off receipt.',true);return;}
      receiptWindow=win;
      win.document.open();win.document.write(html);win.document.close();
      win.addEventListener('afterprint',()=>{if(receiptWindow===win)closeBatchReceipt();},{once:true});
      win.focus();setTimeout(()=>{
        if(receiptWindow!==win||win.closed)return;
        if(!batchCurrent()){closeBatchReceipt();return;}
        win.print();
      },150);
    },true);
    actions.append(paper,printConsolidated,btn('Start another batch','rd-batch-again',()=>leave(batchView)),btn('Back to returns','rd-home',()=>leave(home)));
    body.append(actions);
    for(const r of savedRecords){
      body.append(el('strong',`${CARRIERS[r.carrier]} (${r.packageCount})`),...r.trackingNumbers.map(t=>el('p',t,'rd-tracking')));
    }
  }
 function qrView(){let networkLookup=0;heading('qr');body.append(back(),el('h3','Read the drop-off name under the code'),el('p','The QR code only works through the approved system named in the customer’s return instructions. Choose that name below.','rd-intro'));body.append(select('rd-network','What does the return instruction say?',[['','Choose the name shown'],['ups-store','The UPS Store / UPS'],['fedex','FedEx'],['happyreturns','Happy Returns'],['usps','USPS Label Broker'],['other','Amazon / another location / not sure']],'',network));const area=el('section',undefined,'rd-network');area.id='rd-network-info';body.append(area,btn('I now have a shipping label','rd-have-label',labelView));network('');
  async function network(value){const lookup=++networkLookup;area.replaceChildren();if(!value){area.append(el('p','No package is received or code redeemed from this screen.','rd-muted'));return;}if(value==='fedex'){const identity=()=>JSON.stringify([getContext()?.state?.staff?.current?.id,getContext()?.state?.staff?.current?.signInKey,getContext()?.state?.station?.id]),who=identity(),epoch=generation;const current=()=>dialog.open&&area.isConnected&&networkLookup===lookup&&generation===epoch&&identity()===who;area.append(el('p','Checking this store’s saved QR program…'));let saved=null;try{const fresh=await api('/api/carrier-programs/shortcuts',undefined,'GET');if(!current())return;saved=fresh.shortcuts?.fedex;}catch{if(!current())return;}area.replaceChildren();if(saved?.qr)area.append(el('p','Owner-recorded QR approval for this store. Confirm the customer’s return instructions name this program.'),el('p','Recorded returns system: '+(saved.qrSystem||'Check the owner’s program record')),link(saved.qr.label,saved.qr.url));else area.append(el('p',saved?.qrStatus==='needs_review'?'The store address changed. Ask the owner to review its QR approval.':saved?.qrStatus==='not_approved'?'This store has recorded that this QR program is not approved. Follow the location in the customer’s instructions.':'QR approval is unknown here. Use the system and link in this store’s approval email.'));area.append(el('h3','FedEx QR returns'),el('p','Use this store’s approved returns system. If it uses RetailShip, open the link in its approval email. A FASCnet login alone does not confirm QR-return approval.'),link('Open FASCnet shipping tools','https://fascnet.com/application/about_fasc/shipping_automations.php'),el('p','After the approved tool prints the label, attach it and use A shipping label here.'));}else if(value==='usps'){area.append(el('h3','Download the prepaid USPS label'),el('p','USPS Label Broker can retrieve an existing label with the Label ID and sender ZIP code. Enter those directly on the official USPS page.'),link('Open USPS Label Broker','https://tools.usps.com/label-broker.htm'),el('p','Download the label, use Print an existing label, then attach and scan it here.'),btn('Print an existing label','rd-broker-print',()=>{confirmed=false;openImportedLabel?.({returnTo:'returns'});}));}else if(value==='ups-store'){area.append(el('h3','Use the location selected for this return'),el('p','A code for The UPS Store does not automatically work at an independent UPS drop-off or Access Point. Use your approved UPS returns system if this store is authorized; otherwise help the customer find the location named in the instructions.'),link('Open UPS return instructions','https://www.ups.com/us/en/support/shipping-support/print-shipping-labels/how-to-write-address/how-to-return-a-package'));}else if(value==='happyreturns'){area.append(el('h3','Happy Returns needs an approved Return Bar'),el('p','An enrolled location uses the Happy Returns provider app. ToughShip cannot redeem that code or confirm a refund. Follow the location in the customer’s instructions.'),link('Find a Happy Returns location','https://locations.happyreturns.com/'));}else{area.append(el('h3','Check the customer’s return instructions'),el('p','Amazon and other retailers may name a particular store or return network. Follow that location or ask the customer to check for a printable shipping-label option. Do not accept an unsupported QR code as a paid shipping label.'));}area.append(el('p','Not received yet. No shipping label or refund has been created here.','rd-note'));}
 }
 function startView(){heading('start');body.append(back(),el('h3','Start with the customer’s retailer'),el('p','On their own phone, the customer opens their order and requests a return. They choose the available method and show you the resulting instructions.','rd-intro'),link('Amazon return help','https://www.amazon.com/returns'),link('Walmart return help','https://www.walmart.com/returns'),link('Target return help','https://www.target.com/returns'),el('p','No customer password is needed in ToughShip. Return eligibility, deadlines and refunds are decided by the retailer.','rd-muted'),btn('They have a shipping label now',null,labelView,true),btn('They have a QR code now',null,qrView));}
 function history(){
  heading('history');
  const headingRow=el('div',undefined,'rd-history-heading');
  headingRow.append(back(),el('h3','Saved returns'));
  body.append(headingRow);
  const form=el('form',undefined,'rd-history-form');
  const label=el('label','Tracking number or customer name','rd-field');
  const input=el('input');
  input.id='rd-history-query';
  input.type='search';
  input.maxLength=120;
  input.autocomplete='off';
  input.placeholder='Scan a label or type a name';
  label.append(input);
  const submit=btn('Find return','rd-find',null);
  submit.type='submit';
  form.append(label,submit);
  const status=el('p',undefined,'rd-muted');
  status.id='rd-history-status';
  status.setAttribute('role','status');
  const results=el('div',undefined,'rd-history-results');
  results.id='rd-history-results';
  body.append(form,status,results);

  // Keep navigation and the scanner available while the read is in flight.
  // Editing the query immediately retires its buttons and pending response.
  let sequence=0;
  function resetResults(){
    sequence++;
    results.replaceChildren();
    say('');
    dialog.setAttribute('aria-busy','false');
    status.textContent=input.value.trim()?'Press Enter or choose Find return to search.':'Press Enter to show all saved returns.';
  }
  async function find(){
    resetResults();
    if(!access()){
      status.textContent='Open the connected Windows app and sign in to find saved returns.';
      return;
    }
    const query=input.value.trim(),request=sequence,identity=privateViewIdentity(getContext().state);
    const active=()=>request===sequence&&dialog.open&&form.isConnected;
    const current=()=>active()&&access()&&privateViewCurrent(getContext().state,identity);
    status.textContent='Finding saved returns…';
    dialog.setAttribute('aria-busy','true');
    try{
      const data=await api('/api/operations/search',{query,includeClosed:true,returnsOnly:true});
      if(!current())return;
      const shown=data.records.length;
      status.textContent=!shown?'No saved returns match. Try a tracking number or customer name.':
        data.total>shown?'Showing '+shown+' of '+data.total+' returns. Narrow your search to see more.':
        shown+' saved return'+(shown===1?'':'s');
      for(const item of data.records){
        const open=btn('',null,()=>{dialog.close();openRecord?.(item.id);});
        const state=item.status==='cancelled'?'Cancelled':item.status==='handed_over'?'Handed over':'Received';
        const retailer=RETAILERS[item.returnDetails?.retailer]||'Return';
        const title=el('strong',[item.customerName,retailer].filter(Boolean).join(' · '));
        const summary=el('span',[state,CARRIERS[item.carrier],item.packageCount+' box'+(item.packageCount===1?'':'es'),new Date(item.createdAt).toLocaleString()].join(' · '));
        open.append(title,summary,el('span',item.trackingNumbers.join(' · ')));
        results.append(open);
      }
    }catch(error){
      if(!current())return;
      results.replaceChildren();
      status.textContent='Search failed. Press Enter or choose Find return to retry.';
      say(error.message||'Saved returns could not be loaded.',true);
    }finally{
      if(active())dialog.setAttribute('aria-busy','false');
    }
  }
  input.addEventListener('input',resetResults);
  form.addEventListener('submit',event=>{
    event.preventDefault();
    input.focus();
    input.select();
    void find();
  });
  input.focus({preventScroll:true});
  void find();
 }
 async function open(options={}){
  if(dialog.open||busy){
    if(options.tracking&&dialog.open)say('Finish the current return before scanning another label.');
    return;
  }
  if(!options.record&&(suspended||batchDrafts.has(batchOwner()))){
    resume();
    if(options.tracking&&dialog.open)say('Your unfinished return is kept. Finish it before scanning another label.');
    return;
  }
  if(options.tracking){
    if(local()&&!canReceiveBatch())return;
    const scan=classifyReturnTracking(options.tracking);
    generation++;reset();dialog.showModal();
    const hint=String(options.carrier||'').toLowerCase();
    carrier=scan.candidates.includes(hint)?hint:scan.candidates.length===1?scan.candidates[0]:'';
    retailer='other';labelView();
    const input=document.getElementById('rd-scan');
    input.value=scan.normalized||String(options.tracking);dirty=true;
    if(scan.kind!=='tracking')showFieldError(scan.message,'rd-scan');
    else say('Check the carrier and tracking number on the label, then choose Add box.');
    return;
  }
  suspended=null;generation++;reset();dialog.showModal();const saved=options.record;if(saved?.returnDetails&&options.fees){record=saved;receivedView();if(saved.status==='cancelled'){body.querySelector('h3').textContent='Saved return charges';const intro=body.querySelector('.rd-note');if(intro)intro.textContent='This receive record was cancelled. Its saved sale is kept for review; cancellation does not refund printing or packing charges.';}return;}if(saved?.returnDetails){editId=saved.id;rows=[...saved.trackingNumbers];carrier=saved.carrier;retailer=saved.returnDetails.retailer;customer=saved.customerName||'';note=saved.note||'';labelDocument=saved.returnDetails.labelDocument||null;labelView();document.getElementById('rd-save').textContent='Save return changes';}else home();}
 dialog.addEventListener('cancel',e=>{e.preventDefault();leave(()=>dialog.close());});dialog.addEventListener('close',()=>{if(dialog.open){suspending=false;return;}generation++;reset();staffName='';body.replaceChildren();if(suspending)suspending=false;else suspended=null;});
 dialog.addEventListener('focusin',event=>{if(body.contains(event.target)&&event.target.matches('input,select,textarea'))lastEdited=event.target;});
 for(const type of ['input','change'])dialog.addEventListener(type,event=>{if(body.contains(event.target)&&invalidInput)clearFieldError();});
 document.addEventListener('shipsimple:return-access-ended',suspend);
 document.addEventListener('shipsimple:suspend-task',event=>{if(event.detail?.dialogId==='returns-dialog')suspend();});
 document.addEventListener('shipsimple:resume-task',event=>{if(event.detail?.dialogId==='returns-dialog')resume();});
 for(const name of ['shipsimple:staff','shipsimple:state'])document.addEventListener(name,()=>{
  refreshIdentity();
  if(dialog.open&&(getContext()?.state?.staff?.signInRequired||batch&&batch.identity&&!batchCurrent()))suspend();
 });
 return {open};
}
