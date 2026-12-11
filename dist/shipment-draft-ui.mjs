import {createWorkDraftClient} from './work-drafts-client.mjs';
import {getShipmentDraftInput,applyShipmentDraftInput,clearShipmentDraftInput} from './app.mjs';
import {suspendShipmentDraftPrices,finishShipmentDraftRestore,reviewRecoveredShipment} from './connected.mjs';
import {hasShipmentDraftWork,validateShipmentDraftData} from './shipment-draft-core.mjs';
import {describeHeldDraft} from './repeat-shipment-core.mjs';
import {icon} from './counter-icons.mjs';
import {staffNavigationAllows} from './staff-policy-core.mjs';

const node=(tag,text,css)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(css)el.className=css;return el;};
const fingerprint=data=>JSON.stringify(data);
function identityOf(staff){
 const person=staff?.current;
 if(!person?.id||!person.signInKey||staff.signInRequired||staff.maintenanceRequired||!staffNavigationAllows(staff,'counter'))return null;
 return {id:person.id,key:JSON.stringify([person.id,person.signInKey])};
}
const defaultCanRestore=context=>!context?.state?.shipping?.hold&&!context?.state?.restorePending&&!context?.state?.restoreReviewRequired;

/** Recover private editable typing; saved carts and purchased labels retain their
 * own workflows. Nothing in this controller purchases, pays, prints or submits. */
export function initShipmentDraftUI({api,getContext=()=>({}),onAnnounce=()=>{},canRestore=defaultCanRestore,onOpenSavedShipment,debounceMs=700}={}){
 if(typeof api!=='function')throw TypeError('The shipment draft needs the local store connection.');
 const section=node('section',undefined,'shipment-draft-bar'),summary=node('div',undefined,'shipment-draft-summary'),status=node('span','', 'shipment-draft-status'),message=node('p','', 'shipment-draft-message'),actions=node('div',undefined,'shipment-draft-actions'),list=node('div',undefined,'shipment-draft-list');
 section.id='shipment-draft';section.setAttribute('aria-label','Unfinished shipment');status.id='shipment-draft-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');summary.append(icon('save',21),status);section.append(summary,message,actions,list);section.hidden=true;
 const anchor=document.querySelector('.intro');if(anchor)anchor.after(section);else document.querySelector('main')?.prepend(section);
 const suspended=new Map(),heldLabels=new Map(),listeners=[],linkedInert=new Map();let person=null,client=null,generation=0,timer,task=null,releaseEditor=null,applying=false,dirty=false,savedFingerprint='',drafts=[],messageText='',phase='idle',includeExpired=false,confirmDiscard=null,restored=false,destroyed=false,unsavedOffer=null,overwriteOffer=null,completion=null,savedShipmentId=null,linkedOffer=null;
 const listen=(target,event,handler,options)=>{target.addEventListener(event,handler,options);listeners.push(()=>target.removeEventListener(event,handler,options));};
 const context=()=>getContext()||{},liveKey=()=>person?.key||null,current=()=>client?.current(),isCurrent=(seq,key)=>!destroyed&&seq===generation&&key===liveKey();
 const capture=()=>validateShipmentDraftData({...getShipmentDraftInput(),...(savedShipmentId?{pendingSavedShipmentId:savedShipmentId}:{})});
 function remember(){if(!person)return;try{const data=capture();if(hasShipmentDraftWork(data)&&(dirty||current()?.pending))suspended.set(person.id,{data,draftId:current()?.draft?.id||current()?.pending?.payload?.draftId||null,revision:current()?.draft?.revision||null});else if(!dirty)suspended.delete(person.id);}catch{/* Keep the last valid in-memory typing if the current field is malformed. */}}
 function announce(text){messageText=text;onAnnounce(text);render();}
 function button(text,action,{primary=false,destructive=false}={}){const el=node('button',text,primary?'primary-button':'secondary-button');el.type='button';el.disabled=!!task;el.classList.toggle('shipment-draft-danger',destructive);el.addEventListener('click',action);return el;}
 function render(){
  if(linkedOffer){for(const el of document.querySelectorAll('#package-form,#customer-sender,.people-recipient'))if(!linkedInert.has(el)){linkedInert.set(el,el.inert);el.inert=true;}}else if(linkedInert.size){for(const[el,wasInert]of linkedInert)el.inert=wasInert;linkedInert.clear();}
  section.hidden=!person||phase==='idle'&&!dirty&&!drafts.length&&!restored&&!unsavedOffer&&!messageText;if(section.hidden)return;
  section.dataset.state=phase;status.textContent=releaseEditor?'Switching shipments…':['saving','editing'].includes(phase)?'Saving…':phase==='saved'?'Draft saved':phase==='unavailable'?'Saved drafts unavailable':phase==='unsaved'||dirty?'Your latest typing is not saved yet':restored?'Shipment details restored':'Continue your shipment';
  const guidance=restored?'Check the details, then get current prices. Earlier prices are reference only.'
    :phase==='saved'?'Moving registers? Sign in there with your PIN and choose Continue here.'
    :drafts.length?'Choose an unfinished shipment to pick up where you left off.'
    :'Your shipment details save as you type.';
  message.textContent=releaseEditor?'The form will reopen when the shipment loads.':messageText||guidance;message.hidden=!message.textContent;actions.replaceChildren();list.replaceChildren();
  if(confirmDiscard){message.textContent='Discard this unfinished shipment? Saved sales, postage and labels are kept.';actions.append(button('Keep draft',()=>{confirmDiscard=null;render();}),button('Discard draft',()=>void discard(confirmDiscard),{destructive:true}));return;}
  if(linkedOffer){message.textContent=linkedOffer.missing?'The original saved shipment could not be found. Review its typing only if you have checked Shipment history.':'This shipment already has a saved record. Open that record to continue with its payment and labels.';actions.append(button('Open saved shipment',()=>void run(openLinkedShipment),{primary:true}),button('Start a new shipment',startNewAfterLinked));if(linkedOffer.missing)actions.append(button('Review earlier typing',()=>void run(async()=>{const offer=linkedOffer,seq=generation,key=liveKey(),target=client;if(!target.current().draft){await target.list({includeExpired:true});if(!isCurrent(seq,key))return;await target.claim(offer.row,{confirmed:true,resumeExpired:offer.row.expired===true});if(!isCurrent(seq,key))return;}const {pendingSavedShipmentId:oldReference,...data}=offer.data;linkedOffer=null;savedShipmentId=null;apply(data);dirty=true;phase='unsaved';schedule();render();})));actions.append(button('Discard typing draft',()=>{confirmDiscard=linkedOffer.row||current()?.draft;render();},{destructive:true}));return;}
  if(overwriteOffer){message.textContent='There are already shipment details on this screen. Save this work and switch to the other draft?';actions.append(button('Keep working here',()=>{overwriteOffer=null;render();}),button('Save & switch shipment',()=>{const offer=overwriteOffer;overwriteOffer=null;void run(()=>switchDraft(offer,{saveFirst:true}));}));return;}
  if(unsavedOffer){message.textContent='Your last typing on this register was not confirmed saved. It is still available while this app stays open.';actions.append(button('Continue latest typing',()=>void resumeMemory(),{primary:true}),button('Use saved draft instead',()=>{unsavedOffer=null;render();}));return;}
  if(current()?.pending&&!current()?.blocked){actions.append(button('Check draft save',()=>void run(resolvePending),{primary:true}));}
  else if(phase==='unsaved'||phase==='conflict')actions.append(button('Show latest draft',()=>void run(()=>loadDrafts({review:true})),{primary:true}));
  else if(phase==='unavailable')actions.append(button('Check saved drafts',()=>{messageText='';void run(()=>loadDrafts());},{primary:true}));
  if(restored&&!current()?.pending&&!current()?.blocked&&phase!=='conflict')actions.append(button('Check details & get current prices',()=>{restored=false;messageText='';reviewRecoveredShipment();render();},{primary:true}));
  if(canHold()){
   const holdBtn=button('Hold Customer & Help Next',hold);
   holdBtn.id='shipment-draft-hold-next';
   actions.append(holdBtn);
  }
  if(current()?.draft)actions.append(button('Discard draft',()=>{confirmDiscard=current().draft;render();},{destructive:true}));
  const offered=drafts.filter(row=>row.id!==current()?.draft?.id);
  for(const row of offered){const item=node('div',undefined,'shipment-draft-row'),description=node('div');item.dataset.draftId=row.id;let when;try{when=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(new Date(row.updatedAt));}catch{when='Earlier';}const label=row.label||heldLabels.get(row.id)||(row.data?describeHeldDraft(row.data):null)||(row.expired?'Older unfinished shipment':'Held customer shipment');description.append(node('strong',label),node('span',`${when} · ${row.stationName||'This store'}`));item.append(description,button(row.stationId&&row.stationId!==context().state?.station?.id?'Continue here':'Resume customer',()=>void run(()=>switchDraft(row)),{primary:!current()?.draft}),button('Discard',()=>{confirmDiscard=row;render();},{destructive:true}));list.append(item);}
  if(!includeExpired)actions.append(button('Older drafts',()=>void run(()=>loadDrafts({expired:true}))));
 }
 function failure(error,{typing=false}={}){
  if(error?.code==='WORK_DRAFT_EMPLOYEE_CHANGED')return;
  section.dataset.errorCode=error?.code||error?.name||'DraftError';
  dirty=dirty||typing||!!current()?.pending;phase=dirty?(error?.status===409?'conflict':'unsaved'):'unavailable';messageText=dirty?(error?.status===409?'This draft changed in another window or register. Your typing is still here. Show the latest draft before continuing.':error?.message||'Your latest typing is not saved yet. Keep this app open and check the draft save.'):'Saved drafts could not be checked. Your saved work is kept. Check the connection and try again.';remember();render();
 }
 async function run(work){
  if(task)return task.catch(()=>false);
  const seq=generation,key=liveKey();
  const pending=Promise.resolve().then(()=>isCurrent(seq,key)?work():false);
  task=pending;render();
  try{return await pending;}
  catch(error){if(isCurrent(seq,key))failure(error);return false;}
  finally{if(task===pending){task=null;render();}}
 }
 async function afterCurrent(work){
  const seq=generation,key=liveKey();
  try{if(task)await task;}catch{return false;}
  if(!isCurrent(seq,key))return false;
  return run(work);
 }
 async function loadDrafts({expired=includeExpired,review=false}={}){
  if(!person)return;const seq=generation,key=liveKey(),data=await client.list({includeExpired:expired});if(!isCurrent(seq,key))return;includeExpired=expired;drafts=(data.drafts||[]).filter(row=>row.status==='active');
  if(review&&client.current().blocked){remember();const memory=suspended.get(person.id);client.reset();await client.list({includeExpired:expired});if(!isCurrent(seq,key))return;unsavedOffer=memory||null;savedFingerprint='';}
  if(!dirty&&!current()?.draft)phase='idle';messageText=review?'Choose a saved draft to review. Your current typing has been kept on this register.':messageText;render();return data;
 }
 async function resolvePending(){
  const seq=generation,key=liveKey(),action=current()?.pending?.action;try{await client.recover();}catch(error){if(error.status!==404)throw error;await client.retry();}if(!isCurrent(seq,key))return false;
  if(['complete','discard'].includes(action)){completion=null;savedShipmentId=null;linkedOffer=null;dirty=false;restored=false;phase='idle';messageText='';suspended.delete(person.id);if(action==='discard'){applying=true;try{clearShipmentDraftInput();finishShipmentDraftRestore({recovered:false});}finally{applying=false;}}savedFingerprint=fingerprint(capture());render();return true;}
  const row=current()?.draft;if(row?.data){savedFingerprint=fingerprint(row.data);dirty=fingerprint(capture())!==savedFingerprint;}else dirty=hasShipmentDraftWork(capture());phase=dirty?'editing':'saved';messageText='';if(!dirty)suspended.delete(person.id);else schedule();render();return true;
 }
 async function saveNow(){
  clearTimeout(timer);if(linkedOffer)return !dirty;if(!person||applying)return false;
  const seq=generation,key=liveKey(),target=client;
  if(target.current().pending){await resolvePending();if(!isCurrent(seq,key))return false;}
  const data=capture(),fp=fingerprint(data);if(fp===savedFingerprint&&!dirty)return true;if(!hasShipmentDraftWork(data)&&!target.current().draft){dirty=false;phase='idle';render();return true;}
  if(target.current().blocked)throw Object.assign(Error('Show the latest saved draft before continuing.'),{status:409});
  phase='saving';render();if(!target.current().epoch)await target.list();if(!isCurrent(seq,key))return false;
  if(!target.current().draft)await target.claim();if(!isCurrent(seq,key))return false;
  await target.save(data);if(!isCurrent(seq,key))return false;
  savedFingerprint=fp;dirty=fingerprint(capture())!==fp;phase=dirty?'editing':'saved';messageText='';drafts=drafts.filter(row=>row.id!==target.current().draft?.id);if(!dirty)suspended.delete(person.id);else schedule();render();return !dirty;
 }
 function schedule(){clearTimeout(timer);if(!person||applying)return;timer=setTimeout(()=>{if(!task)void run(saveNow);else schedule();},Math.max(100,debounceMs));}
 function changed(){if(applying||!person||linkedOffer)return;try{const data=capture(),fp=fingerprint(data),previousPhase=phase,alreadyDirty=dirty;dirty=fp!==savedFingerprint&&hasShipmentDraftWork(data);if(!dirty&&!current()?.draft)return;phase=current()?.blocked?'conflict':'editing';if(!current()?.blocked)messageText='';remember();
  // A text field emits change as it loses focus. Rebuilding the action buttons
  // during that blur can remove the very button the operator is clicking.
  if(!alreadyDirty||phase!==previousPhase)render();if(!current()?.blocked)schedule();}catch(error){failure(error,{typing:true});}}
 function restoreAllowed(){const result=canRestore(context());if(result===false||typeof result==='string'){announce(typeof result==='string'?result:'Finish or reopen the saved shipment before continuing another draft. Your saved draft is kept.');return false;}return true;}
 function apply(data){applying=true;try{savedShipmentId=data.pendingSavedShipmentId||null;suspendShipmentDraftPrices();const warnings=applyShipmentDraftInput(data,{recovered:true});finishShipmentDraftRestore({recovered:true});restored=true;messageText=warnings.join(' ');return capture();}finally{applying=false;}}
 function startNewAfterLinked(){if(!linkedOffer)return;const row=linkedOffer.row||current()?.draft;if(row&&!drafts.some(item=>item.id===row.id)){const {data:privateData,...metadata}=row;drafts.unshift(metadata);}client.reset();savedShipmentId=null;linkedOffer=null;completion=null;applying=true;try{clearShipmentDraftInput();finishShipmentDraftRestore({recovered:false});}finally{applying=false;}savedFingerprint='';dirty=false;restored=false;phase='idle';messageText='Ready for a new shipment. The earlier saved shipment is kept.';render();}
 function canHold(){
  return Boolean(person && !destroyed && (current()?.draft || dirty) && !current()?.blocked &&
   !linkedOffer && !confirmDiscard && !overwriteOffer && !unsavedOffer && !releaseEditor && !completion);
 }
 function hold(){
  if(!canHold() || !restoreAllowed())return false;
  // An autosave may still be writing the last field when Quick Jump opens.
  return afterCurrent(holdCustomerAndNext);
 }
 async function holdCustomerAndNext(){
  if(!canHold() || !restoreAllowed())return false;
  const seq=generation,key=liveKey();
  const captured=capture();
  const label=describeHeldDraft(captured);
  if(dirty||!current()?.draft){const ok=await saveNow();if(!ok||!isCurrent(seq,key))return false;}
  const held=current()?.draft;
  if(!held || !canHold() || !restoreAllowed())return false;
  heldLabels.set(held.id,label);
  if(!drafts.some(item=>item.id===held.id)){const {data:privateData,...metadata}=held;drafts.unshift({...metadata,label});}
  client.reset();savedShipmentId=null;linkedOffer=null;completion=null;applying=true;
  try{clearShipmentDraftInput();finishShipmentDraftRestore({recovered:false});}finally{applying=false;}
  savedFingerprint='';dirty=false;restored=false;phase='idle';
  messageText=`Held "${label}". Ready for the next customer — click Resume customer whenever they return.`;
  onAnnounce(messageText);
  render();
  document.querySelector('#counter-sender-name,#destinationStreet,#destination')?.focus({preventScroll:true});
  return true;
 }
 async function openLinkedShipment(){if(!linkedOffer)return false;const seq=generation,key=liveKey();if(typeof onOpenSavedShipment!=='function'){announce('Open Shipment history to continue the original saved shipment. This typing stays saved.');return false;}try{await onOpenSavedShipment(linkedOffer.data.pendingSavedShipmentId);if(!isCurrent(seq,key))return false;messageText='The original saved shipment was opened. Its payment and label status stay with that record.';return true;}catch(error){if(!isCurrent(seq,key))return false;if(error.status===404||/_NOT_FOUND$/.test(error.code||'')){linkedOffer.missing=true;render();return false;}throw error;}}
 async function switchDraft(row,{saveFirst=false}={}){
  const seq=generation,key=liveKey(),editor=[...document.querySelectorAll('.counter-layout,#counter-intake')];
  const editable=editor.filter(element=>!element.inert);
  for(const element of editable)element.inert=true;
  const release=()=>{if(releaseEditor!==release)return;releaseEditor=null;for(const element of editable)element.inert=false;};
  releaseEditor=release;
  render();
  let switched=false;
  try{
   if(saveFirst&&!await saveNow())return false;
   if(!isCurrent(seq,key))return false;
   switched=await continueDraft(row,{allowReplace:saveFirst});
   return switched;
  }finally{
   release();
   if(switched&&restored&&isCurrent(seq,key))document.querySelector('#counter-sender-name,#destinationStreet')?.focus({preventScroll:true});
  }
 }
 async function continueDraft(row,{allowReplace=false,memory=null}={}){
  if(!person||!restoreAllowed())return false;
  if(!allowReplace&&hasShipmentDraftWork(capture())){overwriteOffer=row;render();return false;}
  const seq=generation,key=liveKey(),prior=current()?.draft;
  if(!client.current().epoch){await client.list({includeExpired:row.expired===true});if(!isCurrent(seq,key))return false;}
  const reply=await client.claim(row,{confirmed:true,resumeExpired:row.expired===true});if(!isCurrent(seq,key))return false;
  if(prior&&prior.id!==row.id&&!drafts.some(item=>item.id===prior.id)){const {data:privateData,...metadata}=prior;drafts.unshift(metadata);}
  const data=memory||reply.draft.data;if(!data){phase='saved';messageText='This draft has no saved typing yet. Enter the shipment details below.';render();return true;}
  if(data.pendingSavedShipmentId){linkedOffer={data,row:reply.draft,missing:false};savedShipmentId=data.pendingSavedShipmentId;savedFingerprint=fingerprint(reply.draft.data);dirty=false;phase='saved';unsavedOffer=null;render();return true;}
  const applied=apply(data);savedFingerprint=fingerprint(reply.draft.data);dirty=fingerprint(applied)!==savedFingerprint;phase=dirty?'unsaved':'saved';drafts=drafts.filter(item=>item.id!==row.id);unsavedOffer=null;if(dirty)schedule();if(!releaseEditor)document.querySelector('#counter-sender-name,#destinationStreet')?.focus({preventScroll:true});render();return true;
 }
 async function resumeMemory(){
  const memory=unsavedOffer;if(!memory||!restoreAllowed())return;await run(async()=>{const seq=generation,key=liveKey(),target=client,listing=await loadDrafts();if(!isCurrent(seq,key))return false;const row=listing?.drafts?.find(item=>item.id===memory.draftId);if(row&&memory.revision!==null&&row.revision>memory.revision){unsavedOffer=null;announce('A newer version was saved elsewhere. Continue that saved shipment first. Your earlier typing stays in this app.');return false;}
   if(row)await continueDraft(row,{allowReplace:true,memory:memory.data});else{if(!target.current().epoch)await target.list();if(!isCurrent(seq,key))return false;await target.claim();if(!isCurrent(seq,key))return false;apply(memory.data);dirty=true;phase='unsaved';unsavedOffer=null;schedule();}render();});
 }
 async function discard(row){
  await run(async()=>{if(!row)return;const seq=generation,key=liveKey(),active=current()?.draft?.id===row.id,target=active?client:createWorkDraftClient({api,kind:'shipment',identity:liveKey});if(!active){await target.list({includeExpired:row.expired===true});if(!isCurrent(seq,key))return;await target.claim(row,{confirmed:true,resumeExpired:row.expired===true});}else if(target.current().pending)await resolvePending();if(!isCurrent(seq,key))return;await target.discard();if(!isCurrent(seq,key))return;confirmDiscard=null;drafts=drafts.filter(item=>item.id!==row.id);const wasLinked=linkedOffer?.row?.id===row.id;if(active||wasLinked){linkedOffer=null;savedShipmentId=null;suspended.delete(person.id);applying=true;try{clearShipmentDraftInput();finishShipmentDraftRestore({recovered:false});}finally{applying=false;}savedFingerprint='';dirty=false;restored=false;phase='idle';messageText='Draft discarded. Ready for a new shipment.';}else messageText='The older draft was discarded. Your current shipment stays here.';render();});
 }
 async function flush(){clearTimeout(timer);return person?afterCurrent(saveNow):true;}
 function switchPerson(next){
  if(next?.key===person?.key)return;remember();generation++;clearTimeout(timer);releaseEditor?.();client?.reset();task=null;person=next;drafts=[];savedFingerprint='';dirty=false;restored=false;confirmDiscard=null;overwriteOffer=null;unsavedOffer=null;includeExpired=false;phase='idle';messageText='';completion=null;savedShipmentId=null;linkedOffer=null;
  applying=true;try{suspendShipmentDraftPrices();clearShipmentDraftInput();finishShipmentDraftRestore({recovered:false});}finally{applying=false;}
  if(!person){client=null;render();return;}
  client=createWorkDraftClient({api,kind:'shipment',identity:liveKey});client.setFlushHandler(saveNow);unsavedOffer=suspended.get(person.id)||null;void run(()=>loadDrafts());render();
 }
 const staffChanged=event=>{const staff=event.type==='shipsimple:staff'&&event.detail&&Object.hasOwn(event.detail,'current')?event.detail:context().state?.staff;switchPerson(identityOf(staff));};
 for(const event of ['shipsimple:state','shipsimple:staff'])listen(document,event,staffChanged,true);
 listen(document,'shipsimple:staff-entry',event=>{if(event.detail?.required===true&&event.detail?.locking!==true)switchPerson(null);},true);
 listen(document,'shipsimple:before-employee-change',event=>{if(person)event.detail?.waitUntil?.(flush());});
 for(const event of ['input','change'])listen(document,event,e=>{if(e.target.closest?.('#package-form,#customer-sender,.counter-sender,#counter-intake,#recipient-details,.carrier-card,.packing-section')||e.target.id?.startsWith('counter-sender-')||e.target.id?.startsWith('counter-recipient-')||e.target.id==='silver-ticket'||e.target.id?.match(/^(amount|service|basis)-(dhl|fedex|ups|usps)$/))changed();});
 for(const event of ['shipsimple:boxes-changed','shipsimple:packing-changed','shipsimple:contents-screening','shipsimple:address-filled','shipsimple:sender-intake','shipsimple:carrier-quotes-changed'])listen(document,event,changed);
 listen(document,'shipsimple:shipment-draft-review',event=>{if(!applying&&!event.detail?.required){restored=false;render();}});
 listen(document,'shipsimple:shared-update',event=>{if((event.detail?.domains||[]).some(domain=>['all','work-drafts'].includes(domain))&&person&&!task&&!dirty)void run(()=>loadDrafts());});
 listen(document,'shipsimple:job-saved',event=>{
  const id=event.detail?.jobId;
  if(!id||!person||!current()?.draft)return;
  const seq=generation,key=liveKey(),target=client;
  completion=id;
  const sameShipment=()=>isCurrent(seq,key)&&completion===id;
  void afterCurrent(async()=>{
   if(!sameShipment())return;
   savedShipmentId=id;dirty=true;
   await saveNow();
   if(!sameShipment())return;
   try{await target.complete({kind:'shipment',id});}
   catch(error){
    if(!sameShipment())return;
    if(![400,404,409].includes(error.status))throw error;
    linkedOffer={data:capture(),row:current()?.draft,missing:false};
    target.reset();dirty=false;phase='saved';messageText='';render();return;
   }
   if(!sameShipment())return;
   completion=null;dirty=false;savedShipmentId=null;savedFingerprint=fingerprint(capture());
   phase='idle';messageText='';restored=false;suspended.delete(person.id);render();
  });
 });
 const reset=document.getElementById('confirm-reset');if(reset)listen(reset,'click',()=>{const seq=generation,key=liveKey(),target=client;clearTimeout(timer);if(!person)return;confirmDiscard=null;void afterCurrent(async()=>{if(target.current().pending)await resolvePending();if(!isCurrent(seq,key))return;if(target.current().draft)await target.discard();if(!isCurrent(seq,key))return;dirty=false;savedFingerprint='';phase='idle';restored=false;completion=null;savedShipmentId=null;linkedOffer=null;messageText='';suspended.delete(person.id);render();});});
 listen(window,'beforeunload',event=>{if(person&&(dirty||current()?.pending)){remember();event.preventDefault();event.returnValue='';}});
 listen(document,'visibilitychange',()=>{if(document.hidden&&person&&dirty&&!task)void run(saveNow);});
 // Initial signed-in typing belongs to this employee. Do not erase it merely
 // because the module was attached after the rest of the counter initialized.
 const initial=identityOf(context().state?.staff);if(initial){person=initial;client=createWorkDraftClient({api,kind:'shipment',identity:liveKey});client.setFlushHandler(saveNow);void run(()=>loadDrafts());}else{applying=true;try{clearShipmentDraftInput();finishShipmentDraftRestore({recovered:false});}finally{applying=false;}}
 render();return {flush,canHold,hold,refresh:()=>run(()=>loadDrafts()),status:()=>({phase,dirty,restored,draftId:current()?.draft?.id||null}),destroy(){destroyed=true;clearTimeout(timer);releaseEditor?.();client?.reset();for(const stop of listeners)stop();for(const[el,wasInert]of linkedInert)el.inert=wasInert;linkedInert.clear();section.remove();suspended.clear();}};
}
