import {saveCsv} from './local-file-download.mjs';
import {privateViewIdentity,privateViewCurrent} from './private-view-scope.mjs';
const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);if(cls)node.className=cls;return node;};
const button=(text,action,primary=false)=>{const node=el('button',text,'mi-button'+(primary?' mi-primary':''));node.type='button';if(action)node.addEventListener('click',action);return node;};
const statusNames={expired:'Expired',due_soon:'Due soon',missing:'Date missing',no_expiry:'No expiration recorded',unchecked:'Choices need review',current:'Date is later'};
const dateLabel=value=>{if(!value)return 'No date saved';const [y,m,d]=value.split('-').map(Number);return new Intl.DateTimeFormat(undefined,{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(Date.UTC(y,m-1,d)));};
function field(label,id,{type='text',value='',options}={}){const wrap=el('label',undefined,'mi-field'),input=el(options?'select':'input');input.id='mi-'+id;if(options)for(const [key,text]of options){const option=el('option',text);option.value=key;input.append(option);}else input.type=type;input.value=value;wrap.append(el('span',label),input);return {wrap,input};}
export function initMailboxIdReport({api,getContext,openMailbox}={}){
  if(!document.getElementById('mi-style')){const css=el('link');css.id='mi-style';css.rel='stylesheet';css.href='./mailbox-id-report-ui.css';document.head.append(css);}
  const dialog=el('dialog',undefined,'mi-dialog');dialog.id='mi-dialog';dialog.setAttribute('aria-labelledby','mi-title');const head=el('header',undefined,'mi-head'),title=el('h2','Mailbox ID review dates');title.id='mi-title';title.tabIndex=-1;head.append(title,button('Close',()=>dialog.close()));const body=el('div',undefined,'mi-body'),status=el('p',undefined,'mi-status');status.id='mi-status';status.setAttribute('role','status');dialog.append(head,body);document.body.append(dialog);
  let busy=false,generation=0,timer,report=null,controls,identity=null;
  const state=()=>getContext()?.state;
  const access={owner:true};
  status.tabIndex=-1;
  const owner=()=>privateViewCurrent(state(),identity,access);
  function message(text,error=false){status.textContent=text||'';status.classList.toggle('mi-error',error);status.setAttribute('role',error?'alert':'status');}
  function lock(value){busy=value;dialog.setAttribute('aria-busy',String(value));for(const node of body.querySelectorAll('button,input,select'))if(value){if(!node.hasAttribute('data-mi-disabled'))node.dataset.miDisabled=String(node.disabled);node.disabled=true;}else if(node.hasAttribute('data-mi-disabled')){node.disabled=node.dataset.miDisabled==='true';delete node.dataset.miDisabled;}}
  function showStatus(text,error=false){
    message(text,error);dialog.scrollTop=0;body.scrollTop=0;
    status.focus({preventScroll:true});
  }
  async function run(action){
    if(busy||!dialog.open)return;
    if(!owner())return wipe();
    const seq=++generation;
    lock(true);
    try{await action(seq);}
    catch(error){
      if(seq!==generation||!dialog.open)return;
      if(!owner()||[401,403].includes(error.status)||error.code==='MAILBOX_ID_OWNER_REQUIRED')return wipe();
      showStatus(error.message||'The report could not be loaded. Try again.',true);
      if(!controls)body.replaceChildren(status,button('Retry loading dates',()=>run(refresh)));
    }finally{if(seq===generation)lock(false);}
  }
  const current=seq=>seq===generation&&dialog.open&&owner();
  function wipe(){
    resetView();body.replaceChildren(status);
    showStatus('Owner access ended or the sign-in changed. Reopen this report after unlocking owner access.',true);
  }
  async function live(seq){
    if(!current(seq))return false;
    let session;
    try{session=await api('/api/session',undefined,'GET');}
    catch{if(current(seq))wipe();return false;}
    if(!current(seq))return false;
    if(!privateViewCurrent(session,identity,access)){wipe();return false;}
    return true;
  }
  function paramsFor(options){
    return new URLSearchParams({asOf:options.asOf,daysAhead:String(options.daysAhead),filter:options.filter,includeClosed:options.includeClosed?'1':'0'});
  }
  function query(){
    return controls?'?'+paramsFor({asOf:controls.asOf.input.value,daysAhead:controls.days.input.value,
      filter:controls.filter.input.value,includeClosed:controls.closed.checked}):'';
  }
  function clearResults(){
    report=null;
    body.querySelector('#mi-output')?.remove();
  }
  async function refresh(seq){
    const path=query();
    clearResults();message('Checking mailbox review dates…');
    const data=await api('/api/mailbox-id-report'+path,undefined,'GET');
    if(!await live(seq)||!current(seq))return;
    if(path!==query()||(path&&path!=='?'+paramsFor(data.options)))throw Error('Filters changed. Choose Show dates again.');
    report=data;render(data);
    showStatus(`${data.shownLeases} rental${data.shownLeases===1?'':'s'} shown. No customer message has been sent.`);
  }
  const matches=data=>report===data&&query()==='?'+paramsFor(data.options);
  async function download(seq,data,roster){
    if(!matches(data))return;
    const params=paramsFor(data.options);
    if(roster)params.delete('filter');
    const route=roster?'cmra-roster':'export';
    message('Checking the private CSV…');
    const value=await api('/api/mailbox-id-report/'+route+'?'+params,undefined,'GET');
    if(!await live(seq)||!current(seq)||!matches(data))return;
    const name=(roster?'ShipSimple-CMRA-quarterly-roster-':'ShipSimple-mailbox-ID-review-')+data.options.asOf+'.csv';
    if(value.filename!==name||typeof value.csvText!=='string'||!value.csvText.trim())throw Error('The requested CSV could not be verified. Nothing was downloaded.');
    saveCsv(name,value.csvText);
    const s=value.summary||{};
    showStatus(roster?`CMRA quarterly roster saved (${s.readyLeases||0} ready · ${s.needsReviewLeases||0} need 1583/ID review · ${s.expiredIdLeases||0} expired ID).`:'CSV saved. It contains private customer contact details. No email has been sent.');
  }
  function render(data){
    body.replaceChildren(status);body.append(el('p',data.notice,'mi-notice'));
    const form=el('form',undefined,'mi-filters'),asOf=field('Report date','as-of',{type:'date',value:data.options.asOf}),days=field('Look ahead','days',{value:String(data.options.daysAhead),options:[['0','Today only'],['7','7 days'],['14','14 days'],['30','30 days'],['60','60 days'],['90','90 days'],['180','180 days'],['365','365 days']]}),filter=field('Show','filter',{value:data.options.filter,options:[['attention','Needs attention'],['all','All rentals'],['expired','Expired dates'],['due_soon','Dates due soon'],['missing','Missing dates'],['no_expiry','No expiration recorded'],['unchecked','Not reviewed']]}),closedWrap=el('label',undefined,'mi-check'),closed=el('input');asOf.input.required=true;asOf.input.min='2000-01-01';asOf.input.max='2199-12-31';closed.type='checkbox';closed.id='mi-closed';closed.checked=data.options.includeClosed;closedWrap.append(closed,el('span','Include closed rentals (history)'));const show=button('Show dates',null,true);show.type='submit';form.append(asOf.wrap,days.wrap,filter.wrap,closedWrap,show);controls={asOf,days,filter,closed};form.addEventListener('submit',event=>{event.preventDefault();if(form.reportValidity())run(refresh);});body.append(form);
    const output=el('section');output.id='mi-output';body.append(output);
    const changed=()=>{
      if(!form.isConnected)return;
      clearResults();message('Filters changed. Choose Show dates to update the list and exports.');
    };
    form.addEventListener('input',changed);
    form.addEventListener('change',changed);
    const summary=el('p',`${data.counts.expired} expired · ${data.counts.due_soon} due soon · ${data.counts.missing} dates missing · ${data.counts.unchecked} not reviewed. Counts are individual ID entries across the included rentals.`,'mi-summary');summary.id='mi-summary';output.append(summary,el('p',`Dates are checked from ${dateLabel(data.options.asOf)} through ${dateLabel(data.options.throughDate)}, inclusive. An ID dated today is shown as due soon. Store time zone: ${data.options.timeZone}.`,'mi-help'));
    const list=el('div',undefined,'mi-list');list.id='mi-results';if(!data.rows.length)list.append(el('p','No saved rentals match this view. Choose All rentals to see the full included list.','mi-empty'));
    for(const row of data.rows){const card=el('article',undefined,'mi-card'),heading=el('div',undefined,'mi-card-head');heading.append(el('h3','Mailbox '+row.mailboxNumber),el('p',row.customer.name,'mi-customer'));card.append(heading);if(row.leaseStatus!=='active'||!row.boxActive)card.append(el('p',row.leaseStatus==='closed'?'Closed rental — historical record':row.leaseStatus==='pending_payment'?'Rental awaiting payment — this report does not activate it':'Mailbox marked inactive','mi-history'));const contact=[row.customer.phone,row.customer.email].filter(Boolean).join(' · ');if(contact)card.append(el('p',contact,'mi-contact'));const ids=el('div',undefined,'mi-ids');
      for(const [key,label]of [['primary','Primary photo ID'],['address','Address ID']]){const id=row[key],panel=el('section',undefined,'mi-id mi-'+id.dateStatus);panel.append(el('h4',label),el('strong',statusNames[id.dateStatus]||'Needs review','mi-date-state'),el('p',id.expiryDate?dateLabel(id.expiryDate):id.noExpiry?'No expiration was recorded':'Enter the actual date after document review'));if(id.unchecked)panel.append(el('p',id.note||'Document checklist has not been recorded as reviewed.','mi-review-warning'));ids.append(panel);}card.append(ids);
      if(openMailbox)card.append(button('Open this mailbox record',()=>run(async seq=>{
        if(!matches(data)||!await live(seq)||!current(seq)||!matches(data))return;
        dialog.close();openMailbox({leaseId:row.leaseId});
      })));list.append(card);}
    output.append(list);
    const exportButton=button('Save this view as CSV',()=>run(seq=>download(seq,data,false)));
    exportButton.id='mi-export';exportButton.disabled=!data.rows.length;
    const cmraButton=button('Save USPS CMRA quarterly roster (.csv)',()=>run(seq=>download(seq,data,true)));
    cmraButton.id='mi-cmra-export';
    const exports=el('section',undefined,'mi-exports');
    exports.append(el('h3','Private CSV files'),el('p','The view CSV follows the Show filter. The quarterly roster includes all ID statuses for the selected date and rental scope. Keep both files in a private location.','mi-help'),exportButton,cmraButton);
    output.append(exports);
    if(busy)lock(true);
  }
  async function open(){
    resetView();identity=privateViewIdentity(state());
    if(!dialog.open)dialog.showModal();
    title.focus();body.replaceChildren(status);message('');
    if(!owner())return wipe();
    timer=setInterval(checkAccess,500);
    await run(refresh);
  }
  function resetView(){
    generation++;clearInterval(timer);identity=null;report=null;controls=null;
    body.replaceChildren();message('');lock(false);
  }
  function checkAccess(event){
    if(!dialog.open||!identity)return;
    if(!owner()||event?.type==='shipsimple:staff'&&event.detail&&
       !privateViewCurrent({...state(),staff:event.detail},identity,access))wipe();
  }
  dialog.addEventListener('close',()=>{if(!dialog.open)resetView();});
  for(const event of ['shipsimple:staff','shipsimple:manager','shipsimple:state'])document.addEventListener(event,checkAccess);
  return {open};
}
