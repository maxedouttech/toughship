// A view of saved rentals and recorded packages, with an optional owner-arranged wall.
const element=(tag,text,css)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);if(css)node.className=css;return node;};
const labels={all:'All mailboxes',available:'Available',rented:'Occupied / reserved',renewal_soon:'Renewal soon (within 7 days)',attention:'Needs attention',inactive:'Not in use'};
const statusClass=value=>['available','rented','payment_needed','payment_review','renewal_due','inactive'].includes(value)?value:'inactive';
const visualStatus=box=>box.status==='rented'&&box.renewalSoon===true?'renewal_soon':statusClass(box.status);
const displayStatus=box=>visualStatus(box)==='renewal_soon'?'Renewal soon':box.status==='rented'?'Occupied':box.statusLabel||'Check mailbox';
const clone=value=>structuredClone(value);

/** Host inside the existing mail-services dialog. Reading or arranging never changes rentals. */
export function createMailboxWall({api,getContext,getStaff=()=>'',onOpenBox,onOpenLease,onSetup,onDirty,onSaved,onRefresh,onError,onBusy,initialSearch}={}){
 if(typeof api!=='function')throw new TypeError('The mailbox wall needs the local counter connection.');
 const stylesheet=element('link');stylesheet.rel='stylesheet';stylesheet.href=new URL('./mailbox-wall-ui.css',import.meta.url).href;document.head.append(stylesheet);
 const root=element('section',undefined,'mw-wall');root.id='mw-wall';root.setAttribute('aria-labelledby','mw-heading');
 let projection=null,draft=null,selection=0,query=initialSearch?.query||'',filter=initialSearch?.filter||'all',busy=false,disposed=false,epoch=0,stale=false,ownerTimer,requestProof=null;
 const owner=()=>{const state=getContext?.()?.state,access=state?.manager;return access?.unlocked===true&&(!Number.isFinite(access.expiresAt)||access.expiresAt>Date.now())&&state?.staff?.ownerUnlocked!==false&&state?.staff?.signInRequired!==true;};
 const alive=token=>!disposed&&token===epoch;
 const boxMap=()=>new Map((projection?.mailboxes||[]).map(box=>[box.id,box]));
 const order=()=>draft?.order||projection?.layout?.order||[];
 const button=(text,action,id,css='')=>{const node=element('button',text,'ms-button '+css);node.type='button';if(id)node.id=id;node.addEventListener('click',action);return node;};
 const say=(text,error=false)=>{const notice=root.querySelector('#mw-notice');if(notice){notice.textContent=text||'';notice.hidden=!text;notice.classList.toggle('mw-error',error);notice.setAttribute('role',error?'alert':'status');}};
 const mark=()=>{root.dataset.ownerActivity=String(!!draft);onDirty?.(!!draft);};
 function scheduleOwner(){clearTimeout(ownerTimer);if(!draft)return;const until=getContext?.()?.state?.manager?.expiresAt;if(Number.isFinite(until))ownerTimer=setTimeout(()=>{if(disposed)return;if(!owner()){cancelArrangement();say('Owner access ended. The arrangement was not saved.');}else scheduleOwner();},Math.max(1,Math.min(until-Date.now()+5,2147483647)));}
 function changed(){requestProof=null;mark();renderArrangement();renderGrid();}
 function startArrangement(){if(disposed||busy||!owner()||!projection)return;query='';filter='all';draft=clone(projection.layout);draft.order=[...(draft.order||[])];selection=0;stale=false;requestProof=null;mark();render();scheduleOwner();root.querySelector('#mw-columns')?.focus();}
 function cancelArrangement(){if(disposed||busy)return;const refresh=stale;draft=null;stale=false;requestProof=null;clearTimeout(ownerTimer);mark();render();root.querySelector('#mw-arrange')?.focus();if(refresh&&onRefresh)Promise.resolve().then(()=>onRefresh()).catch(error=>{if(!disposed){say('The latest wall could not be loaded. Reopen Mailboxes to try again.',true);onError?.(error);}});}
 function choose(index){selection=index;renderArrangement();renderGrid();root.querySelector('#mw-slot')?.focus();}
 function move(delta){if(!draft||busy||stale)return;const next=selection+delta;if(next<0||next>=draft.order.length)return;[draft.order[next],draft.order[selection]]=[draft.order[selection],draft.order[next]];selection=next;changed();root.querySelector('#mw-slot')?.focus();}
 function addGap(){if(!draft||busy||stale||draft.order.length>=1200)return;draft.order.splice(Math.min(selection+1,draft.order.length),0,null);selection=Math.min(selection+1,draft.order.length-1);changed();root.querySelector('#mw-slot')?.focus();}
 function removeGap(){if(!draft||busy||stale||draft.order[selection]!==null)return;draft.order.splice(selection,1);selection=Math.max(0,Math.min(selection,draft.order.length-1));changed();root.querySelector('#mw-slot')?.focus();}
 function applyBusy(){root.setAttribute('aria-busy',String(busy));for(const control of root.querySelectorAll('input,select,button')){if(busy){if(!control.hasAttribute('data-mw-disabled'))control.dataset.mwDisabled=String(control.disabled);control.disabled=true;}else if(control.hasAttribute('data-mw-disabled')){control.disabled=control.dataset.mwDisabled==='true';delete control.dataset.mwDisabled;}}}
 async function save(){
  if(disposed||busy||!draft||stale)return;if(!owner()){cancelArrangement();say('Unlock owner access before arranging the wall.',true);return;}
  const title=root.querySelector('#mw-title');if(title&&!title.reportValidity())return;
  let staff;try{staff=String(getStaff?.()||'').trim();}catch(error){onError?.(error);say(error.message||'Enter your initials or name above before saving.',true);return;}
  const payload={expectedRevision:projection.layout.revision,catalogFingerprint:projection.catalogFingerprint,title:draft.title.trim(),columns:draft.columns,order:[...draft.order],staff};
  if(!payload.staff){say('Enter your initials or name above before saving the wall.',true);onError?.(Object.assign(new Error('Enter your initials or name above before saving the wall.'),{focusId:'ms-staff'}));return;}
  const fingerprint=JSON.stringify(payload);if(requestProof?.fingerprint!==fingerprint)requestProof={fingerprint,requestId:crypto.randomUUID()};
  const token=epoch;busy=true;applyBusy();onBusy?.(true);say('Saving this wall for every register…');
  try{const result=await api('/api/mail-services/mailbox-wall',{...payload,requestId:requestProof.requestId});if(!alive(token))return;busy=false;if(!owner()){draft=null;stale=false;mark();render();say('The saved arrangement can be viewed after owner access is checked.');return;}draft=null;stale=false;requestProof=null;mark();if(result?.layout&&Array.isArray(result.mailboxes))projection=clone(result);render();say('Mailbox wall saved. Rentals and payments have not changed.');try{await onSaved?.(result);}catch(error){if(alive(token)){say('Mailbox wall saved. Reopen Mailboxes to refresh the latest rental details.',true);onError?.(error);}}}
  catch(error){if(!alive(token))return;busy=false;if(error.status===401||error.status===403){draft=null;stale=false;mark();render();}else if(error.status===409){stale=true;renderArrangement();}applyBusy();say(error.message||'The wall could not be saved. Try again.',true);onError?.(error);}
  finally{onBusy?.(false);if(alive(token)){busy=false;applyBusy();if(draft)updateMoves();scheduleOwner();}}
 }
 function match(box){const term=query.trim().toLocaleLowerCase('en-US'),text=[box.number,box.size,box.customerName].join(' ').toLocaleLowerCase('en-US');return (!term||text.includes(term))&&(filter==='all'||filter==='attention'&&box.needsAttention||filter==='rented'&&!!box.leaseId||filter==='renewal_soon'&&visualStatus(box)==='renewal_soon'||filter===box.status);}
 const firstMatch=()=>root.querySelector('#mw-grid .mw-door:not(.mw-muted):not(:disabled)');
 function focusDoor(door){
  if(!door)return;
  door.focus({preventScroll:true});
  door.scrollIntoView({block:'center',inline:'nearest'});
 }
 root.addEventListener('keydown',event=>{
  if(busy||draft||event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
  const door=event.target.closest('.mw-door');
  if(!door||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
  const doors=[...root.querySelectorAll('#mw-grid .mw-door:not(.mw-muted):not(:disabled)')];
  const index=doors.indexOf(door);
  if(index<0)return;
  event.preventDefault();
  const next=event.key==='Home'?0:event.key==='End'?doors.length-1:index+(event.key==='ArrowRight'?1:-1);
  focusDoor(doors[next]);
 });
 function resetSearch(){query='';filter='all';renderSearch();renderGrid();root.querySelector('#mw-search')?.focus();}
 function renderSearch(){const controls=root.querySelector('#mw-filters');if(!controls)return;controls.replaceChildren();controls.hidden=!!draft;
  const searchLabel=element('label','Find a mailbox or customer'),search=element('input');search.id='mw-search';search.type='search';search.autocomplete='off';search.maxLength=120;search.placeholder='Mailbox number or customer name';search.value=query;search.setAttribute('aria-describedby','mw-match-count');searchLabel.htmlFor=search.id;searchLabel.append(search);search.addEventListener('input',()=>{query=search.value;renderGrid();});
  search.addEventListener('keydown',event=>{
   if(event.key!=='Enter'||event.isComposing||busy||draft)return;
   event.preventDefault();
   focusDoor(firstMatch());
  });
  const filterLabel=element('label','Show me'),select=element('select');select.id='mw-status-filter';for(const[key,label]of Object.entries(labels))select.append(new Option(label,key));select.value=filter;filterLabel.htmlFor=select.id;filterLabel.append(select);select.addEventListener('change',()=>{filter=select.value;renderGrid();});controls.append(searchLabel,filterLabel);
 }
 function renderArrangement(){const panel=root.querySelector('#mw-arrangement');if(!panel)return;panel.hidden=!draft;if(!draft){panel.replaceChildren();return;}
  const map=boxMap(),heading=element('h4','Match the wall in your store'),copy=element('p','Choose how many mailboxes are across each row. To move a box, select it and use the arrow buttons. Blank spaces are optional.','mw-help'),fields=element('div',undefined,'mw-arrange-fields');
  const name=element('label','Wall name'),title=element('input');title.id='mw-title';title.type='text';title.maxLength=40;title.required=true;title.value=draft.title||'';name.htmlFor=title.id;name.append(title);title.addEventListener('input',()=>{draft.title=title.value;requestProof=null;mark();});
  const columnsLabel=element('label','Mailboxes across each row'),columns=element('select');columns.id='mw-columns';for(let n=1;n<=12;n++)columns.append(new Option(String(n),String(n)));columns.value=String(draft.columns);columnsLabel.htmlFor=columns.id;columnsLabel.append(columns);columns.addEventListener('change',()=>{draft.columns=Number(columns.value);requestProof=null;renderGrid();updateMoves();});fields.append(name,columnsLabel);
  const slotLabel=element('label','Mailbox or space to move'),slot=element('select');slot.id='mw-slot';draft.order.forEach((id,index)=>{const box=map.get(id);slot.append(new Option((box?'Mailbox '+box.number:'Blank space')+' · position '+(index+1),String(index)));});slot.value=String(selection);slotLabel.htmlFor=slot.id;slotLabel.append(slot);slot.addEventListener('change',()=>{selection=Number(slot.value);renderGrid();updateMoves();});fields.append(slotLabel);
  const moves=element('div',undefined,'mw-moves');moves.setAttribute('aria-label','Move the selected mailbox');for(const[id,label,delta]of [['left','← Move left',-1],['right','Move right →',1],['up','↑ Move up',-draft.columns],['down','Move down ↓',draft.columns]])moves.append(button(label,()=>move(id==='up'?-draft.columns:id==='down'?draft.columns:delta),'mw-move-'+id));
  const gaps=element('div',undefined,'mw-gap-actions');gaps.append(button('Add a blank space',addGap,'mw-add-gap'),button('Remove this blank space',removeGap,'mw-remove-gap'));
  const actions=element('div',undefined,'mw-save-actions');actions.append(button('Save wall',save,'mw-save','ms-primary'),button('Cancel changes',cancelArrangement,'mw-cancel'));panel.replaceChildren(heading,copy,fields,moves,gaps,actions);
  if(stale)panel.append(element('p','Mailboxes changed at another register. Cancel these changes, show the latest wall, then arrange it again.','mw-stale'));
  updateMoves();applyBusy();
 }
 function updateMoves(){if(!draft)return;const values={left:selection<=0,right:selection>=draft.order.length-1,up:selection<draft.columns,down:selection+draft.columns>=draft.order.length};for(const[direction,disabled]of Object.entries(values)){const control=root.querySelector('#mw-move-'+direction);if(control)control.disabled=busy||stale||disabled;}const remove=root.querySelector('#mw-remove-gap'),add=root.querySelector('#mw-add-gap'),saveButton=root.querySelector('#mw-save');if(remove)remove.disabled=busy||stale||draft.order[selection]!==null;if(add)add.disabled=busy||stale||draft.order.length>=1200;if(saveButton)saveButton.disabled=busy||stale||!owner();for(const id of ['mw-title','mw-columns','mw-slot']){const control=root.querySelector('#'+id);if(control)control.disabled=busy||stale;}}
 function renderGrid(){const grid=root.querySelector('#mw-grid'),count=root.querySelector('#mw-match-count');if(!grid||!projection)return;const map=boxMap(),slots=order(),columns=draft?.columns||projection.layout.columns||5;grid.style.setProperty('--mw-columns',String(columns));grid.replaceChildren();let matched=0;
  slots.forEach((id,index)=>{const box=map.get(id);if(!box){const space=draft?button('Blank space',()=>choose(index),undefined,'mw-gap'):element('div',undefined,'mw-gap mw-gap-readonly');space.dataset.slotIndex=String(index);if(draft){space.setAttribute('aria-pressed',String(selection===index));space.setAttribute('aria-label','Blank space, position '+(index+1));}else space.setAttribute('aria-hidden','true');grid.append(space);return;}
   const matches=match(box),tone=visualStatus(box),statusText=displayStatus(box);if(matches)matched++;const door=button('',()=>{if(draft){choose(index);return;}if(box.leaseId&&onOpenLease)onOpenLease(box.leaseId,box);else onOpenBox?.(box);},undefined,'mw-door mw-'+tone);door.dataset.mailboxId=box.id;door.dataset.slotIndex=String(index);door.dataset.status=box.status;door.dataset.visualStatus=tone;door.classList.toggle('mw-muted',!draft&&!matches);if(draft)door.setAttribute('aria-pressed',String(selection===index));else door.disabled=box.active===false;
   if(box.leaseId)door.dataset.leaseId=box.leaseId;
   // Keep the physical layout, but tab only through highlighted doors.
   if(!draft&&!matches)door.tabIndex=-1;
   const face=element('span',undefined,'mw-door-face'),number=element('strong',box.number,'mw-number'),slot=element('span',undefined,'mw-mail-slot'),keyhole=element('span',undefined,'mw-keyhole');slot.setAttribute('aria-hidden','true');keyhole.setAttribute('aria-hidden','true');face.append(slot,number,keyhole);
   const size=element('span',box.size,'mw-size'),status=element('span',statusText,'mw-status');door.append(face,size,status);if(box.customerName)door.append(element('span',box.customerName,'mw-customer'));
   if(box.endDate&&['renewal_due','rented'].includes(box.status))door.append(element('span',(box.squareBillingLinked?'Square · recorded end ':tone==='renewal_soon'?'Renewal soon · ':box.status==='renewal_due'?'Renewal due · ':'Renewal ')+box.endDate,'mw-renewal'+(tone==='renewal_soon'?' mw-renewal-soon':'')));
   if(Number.isSafeInteger(box.waitingCount)&&box.waitingCount>0)door.append(element('span',box.waitingCount+' package'+(box.waitingCount===1?'':'s')+' waiting','mw-waiting'));
   const extra=box.waitingCount>0?', '+box.waitingCount+' package'+(box.waitingCount===1?'':'s')+' waiting':'';door.setAttribute('aria-label','Mailbox '+box.number+', '+box.size+', '+statusText+(box.customerName?', '+box.customerName:'')+(box.endDate&&['renewal_due','rented'].includes(box.status)?(box.squareBillingLinked?', Square billing linked, recorded end date ':', renewal ')+box.endDate:'')+extra+(draft?', select to arrange':''));grid.append(door);
  });
  const filtered=!!query.trim()||filter!=='all';
  if(count){
   if(draft)count.textContent='Select a mailbox below or use the list above.';
   else if(!filtered)count.textContent=projection.mailboxes.length+' mailbox'+(projection.mailboxes.length===1?'':'es')+' · Choose one to open it.';
   else if(!matched)count.textContent='No mailboxes match. Change the search or clear the filters.';
   else count.textContent=matched+' matching mailbox'+(matched===1?'':'es')+' highlighted.'+(firstMatch()?' Press Enter in the search box to jump to the first match. Use the left and right arrows to move between matches.':'');
  }
  root.querySelector('#mw-clear-search')?.toggleAttribute('hidden',!!draft||!filtered);
  root.querySelector('#mw-arrange')?.toggleAttribute('hidden',!!draft||!owner());applyBusy();
 }
 function render(){if(disposed)return;root.replaceChildren();const header=element('div',undefined,'mw-header'),heading=element('div');heading.append(element('h3',projection?.layout?.title||'Your mailbox wall'));heading.firstChild.id='mw-heading';header.append(heading);const arrange=button('Arrange wall',startArrangement,'mw-arrange');arrange.hidden=!owner()||!!draft;header.append(arrange);root.append(header);
  const notice=element('p',undefined,'mw-notice');notice.id='mw-notice';notice.hidden=true;notice.setAttribute('role','status');root.append(notice);
  if(!projection?.mailboxes?.length){const empty=element('div',undefined,'mw-empty');empty.append(element('h4','Add your mailbox numbers to build your wall'),element('p','Your saved mailboxes will appear here automatically.'));if(owner()&&onSetup)empty.append(button('Set up mailboxes',()=>onSetup(),'mw-setup','ms-primary'));else empty.append(element('p','Ask the owner to open Mailbox setup.'));root.append(empty);return;}
  const totals=element('div',undefined,'mw-summary');for(const[label,value,kind]of [['Available',projection.summary?.available,'available'],['Occupied / reserved',projection.mailboxes.filter(box=>!!box.leaseId).length,'rented'],['Need attention',projection.summary?.attention,'attention']]){const part=button('',()=>{filter=kind;query='';renderSearch();renderGrid();},undefined,'mw-total');part.append(element('strong',Number.isSafeInteger(value)?value:0),element('span',label));part.disabled=!!draft;totals.append(part);}root.append(totals);
  const filters=element('div',undefined,'mw-filters');filters.id='mw-filters';const arrangement=element('section',undefined,'mw-arrangement');arrangement.id='mw-arrangement';arrangement.hidden=!draft;const legend=element('div',undefined,'mw-legend');legend.setAttribute('role','list');legend.setAttribute('aria-label','Mailbox colors');for(const[status,label]of [['available','Available'],['rented','Occupied'],['renewal_soon','Renewal soon'],['payment_needed','Payment / renewal needs attention'],['inactive','Not in use']]){const key=element('span',label,'mw-key mw-'+status);key.setAttribute('role','listitem');legend.append(key);}const legendHint=element('p','Renewal soon = due within 7 days.','mw-help mw-legend-hint');const matchCount=element('p',undefined,'mw-match-count');matchCount.id='mw-match-count';matchCount.setAttribute('role','status');const matchTools=element('div',undefined,'mw-match-tools');matchTools.append(matchCount,button('Clear search & filters',resetSearch,'mw-clear-search'));const scroll=element('div',undefined,'mw-wall-scroll'),grid=element('div',undefined,'mw-grid');grid.id='mw-grid';grid.setAttribute('aria-label','Mailbox positions, left to right across each row');scroll.append(grid);root.append(filters,arrangement,legend,legendHint,matchTools,scroll,element('p',projection.availabilityNote||'Available means available for a new rental. Package counts come from saved incoming-package records; ordinary letters are not counted here.','mw-footnote'));renderSearch();renderArrangement();renderGrid();scheduleOwner();
 }
 function update(value){if(disposed)return;const next=value?.mailboxWall||value;if(!next?.layout||!Array.isArray(next.mailboxes)||!Array.isArray(next.layout.order))throw new TypeError('The saved mailbox wall is not available.');if(draft){if(next.catalogFingerprint!==projection?.catalogFingerprint||next.layout.revision!==projection?.layout?.revision){stale=true;renderArrangement();say('Another register changed the mailboxes or wall. Cancel changes and show the latest wall before saving.',true);}return;}projection=clone(next);selection=0;epoch++;render();}
 function destroy(){if(disposed)return;disposed=true;epoch++;clearTimeout(ownerTimer);draft=null;projection=null;requestProof=null;root.replaceChildren();root.remove();stylesheet.remove();onDirty?.(false);}
 return {element:root,update,destroy,isDirty:()=>!!draft,cancelArrangement};
}
