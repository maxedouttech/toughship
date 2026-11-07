import {privateViewIdentity,privateViewAllowed} from './private-view-scope.mjs';

const pending=new Map();
const statuses={unknown:'No clear carrier status',pre_transit:'Label created. Waiting for the carrier',in_transit:'On the way',out_for_delivery:'Out for delivery',delivered:'Carrier reports delivered',available_for_pickup:'Carrier says ready for pickup',return_to_sender:'Returning to sender',failure:'Carrier reports a delivery problem',cancelled:'Carrier reports cancelled',error:'Carrier reports a tracking problem'};
export const trackingStatusLabel=status=>Object.hasOwn(statuses,status)?statuses[status]:'Status needs review';
const carrierDetails={address_correction:'Carrier says the address needs correction',awaiting_information:'Carrier needs more information',damaged:'Carrier reports package damage',delayed:'Carrier reports a delay',delivery_exception:'Delivery needs attention',expired:'Carrier reports expired tracking',failure:'Carrier reports a delivery problem',held:'Carrier is holding this package',lost:'Carrier reports this package missing',refused:'Delivery was refused',return:'Carrier reports a return',transit_exception:'Travel needs carrier review',weather_delay:'Carrier reports a weather delay'};
const carrierIssue=value=>carrierDetails[value?.statusDetail]||(value?.statusDetail==='unrecognized'&&value.detailText?'Carrier detail: '+value.detailText:null);
const reasons={tracker_missing:'The original tracking record is not available.',tracker_id_changed:'The tracking reference differs from the original.',original_credentials_unavailable:'The original carrier connection is unavailable.',source_mismatch:'The carrier reply did not match the original box.',not_found:'The original carrier record was not found.',rate_limited:'The carrier asked us to wait.',timeout:'The carrier took too long.',operation_timeout:'The check took too long.',response_too_large:'The carrier reply needs manual review.',unreadable_response:'The carrier reply could not be read.',provider_unavailable:'The carrier could not be reached.',unsupported_status:'The carrier supplied an unsupported status.',unsupported_field:'The carrier reply needs manual review.'};
const el=(tag,text,css)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(css)node.className=css;return node;};
const button=(text,work,primary=false)=>{const node=el('button',text,primary?'primary-button':'secondary-button');node.type='button';node.addEventListener('click',work);return node;};
const counted=(value,one,many=one+'s')=>`${value??'Unknown'} ${value===1?one:many}`;
const when=value=>value===null||value===undefined?'Time not supplied':new Date(value).toLocaleString();
// Counter tracking does not require or adopt an owner lease. Employee PIN,
// policy, permissions, physical/logical register and practice identity remain.
const identity=state=>state?privateViewIdentity({...state,manager:{}}):null;
const allowed=state=>privateViewAllowed(state,{capability:'counter'})&&document.body.dataset.staffEntryRequired!=='true';
const events=['shipsimple:state','shipsimple:staff','shipsimple:staff-entry'];

function scope(getContext,connected,onEnd){
 const state=()=>getContext()?.state,key=identity(state());let ended=false;
 const current=()=>!ended&&connected()&&key!==null&&key===identity(state())&&allowed(state());
 const end=()=>{if(ended)return;ended=true;cleanup();onEnd();};
 const reflect=()=>{if(!ended&&(!allowed(state())||identity(state())!==key))end();};
 for(const event of events)document.addEventListener(event,reflect);
 const timer=setInterval(()=>{if(!connected()){cleanup();return;}reflect();},500);
 function cleanup(){ended=true;clearInterval(timer);for(const event of events)document.removeEventListener(event,reflect);}
 return {state,current,cleanup,async fresh(api){if(!current()){end();throw Object.assign(Error('Reopen tracking with your employee PIN.'),{stale:true});}let latest;try{latest=await api('/api/session',undefined,'GET');}catch(error){end();throw Object.assign(error,{stale:true});}if(!current()||identity(latest)!==key||!allowed(latest)){end();throw Object.assign(Error('Employee access changed. Reopen the saved shipment.'),{stale:true});}}};
}

export function createSavedTrackingPanel(job,{api,getContext}={}){
 if(job.kind==='untracked_postage'||!['purchased','void_requested','voided','external_completed','handled_on_carrier'].includes(job.status))return null;
 const section=el('details',undefined,'shipment-tracking saved-tracking');section.append(el('summary','Carrier updates'));
 const body=el('div'),message=el('p','Opening saved tracking…','tracking-message');message.setAttribute('role','status');section.append(body,message);
 let summary=null,busy=false,generation=0,stopped=false,retryReady=false,loaded=false,shownIssues=20,blocked=false;const noteDrafts=new Map();
 const owner=scope(getContext,()=>section.isConnected,()=>{stopped=true;generation++;noteDrafts.clear();body.replaceChildren(el('p','Employee access changed. Reopen this saved shipment with your own PIN.'));message.textContent='Any accepted carrier check or review stays saved.';});
 const active=()=>!stopped&&owner.current();
 const rowPending=()=>pending.get(job.id),who=()=>owner.state()?.staff?.current?.id;
 function render(){
  if(!active())return;body.replaceChildren(el('p','Saved carrier reports only. These do not change package pickup, store custody, customer payment or postage cancellation.','tracking-explainer'));
  if(!summary){const open=button('Open saved report',()=>run('saved'),true);open.disabled=busy;body.append(open);return;}
  if(summary.latest)body.append(el('p',(summary.latest.actor?.staffId===null?'Last automatic check: ':'Last saved check: ')+when(summary.latest.observedAt),'tracking-last-check'));
  else body.append(el('p','No carrier check has been saved for this shipment.','tracking-last-check'));
  if(summary.allBoxesDelivered)body.append(el('p','The latest matched report says every original box was delivered. Store pickup and custody records stay separate.','tracking-notice'));
  const boxes=el('div',undefined,'tracking-boxes');for(const box of summary.boxes||[]){
   const row=el('article',undefined,'tracking-box'),latest=box.latest?.box,last=box.lastKnown?.box;
   row.append(el('h4','Box '+box.sequenceNumber),el('p',box.trackingNumber,'tracking-number'));
   if(latest?.kind==='lookup_failure'){row.classList.add('tracking-lookup');row.append(el('strong','Could not check this box'),el('p',reasons[latest.reason]||'Use the original carrier account to check this box.'));if(last)row.append(el('p','Earlier saved report: '+(statuses[last.status]||'Status unavailable')+' · '+when(box.lastKnown.observedAt),'tracking-muted'));}
   else if(latest){row.append(el('strong',trackingStatusLabel(latest.status)),el('p','Carrier time: '+when(latest.providerUpdatedAt),'tracking-muted'));const detail=carrierIssue(latest);if(detail)row.append(el('p',detail,'tracking-notice'));if(latest.estimatedDelivery)row.append(el('p','Carrier estimate: '+when(latest.estimatedDelivery)));}
   if(latest?.scans?.length){const scans=el('details');scans.append(el('summary','Recent carrier scans'));for(const scan of latest.scans)scans.append(el('p',when(scan.at)+(scan.at?'':' · '+(scan.rawTime||'No carrier time'))+' · '+scan.message+(scan.location?' · '+scan.location:'')));row.append(scans);}
   if(latest?.coverage?.limited)row.append(el('p',`${latest.coverage.retained} of ${latest.coverage.supplied} supplied scans shown. Open the original carrier account for the full history.`,'tracking-muted'));
   boxes.append(row);
  }body.append(boxes);
  const issues=summary.issues||[],outstanding=issues.filter(issue=>!issue.reviewed);
  if(issues.length){
   const area=el('section',undefined,'tracking-review-list');area.append(el('h4',outstanding.length?'Tracking to review':'Saved review notes'),el('p','Mark reviewed records a staff review. It does not clear a carrier problem or mark a package collected.','tracking-muted'));
   if(summary.actionCount>=32)area.append(el('p','Review-note history is full. Keep the saved notes and ask the owner to review capacity. Carrier checks remain separate.','tracking-notice'));
   for(const issue of [...issues].reverse().slice(0,shownIssues)){
    const card=el('article',undefined,'tracking-review-card'),heading=issue.kind==='lookup_problem'?'Check unavailable':issue.kind==='carrier_conflict'?'Conflicting carrier reports':'Carrier issue';
    card.append(el('h5',`Box ${issue.sequenceNumber} · ${heading}`),el('p',issue.kind==='lookup_problem'?(reasons[issue.facts.reason]||'Check the original carrier account.'):issue.kind==='carrier_conflict'?'Carrier claims differ or arrived out of order. Earlier reports are kept; review the original account.':carrierIssue(issue.facts)||statuses[issue.facts.status]||'Review the original carrier report.'),el('p',(issue.current?'Still present in the saved report':'Earlier saved issue')+' · '+when(issue.firstObservedAt),'tracking-muted'));
    if(issue.reviewed)card.append(el('p','Reviewed by staff. Carrier facts remain unchanged.','tracking-reviewed'));else{const mark=button('Mark reviewed',()=>run('review',{issue,action:'acknowledge',note:''}));mark.dataset.trackingWrite='true';card.append(mark);}
    const notes=el('details');notes.append(el('summary','Follow-up notes'));for(const note of issue.followUps||[])notes.append(el('p',`${note.actor.name} · ${when(note.at)} · ${note.action==='acknowledge'?'Marked reviewed':note.note}`));
    const label=el('label','Add a short note'),input=el('input');input.type='text';input.maxLength=300;input.autocomplete='off';input.value=noteDrafts.get(issue.fingerprint)||'';input.addEventListener('input',()=>noteDrafts.set(issue.fingerprint,input.value));label.append(input);const saveNote=button('Save note',()=>{const value=input.value.normalize('NFC').trim();if(!value){message.textContent='Type a short follow-up note first.';input.focus();return;}if(new TextEncoder().encode(value).length>300){message.textContent='Shorten this note a little, then save.';input.focus();return;}void run('review',{issue,action:'follow_up',note:value});});saveNote.dataset.trackingWrite='true';notes.append(label,saveNote);card.append(notes);area.append(card);
   }
   if(issues.length>shownIssues)area.append(button('More saved issues',()=>{shownIssues+=20;render();}));body.append(area);
  }
  const intent=rowPending();
  if(blocked)body.append(button('Open latest saved report',()=>run('latest'),true));
  else if(intent){body.append(el('p','A request may already be saved. Open its original result before starting another check.','tracking-notice'),button(retryReady&&intent.staffId===who()?'Check this same request':'Check saved result',()=>run(retryReady&&intent.staffId===who()?'retry':'recover'),true));if(retryReady)body.append(button('Use latest saved report',()=>run('latest')));}
  else if(!summary.supported&&summary.sourceBinding===null)body.append(el('p','Use this shipment’s original carrier account for tracking. Automatic saved checks are not supported for this path.','tracking-notice'));
  else if(!who())body.append(el('p','Sign in with your own employee PIN before saving a carrier check.'));
  else if(!owner.state()?.shippingAssistance?.tracking)body.append(el('p','Online checks are off. Saved reports remain available. Ask the owner to review the carrier connection.','tracking-notice'));
  else if(summary.observationCount>=32)body.append(el('p','Saved tracking history is full. Keep its original reports and ask the owner to review capacity.','tracking-notice'));
  else body.append(button('Check carrier now',()=>run('new'),true));
  for(const control of body.querySelectorAll('button,input'))control.disabled=busy||blocked&&(control.tagName==='INPUT'||control.dataset.trackingWrite==='true')||!!intent&&(control.tagName==='INPUT'||control.dataset.trackingWrite==='true')||summary.actionCount>=32&&(control.tagName==='INPUT'||control.dataset.trackingWrite==='true');
 }
 async function run(mode,review){
  if(busy||!active())return;const own=++generation;busy=true;message.textContent=mode==='saved'||mode==='latest'?'Opening saved report…':mode==='recover'?'Opening the original saved result…':mode==='review'?'Saving the review note…':'Checking each original box…';render();
  try{
   await owner.fresh(api);if(own!==generation||!active())return;
   if(mode==='saved'||mode==='latest'){const data=await api('/api/shipments/'+job.id+'/tracking',undefined,'GET');await owner.fresh(api);if(own!==generation||!active())return;summary=data;loaded=true;if(mode==='latest'){pending.delete(job.id);retryReady=false;blocked=false;}message.textContent='Saved reports opened. No carrier lookup was started.';return;}
   if(mode==='new')pending.set(job.id,{staffId:who(),kind:'check',payload:{requestId:crypto.randomUUID(),expectedObservationCount:summary.observationCount,sourceBinding:summary.sourceBinding}});
   if(mode==='review'){if(rowPending()){message.textContent='Open the pending request’s saved result first.';return;}pending.set(job.id,{staffId:who(),kind:'review',payload:{requestId:crypto.randomUUID(),expectedActionCount:summary.actionCount,expectedObservationCount:summary.observationCount,issueFingerprint:review.issue.fingerprint,action:review.action,note:review.note}});}
   const intent=rowPending();if(!intent||mode!=='recover'&&intent.staffId!==who())return;
   const data=mode==='recover'?await api('/api/shipments/'+job.id+'/tracking/requests/'+intent.payload.requestId,undefined,'GET'):await api('/api/shipments/'+job.id+'/tracking/'+(intent.kind==='review'?'review':'refresh'),intent.payload);
   await owner.fresh(api);if(own!==generation||!active())return;summary=data.summary;if(intent.kind==='review'&&intent.payload.action==='follow_up')noteDrafts.delete(intent.payload.issueFingerprint);pending.delete(job.id);retryReady=false;message.textContent=mode==='recover'?'Original saved result opened. No carrier lookup was repeated.':intent.kind==='review'?'Review saved. Carrier facts, payment and custody are unchanged.':'Carrier report saved. Check each box’s result below.';
  }catch(error){if(own!==generation||!active()||error.stale)return;try{await owner.fresh(api);}catch{return;}if(own!==generation||!active())return;if(mode==='recover'&&error.status===404){retryReady=true;message.textContent=rowPending()?.staffId===who()?'No saved result was found. You may explicitly check this same request, or open the latest saved report first.':'No saved result was found for the earlier employee. Open the latest saved report before starting a new check under your own name.';}else if(['TRACKING_CHECK_BUSY','TRACKING_CHECK_CHANGED','TRACKING_SOURCE_CHANGED','TRACKING_REQUEST_CONFLICT','TRACKING_RECORD_CAPACITY','TRACKING_INDEX_CAPACITY','TRACKING_HISTORY_CAPACITY','TRACKING_UPDATES_DISABLED','TRACKING_NOT_READY'].includes(error.code)){pending.delete(job.id);retryReady=false;blocked=true;message.textContent=error.message+' Open the latest saved report before continuing.';}else message.textContent=error.message+(rowPending()?' Choose Check saved result before doing anything again.':'');}
  finally{if(own===generation&&!stopped){busy=false;render();}}
 }
 section.addEventListener('toggle',()=>{if(section.open&&!loaded&&!busy)void run('saved');});queueMicrotask(()=>{if(active())void run('saved');});return section;
}

export function initTrackingInbox({api,getContext,openShipment,backToShipments}={}){
 const dialog=el('dialog',undefined,'tracking-inbox-dialog');dialog.id='tracking-inbox-dialog';dialog.setAttribute('aria-labelledby','tracking-inbox-title');
 const heading=el('div',undefined,'dialog-heading'),title=el('h2','Tracking to review');title.id='tracking-inbox-title';const close=button('Close',()=>dialog.close());close.className='close-button';heading.append(title,close);
 const message=el('p',undefined,'tracking-message');message.setAttribute('role','status');const select=el('select');select.id='tracking-inbox-view';const label=el('label','Show');label.htmlFor=select.id;for(const[value,text]of [['to_review','Needs staff review'],['carrier_issues','Carrier issues'],['lookup_problems','Checks unavailable'],['all_saved_checks','All saved checks']]){const option=el('option',text);option.value=value;select.append(option);}label.append(select);
 const cards=el('div',undefined,'tracking-inbox-cards'),coverage=el('p',undefined,'tracking-muted'),pages=el('nav',undefined,'tracking-inbox-pages');pages.setAttribute('aria-label','Saved tracking pages');const previous=button('Previous',()=>load(stack.pop()??null,false)),next=button('More saved records',()=>{stack.push(cursor);void load(nextCursor,false);}),refresh=button('Refresh saved list',()=>{stack=[];void load(null,false);});pages.append(previous,next,refresh);
 const back=button('Back to shipments',()=>{dialog.close();backToShipments?.();});dialog.append(heading,el('p','Review saved carrier updates. For a new update, open a shipment and choose Check carrier now.','dialog-intro'),label,message,cards,coverage,pages,back);document.body.append(dialog);
 let view=null,busy=false,generation=0,cursor=null,nextCursor=null,stack=[];
 function clear(){generation++;busy=false;cards.replaceChildren();coverage.textContent='';message.textContent='';select.value='to_review';stack=[];cursor=null;nextCursor=null;view?.cleanup();view=null;}
 dialog.addEventListener('close',()=>{if(!dialog.open)clear();});dialog.addEventListener('cancel',()=>{generation++;});select.addEventListener('change',()=>{stack=[];void load(null,false);});
 async function load(after){
  if(busy||!view?.current())return;const access=view,own=++generation;busy=true;message.textContent='Opening saved tracking…';cards.replaceChildren();coverage.textContent='';for(const control of [select,previous,next,refresh])control.disabled=true;
  try{await access.fresh(api);if(own!==generation||view!==access||!dialog.open||!access.current())return;const params=new URLSearchParams({view:select.value,limit:'20'});if(after)params.set('cursor',after);const data=await api('/api/shipments/tracking-issues?'+params,undefined,'GET');if(own!==generation||view!==access||!dialog.open||!access.current())return;await access.fresh(api);if(own!==generation||!dialog.open||!access.current())return;cursor=after;nextCursor=data.nextCursor;
   for(const row of data.shipments){const card=el('article',undefined,'tracking-inbox-card');card.append(el('h3',row.recipientName||row.receiptNumber||'Saved shipment'),el('p',`${row.carrier.toUpperCase()} · ${row.packageCount} ${row.packageCount===1?'box':'boxes'} · Checked ${when(row.checkedAt)}`),el('p',`${counted(row.carrierIssueCount,'carrier issue')} · ${counted(row.lookupProblemCount,'unavailable check')} · ${row.unreviewedCount??'Unknown'} saved ${row.unreviewedCount===1?'issue':'issues'} to review`));if(row.indexReviewRequired)card.append(el('p','This shipment’s saved tracking needs review. Open the shipment for details.','tracking-notice'));card.append(button('Open shipment',async()=>{if(busy||view!==access||!access.current())return;try{await access.fresh(api);if(view!==access||!access.current())return;dialog.close();await openShipment?.(row.id);}catch(error){if(access.current())message.textContent=error.message;}}));cards.append(card);}
   message.textContent=data.shipments.length?`${data.shipments.length} saved ${data.shipments.length===1?'shipment':'shipments'} shown.`:data.hasMore?'No matching saved issue on this page. Choose More saved records to continue.':'No saved issue matches this view. Open a shipment if you need a new carrier update.';
   const covered=[`${counted(data.coverage.inspectedMetadata,'shipment record')} checked on this page.`];if(data.coverage.unmeasuredInspected>0)covered.push(`${counted(data.coverage.unmeasuredInspected,'shipment')} ${data.coverage.unmeasuredInspected===1?'has':'have'} no saved carrier update.`);if(data.coverage.unscannedRemainder>0)covered.push(`${counted(data.coverage.unscannedRemainder,'more shipment')} ${data.coverage.unscannedRemainder===1?'is':'are'} outside this page.`);covered.push('Only saved checks are covered.');coverage.textContent=covered.join(' ');previous.disabled=!stack.length;next.disabled=!data.hasMore;
  }catch(error){if(own===generation&&dialog.open&&access.current()){message.textContent=error.message+' Refresh the saved list to start again.';nextCursor=null;next.disabled=true;previous.disabled=true;}}
  finally{if(own===generation&&dialog.open&&access.current()){busy=false;select.disabled=false;refresh.disabled=false;}}
 }
 return {open(){if(dialog.open)return true;clear();view=scope(getContext,()=>dialog.open,()=>{cards.replaceChildren();coverage.textContent='';dialog.close();});if(!allowed(getContext()?.state)){view.cleanup();view=null;return false;}dialog.showModal();void load(null);return true;}};
}
