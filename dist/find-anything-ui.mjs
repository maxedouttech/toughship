import{icon}from'./counter-icons.mjs';
import{findQuery,findSources,findRows,findViewer}from'./find-anything-core.mjs';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const statuses={archived:'Archived · saved history',paid:'Paid',purchased:'Label purchased',purchase_unknown:'Check saved purchase',purchasing:'Check saved purchase',prepared:'Not purchased',purchase_rejected:'Purchase not completed',purchase_not_created:'Not purchased',received:'In store',handed_over:'Handed to carrier',collected:'Collected',cancelled:'Cancelled',available:'Available',occupied:'Rented',reserved:'Reserved',active:'Active rental',closed:'Closed rental',voided:'Postage voided'};
let current;
export function initFindAnything({api,getContext,openReceipt,openShipment,openOperation,openMail,openCustomer}={}){
 if(current)return current;
 const css=el('link');css.rel='stylesheet';css.href=new URL('./find-anything-ui.css',import.meta.url).href;document.head.append(css);
 const launch=el('button',undefined,'cs-find-open');launch.type='button';launch.id='find-anything-open';launch.append(icon('search',22),el('span','Find anything'));
 const toolbar=document.querySelector('.cs-toolbar');toolbar?.insertBefore(launch,document.getElementById('cs-cart-shortcut'));
 const dialog=el('dialog',undefined,'find-dialog');dialog.id='find-anything-dialog';dialog.dataset.counterWorkspace='true';dialog.setAttribute('aria-labelledby','find-anything-title');
 const head=el('header',undefined,'cw-workspace-head find-heading'),copy=el('div',undefined,'find-heading-copy'),title=el('h2','Find anything');title.id='find-anything-title';const signedIn=el('p','','find-current-employee');signedIn.id='find-anything-current-employee';copy.append(title,el('p','Find the saved record, then open it.','cw-heading-description'),signedIn);
 const actions=el('div',undefined,'find-heading-actions');for(const[label,id,target]of [['Switch employee','find-anything-switch-employee','staff-switch'],['Lock register','find-anything-lock-register','staff-lock']]){const access=el('button',label,'secondary-button');access.type='button';access.id=id;access.addEventListener('click',()=>document.getElementById(target)?.click());actions.append(access);}
 const close=el('button','Close','secondary-button');close.type='button';close.id='find-anything-close';actions.append(close);head.append(copy,actions);
 const body=el('div',undefined,'find-body'),form=el('form',undefined,'find-form'),label=el('label','Name, phone, receipt, tracking or mailbox number'),input=el('input');input.id='find-anything-query';input.type='search';input.maxLength=100;input.autocomplete='off';input.placeholder='Scan or type here';label.htmlFor=input.id;label.append(input);
 const submit=el('button','Find','primary-button');submit.type='submit';submit.id='find-anything-submit';const clear=el('button','Clear','secondary-button');clear.type='button';clear.id='find-anything-clear';form.append(label,submit,clear);
 const status=el('p','','find-status');status.id='find-anything-status';status.setAttribute('role','status');const results=el('div',undefined,'find-results');results.id='find-anything-results';body.append(form,status,results);dialog.append(head,body);document.body.append(dialog);
 let epoch=0,expiry,identity='',groups=[],activeQuery='',opening=false,focusBefore,detailView=false,recordsChanged=false;
 const viewer=()=>findViewer(getContext()?.state,{offline:document.body.dataset.hubOffline==='true',entryRequired:document.body.dataset.staffEntryRequired==='true'});
 function clearResults({query=false}={}){epoch++;groups=[];activeQuery='';detailView=false;recordsChanged=false;results.replaceChildren();results.removeAttribute('aria-busy');if(query)input.value='';status.textContent=findQuery(input.value).message;}
 function privacy(){const who=viewer();launch.disabled=!who.allowed;const person=who.allowed?getContext()?.state?.staff?.current?.name:'';signedIn.textContent=person?'Signed in: '+person:'';signedIn.hidden=!person;for(const control of actions.querySelectorAll('button:not(#find-anything-close)'))control.disabled=!who.allowed;if(identity!==who.key||!who.allowed){identity=who.key;clearResults({query:true});if(dialog.open&&!who.allowed)dialog.close();}clearTimeout(expiry);const at=getContext()?.state?.staff?.current?.expiresAt;if(who.allowed&&Number.isFinite(at))expiry=setTimeout(privacy,Math.max(1,Math.min(2147483647,at-Date.now()+5)));return who;}
 function valid(own,key,q){const who=viewer();return own===epoch&&dialog.open&&who.allowed&&who.key===key&&input.value.trim().replace(/\s+/g,' ')===q;}
 function armFocus(){if(dialog.open)input.focus({preventScroll:true});}
 async function openRow(row){
  if(opening||!viewer().allowed)return;const own=epoch,key=viewer().key,q=activeQuery;opening=true;status.textContent='Opening the saved record…';
  try{
   const callbacks={receipt:()=>openReceipt?.(row.id),shipment:()=>openShipment?.(row.id),operation:()=>openOperation?.(row.id),package:()=>openMail?.({packageId:row.id}),customer:()=>openCustomer?.({customerId:row.id}),lease:()=>openMail?.({leaseId:row.id}),mailbox:()=>openMail?.(row.leaseId?{leaseId:row.leaseId}:{tab:'mailboxes',mailboxId:row.id})};
   if(row.kind==='recipient'){const data=await api('/api/counter/contacts/'+encodeURIComponent(row.id),undefined,'GET');if(!valid(own,key,q))return;showRecipient(data.contact);return;}
   const action=callbacks[row.kind];if(!action)throw Error('Open this record from its original store tool.');
   await action();
   // Keep the search beneath the original record. Closing it returns to these results.
   if(valid(own,key,q))status.textContent='Close the saved record to return to these results.';
  }catch(error){if(valid(own,key,q))status.textContent=error.message||'The record could not open. Try again or find it in its original tool.';}
  finally{opening=false;}
 }
 function showRecipient(record){
  if(!record){status.textContent='That saved recipient is no longer available. Search again.';return;}
  detailView=true;results.replaceChildren();const panel=el('section',undefined,'find-group'),back=el('button','Back to results','secondary-button');back.type='button';back.addEventListener('click',()=>{detailView=false;render();});panel.append(back,el('h3',record.name||'Saved recipient'));
  const address=record.address||{},lines=[record.company,record.phone,record.email,...(address.streetLines||[]),[address.city,address.state,address.postalCode].filter(Boolean).join(', '),address.countryCode];for(const line of lines)if(typeof line==='string'&&line)panel.append(el('p',line));panel.append(el('p','This is a saved address. Opening it does not change the current shipment.','find-help'));results.append(panel);status.textContent='Saved recipient details';back.focus({preventScroll:true});
 }
 function render(){
  if(detailView)return;const focused=document.activeElement?.closest('[data-find-id]'),focusKey=focused?[focused.dataset.findKind,focused.dataset.findId]:null;
  results.replaceChildren();let matches=0,pending=0,failed=0;
  for(const group of groups){if(group.pending){pending++;continue;}if(group.error){failed++;const section=el('section',undefined,'find-group find-unavailable');section.append(el('h3',group.title),el('p',group.error));results.append(section);continue;}if(!group.rows.length)continue;
   matches+=group.rows.length;const section=el('section',undefined,'find-group');section.dataset.findGroup=group.key;section.append(el('h3',group.title));
   for(const row of group.rows){const button=el('button',undefined,'find-row');button.type='button';button.dataset.findKind=row.kind;button.dataset.findId=row.id;const text=el('span',undefined,'find-row-copy');text.append(el('strong',row.title));if(row.detail)text.append(el('span',row.detail));if(row.reference)text.append(el('small',row.reference));if(statuses[row.status])text.append(el('small',statuses[row.status]));button.append(text,el('span','Open ›','find-row-open'));button.addEventListener('click',()=>openRow(row));section.append(button);}
   if(group.more)section.append(el('p','Showing up to 8 matches. Add more of the name or number to narrow the list.','find-help'));results.append(section);
  }
  results.setAttribute('aria-busy',String(pending>0));status.textContent=recordsChanged?'Store records changed. Choose Find to refresh the list. Opening a record checks its latest details.':pending?(matches?matches+' matches so far. Checking other records…':'Looking through saved store records…'):matches?matches+' matching records.'+(failed?' Some record types could not be checked. Choose Find to try again.':''):failed?'Some record types could not be checked. Choose Find to try again.':'No matching records. Check the name or number, then try again.';
  if(focusKey)[...results.querySelectorAll('[data-find-id]')].find(n=>n.dataset.findKind===focusKey[0]&&n.dataset.findId===focusKey[1])?.focus({preventScroll:true});
 }
 async function search(){
  const check=findQuery(input.value),who=viewer();if(!dialog.open||!who.allowed)return privacy();
  if(!check.valid){clearResults();status.textContent=check.message;return;}
  const own=++epoch,key=who.key,q=check.query;activeQuery=q;detailView=false;recordsChanged=false;groups=findSources(q).map(source=>({...source,pending:true,rows:[]}));render();
  await Promise.allSettled(groups.map(async source=>{
   try{const data=await api(source.path,source.payload,source.method,{timeoutMs:8000});if(!valid(own,key,q))return;Object.assign(source,findRows(source.key,data),{pending:false});}
   catch(error){if(!valid(own,key,q))return;source.pending=false;source.error=error.status===401||error.status===403?'Sign-in or permission is required for these records.':'These records could not be checked. Choose Find to try again.';}
   if(valid(own,key,q))render();
  }));
 }
 async function open(){if(!privacy().allowed)return;if(!dialog.open){clearResults({query:true});opening=false;}focusBefore=document.activeElement;if(!dialog.open)dialog.showModal();armFocus();if(findQuery(input.value).valid&&!groups.length)await search();else if(!input.value)status.textContent=findQuery('').message;}
 launch.addEventListener('click',open);close.addEventListener('click',()=>dialog.close());form.addEventListener('submit',event=>{event.preventDefault();search();});
 input.addEventListener('input',()=>{clearResults();if(findQuery(input.value).valid)status.textContent='Choose Find or press Enter to search saved records.';});clear.addEventListener('click',()=>{clearResults({query:true});armFocus();});
 dialog.addEventListener('close',()=>{if(dialog.open)return;clearResults({query:true});opening=false;if(focusBefore?.isConnected&&!document.querySelector('dialog[open]'))focusBefore.focus({preventScroll:true});});
 for(const name of ['shipsimple:state','shipsimple:staff','shipsimple:staff-entry','shipsimple:manager','shipsimple:staff-activity'])document.addEventListener(name,()=>queueMicrotask(privacy));
 document.addEventListener('shipsimple:staff-needed',()=>{clearResults({query:true});if(dialog.open)dialog.close();});
 document.addEventListener('shipsimple:shared-update',event=>{const changed=event.detail?.domains||[];if(!changed.some(domain=>['all','register','shipments','operations','mail-services','customer-accounts','counter'].includes(domain)))return;if(dialog.open&&input.value){if(detailView){clearResults();status.textContent='Store records changed. Choose Find to show the latest matches.';}else{recordsChanged=true;status.textContent='Store records changed. Choose Find to refresh the list. Opening a record checks its latest details.';}}});
 const observer=new MutationObserver(privacy);observer.observe(document.body,{attributes:true,attributeFilter:['data-hub-offline','data-staff-entry-required']});
 window.addEventListener('pagehide',()=>{observer.disconnect();clearTimeout(expiry);clearResults({query:true});});privacy();return current={open,clear:()=>clearResults({query:true})};
}
