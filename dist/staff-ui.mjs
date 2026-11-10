import {privateViewIdentity,privateViewAllowed} from './private-view-scope.mjs';
import {STAFF_ROLE_LABELS,staffPermissions} from './staff-policy-core.mjs';
import {ensureStaffPolicyStyles,staffPermissionBadge,staffPermissionEditor,staffPermissionGuide,staffPermissionOverview} from './staff-policy-ui.mjs';
import {icon} from './counter-icons.mjs';
import {breakElapsedMs,formatBreakDuration} from './staff-break-clock.mjs';
// Employee PIN setup and a separate time clock. Server checks authorize actions; names alone are not proof.
const el=(tag,text,css)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);if(css)node.className=css;return node;};
const hours=ms=>{const minutes=Math.floor(Math.max(0,ms||0)/60000);return `${Math.floor(minutes/60)}h ${minutes%60}m`;};
const when=(time,zone)=>Number.isFinite(time)?new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short',...(zone?{timeZone:zone}:{})}).format(time):'Still running';
const requestId=()=>crypto.randomUUID();
export function initStaff({api,getContext,refreshContext,onSetup,onStoreSetup=onSetup,beforeEmployeeChange=async()=>{}}={}){
  if(typeof api!=='function'||typeof getContext!=='function')throw new TypeError('Staff tools require the local counter connection.');
  const sheet=el('link');sheet.rel='stylesheet';sheet.href=new URL('./staff-ui.css',import.meta.url).href;document.head.append(sheet);
  const dialog=el('dialog',undefined,'staff-dialog');dialog.id='staff-dialog';dialog.setAttribute('aria-labelledby','staff-title');
  const header=el('header',undefined,'staff-heading'),titleWrap=el('div');titleWrap.append(el('p','YOUR COUNTER TEAM','staff-kicker'));const title=el('h2','Time clock');title.id='staff-title';title.tabIndex=-1;titleWrap.append(title,el('p','Use your own name and PIN to open your time clock.','staff-intro'));const close=button('Close',()=>{if(busy)return;clearPrivate();dialog.close();});close.id='staff-close';header.append(titleWrap,close);
  const errorBox=el('p',undefined,'staff-error');errorBox.hidden=true;errorBox.id='staff-error';errorBox.setAttribute('role','alert');errorBox.tabIndex=-1;
  const statusBox=el('p',undefined,'staff-status');statusBox.hidden=true;statusBox.setAttribute('role','status');const body=el('div',undefined,'staff-body');body.id='staff-body';dialog.append(header,errorBox,statusBox,body);document.body.append(dialog);
  const capacityNotice=el('aside',undefined,'staff-capacity-notice');capacityNotice.id='staff-capacity-notice';capacityNotice.hidden=true;capacityNotice.setAttribute('role','status');const capacityCopy=el('div');capacityCopy.append(el('strong','Counter paused for an owner review'),el('p','Employee history is full. Your saved work is kept. Ask the owner to open Saved history & space and keep earlier history safely.'));capacityNotice.append(icon('lock',26),capacityCopy,button('Review saved history',openStoreSetup,'staff-button staff-primary'),button('What to do next',()=>open(),'staff-button'));const capacityHost=document.querySelector('main');if(capacityHost)capacityHost.before(capacityNotice);else document.body.prepend(capacityNotice);
  let state=null,admin=null,busy=false,view='clock',generation=0,ownerTimer=null,staffTimer=null,breakTimer=null,clockSample=null,buttonStates=new Map(),pendingClock=null,guidedSetup=false,pendingMutation=null,dirty=false,pendingLeave=null,lastEdited=null,privacyGeneration=0,activeRun=0,viewIdentity=null,viewEmployee=null,staffAccess=null,privacyTimer;
  const leavePanel=el('section',undefined,'staff-panel');leavePanel.id='staff-leave';leavePanel.hidden=true;leavePanel.setAttribute('role','alert');leavePanel.append(el('h3','Keep your unfinished changes?'),el('p','These employee details or time corrections have not been saved. Keep editing, or leave without saving.'));const keep=button('Keep editing',()=>{if(busy)return;leavePanel.hidden=true;pendingLeave=null;lastEdited?.focus();},'staff-button staff-primary'),discard=button('Leave without saving',()=>{if(busy)return;const next=pendingLeave;clearDraft();next?.();});keep.id='staff-keep';discard.id='staff-discard';leavePanel.append(keep,discard);body.before(leavePanel);
  function clearDraft(){dirty=false;pendingLeave=null;lastEdited=null;leavePanel.hidden=true;}
  function leave(action){pendingLeave=action;leavePanel.hidden=false;leavePanel.scrollIntoView({block:'nearest'});keep.focus();}
  const local=()=>!!getContext()?.state;
  const privateState=()=>getContext()?.state?{...getContext().state,staff:staffAccess||getContext().state.staff}:null;
  const owner=()=>privateViewAllowed(privateState(),{owner:true,allowOwnerSetup:true});
  const identity=()=>privateViewIdentity(privateState()),employee=()=>privateState()?.staff?.current?.id||null;
  const isPrivate=()=>['admin','report','correction','owner-opening'].includes(view),suspendedStaff=new Map(),mutationNotes=new Map(),activeBodies=new Set();
  const viewChanged=()=>Object.assign(Error('The employee or owner access changed. Reopen staff setup to check the original saved result.'),{code:'STAFF_VIEW_CHANGED',status:409});
  const assertPrivate=(epoch,key)=>{if(epoch!==privacyGeneration||key!==identity()||!owner())throw viewChanged();};
  function openStoreSetup(){if(busy)return;if(dialog.open){clearPrivate();dialog.close();}if(typeof onStoreSetup==='function')onStoreSetup();}
  function updateCapacityNotice(value=state){capacityNotice.hidden=value?.maintenanceRequired!==true;}
  function showMaintenance(){begin('clock');title.textContent='Owner review needed';titleWrap.querySelector('.staff-intro').textContent='Your saved work and employee history are kept.';const section=panel('Sales and time-clock changes are paused',state?.maintenanceMessage||'Employee history needs an owner capacity review.');if(state?.current?.authenticationAuditSaved===false)section.append(el('p','Your PIN was checked for maintenance access. This sign-in could not be added to the full history.','staff-help'));section.append(el('p','A full backup and time-record export keep a separate copy. They do not free saved-record space. Do not delete protected records.','staff-help'));const actions=el('div',undefined,'staff-actions');actions.append(button('Open Store setup',openStoreSetup,'staff-button staff-primary'));if(owner())actions.append(button('Time records & export',()=>run(()=>showReport())));actions.append(button('Lock register',()=>run(async()=>{try{await beforeEmployeeChange();}catch{}await call('/sign-out',{});await changed('Register locked. Saved work and clock times are kept.');})));section.append(actions);body.append(section);}
  function button(text,action,css='staff-button'){const node=el('button',text,css);node.type='button';if(action)node.addEventListener('click',action);return node;}
  function employeeTools(){const link=button('Manage employees & hours',()=>run(showAdmin),'staff-button staff-owner-link');link.prepend(icon('settings',19));return link;}
  function field(label,id,{type='text',value='',required=false,max=100,options}={}){const wrap=el('label',label,'staff-field'),input=el(options?'select':'input');input.id='staff-'+id;if(options)for(const[value,text]of options)input.append(new Option(text,value));else input.type=type;input.value=value;input.required=required;input.autocomplete='off';input.maxLength=max;wrap.append(input);return {wrap,input};}
  function check(label,id,checked=false){const wrap=el('label',undefined,'staff-check'),input=el('input');input.type='checkbox';input.id='staff-'+id;input.checked=checked;wrap.append(input,el('span',label));return {wrap,input};}
  function panel(title,copy){const section=el('section',undefined,'staff-panel');if(title)section.append(el('h3',title));if(copy)section.append(el('p',copy,'staff-help'));return section;}
  function notice(text){statusBox.textContent=text;statusBox.hidden=!text;}
  function clearError(){errorBox.hidden=true;errorBox.textContent='';}
  function error(e){errorBox.textContent=e?.message||String(e);errorBox.hidden=false;if(dialog.open){const pin=view==='sign-in'?body.querySelector('#staff-pin'):null;if(pin){pin.setAttribute('aria-invalid','true');pin.focus();}else errorBox.focus();}}
  function lock(value){busy=value;dialog.setAttribute('aria-busy',String(value));if(value){buttonStates=new Map([...dialog.querySelectorAll('button,input,select,textarea')].map(node=>[node,node.disabled]));for(const node of buttonStates.keys())node.disabled=true;}else{for(const[node,disabled]of buttonStates)if(node.isConnected)node.disabled=disabled;buttonStates.clear();}}
  async function run(action){if(busy)return;const own=++activeRun,epoch=privacyGeneration,key=identity(),protect=isPrivate(),current=()=>own===activeRun&&(!protect||epoch===privacyGeneration&&key===identity()&&owner());clearError();lock(true);let failure;try{await action();}catch(e){failure=e;}finally{if(current()){lock(false);if(failure&&failure.code!=='STAFF_VIEW_CHANGED')error(failure);}}}
  async function call(path,payload,method='POST'){
    if(!local())throw Error('Open the installed Windows app to use staff sign-in and time records.');
    const protect=isPrivate()||['/admin','/people','/settings','/permissions','/corrections'].some(route=>path===route),epoch=privacyGeneration,key=identity(),person=employee();if(protect)assertPrivate(epoch,key);
    const current=()=>{if(protect)assertPrivate(epoch,key);};
    if(method!=='POST'||!payload?.requestId){let value;try{value=await api('/api/staff'+path,payload,method);}catch(error){current();throw error;}current();return value;}
    // An opaque original request survives uncertain replies. PIN text never does.
    const {requestId:offeredId,...intent}=payload,bytes=new TextEncoder().encode(JSON.stringify(intent)),digest=await crypto.subtle.digest('SHA-256',bytes);bytes.fill(0);current();
    const fingerprint=path+':'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
    if(pendingMutation&&pendingMutation.fingerprint!==fingerprint)throw Error('The earlier staff save could not be confirmed. Close and reopen staff setup to check the saved record before changing it.');
    pendingMutation??={fingerprint,requestId:offeredId};const attempt=pendingMutation,body={...payload,requestId:attempt.requestId},note=protect?{id:attempt.requestId,path,status:'waiting',epoch,generation}:null;
    if(note){const notes=mutationNotes.get(person)||new Map();notes.set(note.id,note);mutationNotes.set(person,notes);}const secrets={payload,intent,body};activeBodies.add(secrets);
    const send=()=>{current();return api('/api/staff'+path,body,method);};
    const reject=error=>{if(error.status>=400&&error.status<500&&pendingMutation===attempt)pendingMutation=null;throw error;};
    try{let result;try{result=await send();}catch(error){current();if(error.status&&!error.ambiguous)reject(error);result=await send();}if(note){note.status='saved';note.resultId=result?.id||null;}current();if(pendingMutation===attempt)pendingMutation=null;if(note)mutationNotes.get(person)?.delete(note.id);return result;}catch(error){if(note&&note.status!=='saved')note.status=error.code==='STAFF_VIEW_CHANGED'?'check':error.status>=400&&error.status<500&&!error.ambiguous?'not_saved':'uncertain';current();return reject(error);}finally{for(const data of Object.values(secrets))if(data&&typeof data==='object'&&Object.hasOwn(data,'pin'))data.pin='';activeBodies.delete(secrets);}
  }
  function publish(){updateCapacityNotice();document.dispatchEvent(new CustomEvent('shipsimple:staff',{detail:state}));}
  function clearInputs(){for(const input of body.querySelectorAll('input,textarea')){input.value='';if('checked'in input)input.checked=false;}}
  function stopBreakTimer(){clearInterval(breakTimer);breakTimer=null;}
  function clearPrivate(){privacyGeneration++;activeRun++;lock(false);viewIdentity=null;clearInterval(privacyTimer);dialog.dataset.ownerSettings='false';generation++;clearDraft();stopBreakTimer();clearInputs();admin=null;guidedSetup=false;pendingMutation=null;body.replaceChildren();clearTimeout(ownerTimer);ownerTimer=null;}
  function finishClosedView(){if(dialog.open||view==='closed')return;if(isPrivate())maskPrivate();clearPrivate();view='closed';}
  function maskPrivate(){
    if(!isPrivate())return;const person=viewEmployee,wasBusy=busy,kept=dirty||wasBusy;lock(false);
    for(const input of body.querySelectorAll('input[type=password]'))input.value='';for(const secrets of activeBodies)for(const data of Object.values(secrets))if(data&&Object.hasOwn(data,'pin'))data.pin='';
    if(person&&dirty){const nodes=document.createDocumentFragment();nodes.append(...body.childNodes);suspendedStaff.set(person,{nodes,view,dirty,admin,uncertain:[...(mutationNotes.get(person)?.values()||[])].some(note=>note.epoch===privacyGeneration&&note.generation===generation)});}
    privacyGeneration++;activeRun++;lock(false);generation++;viewIdentity=null;clearDraft();pendingMutation=null;admin=null;stopBreakTimer();clearTimeout(ownerTimer);view='locked';dialog.dataset.ownerSettings='false';body.replaceChildren(el('p','Private employee details are hidden. Reopen staff setup with your own name to check saved records. Unfinished sales and recorded time stay kept.','staff-status'));notice(kept?'Non-PIN typing and the original request reference are kept privately in this window. PINs were cleared.':'Saved employee records are kept.');
  }
  function ownerExpired(){if(isPrivate())maskPrivate();else{generation++;clearInputs();admin=null;}}
  async function checkOriginalStaffResults(person){
    const notes=mutationNotes.get(person);if(!notes||employee()!==person||!owner())return;
    const kinds={'/people':'person','/settings':'settings','/permissions':'permission_policy','/corrections':'correction'};
    for(const note of notes.values()){
      if(!kinds[note.path])continue;let receipt;try{receipt=await call('/requests/'+encodeURIComponent(note.id),undefined,'GET');}catch(error){if(error.status===404){note.status='check';continue;}throw error;}
      if(employee()!==person||!owner())throw viewChanged();if(receipt.requestId!==note.id||receipt.recorded!==true||receipt.kind!==kinds[note.path])throw Error('The original staff result does not match this request. Keep its details for owner review.');note.status='saved';note.receipt={recordedAt:receipt.recordedAt,targetId:receipt.targetId};
    }
  }
  function offerPrivateRecovery(){
    const person=employee(),saved=suspendedStaff.get(person),notes=mutationNotes.get(person);if(!owner()||!saved&&!notes?.size)return;
    const section=panel('Your earlier staff work is kept',notes?.size?'Check the saved people or time record before repeating an earlier change. PINs were cleared.':'Your unfinished non-PIN details are kept in this window. Check them before saving.');section.id='staff-private-recovery';
    if(notes?.size){for(const note of notes.values())section.append(el('p','Original request '+note.id+' — '+(note.status==='saved'?'saved result received':note.status==='not_saved'?'not saved':'check saved records'),'staff-help'));section.append(button('Review saved employee records',()=>run(async()=>{await checkOriginalStaffResults(person);await showAdmin();if(!owner()||employee()!==person)return;const notes=[...(mutationNotes.get(person)?.values()||[])],known=notes.every(note=>['saved','not_saved'].includes(note.status));if(known){mutationNotes.delete(person);const draft=suspendedStaff.get(person);if(draft?.uncertain){if(notes.every(note=>note.status==='saved'))suspendedStaff.delete(person);else if(notes.every(note=>note.status==='not_saved'))draft.uncertain=false;}}body.querySelector('#staff-private-recovery')?.remove();offerPrivateRecovery();notice(notes.every(note=>note.status==='saved')?'The original request was recorded. Current employee or time details may have changed later; review current setup separately.':'The original request could not be confirmed. Its non-PIN details are kept; no PIN save was repeated.');}),'staff-button staff-primary'));}
    else if(saved&&!saved.uncertain)section.append(button('Continue staff details',()=>{if(!owner()||employee()!==person)return;suspendedStaff.delete(person);begin(saved.view);admin=saved.admin;body.append(saved.nodes);dirty=saved.dirty;pendingMutation=null;lock(false);notice('Your non-PIN details are back. Re-enter any PIN deliberately and check the latest saved record before saving.');},'staff-button staff-primary'));
    if(saved?.uncertain)section.append(button('Review original typing',()=>showOriginalStaffTyping(saved)));
    section.append(button('Discard this typing',()=>{suspendedStaff.delete(person);if(!mutationNotes.get(person)?.size)section.remove();notice('Only this window’s unsaved non-PIN typing was discarded. Saved records and original request evidence stay kept.');}));body.prepend(section);
  }
  function showOriginalStaffTyping(saved){
    if(!owner())return;begin('admin');body.append(panel('Original non-PIN details','These details are kept for review. No PIN is retained and this screen never resubmits the original request. Check the saved employee or time record before making a new change.'));
    const list=el('dl');for(const input of saved.nodes.querySelectorAll('input,select,textarea')){if(input.type==='password')continue;const label=input.closest('label')?.firstChild?.textContent||input.id;list.append(el('dt',label),el('dd',input.type==='checkbox'?(input.checked?'Yes':'No'):input.value||'Blank'));}body.append(list,button('Back to saved employee records',()=>run(showAdmin),'staff-button staff-primary'));
  }
  function scheduleOwner(){clearTimeout(ownerTimer);const until=getContext()?.state?.manager?.expiresAt;if(dialog.open&&owner()&&Number.isFinite(until))ownerTimer=setTimeout(()=>{if(!dialog.open)return;if(owner())scheduleOwner();else ownerExpired();},Math.max(1,until-Date.now()+5));}
  function schedule(){scheduleOwner();clearTimeout(staffTimer);const staffUntil=state?.current?.expiresAt;if(Number.isFinite(staffUntil))staffTimer=setTimeout(()=>{stopBreakTimer();load().then(async()=>{if(!state?.current){ownerExpired();if(dialog.open&&view==='clock'){generation++;body.replaceChildren(el('p','Staff sign-in ended. Choose your name and enter your PIN again. Your recorded shift is still running until you clock out.','staff-status'),button('Sign in again',()=>run(async()=>{await load();showSignIn();}),'staff-button staff-primary'));}if(typeof refreshContext==='function')await refreshContext();}}).catch(()=>{notice('The sign-in check could not finish. Refresh the counter before continuing.');});},Math.max(0,staffUntil-Date.now()));}
  async function load(){if(!local())return;const protect=isPrivate(),epoch=privacyGeneration,key=identity();state=await call('/state',undefined,'GET');clockSample={asOf:state.asOf,receivedAt:performance.now()};if(!state.current?.shift?.onBreak)stopBreakTimer();schedule();publish();if(protect)assertPrivate(epoch,key);return state;}
  function begin(next){viewIdentity=identity();viewEmployee=employee();generation++;clearDraft();stopBreakTimer();view=next;dialog.dataset.ownerSettings=String(['admin','report','correction'].includes(next));clearError();body.replaceChildren();title.textContent=['admin','report','correction'].includes(next)?'Staff setup & time records':'Time clock';titleWrap.querySelector('.staff-intro').textContent=next==='clock'?'Your status is shown below. Press the button for what you are doing next.':['admin','report','correction'].includes(next)?'Manage employee PINs, permissions and time records.':'Use your own name and PIN to open your time clock.';return generation;}
  function localOnly(){begin('preview');body.append(el('p','Staff sign-in and time records are available in the installed Windows app. This hosted preview does not read or save employee records.','staff-status'));}
  async function changed(message){await load();if(typeof refreshContext==='function')await refreshContext();if(dialog.open){if(state.current)await showClock();else showSignIn();}notice(state?.maintenanceRequired?'Counter paused. Open Store setup for an owner capacity review.':message);}
  function showSignIn(){
    begin('sign-in');if(!local()){localOnly();return;}
    const box=panel('Open your time clock','Opening the clock does not start or end your shift.');
    if(!state?.people?.length){box.append(el('p','The owner needs to add your name before you can use the time clock.','staff-help'));if(owner())box.append(button('Add staff names',()=>run(showAdmin),'staff-button staff-primary'));else if(typeof onSetup==='function')box.append(button('Set up staff names',()=>{clearPrivate();dialog.close();onSetup();},'staff-button staff-primary'));body.append(box);return;}
    const form=el('form',undefined,'staff-form'),people=state.people,person=field('1. Choose your name','person',{required:true,options:[['','Choose your name'],...people.map(p=>[p.id,p.name])]}),pin=field('2. Enter your PIN','pin',{type:'password',required:true,max:128}),submit=el('button','Open my time clock','staff-button staff-primary');
    form.noValidate=true;pin.input.inputMode='numeric';pin.input.autocomplete='current-password';submit.type='submit';submit.id='staff-sign-in';
    if(people.length<=12){
      person.wrap.hidden=true;person.input.required=false;const names=el('fieldset',undefined,'staff-name-picker');names.append(el('legend','1. Choose your name'));
      for(const p of people){const choice=el('label',undefined,'staff-name-choice'),radio=el('input');radio.type='radio';radio.name='staff-name';radio.value=p.id;radio.checked=people.length===1;choice.append(radio,icon('customers',24),el('span',p.name));radio.addEventListener('change',()=>{person.input.value=p.id;pin.input.removeAttribute('aria-invalid');pin.input.focus();});names.append(choice);}form.append(names);
    }
    if(people.length===1)person.input.value=people[0].id;
    person.input.addEventListener('change',()=>{pin.input.removeAttribute('aria-invalid');pin.input.focus();});
    form.append(person.wrap,pin.wrap,submit);form.addEventListener('submit',event=>{event.preventDefault();if(!person.input.value){error(new Error('Choose your name first.'));(person.wrap.hidden?body.querySelector('input[type=radio]'):person.input)?.focus();return;}if(!form.reportValidity())return;run(async()=>{const staffId=person.input.value;try{try{await beforeEmployeeChange();}catch{}state=await call('/sign-in',{staffId,pin:pin.input.value});pendingClock=null;await changed('Time clock opened. Check your status below.');}finally{pin.input.value='';}});});
    box.append(form);body.append(box);if(people.length===1)requestAnimationFrame(()=>{if(dialog.open&&view==='sign-in')pin.input.focus();});if(owner())body.append(employeeTools());
  }
  async function recordClock(action,label){
    const staffId=state?.current?.id,shiftId=state?.current?.shift?.id||null;
    if(!staffId)throw Error('Open your time clock with your name and PIN first.');
    if(!pendingClock||pendingClock.staffId!==staffId||pendingClock.shiftId!==shiftId||pendingClock.action!==action)pendingClock={staffId,shiftId,action,requestId:requestId()};
    try{await call('/clock',{requestId:pendingClock.requestId,action,expectedStaffId:pendingClock.staffId,expectedShiftId:pendingClock.shiftId});pendingClock=null;await changed(label);}
    catch(e){if(['STAFF_CLOCK_CHANGED','STAFF_CLOCK_CONTEXT_REQUIRED','STAFF_SIGN_IN_CHANGED'].includes(e?.code)){pendingClock=null;await changed('Check the name and clock status before continuing.');throw e;}try{await changed('Check your status above before trying again.');const current=state?.current,shift=current?.shift,confirmed=current?.id===staffId&&(action==='in'?!!shift:action==='out'?!shift:shift?.id===shiftId&&(action==='break_start'?shift.onBreak:!shift.onBreak));if(confirmed){pendingClock=null;notice('Your current clock status was checked after the connection reply was interrupted.');return;}}catch{}throw new Error('We could not confirm that button press. '+(e?.message||'Check the local connection.')+' Check the status before trying again.');}
  }
  async function showClock(){
    if(!state?.current){showSignIn();return;}
    if(state.maintenanceRequired){showMaintenance();return;}
    const token=begin('clock'),current=state.current,personId=current.id,onBreak=current.shift?.onBreak===true,section=panel(current.name),status=current.shift?(onBreak?'You are on a break':'You are clocked in'):'You are clocked out',badge=el('p',undefined,'staff-clock-status');
    badge.id='staff-clock-status';badge.setAttribute('role','status');badge.append(icon(current.shift?'clock':'check',34),el('span',status));section.append(badge);
    if(onBreak){
      const timer=el('p',undefined,'staff-break-elapsed'),duration=el('strong');timer.id='staff-break-elapsed';timer.setAttribute('role','timer');timer.setAttribute('aria-live','off');timer.append(el('span','On break for'),duration);section.append(timer);
      const update=(initial=false)=>{if(!dialog.open||document.hidden||view!=='clock'||!initial&&!timer.isConnected||state?.current?.id!==personId||state.current?.shift?.id!==current.shift.id||!state.current.shift.onBreak){stopBreakTimer();return;}const elapsed=breakElapsedMs(state.current.shift,clockSample?.asOf,performance.now()-(clockSample?.receivedAt??performance.now()));duration.textContent=elapsed===null?'Reopen time clock to check':formatBreakDuration(elapsed);};
      update(true);if(!document.hidden)breakTimer=setInterval(update,1000);
    }
    if(current.shift)section.append(el('p','Clocked in '+when(current.shift.startedAt,state.timeZone)+' · '+hours(current.shift.workedMs)+' worked','staff-help'));
    else section.append(el('p','Press Clock in when you start working.','staff-help'));
    const actions=el('div',undefined,'staff-actions staff-clock-actions'),clockAction=(label,action,message,primary=false)=>{const b=button(label,()=>run(()=>recordClock(action,message)),'staff-button'+(primary?' staff-primary':''));b.id='staff-clock-'+action;return b;};
    if(!current.shift)actions.append(clockAction('Clock in','in','You are clocked in. You can return to the counter.',true));
    else if(onBreak)actions.append(clockAction('End break','break_end','Your break has ended. You are clocked in.',true),clockAction('Clock out','out','You are clocked out. Your shift is saved.'));
    else actions.append(clockAction('Clock out','out','You are clocked out. Your shift is saved.',true),clockAction('Start break','break_start','Your break has started. End your break when you return.'));
    section.append(actions);if(current.shift)section.append(el('p','Clock out ends your shift and any running break.','staff-help'));
    const navigation=el('div',undefined,'staff-actions');navigation.append(button('Back to counter',()=>{clearPrivate();dialog.close();}),button('Switch employee',()=>run(async()=>{pendingClock=null;try{await beforeEmployeeChange();}catch{}await call('/sign-out',{});await changed('Choose the next person. Changing person does not clock anyone out.');})));section.append(navigation,el('p','Changing person or closing this window does not clock you out.','staff-help'));body.append(section);
    const history=el('details',undefined,'staff-time-history'),summary=el('summary','Your time records');history.append(summary);let loaded=false;history.addEventListener('toggle',()=>{if(!history.open||loaded||busy)return;run(async()=>{const time=await call('/time',undefined,'GET');if(token!==generation||!dialog.open||state?.current?.id!==personId||time.person?.id!==personId)return;const list=panel('Your recent time','Recorded time only; this is not a pay calculation.');for(const shift of time.shifts||[]){const row=el('article',undefined,'staff-time-row');row.append(el('strong',when(shift.startedAt,state.timeZone)),el('span',shift.endedAt===null?'Still running':'Out '+when(shift.endedAt,state.timeZone)),el('span',hours(shift.workedMs)+' worked · '+hours(shift.breakMs)+' recorded breaks'));if(shift.corrections?.length)row.append(el('small','Owner-corrected record; original history retained.'));list.append(row);}if(!time.shifts?.length)list.append(el('p','No time records yet.','staff-help'));history.append(list);loaded=true;});});body.append(history);if(owner())body.append(employeeTools());
  }
  async function showAdmin(){
    const token=begin('admin');
    if(!owner())return ownerExpired();
    const result=await call('/admin',undefined,'GET');
    if(token!==generation||!dialog.open||!owner())return;
    admin=result;
    if(admin.capacity?.maintenanceRequired)return showMaintenance();
    ensureStaffPolicyStyles();
    const policy=admin.settings.permissionPolicy;
    const settings=panel('Sign-in and automatic lock','Employees choose their name and enter their PIN to use the counter. Clocking in and out is separate.');
    const form=el('form',undefined,'staff-form');
    const enabled=check('Require employee sign-in','enabled',admin.settings.enabled);
    const delay=field('Lock after this many idle minutes (0 keeps it off)','idle',{type:'number',value:String(admin.settings.autoLockMinutes),required:true});
    const save=el('button','Save staff settings','staff-button staff-primary');
    delay.input.min='0';delay.input.max='480';delay.input.step='1';save.type='submit';
    if(policy){
      enabled.input.disabled=true;
      enabled.wrap.lastElementChild.append(el('small','Job permissions require employee sign-in.'));
    }
    form.append(enabled.wrap,delay.wrap,el('p','An automatic lock secures the counter and keeps the employee’s shift running.','staff-help'),save);
    form.addEventListener('submit',event=>{
      event.preventDefault();if(!form.reportValidity())return;
      run(async()=>{
        if(!owner())return ownerExpired();
        await call('/settings',{requestId:requestId(),expectedRevision:admin.settings.revision,enabled:enabled.input.checked,autoLockMinutes:Number(delay.input.value)});
        await load();await refreshContext?.({invalidateQuotes:false});await showAdmin();notice('Sign-in settings saved.');
      });
    });
    settings.append(form);
    const people=panel('People',policy?'Choose Edit to change someone’s PIN, job or allowed tasks.':'Add each person who will use the counter and give them their own PIN.');
    const tools=el('div',undefined,'staff-actions');
    tools.append(button('Add a person',()=>personEditor(),'staff-button staff-primary'),button('Time records & export',()=>run(()=>showReport())));
    people.append(tools);
    for(const person of admin.people){
      const row=el('article',undefined,'staff-person-row');
      const edit=button('Edit',()=>personEditor(person));
      edit.setAttribute('aria-label','Edit '+person.name);
      row.append(el('strong',person.name),staffPermissionBadge(person,policy),edit);
      people.append(row);
    }
    for(const control of people.querySelectorAll('button'))control.dataset.staffLeaves='true';
    body.append(people,permissionPolicyPanel(),settings);
    if(admin.openShifts?.length){
      const open=panel('Shifts still running','Review and correct forgotten clock-outs here.');
      for(const shift of admin.openShifts){
        const row=el('article',undefined,'staff-time-row');
        const edit=button('Review / correct',()=>correctionEditor(shift));
        edit.dataset.staffLeaves='true';
        row.append(el('strong',shift.staffName),el('span',when(shift.startedAt,state.timeZone)),edit);
        open.append(row);
      }
      body.append(open);
    }
    body.append(button('Back to time clock',()=>run(async()=>{await load();if(state.current)await showClock();else showSignIn();})));
    offerPrivateRecovery();
  }
  async function returnToEmployeeSignIn(){
    // The server confirmed an access change that intentionally ends this employee’s session.
    clearPrivate();
    view='closed';
    dialog.close();
    await load();
    await refreshContext?.({invalidateQuotes:false});
  }
  function permissionPolicyPanel(){
    const policy=admin.settings.permissionPolicy;
    const section=panel('Employee permissions',policy?'Choose a job for each person, then adjust individual tasks as needed.':'Enable job permissions when you’re ready to give each person their own access. Review the job defaults first.');
    section.classList.add('staff-access-policy');
    section.append(staffPermissionOverview(policy),staffPermissionGuide());
    if(!admin.settings.enabled){
      section.append(el('p','First turn on employee sign-in below and save it. Then return here to enable job permissions.','staff-help'));
      return section;
    }
    const review=el('details',undefined,'staff-access-disclosure');
    review.append(el('summary',policy?'Approval limits':'Set up job permissions'));
    const form=el('div',undefined,'staff-access-limits');
    const amounts=el('div',undefined,'staff-access-amounts');
    const refund=field('Refund amount limit ($)','staff-refund-limit',{value:((policy?.refundApprovalAboveCents||0)/100).toFixed(2),required:true});
    const discount=field('Discount savings limit ($)','staff-discount-limit',{value:((policy?.discountApprovalAboveCents||0)/100).toFixed(2),required:true});
    refund.input.inputMode=discount.input.inputMode='decimal';
    amounts.append(refund.wrap,discount.wrap);
    const confirm=check(policy?'I reviewed these approval limits.':'I reviewed the job defaults and approval limits.','staff-policy-confirm');
    const save=button(policy?'Save approval limits':'Enable employee permissions',()=>run(async()=>{
      if(!owner())return ownerExpired();
      const cents=input=>{
        if(!/^\d{1,7}(?:\.\d{1,2})?$/.test(input.value.trim())||Number(input.value)>1000000)throw Error('Enter a dollar amount from $0.00 to $1,000,000.00.');
        return Math.round(Number(input.value)*100);
      };
      if(!confirm.input.checked)throw Error('Check the box to confirm you reviewed the permissions.');
      const refundApprovalAboveCents=cents(refund.input),discountApprovalAboveCents=cents(discount.input);
      if(policy?.refundApprovalAboveCents===refundApprovalAboveCents&&policy?.discountApprovalAboveCents===discountApprovalAboveCents){
        notice('These approval limits are already saved.');return;
      }
      const endsCurrentSignIn=!!employee();
      await call('/permissions',{requestId:requestId(),expectedRevision:admin.settings.revision,enabled:true,confirmed:true,refundApprovalAboveCents,discountApprovalAboveCents});
      if(endsCurrentSignIn)return returnToEmployeeSignIn();
      await load();await refreshContext?.({invalidateQuotes:false});await showAdmin();notice('Permissions saved. Sign in again with your employee PIN. Unfinished sales stay saved.');
    }),'staff-button staff-primary');
    save.id='staff-policy-save';
    form.append(el('p','Above each limit, a different employee with approval access enters their own PIN. At $0.00 every refund or discount above zero needs approval.','staff-help'),amounts);
    if(!admin.people.some(person=>person.active&&staffPermissions(person,true).includes('approve_actions'))){
      form.append(el('p',policy?'No active employee can approve these actions. Edit a person and give them approval access.':'Your current team has no job with approval access. After enabling, edit an employee and choose Shift lead or give them approval access.','staff-access-caution'));
    }
    form.append(el('p','Saving new limits signs employees out once. Unfinished sales stay saved.','staff-help'),confirm.wrap,save);
    review.append(form);
    section.append(review);
    return section;
  }
  async function showGuidedReady(){
    begin('admin');if(!owner())return ownerExpired();
    title.textContent='Employee PINs saved';titleWrap.querySelector('.staff-intro').textContent='Next, sign in with your employee PIN. Then we’ll open Prices & tax.';
    const section=panel('Your employees are saved','There is no need to add them again. Continue to choose your name and enter your employee PIN.');
    const names=el('ul');for(const person of state?.people||[])names.append(el('li',person.name));section.append(names);
    const next=button('Continue to sign in',()=>run(finishGuidedSetup),'staff-button staff-primary');next.id='staff-setup-continue';section.append(next,el('p','Employee sign-in is required. Your owner PIN stays separate and protects settings. Signing in does not clock you in or start a sale.','staff-help'));body.append(section);
  }
  async function finishGuidedSetup(){
    if(!guidedSetup||!dialog.open)return;if(!owner())return ownerExpired();const token=generation;
    try{
      const snapshot=await call('/admin',undefined,'GET');if(!guidedSetup||!dialog.open||token!==generation)return;if(!owner())return ownerExpired();
      if(!snapshot.people?.some(person=>person.active))throw Error('Add an active employee before continuing.');
      if(!snapshot.settings.enabled){
        const lease=privateState()?.manager?.leaseId;
        await call('/settings',{requestId:requestId(),expectedRevision:snapshot.settings.revision,enabled:true,autoLockMinutes:snapshot.settings.autoLockMinutes});
        // Enabling the very first staff sign-in intentionally changes the gate.
        // Hide the bootstrap form before observing that one expected transition.
        clearInputs();body.replaceChildren(el('p','Employee PINs are saved. Continue by signing in with your own name.','staff-status'));view='setup-transition';dialog.dataset.ownerSettings='false';
        await load();if(typeof refreshContext==='function')await refreshContext({invalidateQuotes:false});
        const current=getContext()?.state,m=current?.manager;if(!guidedSetup||!dialog.open||token!==generation)return;
        if(m?.leaseId!==lease||!m?.unlocked||Number.isFinite(m.expiresAt)&&m.expiresAt<=Date.now()||current?.staff?.current)throw viewChanged();
        if(!state?.enabled||!state.people?.length)throw Error('Employee sign-in could not be confirmed. Reopen the setup guide to check it.');dialog.close();return;
      }
      await load();if(typeof refreshContext==='function')await refreshContext({invalidateQuotes:false});
      if(!guidedSetup||!dialog.open||token!==generation)return;if(!owner())return ownerExpired();
      if(!state?.enabled||!state.people?.length)throw Error('Employee sign-in could not be confirmed. Choose Continue to sign in to check again.');
      dialog.close();
    }catch(error){if(error.status===401||error.status===403){try{await refreshContext?.({invalidateQuotes:false});}catch{}ownerExpired();}throw error;}
  }
  function personEditor(person={}){
    begin('admin');if(!owner())return ownerExpired();
    const guided=guidedSetup&&!person.id,policy=admin?.settings?.permissionPolicy;
    const section=panel(person.id?'Edit '+person.name:guided?'Add your employee PIN':'Add a person');
    const form=el('form',undefined,'staff-form');
    const name=field(guided?'Your name':'Name shown to staff','name',{value:person.name||'',required:true,max:80});
    const role=field('Job','role',{value:person.role||'counter',options:policy?Object.entries(STAFF_ROLE_LABELS):[['counter','Counter staff'],['supervisor','Supervisor']]});
    const active=check('This person can sign in','active',person.active!==false);
    const pin=field(person.id?'New PIN (leave blank to keep current PIN)':'Employee PIN (at least six digits)','new-pin',{type:'password',required:!person.id,max:128});
    const save=el('button',guided?'Save employee & continue':'Save person','staff-button staff-primary');
    pin.input.inputMode='numeric';pin.input.autocomplete='new-password';save.id='staff-person-save';save.type='button';
    const choices=policy&&!guided?staffPermissionEditor({person,role:role.input,policy,check,button}):null;
    if(guided){
      title.textContent='Who will use this register?';
      titleWrap.querySelector('.staff-intro').textContent='Add yourself first. You can add more employees later in Settings.';
      form.append(name.wrap,pin.wrap,el('p','Choose a personal PIN for signing in. Keep using the separate owner PIN for store settings. After saving, sign in to continue to Prices & tax.','staff-help'),save);
    }else{
      form.classList.add('staff-access-person-form');
      const identityFields=el('div',undefined,'staff-access-amounts');
      const roleField=el('div',undefined,'staff-access-role-field');
      roleField.append(role.wrap);
      if(choices){
        const hint=el('small','Changing the job loads its default tasks.');
        hint.id='staff-job-hint';
        role.input.setAttribute('aria-describedby',hint.id);
        roleField.append(hint);
      }
      identityFields.append(name.wrap,roleField);
      form.append(identityFields);
      if(choices)form.append(choices.panel);
      else form.append(el('p','Counter staff handle everyday work. Supervisors can do more. Enable job permissions in Staff setup to choose individual tasks.','staff-help'));
      form.append(pin.wrap,active.wrap,el('p','If you change access or a PIN, this person signs in again. Their unfinished sales stay saved.','staff-help'));
      const actions=el('div',undefined,'staff-actions staff-access-person-actions');
      actions.append(save,button('Back to staff setup',()=>run(showAdmin)));
      form.append(actions);
    }
    form.addEventListener('submit',event=>event.preventDefault());
    save.addEventListener('click',event=>{
      event.preventDefault();if(!form.reportValidity())return;
      run(async()=>{
        if(!owner())return ownerExpired();
        try{
          const permissions=choices?.values();
          const original=staffPermissions(person,policy);
          const accessChanged=permissions&&(!person.id||person.role!==role.input.value||permissions.length!==original.length||permissions.some(key=>!original.includes(key)));
          const endsCurrentSignIn=person.id===employee()&&(accessChanged||person.role!==role.input.value||person.active!==active.input.checked||!!pin.input.value);
          await call('/people',{requestId:requestId(),...(person.id?{id:person.id}:{}),name:name.input.value.trim(),role:role.input.value,active:active.input.checked,...(accessChanged?{permissions}:{}),...(pin.input.value?{pin:pin.input.value}:{})});
          pin.input.value='';
          if(endsCurrentSignIn)return returnToEmployeeSignIn();
          await load();await refreshContext?.({invalidateQuotes:false});
          if(guided){await showGuidedReady();await finishGuidedSetup();}else{await showAdmin();notice('Person saved.');}
        }finally{pin.input.value='';}
      });
    });
    section.append(form);body.append(section);
  }
  const day=timestamp=>new Date(timestamp).toISOString().slice(0,10);
  async function showReport(from=day(Date.now()-6*86400000),to=day(Date.now())){const token=begin('report');if(!owner())return ownerExpired();const report=await call('/report?from='+encodeURIComponent(from)+'&to='+encodeURIComponent(to),undefined,'GET');if(token!==generation||!dialog.open||!owner())return;const section=panel('Time records','Includes whole shifts STARTING on these dates in '+report.timeZone+'. Overnight shifts belong to their start date. This is a time log, not payroll.'),form=el('form',undefined,'staff-filter'),first=field('Shift start date: from','from',{type:'date',value:from,required:true}),last=field('Through','through',{type:'date',value:to,required:true}),find=el('button','Show time records','staff-button');find.type='submit';form.append(first.wrap,last.wrap,find);form.addEventListener('submit',event=>{event.preventDefault();if(form.reportValidity())run(()=>showReport(first.input.value,last.input.value));});section.append(form,el('p',hours(report.totals.workedMs)+' worked · '+hours(report.totals.breakMs)+' recorded breaks','staff-clock-status'));const actions=el('div',undefined,'staff-actions');actions.append(button('Export these time records',()=>run(async()=>{const token=generation;if(!owner())return ownerExpired();const value=await call('/export?from='+encodeURIComponent(from)+'&to='+encodeURIComponent(to),undefined,'GET');if(token!==generation||!owner()||!dialog.open)return;const url=URL.createObjectURL(new Blob([value.csvText],{type:'text/csv;charset=utf-8'})),link=el('a');link.href=url;link.download=value.filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notice('Time CSV downloaded. Review it before using it for payroll.');})),...(state?.maintenanceRequired?[]:[button('Add a missed shift',()=>correctionEditor())]));section.append(actions);for(const shift of report.shifts){const row=el('article',undefined,'staff-time-row');row.append(el('strong',shift.staffName),el('span',when(shift.startedAt,report.timeZone)+' → '+when(shift.endedAt,report.timeZone)),el('span',hours(shift.workedMs)+' worked'+(shift.reviewNeeded?' · over 24 hours: review needed':'')),...(state?.maintenanceRequired?[]:[button('Review / correct',()=>correctionEditor(shift))]));section.append(row);}body.append(section,button('Back to staff setup',()=>run(showAdmin)));}
  function localInput(timestamp){if(!Number.isFinite(timestamp))return '';const date=new Date(timestamp);return new Date(timestamp-date.getTimezoneOffset()*60000).toISOString().slice(0,16);}
  function localTimestamp(input){const date=new Date(input.value),stamp=date.getTime();if(!Number.isFinite(stamp)||localInput(stamp)!==input.value)throw Error('Choose a real local date and time; a clock-change gap is not a valid time.');return stamp;}
  function correctionEditor(shift={}){begin('correction');if(!owner())return ownerExpired();const zone=Intl.DateTimeFormat().resolvedOptions().timeZone,section=panel(shift.id?'Correct a time record':'Record a missed shift','Enter actual times and explain the change. Original times and every correction are kept. Times entered below use this PC’s zone: '+zone+'.'),form=el('form',undefined,'staff-form'),person=field('Person','correct-person',{value:shift.staffId||'',required:true,options:[['','Choose a person'],...(admin?.people||[]).map(p=>[p.id,p.name])]}),start=field('Clock in','correct-start',{type:'datetime-local',value:localInput(shift.startedAt),required:true}),end=field('Clock out (leave blank only if still working)','correct-end',{type:'datetime-local',value:localInput(shift.endedAt)}),reason=field('Why is this correction needed?','correct-reason',{required:true,max:500}),confirm=check('I checked these local times and the PC time zone.','correct-confirm'),save=el('button','Save owner correction','staff-button staff-primary');person.input.disabled=!!shift.id;save.type='submit';form.append(person.wrap,start.wrap,end.wrap);const breaks=panel('Recorded breaks');let entries=[];const addBreak=(pause={})=>{const row=el('div',undefined,'staff-break-fields'),first=field('Break start','break-start-'+entries.length,{type:'datetime-local',value:localInput(pause.startedAt),required:true}),last=field('Break end (blank if running)','break-end-'+entries.length,{type:'datetime-local',value:localInput(pause.endedAt)}),entry={id:pause.id,first:first.input,last:last.input,row};row.append(first.wrap,last.wrap,button('Remove break',()=>{entries=entries.filter(v=>v!==entry);row.remove();}));entries.push(entry);breaks.append(row);};for(const pause of shift.breaks||[])addBreak(pause);breaks.append(button('Add a break',()=>addBreak()));form.append(breaks,reason.wrap,confirm.wrap,save);if(shift.corrections?.length){const history=el('details');history.append(el('summary','Previous owner corrections'));for(const item of shift.corrections)history.append(el('p',when(item.at,state.timeZone)+' · '+item.reason));section.append(history);}form.addEventListener('submit',event=>{event.preventDefault();if(!form.reportValidity())return;run(async()=>{if(!owner())return ownerExpired();if(!confirm.input.checked)throw Error('Check the times and PC time zone before saving.');await call('/corrections',{requestId:requestId(),staffId:person.input.value,...(shift.id?{shiftId:shift.id,expectedRevision:shift.revision}:{}),startedAt:localTimestamp(start.input),endedAt:end.input.value?localTimestamp(end.input):null,breaks:entries.map(e=>({...e.id?{id:e.id}:{},startedAt:localTimestamp(e.first),endedAt:e.last.value?localTimestamp(e.last):null})),reason:reason.input.value.trim()});await showReport();notice('Owner correction saved; original history retained.');});});section.append(form,button('Back to time records',()=>run(()=>showReport())));body.append(section);}
  async function refresh(){if(!local())return null;await load();if(dialog.open&&!busy){if(['admin','report','correction'].includes(view)){if(!owner())ownerExpired();}else if(state.current)await showClock();else showSignIn();}return state;}
  async function open(){if(!dialog.open)finishClosedView();if(busy)return;if(dialog.open){if(isPrivate())maskPrivate();clearPrivate();}if(!dialog.open)dialog.showModal();title.focus();notice('');if(!local())return localOnly();await run(async()=>{await load();if(state.current)await showClock();else showSignIn();});}
  async function openManager({setupGuide=false}={}){if(!dialog.open)finishClosedView();if(busy)return;view='owner-opening';viewIdentity=identity();viewEmployee=employee();clearInterval(privacyTimer);privacyTimer=setInterval(()=>{if(dialog.open&&isPrivate()&&(!owner()||viewIdentity!==identity()))maskPrivate();},500);guidedSetup=setupGuide===true&&dialog.dataset.setupGuideTask==='true'&&!!document.querySelector('#setup-guide-dialog[open]');if(!dialog.open)dialog.showModal();title.focus();notice('');if(!local())return localOnly();if(!owner()){maskPrivate();return;}await run(async()=>{await load();if(guidedSetup){if(!owner())return ownerExpired();if(state.people?.length)await showGuidedReady();else personEditor();}else await showAdmin();});}
  dialog.addEventListener('click',event=>{const target=event.target.closest('button');if(!target||!dialog.contains(target)||leavePanel.contains(target)||busy)return;const text=target.textContent.trim();if(dirty&&(target===close||target.dataset.staffLeaves==='true'||/^Back to /.test(text))){event.preventDefault();event.stopImmediatePropagation();leave(()=>{if(target.isConnected)target.click();});}else if(view==='correction'&&/^(Add a break|Remove break)$/.test(text)){dirty=true;lastEdited=target;}},true);
  for(const name of ['input','change'])body.addEventListener(name,event=>{if(!busy&&owner()&&['admin','correction'].includes(view)&&event.target.matches('input,select,textarea')){dirty=true;lastEdited=event.target;}});
  dialog.addEventListener('cancel',event=>{if(busy){event.preventDefault();return;}if(dirty){event.preventDefault();leave(()=>{clearPrivate();dialog.close();});}else clearPrivate();});dialog.addEventListener('close',finishClosedView);
  for(const event of ['shipsimple:manager','shipsimple:state'])document.addEventListener(event,()=>{
    updateCapacityNotice(getContext()?.state?.staff);
    staffAccess=null;if(!dialog.open)return;if(isPrivate()&&(!owner()||viewIdentity!==identity())){maskPrivate();return;}
    const currentId=getContext()?.state?.staff?.current?.id||null;
    if(!busy&&['clock','sign-in'].includes(view)&&currentId!==(state?.current?.id||null)){const token=generation;run(async()=>{await load();if(!dialog.open||token!==generation)return;if(state.current)await showClock();else showSignIn();});}
  });
  document.addEventListener('shipsimple:staff',event=>{staffAccess=event.detail||null;if(dialog.open&&isPrivate()&&(!owner()||viewIdentity!==identity()))maskPrivate();});
  document.addEventListener('shipsimple:owner-activity',()=>{const current=getContext()?.state?.staff?.current;if(current?.id===state?.current?.id&&Number.isFinite(current?.expiresAt)&&current.expiresAt>state.current.expiresAt)state.current.expiresAt=current.expiresAt;if(dialog.open&&owner())schedule();});document.addEventListener('shipsimple:staff-activity',event=>{const detail=event.detail;if(!state?.current||state.current.id!==detail?.staffId||!Number.isSafeInteger(detail?.expiresAt)||detail.expiresAt<=state.current.expiresAt)return;state.current.expiresAt=detail.expiresAt;schedule();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopBreakTimer();else if(dialog.open&&view==='clock'&&!busy)run(async()=>{await load();if(state.current)await showClock();else showSignIn();});});
  document.addEventListener('shipsimple:shared-update',event=>{const domains=event.detail?.domains||[];if(dialog.open&&view==='clock'&&!busy&&domains.some(value=>value==='all'||value==='staff'))run(async()=>{await load();if(state.current)await showClock();else showSignIn();});});
  window.addEventListener('pagehide',stopBreakTimer,{once:true});
  return {open,openManager,refresh};
}
