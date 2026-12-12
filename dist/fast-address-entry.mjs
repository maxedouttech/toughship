import {parsePastedAddress,pastedAddressFields,savedSenderFields} from './address-paste-core.mjs';
import {savedAddressSearch,readSavedContact} from './saved-address-search.mjs';
import {privateViewAllowed} from './private-view-scope.mjs';
import {captureCounterReplyScope} from './counter-session-core.mjs';
import {getSenderInput,validateSenderFields} from './sender-ui.mjs';
const el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(css)n.className=css;return n;};
const IDS={sender:{name:'counter-sender-name',phone:'counter-sender-phone',street:'counter-sender-street',unit:'counter-sender-street2',city:'counter-sender-city',state:'counter-sender-state',postalCode:'counter-sender-zip'},recipient:{name:'counter-recipient-name',phone:'counter-recipient-phone',company:'counter-recipient-company',email:'counter-recipient-email',street:'destinationStreet',unit:'destinationStreet2',city:'destinationCity',state:'destinationState',postalCode:'destination',countryCode:'country'}};
const $=id=>document.getElementById(id),read=party=>Object.fromEntries(Object.entries(IDS[party]).map(([k,id])=>[k,$(id)?.value.trim()||''])),key=party=>JSON.stringify(read(party));
export function initFastAddressEntry({api,getContext,announce}={}){
 const css=el('link');css.rel='stylesheet';css.href=new URL('./fast-address-entry.css',import.meta.url).href;document.head.append(css);
 let epoch=0,party='sender',original='',saveEpoch=0,selectedCustomer=null,saving=false,savedKey='',rememberRequest=null,applying=false;
 const state=()=>getContext?.()?.state;
 const allowed=()=>privateViewAllowed(state()) && document.body.dataset.staffEntryRequired!=='true' && !$('counter-sender-name')?.disabled;
 let identity=captureCounterReplyScope(state()).staff;
 function focusNextAddressField(which){
  if(!allowed()||dialog.open)return;
  const unit=$(IDS[which].unit);
  if(unit?.dataset.addressUnitReview==='required'){
   $(unit.id+'-review-keep')?.focus({preventScroll:true});
   $(unit.id+'-review')?.scrollIntoView({block:'center'});
   return;
  }
  const sender=['name','phone','postalCode','city','state','street'].map(key=>IDS.sender[key]);
  const northAmerican=['US','CA'].includes($('country')?.value);
  const recipient=['name','phone',...(northAmerican?['postalCode']:[]),'city',...(northAmerican?['state']:[]),'street'].map(key=>IDS.recipient[key]);
  const ordered=which==='sender'?[...sender,...recipient]:[...recipient,...sender];
  for(const id of ordered){const input=$(id);if(input&&!input.disabled&&!input.value.trim()&&input.getClientRects().length){input.focus();return;}}
  const emptyBox=[...document.querySelectorAll('#package-boxes input')].find(input=>!input.disabled&&input.type!=='checkbox'&&/^(?:weightLb|length|width|height)$/.test(input.dataset.boxField||input.id)&&!input.value.trim()&&input.getClientRects().length);
  (emptyBox||$('weightLb'))?.focus();
 }
 document.addEventListener('shipsimple:address-filled',event=>{const which=event.detail?.party;if(!['sender','recipient'].includes(which))return;queueMicrotask(()=>focusNextAddressField(which));});

 function apply(which,fields) {
  if (!allowed()) throw Error('Sign in before entering shipment details.');
  applying=true;
  try {
   if (which==='sender') resetConsent();
   const changes=[];
   for (const [field,id] of Object.entries(IDS[which])) {
    const input=$(id);
    if (input && fields[field]!==undefined && input.value!==fields[field]) {
     input.value=fields[field];
     changes.push(input);
    }
   }
   // These fields were reviewed together. Bind the supplied unit to the new
   // street before the street listeners check for a unit from an older address.
   const ids=IDS[which], unit=$(ids.unit);
   if (fields.unit!==undefined) unit.dispatchEvent(new Event('input',{bubbles:true}));
   for (const input of changes) {
    if (input!==unit) input.dispatchEvent(new Event(input.tagName==='SELECT'?'change':'input',{bubbles:true}));
   }
   document.dispatchEvent(new CustomEvent('shipsimple:address-filled',{detail:{party:which}}));
  } finally {
   applying=false;
   updateRemember();
  }
 }
 const dialog=el('dialog',undefined,'fa-dialog');dialog.id='fast-address-dialog';dialog.setAttribute('aria-labelledby','fa-title');const head=el('header',undefined,'fa-heading'),title=el('h2');title.id='fa-title';title.tabIndex=-1;const close=el('button','Close','secondary-button');close.type='button';head.append(title,close);
 const intro=el('p','Paste one complete US or Canadian address copied from the customer. Pasted text is read on this PC. The normal address-help setting still applies; pasting does not save a contact.','fa-copy'),rawLabel=el('label','Address text'),raw=el('textarea');raw.id='fa-text';raw.rows=5;raw.maxLength=4000;raw.autocomplete='off';rawLabel.append(raw);
 const error=el('p',undefined,'field-error');error.id='fa-error';error.setAttribute('role','alert');error.hidden=true;const review=el('div');review.id='fa-review';const parse=el('button','Read pasted address','primary-button');parse.type='button';parse.id='fa-read';dialog.append(head,intro,rawLabel,parse,error,review);document.body.append(dialog);
 const showError=e=>{
  error.textContent=e.message||'Check the pasted address.';
  error.hidden=false;
  error.tabIndex=-1;
  error.focus();
 };
 const clear=()=>{epoch++;raw.value='';review.replaceChildren();error.hidden=true;error.textContent='';};
 function render() {
  const own=++epoch, which=party;
  const parsed=parsePastedAddress(raw.value,{sender:which==='sender'});
  const values=pastedAddressFields(parsed,read(which));
  const grid=el('div',undefined,'fa-grid'),fields={};
  const recipientExtras=which==='recipient' ? [['company','Company (optional)'],['email','Email (optional)']] : [];
  const labels=[
   ['name','Full name'],['phone','Phone number'],...recipientExtras,
   ['street','Street address'],['unit','Apartment / suite'],['postalCode','ZIP / postal code'],
   ['city','City'],['state','State / province'],
  ];
  const limits={name:70,phone:25,company:70,postalCode:20,state:30,city:80};
  for (const [field,label] of labels) {
   const wrap=el('label',label),input=el('input');
   input.id='fa-'+field;
   input.value=values[field]||'';
   input.maxLength=limits[field]||100;
   input.type=field==='phone'?'tel':'text';
   input.autocomplete='off';
   wrap.append(input);
   grid.append(wrap);
   fields[field]=input;
  }
  const country=values.countryCode==='CA'?'Canada':'United States';
  review.replaceChildren(el('h3','Check the fields before using them'),el('p',parsed.notice,'fa-copy'),
   grid,el('p','Country: '+country,'fa-copy'));
  if (!values.phone) review.append(el('p','No phone number was included. Enter the correct number above or in the shipping form.','fa-copy'));
  const use=el('button',which==='sender'?'Use this sender address':'Use this recipient address','primary-button');
  use.type='button';
  use.id='fa-use';
  use.addEventListener('click',()=>{
   try {
    if (!dialog.open || own!==epoch || !allowed()) throw Error('This entry is no longer active. Open Paste address again.');
    if (key(which)!==original) throw Error('The shipping fields changed while this window was open. Close it and paste again so nothing is overwritten.');
    const next={...values};
    for (const [field,input] of Object.entries(fields)) next[field]=input.value.trim();
    if (!next.street || !next.city || !next.state || !next.postalCode) throw Error('Complete the street, city, state and postal code first.');
    const locality=[next.city,next.state,next.postalCode].join(' ');
    const lines=[next.name,next.company,next.street,next.unit,locality,next.phone,next.email,country];
    parsePastedAddress(lines.filter(Boolean).join('\n'),{sender:which==='sender'});
    if (which==='sender') senderSearch.reset();
    apply(which,next);
    dialog.close();
    announce?.('Address filled in. Check the apartment or suite, name and phone.');
   } catch (e) {
    showError(e);
   }
  });
  review.append(use);
 }
 function open(which,text='') {
  if (!allowed()) return;
  party=which;
  original=key(which);
  clear();
  title.textContent=which==='sender'?'Paste the CUSTOMER / SENDER address':'Paste the SHIP TO / RECIPIENT address';
  dialog.showModal();
  raw.value=text;
  if (text) preview();
  else raw.focus();
 }
 function preview() {
  error.hidden=true;
  try {
   render();
   const heading=review.querySelector('h3');
   heading.tabIndex=-1;
   heading.focus({preventScroll:true});
   heading.scrollIntoView({block:'start'});
  } catch (e) {
   review.replaceChildren();
   showError(e);
  }
 }
 parse.addEventListener('click',preview);
 raw.addEventListener('paste',()=>{
  const before=epoch,which=party;
  setTimeout(()=>{
   if (dialog.open && party===which && epoch===before+1 && allowed() && raw.value.includes('\n')) preview();
  },0);
 });
 raw.addEventListener('input',()=>{epoch++;review.replaceChildren();error.hidden=true;});
 close.addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',()=>{if(!dialog.open)clear();});
 const senderCard=$('customer-sender'),row=el('div',undefined,'fast-contact-tools'),searchLabel=el('label','Saved sender (optional)'),search=el('input');search.type='search';search.id='fast-sender-search';search.autocomplete='off';search.maxLength=120;search.placeholder='Name or phone';searchLabel.append(search);const pasteSender=el('button','Paste address','secondary-button');pasteSender.id='fast-paste-sender';pasteSender.type='button';pasteSender.addEventListener('click',()=>open('sender'));row.append(searchLabel,pasteSender);const searchGroup=el('div',undefined,'fast-sender-search-group');senderCard.querySelector('.people-heading').after(searchGroup);searchGroup.append(row);
 const searchStatus=el('p',undefined,'fast-entry-status');
 searchStatus.id='fast-sender-status';
 searchStatus.setAttribute('role','status');
 const list=el('div',undefined,'fast-sender-results');
 list.id='fast-sender-results';
 searchGroup.append(searchStatus,list);
 const recipientCard=document.querySelector('.people-recipient'),recipientSearch=recipientCard.querySelector('.recipient-search-wrap');const pasteRecipient=el('button','Paste address','secondary-button');pasteRecipient.id='fast-paste-recipient';pasteRecipient.type='button';pasteRecipient.addEventListener('click',()=>open('recipient'));if($('customer-search-status')?.textContent==='Or enter a new recipient below.')$('customer-search-status').textContent='';if(recipientSearch){recipientSearch.classList.add('fast-contact-tools');recipientSearch.append(pasteRecipient);}else recipientCard.querySelector('.people-heading').after(pasteRecipient);
 for(const which of ['sender','recipient'])for(const id of [IDS[which].name,IDS[which].street])$(id)?.addEventListener('paste',e=>{const text=e.clipboardData?.getData('text/plain');if(text&&/\r?\n/.test(text)){e.preventDefault();open(which,text);}});
 async function lookupSenders(query) {
  const [profiles,locals]=await Promise.allSettled([
   api('/api/customer-accounts/contact-lookup?query='+encodeURIComponent(query),undefined,'GET'),
   api('/api/counter/suggest',{query,country:'US',source:'local'}),
  ]);
  if (profiles.status==='rejected' && locals.status==='rejected') throw Error('Saved senders unavailable.');
  const seen=new Set(), items=[];
  function add(kind, value) {
   const signature=JSON.stringify([value.name,value.phone,value.address]);
   if (seen.has(signature) || items.length>=8) return;
   seen.add(signature);
   items.push({kind,value});
  }
  for (const value of profiles.value?.customers||[]) add('customer',value);
  for (const value of locals.value?.contacts||[]) {
   if (value.address?.countryCode==='US') add('contact',value);
  }
  const partial=profiles.status==='rejected' || locals.status==='rejected';
  const message=items.length ? 'Choose the correct sender. Check the current return address.'
   : partial ? 'Press Enter to retry or enter the sender below.' : 'No saved match. Enter the customer below.';
  return {items,message:(partial?'Some saved contacts are unavailable. ':'')+message};
 }
 function senderOption({kind,value}) {
  const item=el('div',undefined,'fast-sender-choice');
  const address=kind==='customer' ? String(value.address||'').slice(0,150)
   : [...(value.address?.streetLines||[]),value.address?.city,value.address?.state,value.address?.postalCode].filter(Boolean).join(', ');
  item.append(el('strong',value.name),el('span',value.phone||'No phone saved'));
  if (value.company) item.append(el('small',value.company));
  if (address) item.append(el('small',address));
  return item;
 }
 async function resolveSender({kind,value}) {
  const latest=await readSavedContact(api,value,kind==='customer');
  if (kind==='contact' && latest.address?.countryCode!=='US') {
   throw Error('This saved sender is no longer available. Press Enter to search again.');
  }
  return {kind,value:latest};
 }
 function fillSender({kind,value}) {
  const fields=kind==='customer' ? savedSenderFields(value) : {
   name:value.name||'',phone:value.phone||'',street:value.address.streetLines[0]||'',
   unit:value.address.streetLines[1]||'',city:value.address.city||'',
   state:value.address.state||'',postalCode:value.address.postalCode||'',
  };
  apply('sender',fields);
  if (kind==='customer') {
   selectedCustomer=value;
   updateRemember();
  }
  return {name:value.name,message:fields.street ? 'Saved sender filled in. Check their current return address.'
   : 'Check the name and phone. Enter the complete current return address.'};
 }
 const senderSearch=savedAddressSearch({
  input:search,list,status:searchStatus,party:'sender',getState:state,snapshot:()=>key('sender'),
  lookup:lookupSenders,option:senderOption,resolve:resolveSender,apply:fillSender,
 });
 const rememberLabel=el('label',undefined,'fast-remember'),remember=el('input');remember.type='checkbox';remember.id='fast-remember-sender';const rememberText=el('span','Customer agrees to save these sender details on this PC for next time');rememberLabel.append(remember,rememberText);const rememberStatus=el('p',undefined,'fast-entry-status');rememberStatus.id='fast-remember-status';rememberStatus.setAttribute('role','status');senderCard.append(rememberLabel,rememberStatus);
 function resetConsent({keepProfile=false}={}) {
  saveEpoch++;
  saving=false;
  if (!keepProfile) selectedCustomer=null;
  rememberRequest=null;
  savedKey='';
  remember.checked=false;
  rememberStatus.textContent='';
 }
 function updateRemember() {
  const sender=getSenderInput();
  if (selectedCustomer && (sender?.name!==selectedCustomer.name ||
      sender?.phone!==(selectedCustomer.phone||'').replaceAll('.','-'))) resetConsent();
  rememberText.textContent=state()?.practice?'Remember this sample sender for this practice session'
   :selectedCustomer ? 'Customer agrees to update the saved return address for '+selectedCustomer.name
   :'Customer agrees to save these sender details on this PC for next time';
  const canSave=allowed() && !!sender?.name && !!sender.phone && validateSenderFields().valid;
  rememberLabel.hidden=!canSave;
  if (savedKey && savedKey!==key('sender')) resetConsent({keepProfile:true});
  remember.disabled=!canSave || saving;
  search.disabled=pasteSender.disabled=pasteRecipient.disabled=!allowed();
 }
 remember.addEventListener('change',async()=>{
  updateRemember();
  if (!remember.checked || remember.disabled || !allowed()) return;
  const before=key('sender'), sender=getSenderInput(), own=++saveEpoch;
  const current=()=>own===saveEpoch && allowed() && before===key('sender') &&
   identity===captureCounterReplyScope(state()).staff;
  rememberRequest??=crypto.randomUUID();
  saving=true;
  updateRemember();
  rememberStatus.textContent='Saving this sender…';
  try {
   const {streetLines,city,state:region,postalCode}=sender.address;
   const body={
    requestId:rememberRequest,
    staff:String(state()?.staff?.current?.name||(state()?.manager?.unlocked?'Owner':'Counter staff')).slice(0,40),
    consentConfirmed:true,name:sender.name,phone:sender.phone,
    address:[...streetLines.filter(Boolean),[city,region,postalCode].join(' '),'United States'].join(', '),
    ...(selectedCustomer?{id:selectedCustomer.id,expectedRevision:selectedCustomer.revision,
     company:selectedCustomer.company,email:selectedCustomer.email}:{}),
   };
   const result=await api('/api/customer-accounts/customers',body);
   if (!current()) return;
   selectedCustomer=result.customer||result;
   savedKey=before;
   rememberStatus.textContent=state()?.practice?'Sample sender remembered until practice ends.':'Sender saved for next time.';
   rememberRequest=null;
  } catch (error) {
   if (!current()) return;
   remember.checked=false;
   rememberStatus.textContent=error.message+' Check saved contacts before saving again.';
  } finally {
   if (own===saveEpoch) {
    if (!current()) resetConsent();
    saving=false;
    updateRemember();
   }
  }
 });
 senderCard.addEventListener('input',event=>{
  if (!event.target.id.startsWith('counter-sender-') || applying) return;
  senderSearch.reset();
  resetConsent({keepProfile:![IDS.sender.name,IDS.sender.phone].includes(event.target.id)});
  updateRemember();
 });
 function resetEntry() {
  senderSearch.reset();
  resetConsent();
  if (dialog.open) dialog.close();
  clear();
  updateRemember();
 }
 function privacy() {
  const next=captureCounterReplyScope(state()).staff;
  if (!allowed() || identity!==next) resetEntry();
  else updateRemember();
  identity=next;
 }
 for (const event of ['shipsimple:state','shipsimple:staff','shipsimple:staff-entry']) document.addEventListener(event,privacy);
 for (const event of ['shipsimple:shipment-draft-replacing','shipsimple:sender-intake']) document.addEventListener(event,resetEntry);
 $('confirm-reset')?.addEventListener('click',resetEntry);
 updateRemember();
 return {open};
}
