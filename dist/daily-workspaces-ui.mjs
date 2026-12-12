import {icon} from './counter-icons.mjs';
import {WORKSPACE_PRESETS,workspacePreset,workspaceSubmissionFingerprint} from './workspace-layout-core.mjs';
import {privateViewIdentity,privateViewCurrent} from './private-view-scope.mjs';

const node=(tag,text,cls)=>{const value=document.createElement(tag);if(text!==undefined)value.textContent=text;if(cls)value.className=cls;return value;};
const choices=value=>JSON.stringify({defaultPreset:value.defaultPreset,assignments:[...value.assignments].sort((a,b)=>a.staffId<b.staffId?-1:a.staffId>b.staffId?1:0)});
const date=value=>{const time=new Date(value);return Number.isFinite(time.getTime())?time.toLocaleString():'Date unavailable';};
const pictures={standard:'store',shipping:'parcel',retail:'register',mailbox:'mailbox'};
const refused=new Set(['WORKSPACE_LAYOUT_CHANGED','WORKSPACE_LAYOUT_REQUEST_CONFLICT','WORKSPACE_LAYOUT_REVIEW','WORKSPACE_LAYOUT_INVALID','WORKSPACE_LAYOUT_CAPACITY','WORKSPACE_LAYOUT_STAFF_MISSING','settings_capacity']);

/** Navigation preferences only. No handler here changes a sale, access or equipment. */
export function initDailyWorkspaces({api,getContext}={}){
 const sheet=node('link');sheet.rel='stylesheet';sheet.href=new URL('./daily-workspaces.css',import.meta.url).href;document.head.append(sheet);
 const dialog=node('dialog',undefined,'dw-dialog');dialog.id='daily-workspaces-dialog';dialog.setAttribute('aria-labelledby','dw-title');
 const header=node('header',undefined,'dw-heading'),words=node('div'),title=node('h2','Counter workspace');title.id='dw-title';title.tabIndex=-1;words.append(node('p','MAKE THE COUNTER FAMILIAR','dw-kicker'),title,node('p','Put the most useful shortcuts first. All tools stay available.'));
 const close=node('button','Close','secondary-button');close.type='button';close.id='dw-close';header.append(words,close);
 const message=node('p','','dw-message');message.id='dw-message';message.setAttribute('role','status');
 const body=node('div',undefined,'dw-body'),footer=node('footer',undefined,'dw-footer'),save=node('button','Save workspace choices','primary-button'),check=node('button','Check original save','secondary-button'),latest=node('button','Show latest choices','secondary-button');body.id='dw-body';
 save.type=check.type=latest.type='button';save.id='dw-save';check.id='dw-check-save';latest.id='dw-latest';footer.append(save,check,latest);
 const leave=node('section',undefined,'dw-leave');leave.hidden=true;leave.setAttribute('role','alert');const leaveCopy=node('p'),keep=node('button','Keep editing','primary-button'),discard=node('button','Discard my changes','secondary-button');keep.type=discard.type='button';leave.append(leaveCopy,keep,discard);dialog.append(header,message,leave,body,footer);document.body.append(dialog);
 let sequence=0,runId=0,busy=false,identity=null,model=null,original='',people=[],recent=null,pending=null,expiryTimer=null,refreshNotice='',leaveAction=null;
 const state=()=>getContext()?.state;
 const allowed=()=>privateViewCurrent(state(),identity,{owner:true})&&document.body.dataset.staffEntryRequired!=='true'&&document.body.dataset.hubOffline!=='true';
 const dirty=()=>!!model&&choices(model)!==original;
 const current=token=>dialog.open&&token===sequence&&allowed();
 function say(text,error=false){message.textContent=text;message.dataset.error=String(error);}
 function savedChoicesChanged(){document.dispatchEvent(new CustomEvent('shipsimple:shared-update',{detail:{domains:['workspace-layouts']}}));}
 function flags(){
  const canEdit=allowed(),choosing=!leave.hidden;
  dialog.setAttribute('aria-busy',String(busy));
  body.inert=footer.inert=choosing;
  save.hidden=!model;
  save.disabled=busy||!canEdit||!dirty()||!!pending||choosing;
  check.hidden=!pending;
  check.disabled=busy||!canEdit||choosing;
  latest.hidden=!canEdit||(!model&&busy);
  latest.textContent=model?'Show latest choices':'Retry loading choices';
  latest.disabled=busy||!canEdit||choosing;
  for(const input of body.querySelectorAll('select,button'))input.disabled=busy||!!pending||!canEdit;
 }
 function noteEdits(){
  say(dirty()?'Unsaved choices. Review the store default and personal workspaces before saving.':'Showing saved choices.');
  flags();
 }

 function clear(){returnFocus=null;model=null;original='';people=[];recent=null;pending=null;refreshNotice='';leaveAction=null;body.replaceChildren();leave.hidden=true;clearTimeout(expiryTimer);}
 function mask(){sequence++;runId++;busy=false;clear();say('Owner access or the signed-in employee changed. Close this window, then reopen Counter workspace from Store setup.');flags();}
 function watchExpiry(){clearTimeout(expiryTimer);const until=Math.min(...[state()?.manager?.expiresAt,state()?.staff?.current?.expiresAt].filter(Number.isFinite));if(Number.isFinite(until)&&until>Date.now())expiryTimer=setTimeout(()=>{if(dialog.open){if(allowed())watchExpiry();else mask();}},Math.min(until-Date.now()+5,2147483647));}
 function setModel(value,persons){leave.hidden=true;leaveAction=null;model=structuredClone(value);people=persons?structuredClone(persons):people;original=choices(model);recent=model.requests?.at(-1)||null;pending=null;render();}
 function select(label,id,items,value){const wrap=node('label',label),input=node('select');input.id=id;for(const [id,text]of items)input.append(new Option(text,id));input.value=value;wrap.htmlFor=id;wrap.append(input);return {wrap,input};}
 function render(){
  const selected=body.querySelector('#dw-employee')?.value||'';body.replaceChildren();if(!model){flags();return;}
  const defaults=node('section',undefined,'dw-section');defaults.append(node('h3','1. Store default'),node('p','Everyone without a personal choice uses this workspace.'));
  const grid=node('div',undefined,'dw-presets');grid.setAttribute('role','group');grid.setAttribute('aria-label','Store default workspace');
  for(const preset of WORKSPACE_PRESETS){const choice=node('button',undefined,'dw-preset');choice.type='button';choice.dataset.workspace=preset.id;choice.setAttribute('aria-pressed',String(model.defaultPreset===preset.id));const copy=node('span');copy.append(node('strong',preset.name),node('span',preset.description));choice.append(icon(pictures[preset.id],30),copy);choice.disabled=busy||!!pending||!allowed();choice.addEventListener('click',()=>{if(busy||pending||!allowed())return;model.defaultPreset=preset.id;render();noteEdits();body.querySelector('[data-workspace="'+preset.id+'"]')?.focus();});grid.append(choice);}defaults.append(grid);
  const employees=node('section',undefined,'dw-section');employees.append(node('h3','2. Employee choices — optional'),node('p','Choose a person, then their usual workspace. Each person still sees only the tools they can use.'));
  const assigned=new Map(model.assignments.map(row=>[row.staffId,row.preset]));
  const selectedId=people.some(person=>person.id===selected)?selected:'';
  const employee=select('Employee','dw-employee',[['','Choose an employee'],...people.map(person=>[person.id,person.name+(person.active===false?' (inactive)':'')])],selectedId);
  const preset=select('Workspace for this employee','dw-employee-preset',[
   ['','Use store default ('+workspacePreset(model.defaultPreset).name+')'],...WORKSPACE_PRESETS.map(value=>[value.id,value.name])
  ],assigned.get(selectedId)||'');
  const count=node('p','','dw-help'),list=node('ul',undefined,'dw-assigned');
  list.id='dw-assigned';
  list.setAttribute('aria-label','Personal workspaces');
  function showEmployee(){
   preset.wrap.hidden=!employee.input.value;
   preset.input.value=assigned.get(employee.input.value)||'';
  }
  function showAssignments(){
   list.replaceChildren();
   count.textContent=assigned.size+' '+(assigned.size===1?'employee has':'employees have')+' a personal workspace. Everyone else uses '+workspacePreset(model.defaultPreset).name+'.';
   list.hidden=assigned.size===0;
   for(const person of people){
    const id=assigned.get(person.id);
    if(!id)continue;
    const row=node('li'),edit=node('button','Edit','secondary-button');
    edit.type='button';
    edit.setAttribute('aria-label','Edit workspace for '+person.name);
    edit.addEventListener('click',()=>{
     employee.input.value=person.id;
     showEmployee();
     preset.input.focus();
    });
    row.append(node('span',person.name+(person.active===false?' (inactive)':'')),node('strong',workspacePreset(id).name),edit);
    list.append(row);
   }
  }
  employee.input.addEventListener('change',showEmployee);
  preset.input.addEventListener('change',()=>{
   if(busy||pending||!allowed()||!employee.input.value)return;
   if(preset.input.value)assigned.set(employee.input.value,preset.input.value);
   else assigned.delete(employee.input.value);
   model.assignments=[...assigned].map(([staffId,preset])=>({staffId,preset}));
   showAssignments();
   noteEdits();
  });
  showEmployee();showAssignments();
  employees.append(employee.wrap,preset.wrap,count,list);

  const note=node('aside',undefined,'dw-note');note.append(icon('tools',25),node('p','Tools & setup stays available. Changing a workspace keeps the current sale, customer details, drawer and printer as they are.'));
  body.append(defaults,employees,note);if(recent)body.append(node('p',`Most recent change: ${date(recent.at)} · ${recent.actor?.name||'Store owner'} · ${recent.stationName}. Only the latest 100 workspace changes are kept.`, 'dw-help'));flags();
 }
 async function run(work){if(busy||!allowed())return;const token=sequence,id=++runId;busy=true;leave.hidden=true;flags();try{await work(token);}catch(error){if(current(token))say(error?.message||'Workspace choices could not be checked. Your current counter stays available.',true);}finally{if(id===runId&&current(token)){busy=false;render();watchExpiry();}}}
 async function load(token){const response=await api('/api/counter-workspaces',undefined,'GET');if(!current(token))return;setModel(response.state,response.people);say(refreshNotice||'Choose a store default. Employee choices are optional.');refreshNotice='';}
 function closeNow(){sequence++;runId++;busy=false;dialog.close();clearTimeout(expiryTimer);flags();}
 let returnFocus;
 function promptLeave(copy,label,action){
  if(!leave.hidden){keep.focus();return;}
  returnFocus=document.activeElement;
  leaveCopy.textContent=copy;
  discard.textContent=label;
  leaveAction=action;
  leave.hidden=false;
  flags();
  keep.focus();
 }
 function keepEditing(){
  leave.hidden=true;leaveAction=null;flags();
  (returnFocus?.isConnected?returnFocus:title).focus();
  returnFocus=null;
 }
 function askClose(){
  if(!dirty()&&!pending){closeNow();return;}
  promptLeave(
   pending?'The original save has not been confirmed. You can check it when you reopen this window.':'Your workspace choices are not saved yet. Keep editing, or discard your changes.',
   pending?'Close & keep original request':'Discard my changes',
   ()=>{if(!pending)clear();closeNow();}
  );
 }
 close.addEventListener('click',askClose);
 dialog.addEventListener('cancel',event=>{event.preventDefault();if(!leave.hidden)keepEditing();else askClose();});
 keep.addEventListener('click',keepEditing);
 discard.addEventListener('click',()=>{
  const action=leaveAction;
  leaveAction=null;
  leave.hidden=true;
  flags();
  action?.();
 });
 latest.addEventListener('click',()=>{
  if(busy||!allowed())return;
  if(dirty()||pending){
   promptLeave('Show the latest saved choices and set aside the changes in this window? Nothing will be submitted again.',
     'Use latest saved choices',()=>run(load));
   return;
  }
  run(load);
 });

 save.addEventListener('click',()=>{if(!dirty()||pending)return;const payload={requestId:crypto.randomUUID(),expectedRevision:model.revision,defaultPreset:model.defaultPreset,assignments:structuredClone(model.assignments),confirmed:true};pending=payload;run(async token=>{let result;try{result=await api('/api/counter-workspaces',payload);}catch(error){if(!current(token))return;if(refused.has(error.code)){pending=null;say(error.message||'The choices changed. Show the latest choices, then review again.',true);}else say('The save could not be confirmed. Check the original save before trying anything else. Your choices have not been submitted again.',true);return;}if(!current(token))return;setModel(result.state);say('Workspace choices saved. The shortcuts will change when you close this window.');savedChoicesChanged();});});
 check.addEventListener('click',()=>{const request=pending?structuredClone(pending):null;if(!request)return;run(async token=>{try{const fingerprint=await workspaceSubmissionFingerprint(request);if(!current(token))return;const result=await api('/api/counter-workspaces/requests/'+encodeURIComponent(request.requestId),undefined,'GET');if(!current(token))return;if(result.receipt?.id!==request.requestId||result.receipt?.fingerprint!==fingerprint){say('This recent record does not match the original choices in this window. Nothing has been resubmitted. Show the latest choices and review them before making a new change.',true);return;}refreshNotice=`The original change was saved as revision ${result.receipt.revision}. The latest choices are shown below.`;await load(token);if(current(token))savedChoicesChanged();}catch(error){if(current(token))say(error.status===404?'The original change is not in the recent change history. Nothing has been resubmitted. Show the latest choices and review them before making a new change.':error.message||'The original save could not be checked. Try Check original save again.',true);}});});
 // A replacement task cannot inherit private employee choices or a late response.
 for(const event of ['shipsimple:state','shipsimple:staff','shipsimple:manager','shipsimple:staff-entry'])document.addEventListener(event,()=>{if(identity&&!allowed())mask();});
 dialog.addEventListener('close',()=>{if(dialog.open)return;sequence++;runId++;busy=false;clearTimeout(expiryTimer);leave.hidden=true;leaveAction=null;});
 return {open(){if(dialog.open){title.focus();return;}const next=privateViewIdentity(state());if(next!==identity){clear();identity=next;}sequence++;dialog.showModal();title.focus();if(!allowed()){clear();say('Sign in with your employee PIN and unlock Store setup with the owner PIN before choosing a counter workspace.');flags();return;}watchExpiry();if(model&&(dirty()||pending)){render();say(pending?'Check the original save before making another change.':'Your unfinished workspace choices are kept in this window.');}else{clear();watchExpiry();say('Opening workspace choices…');run(load);}}};
}
