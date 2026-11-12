import {mailEmailStatus} from './mail-email-status.mjs';
import {watchSharedList} from './shared-refresh.mjs';
import {icon} from './counter-icons.mjs';
import {hasDelegatedPermission} from './staff-policy-core.mjs';
import {privateViewAllowed,privateViewIdentity} from './private-view-scope.mjs';
const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);if(cls)node.className=cls;return node;};
const button=(text,action,cls='me-button',picture)=>{const node=el('button',text,cls);node.type='button';if(picture)node.prepend(icon(picture,20));if(action)node.addEventListener('click',action);return node;};
const money=value=>Number.isSafeInteger(value)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(value/100):'Price needs review';
const dayFormat=new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeZone:'UTC'});
const forwardingDate=new Intl.DateTimeFormat('en-US',{dateStyle:'medium'});
const FORWARDING_PAGE_SIZE=12;
const defaultForwardingSearch=()=>({q:'',status:'all',offset:0});
function day(value){
  const at=Date.parse(value+'T00:00:00Z');
  return Number.isFinite(at)?dayFormat.format(at):value;
}
function badge(text,tone=''){const node=el('span',text,'me-badge');if(tone)node.dataset.tone=tone;return node;}
function forwardingBadge(status){
  if(status==='forwarded')return badge('Outgoing handoff recorded','done');
  if(status==='linked')return badge('Labels saved · still held','today');
  if(status==='cancelled')return badge('Cancelled');
  return badge('Addresses approved · still held','attention');
}
function step(number,text){
  const section=el('section',undefined,'me-step'),heading=el('h3',undefined,'me-step-title');
  heading.append(el('span',number,'me-step-number'),document.createTextNode(text));
  section.append(heading);
  return section;
}
const ACTIVE_KEY='shipsimple-forwarding-active-v1',UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
function field(label,id,{type='text',value='',options,required=false,max=100}={}){const wrap=el('label',undefined,'me-field'),input=el(options?'select':type==='textarea'?'textarea':'input');input.id='me-'+id;if(options)for(const [value,label]of options)input.append(new Option(label,value));else{if(type!=='textarea')input.type=type;input.maxLength=max;}input.value=options?(value||options[0]?.[0]||''):value;input.required=required;input.autocomplete='off';wrap.append(el('span',label),input);return {wrap,input};}
function check(label,id,{checked=false}={}){const wrap=el('label',undefined,'me-check'),input=el('input');input.type='checkbox';input.id='me-'+id;input.checked=checked;wrap.append(input,el('span',label));return {wrap,input};}
function requestFor(){let previous;return payload=>{const fingerprint=JSON.stringify(payload);if(previous?.fingerprint!==fingerprint)previous={fingerprint,id:crypto.randomUUID()};return {...payload,requestId:previous.id};};}
export function initMailServicesExtras({api,getContext,openNewShipment,openMailbox}={}){
  const css=el('link');css.rel='stylesheet';css.href=new URL('./mail-services-extras-ui.css',import.meta.url).href;document.head.append(css);
  const dialog=el('dialog',undefined,'me-dialog');
  dialog.id='mail-services-extras-dialog';
  dialog.setAttribute('aria-labelledby','me-title');
  const chrome=el('div',undefined,'me-chrome'),head=el('header',undefined,'me-head');
  const headCopy=el('div',undefined,'me-head-copy'),title=el('h2','Mailbox renewals & forwarding');
  title.id='me-title';
  title.tabIndex=-1;
  headCopy.append(title,el('p','Check renewals and forward packages held for mailbox customers.'));
  head.append(headCopy,button('Close',()=>leave(()=>dialog.close()),'me-button','close'));
  const nav=el('nav',undefined,'me-tabs');
  nav.setAttribute('aria-label','Mailbox tasks');
  const renewals=button('Renewals',()=>leave(()=>run(()=>showRenewals())),'me-button','clock');
  const forwarding=button('Forwarding',()=>leave(()=>run(()=>showForwarding({...forwardingOptions,skipPackageLookup:true}))),'me-button','truck');
  renewals.id='me-tab-renewals';
  forwarding.id='me-tab-forwarding';
  nav.append(renewals,forwarding);
  chrome.append(head,nav);
  const body=el('div',undefined,'me-body'),status=el('p',undefined,'me-status');
  status.id='me-status';
  status.setAttribute('role','status');
  const leavePanel=el('section',undefined,'me-leave');
  leavePanel.id='me-leave';
  leavePanel.hidden=true;
  leavePanel.setAttribute('role','alert');
  leavePanel.append(el('h3','Keep your unfinished changes?'),el('p','These changes have not been saved. Keep editing, or discard them before leaving.'));
  const keep=button('Keep editing',()=>{pendingLeave=null;leavePanel.hidden=true;lastEdited?.focus();},'me-button me-primary');
  const discard=button('Discard changes',()=>{const action=pendingLeave;clearDraft();if(action)Promise.resolve(action()).catch(error=>message(error.message,true));});
  const leaveActions=el('div',undefined,'me-actions');
  leaveActions.append(keep,discard);
  leavePanel.append(leaveActions);
  const sharedNotice=el('section',undefined,'me-note me-shared-changes');
  sharedNotice.id='me-shared-changes';
  sharedNotice.hidden=true;
  sharedNotice.setAttribute('role','status');
  const sharedCopy=el('p');
  sharedNotice.append(sharedCopy,button('Show latest details',()=>leave(()=>refreshShared()),'me-button','refresh'));
  chrome.append(leavePanel);
  dialog.append(chrome,sharedNotice,body);
  document.body.append(dialog);
  let busy=false,view='renewals',generation=0,viewIdentity=null,currentId=null,managerTimer=null,activeId=null,linking=false,dirty=false,pendingLeave=null,lastEdited=null,renewalDays=30,forwardingOptions={},forwardingSearch=defaultForwardingSearch();
  try{const saved=sessionStorage.getItem(ACTIVE_KEY);if(UUID.test(saved||''))activeId=saved;}catch{}
  const manager=()=>{const state=getContext()?.state?.manager;return state?.unlocked===true&&(!Number.isFinite(state.expiresAt)||state.expiresAt>Date.now());};
  const viewer=()=>{const state=getContext()?.state;return state&&privateViewAllowed(state,{capability:'counter'})?privateViewIdentity({...state,manager:undefined}):null;};
  const viewCurrent=sequence=>dialog.open&&sequence===generation&&viewIdentity!==null&&viewIdentity===viewer();
  const canCancelDraft=()=>{const staff=getContext()?.state?.staff;return hasDelegatedPermission(staff,'customer_admin')&&staff.permissions.includes('counter');};
  const call=(path,payload,method='POST')=>api('/api/mail-services-extras'+path,payload,method);
  function message(text,error=false){status.textContent=text||'';status.classList.toggle('me-error',error);status.setAttribute('role',error?'alert':'status');}
  function clearDraft(){dirty=false;pendingLeave=null;lastEdited=null;leavePanel.hidden=true;}
  function leave(action){if(busy)return;if(!dirty){Promise.resolve(action()).catch(error=>message(error.message,true));return;}pendingLeave=action;leavePanel.hidden=false;keep.focus();}
  function lock(value){busy=value;dialog.setAttribute('aria-busy',String(value));for(const node of dialog.querySelectorAll('button,input,select,textarea'))if(value){if(!node.hasAttribute('data-me-disabled'))node.dataset.meDisabled=String(node.disabled);node.disabled=true;}else if(node.hasAttribute('data-me-disabled')){node.disabled=node.dataset.meDisabled==='true';delete node.dataset.meDisabled;}}
  async function run(action){if(busy)return;lock(true);try{await action();}catch(error){message(error.message||'This action could not be confirmed. Check the saved record before trying again.',true);}finally{lock(false);}}
  function begin(tab){sharedNotice.hidden=true;generation++;viewIdentity=viewer();view=tab;currentId=null;clearDraft();body.replaceChildren(status);dialog.scrollTop=0;message('');renewals.setAttribute('aria-current',tab==='renewals'?'page':'false');forwarding.setAttribute('aria-current',tab==='forwarding'?'page':'false');}
  function append(...nodes){body.append(...nodes);if(busy)lock(true);}
  function download(value){const url=URL.createObjectURL(new Blob([value.csvText],{type:'text/csv;charset=utf-8'})),a=el('a');a.href=url;a.download=value.filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function returnMailbox(options){leave(async()=>{dialog.close();if(typeof openMailbox==='function')await openMailbox(options);});}
  function activeBanner(text='Enter the actual weight and size of every outgoing box.',linked=false){let banner=document.getElementById('me-active-forwarding');if(!banner){banner=el('section',undefined,'me-active');banner.id='me-active-forwarding';document.querySelector('.intro')?.after(banner);}banner.replaceChildren();banner.hidden=!activeId;if(!activeId)return;const copy=el('div');copy.append(el('strong',linked?'Forwarding labels saved':'Mailbox forwarding in progress'),el('p',text));banner.append(copy,button(linked?'Record outgoing handoff':'Return to forwarding',()=>open({forwardingId:activeId,tab:'forwarding'})));}
  function clearActive(){activeId=null;try{sessionStorage.removeItem(ACTIVE_KEY);}catch{}document.getElementById('me-active-forwarding')?.remove();}
  async function beginShipment(prefill){if(typeof openNewShipment!=='function')throw Error('The New shipment screen is not available.');const id=prefill.forwardingId;dialog.close();const managerDialog=document.getElementById('manager-dialog');if(managerDialog?.open){await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{managerDialog.removeEventListener('close',done);reject(Error('Finish locking Store setup before starting the forwarding shipment.'));},10000);const done=()=>{clearTimeout(timer);resolve();};managerDialog.addEventListener('close',done,{once:true});document.getElementById('manager-close').click();});}const applied=await openNewShipment(prefill);if(applied===false)return;activeId=id;try{sessionStorage.setItem(ACTIVE_KEY,id);}catch{}activeBanner();}
  async function showRenewals(daysAhead=renewalDays){
    renewalDays=daysAhead;
    begin('renewals');
    const sequence=generation,data=await call('/renewals?days='+daysAhead,undefined,'GET');
    if(!viewCurrent(sequence))return;
    const overview=el('section',undefined,'me-panel me-overview'),header=el('div',undefined,'me-section-head'),copy=el('div');
    copy.append(el('h3','Renewals to follow up'),el('p','Open a rental to renew it, or save a note about your follow-up.','me-copy'));
    const range=field('Show renewals due within','renewal-days',{options:[['0','Due now & overdue'],['7','7 days'],['30','30 days'],['90','90 days'],['365','1 year']],value:String(daysAhead)});
    range.input.addEventListener('change',()=>{
      const next=Number(range.input.value);
      range.input.value=String(daysAhead);
      leave(()=>run(()=>showRenewals(next)));
    });
    header.append(copy,range.wrap);
    const counts=el('div',undefined,'me-summary');
    for(const [name,value,tone]of [['Overdue',data.counts.overdue,'attention'],['Due today',data.counts.dueToday,'today'],['Coming up',data.counts.upcoming,'upcoming']]){
      const box=el('div');
      box.dataset.tone=tone;
      box.append(el('strong',value),el('span',name));
      counts.append(box);
    }
    overview.append(header,counts);
    const list=el('section',undefined,'me-list'),listHead=el('div',undefined,'me-section-head');
    listHead.append(el('h3','Renewal list'));
    if(manager()){
      const tools=el('div',undefined,'me-exports');
      tools.id='me-exports';
      tools.append(button('Export renewal list',()=>run(()=>exportRenewals('/renewals/export?days='+daysAhead)),'me-button','download'),
        button('Export mailbox customers',()=>run(()=>exportRenewals('/customers/export')),'me-button','download'));
      listHead.append(tools);
    }
    list.append(listHead);
    if(!data.rows.length)list.append(el('p','No renewals are due in this period. Choose a longer period to look ahead.','me-empty'));
    for(const row of data.rows)list.append(renewalRow(row));
    const emailNotice=el('section',undefined,'me-note me-email');
    emailNotice.id='me-email-status';
    emailNotice.append(el('p','Checking renewal email status…'));
    append(overview,list,emailNotice);
    loadEmailStatus(emailNotice,sequence);
  }
  async function exportRenewals(path){
    if(!manager())throw Error('Unlock manager access to export customer records.');
    const value=await call(path,undefined,'GET');
    if(manager())download(value);
  }
  function renewalRow(row){
    const article=el('article',undefined,'me-row'),info=el('div'),actions=el('div',undefined,'me-row-actions'),heading=el('div',undefined,'me-record-head');
    const days=Math.abs(row.daysUntil),duration=days+(days===1?' day':' days');
    const needsReview=row.status==='payment_review';
    const label=needsReview?'Payment needs manager review':row.daysUntil<0?duration+' overdue':row.daysUntil===0?'Due today':'Due in '+duration;
    const tone=needsReview||row.daysUntil<0?'attention':row.daysUntil===0?'today':'';
    heading.append(el('h4',`Mailbox ${row.mailboxNumber} · ${row.customer.name}`),badge(label,tone));
    const facts=el('div',undefined,'me-renewal-facts'),due=el('div'),amount=el('div');
    due.append(el('span','Renewal date'),el('strong',day(row.dueDate)));
    amount.append(el('span','Renewal amount'),el('strong',money(row.amountCents)),el('small','Before register tax'));
    facts.append(due,amount);
    info.append(heading,facts,el('p',row.amountBasis,'me-small'),el('p',[row.customer.phone,row.customer.email].filter(Boolean).join(' · ')||'No customer contact recorded.','me-small'));
    if(row.lastContact){
      const note=el('div',undefined,'me-record-note');
      note.append(el('strong','Last manual note'),el('p',row.lastContact.note));
      if(row.lastContact.followUpDate)note.append(el('p','Follow up '+day(row.lastContact.followUpDate),'me-small'));
      info.append(note);
    }
    actions.append(button('Open rental',()=>returnMailbox({leaseId:row.leaseId}),'me-button me-primary','mailbox'),
      button('Record call / note',()=>{
        const existing=article.querySelector('.me-notes');
        if(existing){existing.querySelector('textarea')?.focus();return;}
        leave(()=>{for(const form of body.querySelectorAll('.me-notes'))form.remove();noteForm(article,row);});
      },'me-button','edit'));
    article.append(info,actions);
    return article;
  }
  async function loadEmailStatus(target,sequence){const viewer=getContext()?.state?.staff?.current?.id;let email;try{email=await api('/api/notifications',undefined,'GET');}catch{}if(sequence!==generation||!dialog.open||!target.isConnected||viewer!==getContext()?.state?.staff?.current?.id||getContext()?.state?.staff?.signInRequired)return;const open=button('Customer emails',()=>leave(()=>{dialog.close();document.dispatchEvent(new CustomEvent('shipsimple:email-open',{detail:{outbox:true}}));}),'me-button','email');open.id='me-open-emails';const copy=el('div');copy.append(el('strong','Renewal emails'),el('p',mailEmailStatus(email,'renewal')));target.replaceChildren(copy,open);}
  function noteForm(parent,row){parent.querySelector('.me-notes')?.remove();const form=el('form',undefined,'me-form me-notes'),method=field('Contact method','note-method',{options:[['other','Other / internal note'],['phone','Phone'],['in_person','In person']]}),outcome=field('What happened?','note-outcome',{options:[['note','Internal note only'],['spoke','Spoke to the customer'],['left_message','Left a message'],['no_answer','No answer']]}),note=field('Manual follow-up note','note-text',{type:'textarea',required:true,max:500}),follow=field('Follow up again on — optional','note-followup',{type:'date'}),save=button('Save manual note',null,'me-button me-primary','save');save.type='submit';const grid=el('div',undefined,'me-grid'),actions=el('div',undefined,'me-actions');grid.append(method.wrap,outcome.wrap);actions.append(save);form.append(el('h4','Record a call or note'),grid,note.wrap,follow.wrap,actions);const request=requestFor();form.addEventListener('submit',event=>{event.preventDefault();if(!form.reportValidity())return;run(async()=>{await call('/reminder-notes',request({leaseId:row.leaseId,endDate:row.dueDate,method:method.input.value,outcome:outcome.input.value,note:note.input.value.trim(),followUpDate:follow.input.value}));await showRenewals();message('Manual note saved. ShipSimple did not send a message.');});});parent.append(form);note.input.focus();}
  function savedForwardingRequests(sequence){
    const panel=el('section',undefined,'me-panel me-saved');
    const heading=el('h3','Saved forwarding requests');
    heading.id='me-forwarding-heading';
    panel.setAttribute('aria-labelledby',heading.id);
    const filters=el('form',undefined,'me-forwarding-filters');
    const search=field('Search saved requests','forwarding-search',{type:'search',value:forwardingSearch.q,max:120});
    search.input.placeholder='Name, mailbox or tracking number';
    const state=field('Request status','forwarding-status',{options:[['all','All requests'],['open','Open requests'],['forwarded','Completed'],['cancelled','Cancelled']],value:forwardingSearch.status});
    const submit=button('Search',null,'me-button','search');
    submit.type='submit';
    const searchRow=el('div',undefined,'me-forwarding-search-row');
    searchRow.append(search.wrap,submit);
    filters.append(searchRow,state.wrap);
    const summary=el('p',undefined,'me-small'),pager=el('div',undefined,'me-forwarding-pager');
    summary.setAttribute('role','status');
    summary.tabIndex=-1;
    const results=el('div',undefined,'me-forwarding-results');
    results.id='me-forwarding-results';
    panel.append(heading,filters,summary,pager,results);
    let timer,latestRequest=0;
    const isCurrent=()=>panel.isConnected&&viewCurrent(sequence);
    const readFilters=()=>({q:search.input.value.trim(),status:state.input.value});
    function hidePreviousResults(){
      pager.replaceChildren();
      results.replaceChildren();
      results.setAttribute('aria-busy','true');
      summary.textContent='Finding forwarding requests…';
    }
    async function load(offset=0,{focus=false}={}){
      clearTimeout(timer);
      if(!isCurrent())return;
      const query=readFilters(),own=++latestRequest;
      forwardingSearch={...query,offset};
      hidePreviousResults();
      try{
        const params=new URLSearchParams({...query,offset,limit:FORWARDING_PAGE_SIZE});
        const page=await call('/forwarding?'+params,undefined,'GET');
        if(!isCurrent()||own!==latestRequest)return;
        if(page.total&&offset>=page.total){await load(0,{focus});return;}
        const {forwarding:rows,total,hasMore}=page;
        summary.textContent=total?`${offset+1}–${offset+rows.length} of ${total} ${total===1?'request':'requests'}`:'';
        if(offset||hasMore){
          const previous=button('Previous page',()=>void load(Math.max(0,offset-FORWARDING_PAGE_SIZE),{focus:true}));
          const next=button('Next page',()=>void load(offset+FORWARDING_PAGE_SIZE,{focus:true}));
          previous.disabled=!offset;
          next.disabled=!hasMore;
          pager.append(previous,next);
        }
        if(!rows.length){
          const empty=query.q||query.status!=='all'?'No requests match. Try a different search or choose All requests.':'No forwarding requests saved yet.';
          results.append(el('p',empty,'me-empty'));
        }
        for(const item of rows)results.append(forwardingRow(item));
        if(busy)lock(true);
        if(focus)summary.focus({preventScroll:true});
      }catch(error){
        if(!isCurrent()||own!==latestRequest)return;
        summary.textContent='Saved requests could not be loaded.';
        results.append(button('Try again',()=>void load(offset),'me-button','refresh'));
        if(busy)lock(true);
      }finally{
        if(isCurrent()&&own===latestRequest)results.setAttribute('aria-busy','false');
      }
    }
    function filtersChanged(){
      if(!isCurrent())return;
      const {q,status}=readFilters();
      if(q===forwardingSearch.q&&status===forwardingSearch.status)return;
      forwardingSearch={q,status,offset:0};
      clearTimeout(timer);
      latestRequest++;
      hidePreviousResults();
      timer=setTimeout(()=>void load(0),220);
    }
    search.input.addEventListener('input',filtersChanged);
    state.input.addEventListener('change',filtersChanged);
    filters.addEventListener('submit',event=>{event.preventDefault();void load(0);});
    return {panel,load};
  }
  function forwardingRow(item){
    const row=el('article',undefined,'me-row'),info=el('div'),name=item.customerName||item.recipient;
    row.dataset.forwardingId=item.id;
    const created=new Date(item.createdAt);
    const metadata=[item.mailboxNumber&&'Mailbox '+item.mailboxNumber,Number.isFinite(created.getTime())&&forwardingDate.format(created)].filter(Boolean);
    info.append(el('h4',name),forwardingBadge(item.status));
    if(metadata.length)info.append(el('p',metadata.join(' · '),'me-small'));
    if(item.recipient&&item.recipient!==name)info.append(el('p','Send to '+item.recipient,'me-small'));
    info.append(el('p',item.packageCount+' incoming '+(item.packageCount===1?'package':'packages'),'me-small'));
    const open=button('Open request',()=>leave(()=>run(()=>showDetail(item.id))),'me-button','next');
    open.setAttribute('aria-label','Open request for '+name+(item.mailboxNumber?', mailbox '+item.mailboxNumber:''));
    row.append(info,open);
    return row;
  }
  async function showForwarding({leaseId,packageId,forwardingId,skipPackageLookup=false}={}){
    forwardingOptions={leaseId,packageId};
    begin('forwarding');
    if(forwardingId){await showDetail(forwardingId);return;}
    const sequence=generation;
    if(packageId&&!skipPackageLookup){
      const params=new URLSearchParams({packageId,status:'open',limit:1});
      const matches=await call('/forwarding?'+params,undefined,'GET');
      if(!viewCurrent(sequence))return;
      if(matches.total===1){await showDetail(matches.forwarding[0].id);return;}
      if(matches.total>1)message('This package has more than one open forwarding request. Ask the owner to review the saved requests.',true);
    }
    const layout=el('div',undefined,'me-forwarding-layout'),work=el('div',undefined,'me-forwarding-work'),section=el('section',undefined,'me-panel me-overview');
    const history=savedForwardingRequests(sequence);
    work.append(section);
    layout.append(work,history.panel);
    append(layout);
    void history.load(forwardingSearch.offset);
    const mail=await api('/api/mail-services',undefined,'GET');
    if(!viewCurrent(sequence))return;
    section.append(el('h3','Start forwarding'),el('p','Choose the mailbox for the held packages. Use the customer’s current written instructions.','me-copy'));
    const leases=mail.leases.filter(row=>row.status==='active');
    const selector=field('Mailbox customer','lease',{options:[['','Choose a mailbox customer'],...leases.map(lease=>[lease.id,`Mailbox ${mail.mailboxes.find(box=>box.id===lease.mailboxId)?.number||''} · ${lease.customer.name}`])],value:leaseId||''});
    selector.input.addEventListener('change',()=>{
      const next=selector.input.value;
      selector.input.value=leaseId||'';
      leave(()=>run(()=>showForwarding({leaseId:next})));
    });
    section.append(selector.wrap,el('p','Packages stay in store custody until staff record the outgoing handoff.','me-small'));
    if(busy)lock(true);
    if(leaseId){
      const readiness=await call('/leases/'+leaseId+'/forwarding',undefined,'GET');
      if(!viewCurrent(sequence))return;
      work.append(forwardingForm(readiness,{packageId}));
      if(busy)lock(true);
    }
  }
  function forwardingForm(data,{packageId}={}){
    if(!data.ready)return el('p',data.reasons.join(' '),'me-note');
    if(!data.packages.length)return el('p','No incoming packages are held for this mailbox. Receive the packages first.','me-empty');
    const form=el('form',undefined,'me-form me-panel');
    const available=data.packages.filter(record=>!record.openForwardingId);
    const assigned=data.packages.filter(record=>record.openForwardingId);
    const packageStep=step(1,'Choose packages'),packages=el('div',undefined,'me-packages'),selected=[];
    for(const record of available){
      const item=check(`${record.trackingNumber} · Shelf ${record.shelf}`,'package-'+record.id,{checked:record.id===packageId});
      selected.push({id:record.id,input:item.input});
      packages.append(item.wrap);
    }
    packageStep.append(packages);
    if(assigned.length){
      const existing=el('section',undefined,available.length?'me-existing-forwarding':'me-panel me-existing-forwarding');
      existing.append(el(available.length?'h4':'h3','Packages with saved requests'));
      for(const record of assigned){
        const row=el('div',undefined,'me-existing-package');
        const open=button('Open request',()=>leave(()=>run(()=>showDetail(record.openForwardingId))),'me-button','next');
        open.setAttribute('aria-label','Open request for package '+record.trackingNumber);
        row.append(el('strong',record.trackingNumber),open);
        existing.append(row);
      }
      if(!available.length)return existing;
      packageStep.append(existing);
    }
    const addressStep=step(2,'Enter the approved destination'),grid=el('div',undefined,'me-grid');
    const recipient=field('Recipient name','forward-name',{options:data.recipients.map(name=>[name,name]),value:data.customer.name,required:true});
    const phone=field('Recipient phone','forward-phone',{value:data.customer.phone,type:'tel',required:true,max:25});
    const email=field('Recipient email (optional)','forward-email',{value:data.customer.email,type:'email',max:100});
    const street=field('Street address','forward-street',{required:true,max:100});
    const unit=field('Apartment or suite (optional)','forward-unit',{max:100});
    const city=field('City','forward-city',{required:true,max:80});
    const state=field('State / province','forward-state',{required:true,max:30});
    const postal=field('ZIP / postal code','forward-postal',{required:true,max:20});
    const country=field('Country','forward-country',{options:[...document.querySelectorAll('#country option')].map(option=>[option.value,option.textContent]),value:'US',required:true});
    const residential=check('This is a home address.','forward-residential',{checked:true});
    country.input.addEventListener('change',()=>{state.input.required=['US','CA'].includes(country.input.value);});
    grid.append(recipient.wrap,phone.wrap,email.wrap,country.wrap,street.wrap,unit.wrap,city.wrap,state.wrap,postal.wrap);
    addressStep.append(grid,residential.wrap);

    const reviewStep=step(3,'Review addresses and instructions'),returnAddress=el('div',undefined,'me-address');
    returnAddress.append(el('span','Mailbox return address','me-small'),el('strong',data.sender.name),el('p',data.sender.phone));
    for(const line of data.sender.address.streetLines)returnAddress.append(el('p',line));
    returnAddress.append(el('p',[data.sender.address.city,data.sender.address.state,data.sender.address.postalCode].join(' ')));
    const reference=field('Where are the customer’s written forwarding instructions?','approval-reference',{required:true,max:500});
    const approved=check(`I checked ${data.customer.name}’s current written forwarding instructions for this destination.`,'forward-approved');
    const reviewed=check('I reviewed the recipient and return addresses with the customer.','forward-reviewed');
    const approvals=el('div',undefined,'me-checklist');
    approvals.append(approved.wrap,reviewed.wrap);
    reviewStep.append(returnAddress,el('p','Prices still use the store’s physical shipping location.','me-small'),reference.wrap,approvals);
    const actions=el('div',undefined,'me-form-footer'),save=button('Use these addresses in New shipment',null,'me-button me-primary','next');
    save.type='submit';
    actions.append(el('p','Enter the box weights and sizes next. Pay for postage and check all labels before handoff.','me-small'),save);
    const conflict=el('section',undefined,'me-note me-existing-forwarding');
    conflict.setAttribute('role','alert');
    conflict.hidden=true;
    form.append(packageStep,addressStep,reviewStep,conflict,actions);
    const request=requestFor();
    form.addEventListener('submit',event=>{
      event.preventDefault();
      if(!form.reportValidity())return;
      run(async()=>{
        const sequence=generation;
        conflict.hidden=true;
        if(!approved.input.checked||!reviewed.input.checked)throw Error('Check the customer’s written instructions and review both addresses first.');
        const payload=request({
          leaseId:data.leaseId,packageIds:selected.filter(item=>item.input.checked).map(item=>item.id),
          destination:{name:recipient.input.value,phone:phone.input.value.trim(),email:email.input.value.trim(),company:'',address:{
            streetLines:[street.input.value.trim(),unit.input.value.trim()].filter(Boolean),
            city:city.input.value.trim(),state:state.input.value.trim(),postalCode:postal.input.value.trim(),
            countryCode:country.input.value,residential:residential.input.checked
          }},
          approvalReference:reference.input.value.trim(),customerApproved:true,addressReviewed:true
        });
        try{
          const response=await call('/forwarding',payload);
          if(viewCurrent(sequence))await beginShipment(response.prefill);
        }catch(error){
          if(!viewCurrent(sequence))return;
          if(error.code!=='FORWARDING_ALREADY_PREPARED')throw error;
          const id=error.fields?.forwardingId;
          const action=UUID.test(id||'')?()=>showDetail(id):()=>showForwarding({...forwardingOptions,skipPackageLookup:true});
          conflict.replaceChildren(el('p','A saved forwarding request already includes a selected package.'),
            button(UUID.test(id||'')?'Open existing request':'Show saved requests',()=>leave(()=>run(action)),'me-button','next'));
          conflict.hidden=false;
        }
      });
    });
    return form;
  }
  async function showDetail(id){
    begin('forwarding');
    const back=el('div',undefined,'me-actions');
    back.append(button('Back to forwarding',()=>leave(async()=>{
      await run(()=>showForwarding({...forwardingOptions,skipPackageLookup:true}));
      body.querySelector('#me-forwarding-search')?.focus({preventScroll:true});
    }),'me-button','back'));
    append(back);
    const sequence=generation,data=await call('/forwarding/'+id,undefined,'GET');
    if(!viewCurrent(sequence))return;
    currentId=id;
    const draft=data.forwarding,panel=el('section',undefined,'me-panel'),header=el('div',undefined,'me-section-head');
    const detailHeading=el('h3','Forwarding details');
    detailHeading.tabIndex=-1;
    header.append(detailHeading,forwardingBadge(draft.status));
    const facts=el('div',undefined,'me-detail-facts'),address=el('div',undefined,'me-address'),packages=el('div',undefined,'me-address'),held=el('ul',undefined,'me-held');
    address.append(el('span','Recipient','me-small'),el('strong',draft.destination.name));
    for(const line of draft.destination.address.streetLines)address.append(el('p',line));
    address.append(el('p',[draft.destination.address.city,draft.destination.address.state,draft.destination.address.postalCode,draft.destination.address.countryCode].join(' ')));
    for(const record of data.packages){
      const row=el('li'),label={received:'Waiting in store',forwarded:'Outgoing handoff recorded',picked_up:'Picked up',cancelled:'Cancelled'}[record.status]||record.status;
      row.append(el('strong',record.trackingNumber),el('span',label,'me-small'));
      held.append(row);
    }
    packages.append(el('span','Incoming packages','me-small'),held);
    facts.append(address,packages);
    panel.append(header,facts,el('p',data.message,'me-note'));
    append(panel);
    detailHeading.focus({preventScroll:true});
    if(draft.status==='forwarded'||draft.status==='cancelled'){if(activeId===id)clearActive();return;}
    const needsReview=data.review&&!data.review.ready;
    if(needsReview)append(el('p',data.review.reasons.join(' '),'me-note'));
    if(!needsReview&&draft.status==='draft'){
      const next=el('section',undefined,'me-panel me-next-step'),copy=el('div');
      copy.append(el('h3','Next step'),el('p','Finish shipping to save paid labels for this request.','me-copy'));
      next.append(copy,button('Enter box sizes & get prices',()=>leave(()=>run(async()=>{const response=await call('/forwarding/'+id+'/prefill',{});if(viewCurrent(sequence))await beginShipment(response.prefill);})),'me-button me-primary','next'));
      append(next);
      const recovery=el('details',undefined,'me-panel');
      recovery.append(el('summary','Already finished shipping? Match the saved receipt'));
      const response=await api('/api/shipments',undefined,'GET');
      if(!viewCurrent(sequence))return;
      const options=(response.shipments||[]).filter(job=>['purchased','external_completed'].includes(job.status)&&job.saleId);
      const select=field('Saved paid shipment','saved-shipment',{options:[['','Choose the matching receipt'],...options.map(job=>[job.id,`${job.receiptNumber||'Saved receipt'} · ${job.serviceName} · ${job.packageCount||1} boxes · ${money(job.customerTotalCents)}`])]});
      const link=button('Match this paid shipment',()=>run(async()=>{if(!select.input.value)throw Error('Choose the saved receipt for this forwarding request.');await call('/forwarding/'+id+'/link',{shipmentId:select.input.value});await showDetail(id);}));
      const fields=el('div',undefined,'me-detail-controls');
      fields.append(select.wrap,link);
      recovery.append(fields);
      append(recovery);
    }else if(!needsReview&&draft.link){
      const checks=el('section',undefined,'me-panel me-handoff'),confirmations=el('div',undefined,'me-checklist');
      checks.append(el('h3','Record the actual outgoing handoff'),el('p',`Receipt ${draft.link.receiptNumber} · ${draft.link.packageCount} outgoing ${draft.link.packageCount===1?'box':'boxes'}`),el('p',draft.link.trackingNumbers.join(' · '),'me-small'));
      const boxes=check(`I checked all ${draft.link.packageCount} outgoing boxes, their labels and the selected incoming contents.`,'handoff-boxes');
      const handed=check('I handed every outgoing box to the carrier.','handoff-carrier');
      const requestId=crypto.randomUUID(),save=button('Record outgoing handoff',()=>run(async()=>{
        await call('/forwarding/'+id+'/handoff',{requestId,allBoxesConfirmed:boxes.input.checked,handedToCarrier:handed.input.checked});
        clearActive();
        await showDetail(id);
        message('Outgoing handoff recorded by staff. No carrier acceptance scan was created.');
      }),'me-button me-primary','check');
      save.id='me-save-handoff';
      save.disabled=true;
      const update=()=>save.disabled=!boxes.input.checked||!handed.input.checked;
      boxes.input.addEventListener('change',update);
      handed.input.addEventListener('change',update);
      confirmations.append(boxes.wrap,handed.wrap);
      checks.append(confirmations,el('p','Keep packages in store custody until the real handoff happens. Payment and printed labels alone do not release them.','me-small'),save);
      append(checks);
    }
    const draftOnly=draft.status==='draft'&&!draft.link;
    if(manager()||draftOnly&&canCancelDraft()){
      const section=el('details',undefined,'me-panel me-owner'),fields=el('div',undefined,'me-detail-controls');
      section.dataset.forwardingDraft=String(draftOnly);
      section.append(el('summary',draftOnly?'Cancel this forwarding draft':'Cancel this forwarding request'));
      if(needsReview&&draftOnly)section.open=true;
      const reason=field('Reason','cancel-reason',{required:true,max:500});
      fields.append(reason.wrap,button('Cancel request — keep packages in custody',()=>run(async()=>{
        if(!manager()&&!(draftOnly&&canCancelDraft()))throw Error('Ask the owner for permission to cancel this forwarding request.');
        if(!reason.input.reportValidity())return;
        await call('/forwarding/'+id+'/cancel',{reason:reason.input.value.trim()});
        if(!viewCurrent(sequence))return;
        if(activeId===id)clearActive();
        await showDetail(id);
      })),el('p',draftOnly?'The packages stay at the store. You can start a new forwarding request later.':'Any postage or customer refund must be handled separately.','me-small'));
      section.append(fields);
      append(section);
    }
  }
  function scheduleOwner(){clearTimeout(managerTimer);const expires=getContext()?.state?.manager?.expiresAt;if(dialog.open&&manager()&&Number.isFinite(expires))managerTimer=setTimeout(()=>{if(!dialog.open)return;if(manager())scheduleOwner();else clearOwnerFields();},Math.max(1,expires-Date.now()+5));}
  function clearOwnerFields(){document.getElementById('me-exports')?.remove();let removed=false;for(const section of body.querySelectorAll('.me-owner')){if(section.dataset.forwardingDraft==='true'&&canCancelDraft())continue;if(section.contains(lastEdited))clearDraft();for(const input of section.querySelectorAll('input,textarea'))input.value='';section.remove();removed=true;}if(removed)message('Access to cancel this request ended. The packages stay at the store.');}
  function sharedChanged(){if(!dialog.open)return;sharedNotice.hidden=false;sharedCopy.textContent=dirty?'Store records have changed. Your unfinished details are kept.':'Store records have changed. Show the latest details before continuing.';}
  async function refreshShared(){const id=currentId,tab=view,options=forwardingOptions;await run(()=>id?showDetail(id):tab==='renewals'?showRenewals():showForwarding({...options,skipPackageLookup:true}));}
  async function open(options={}){if(busy)return;if(dialog.open&&dirty){leave(()=>open(options));return;}resetView();if(!dialog.open)dialog.showModal();title.focus();if(!getContext()?.state){begin('renewals');append(el('p','Open the installed Windows app to use local mailbox records.','me-note'));return;}await run(()=>options.tab==='forwarding'||options.leaseId||options.forwardingId?showForwarding(options):showRenewals());scheduleOwner();}
  function resetView(){sharedNotice.hidden=true;generation++;viewIdentity=null;clearTimeout(managerTimer);clearDraft();body.replaceChildren();status.textContent='';currentId=null;forwardingOptions={};forwardingSearch=defaultForwardingSearch();}
  dialog.addEventListener('cancel',event=>{event.preventDefault();if(!busy)leave(()=>dialog.close());});dialog.addEventListener('close',()=>{if(!dialog.open)resetView();});
  for(const name of ['input','change'])body.addEventListener(name,event=>{if(!busy&&!event.target.closest?.('.me-forwarding-filters')&&!['me-lease','me-renewal-days'].includes(event.target.id)){dirty=true;lastEdited=event.target;}});
  document.addEventListener('shipsimple:job-saved',async event=>{const job=event.detail?.job;if(!activeId||linking||!getContext()?.state||!(job?.status==='external_completed'||job?.status==='purchased'&&job.physicalLabelConfirmed&&(!job.documents?.length||job.documentsConfirmed)))return;const id=activeId;linking=true;try{await call('/forwarding/'+id+'/link',{shipmentId:job.id});if(id===activeId)activeBanner('The paid labels are saved. Keep the packages in custody until the actual carrier handoff.',true);if(dialog.open&&!busy&&!dirty)await run(()=>showDetail(id));}catch(error){if(id===activeId)activeBanner(error.message||'Open forwarding to review the saved shipment.');}finally{linking=false;}});
  document.addEventListener('shipsimple:owner-activity',()=>{if(dialog.open&&manager())scheduleOwner();});document.getElementById('confirm-reset')?.addEventListener('click',clearActive);for(const event of ['shipsimple:staff','shipsimple:state','shipsimple:manager'])document.addEventListener(event,()=>{
    if(dialog.open&&viewIdentity!==null&&!viewCurrent(generation)){resetView();dialog.close();return;}
    if(!manager()){clearTimeout(managerTimer);clearOwnerFields();}else scheduleOwner();
    if(getContext()?.state?.staff?.signInRequired&&dialog.open){resetView();dialog.close();}
  });if(activeId)activeBanner('Resume this saved forwarding request before starting another shipment.');
  watchSharedList({dialog,content:body,domains:['mail-services','mail-services-extras','register'],isSafe:()=>!busy&&!dirty&&!currentId&&(view==='renewals'||!body.querySelector('.me-form')),refresh:refreshShared,onDeferred:sharedChanged});
  return {open,clearActive,async checkActiveShipment(shipment){if(!activeId)return {ready:true};return call('/forwarding/'+activeId+'/check-details',{shipment});}};
}
