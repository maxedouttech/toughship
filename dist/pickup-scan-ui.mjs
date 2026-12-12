import {createWorkDraftClient} from './work-drafts-client.mjs';
import {privateViewIdentity,privateViewAllowed} from './private-view-scope.mjs';
import {matchPickupScan,validatePickupScanEvidence,validateCarrierPickupDraft,pickupRequestContent} from './pickup-scan-core.mjs';
const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
const button=(text,action)=>{const node=el('button',text,'pkg-button');node.type='button';node.addEventListener('click',action);return node;};
const sha=async value=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value))))].map(value=>value.toString(16).padStart(2,'0')).join('');
const stale=()=>Error('This pickup view changed. Reopen your own saved checklist.');

/** One mode inside the existing package desk. No browser storage or provider effects. */
export function initCarrierPickupScan({api,getContext,host,footer,dialog,onChecklist,onReceipt,onCounted,onList}){
 const style=el('link');style.rel='stylesheet';style.href=new URL('./pickup-scan-ui.css',import.meta.url).href;document.head.append(style);
 const volatile=new Map();let seq=0,runId=0,binding=null,client=null,data=null,liveEntries=[],earlierEntries=[],timer=null,tail=Promise.resolve(),busy=false,localId=null,status=null,panel=null,completed=false,draftIdentity=null,countedReview=null,entryMode='scanner';
 const state=()=>getContext()?.state,person=()=>state()?.staff?.current,employee=()=>person()?.id||null,allowed=()=>!!person()?.signInKey&&privateViewAllowed(state(),{capability:'counter'})&&state()?.staff?.signInRequired!==true;
 const current=(version=seq)=>version===seq&&dialog.open&&binding===privateViewIdentity(state())&&allowed();
 const guard=version=>{if(!current(version))throw stale();};
 const say=(text,error=false)=>{if(status?.isConnected){status.textContent=text;status.classList.toggle('pkg-error',error);}};
 const makeClient=()=>createWorkDraftClient({api,kind:'carrier_pickup',identity:()=>[person()?.id,person()?.signInKey,state()?.station?.id]});
 function remember(){if(!data||!localId||completed)return;const owner=client?.current().draft?.ownerStaffId||localId.owner;if(!owner)return;const rows=volatile.get(owner)||[],record={id:localId.id,data:structuredClone(data),draftIdentity,draft:client?.current().draft||null,pending:client?.current().pending||null};const at=rows.findIndex(row=>row.id===record.id);if(at<0)rows.push(record);else rows[at]=record;volatile.set(owner,rows);}
 function hide(){remember();clearTimeout(timer);seq++;runId++;busy=false;binding=null;client?.reset();client=null;data=null;draftIdentity=null;countedReview=null;liveEntries=[];earlierEntries=[];entryMode='scanner';panel=null;status=null;}
 function privacy(){if(binding!==null&&(!allowed()||binding!==privateViewIdentity(state()))){hide();host.replaceChildren(el('p','This pickup checklist is hidden. Sign in and reopen Carrier pickups to continue your own saved work.'));footer.replaceChildren();}}
 for(const name of ['shipsimple:state','shipsimple:staff','shipsimple:manager'])document.addEventListener(name,privacy);
 document.addEventListener('shipsimple:before-employee-change',event=>{if(binding!==null){remember();event.detail?.waitUntil?.(saveDraft().catch(()=>false));}});
 async function call(path,payload,version=seq){guard(version);const reply=await api(path,payload,payload===undefined?'GET':'POST');guard(version);return reply;}
 async function run(work){if(busy||!current())return;const version=seq,own=++runId;busy=true;if(panel)panel.inert=true;try{await work(version);}catch(error){if(current(version)&&runId===own)say(error.message||'Keep this checklist and check its original saved result.',true);}finally{if(current(version)&&runId===own){busy=false;if(panel)panel.inert=false;}}}
 async function settleDraft(ownClient,version){if(!ownClient.current().pending)return;try{await ownClient.recover();}catch(error){guard(version);if(error.status!==404)throw error;await ownClient.retry();}guard(version);}
 let revision=0;
 function saveStatus(text,error=false){
  const notice=panel?.querySelector('.pkg-scan-save-status');
  if(notice){notice.textContent=text;notice.classList.toggle('pkg-error',error);}
 }
 async function saveDraft(){if(!data||completed)return true;const version=seq,editing=revision,ownClient=client,snapshot=validateCarrierPickupDraft(data);remember();const work=tail.catch(()=>{}).then(async()=>{guard(version);if(client!==ownClient)throw stale();await settleDraft(ownClient,version);if(!ownClient.current().draft){await ownClient.claim();guard(version);}draftIdentity=ownClient.current().draft.id;await ownClient.save(snapshot);guard(version);remember();if(editing===revision)saveStatus('Checklist saved. Collection is separate.');return true;});tail=work;return work;}
 function changed(){
  const version=seq,editing=++revision;
  remember();clearTimeout(timer);if(data.pendingCommit){say('The original pickup request is kept. Check its saved result before changing its details.');return;}saveStatus('Saving checklist…');
  timer=setTimeout(()=>saveDraft().catch(error=>{
   if(current(version)&&editing===revision)saveStatus('Latest checks remain in this window. '+error.message,true);
  }),650);}
 function frame(title){host.replaceChildren();footer.replaceChildren();panel=el('section',undefined,'pkg-scan-panel');status=el('p','','pkg-scan-status');status.setAttribute('role','status');panel.append(el('h3',title),status);host.append(panel);}
 function payload(){const saved=client.current(),draft=saved.draft;return {requestId:data.pendingCommit?.requestId||crypto.randomUUID(),carrier:data.carrier,intakeIds:data.intakeIds,expectedFingerprint:data.reviewFingerprint,actualBoxCount:data.source.groups.reduce((n,row)=>n+row.packageCount,0),confirmed:true,note:data.note,scanEvidence:validatePickupScanEvidence({version:1,sourceFingerprint:data.source.fingerprint,boxes:data.entries},data.source),draft:{epoch:saved.epoch,draftId:draft.id,expectedRevision:draft.revision,leaseId:draft.leaseId}};}
 function checkReceipt(receipt){if(receipt?.id!==data.pendingCommit?.requestId||receipt.draftId!==(client.current().draft?.id||draftIdentity)||receipt.requestFingerprint!==data.pendingCommit.contentFingerprint||receipt.selectionFingerprint!==data.reviewFingerprint||receipt.note!==data.note.trim().normalize('NFC')||JSON.stringify(receipt.scanSource)!==JSON.stringify(data.source)||JSON.stringify(receipt.scanEvidence)!==JSON.stringify(validatePickupScanEvidence({version:1,sourceFingerprint:data.source.fingerprint,boxes:data.entries},data.source)))throw Error('The original saved pickup does not match this checklist. Keep both records for owner review.');}
 async function findOriginal(version){if(!data.pendingCommit)return false;const result=await call('/api/operations/pickups/'+data.pendingCommit.requestId,undefined,version),receipt=result.pickup;checkReceipt(receipt);
  await finishReceipt(receipt,version);return true;
 }
 async function finishReceipt(receipt,version){guard(version);checkReceipt(receipt);let draftNeedsReview=false;try{await client.complete({kind:'carrier_pickup',id:receipt.id});guard(version);}catch(error){guard(version);draftNeedsReview=true;}
  // Every value in this particular local model now has an exact immutable
  // business original. A failed note-completion stays saved on the server;
  // it must not turn this accepted handover into another pickup attempt.
  completed=true;const rows=volatile.get(employee())||[];volatile.set(employee(),rows.filter(row=>row.id!==localId.id));guard(version);await onReceipt(receipt,{draftNeedsReview});}
 function appendDiscard(){const discard=el('details'),discardTitle=el('summary','Discard this checklist'),discardLabel=el('label',undefined,'pkg-confirm'),discardCheck=el('input');discardCheck.type='checkbox';
  panel.addEventListener('input',event=>{if(event.target!==discardCheck)discardCheck.checked=false;});discardLabel.append(discardCheck,el('span','Discard these unfinished checks and this private note. The boxes will stay in their current custody.'));discard.append(discardTitle,discardLabel,button('Discard checked note',()=>run(async version=>{if(!discardCheck.checked)throw Error('Confirm that you want to discard this unfinished checklist.');if(data.pendingCommit)throw Error('Check the original pickup result first. Its saved-request reference must be kept.');clearTimeout(timer);await saveDraft();guard(version);await client.discard();guard(version);completed=true;const rows=volatile.get(employee())||[];volatile.set(employee(),rows.filter(row=>row.id!==localId.id));hide();onList();})));panel.append(discard);}
 function renderRetained(message){frame('Original checklist kept');panel.append(el('p',message,'pkg-alert'),el('p','This review did not send a handover request. The original references, earlier checks and note remain kept.'),el('p',data.note||'No pickup note was entered.'));if(data.pendingCommit)renderRecovery();appendDiscard();footer.append(button('Back to current packages',()=>{hide();onList();}));}
 function render(){
  frame('Scan each box');const total=data.source.groups.reduce((n,row)=>n+row.packageCount,0),progress=el('strong',liveEntries.length+' of '+total+' boxes checked','pkg-scan-progress');progress.setAttribute('role','status');
  const saved=el('span','','pkg-scan-save-status');
  saved.setAttribute('role','status');
  const header=el('div',undefined,'pkg-scan-summary');
  header.append(progress,saved);
  panel.append(header,el('p','Compare each label with its original box. Scanning does not record collection or verify carrier acceptance.'));
  if(earlierEntries.length)panel.append(el('p',earlierEntries.length+' earlier check references were kept. Check these physical boxes again.','pkg-hint'));
  const label=el('label','Scan or type the tracking number'),input=el('input');input.id='pkg-scan-input';input.maxLength=120;input.autocomplete='off';label.append(input);
  const mode=el('select');mode.id='pkg-scan-entry-mode';mode.append(new Option('Scanner','scanner'),new Option('Type the printed number','typed'));mode.value=entryMode;mode.addEventListener('change',()=>{entryMode=mode.value;});
  const modeLabel=el('label','How are you entering the number?');modeLabel.append(mode);
  function updateChecks(entries){
   liveEntries=entries;
   if(!data.pendingCommit)data.entries=structuredClone(liveEntries);
   render();
   changed();
  }
  const add=()=>{
   if(busy||!current())return;
   try{updateChecks(matchPickupScan(data.source,liveEntries,input.value,entryMode));}
   catch(error){
    confirm.checked=false;
    updateFinish();
    say(error.message,true);
    input.setAttribute('aria-invalid','true');
    input.focus();
    input.select();
   }
  };
  input.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();event.stopPropagation();add();}});panel.append(modeLabel,label,button('Check this box',add));
  const groups=el('div',undefined,'pkg-scan-groups');for(const [index,group]of data.source.groups.entries()){const record=countedReview?.records.find(row=>row.id===group.id),name=typeof record?.customerName==='string'?record.customerName.trim():'',section=el('section',undefined,'pkg-scan-group');section.dataset.pickupGroup=group.id;section.append(el('h4',name||'Package group '+(index+1)));const list=el('ul',undefined,'pkg-scan-boxes');for(const box of group.pieces){const checked=liveEntries.some(row=>row.intakeId===group.id&&row.sequenceNumber===box.sequenceNumber),row=el('li');row.dataset.checked=String(checked);row.append(el('strong',(checked?'✓ ':'')+'Box '+box.sequenceNumber+' of '+group.packageCount),el('span',box.trackingNumber||'Tracking number missing — use counted handover or open the original record.'));if(checked&&!data.pendingCommit){
      const undo=button('Undo check',()=>{
       if(busy||!current())return;
       updateChecks(liveEntries.filter(entry=>entry.intakeId!==group.id||entry.sequenceNumber!==box.sequenceNumber));
      });
      undo.setAttribute('aria-label','Undo check for '+(name||'group '+(index+1))+', box '+box.sequenceNumber);
      row.append(undo);
     }
     list.append(row);}section.append(list);groups.append(section);}panel.append(groups);
  const noteLabel=el('label','Driver name or pickup note (optional)'),note=el('input');note.id='pkg-scan-note';note.maxLength=500;note.value=data.note;note.disabled=!!data.pendingCommit;note.addEventListener('input',()=>{data.note=note.value.normalize('NFC');confirm.checked=false;updateFinish();changed();});noteLabel.append(note);panel.append(noteLabel);
  const allChecked=liveEntries.length===total,confirmLabel=el('label',undefined,'pkg-confirm'),confirm=el('input');confirm.id='pkg-scan-collected';confirm.type='checkbox';confirm.disabled=!allChecked;confirmLabel.append(confirm,el('span','The driver collected every box listed above.'));panel.append(confirmLabel,el('p',allChecked?'This saves your store’s pickup record. Carrier tracking is separate and may not yet show an acceptance scan.':'Check every box above before confirming collection.','pkg-hint'));
  const finish=button(data.pendingCommit?'Review and send the same pickup request':'Record carrier pickup',()=>run(async version=>{
   if(liveEntries.length!==total)throw Error('Check every expected box before recording these complete groups.');if(!confirm.checked||input.value.trim())throw Error('Resolve the tracking entry and confirm the driver collected every listed box.');
   confirm.checked=false;updateFinish();clearTimeout(timer);
   if(data.pendingCommit){try{if(await findOriginal(version))return;}catch(error){if(error.status!==404)throw error;guard(version);}}
   if(!data.pendingCommit)data.entries=structuredClone(liveEntries);await saveDraft();guard(version);let inputPayload=payload(),fingerprint=await sha(pickupRequestContent({...inputPayload,draftId:inputPayload.draft.draftId}));guard(version);
   if(data.pendingCommit&&data.pendingCommit.contentFingerprint!==fingerprint)throw Error('The original request details changed. Keep the original result reference and ask the owner to review; no new request was sent.');
   data.pendingCommit??={requestId:inputPayload.requestId,contentFingerprint:fingerprint};
   note.disabled=true;
   try{
    await saveDraft();guard(version);inputPayload=payload();
   if(new TextEncoder().encode(JSON.stringify(inputPayload)).length>64*1024)throw Error('This pickup is too large for one safe request. Keep the original checklist and review fewer complete groups.');
   const response=await call('/api/operations/pickups/commit',inputPayload,version);checkReceipt(response.pickup);await finishReceipt(response.pickup,version);}catch(error){
    guard(version);
    // Keep the original evidence immutable. A missing reply must never
    // leave a pre-confirmed collection or editable request details.
    earlierEntries=structuredClone(data.entries);
    liveEntries=[];
    render();
    say('The pickup result needs checking. Do not record another pickup. '+error.message,true);
    panel.querySelector('#pkg-scan-recovery button')?.focus();
   }
  }));finish.id='pkg-scan-finish';
  const updateFinish=()=>{
   confirm.disabled=!allChecked||!!input.value.trim();
   finish.disabled=confirm.disabled||!confirm.checked;
  };
  input.addEventListener('input',()=>{
   confirm.checked=false;updateFinish();input.removeAttribute('aria-invalid');
   say(allChecked&&input.value.trim()?'All boxes are checked. Check this number or clear it before recording collection.':'');
  });
  confirm.addEventListener('change',updateFinish);updateFinish();panel.append(finish);
   footer.append(button('Use counted handover instead',()=>run(async version=>{if(data.pendingCommit){try{if(await findOriginal(version))return;}catch(error){if(error.status!==404)throw error;}throw Error('Keep the original pickup request. Check its saved result before using another handover action.');}await saveDraft();guard(version);const copy={note:data.note},review=countedReview;hide();onCounted(copy,review);})),button('Keep checklist saved',()=>run(()=>saveDraft())));
   appendDiscard();
  if(data.pendingCommit)renderRecovery();input.focus({preventScroll:true});
 }
 function renderRecovery(){if(!panel||panel.querySelector('#pkg-scan-recovery'))return;const recovery=el('section',undefined,'pkg-scan-recovery');recovery.id='pkg-scan-recovery';recovery.append(el('h4','Check the original pickup first'),el('p','This lookup never repeats collection. A missing or unavailable result is not proof that the driver did not collect the boxes.'),button('Check saved pickup',()=>run(async version=>{try{await findOriginal(version);}catch(error){guard(version);if(error.status!==404)throw error;say('The original result is not found in this store. Recheck every physical box and explicitly confirm before resending that same request. After recovery, ask the owner to review first.',true);}})));panel.prepend(recovery);}
 async function restore(saved,version){data=validateCarrierPickupDraft(saved);remember();if(data.pendingCommit){try{if(await findOriginal(version))return;}catch(error){if(error.status!==404)throw error;guard(version);}}
   let latest;try{latest=await call('/api/operations/pickups/preview',{carrier:data.carrier,intakeIds:data.intakeIds,scanMode:true},version);}catch(error){guard(version);renderRetained(error.message);return;}if(latest.review.fingerprint!==data.reviewFingerprint||latest.review.scanSource.fingerprint!==data.source.fingerprint){renderRetained('These original box groups changed. Review their current records before any handover.');return;}countedReview=latest.review;earlierEntries=structuredClone(data.entries);liveEntries=[];render();say('Your note and earlier references are kept. Physical checks and collection confirmation must be made again.');
 }
 async function begin(review){hide();const version=seq;binding=privateViewIdentity(state());completed=false;localId={owner:employee(),id:crypto.randomUUID()};onChecklist();frame('Opening scan checklist');if(!allowed()){panel.append(el('p','Sign in with your own employee PIN to keep a private scan checklist. Counted handover remains available.'),button('Use counted handover',()=>onCounted({})));binding=null;return;}
  client=makeClient();tail=Promise.resolve();await client.list();guard(version);const fresh=await call('/api/operations/pickups/preview',{carrier:review.carrier,intakeIds:review.records.map(row=>row.id),scanMode:true},version);countedReview=fresh.review;data=validateCarrierPickupDraft({version:1,carrier:review.carrier,intakeIds:fresh.review.scanSource.groups.map(row=>row.id),reviewFingerprint:fresh.review.fingerprint,source:fresh.review.scanSource,entries:[],note:''});await saveDraft();guard(version);render();
 }
 async function open(review){try{const owner=employee(),kept=volatile.get(owner)||[];if(kept.some(row=>row.pending||!row.draft)){await offerSaved();return;}if([...volatile.values()].reduce((n,rows)=>n+rows.length,0)>=20)throw Error('This window is keeping 20 unfinished pickup notes. Keep it open and finish a saved checklist first.');await begin(review);}catch(error){if(binding===privateViewIdentity(state())&&dialog.open)say(error.message,true);}}
 async function resumeKept(row,metadata,version){
  localId={owner:employee(),id:row.id};completed=false;data=validateCarrierPickupDraft(row.data);draftIdentity=row.draft?.id||row.draftIdentity||row.pending?.payload.draftId||(row.pending?.action==='claim'?row.pending.payload.requestId:null);remember();
  // Business result lookup precedes every draft claim. This never repeats a
  // handover, and a missing recent draft-save receipt is not an absent pickup.
  if(data.pendingCommit){try{if(await findOriginal(version))return;}catch(error){guard(version);if(error.status!==404)throw error;}}
  if(row.pending){try{const reply=await call('/api/work-drafts/requests/'+row.pending.payload.requestId,undefined,version);if(reply.receipt.kind!=='carrier_pickup'||reply.receipt.ownerStaffId!==employee()||reply.receipt.draftId!==draftIdentity)throw Error('The original draft save does not match these private checks. Keep this window for owner review.');if(reply.receipt.status==='discarded'){completed=true;volatile.set(employee(),(volatile.get(employee())||[]).filter(item=>item.id!==row.id));hide();onList();return;}}catch(error){guard(version);if(error.status!==404)throw error;}}
  if(draftIdentity){try{const full=await call('/api/work-drafts/'+draftIdentity,undefined,version);metadata=full.draft;if(metadata.kind!=='carrier_pickup'||metadata.ownerStaffId!==employee()||metadata.status!=='active')throw Error('This original draft finished or moved. Keep the latest checks and review its saved result.');}catch(error){guard(version);if(error.status!==404||row.pending?.action!=='claim'||row.draft)throw error;metadata={id:draftIdentity,revision:0};}}
  await client.list();guard(version);const response=await client.claim(metadata||null,{confirmed:true,resumeExpired:metadata?.expired===true});guard(version);draftIdentity=response.draft.id;await restore(data,version);
 }
 async function offerSaved({isCurrent=()=>true}={}){hide();const version=seq;binding=privateViewIdentity(state());if(!allowed()){binding=null;return;}client=makeClient();tail=Promise.resolve();const ownClient=client;try{const listed=await ownClient.list();guard(version);if(!isCurrent())return;const kept=volatile.get(employee())||[];if(!listed.drafts.length&&!kept.length){binding=null;return;}const box=el('section',undefined,'pkg-scan-saved');panel=box;status=el('p','','pkg-scan-status');status.setAttribute('role','status');box.append(el('h3','Your unfinished carrier pickup checklists'),status);for(const row of listed.drafts){const saved=kept.find(value=>(value.draft?.id||value.draftIdentity||value.pending?.payload.draftId||(value.pending?.action==='claim'?value.pending.payload.requestId:null))===row.id),resume=button((row.stationId!==state()?.station?.id?'Continue on this register':'Continue saved checklist')+' · '+row.stationName+' · '+new Date(row.updatedAt).toLocaleString(),()=>run(async own=>{onChecklist();if(saved){await resumeKept(saved,row,own);return;}const response=await ownClient.claim(row,{confirmed:true,resumeExpired:row.expired});guard(own);localId={owner:employee(),id:row.id};draftIdentity=response.draft.id;completed=false;await restore(response.draft.data,own);}));resume.dataset.pickupDraft=row.id;box.append(resume);}for(const row of kept.filter(value=>!listed.drafts.some(meta=>meta.id===(value.draft?.id||value.draftIdentity||value.pending?.payload.draftId||(value.pending?.action==='claim'?value.pending.payload.requestId:null))))){box.append(button('Continue latest checks from this window',()=>run(own=>{onChecklist();return resumeKept(row,null,own);})));}host.prepend(box);}catch(error){if(current(version)&&isCurrent()){const note=el('p','Saved checklists could not be opened. Keep this window and try again from Carrier pickups. '+error.message,'pkg-alert');host.prepend(note);}}
 }
 return {open,offerSaved,hide,get active(){return data!==null;}};
}
