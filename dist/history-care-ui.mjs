import {initCapacityReview} from './capacity-review-ui.mjs';
import {icon} from './counter-icons.mjs';

const el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(css)n.className=css;return n;};
const count=n=>Number.isSafeInteger(n)?n.toLocaleString('en-US'):'Not measured';
const mb=n=>Number.isSafeInteger(n)?(n/1048576).toFixed(1)+' MB':'Not measured';

export function initHistoryCare({api,getContext,refreshContext,openItems,navigate={}}={}){
 const sheet=el('link');sheet.rel='stylesheet';sheet.href=new URL('./history-care-ui.css',import.meta.url).href;document.head.append(sheet);
 const dialog=el('dialog',undefined,'hc-dialog');dialog.id='history-care-dialog';dialog.setAttribute('aria-labelledby','hc-title');
 const head=el('header',undefined,'hc-head'),heading=el('div'),title=el('h2','Saved history & space');title.id='hc-title';title.tabIndex=-1;heading.append(title,el('p','Keep earlier records safely and make room for new work.'));
 const close=button('Close',()=>dialog.close());close.id='hc-close';head.append(heading,close);
 const message=el('p',undefined,'hc-message');message.id='hc-message';message.hidden=true;message.setAttribute('role','status');
 const body=el('div',undefined,'hc-body');dialog.append(head,message,body);document.body.append(dialog);
 let capacityReview;let busy=false,generation=0,review=null,pending=null,identity=null,timer,draftCare;
 const staffKey=s=>JSON.stringify(s?.current?[s.current.id,s.current.signInKey]:null);
 const allowed=()=>{const s=getContext()?.state;return s?.manager?.unlocked===true&&s.staff?.ownerUnlocked!==false&&(!s.manager.expiresAt||s.manager.expiresAt>Date.now())&&(!s.staff?.current?.expiresAt||s.staff.current.expiresAt>Date.now());};
 function button(text,action,primary=false){const n=el('button',text,primary?'primary-button':'secondary-button');n.type='button';n.addEventListener('click',action);return n;}
 function say(text,error=false){message.textContent=text;message.hidden=!text;message.setAttribute('role',error?'alert':'status');}
 function locked(){capacityReview?.reset();generation++;review=null;pending=null;identity=null;body.replaceChildren(el('p','Owner settings locked. Close this window, unlock Store settings and open Saved history & space again.'));say('Your saved records and unfinished sales are kept.');}
 function checkAccess(){if(dialog.open&&(!allowed()||identity!==null&&staffKey(getContext()?.state?.staff)!==identity))locked();}
 function card(name,glyph,description,details,action){const box=el('section',undefined,'hc-card'),h=el('h3');h.append(icon(glyph,28),document.createTextNode(name));box.append(h,el('p',description),el('p',details,'hc-detail'));if(action)box.append(action);return box;}
 function render(){
  if(!review)return;const {register:r,staff:s,catalog:c}=review,h=s.history;
  body.replaceChildren(el('p','All registers share this history. Receipts, refunds, time records and unfinished sales stay available. Earlier history is included in backups and checked spare-register copies.','hc-intro'));
  const cards=el('div',undefined,'hc-cards');
  const reg=button('Keep earlier history and make room',()=>save('register'),true);reg.disabled=busy||r.journalActions<1000||r.budgetBlocked===true;reg.id='hc-register-archive';
  cards.append(card('Sales & register history','receipt',r.budgetBlocked?'Earlier history reached its recovery budget. Keep a verified backup and ask for a capacity review.':r.journalActions<1000?'There is room. No action is needed yet.':'Keep earlier saved actions together. Original receipts stay searchable.',`${count(r.journalActions)} working actions · ${count(r.archivedJournalActions)} earlier actions. Earlier history uses ${mb(r.compressedBytes)} of ${mb(r.compressedByteLimit)}.`,reg));
  const staffButton=button('Keep earlier history and make room',()=>save('staff'),true);staffButton.id='hc-staff-archive';staffButton.disabled=busy||h?.canArchive!==true;
  cards.append(card('Employee & time history','customers',h?.budgetBlocked?'Employee history needs a capacity review. Make a full backup and ask for help before adding more.':h?.canArchive?'Keep earlier employee actions and closed shifts safely. Open shifts stay in working records.':'Employee history has room. Earlier records are kept automatically as working history fills.',`${count(s.audit?.count)} working employee actions · ${count(h?.counts?.audit??0)} earlier actions. Earlier history uses ${mb(h?.bytes??0)} of ${mb(h?.byteLimit)}.`,staffButton));
  const items=button('Manage items & stock',()=>{if(busy)return;dialog.close();openItems?.();});items.disabled=busy;
  cards.append(card('Items for sale','barcode','Retire a stopped item with zero stock to free a working slot. Its barcode, receipts and stock history are kept.',`${count(c.capacity?.count)} of ${count(c.capacity?.limit)} working items · ${count(c.capacity?.retiredCount??0)} retired items.`,items));
  const drafts=button('Review unfinished typing',async()=>{if(busy)return;dialog.close();try{draftCare??=(await import('./work-draft-care-ui.mjs')).initWorkDraftCare({api,getContext});await draftCare.open();}catch(error){say(error.message,true);}});drafts.disabled=busy;
  cards.append(card('Unfinished typing','save','Shipment and import drafts stay private to their employee. An owner can approve a handover if that employee is unavailable.','Saved business records are kept when old finished draft notes are removed.',drafts));
  const capacityHost=el('section',undefined,'hc-capacity');capacityHost.id='hc-capacity';capacityReview?.reset();capacityReview=initCapacityReview({api,host:capacityHost,allowed:()=>dialog.open&&allowed()&&staffKey(getContext()?.state?.staff)===identity,navigate:Object.fromEntries(Object.entries(navigate).map(([key,work])=>[key,()=>{dialog.close();work();}]))});body.append(capacityHost);
  body.append(cards,el('p','Keep a verified backup on another drive. Archiving makes working space; it does not remove records or increase the supported recovery budget.','hc-detail'));
  const technical=el('details',undefined,'hc-limits');technical.append(el('summary','Supported space & recovery limits'),el('p',`Working register records: ${mb(r.derivedStateBytes)} of ${mb(r.derivedStateLimit)}. Earlier register history: ${count(r.archiveBlocks)} of ${count(r.archiveBlockLimit)} groups, ${mb(r.clearBytes)} of ${mb(r.clearByteLimit)} when opened. Earlier employee history: ${count(h?.archives??0)} of ${count(h?.archiveLimit)} groups, ${mb(h?.logicalBytes??0)} of ${mb(h?.logicalByteLimit)} when opened. If a limit is reached, saved records are kept and new work stops for owner review.`));body.append(technical);
  if(pending){const retry=button('Check and finish the same save',()=>save(pending.kind),true);retry.id='hc-retry';retry.disabled=busy;body.prepend(retry);}
 }
 async function load(){
  const own=++generation;say('Checking saved history…');const [session,register,staff,catalog]=await Promise.all([api('/api/session',undefined,'GET'),api('/api/register/history',undefined,'GET'),api('/api/staff/history',undefined,'GET'),api('/api/register/catalog?costs=1',undefined,'GET')]);
  if(own!==generation||!dialog.open)return;if(!session.manager?.unlocked||session.staff?.ownerUnlocked===false||!allowed())return locked();
  const key=staffKey(session.staff);if(identity!==null&&identity!==key)return locked();identity=key;review={register,staff,catalog};render();say('All history is kept. Choose an action only if you need more working space.');
 }
 async function tryLoad(){const expected=generation+1;try{await load();}catch(error){if(!dialog.open||generation!==expected)return;review=null;body.replaceChildren(button('Try again',tryLoad));say(error.message,true);}}
 async function save(kind){
  if(busy||!review||!allowed()||pending&&pending.kind!==kind)return;const key=identity;if(!pending)pending={kind,payload:{requestId:crypto.randomUUID(),confirmed:true,...(kind==='register'?{expectedSequence:review.register.sequence,expectedHash:review.register.headHash}:{expectedHistoryRevision:review.staff.history.revision})}};
  const own=++generation;busy=true;dialog.setAttribute('aria-busy','true');close.disabled=true;render();say('Keeping earlier history safely. Please wait…');
  try{const session=await api('/api/session',undefined,'GET');if(!allowed()||staffKey(session.staff)!==key){locked();return;}await api(kind==='register'?'/api/register/history':'/api/staff/history',pending.payload);pending=null;await refreshContext?.();if(own===generation&&dialog.open){await tryLoad();if(review)say('Earlier history is kept. Your receipts and unfinished sales are still available.');}}
  catch(error){if(own===generation&&dialog.open){if(error.status===401||error.status===403||['STAFF_SIGN_IN_CHANGED','STAFF_OWNER_REQUIRED','STAFF_HISTORY_OWNER_REQUIRED','STAFF_HISTORY_ACTOR_CHANGED','REGISTER_ARCHIVE_OWNER_REQUIRED','STATION_REVOKED'].includes(error.code)||!allowed())locked();else if(['REGISTER_ARCHIVE_CHANGED','STAFF_HISTORY_CHANGED','REGISTER_ARCHIVE_REQUEST_CONFLICT','STAFF_REQUEST_CONFLICT','STAFF_HISTORY_INVALID','STAFF_HISTORY_CAPACITY','STAFF_HISTORY_UNAVAILABLE','REGISTER_ARCHIVE_INVALID','REGISTER_ARCHIVE_CAPACITY','REGISTER_HISTORY_INVALID','STAFF_HISTORY_BUSY','REGISTER_ARCHIVE_BUSY'].includes(error.code)){pending=null;review=null;body.replaceChildren(button('Show latest history',tryLoad));say(error.message+' Choose Show latest history to review the current status. Saved records are kept.',true);}else{render();say(error.message+' Use Check and finish the same save to check this original request.',true);}}}
  finally{busy=false;dialog.removeAttribute('aria-busy');close.disabled=false;if(dialog.open&&review)render();}
 }
 function resetView(){capacityReview?.reset();generation++;review=null;pending=null;identity=null;clearInterval(timer);body.replaceChildren();say('');}
 dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});dialog.addEventListener('close',()=>{if(!dialog.open)resetView();});
 for(const event of ['shipsimple:manager','shipsimple:state','shipsimple:staff'])document.addEventListener(event,checkAccess);
 return {dialog,async open(){if(dialog.open||busy)return;if(!allowed())return;resetView();dialog.showModal();title.focus();timer=setInterval(checkAccess,1000);await tryLoad();}};
}
