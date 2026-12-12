import {downloadLocalFile} from './local-file-download.mjs';
import {icon} from './counter-icons.mjs';
import {privateViewAllowed, privateViewIdentity} from './private-view-scope.mjs';
import {formatMoney} from './quote-core.mjs';
// A legal1000-row export repeats invoice and matched-receipt text beyond the import size.
export const CARRIER_BILL_DOWNLOAD_MAX_BYTES=2*1024*1024;
const make=(tag,text,css)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);if(css)node.className=css;return node;};
const names={fedex:'FedEx',ups:'UPS',usps:'USPS',dhl:'DHL'},money=formatMoney;let current;
export const openCarrierBilling=()=>current?.open();
export function initCarrierBillingUI({api,getContext,refreshContext}={}){
 if(current)return current;if(typeof api!=='function'||typeof getContext!=='function')throw TypeError('Carrier bills need the local store connection.');
 const style=make('link');style.rel='stylesheet';style.href=new URL('./carrier-billing-ui.css',import.meta.url).href;document.head.append(style);
 const dialog=make('dialog',undefined,'cb-dialog');dialog.id='carrier-billing-dialog';dialog.setAttribute('aria-labelledby','cb-title');const heading=make('header',undefined,'cb-head'),copy=make('div'),title=make('h2','Carrier bills');title.id='cb-title';title.tabIndex=-1;copy.append(make('p','OWNER TOOLS','cb-kicker'),title);const close=button('Close',()=>leave(()=>dialog.close()));close.id='cb-close';heading.append(copy,close);
 const message=make('p',undefined,'cb-message');message.id='cb-message';message.setAttribute('role','status');message.hidden=true;const guard=make('section',undefined,'cb-guard');guard.id='cb-leave';guard.hidden=true;guard.setAttribute('role','alert');const body=make('div',undefined,'cb-body');body.id='cb-body';dialog.append(heading,message,guard,body);document.body.append(dialog);
 let busy=false,generation=0,operation=0,timer,draft=null,review=null,dirty=false,pendingLeave,commitAttempt=null,voidAttempt=null,currentBill=null;
 const context=()=>getContext()?.state||{},owner=()=>privateViewAllowed(context(),{owner:true});
 let clerk,scope;
 function employee(){
  const {staff={},station={}}=context();
  return JSON.stringify([station.id,station.deviceId,staff.signInRequired,staff.current?.id,
    staff.current?.signInKey,staff.current?.signedInAt]);
 }
 function checkEmployee(){
  if(clerk===employee())return false;
  clerk=employee();
  draft=review=commitAttempt=voidAttempt=null;
  dirty=false;
  return true;
 }
 const call=(route,payload,method='POST')=>api('/api/carrier-billing'+route,payload,method,{timeoutMs:120000});
 function button(text,action,primary=false,picture){const node=make('button',undefined,'cb-button'+(primary?' cb-primary':''));node.type='button';if(picture)node.append(icon(picture,21));node.append(make('span',text));if(action)node.addEventListener('click',action);return node;}
 function say(text,error=false){message.textContent=text||'';message.hidden=!text;message.classList.toggle('cb-error',error);message.setAttribute('role',error?'alert':'status');}
 function lock(value){busy=value;dialog.setAttribute('aria-busy',String(value));for(const node of dialog.querySelectorAll('button,input,select,textarea')){if(value){if(!node.hasAttribute('data-cb-disabled'))node.dataset.cbDisabled=String(node.disabled);node.disabled=true;}else if(node.hasAttribute('data-cb-disabled')){node.disabled=node.dataset.cbDisabled==='true';delete node.dataset.cbDisabled;}}}
 function fresh(seq){return seq===generation&&dialog.open&&owner()&&scope===privateViewIdentity(context());}
 function begin(){generation++;scope=owner()?privateViewIdentity(context()):null;guard.hidden=true;pendingLeave=null;body.replaceChildren();say('');dialog.scrollTop=0;return generation;}
 function schedule(){clearTimeout(timer);if(!dialog.open||!owner())return;const limits=[context().manager?.expiresAt,context().staff?.current?.expiresAt].filter(Number.isFinite),until=Math.min(...limits);if(Number.isFinite(until))timer=setTimeout(()=>{if(dialog.open&&!owner())locked();else schedule();},Math.max(10,Math.min(until-Date.now()+10,2147483647)));}
 function locked(){checkEmployee();operation++;begin();scope=null;review=null;currentBill=null;body.append(icon('lock',48),make('h3','Unlock owner tools to continue'));const staff=context().staff;
  if(staff?.identityRequired&&staff.signInRequired){body.append(make('p','Choose your name and enter your employee PIN first. Then unlock this owner tool.'),button('Sign in to the register',()=>document.getElementById('staff-switch')?.click(),true,'customers'));lock(false);return;}
  body.append(make('p','Enter the owner PIN to review carrier invoices. Unfinished invoice details stay in this window; review them again before saving.'));const unlockForm=make('form',undefined,'cb-unlock'),pin=field('Owner PIN or owner password','cb-owner-pin',{type:'password',max:128,required:true}),submit=button('Unlock carrier bills',null,true,'lock');pin.input.autocomplete='current-password';submit.id='cb-owner-unlock';submit.type='submit';unlockForm.append(pin.label,submit);unlockForm.addEventListener('submit',async event=>{event.preventDefault();if(busy||!unlockForm.reportValidity())return;lock(true);const own=++operation;try{await api('/api/unlock',{pin:pin.input.value});pin.input.value='';await refreshContext?.();if(own!==operation||!dialog.open)return;if(!owner())return locked();schedule();if(dirty&&draft)form();else await list();}catch(error){if(own===operation&&dialog.open)say(error.message||'Owner access could not be opened. Check the PIN and try again.',true);}finally{pin.input.value='';if(own===operation&&dialog.open)lock(false);}});body.append(unlockForm);say('Carrier invoice details are hidden while owner access is locked.');lock(false);pin.input.focus();
 }
 async function run(work){if(busy)return;if(!owner())return locked();lock(true);const own=++operation;try{await work(own);}catch(error){if(own!==operation||!dialog.open)return;if(error.status===401||error.status===403||!owner())return locked();say(error.message||'This invoice action could not be confirmed. Check saved carrier bills before trying again.',true);message.scrollIntoView({block:'nearest'});}finally{if(dialog.open&&own===operation)lock(false);}}
 function leave(action){if(busy)return;if(!dirty){action();return;}pendingLeave=action;guard.replaceChildren(make('h3','Keep this unfinished invoice?'),make('p','These invoice details have not been saved. Keep reviewing, or leave without saving them.'));const actions=make('div',undefined,'cb-actions');actions.append(button('Keep reviewing',()=>{guard.hidden=true;pendingLeave=null;},true),button('Leave without saving',()=>{const next=pendingLeave;draft=review=commitAttempt=null;dirty=false;guard.hidden=true;pendingLeave=null;next?.();}));guard.append(actions);guard.hidden=false;guard.scrollIntoView({block:'nearest'});actions.querySelector('button').focus();}
 const download=(route,text)=>button(text,()=>run(async()=>{const seq=generation;const started=await downloadLocalFile('/api/carrier-billing'+route,{expectedTypes:['text/csv'],maxBytes:CARRIER_BILL_DOWNLOAD_MAX_BYTES,timeoutMs:20000,isCurrent:()=>fresh(seq)});if(started&&fresh(seq))say('Download started. Open your browser’s Downloads to use the file.');}),false,'download');
 const panel=(title,text)=>{const value=make('section',undefined,'cb-panel');if(title)value.append(make('h3',title));if(text)value.append(make('p',text,'cb-note'));return value;};
 function field(text,id,{value='',type='text',options,required=false,max=100}={}){const label=make('label',text,'cb-field'),input=make(options?'select':'input');input.id=id;if(options)for(const [value,text]of options)input.append(new Option(text,value));else{input.type=type;input.maxLength=max;input.autocomplete='off';}input.value=value;input.required=required;label.append(input);return {label,input};}
 function check(text,id){const label=make('label',undefined,'cb-check'),input=make('input');input.type='checkbox';input.id=id;label.append(input,make('span',text));return {label,input};}
 function totals(value){const list=make('dl',undefined,'cb-totals');for(const [label,key]of [['Charges','chargeCents'],['Tax','taxCents'],['Credits','creditCents'],['Invoice total','netCents']]){const row=make('div');row.append(make('dt',label),make('dd',money(value[key])));list.append(row);}return list;}
 async function list(){const seq=begin(),data=await call('',undefined,'GET');if(!fresh(seq))return;body.append(make('p','Compare a carrier invoice with saved shipping packages. This records what you reviewed; it does not pay the carrier or issue a refund.','cb-note'));const actions=make('div',undefined,'cb-actions');actions.append(button('Add a carrier invoice',()=>{draft=null;form();},true,'add'),button('Refresh saved invoices',()=>run(list),false,'refresh'));body.append(actions);if(!data.bills.length){const empty=panel('Start with your first carrier invoice','Download the template, enter the invoice lines, then check the matching shipments.');empty.prepend(icon('receipt',48));empty.append(download('/template','Download blank invoice template'));body.append(empty);}else for(const value of data.bills){const row=make('article',undefined,'cb-saved-row'),label=make('div');label.append(make('h3',`${names[value.carrier]} · ${value.invoiceNumber}`),make('p',`${value.invoiceDate} · ${value.lineCount} invoice lines${value.voided?' · Import cancelled':''}`,'cb-small'));if(value.unmatchedLineCount||value.partialShipmentCount)label.append(make('p',`${value.unmatchedLineCount} unmatched lines · ${value.partialShipmentCount} shipments with only some boxes shown`,'cb-attention'));row.append(label,make('strong',money(value.totals.netCents),'cb-money'),button('Open invoice',()=>run(()=>detail(value.id))));body.append(row);}if(busy)lock(true);}
 function today(){try{return new Intl.DateTimeFormat('en-CA',{timeZone:context().settings?.origin?.timeZone||'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}catch{return new Date().toISOString().slice(0,10);}}

 function form(){begin();review=null;currentBill=null;draft??={carrier:'ups',invoiceNumber:'',invoiceDate:today(),currency:'USD',csv:'',fileName:''};body.append(button('Back to saved invoices',()=>leave(()=>run(list)),false,'back'));const intro=panel('1. Add the invoice details','Use the invoice from your carrier account. Amounts in this tool are US dollars.');const fields=make('div',undefined,'cb-grid'),carrier=field('Carrier','cb-carrier',{value:draft.carrier,options:Object.entries(names),required:true}),number=field('Invoice number','cb-number',{value:draft.invoiceNumber,max:80,required:true}),date=field('Invoice date','cb-date',{value:draft.invoiceDate,type:'date',required:true});fields.append(carrier.label,number.label,date.label);intro.append(fields);const form=make('form');form.id='cb-form';form.append(intro);
  const fileSection=panel('2. Choose your invoice spreadsheet','Use the four-column template. Enter one carrier invoice per file. This tool does not read a carrier PDF or guess another spreadsheet’s columns.');const steps=make('ol',undefined,'cb-steps');for(const text of ['Download the blank template and open it in Excel.','Keep tracking numbers as Text to preserve leading zeros.','Enter charge or tax with a positive amount. Enter credit with a negative amount, such as -2.00.','Save as CSV, then choose that file below.'])steps.append(make('li',text));fileSection.append(download('/template','Download blank invoice template'),steps);const file=field('Choose the completed CSV file','cb-file',{type:'file'});file.input.accept='.csv,text/csv';const chosen=make('p',draft.fileName?'Selected file: '+draft.fileName:'No file selected yet.','cb-small');chosen.id='cb-file-name';fileSection.append(file.label,chosen);form.append(fileSection);const save=button('Review amounts & match packages',null,true,'compare');save.id='cb-review';save.type='submit';form.append(save);body.append(form);
  chosen.setAttribute('role','status');
  file.input.setAttribute('aria-describedby',chosen.id);
  function update(){
   draft.carrier=carrier.input.value;
   draft.invoiceNumber=number.input.value;
   draft.invoiceDate=date.input.value;
   dirty=true;
   commitAttempt=null;
  }
  for(const field of [carrier.input,number.input,date.input])field.addEventListener('input',update);

  // A replacement invalidates the previous file immediately, even if reading
  // the new file fails or the owner locks the screen during the read.
  function changeFile(){
   const selected=file.input.files[0];
   draft.csv=draft.fileName='';
   chosen.textContent=selected?'Selected file: '+selected.name:'Choose an invoice CSV before reviewing.';
   dirty=true;
   commitAttempt=null;
   clearFile.hidden=!selected;
   save.disabled=!selected;
  }
  const clearFile=button('Remove selected file',()=>{
   file.input.value='';
   changeFile();
   file.input.focus();
  });
  clearFile.hidden=save.disabled=!draft.csv;
  fileSection.append(clearFile);
  file.input.addEventListener('change',changeFile);
  form.addEventListener('submit',event=>{
   event.preventDefault();
   if(!form.reportValidity())return;
   run(async()=>{
    update();
    const seq=generation,selected=file.input.files[0];
    if(selected){
     if(selected.size>512*1024)throw Error('Choose a CSV file smaller than 512 KB. Split a larger invoice into supported sections with separate invoice references.');
     const csv=await selected.text();
     if(!fresh(seq)||file.input.files[0]!==selected)return;
     draft.csv=csv;
     draft.fileName=selected.name;
    }
    if(!draft.csv)throw Error('Choose your completed CSV file first.');
    const result=await call('/preview',{carrier:draft.carrier,invoiceNumber:draft.invoiceNumber.trim(),invoiceDate:draft.invoiceDate,currency:'USD',csv:draft.csv});
    if(!fresh(seq))return;
    review=result;
    reviewPage();
   });
  });
  if(busy)lock(true);else number.input.focus();
 }
 function coverage(groups){const section=panel('Box coverage','A carrier can bill extra charges or credits later. Even when every box appears here, this is not a final profit calculation.');if(!groups.length)section.append(make('p','No invoice lines are linked to a saved shipment yet.'));for(const group of groups)section.append(make('p',`Shipment ${group.shipmentId.slice(0,8)} · ${group.representedBoxes.length} of ${group.packageCount} boxes shown${group.coverage==='partial_boxes'?' — only part of this shipment is on this invoice':''}`,'cb-small'));return section;}
 function reviewPage(){begin();dirty=true;body.append(button('Back to invoice details',()=>form(),false,'back'),make('h3','Check this invoice before saving'),make('p',`${names[review.carrier]} · Invoice ${review.invoiceNumber} · ${review.invoiceDate}`,'cb-note'));const selections={},rows=make('section',undefined,'cb-charge-list'),coverageView=make('div');coverageView.id='cb-review-coverage';function updateCoverage(){const groups=new Map();for(const row of review.rows){const choice=selections[row.rowId],match=choice?row.candidates.find(value=>value.shipmentId===choice.shipmentId&&value.sequenceNumber===choice.sequenceNumber):row.matchStatus==='matched'?row.candidates[0]:null;if(!match)continue;let group=groups.get(match.shipmentId);if(!group){group={shipmentId:match.shipmentId,packageCount:match.packageCount,representedBoxes:[]};groups.set(match.shipmentId,group);}if(!group.representedBoxes.includes(match.sequenceNumber))group.representedBoxes.push(match.sequenceNumber);}const values=[...groups.values()].map(value=>({...value,coverage:value.representedBoxes.length===value.packageCount?'all_boxes_represented':'partial_boxes'}));coverageView.replaceChildren(coverage(values));if(!values.length&&review.rows.some(row=>row.matchStatus==='ambiguous'))coverageView.querySelector('p:last-child').textContent='Choose the matching packages above to show box coverage.';}rows.setAttribute('aria-label','Invoice charges and matching packages');
  for(const row of review.rows){const card=make('article',undefined,'cb-charge'),description=make('div');description.append(make('strong',row.description),make('p',row.trackingNumber||'No tracking number entered','cb-tracking'),make('small',row.chargeType==='tax'?'Tax':row.chargeType==='credit'?'Carrier invoice credit':'Carrier charge'));card.append(description,make('strong',money(row.amountCents),'cb-money'));const match=make('div',undefined,'cb-match');if(row.matchStatus==='matched'){const source=row.candidates[0];match.append(icon('check',21),make('span',`Matched to box ${source.sequenceNumber} of ${source.packageCount}${source.receiptNumber?' · '+source.receiptNumber:''}`));}else if(row.matchStatus==='ambiguous'){const choose=field('More than one package has this tracking number. Choose the correct one.','cb-match-'+row.rowId,{options:[['','Choose the saved package'],...row.candidates.map((value,index)=>[String(index),`Box ${value.sequenceNumber} of ${value.packageCount} · ${value.receiptNumber||value.shipmentId.slice(0,8)}`])],required:true});choose.input.setAttribute('aria-label','Choose saved package for '+row.description+' ('+row.rowId+')');choose.input.addEventListener('change',()=>{const candidate=row.candidates[Number(choose.input.value)];if(choose.input.value!==''&&candidate)selections[row.rowId]={shipmentId:candidate.shipmentId,sequenceNumber:candidate.sequenceNumber};else delete selections[row.rowId];
      confirmed.input.checked=false;
      commitAttempt=null;
      updateCoverage();
      enable();});match.append(choose.label);}else{match.classList.add('cb-attention');match.append(icon('help',21),make('span','No matching saved package. Check the tracking number. You can keep this as an unmatched invoice line after reviewing it.'));}card.append(match);rows.append(card);}body.append(rows,coverageView);const footer=make('section',undefined,'cb-review-footer');footer.append(totals(review.totals));const unmatched=review.rows.filter(row=>row.matchStatus==='unmatched').length,unmatchedCheck=unmatched?check(`I checked the ${unmatched} unmatched ${unmatched===1?'line':'lines'}. Keep them without a saved shipment link.`,'cb-unmatched-reviewed'):null,confirmed=check('The invoice number, charges, credits and matching packages above are correct. Save this reviewed invoice.','cb-confirmed');if(unmatchedCheck)footer.append(unmatchedCheck.label);footer.append(confirmed.label,make('p','Saving does not charge a customer, pay the carrier or issue any refund. Original shipments and receipts stay unchanged.','cb-small'));const save=button('Save reviewed invoice',()=>run(async()=>{if(!confirmed.input.checked)throw Error('Check the invoice review box first.');const payload={previewToken:review.previewToken,confirmed:true,reviewedUnmatched:unmatchedCheck?.input.checked===true,matches:selections},fingerprint=JSON.stringify(payload);if(commitAttempt?.fingerprint!==fingerprint)commitAttempt={fingerprint,requestId:crypto.randomUUID()};const seq=generation,result=await call('/commit',{requestId:commitAttempt.requestId,...payload});if(!fresh(seq))return;dirty=false;draft=review=commitAttempt=null;await detail(result.bill.id,'Carrier invoice saved. Original shipments and receipts were kept.');}),true,'check');save.id='cb-save';function enable(){
    const pending=review.rows.some(row=>row.matchStatus==='ambiguous'&&!selections[row.rowId]);
    confirmed.input.disabled=pending;
    save.disabled=pending||!confirmed.input.checked||!!unmatchedCheck&&!unmatchedCheck.input.checked;
  }
  updateCoverage();confirmed.input.addEventListener('change',enable);unmatchedCheck?.input.addEventListener('change',enable);enable();footer.append(save);body.append(footer);if(busy)lock(true);}
 async function detail(id,success){const seq=begin(),data=await call('/'+id,undefined,'GET');if(!fresh(seq))return;currentBill=data.bill;dirty=false;if(success)say(success);body.append(button('Back to saved invoices',()=>run(list),false,'back'),make('h3',`${names[data.bill.carrier]} · ${data.bill.invoiceNumber}`),make('p',`${data.bill.invoiceDate} · Saved by ${data.bill.actor.name} · ${data.bill.stationName}`,'cb-small'));if(data.summary.voided)body.append(make('p','This local import was cancelled. Its original history is kept; no carrier or customer refund was issued.','cb-attention'));body.append(totals(data.bill.totals),coverage(data.bill.coverage));const lines=make('div',undefined,'cb-charge-list');for(const row of data.bill.rows){const card=make('article',undefined,'cb-charge');card.append(make('div'),make('strong',money(row.amountCents),'cb-money'));card.firstChild.append(make('strong',row.description),make('p',row.trackingNumber||'No tracking number','cb-tracking'),make('p',row.match?`Box ${row.match.sequenceNumber} of ${row.match.packageCount} · ${row.match.receiptNumber||'Saved shipment'}`:'Unmatched invoice line','cb-small'));lines.append(card);}body.append(lines,download('/'+id+'/export','Download invoice spreadsheet'));for(const value of data.voids)body.append(make('p','Import cancelled by '+value.actor.name+': '+value.reason,'cb-small'));
  if(!data.summary.voided){const options=make('details',undefined,'cb-cancel-import');options.append(make('summary','Entered the wrong invoice? Cancel this local import'));const form=make('form'),reason=field('Reason for cancelling this import','cb-void-reason',{required:true,max:300}),confirm=check('Keep the original history and mark this local import cancelled. This does not cancel or refund the carrier invoice.','cb-void-confirmed'),submit=button('Cancel this local import',null);submit.id='cb-void';submit.type='submit';
    reason.input.addEventListener('input',()=>{confirm.input.checked=false;voidAttempt=null;});form.append(make('p','After cancelling, you can import the corrected invoice. The earlier version stays in the saved history.','cb-small'),reason.label,confirm.label,submit);form.addEventListener('submit',event=>{event.preventDefault();if(!form.reportValidity())return;run(async()=>{if(!confirm.input.checked)throw Error('Check the cancellation box first.');const payload={reason:reason.input.value.trim(),confirmed:true},fingerprint=JSON.stringify([id,payload]);if(voidAttempt?.fingerprint!==fingerprint)voidAttempt={fingerprint,requestId:crypto.randomUUID()};const seq=generation;await call('/'+id+'/void',{requestId:voidAttempt.requestId,...payload});if(fresh(seq)){voidAttempt=null;await detail(id,'Local import cancelled. Its history is kept. No refund was issued.');}});});options.append(form);body.append(options);}if(busy)lock(true);
 }
 function resetView(){clearTimeout(timer);scope=null;generation++;operation++;lock(false);body.replaceChildren();say('');}
 dialog.addEventListener('cancel',event=>{event.preventDefault();leave(()=>dialog.close());});dialog.addEventListener('close',()=>{if(!dialog.open)resetView();});
 document.addEventListener('shipsimple:owner-activity',()=>{if(dialog.open&&owner())schedule();});for(const event of ['shipsimple:state','shipsimple:manager','shipsimple:staff'])document.addEventListener(event,()=>{if(!dialog.open)return;
   const changed=checkEmployee();
   if(changed||!owner()||(scope&&scope!==privateViewIdentity(context())))locked();
   else schedule();});
 current={async open(){if(dialog.open||busy)return;resetView();checkEmployee();dialog.showModal();title.focus();if(!getContext()?.state||!owner())return locked();const seq=generation;await refreshContext?.();if(seq!==generation||!dialog.open)return;if(checkEmployee()||!owner())return locked();schedule();if(dirty&&draft)form();else await run(list);},close:()=>leave(()=>dialog.close())};return current;
}
