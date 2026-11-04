import {privateViewIdentity,privateViewCurrent} from './private-view-scope.mjs';
import {announce} from './app.mjs';
const pending=new Map();
const names={submitted:'Waiting for carrier',refunded:'Refund reported by carrier',rejected:'Carrier rejected refund',not_applicable:'Carrier says not applicable',unknown:'Could not confirm',partial:'Different results across boxes'};
const reasons={source_mismatch:'Original details did not match',source_unavailable:'Original account unavailable',not_found:'Original shipment not found',timeout:'Carrier took too long',operation_timeout:'Check took too long',not_supplied:'Carrier did not supply a status',response_too_large:'Carrier reply needs manual review',unreadable_response:'Carrier reply could not be read',provider_unavailable:'Carrier unavailable',rate_limited:'Carrier asked us to wait'};
const el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(css)n.className=css;return n;};
export const cancellationTitle=job=>job.cancellationReviewRequired||job.cancellation?.reviewRequired?'Cancellation needs original-account review':job.cancellation?.groupResolved?'Carrier reports all boxes refunded':null;
/** Explicit owner GET-only checks. No polling, carrier cancellation, printing,
 * customer refund or invoice-credit action is available from this panel. */
export function createCancellationPanel(job,{api,getContext,onSaved,openOwner,onOwnerUnlocked,isTaskCurrent=()=>true}={}){
 if(!job.cancellation)return null;
 const section=el('section',undefined,'cancellation-check-panel checkout-card');section.setAttribute('aria-label','Cancellation status');
 const state=()=>getContext()?.state,identity=privateViewIdentity(state()),who=state()?.staff?.current?.id,active=()=>section.isConnected&&privateViewCurrent(state(),identity,{owner:true})&&document.body.dataset.staffEntryRequired!=='true';
 let stopped=false,busy=false,generation=0,canRetry=false,blocked=false;
 const message=el('p',undefined,'checkout-small');message.setAttribute('role','status');
 const button=(text,work,primary=false)=>{const n=el('button',text,primary?'primary-button full-width':'secondary-button full-width');n.type='button';n.addEventListener('click',work);return n;};
 function mask(){if(stopped)return;stopped=true;generation++;busy=false;section.replaceChildren(el('h3','Cancellation check saved with the shipment'),el('p','Owner access changed. Reopen this saved shipment with your employee PIN and owner access. Any accepted observation stays saved.'));cleanup();}
 const reflect=()=>{if(section.isConnected&&!privateViewCurrent(state(),identity,{}))mask();};
 const events=['shipsimple:state','shipsimple:staff','shipsimple:manager','shipsimple:staff-entry'];for(const event of events)document.addEventListener(event,reflect);
 const timer=setInterval(()=>{if(!section.isConnected){cleanup();return;}if(!privateViewCurrent(state(),identity,{})||document.body.dataset.staffEntryRequired==='true')mask();},500);
 function cleanup(){clearInterval(timer);for(const event of events)document.removeEventListener(event,reflect);}
 async function unlockOwner(){
  const personKey=value=>JSON.stringify([value?.staff?.current?[value.staff.current.id,value.staff.current.name,value.staff.current.role,value.staff.current.signInKey,value.staff.current.signedInAt,value.staff.current.authVersion]:null,value?.staff?.permissionPolicy?.revision,(()=>{const s=value?.station||value?.register?.station||{};return [s.id||s.stationId,s.shared??s.sharedStore,s.deviceId,s.authGeneration];})(),value?.practice?.id]),expected=personKey(state()),ownerDialog=document.getElementById('manager-dialog'),form=document.getElementById('unlock-form');
  const current=()=>isTaskCurrent()&&personKey(state())===expected&&!!state()?.staff?.current&&document.body.dataset.staffEntryRequired!=='true';
  let submitted=false,finished=false;
  function end(){if(finished)return;finished=true;document.removeEventListener('shipsimple:manager',updated);for(const event of ['shipsimple:staff','shipsimple:state','shipsimple:staff-entry'])document.removeEventListener(event,changed);ownerDialog?.removeEventListener('close',end);form?.removeEventListener('submit',submit,true);}
  function changed(){if(!current())end();}
  function submit(event){if(!current()){event.preventDefault();end();return;}submitted=true;}
  function updated(){if(!current()){end();return;}if(submitted&&ownerDialog?.open&&privateViewCurrent(state(),privateViewIdentity(state()),{owner:true})){end();ownerDialog.close();announce('Owner access unlocked. The same saved shipment is ready to review.');onOwnerUnlocked?.();}}
  try{
   const freshState=await api('/api/session',undefined,'GET');if(!current()||personKey(freshState)!==expected)return mask();
   cleanup();document.addEventListener('shipsimple:manager',updated);for(const event of ['shipsimple:staff','shipsimple:state','shipsimple:staff-entry'])document.addEventListener(event,changed);ownerDialog?.addEventListener('close',end);form?.addEventListener('submit',submit,true);
   await openOwner?.({isCurrent:current});if(!current()||!ownerDialog?.open)end();
  }catch(error){end();if(current()){message.textContent=error.message;announce(error.message);}}
 }
 function render(){
  if(stopped)return;section.replaceChildren(el('h3','Check the original cancellation'),el('p','This checks EasyPost without sending another cancellation. It does not refund the customer or confirm an invoice credit.','checkout-small'));
  const summary=job.cancellation;
  if(!who){section.append(el('p','Choose your name and sign in with your employee PIN before recording a check.'));return;}
  if(!privateViewCurrent(state(),identity,{owner:true})){section.append(el('p','Unlock owner access, then return to this same saved shipment. No carrier check starts until you choose it.'),button('Unlock owner access',()=>{if(!privateViewCurrent(state(),identity,{}))return mask();void unlockOwner();}));return;}
  if(!summary.available){section.append(el('p',summary.notice,'notice amber'));return;}
  if(summary.groupResolved)section.append(el('p',summary.latest?.aggregate==='refunded'?'Every original box was independently reported refunded by EasyPost.':'An earlier check confirmed every original box. The latest unavailable result does not undo that saved observation.','notice'));
  else if(summary.singleOriginalConfirmed)section.append(el('p','The original single-label cancellation result is saved. You may request a fresh status check; customer payment and invoice credit remain separate.','notice'));
  else section.append(el('p',summary.conflictingObservationId?'A newer matched result conflicts with the earlier all-box result. The owner must review the exact original account.':'Keep these labels unused. Every original box needs its own result; an earlier first-box reply does not confirm the whole group.','notice amber'));
  if(summary.latest){section.append(el('p','Last check: '+new Date(summary.latest.at).toLocaleString()+' · '+(names[summary.latest.aggregate]||'Needs review'),'checkout-small'));const list=el('ul',undefined,'tracking-list');for(const box of summary.latest.boxes)list.append(el('li','Box '+box.sequenceNumber+' · '+(names[box.status]||'Could not confirm')+(box.reason?' — '+(reasons[box.reason]||'Review original account'):'')+' · '+box.trackingNumber));section.append(list);}
  else section.append(el('p','No independent all-box check is saved yet.','checkout-small'));

  const intent=pending.get(job.id);if(intent&&intent.staffId!==who)section.append(el('p','An earlier employee’s check may be saved. Check its original saved result first. Their unfinished request cannot be replayed by another employee.','checkout-small'));
  if(blocked)section.append(button('Show latest saved status',()=>run('latest'),true));
  else if(intent){section.append(button(canRetry?'Run this same status check':'Check saved result',()=>run(canRetry?'retry':'recover'),true));}
  else if(summary.observationCount>=summary.limit)section.append(el('p','Check history is full. Keep the originals and arrange an owner capacity review.','notice amber'));
  else section.append(button('Check cancellation status',()=>run('new'),true));
  section.append(el('p','Rejected or not-applicable results need manual review in the original account. ShipSimple cannot close those exceptions automatically.','checkout-small'),message);
  for(const control of section.querySelectorAll('button'))control.disabled=busy;
 }
 async function fresh(){const current=await api('/api/session',undefined,'GET');if(!active()||privateViewIdentity(current)!==identity||!privateViewCurrent(current,identity,{owner:true}))throw Object.assign(Error('Reopen the original owner review.'),{stale:true});}
 async function run(mode){
  if(busy||!active())return mask();const own=++generation;busy=true;message.textContent=mode==='recover'?'Checking the original saved request…':'Checking each original box. No new cancellation will be sent…';render();
  try{
   await fresh();if(own!==generation)return;
   if(mode==='latest'){const latest=await api('/api/shipments/'+job.id,undefined,'GET');if(!active()||own!==generation)return;onSaved?.(latest);return;}
   if(mode==='new')pending.set(job.id,{staffId:who,payload:{requestId:crypto.randomUUID(),expectedCheckCount:job.cancellation.observationCount,sourceBinding:job.cancellation.sourceBinding,confirmed:true}});
   const intent=pending.get(job.id);if(!intent||intent.staffId!==who&&mode!=='recover')return mask();
   let result;
   if(mode==='recover'){
    result=await api('/api/shipments/'+job.id+'/cancellation-checks/'+intent.payload.requestId,undefined,'GET');if(!active()||own!==generation)return;job={...job,cancellation:result.summary};pending.delete(job.id);canRetry=false;await fresh();
    // Reopen the complete current job rather than replaying a new lookup.
    const latest=await api('/api/shipments/'+job.id,undefined,'GET');if(!active()||own!==generation)return;onSaved?.(latest);return;
   }
   result=await api('/api/shipments/'+job.id+'/cancellation-status',intent.payload);if(!active()||own!==generation)return;await fresh();if(!active()||own!==generation)return;pending.delete(job.id);canRetry=false;onSaved?.(result);
  }catch(error){if(own!==generation||!active()||error.stale)return mask();if(mode==='recover'&&error.status===404){if(pending.get(job.id)?.staffId!==who){pending.delete(job.id);blocked=true;message.textContent='No saved observation was found for the earlier employee. Show the latest saved status before choosing a fresh check under your own name.';}else{canRetry=true;message.textContent='No saved observation was found. Choose Run this same status check only if you want another GET-only check of the original boxes.';}}else if(['CANCELLATION_CHECK_CAPACITY','CANCELLATION_CHECK_CHANGED','CANCELLATION_CHECK_SOURCE_CHANGED','CANCELLATION_CHECK_REQUEST_CONFLICT','CANCELLATION_SUBMISSION_REQUIRED','ORIGINAL_CARRIER_ACCOUNT_REQUIRED','DRAFT_SOURCE_CHANGED'].includes(error.code)){pending.delete(job.id);blocked=true;message.textContent=error.message+' Show the latest saved status. No new cancellation or refund was sent.';}else message.textContent=error.message+' Choose Check saved result before starting anything else.';}
  finally{if(own===generation&&!stopped){busy=false;render();}}
 }
 render();return section;
}
