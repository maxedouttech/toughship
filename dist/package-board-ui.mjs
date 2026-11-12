import {icon} from './counter-icons.mjs';
import {initCarrierPickupScan} from './pickup-scan-ui.mjs';
import {privateViewIdentity} from './private-view-scope.mjs';
import {trackingStatusLabel} from './tracking-ui.mjs';
import {createReceiptLogo,waitForReceiptLogo} from './receipt-branding-ui.mjs';
import {RECEIPT_PAPER_OPTIONS,savedReceiptPaper,saveReceiptPaper,prepareReceiptPaper,clearReceiptPaper} from './receipt-paper.mjs';

const names={ups:'UPS',fedex:'FedEx',usps:'USPS',dhl:'DHL Express',other:'Other carrier'},el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;},count=n=>`${n} ${n===1?'box':'boxes'}`,when=value=>new Date(value).toLocaleString();
let instance;
export const openPackageBoard=options=>instance?.open(options);
export function initPackageBoardUI({api,getContext=()=>({}),openIntake,openMail,openShipment,openCarrierPaperwork}={}){
 if(instance)return instance;if(typeof api!=='function')throw Error('Package lists need the store connection.');
 const style=el('link');style.rel='stylesheet';style.href='./package-board-ui.css';document.head.append(style);
 const dialog=el('dialog',undefined,'pkg-dialog');dialog.id='package-board-dialog';dialog.setAttribute('aria-labelledby','pkg-title');
 const header=el('header',undefined,'pkg-header'),heading=el('div',undefined,'pkg-heading'),title=el('h2','Packages in store');title.id='pkg-title';title.tabIndex=-1;title.dataset.noCounterIcons='true';heading.append(el('p','PACKAGE DESK','pkg-kicker'),title);const headerPicture=el('span',undefined,'pkg-header-picture');headerPicture.append(icon('truck',32));
 const back=button('Back to counter',()=>{if(!busy)dialog.close();});back.id='pkg-close';header.append(headerPicture,heading,back);
 const staff=el('p',undefined,'pkg-person'),message=el('p',undefined,'pkg-message');message.id='pkg-message';message.setAttribute('role','status');message.setAttribute('aria-live','polite');message.hidden=true;
 const tabs=el('nav',undefined,'pkg-tabs');tabs.setAttribute('aria-label','Package lists');
 for(const [value,label,kind]of [['store','Packages in store','parcels'],['pickups','Carrier pickups','truck'],['unconfirmed','Check in saved labels','label'],['history','Collected packages','history']]){const b=button(label,()=>{if(busy)return;view=value;offset=0;selected.clear();refresh();});b.id='pkg-view-'+value;b.dataset.view=value;b.prepend(icon(kind,24));tabs.append(b);}
 const summary=el('section',undefined,'pkg-summary'),filters=el('form',undefined,'pkg-filters'),search=el('input'),searchLabel=el('label','Find a package'),carrier=el('select'),carrierLabel=el('label','Carrier');search.id='pkg-search';search.type='search';search.maxLength=150;search.placeholder='Scan tracking, or enter a customer or shelf';search.autocomplete='off';searchLabel.append(search);carrier.id='pkg-carrier';carrier.append(new Option('All carriers',''));for(const [id,name]of Object.entries(names).filter(([id])=>id!=='other'))carrier.append(new Option(name,id));carrierLabel.append(carrier);const find=button('Find packages',()=>{});find.type='submit';filters.append(searchLabel,carrierLabel,find);
 const changed=el('p',undefined,'pkg-changed');changed.id='pkg-changed';changed.hidden=true;changed.append(el('span','Package records changed at another counter. '),button('Refresh the list',()=>{selected.clear();offset=0;refresh();}));
 const content=el('div',undefined,'pkg-content');content.id='pkg-content';const footer=el('footer',undefined,'pkg-footer');footer.id='pkg-footer';const scroll=el('div',undefined,'pkg-scroll');scroll.id='pkg-scroll';scroll.append(staff,tabs,message,summary,filters,changed,content);dialog.append(header,scroll,footer);document.body.append(dialog);
 let view='store',offset=0,generation=0,busy=false,state=null,selected=new Map(),queryTimer=null,review=null,pendingSave=null,printSheet=null,suspended=null,showingReview=false,viewIdentity=null,runId=0;
 const scanDesk=initCarrierPickupScan({api,getContext,host:content,footer,dialog,onChecklist:showScanChecklist,onReceipt:async (pickup,options)=>{selected.clear();pendingSave=null;scanDesk.hide();await renderReceipt(pickup,options);},onCounted:(draft,latest)=>{if(latest)review={...latest,requestId:crypto.randomUUID()};renderReview(draft);},onList:()=>{view='pickups';offset=0;selected.clear();refresh();}});
 function button(label,action,primary=false){const b=el('button',label,'pkg-button'+(primary?' pkg-primary':''));b.type='button';if(action)b.addEventListener('click',action);return b;}
 const context=()=>getContext()?.state||{},signedOut=()=>context().staff?.signInRequired===true;
 function note(text,error=false){message.textContent=text||'';message.hidden=!text;message.classList.toggle('pkg-error',error);if(error&&text)requestAnimationFrame(()=>{if(dialog.open&&!message.hidden)message.scrollIntoView({block:'nearest'});});}
 function clearPrint(){clearReceiptPaper();document.body.classList.remove('pkg-printing');printSheet?.remove();printSheet=null;}
 async function run(action){if(busy)return;const own=++runId,version=generation,identity=privateViewIdentity(context());busy=true;dialog.setAttribute('aria-busy','true');const controls=[...dialog.querySelectorAll('button,#pkg-search,#pkg-carrier,[data-select-intake]')].map(node=>[node,node.disabled]);for(const[node]of controls)node.disabled=true;note('');try{await action();}catch(error){if(own===runId&&version===generation&&identity===privateViewIdentity(context()))note(error.message||'The connection was interrupted. Check the saved package record before trying again.',true);}finally{if(own===runId){busy=false;dialog.setAttribute('aria-busy','false');if(identity===privateViewIdentity(context()))for(const[node,disabled]of controls)if(node.isConnected)node.disabled=disabled;if(signedOut()){clearPrivate();dialog.close();}}}}
 function clearPrivate(){scanDesk.hide();generation++;runId++;busy=false;viewIdentity=null;dialog.removeAttribute('aria-busy');clearTimeout(queryTimer);selected.clear();state=null;review=null;pendingSave=null;showingReview=false;search.value='';content.replaceChildren();summary.replaceChildren();footer.replaceChildren();clearPrint();}
 function listLoading(){
  const own=++generation;state=null;showingReview=false;review=null;pendingSave=null;note('');changed.hidden=true;
  renderListNavigation();summary.hidden=true;summary.replaceChildren();footer.replaceChildren();footer.classList.remove('has-selection');
  const loading=el('p','Loading packages…','pkg-intro');loading.setAttribute('role','status');content.replaceChildren(loading);content.setAttribute('aria-busy','true');
  return own;
 }
 async function refresh(){
  clearTimeout(queryTimer);const own=listLoading();
  const isCurrent=()=>own===generation&&dialog.open&&!signedOut();
  try{
   const p=new URLSearchParams({view,query:search.value.trim(),carrier:carrier.value,offset:String(offset),limit:'50'}),data=await api('/api/operations/packages?'+p,undefined,'GET');
   if(!isCurrent())return false;
   state=data;render();return true;
  }catch(error){
   if(isCurrent()){
    note(error.message||'The package list could not refresh.',true);
    const retry=button('Try again',()=>refresh(),true);retry.id='pkg-retry-list';
    const empty=el('section',undefined,'pkg-empty');empty.append(el('h3','Packages could not be loaded'),el('p','Try loading this list again.'),retry);content.replaceChildren(empty);
   }
   return false;
  }finally{if(own===generation)content.setAttribute('aria-busy','false');}
 }
 function pickupSteps(active=1){
  const steps=el('ol',undefined,'pkg-steps');steps.setAttribute('aria-label','Carrier pickup steps');
  for(const [index,label]of ['Choose carrier','Choose boxes','Record collection'].entries()){const item=el('li');if(index+1===active)item.setAttribute('aria-current','step');if(index+1<active)item.classList.add('is-complete');item.append(el('b',index+1),el('span',label));steps.append(item);}return steps;
 }
 function selectRows(rows,include){
  const next=new Map(selected);for(const row of rows)if(row.pickable&&row.carrier===carrier.value){if(include)next.set(row.sourceId,row);else next.delete(row.sourceId);}
  if(next.size>100||[...next.values()].reduce((n,row)=>n+row.packageCount,0)>500){note('Choose up to 100 customer groups and 500 boxes in one pickup. Keep each customer\u2019s boxes together.',true);return false;}
  selected=next;for(const input of content.querySelectorAll('[data-select-intake]')){input.checked=selected.has(input.dataset.selectIntake);input.closest('.pkg-package')?.classList.toggle('is-selected',input.checked);}renderFooter();return true;
 }
 function renderPickupGuide(){
  const guide=el('section',undefined,'pkg-pickup-guide'),intro=el('div',undefined,'pkg-guide-heading'),words=el('div');words.append(el('h3','Which carrier is collecting?'),el('p','Choose the carrier name shown on the shipping labels.'));
  const ready=el('div',undefined,'pkg-ready-total');ready.append(icon('parcels',24),el('strong',count(state.summary.readyForCarrierBoxes??0)),el('span','ready across all carriers'));intro.append(words,ready);
  const choices=el('div',undefined,'pkg-carrier-choices');choices.setAttribute('role','group');choices.setAttribute('aria-label','Carrier collecting packages');
  for(const [id,name]of Object.entries(names).filter(([id])=>id!=='other')){const choice=button(name,()=>{if(busy||carrier.value===id)return;carrier.value=id;selected.clear();offset=0;refresh();});choice.id='pkg-choose-'+id;choice.dataset.carrier=id;choice.setAttribute('aria-pressed',String(carrier.value===id));choice.prepend(icon('truck',23));choices.append(choice);}
  guide.append(intro,choices,pickupSteps(carrier.value?2:1));summary.append(guide);
 }
 function renderListNavigation(){
  dialog.dataset.view=view;headerPicture.replaceChildren(icon(view==='pickups'?'truck':view==='history'?'history':'parcels',32));title.dataset.counterIcon=view==='pickups'?'truck':'parcels';title.textContent=view==='pickups'?'Carrier pickups':view==='unconfirmed'?'Check in saved labels':view==='history'?'Collected packages':'Packages in store';
  for(const b of tabs.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.view===view));staff.textContent=[context().staff?.current?.name,context().station?.name].filter(Boolean).join(' \u00b7 ');staff.hidden=!staff.textContent;
  filters.hidden=false;tabs.hidden=false;carrierLabel.hidden=view==='pickups';filters.classList.toggle('is-pickup',view==='pickups');
 }
 function render(){
  if(!state){refresh();return;}
  renderListNavigation();summary.hidden=false;summary.replaceChildren();summary.classList.toggle('is-pickup',view==='pickups');
  if(view==='pickups')renderPickupGuide();else for(const [key,label,kind]of [['inStoreBoxes','Boxes in store','parcels'],['customerPickupBoxes','For customer pickup','customers'],['readyForCarrierBoxes','Ready for a carrier','truck'],['needsWorkBoxes','Need more work','packing']]){const card=el('div',undefined,'pkg-stat');card.append(icon(kind,30),el('strong',state.summary[key]??0),el('span',label));summary.append(card);}
  content.replaceChildren();
  const copy=view==='store'?'See every box in the store, including customer holds, returns and shipments.':view==='pickups'?'Keep all boxes for each customer together. Record collection only after the driver takes them.':view==='unconfirmed'?'Count the physical boxes before checking in these saved labels. The list covers the last 30 days.':'Store records of carrier pickups and customer collections. These are not carrier scans or delivery confirmations.';
  const listHeading=el('div',undefined,'pkg-list-heading'),listWords=el('div');if(view==='pickups'){listWords.append(el('h3',carrier.value?names[carrier.value]+' packages waiting':'Packages waiting for a carrier'),el('p',copy,'pkg-intro'));listHeading.append(listWords);const readyRows=state.records.filter(row=>row.pickable&&row.carrier===carrier.value);if(carrier.value&&readyRows.length>1){const all=button('Select all ready on this page',()=>selectRows(readyRows,true));all.id='pkg-select-ready';listHeading.append(all);}content.append(listHeading);if(!carrier.value)content.append(el('p','Choose a carrier above to select boxes for pickup.','pkg-choice-hint'));}else content.append(el('p',copy,'pkg-intro'));
  if(!state.records.length){const empty=el('section',undefined,'pkg-empty');empty.append(icon(view==='pickups'?'truck':'parcels',50),el('h3',search.value?'No matching packages':view==='pickups'?(carrier.value?'No packages waiting for '+names[carrier.value]:'No packages waiting for a carrier'):view==='unconfirmed'?'All saved labels are checked in':'No packages in this list'),el('p',search.value?'Try another customer name, tracking number or shelf.':view==='pickups'?'New returns and checked-in shipments appear here when they are ready.':view==='unconfirmed'?'New saved labels appear here until staff confirm the boxes are in the store.':'New received packages appear here automatically.'));content.append(empty);}
  if(view==='pickups'){
   for(const row of state.records.filter(row=>row.pickable))content.append(packageCard(row));
   const attention=state.records.filter(row=>!row.pickable);if(attention.length){const heading=el('div',undefined,'pkg-attention-heading');heading.append(icon('tools',22),el('h3','Check these before pickup'),el('p','Open the package record to finish packing or check its label.'));content.append(heading);for(const row of attention)content.append(packageCard(row));}
  }else for(const row of state.records)content.append(packageCard(row));
  if(state.incompleteShipmentHistory)content.append(el('p','The unchecked-label list shows the newest 1,000 saved label groups from 30 days. Open Saved labels & receipts to find earlier work.','pkg-hint'));
  if(view==='history'&&state.pickups.length){const saved=el('section',undefined,'pkg-saved-pickups');saved.append(el('h3','Recent carrier pickup receipts'));for(const p of state.pickups){const b=button(`${names[p.carrier]||p.carrier} \u00b7 ${count(p.packageCount)} \u00b7 ${when(p.at)}`,()=>openPickupReceipt(p.id));b.prepend(icon('receipt',22));saved.append(b);}content.append(saved);}
  renderFooter();
 }
 function openPickupReceipt(pickupId){
  const token=generation,identity=privateViewIdentity(context());
  return run(async()=>{
   const {pickup}=await api('/api/operations/pickups/'+pickupId,undefined,'GET');
   if(dialog.open&&token===generation&&!signedOut()&&identity===privateViewIdentity(context()))await renderReceipt(pickup);
  });
 }
 function packageCard(row){
  const selectable=view==='pickups'&&carrier.value&&row.pickable,card=el('article',undefined,'pkg-package'+(selected.has(row.sourceId)?' is-selected':''));card.dataset.packageKey=row.key;if(selectable)card.classList.add('is-selectable');
  const top=el('div',undefined,'pkg-package-top'),name=el(selectable?'label':'div',undefined,'pkg-package-name'+(selectable?' pkg-select pkg-card-choice':''));
  if(selectable){const input=el('input');input.type='checkbox';input.dataset.selectIntake=row.sourceId;input.checked=selected.has(row.sourceId);input.setAttribute('aria-label',`Include ${count(row.packageCount)} for ${row.customerName} in this pickup`);input.addEventListener('change',()=>{if(!selectRows([row],input.checked))input.checked=selected.has(row.sourceId);});name.append(input);}
  name.append(icon(row.stage==='customer_hold'?'customers':row.kind==='return'?'return':'parcels',28));const words=el('span',undefined,'pkg-name-words');words.append(el(selectable?'strong':'h3',row.customerName));if(selectable)words.append(el('small',count(row.packageCount)+' \u00b7 keep together'));name.append(words);
  const badge=el('span',row.stageLabel,'pkg-stage pkg-stage-'+row.stage);top.append(name,badge);card.append(top);const meta=el('p',undefined,'pkg-meta');meta.textContent=[names[row.carrier]||row.carrier,selectable?'':count(row.packageCount),row.reference?'Reference '+row.reference:'',row.shelf?'Shelf '+row.shelf:'',row.inStore&&row.ageDays!==null?(row.ageDays===0?'Received today':`${row.ageDays} ${row.ageDays===1?'day':'days'} in store`):''].filter(Boolean).join(' \u00b7 ');card.append(meta);
  const pieces=el('ul',undefined,'pkg-pieces');for(const piece of row.pieces){const line=el('li');line.append(el('strong',`Box ${piece.sequenceNumber}`),el('span',piece.trackingNumber||'No tracking number saved'));pieces.append(line);}if(view==='pickups'){const tracking=el('details',undefined,'pkg-tracking-details');tracking.append(el('summary','Tracking numbers \u00b7 '+count(row.packageCount)),pieces);card.append(tracking);}else card.append(pieces);
  if(row.duplicateTracking)card.append(el('p','This tracking number is also on another package in the store. Check both records before pickup.','pkg-alert'));
  if(row.paperwork?.length)card.append(el('p',row.paperwork.some(p=>p.status==='ready')?'Carrier paperwork is saved. Record the physical pickup separately.':'Carrier paperwork needs a check. Open the saved paperwork for details.','pkg-hint'));
  if(row.handedOverAt)card.append(el('p',`Collected ${when(row.handedOverAt)}${row.handledBy?' \u00b7 Recorded by '+row.handledBy:''}`,'pkg-meta'));
  const actions=el('div',undefined,'pkg-card-actions');if(row.canCheckIn)actions.append(button('These boxes are here',()=>checkIn(row),true));
  const open=row.source==='operations'?()=>openIntake?.(row.sourceId):row.source==='mail-services'?()=>openMail?.({packageId:row.sourceId}):()=>openShipment?.(row.shipmentId);actions.append(button(row.source==='mail-services'?(row.inStore?'Open customer pickup':'Open package history'):row.source==='operations'?'Open package record':'Open saved labels',()=>{dialog.close();open();}));
  if(view==='history'&&row.pickupId){const receipt=button('Open pickup receipt',()=>openPickupReceipt(row.pickupId));receipt.prepend(icon('receipt',22));actions.append(receipt);}
  if(row.shipmentId&&row.source!=='shipments'&&openShipment)actions.append(button('Labels & carrier tracking',()=>{dialog.close();openShipment(row.shipmentId);}));card.append(actions);return card;
 }
 function renderFooter(){
  footer.replaceChildren();const total=[...selected.values()].reduce((n,row)=>n+row.packageCount,0);footer.classList.toggle('has-selection',view==='pickups'&&total>0);
  if(view==='pickups'){
   const selection=el('div',undefined,'pkg-selection-total');selection.id='pkg-selection-total';selection.setAttribute('role','status');selection.setAttribute('aria-live','polite');selection.append(icon('parcels',26),el('strong',total?`${count(total)} selected`:'No boxes selected'),el('small',total?`${selected.size} ${selected.size===1?'customer group':'customer groups'} for ${names[carrier.value]}`:carrier.value?'Tick the customers whose boxes are ready.':'Choose a carrier to get started.'));footer.append(selection);
   if(total){const clear=button('Clear selection',()=>selectRows([...selected.values()],false));clear.id='pkg-clear-selection';footer.append(clear);}
   if(openCarrierPaperwork)footer.append(button('Carrier paperwork',()=>{dialog.close();openCarrierPaperwork();}));
   const reviewButton=button(`Review pickup${total?' \u00b7 '+count(total):''}`,()=>run(async()=>{if(!selected.size||!carrier.value)return;const data=await api('/api/operations/pickups/preview',{carrier:carrier.value,intakeIds:[...selected.keys()]});review={...data.review,requestId:crypto.randomUUID()};renderReview();}),true);reviewButton.id='pkg-review-pickup';reviewButton.disabled=!total||!carrier.value;reviewButton.append(icon('next',21));footer.append(reviewButton);
  }
  const pages=el('div',undefined,'pkg-pagination');if(state.offset>0)pages.append(button('Previous 50',()=>{offset=Math.max(0,offset-50);refresh();}));if(state.hasMore)pages.append(button('Next 50',()=>{offset+=50;refresh();}));if(state.total)pages.append(el('small',`Showing ${state.offset+1}\u2013${Math.min(state.offset+state.records.length,state.total)} of ${state.total} customer groups`));if(pages.childElementCount)footer.append(pages);
 }
 function showScanChecklist(){
  showingReview=true;summary.hidden=filters.hidden=tabs.hidden=changed.hidden=true;
  dialog.dataset.view='scan';title.textContent='Scan boxes for pickup';scroll.scrollTop=0;
 }
 function renderReview(draft={}){
  if(!dialog.open||signedOut())return;showingReview=true;summary.hidden=true;filters.hidden=true;tabs.hidden=true;content.replaceChildren();footer.replaceChildren();footer.classList.remove('has-selection');dialog.dataset.view='review';headerPicture.replaceChildren(icon('truck',32));title.dataset.counterIcon='truck';title.textContent='Check the carrier pickup';
  content.append(pickupSteps(3));const hero=el('section',undefined,'pkg-review-hero');hero.append(icon('truck',38),el('h3',`${names[review.carrier]} \u00b7 ${count(review.packageCount)}`),el('p','Record this only after the driver has collected the boxes.','pkg-intro'));content.append(hero);
  const layout=el('div',undefined,'pkg-review-layout'),list=el('section',undefined,'pkg-review-list');list.append(el('h3','Boxes in this pickup'),el('p','Keep every customer\u2019s boxes together.','pkg-hint'));
  for(const row of review.records){const group=el('section',undefined,'pkg-review-group'),heading=el('div');heading.append(icon('parcels',23),el('strong',row.customerName||'Walk-in customer'),el('span',count(row.packageCount),'pkg-group-count'));group.append(heading);for(const number of row.trackingNumbers)group.append(el('p',number,'pkg-tracking'));list.append(group);}
  const form=el('form',undefined,'pkg-review-form');form.id='pkg-pickup-form';form.append(el('h3','Confirm the collection'));
  const scanInstead=button('Scan each box instead',()=>{if(!pendingSave)scanDesk.open(structuredClone(review));});scanInstead.disabled=!!pendingSave;form.append(scanInstead);
  const label=el('label','How many boxes did the driver collect?'),actual=el('input');actual.id='pkg-actual-count';actual.type='number';actual.min='1';actual.max='500';actual.step='1';actual.required=true;actual.inputMode='numeric';actual.value=draft.actualBoxCount??'';actual.setAttribute('aria-describedby','pkg-expected-count');label.append(actual);
  const expected=el('p','Expected: '+count(review.packageCount)+'. Count the physical boxes before saving.','pkg-count-help');expected.id='pkg-expected-count';
  const confirmLabel=el('label',undefined,'pkg-confirm'),confirmed=el('input');confirmed.type='checkbox';confirmed.id='pkg-pickup-confirmed';confirmed.required=true;confirmed.checked=!!draft.pendingSave;confirmLabel.append(confirmed,el('span','The driver collected all boxes listed here.'));
  const noteLabel=el('label','Driver name or pickup note (optional)'),noteInput=el('input');noteInput.id='pkg-pickup-note';noteInput.maxLength=500;noteInput.value=draft.note||'';noteLabel.append(noteInput);
  const save=button('Record carrier pickup',null,true);save.id='pkg-save-pickup';save.type='submit';save.setAttribute('form',form.id);save.prepend(icon('check',22));
  const showPending=()=>{if(!pendingSave)return;actual.value=String(pendingSave.actualBoxCount);noteInput.value=pendingSave.note||'';confirmed.checked=pendingSave.confirmed===true;actual.disabled=noteInput.disabled=confirmed.disabled=true;save.textContent='Check saved pickup';};showPending();
  form.append(label,expected,confirmLabel,noteLabel,el('p','This is a store handover record. Only the carrier\u2019s scan confirms carrier acceptance.','pkg-hint'),save);layout.append(list,form);content.append(layout);
  footer.append(button('Back to the package list',()=>{showingReview=false;review=null;pendingSave=null;render();}),el('span','Every box stays with its original customer group.','pkg-footer-note'),save);
form.addEventListener('submit',async event=>{event.preventDefault();if(!form.reportValidity())return;await run(async()=>{const payload={requestId:review.requestId,carrier:review.carrier,intakeIds:review.records.map(row=>row.id),expectedFingerprint:review.fingerprint,actualBoxCount:Number(actual.value),confirmed:confirmed.checked,note:noteInput.value};if(pendingSave&&JSON.stringify(pendingSave)!==JSON.stringify(payload))throw Error('Keep the original pickup count and note while checking its earlier save.');pendingSave??=payload;let rejected=false;try{let saved;try{saved=(await api('/api/operations/pickups/'+review.requestId,undefined,'GET')).pickup;}catch(error){if(error.status!==404)throw error;}if(!saved){try{saved=(await api('/api/operations/pickups/commit',pendingSave)).pickup;}catch(error){rejected=Number.isInteger(error.status)&&error.status>=400&&error.status<500;throw error;}}selected.clear();pendingSave=null;await renderReceipt(saved);}catch(error){if(rejected){pendingSave=null;review.requestId=crypto.randomUUID();actual.disabled=noteInput.disabled=confirmed.disabled=false;save.textContent='Record carrier pickup';if(error.code==='PICKUP_BOX_COUNT_MISMATCH')error.message='This pickup lists '+count(review.packageCount)+'. Count the boxes again. If the driver collected fewer, go back and select only the complete customer groups they took.';throw error;}showPending();throw Error('The pickup reply could not be confirmed. Choose Check saved pickup to recover its original saved result. '+(error.message||''));}});if(scanInstead.isConnected)scanInstead.disabled=!!pendingSave;});actual.focus();scroll.scrollTop=0;
 }
 function checkIn(row){run(async()=>{showingReview=true;summary.hidden=true;filters.hidden=true;tabs.hidden=true;content.replaceChildren();footer.replaceChildren();title.textContent='Are these boxes here?';dialog.dataset.view='checkin';footer.classList.remove('has-selection');scroll.scrollTop=0;content.append(el('h3',`${row.customerName} \u00b7 ${count(row.packageCount)}`),el('p','Check that the physical boxes and their labels match this saved shipment. A saved label alone does not prove the boxes are in the store.','pkg-intro'));const form=el('form',undefined,'pkg-review-form pkg-checkin-form'),label=el('label','Physical box count'),input=el('input');input.type='number';input.min='1';input.max='20';input.required=true;input.id='pkg-checkin-count';label.append(input);const confirmedLabel=el('label',undefined,'pkg-confirm'),confirmed=el('input');confirmed.type='checkbox';confirmed.required=true;confirmed.id='pkg-checkin-confirm';confirmedLabel.append(confirmed,el('span','These exact boxes are physically in the store.'));const save=button('Check these boxes in',null,true);save.type='submit';save.id='pkg-checkin-save';form.append(label,confirmedLabel,save);content.append(form);footer.append(button('Back to saved labels',()=>{showingReview=false;render();}));const requestId=crypto.randomUUID();form.addEventListener('submit',event=>{event.preventDefault();if(!form.reportValidity())return;run(async()=>{await api('/api/operations/shipments/'+row.shipmentId+'/check-in',{requestId,actualBoxCount:Number(input.value),confirmed:confirmed.checked,expectedFingerprint:row.custodyFingerprint});view='store';offset=0;if(await refresh())note('The complete box group is now in Packages in store.');else if(dialog.open&&!signedOut())note('The boxes were checked in. Choose Try again to reload the list.',true);});});input.focus();});}
 async function renderReceipt(pickup,{draftNeedsReview=false}={}){if(!dialog.open||signedOut())return;const receiptVersion=generation,receiptIdentity=privateViewIdentity(context()),receiptCurrent=()=>receiptVersion===generation&&receiptIdentity===privateViewIdentity(context())&&dialog.open&&!signedOut();showingReview=false;summary.hidden=true;filters.hidden=true;tabs.hidden=true;content.replaceChildren();footer.replaceChildren();title.dataset.counterIcon='truck';title.textContent='Carrier pickup recorded';dialog.dataset.view='receipt';footer.classList.remove('has-selection');headerPicture.replaceChildren(icon('check',32));const success=el('div',undefined,'pkg-success');success.append(icon('check',30),el('strong',count(pickup.packageCount)+' handed to '+names[pickup.carrier]),el('span','Your store pickup record is saved.'));content.append(success);scroll.scrollTop=0;const receipt=el('section',undefined,'pkg-receipt');receipt.id='pkg-receipt';receipt.append(el('h3',context().settings?.businessName||'Shipping counter'),el('h2','Carrier pickup record'),el('p',`${names[pickup.carrier]} \u00b7 ${count(pickup.packageCount)} \u00b7 ${when(pickup.at)}`),el('p',`Recorded by ${pickup.staff}${pickup.station?.stationName?' \u00b7 '+pickup.station.stationName:''}`));for(const row of pickup.records){const group=el('section',undefined,'pkg-receipt-group');group.append(el('strong',`${row.customerName||'Walk-in customer'} \u00b7 ${count(row.packageCount)}`));if(row.trackingNumbers.length)for(const number of row.trackingNumbers)group.append(el('p',number,'pkg-tracking'));else group.append(el('p','No tracking numbers saved.'));receipt.append(group);}if(pickup.note)receipt.append(el('p',pickup.note));receipt.append(el('p','Staff recorded that these boxes were handed to the carrier. This is not a carrier acceptance scan or delivery confirmation.','pkg-receipt-note'),el('small','Pickup reference: '+pickup.id));content.append(receipt);if(draftNeedsReview)content.append(el('p','This pickup is saved. Its private checklist still needs an original-result review; do not record another pickup.','pkg-alert'));const reports=el('section',undefined,'pkg-scan-saved');reports.append(el('h3','Saved carrier reports'),el('p','A staff handover and a carrier report are separate facts.'),button('Review saved carrier facts',async()=>{if(!receiptCurrent())return;try{const saved=await api('/api/operations/pickups/'+pickup.id+'/tracking',undefined,'GET');if(!receiptCurrent()||!reports.isConnected)return;reports.replaceChildren(el('h3','Saved carrier facts'));for(const group of saved.groups){const row=el('section');row.append(el('strong',group.shipmentId?'Saved shipping labels':'Prepaid or manually received boxes'),el('p',group.notice));for(const box of group.boxes||[]){row.append(el('p','Box '+box.sequenceNumber+' · '+box.trackingNumber+' · '+(box.kind==='lookup_failure'?'Could not check this box':trackingStatusLabel(box.status))+' · '+box.coverage.retained+' of '+box.coverage.supplied+' carrier scans shown'));if(box.noCarrierScanAfterHandover)row.append(el('p','No carrier scan shown after handover for box '+box.sequenceNumber+'. Check this box in the carrier account.','pkg-alert'));}reports.append(row);}}catch(error){if(receiptCurrent()&&reports.isConnected)reports.append(el('p',error.message,'pkg-alert'));}}));content.append(reports);const paperLabel=el('label','Receipt paper'),paper=el('select');paper.id='pkg-receipt-paper';for(const[value,label]of RECEIPT_PAPER_OPTIONS)paper.append(new Option(label,value));paper.value=savedReceiptPaper(context().station?.id);paperLabel.append(paper);const print=button('Print pickup record',()=>{if(!receiptCurrent())return;clearPrint();printSheet=receipt.cloneNode(true);printSheet.id='package-board-print';document.body.append(printSheet);saveReceiptPaper(context().station?.id,paper.value);prepareReceiptPaper(paper.value);document.body.classList.add('pkg-printing');window.print();},true);print.id='pkg-print-pickup';print.disabled=true;footer.append(paperLabel,print,button(view==='history'?'Back to collected packages':'Back to carrier pickups',()=>{if(view!=='history'){view='pickups';offset=0;}refresh();}));try{const branding=await api('/api/receipt-branding',undefined,'GET');if(!receiptCurrent()||!receipt.isConnected)return;const image=createReceiptLogo(branding.logo);if(image){receipt.prepend(image);await waitForReceiptLogo(image);}}catch{/* The saved pickup remains printable when a logo cannot load. */}finally{if(print.isConnected&&receiptCurrent())print.disabled=false;}}

 function snapshotPickup(){if(scanDesk.active)return {scanMode:true};if(!showingReview||!review)return null;return {review:structuredClone(review),actualBoxCount:document.getElementById('pkg-actual-count')?.value||'',note:document.getElementById('pkg-pickup-note')?.value||'',pendingSave:pendingSave?structuredClone(pendingSave):null};}
 async function resumePickup(draft){
  if(!draft||!dialog.open||signedOut())return;
  if(draft.scanMode)return; // open() already offers the original private checklist; no counted fallback is inferred.
  if(draft.pendingSave){review=structuredClone(draft.review);pendingSave=structuredClone(draft.pendingSave);renderReview(draft);note('Your earlier pickup save still needs a saved-result check. Do not record a second pickup.');return;}
  if(!selected.size){note('The package groups changed while this register was locked. Review the current list. Your earlier physical count was '+(draft.actualBoxCount||'blank')+' and pickup note was: '+(draft.note||'none')+'.');return;}
  const token=generation,current=()=>token===generation&&dialog.open&&!signedOut();
  let data;
  try{data=await api('/api/operations/pickups/preview',{carrier:carrier.value,intakeIds:draft.review.records.map(row=>row.id)});}
  catch(error){if(current())note('The original pickup needs a fresh review. '+error.message+' Your earlier physical count was '+(draft.actualBoxCount||'blank')+' and pickup note was: '+(draft.note||'none')+'.',true);return;}
  if(!current())return;
  review={...data.review,requestId:draft.review.requestId};renderReview(draft);note('Your physical count and pickup note are kept. Check the current boxes and confirm the handover as '+(context().staff?.current?.name||'the signed-in employee')+'.');
 }

 async function open(options={}){if(busy)return;clearPrivate();viewIdentity=privateViewIdentity(context());view=options.view==='pickups'?'pickups':options.view==='history'?'history':options.view==='unconfirmed'?'unconfirmed':'store';offset=options.offset||0;search.value=options.query||'';carrier.value=options.carrier&&names[options.carrier]?options.carrier:'';
  if(view==='pickups'&&carrier.value&&!options.pickupDraft?.scanMode&&Array.isArray(options.selection)){
   for(const {sourceId,packageCount} of options.selection)selected.set(sourceId,{sourceId,packageCount,carrier:carrier.value,pickable:true});
  }
  dialog.showModal();title.focus();if(!await refresh())return;
  const token=generation;
  if(view==='pickups'&&dialog.open&&!signedOut())await scanDesk.offerSaved({isCurrent:()=>token===generation&&dialog.open});
 }
 function resetListPosition(){selected.clear();offset=0;}
 filters.addEventListener('submit',event=>{event.preventDefault();resetListPosition();refresh();});
 search.addEventListener('input',()=>{clearTimeout(queryTimer);resetListPosition();listLoading();queryTimer=setTimeout(refresh,300);});
 carrier.addEventListener('change',()=>{resetListPosition();refresh();});
 dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});dialog.addEventListener('close',()=>{if(dialog.open)return;scanDesk.hide();if(!suspended)clearPrivate();else{generation++;content.replaceChildren();summary.replaceChildren();footer.replaceChildren();clearPrint();}});window.addEventListener('afterprint',clearPrint);
 document.addEventListener('shipsimple:state',()=>{if(dialog.open&&(signedOut()||viewIdentity!==privateViewIdentity(context()))){clearPrivate();dialog.close();}});
 document.addEventListener('shipsimple:shared-update',event=>{if(!dialog.open||['scan','receipt'].includes(dialog.dataset.view)||!(event.detail?.domains||[]).some(d=>['all','operations','mail-services','shipments','register','carrier-closeout'].includes(d)))return;if(busy||showingReview||selected.size||search.value){changed.hidden=false;return;}refresh();});
 document.addEventListener('shipsimple:suspend-task',event=>{
  if(event.detail?.dialogId!==dialog.id||!dialog.open||busy)return;
  const selection=[...selected.values()].map(({sourceId,packageCount})=>({sourceId,packageCount}));
  suspended={view,carrier:carrier.value,query:search.value,offset,selection,pickupDraft:snapshotPickup()};
  dialog.close();
 });
 document.addEventListener('shipsimple:resume-task',event=>{
  if(event.detail?.dialogId!==dialog.id||!suspended||signedOut())return;
  const saved=suspended;suspended=null;
  open(saved).then(()=>resumePickup(saved.pickupDraft)).catch(error=>{if(dialog.open&&!signedOut())note(error.message,true);});
 });
 instance={open,refresh};return instance;
}
