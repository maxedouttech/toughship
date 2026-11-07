import {initStaffClockHeader} from './staff-clock-header.mjs';
import {reflectStaffPolicy} from './staff-policy-ui.mjs';
import {icon} from './counter-icons.mjs';
import {isPublicOwnerRecoveryDialog} from './owner-security-ui.mjs';
const el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(css)n.className=css;return n;};

/** A view of server staff access. No PIN, identity or paid state is kept in browser storage. */
export function initStaffEntry({api,getContext,refreshContext,onSetup,onFirstSetup,onStoreSetup,beforeEmployeeChange=async()=>{},announce=()=>{}}={}){
 const css=el('link');css.rel='stylesheet';css.href=new URL('./staff-entry.css',import.meta.url).href;document.head.append(css);
 const identity=el('section',undefined,'sg-identity');identity.setAttribute('aria-label','Signed-in employee');
 const who=el('div',undefined,'sg-who'),name=el('strong','Not signed in');name.id='staff-current-name';
 const personLabel=el('div',undefined,'sg-person-label'),avatar=el('span',undefined,'sg-avatar');
 avatar.append(icon('customers',19));personLabel.append(name);who.append(avatar,personLabel);
 const actions=el('div',undefined,'sg-actions');
 initStaffClockHeader({parent:personLabel,actions,api,getContext,refreshContext,announce});
 const switcher=el('button','Switch employee','sg-top-button'),lock=el('button',undefined,'sg-top-button');
 switcher.id='staff-switch';lock.id='staff-lock';switcher.type=lock.type='button';
 lock.append(icon('lock',16),el('span','Lock register'));actions.append(switcher,lock);identity.append(who,actions);
 (document.querySelector('.cs-utilities')||document.querySelector('header')||document.body).prepend(identity);
 const dialog=el('dialog',undefined,'sg-entry-dialog');dialog.id='staff-entry-dialog';dialog.setAttribute('aria-labelledby','staff-entry-title');dialog.setAttribute('aria-describedby','staff-entry-copy');
 const picture=el('div',undefined,'sg-entry-picture');picture.append(icon('store',34));picture.setAttribute('aria-hidden','true');
 const title=el('h2','Welcome to ShipSimple');title.id='staff-entry-title';const copy=el('p','Choose your name and enter your PIN to start.','sg-entry-copy');copy.id='staff-entry-copy';
 const station=el('p',undefined,'sg-entry-station'),body=el('div',undefined,'sg-entry-body'),error=el('p',undefined,'sg-entry-error');error.id='staff-entry-error';error.setAttribute('role','alert');error.hidden=true;
 const note=el('p','Your unfinished work stays here. Use Time clock after signing in to start or end your shift.','sg-entry-note');
 const setupBack=el('button','Back to setup guide','sg-entry-owner');setupBack.id='staff-entry-back';setupBack.type='button';setupBack.hidden=true;
 const layout=el('div',undefined,'sg-entry-layout'),welcome=el('aside',undefined,'sg-entry-welcome'),content=el('section',undefined,'sg-entry-content');
 const art=el('div',undefined,'sg-entry-art');art.setAttribute('aria-hidden','true');const counter=el('div',undefined,'sg-art-counter'),parcel=el('div',undefined,'sg-art-parcel'),smallParcel=el('div',undefined,'sg-art-small');counter.append(icon('register',64));parcel.append(icon('parcel',64));smallParcel.append(icon('parcel',39));art.append(counter,parcel,smallParcel,el('span',undefined,'sg-art-ground'));
 welcome.append(picture,station,art);content.append(title,copy,error,body,setupBack,note);layout.append(welcome,content);dialog.append(layout);document.body.append(dialog);
 let busy=false,locking=false,sequence=0,viewKey='',deadline,setupInProgress=false,setupSignIn=false,lockFailed=false,suspendedTask=null,settingsEntry=null,hadEmployee=false;
 const state=()=>getContext()?.state,current=()=>{const p=state()?.staff?.current;return p&&(!Number.isFinite(p.expiresAt)||p.expiresAt>Date.now())?p:null;};
 const established=()=>!!state()&&state().settings?.configured===true;
 const required=()=>!!state()&&(established()||state().staff?.identityRequired===true)&&(!current()||locking||lockFailed);
 const ownerSetup=()=>state()?.manager?.unlocked===true&&Number.isFinite(state()?.manager?.expiresAt)&&state().manager.expiresAt>Date.now();
 const setError=message=>{error.textContent=message||'';error.hidden=!message;};
 function guidedStaffSetup(d){return d.id==='staff-dialog'&&d.dataset.setupGuideTask==='true'&&document.querySelector('#setup-guide-dialog[open]');}
 function allowedSetupDialog(){if(setupSignIn)return false;return [...document.querySelectorAll('dialog[open]')].some(d=>isPublicOwnerRecoveryDialog(d)||['manager-dialog','store-network-dialog','setup-guide-dialog'].includes(d.id)||d.id==='readiness-dialog'&&ownerSetup()||d.id==='staff-dialog'&&setupInProgress||guidedStaffSetup(d));}
 const resumableTasks=new Set(['register-dialog','checkout-dialog','returns-dialog','ms-dialog','ca-dialog','operations-dialog','device-check-dialog','ip-dialog','package-board-dialog']);
 function suspendTask(){
  if(suspendedTask)return;const focused=document.activeElement?.closest('dialog[open]'),top=focused?.id!=='staff-entry-dialog'&&focused||[...document.querySelectorAll('dialog[open]')].filter(d=>d.id!=='staff-entry-dialog').at(-1);
  if(!top||!resumableTasks.has(top.id))return;
  suspendedTask=top.id;document.dispatchEvent(new CustomEvent('shipsimple:suspend-task',{detail:{dialogId:suspendedTask}}));
 }
 function privateDialogClose(){suspendTask();for(const d of document.querySelectorAll('dialog[open]'))if(!isPublicOwnerRecoveryDialog(d)&&!(locking&&['customer-import-dialog','retail-inventory-dialog'].includes(d.id))&&!['staff-entry-dialog','manager-dialog','store-network-dialog','setup-guide-dialog'].includes(d.id)&&!(d.id==='readiness-dialog'&&ownerSetup())&&!(d.id==='staff-dialog'&&setupInProgress)&&!guidedStaffSetup(d)){if(resumableTasks.has(d.id)&&d.id!==suspendedTask)document.dispatchEvent(new CustomEvent('shipsimple:suspend-task',{detail:{dialogId:d.id}}));if(d.open&&d.getAttribute('aria-busy')!=='true')d.close();}}
 function resumeTask(){
  if(!suspendedTask||busy||required()||!current()||setupInProgress||document.body.dataset.hubOffline==='true')return;const dialogId=suspendedTask,permission=dialogId==='ip-dialog'?'inventory_receive':'counter',mayResume=()=>!state()?.staff?.permissionPolicy||state()?.staff?.permissions?.includes(permission);if(!mayResume())return;suspendedTask=null;
  requestAnimationFrame(()=>{if(mayResume()&&!busy&&!required()&&current()&&document.body.dataset.hubOffline!=='true'&&!document.querySelector('dialog[open]'))document.dispatchEvent(new CustomEvent('shipsimple:resume-task',{detail:{dialogId}}));});
 }
 function notify(){document.dispatchEvent(new CustomEvent('shipsimple:staff-entry',{detail:{required:required(),busy,locking}}));}
 function schedule(){clearTimeout(deadline);const until=current()?.expiresAt;if(Number.isFinite(until))deadline=setTimeout(()=>{render();refreshContext({invalidateQuotes:false}).then(render).catch(()=>{lockFailed=true;render();});},Math.min(2147483647,Math.max(1,until-Date.now()+20)));}
 function disabled(value){busy=value;dialog.setAttribute('aria-busy',String(value));for(const n of dialog.querySelectorAll('input,select,button'))n.disabled=value;switcher.disabled=lock.disabled=value||!current();}
 function formView(){
  const s=state(),people=s?.staff?.people||[],enabled=s?.staff?.enabled===true,key=[established(),enabled,people.map(p=>p.id+':'+p.name).join('|'),settingsEntry?.label||''].join(':');
  if(key===viewKey)return;viewKey=key;body.replaceChildren();setError('');
  const setupTools=el('div',undefined,'sg-entry-owner-tools');
  if(established()){
   const resume=el('button','Continue store setup','sg-entry-owner');resume.id='staff-entry-resume-setup';resume.type='button';resume.addEventListener('click',()=>{if(busy)return;setError('');Promise.resolve(onFirstSetup?.()).catch(e=>setError(e?.message||'Setup could not open. Close and reopen ShipSimple to try again.'));});setupTools.append(resume);
   const settings=el('button','Store settings','sg-entry-owner');settings.id='staff-entry-store-settings';settings.type='button';settings.addEventListener('click',()=>{if(busy)return;setError('');setupInProgress=true;dialog.close();Promise.resolve(onStoreSetup?.()).catch(e=>{setupInProgress=false;setError(e?.message||'Store settings could not open.');render();});});setupTools.append(settings);body.append(setupTools);
  }
  if(!established()){
   dialog.dataset.view='first-setup';title.textContent='Let’s set up this register';copy.textContent='Start your store’s first register, or connect this PC to the store you already use.';
   const setup=el('button','Open setup guide','sg-entry-primary');setup.id='staff-entry-first-setup';setup.type='button';setup.addEventListener('click',()=>{if(busy)return;setError('');Promise.resolve(onFirstSetup?.()).catch(e=>setError(e?.message||'The setup guide could not open. Close and reopen ShipSimple to try again.'));});body.append(setup);return;
  }
  if(!enabled||!people.length){
   dialog.dataset.view='setup';
   title.textContent=people.length?'Your employee PINs are saved':'Finish setting up your store';copy.textContent=people.length?'Continue store setup, then sign in with one of the employee PINs you created.':'Add your name and employee PIN in the setup guide, then sign in to continue to prices and tax.';
   const instructions=el('ol',undefined,'sg-entry-steps');for(const text of ['Choose Continue store setup.','Add your name and employee PIN.','Sign in to continue to prices and tax.'])instructions.append(el('li',text));
   const resume=setupTools.querySelector('#staff-entry-resume-setup');if(resume)resume.className='sg-entry-primary';body.append(instructions);return;
  }
  dialog.dataset.view='sign-in';title.textContent=settingsEntry?'Sign in to continue':'Sign in';copy.textContent=settingsEntry?'Choose your name and enter your PIN to open '+settingsEntry.label+'.':'Choose your name and enter your personal PIN.';
  const practice=state()?.practice;if(practice&&/^\d{6}$/.test(practice.pin||''))body.append(el('p','Practice PIN: '+practice.pin+'. This PIN is only for this practice workspace.','sg-entry-note'));
  const form=el('form'),personLabel=el('label','Your name'),person=el('select');person.id='staff-entry-person';person.required=true;personLabel.htmlFor=person.id;person.append(new Option('Choose your name',''));for(const p of people)person.append(new Option(p.name,p.id));if(people.length===1)person.value=people[0].id;personLabel.append(person);
  const pinLabel=el('label','Your PIN'),pin=el('input');pin.id='staff-entry-pin';pin.type='password';pin.inputMode='numeric';pin.autocomplete='current-password';pin.maxLength=128;pin.required=true;pin.placeholder='Enter your PIN';pin.setAttribute('aria-describedby','staff-entry-pin-help');pinLabel.htmlFor=pin.id;pinLabel.append(pin);
  const keypad=el('div',undefined,'sg-entry-keypad');keypad.setAttribute('role','group');keypad.setAttribute('aria-label','PIN number pad');
  for(const key of ['1','2','3','4','5','6','7','8','9','clear','0','backspace']){const button=el('button',key==='clear'?'Clear':key==='backspace'?'':key,'sg-pin-key');button.type='button';button.dataset.pinKey=key;if(key==='backspace')button.append(icon('back',22));button.setAttribute('aria-label',key==='backspace'?'Delete last PIN digit':key==='clear'?'Clear PIN':key);if(key==='clear'||key==='backspace')button.classList.add('sg-pin-key-tool');button.addEventListener('click',()=>{if(busy)return;if(!person.value){setError('Choose your name first.');person.focus();return;}pin.value=key==='clear'?'':key==='backspace'?pin.value.slice(0,-1):(pin.value+key).slice(0,pin.maxLength);pin.dispatchEvent(new Event('input',{bubbles:true}));pin.focus({preventScroll:true});});keypad.append(button);}
  const pinHelp=el('p','Use your keyboard or the number pad below.','sg-pin-help');pinHelp.id='staff-entry-pin-help';
  const submit=el('button','Sign in','sg-entry-primary');submit.id='staff-entry-submit';submit.type='submit';form.append(personLabel,pinLabel,pinHelp,keypad,submit);
  person.addEventListener('change',()=>{pin.value='';pin.removeAttribute('aria-invalid');setError('');pin.focus();});
  pin.addEventListener('input',()=>{pin.removeAttribute('aria-invalid');setError('');});
  form.addEventListener('submit',async event=>{event.preventDefault();if(busy||!form.reportValidity())return;const own=++sequence,staffId=person.value,onSignedIn=settingsEntry?.onSignedIn;setError('');disabled(true);try{
   if(current())try{await beforeEmployeeChange();}catch{announce('Some latest typing was not confirmed saved.');}await api('/api/staff/sign-in',{staffId,pin:pin.value});pin.value='';await refreshContext({invalidateQuotes:false});if(own!==sequence)return;
   if(current()?.id!==staffId)throw Error('We could not confirm your sign-in. Enter your PIN again.');lockFailed=false;locking=false;setupInProgress=false;setupSignIn=false;
   settingsEntry=null;if(dialog.open)dialog.close();announce('Signed in as '+current().name+'. You can continue your unfinished work.');if(onSignedIn)queueMicrotask(()=>Promise.resolve(onSignedIn()).catch(e=>announce(e?.message||'Open the setting again to continue.')));
  }catch(e){pin.value='';setError(e.message||'Check your name and PIN, then try again.');pin.setAttribute('aria-invalid','true');}finally{if(own===sequence){disabled(false);render();if(dialog.open)pin.focus();}}});
  const ownerTools=el('div',undefined,'sg-entry-owner-tools'),setup=el('button',undefined,'sg-entry-owner');setup.id='staff-entry-owner';setup.type='button';setup.append(icon('settings',18),el('span','Manage employees'));setup.addEventListener('click',()=>{if(busy)return;setupInProgress=true;dialog.close();onSetup?.();});ownerTools.append(setup,el('small','Owner PIN required'));body.append(form,ownerTools);
 }
 function render(){
  reflectStaffPolicy(state());
  // A timed-out employee returns to the employee PIN screen even when settings
  // were underneath an import. First-time owner setup still opens normally.
  const activeEmployee=current();if(hadEmployee&&!activeEmployee&&document.querySelector('#manager-dialog[open]')){setupInProgress=false;settingsEntry={label:'continue your work'};setupSignIn=true;viewKey='';}hadEmployee=!!activeEmployee;
  if(setupSignIn&&!document.querySelector(settingsEntry?'#manager-dialog[open]':'#setup-guide-dialog[open]')){setupSignIn=false;settingsEntry=null;}setupBack.hidden=!setupSignIn;setupBack.textContent=settingsEntry?'Back to settings':'Back to setup guide';note.textContent=!established()?'The guide saves your finished steps. You can return to it whenever you’re ready.':setupSignIn?'Signing in does not clock you in or start a sale. Your unfinished work stays saved.':'Your unfinished work stays here. Use Time clock after signing in to start or end your shift.';
  const s=state(),p=current(),must=required(),signed=!!p&&!locking&&!lockFailed;identity.hidden=!s;name.textContent=locking||lockFailed?'Register locked':p?.name||'Not signed in';identity.dataset.signed=String(signed);actions.hidden=!signed;switcher.disabled=lock.disabled=busy;
  station.textContent=s?.station?.name||'This register';document.body.dataset.staffEntryRequired=String(must);
  if(must){document.querySelector('main')?.setAttribute('inert','');privateDialogClose();if(!busy)formView();const setupOpen=allowedSetupDialog();if(setupOpen&&dialog.open)dialog.close();if(!setupOpen&&!dialog.open){document.body.append(dialog);dialog.showModal();requestAnimationFrame(()=>{const first=dialog.querySelector(current()?'button':'select,button');if(first?.tagName==='SELECT'&&first.value)dialog.querySelector('#staff-entry-pin')?.focus();else first?.focus();});}}
  else{if(dialog.open)dialog.close();if(document.body.dataset.hubOffline!=='true'&&s?.staff?.signInRequired!==true)document.querySelector('main')?.removeAttribute('inert');resumeTask();}
  schedule();notify();
 }
 async function endSession(){
  if(busy||!current())return;
  if(document.querySelector('dialog[open][aria-busy=true]')){announce('Wait for the current action to finish, then lock or switch employees. Your sale stays saved.');return;}
  let draftFlush;try{draftFlush=Promise.resolve(beforeEmployeeChange());}catch(error){draftFlush=Promise.reject(error);}sequence++;locking=true;lockFailed=false;viewKey='';render();disabled(true);setError('');
  try{try{await draftFlush;}catch{announce('Some latest typing was not confirmed saved. The register will still lock.');}await api('/api/staff/sign-out',{});await refreshContext({invalidateQuotes:false});locking=false;lockFailed=false;if(current())throw Error('The register has not confirmed the lock. Try again.');}
  catch(e){locking=false;lockFailed=true;setError((e.message||'The lock could not be confirmed.')+' Reconnect and try Lock again.');}
  finally{disabled(false);render();}
 }
 switcher.addEventListener('click',endSession);lock.addEventListener('click',endSession);
 function backToSetup(){if(busy||!setupSignIn)return;setupSignIn=false;settingsEntry=null;viewKey='';dialog.close();render();}
 setupBack.addEventListener('click',backToSetup);
 dialog.addEventListener('cancel',event=>{event.preventDefault();backToSetup();});
 dialog.addEventListener('close',()=>{if(dialog.open)return;setupSignIn=false;settingsEntry=null;setupBack.hidden=true;const pin=dialog.querySelector('#staff-entry-pin');if(pin)pin.value='';});
 for(const event of ['shipsimple:state','shipsimple:staff','shipsimple:manager'])document.addEventListener(event,()=>{if(required())suspendTask();queueMicrotask(render);},true);
 for(const event of ['shipsimple:staff-activity','shipsimple:owner-activity'])document.addEventListener(event,schedule);
 document.addEventListener('shipsimple:staff-needed',()=>{if(required()){suspendTask();render();}},true);
 document.addEventListener('close',event=>{if(event.target===dialog)return;if(setupInProgress&&(event.target.id==='staff-dialog'||event.target.id==='manager-dialog'&&!document.querySelector('#staff-dialog[open]')))setupInProgress=false;if(setupInProgress||required())queueMicrotask(render);},true);
 const observer=new MutationObserver(()=>{if(required()&&!busy){const setupOpen=allowedSetupDialog();if(setupOpen&&dialog.open||!setupOpen&&!dialog.open)queueMicrotask(render);}});observer.observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
 function openForSetup(){if(busy||!established()||!required()||!document.querySelector('#setup-guide-dialog[open]'))return false;settingsEntry=null;setupSignIn=true;render();return dialog.open;}
 function openForSettings({label='this setting',onSignedIn}={}){if(busy||!established()||!required()||!document.querySelector('#manager-dialog[open]'))return false;settingsEntry={label:String(label).slice(0,120),onSignedIn};setupSignIn=true;viewKey='';render();return dialog.open;}
 render();return {required,refresh:render,lock:endSession,openForSetup,openForSettings};
}
