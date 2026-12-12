import {privateViewIdentity,privateViewAllowed} from './private-view-scope.mjs';
const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);if(cls)node.className=cls;return node;},button=(text,action,primary=false)=>{const node=el('button',text,'mf-button'+(primary?' mf-primary':''));node.type='button';if(action)node.addEventListener('click',action);return node;};
function field(label,id,{value='',type='text',options,max=100,required=false}={}){const wrap=el('label',undefined,'mf-field'),input=el(options?'select':'input');input.id='mf-'+id;if(options)for(const [key,text]of options){const option=el('option',text);option.value=key;input.append(option);}else input.type=type;input.value=value??'';input.autocomplete='off';input.spellcheck=false;input.maxLength=max;input.required=required;wrap.append(el('span',label),input);return {wrap,input};}
function check(label,id){const wrap=el('label',undefined,'mf-check'),input=el('input');input.type='checkbox';input.id='mf-'+id;wrap.append(input,el('span',label));return {wrap,input};}
const requestFor=()=>{let previous,id;return value=>{const text=JSON.stringify(value);if(text!==previous){previous=text;id=crypto.randomUUID();}return {requestId:id,...value};};};
export function initMailboxForms({api,getContext}={}){
 if(!document.getElementById('mf-style')){const css=el('link');css.id='mf-style';css.rel='stylesheet';css.href='./mailbox-forms-ui.css';document.head.append(css);}const dialog=el('dialog',undefined,'mf-dialog');dialog.id='mf-dialog';dialog.setAttribute('aria-labelledby','mf-title');const head=el('header',undefined,'mf-head'),title=el('h2','Mailbox Form 1583 drafts');title.id='mf-title';title.tabIndex=-1;head.append(title,button('Close',()=>leave(()=>dialog.close())));const body=el('div',undefined,'mf-body'),status=el('p',undefined,'mf-status');status.id='mf-status';status.setAttribute('role','status');dialog.append(head,body);document.body.append(dialog);let busy=false,generation=0,timer,lists,dirty=false,pendingLeave=null,lastEdited=null,identity=null,scrollBeforeGuard=0;
 const leavePanel=el('section',undefined,'mf-leave');leavePanel.id='mf-leave-panel';leavePanel.hidden=true;leavePanel.setAttribute('role','alert');leavePanel.append(el('h3','Keep your unfinished changes?'),el('p','Keep editing, or discard this typing. Saved mailbox records and drafts will stay as they are.'));
 const keepEditing=button('Keep editing',()=>{if(!owner())return wipe();pendingLeave=null;leavePanel.hidden=true;body.hidden=false;dialog.scrollTop=scrollBeforeGuard;const target=lastEdited?.isConnected?lastEdited:body.querySelector('form input,form select');if(target?.closest('details:not([open])'))target.closest('details').open=true;target?.focus();},true),discardChanges=button('Discard changes',()=>{if(!owner())return wipe();const next=pendingLeave;clearDraft();if(next)Promise.resolve(next()).catch(error=>message(error.message,true));});keepEditing.id='mf-keep-editing';discardChanges.id='mf-discard-changes';leavePanel.append(keepEditing,discardChanges);dialog.insertBefore(leavePanel,body);
 function clearDraft(){dirty=false;pendingLeave=null;lastEdited=null;leavePanel.hidden=true;body.hidden=false;}
 function leave(action){if(busy)return;if(!dirty){Promise.resolve(action()).catch(error=>message(error.message,true));return;}if(!owner())return wipe();if(pendingLeave){keepEditing.focus();return;}scrollBeforeGuard=dialog.scrollTop;body.hidden=true;dialog.scrollTop=0;pendingLeave=action;leavePanel.hidden=false;leavePanel.scrollIntoView({block:'nearest'});keepEditing.focus();}
 const owner=()=>{const state=getContext()?.state;return !!identity&&identity===privateViewIdentity(state)&&privateViewAllowed(state,{owner:true})&&document.body.dataset.staffEntryRequired!=='true'&&document.body.dataset.hubOffline!=='true';},call=(path,payload,method='POST')=>api('/api/mailbox-forms'+path,payload,method),message=(text,error=false)=>{status.textContent=text||'';status.classList.toggle('mf-error',error);status.setAttribute('role',error?'alert':'status');};
 function lock(value){busy=value;dialog.setAttribute('aria-busy',String(value));for(const n of dialog.querySelectorAll('button,input,select'))if(value){if(!n.hasAttribute('data-mf-disabled'))n.dataset.mfDisabled=String(n.disabled);n.disabled=true;}else if(n.hasAttribute('data-mf-disabled')){n.disabled=n.dataset.mfDisabled==='true';delete n.dataset.mfDisabled;}}
 async function run(action){if(busy||pendingLeave)return;if(!owner())return wipe();lock(true);try{await action();}catch(error){if(!dialog.open||!owner())return;message(error.message||'The draft could not be confirmed. Reopen its saved record before saving again.',true);status.tabIndex=-1;status.focus();dialog.scrollTop=0;}finally{lock(false);}}
 function begin(){generation++;clearDraft();dialog.scrollTop=0;body.replaceChildren(status);message('');return generation;}
 const current=seq=>seq===generation&&dialog.open&&owner();
 function append(...nodes){body.append(...nodes);if(busy)lock(true);}
 function wipe(){clearInterval(timer);identity=null;generation++;clearDraft();lists=null;body.replaceChildren(status);message('Owner access ended. Close and unlock owner access before opening these private form details again.',true);}
 function download(value){if(!owner())throw Error('Unlock owner access before downloading private forms.');const bytes=Uint8Array.from(atob(value.base64),char=>char.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),link=el('a');link.href=url;link.download=value.filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 async function list(){const seq=begin(),data=await call('',undefined,'GET');if(!current(seq))return;lists=data;append(el('p','Prepare a local working draft on the official two-page USPS form. Applicant/CMRA signatures, dates, required documents and actual review stay pending. Nothing is submitted to USPS.','mf-note'));const choice=field('1. Choose the mailbox customer','lease',{options:[['','Choose a mailbox customer'],...data.leases.map(row=>[row.id,`Mailbox ${row.mailboxNumber} · ${row.customerName}`])]}),open=button('Prepare / update draft',()=>run(()=>{if(!choice.input.value)throw Error('Choose a mailbox customer first.');return form(choice.input.value);}),true),actions=el('div',undefined,'mf-actions');actions.append(open,button('Download blank official form',()=>run(async()=>{const seq=generation,value=await call('/original',undefined,'GET');if(current(seq))download(value);})));append(choice.wrap,actions);if(!data.leases.length)append(el('p','Create a mailbox rental before preparing its form draft.','mf-note'));
  if(data.drafts.length)append(draftHistory(data.drafts));
 }
 function draftHistory(drafts){
  const history=el('section',undefined,'mf-panel');
  const search=field('Find a saved draft by mailbox or customer','history-search',{type:'search'});
  const count=el('p',undefined,'mf-small'),results=el('div');
  count.setAttribute('role','status');
  const more=button('Show more drafts',()=>render(true));
  more.id='mf-show-more';
  more.hidden=true;
  history.append(el('h3','Saved working drafts'),el('p','Review / update opens the latest revision for that rental.','mf-small'),search.wrap,count,results,more);
  let matches=[],shown=0;
  function render(extend=false){
   if(!extend){
    const query=search.input.value.toLocaleLowerCase().trim();
    matches=drafts.filter(draft=>('mailbox '+draft.mailboxNumber+' '+draft.customerName).toLocaleLowerCase().includes(query));
    results.replaceChildren();
    shown=0;
   }
   const next=matches.slice(shown,shown+20);
   let first;
   for(const draft of next){
    const row=el('article',undefined,'mf-row'),info=el('div');
    info.append(el('h4',`Mailbox ${draft.mailboxNumber} · ${draft.customerName}`),el('p',`Revision ${draft.revision} · ${new Date(draft.createdAt).toLocaleString()} · signatures / review pending`));
    if(!draft.current)info.append(el('p',draft.reason,'mf-warning'));
    row.append(info);
    if(draft.current)row.append(button('Download 8.5 × 11 draft',()=>run(async()=>{
      const seq=generation,value=await call('/drafts/'+draft.id+'/pdf',undefined,'GET');
      if(current(seq))download(value);
    })));
    row.append(button('Review / update',()=>run(()=>form(draft.leaseId))));
    results.append(row);
    first??=row;
   }
   shown+=next.length;
   more.hidden=shown>=matches.length;
   count.textContent=matches.length?`Showing ${shown} of ${matches.length} drafts`:'No matching drafts. Try another mailbox or customer.';
   if(extend&&first){
    const heading=first.querySelector('h4');
    heading.tabIndex=-1;
    heading.focus();
   }
  }
  search.input.addEventListener('input',()=>render());
  render();
  return history;
 }
 function addressEditor(prefix,label,value={}){value??={};const wrap=el('section',undefined,'mf-address'),fields={};wrap.append(el('h4',label));const grid=el('div',undefined,'mf-grid');for(const [key,name,max]of [['street','Street and apartment / suite',180],['city','City',80],['state','State / province',30],['postalCode','ZIP / postal code',20]]){fields[key]=field(name,prefix+'-'+key,{value:value[key],max,required:key!=='state'});grid.append(fields[key].wrap);}const countries=[...document.querySelectorAll('#country option')].map(option=>[option.value,option.textContent]);fields.country=field('Country',prefix+'-country',{options:[['','Choose the actual country'],...countries.filter(([key])=>key)],value:value.country||'',required:true});grid.append(fields.country.wrap);wrap.append(grid);return {wrap,get:()=>Object.fromEntries(Object.entries(fields).map(([key,item])=>[key,item.input.value.trim()]))};}
 function personEditor(prefix,label,value={},source={}){value??={};const wrap=el('section',undefined,'mf-panel');wrap.append(el('h3',label));if(prefix==='applicant')wrap.append(el('p',`Name on rental: ${source.name||''}. Enter the legal first and last names in the separate boxes; names are not split automatically.`,'mf-note'));const grid=el('div',undefined,'mf-grid'),fields={};for(const [key,name,max]of [['lastName','Last name',80],['firstName','First name',80],['middleInitial','Middle initial — optional',3],['phone','Telephone — optional',30],['email','Email — optional',100]]){fields[key]=field(name,prefix+'-'+key,{value:value[key]??(key==='phone'||key==='email'?source[key]:''),max,required:key==='lastName'||key==='firstName'});grid.append(fields[key].wrap);}wrap.append(grid);if(prefix==='applicant')wrap.append(el('p',`Address stored on rental (reference only): ${source.address||'Not recorded'}. Enter the actual home address below; the free-text rental address is not guessed into form boxes.`,'mf-small'));const address=addressEditor(prefix+'-address','Actual home address',value.address);wrap.append(address.wrap);const ids=el('details',undefined,'mf-sensitive');ids.append(el('summary','Identification details — optional for this working draft'),el('p','Use only the actual documents and values supplied by the customer. Blank ID fields remain blank. Required document copies and identity review are handled outside this draft tool.','mf-note'));const photo=value.photoId||{},type=field('Photo ID type',prefix+'-id-type',{options:lists.photoIdTypes,value:photo.type||''}),number=field('Photo ID number — optional',prefix+'-id-number',{value:photo.number,max:40}),issuer=field('Issuing entity — optional',prefix+'-id-issuer',{value:photo.issuer,max:80}),expiry=field('Expiration shown on ID — optional',prefix+'-id-expiry',{value:photo.expiry,type:'date'}),addressType=field('Separate address ID type',prefix+'-address-id-type',{options:lists.addressIdTypes,value:value.addressIdType||''});ids.append(type.wrap,number.wrap,issuer.wrap,expiry.wrap,addressType.wrap,el('p','The official form does not allow the driver/nondriver ID in both photo-ID and address-ID roles.','mf-small'));wrap.append(ids);let protectedIndividual;if(prefix==='applicant'){protectedIndividual=field('Court-ordered protected individual?','protected-individual',{options:[['','Leave blank for review'],['yes','Yes — court order must be attached outside this tool'],['no','No']],value:value.protectedIndividual||''});wrap.append(protectedIndividual.wrap);}return {wrap,get:()=>({...Object.fromEntries(Object.entries(fields).map(([key,item])=>[key,item.input.value.trim()])),address:address.get(),protectedIndividual:protectedIndividual?.input.value||'',photoId:{type:type.input.value,number:number.input.value.trim(),issuer:issuer.input.value.trim(),expiry:expiry.input.value},addressIdType:addressType.input.value})};}
 async function form(leaseId){const seq=begin(),data=await call('/leases/'+leaseId,undefined,'GET');if(!current(seq))return;if(!lists)lists=await call('',undefined,'GET');if(!current(seq))return;const prior=data.latest?.input||{},form=el('form',undefined,'mf-form');form.append(el('h3',`Mailbox ${data.source.mailboxNumber} · ${data.source.customer.name}`),el('p','2. Review the information for this draft. The store address and mailbox number come from this rental. Typed names and home addresses must be checked with the customer.','mf-note'));if(data.latest&&!data.latest.current)form.append(el('p',data.latest.reason,'mf-warning'));const cmra=el('section',undefined,'mf-panel');cmra.append(el('h3','Your store’s CMRA delivery address'),el('p',[data.source.business.street,data.source.business.city,data.source.business.state,data.source.business.postalCode,'PMB '+data.source.mailboxNumber].join(' · ')),el('p','Change the rental or Store setup first if this address or mailbox number is wrong.','mf-small'));const use=field('What is this mailbox used for?','use',{options:[['','Choose the actual use'],['personal','Residential / personal use'],['business','Business / organization use']],value:prior.serviceUse||'',required:true}),opened=field('Actual date this PMB opened — optional for draft','opened',{type:'date',value:prior.openedDate});cmra.append(use.wrap,opened.wrap,el('p','A rental start date is not assumed to be the actual PMB-opened date. Signature dates are always left blank.','mf-small'));form.append(cmra);const applicant=personEditor('applicant','Applicant — the person applying for the mailbox',prior.applicant,data.source.customer);form.append(applicant.wrap);
  const business=el('section',undefined,'mf-panel'),businessName=field('Applicant’s business / organization name','business-name',{value:prior.business?.name,max:100,required:true}),businessType=field('Type of business','business-type',{value:prior.business?.type,max:80,required:true}),businessAddress=addressEditor('business-address','Applicant’s business address',prior.business?.address),businessPhone=field('Business telephone — optional','business-phone',{value:prior.business?.phone,max:30}),registration=field('Place of registration — optional','business-registration',{value:prior.business?.registration,max:80});business.append(el('h3','Applicant’s business — separate from your store'),businessName.wrap,businessType.wrap,businessAddress.wrap,businessPhone.wrap,registration.wrap);form.append(business);function showBusiness(){const shown=use.input.value==='business';business.hidden=!shown;for(const n of business.querySelectorAll('input,select')){n.disabled=!shown;if(n.hasAttribute('data-mf-disabled'))n.dataset.mfDisabled=String(!shown);}}use.input.addEventListener('change',showBusiness);showBusiness();
  const extras=el('details',undefined,'mf-panel');extras.append(el('summary','3. Other people, transfer address and additional recipients — if applicable'));const authorizedCheck=check('Include a customer-authorized individual who may collect mail','authorized-enabled'),authorized=personEditor('authorized','Authorized individual — only if actually authorized',prior.authorized);authorizedCheck.input.checked=!!prior.authorized;function toggle(section,shown){section.hidden=!shown;for(const n of section.querySelectorAll('input,select')){n.disabled=!shown;if(n.hasAttribute('data-mf-disabled'))n.dataset.mfDisabled=String(!shown);}}authorizedCheck.input.addEventListener('change',()=>toggle(authorized.wrap,authorizedCheck.input.checked));toggle(authorized.wrap,authorizedCheck.input.checked);const transferCheck=check('This customer has an actual address where PMB mail will be transferred','transfer-enabled'),transfer=addressEditor('transfer','Actual mail-transfer destination',prior.transfer),transferPhone=field('Transfer telephone — optional','transfer-phone',{value:prior.transfer?.phone,max:30}),transferEmail=field('Transfer email — optional','transfer-email',{value:prior.transfer?.email,max:100});transfer.wrap.append(transferPhone.wrap,transferEmail.wrap);transferCheck.input.checked=!!prior.transfer;transferCheck.input.addEventListener('change',()=>toggle(transfer.wrap,transferCheck.input.checked));toggle(transfer.wrap,transferCheck.input.checked);const recipients=field('Additional recipients for item 12 — optional','recipients',{value:prior.additionalRecipients,max:150});extras.append(authorizedCheck.wrap,authorized.wrap,transferCheck.wrap,transfer.wrap,recipients.wrap,el('p','The official instructions require a separate personal-use form for each adult. Do not list extra adults as minor children. See page2 of the official form for business recipients and minors.','mf-small'));form.append(extras);
  const review=el('section',undefined,'mf-panel');review.append(el('h3','4. Permission and draft review'));const consent=check('The customer allows these form details, including any ID information entered, to be saved in protected records on this PC and encrypted backups.','consent'),checked=check('I reviewed the typed values with the customer. This draft does not verify ID documents or replace the required signatures and actual review.','reviewed'),reference=field('Customer permission note / reference — optional','consent-reference',{max:200}),save=button('Prepare the letter-size PDF draft',null,true);consent.input.required=true;checked.input.required=true;save.type='submit';review.append(consent.wrap,reference.wrap,checked.wrap,el('p','No signatures or notary entries are generated. Use the two-page 8.5 × 11 PDF; do not use the Zebra shipping-label printer.','mf-note'),save,button('Cancel',()=>leave(()=>run(list))));form.append(review);
  const notice=el('p',undefined,'mf-warning');
  notice.id='mf-review-note';
  notice.setAttribute('role','status');
  notice.hidden=true;
  review.insertBefore(notice,consent.wrap);
  form.addEventListener('input',checkReview);
  form.addEventListener('change',checkReview);
  function checkReview(event){
    const target=event.target;
    if(target===consent.input||target===checked.input){
      if(consent.input.checked&&checked.input.checked)notice.hidden=true;
      return;
    }
    const onlyNote=target===reference.input;
    if(!checked.input.checked&&(onlyNote||!consent.input.checked))return;
    checked.input.checked=false;
    if(!onlyNote)consent.input.checked=false;
    notice.textContent=onlyNote?'The permission note changed. Review the updated details again.':'The draft changed. Confirm permission and review the updated details again.';
    notice.hidden=false;
  }
  const request=requestFor();form.addEventListener('submit',event=>{event.preventDefault();if(!form.reportValidity())return;run(async()=>{if(!owner())throw Error('Unlock owner access before saving private form details.');const seq=generation,input={serviceUse:use.input.value,openedDate:opened.input.value,applicant:applicant.get(),authorized:authorizedCheck.input.checked?authorized.get():null,transfer:transferCheck.input.checked?{...transfer.get(),phone:transferPhone.input.value.trim(),email:transferEmail.input.value.trim()}:null,business:use.input.value==='business'?{name:businessName.input.value.trim(),type:businessType.input.value.trim(),address:businessAddress.get(),phone:businessPhone.input.value.trim(),registration:registration.input.value.trim()}:null,additionalRecipients:recipients.input.value.trim(),consentToStore:consent.input.checked,consentReference:reference.input.value.trim(),reviewed:checked.input.checked},saved=await call('/drafts',request({leaseId,expectedRevision:data.expectedRevision,sourceFingerprint:data.sourceFingerprint,input}));if(!current(seq))return;begin();append(el('h3','Draft prepared — signatures and review are pending'),el('p',saved.notice||'This is a local working draft. Required signatures, dates, documents and actual review remain pending.','mf-note'),button('Download 8.5 × 11 draft',()=>run(async()=>{const seq=generation,value=await call('/drafts/'+saved.draft.id+'/pdf',undefined,'GET');if(current(seq))download(value);}),true),button('Back to mailbox drafts',()=>run(list)));});});append(form);}
 async function open(){if(busy)return;if(dialog.open){title.focus();return;}resetView();identity=privateViewIdentity(getContext()?.state);dialog.showModal();title.focus();if(!getContext()?.state||!owner()){begin();append(el('p','Unlock owner access in the installed Windows app to prepare private mailbox-form drafts.','mf-note'));return;}timer=setInterval(checkAccess,500);await run(list);}
 function resetView(){identity=null;generation++;clearDraft();clearInterval(timer);lists=null;body.replaceChildren();}
 function checkAccess(event){
  if(dialog.open&&identity&&(event?.detail?.required||event?.detail?.locking||!owner()))wipe();
 }
 dialog.addEventListener('cancel',event=>{
  event.preventDefault();
  if(busy)return;
  if(pendingLeave)keepEditing.click();
  else leave(()=>dialog.close());
 });
 dialog.addEventListener('shipsimple:request-back',event=>{
  if(!busy&&!dirty)return;
  event.preventDefault();
  if(!busy)leave(event.detail?.confirm||(()=>dialog.close()));
 });
 for(const type of ['input','change'])dialog.addEventListener(type,event=>{
  if(!busy&&body.contains(event.target)&&event.target.closest('form')){
   dirty=true;
   lastEdited=event.target;
  }
 });
 dialog.addEventListener('close',()=>{if(!dialog.open)resetView();});
 for(const event of ['shipsimple:staff','shipsimple:staff-entry','shipsimple:manager','shipsimple:state'])document.addEventListener(event,checkAccess);
 return {open};
}
