const el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(css)n.className=css;return n;};
const labels={shipment:'Shipment',mail_pickup:'Group package pickup',carrier_pickup:'Carrier pickup checklist',customer_import:'Customer import',inventory_import:'Item import',identifier_import:'Extra product codes'};
/** Owner maintenance shows metadata only. Private typing is opened solely by
 * its employee after an explicit, audited handover. */
export function initWorkDraftCare({api,getContext}={}){
 const dialog=el('dialog',undefined,'hc-dialog');dialog.id='work-draft-care-dialog';dialog.setAttribute('aria-labelledby','wdc-title');
 const head=el('header',undefined,'hc-head'),heading=el('div'),title=el('h2','Unfinished typing');title.id='wdc-title';title.tabIndex=-1;heading.append(title,el('p','Recover unfinished work when an employee is unavailable.'));
 const close=button('Close',()=>dialog.close()),message=el('p','','hc-message'),body=el('div',undefined,'hc-body');message.setAttribute('role','status');head.append(heading,close);dialog.append(head,message,body);document.body.append(dialog);
 let generation=0,busy=false,review=null,pending=null,identity=null,timer;
 const key=()=>{const s=getContext()?.state;return JSON.stringify([s?.staff?.current?.id,s?.staff?.current?.signInKey,s?.manager?.leaseId]);};
 const allowed=()=>{const s=getContext()?.state;return s?.manager?.unlocked===true&&(!s.manager.expiresAt||s.manager.expiresAt>Date.now())&&s.staff?.ownerUnlocked!==false;};
 function button(text,action,primary=false){const n=el('button',text,primary?'primary-button':'secondary-button');n.type='button';n.addEventListener('click',action);return n;}
 function say(text){message.textContent=text;}
 function lock(){generation++;review=null;pending=null;body.replaceChildren(el('p','Store settings locked. Unlock settings and reopen Unfinished typing.'));say('Saved drafts are kept.');}
 function current(seq){return dialog.open&&seq===generation&&allowed()&&key()===identity;}
 function render(){
  if(!review)return;body.replaceChildren();const c=review.capacity;
  body.append(el('p',`${c.active} unfinished drafts, including ${c.expired} older drafts. Typing stays private to the employee who entered it. Older typing is kept until someone explicitly discards it.`,'hc-intro'));
  if(pending){const check=button('Check the original save',()=>void mutate(),true);check.disabled=busy;body.append(el('p','The last response was interrupted. Check that original save before making another change.'),check);return;}
  const finished=el('section',undefined,'hc-card');finished.append(el('h3','Finished draft notes'),el('p',`${c.closed} notes link earlier drafts to their saved results or record that typing was discarded. Saved sales, imports, shipments and labels are kept.`));
  const cleanup=button('Review old finished notes',()=>{
   finished.replaceChildren(el('h3','Remove old finished notes?'),el('p',`Remove ${c.prunableClosedCount??c.prunableClosed??0} finished notes older than seven days. Unfinished typing and all business records stay saved. Other open drafts will need to reconnect before their next save.`));
   const cancel=button('Keep notes',render),confirm=button('Remove old finished notes',()=>{pending={route:'/api/work-drafts/prune',payload:{requestId:crypto.randomUUID(),epoch:c.epoch,before:c.eligibleClosedBefore,confirmed:true}};void mutate();},true);finished.append(cancel,confirm);
  });cleanup.disabled=busy||!(c.prunableClosedCount??c.prunableClosed);finished.append(cleanup);body.append(finished);
  const section=el('section',undefined,'hc-card');section.append(el('h3','Give an unfinished draft to another employee'),el('p','Choose the employee who will finish the work. They will review the details before continuing. This list shows no customer information.'));
  if(!review.recovery){section.append(el('p','Sign in as an active employee, then reopen this window to review handovers.'));body.append(section);return;}
  const people=review.people||[],names=new Map(people.map(p=>[p.id,p.name]));
  if(!review.recovery.drafts.length)section.append(el('p','There are no unfinished drafts to hand over.'));
  for(const row of review.recovery.drafts){
   const item=el('section',undefined,'hc-card');item.append(el('h4',`${labels[row.kind]||'Draft'} · ${names.get(row.ownerStaffId)||'Earlier employee'}`),el('p',`${row.stationName} · ${new Date(row.updatedAt).toLocaleString()}${row.expired?' · Older draft':''}`));
   const targetLabel=el('label','Who will finish this?'),select=el('select'),empty=el('option','Choose an employee');empty.value='';select.append(empty);for(const p of people.filter(p=>p.active&&p.id!==row.ownerStaffId)){const option=el('option',p.name);option.value=p.id;select.append(option);}targetLabel.append(select);
   const reasonLabel=el('label','Reason'),reason=el('select');for(const text of ['Employee is unavailable to finish this work.','Employee has left the store.','Owner approved a change of employee.']){const option=el('option',text);option.value=text;reason.append(option);}reasonLabel.append(reason);
   const transfer=button('Review handover',()=>{const target=people.find(p=>p.id===select.value&&p.active);if(!target){select.focus();say('Choose the employee who will finish this draft.');return;}item.replaceChildren(el('h4',`Give this ${labels[row.kind]?.toLowerCase()||'draft'} to ${target.name}?`),el('p','Only the selected employee will be able to open its private typing.'),button('Keep as it is',render),button('Give draft to employee',()=>{pending={route:'/api/work-drafts/handover',payload:{requestId:crypto.randomUUID(),epoch:review.recovery.epoch,draftId:row.id,expectedRevision:row.revision,sourceOwnerStaffId:row.ownerStaffId,targetStaffId:target.id,reason:reason.value,confirmed:true}};void mutate();},true));});transfer.disabled=busy;item.append(targetLabel,reasonLabel,transfer);section.append(item);
  }body.append(section);
 }
 async function load(){const seq=++generation;say('Checking unfinished typing…');const capacity=await api('/api/work-drafts/capacity',undefined,'GET');if(!current(seq))return;const extra=await Promise.allSettled([api('/api/work-drafts/recovery',undefined,'GET'),api('/api/staff/admin',undefined,'GET')]);if(!current(seq))return;review={capacity,recovery:extra[0].status==='fulfilled'?extra[0].value:null,people:extra[1].status==='fulfilled'?extra[1].value.people:[]};render();say('Choose a handover only when the employee needs help recovering work.');}
 async function tryLoad(){const expected=generation+1;try{await load();}catch(error){if(!dialog.open||generation!==expected)return;if(!allowed()||key()!==identity)return lock();body.replaceChildren(button('Try again',()=>void tryLoad()));say(error.message);}}
 async function mutate(){if(busy||!pending||!allowed()||key()!==identity)return;busy=true;close.disabled=true;const seq=++generation,original=pending;render();say('Saving your reviewed change…');try{await api(original.route,original.payload);if(!current(seq))return;pending=null;await load();say('Saved. Unfinished typing and original business records are kept.');}catch(error){if(!current(seq))return;if(error.status===401||error.status===403)return lock();if(error.status===409||error.status===400){pending=null;await tryLoad();say(error.message+' Review the latest list before continuing.');}else{render();say('The response was interrupted. Use Check the original save.');}}finally{busy=false;close.disabled=false;if(dialog.open&&review)render();}}
 function resetView(){generation++;review=null;pending=null;identity=null;clearInterval(timer);body.replaceChildren();}
 dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});dialog.addEventListener('close',()=>{if(!dialog.open)resetView();});
 return {dialog,async open(){if(dialog.open||busy||!allowed())return;resetView();identity=key();dialog.showModal();title.focus();timer=setInterval(()=>{if(dialog.open&&(!allowed()||key()!==identity))lock();},1000);await tryLoad();}};
}
