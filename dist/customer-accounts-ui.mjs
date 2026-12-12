import {recordConsent,recordScope,windowScopeCopy} from './record-scope-copy.mjs';
import {initAccountCustomerHistory} from './account-customer-history-ui.mjs';
import {icon} from './counter-icons.mjs';
import {hasDelegatedPermission} from './staff-policy-core.mjs';
import {buildArReminderNotice} from './ar-reminder-core.mjs';
// Local customer details, frozen invoices, and approved counter-service prices.
const node=(tag,text,css)=>{const value=document.createElement(tag);if(text!==undefined)value.textContent=String(text);if(css)value.className=css;return value;};
const money=value=>Number.isSafeInteger(value)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(value/100):'Not set';
const dollars=value=>Number.isSafeInteger(value)?(value/100).toFixed(2):'';
const paymentNames={unpaid:'Unpaid',part_paid:'Part paid',paid:'Paid in register',void:'Void',issuing:'Saving invoice — not ready for payment',voiding:'Cancelling invoice — payments stopped'};
function amount(raw){const text=String(raw).trim();if(!/^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/.test(text))throw Error('Enter a dollar amount such as 25.00.');const[whole,fraction='']=text.split('.');return Number(BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0')));}
function count(raw){if(!/^[1-9]\d{0,6}$/.test(String(raw))||Number(raw)>1000000)throw Error('Enter a whole number from 1 to 1,000,000.');return Number(raw);}

function setCopiesEnabled(copies,enabled){
  copies.label.hidden=!enabled;
  copies.input.disabled=!enabled;
  if(!enabled)copies.input.value='1';
}
function copiesCount(copies){
  return copies.input.disabled?1:count(copies.input.value);
}

export function initCustomerAccounts({api,getContext,openRegister,openMessages}={}){
  if(typeof api!=='function'||typeof getContext!=='function')throw new TypeError('Customer accounts need the local counter connection.');
  const history=initAccountCustomerHistory({api,getContext});
  const css=node('link');css.rel='stylesheet';css.href=new URL('./customer-accounts-ui.css',import.meta.url).href;document.head.append(css);
  const dialog=node('dialog',undefined,'ca-dialog');dialog.id='ca-dialog';dialog.setAttribute('aria-labelledby','ca-title');
  const heading=node('header',undefined,'ca-heading'),headingText=node('div');headingText.append(node('p','CUSTOMER CARE','ca-kicker'));const title=node('h2','Customers, invoices & services');title.id='ca-title';title.tabIndex=-1;headingText.append(title,node('p','Find customer details, collect an invoice payment, or price a service.','ca-subtitle'));const close=button('Close');close.id='ca-close';const signedIn=node('p',undefined,'ca-current-employee');signedIn.id='ca-current-employee';headingText.append(signedIn);const headerActions=node('div',undefined,'ca-heading-actions');for(const[label,id,target]of [['Switch employee','ca-switch-employee','staff-switch'],['Lock register','ca-lock-register','staff-lock']]){const access=button(label,()=>document.getElementById(target)?.click());access.id=id;headerActions.append(access);}headerActions.append(close);heading.append(headingText,headerActions);
  const identity=node('div',undefined,'ca-identity'),staff=field('Your initials / name','staff',{max:40,required:true});identity.append(staff.label,node('p','Enter your initials for the saved record.','ca-help'));
  const tabs=node('nav',undefined,'ca-tabs');tabs.setAttribute('aria-label','Customers and counter services');const customerTab=button('Customers',()=>leave(()=>showCustomers()),'ca-tab'),invoiceTab=button('Invoices & balances',()=>leave(()=>showInvoices()),'ca-tab'),serviceTab=button('Print / copy / scan',()=>leave(()=>showServices()),'ca-tab');
  for(const [tab,id,picture] of [[customerTab,'customers','customers'],[invoiceTab,'invoices','receipt'],[serviceTab,'services','printer']]){
    tab.id='ca-'+id+'-tab';tab.dataset.counterIcon=picture;tabs.append(tab);
  }
  if(openMessages){
    const messages=button('Customer messages',()=>leave(()=>{
      if(!canUse()||!dialog.open)return;
      dialog.close();
      return openMessages();
    }),'ca-tab');
    messages.id='ca-notifications';
    tabs.append(messages);
  }
  const alert=node('p',undefined,'ca-error');alert.id='ca-error';alert.hidden=true;alert.tabIndex=-1;alert.setAttribute('role','alert');const notice=node('p',undefined,'ca-notice');notice.id='ca-notice';notice.hidden=true;notice.setAttribute('role','status');const content=node('div');content.id='ca-content';const printSheet=node('article',undefined,'ca-print-sheet');printSheet.id='ca-print-sheet';printSheet.hidden=true;const leavePanel=node('section',undefined,'ca-leave');leavePanel.id='ca-leave';leavePanel.hidden=true;leavePanel.setAttribute('role','alert');leavePanel.append(node('h3','Keep your unfinished changes?'),node('p',windowScopeCopy()+' Keep editing, or discard them before leaving.'));const keepEditing=button('Keep editing',()=>{leavePanel.hidden=true;pendingLeave=null;if(lastEdited?.isConnected)lastEdited.focus({preventScroll:true});},'ca-button ca-primary'),discardChanges=button('Discard changes',()=>{const next=pendingLeave;dirty=false;pendingLeave=null;leavePanel.hidden=true;Promise.resolve(next?.()).catch(error);});leavePanel.append(keepEditing,discardChanges);dialog.append(heading,identity,tabs,alert,notice,leavePanel,content,printSheet);document.body.append(dialog);
  let state=null,options=null,busy=false,generation=0,currentView='customers',currentId=null,managerTimer=null,accessTimer=null,staffAccess=null,controlStates=new Map(),trustedActor=false,dirty=false,pendingLeave=null,lastEdited=null,formDescriptor=null,suspendedTask=null,suspending=false,restoring=false;
  const local=()=>!!getContext()?.state;
  const staffContext=()=>staffAccess||getContext()?.state?.staff;
  const manager=()=>{const access=getContext()?.state?.manager;return state?.manager===true&&staffContext()?.ownerUnlocked!==false&&access?.unlocked===true&&(!Number.isFinite(access.expiresAt)||access.expiresAt>Date.now());};
  const canUse=()=>{const access=staffContext(),owner=getContext()?.state?.manager;if(!access||access.enabled===false)return true;if(access.ownerUnlocked&&owner?.unlocked&&(!Number.isFinite(owner.expiresAt)||owner.expiresAt>Date.now()))return true;return !!access.current&&(!Number.isFinite(access.current.expiresAt)||access.current.expiresAt>Date.now())&&(!access.permissions||access.permissions.includes('counter'));};
  const canArchive=()=>manager()||(canUse()&&hasDelegatedPermission(staffContext(),'customer_admin'));
  function armAccess(){clearTimeout(accessTimer);const access=staffContext(),owner=getContext()?.state?.manager,expiries=[access?.enabled&&access.current?.expiresAt,access?.ownerUnlocked&&owner?.expiresAt].filter(value=>Number.isFinite(value)&&value>Date.now());if(expiries.length)accessTimer=setTimeout(expireAccess,Math.max(0,Math.min(Math.min(...expiries)-Date.now(),2147483647)));}
  function expireAccess(){if(canUse()){hideManager();armAccess();return;}if(busy)return;if(dialog.open&&suspendTask())return;generation++;state=options=null;content.replaceChildren(node('p','Sign in to see customer records. Saved invoices and payments are unchanged.','ca-empty'));printSheet.replaceChildren();printSheet.hidden=true;clearError();status('');syncActor();}
  function button(text,action,css='ca-button'){const value=node('button',text,css);value.type='button';if(action)value.addEventListener('click',event=>{try{const pending=action(event);pending?.catch?.(error);}catch(caught){error(caught);}});return value;}
  function field(text,id,{type='text',value='',max=150,required=false,choices}={}){const label=node('label',text),input=node(choices?'select':type==='textarea'?'textarea':'input');input.id='ca-'+id;if(choices)for(const[value,name]of choices)input.append(new Option(name,value));else if(type==='textarea'){input.rows=3;input.maxLength=max;}else{input.type=type;input.maxLength=max;}input.value=value??'';input.required=required;input.autocomplete='off';label.htmlFor=input.id;label.append(input);return {label,input};}
  function checkbox(text,id){const label=node('label',undefined,'ca-check'),input=node('input');input.type='checkbox';input.id='ca-'+id;label.append(input,node('span',text));return {label,input};}
  function panel(title,copy){const value=node('section',undefined,'ca-panel');value.append(node('h3',title));if(copy)value.append(node('p',copy,'ca-panel-copy'));return value;}
  function status(text){notice.textContent=text||'';notice.hidden=!text;}
  function clearError(){alert.hidden=true;alert.textContent='';}
  function error(value){alert.textContent=value?.message||String(value);alert.hidden=false;alert.focus();}
  function syncActor(){const person=staffContext()?.current?.name;signedIn.textContent=person?'Signed in: '+person:'';signedIn.hidden=!person;const access=staffContext(),name=access?.current?.name||(access?.ownerUnlocked?'Owner':access?.enabled===false?'Counter':'');if(name){staff.input.value=name.slice(0,40);identity.hidden=true;trustedActor=true;}else{if(trustedActor)staff.input.value='';identity.hidden=false;trustedActor=false;}}
  function actor(){syncActor();const value=staff.input.value.trim();if(!value){staff.input.focus();throw Error('Enter your initials or name before saving.');}return value;}
  function freezeControls(selector){
    for(const control of dialog.querySelectorAll(selector)){
      if(!controlStates.has(control))controlStates.set(control,control.disabled);
      control.disabled=true;
    }
  }
  function lock(value){
    busy=value;dialog.setAttribute('aria-busy',String(value));
    if(value){freezeControls('button');return;}
    for(const [control,disabled] of controlStates)if(control.isConnected)control.disabled=disabled;
    controlStates.clear();
  }
  async function run(work){if(busy||!local())return;clearError();lock(true);try{await work();}catch(value){error(value);}finally{lock(false);if(!canUse())expireAccess();}}
  async function call(path,payload,method='POST'){
    if(!local())throw Error('Open the installed Windows app to use local customer records.');
    if(!canUse())throw Error('Sign in to see customer records.');
    // Previews remain editable and invalidate on input. A submitted write must
    // keep the reviewed fields and permission unchanged until its reply.
    if(busy&&method==='POST'&&!path.endsWith('/preview'))freezeControls('input,select,textarea');
    const response=await api('/api/customer-accounts'+path,payload,method);
    if(method==='POST'&&(path==='/invoices'||path.endsWith('/resume')||path.endsWith('/void')))
      document.dispatchEvent(new CustomEvent('shipsimple:account-balances-changed'));
    return response;
  }
  function begin(view,tab='customers'){generation++;currentView=view;dialog.dataset.ownerSettings=String(view==='settings');currentId=null;dirty=false;pendingLeave=null;lastEdited=null;formDescriptor=null;leavePanel.hidden=true;clearError();status('');content.replaceChildren();for(const[button,active]of [[customerTab,tab==='customers'],[invoiceTab,tab==='invoices'],[serviceTab,tab==='services']]){button.classList.toggle('is-current',active);button.setAttribute('aria-current',active?'page':'false');}return generation;}
  function same(sequence){return sequence===generation&&dialog.open&&canUse();}
  function facts(parent,entries){const list=node('dl',undefined,'ca-facts');for(const[name,value]of entries){const row=node('div');row.append(node('dt',name),node('dd',value||'Not recorded'));list.append(row);}parent.append(list);}
  function total(parent,record,label='Total including tax'){const value=node('div',undefined,'ca-total');value.append(node('span',label),node('strong',money(record.totalCents)));parent.append(value);}
  function badge(text,attention=false){return node('span',text,attention?'ca-badge is-attention':'ca-badge');}
  function empty(parent,text){parent.append(node('p',text,'ca-empty'));}
  function armOwner(){clearTimeout(managerTimer);const expiry=getContext()?.state?.manager?.expiresAt;if(dialog.open&&manager()&&Number.isFinite(expiry))managerTimer=setTimeout(()=>{if(!dialog.open)return;if(manager())armOwner();else hideManager();},Math.max(1,Math.min(expiry-Date.now()+5,2147483647)));}
  async function load(){const sequence=generation,response=await call('?view=access',undefined,'GET');if(!same(sequence))return false;state=response;armAccess();armOwner();return true;}
  function hideManager(){if(manager())return;if(state)state.manager=false;if(!canArchive())content.querySelector('.ca-archive')?.remove();if(currentView==='settings'){begin('services','services');content.append(node('p','Manager access ended. Price setup is hidden. Return to Store setup to unlock it.','ca-help'));}}
  function localOnly(){begin('customers');identity.hidden=tabs.hidden=true;content.append(node('p','Customers, invoices, payments and service prices are saved in the installed Windows app. This web preview does not read or save store records.','ca-empty'));}
  function searchBox(label,id,onSearch,value){
    const form=node('form',undefined,'ca-search'),query=field(label,id,{max:120,value}),find=node('button','Find','ca-button');
    find.type='submit';find.dataset.counterIcon='search';form.append(query.label,find);
    if(value)form.append(button('Clear search',()=>run(()=>onSearch(''))));
    form.addEventListener('submit',event=>{
      event.preventDefault();
      run(async()=>{
        await onSearch(query.input.value.trim());
        const results=content.querySelector('.ca-results');
        if(!dialog.open||!canUse()||!results)return;
        const heading=results.querySelector('.ca-results-heading');
        heading.tabIndex=-1;
        heading.focus({preventScroll:true});
        const first=results.querySelector('.ca-record')||results.lastElementChild;
        const bounds=dialog.getBoundingClientRect(),box=first.getBoundingClientRect();
        if(box.bottom>bounds.bottom||heading.getBoundingClientRect().top<dialog.querySelector('.ca-heading').getBoundingClientRect().bottom){
          first.scrollIntoView({block:'nearest'});
        }
      });
    });
    return form;
  }
  function finder(title,action,form){
    const section=node('section',undefined,'ca-finder'),tools=node('div',undefined,'ca-toolbar');
    tools.append(node('h3',title),action);section.append(tools,form);content.append(section);
  }
  function records(title,rows,makeCard,emptyCopy){
    const section=node('section',undefined,'ca-results'),heading=node('div',undefined,'ca-results-heading'),list=node('div',undefined,'ca-list');
    heading.append(node('h3',title),node('span',rows.length+' shown','ca-result-count'));
    for(const row of rows)list.append(makeCard(row));
    if(!rows.length)empty(list,emptyCopy);
    section.append(heading,list);content.append(section);
  }
  function customerCard(customer){
    const card=node('article',undefined,'ca-record'),copy=node('div',undefined,'ca-record-copy'),actions=node('div',undefined,'ca-record-actions');
    copy.append(node('h4',customer.name));
    const details=[customer.company,customer.phone,customer.email].filter(Boolean);
    if(details.length)copy.append(node('p',details.join(' · ')));
    if(!customer.active)copy.append(badge('No new work — saved history remains',true));
    actions.append(button('History',()=>history.open(customer.id)),button('Open customer',()=>run(()=>showCustomer(customer.id)),'ca-button ca-primary'));
    card.append(copy,actions);return card;
  }
  async function loadDirectory(sequence,path,showFinder){
    let response;
    try{response=await call(path,undefined,'GET');}
    catch(value){
      if(!same(sequence))return;
      // Retain the exact query and Find control after an interrupted search.
      showFinder();
      throw value;
    }
    if(!same(sequence))return;
    state=response;
    showFinder(response);
    return response;
  }
  async function showCustomers(query=''){
    const sequence=begin('customers');if(!local()){localOnly();return;}
    const response=await loadDirectory(sequence,'?view=customers'+(query?'&query='+encodeURIComponent(query):''),()=>{
      finder('Find a saved customer',button('+ Add a customer',()=>customerForm(),'ca-button ca-primary'),searchBox('Customer name, phone, email or company','customer-search',showCustomers,query));
    });
    if(!response)return;
    records(query?'Matching customers':'Saved customers',response.customers||[],customerCard,query?'No matching customer. Check the name or phone number.':'No customers saved yet. Ask permission, then choose Add a customer.');
  }
  function customerForm(customer=null,{requestId:draftRequestId}={}){
    begin('customer-form');
    const box=panel(customer?'Edit customer details':'Add a customer','Save only the details the customer agreed to keep for future visits and invoices.');
    const form=node('form',undefined,'ca-form'),fields={};
    const inputs=[
      ['name','Customer’s full name','text',100],
      ['company','Company — optional','text',100],
      ['phone','Phone — optional','tel',30],
      ['email','Email — optional','email',150],
      ['address','Billing address — optional','textarea',350],
    ];
    for(const [key,label,type,max] of inputs){
      fields[key]=field(label,'customer-'+key,{type,max,value:customer?.[key]||'',required:key==='name'});
      form.append(fields[key].label);
    }
    const consent=checkbox(recordConsent('these details for future visits and invoices',getContext()?.state),'customer-consent');
    consent.input.required=true;
    const save=node('button','Save customer','ca-button ca-primary');
    save.type='submit';form.append(consent.label,save);
    const requestId=draftRequestId||crypto.randomUUID();
    formDescriptor={view:'customer-form',customer:customer?structuredClone(customer):null,requestId};
    form.addEventListener('input',event=>{
      if(restoring||event.target===consent.input||!consent.input.checked)return;
      consent.input.checked=false;
      status('Customer details changed. Confirm permission for these details before saving.');
    });
    consent.input.addEventListener('change',()=>{if(!restoring&&consent.input.checked)status('');});
    form.addEventListener('submit',event=>{
      event.preventDefault();
      run(async()=>{
        const value=Object.fromEntries(Object.entries(fields).map(([key,value])=>[key,value.input.value.trim()]));
        const response=await call('/customers',{requestId,staff:actor(),...value,consentConfirmed:consent.input.checked,...(customer?{id:customer.id,expectedRevision:customer.revision}:{})});
        await showCustomer(response.customer.id);
      });
    });
    box.append(form);content.append(button('Back to customers',()=>leave(()=>showCustomers()),'ca-button ca-back'),box);
  }
  async function showCustomer(id){const sequence=begin('customer');const response=await call('/customers/'+encodeURIComponent(id),undefined,'GET');if(!same(sequence))return;currentId=id;const customer=response.customer,box=panel(customer.name);box.append(badge(customer.active?'Permission saved for '+recordScope(getContext()?.state).place:'No new work for this customer',!customer.active));facts(box,[['Company',customer.company],['Phone',customer.phone],['Email',customer.email],['Billing address',customer.address]]);const actions=node('div',undefined,'ca-actions'),invoice=button('Create an invoice',()=>invoiceForm(id),'ca-button ca-primary');invoice.disabled=!customer.active;actions.append(invoice,button('View account statement',()=>run(()=>showStatement(id))),button('Edit customer',()=>customerForm(customer)));box.append(actions);content.append(button('Back to customers',()=>showCustomers(),'ca-button ca-back'),box);const list=panel('This customer’s invoices');for(const invoice of response.invoices||[])list.append(invoiceCard(invoice));if(!response.invoices?.length)empty(list,'No invoices for this customer.');content.append(list);
    if(customer.active&&canArchive()){
      const archive=node('details',undefined,'ca-panel ca-archive');
      if(manager())archive.dataset.ownerActivity='true';
      archive.append(node('summary','Archive this customer'));
      const reason=field('Reason','archive-reason',{required:true,max:300});
      const save=button('Archive customer',()=>run(async()=>{
        if(!canArchive())throw Error('Ask the owner for permission to archive customers.');
        if(!reason.input.reportValidity())return;
        await call('/customers/'+id+'/archive',{requestId:crypto.randomUUID(),expectedRevision:customer.revision,reason:reason.input.value.trim()});
        await showCustomer(id);
      }));
      archive.append(node('p','Archiving stops new work and removes this customer from saved address suggestions. Their invoices, receipts and history stay available.','ca-help'),reason.label,save);
      content.append(archive);
    }
  }
  function invoiceCard(invoice){
    const card=node('article',undefined,'ca-record ca-invoice-record'),copy=node('div',undefined,'ca-record-copy'),balance=node('div',undefined,'ca-record-balance');
    copy.append(node('h4',invoice.customer.name),node('p',invoice.number),badge(paymentNames[invoice.paymentStatus]||invoice.paymentStatus,invoice.balanceCents>0));
    if(invoice.overdue)copy.append(badge('Past due',true));
    balance.append(node('span','Remaining to pay'),node('strong',money(invoice.balanceCents)));
    card.append(copy,balance,button('Open invoice',()=>run(()=>showInvoice(invoice.id)),'ca-button ca-primary'));return card;
  }
  function renderAgingSummary(aging){
    if(!aging)return;
    const section=panel('Accounts Receivable (A/R) aging',`Open balances as of ${aging.asOf} · ${aging.openInvoiceCount} open invoice${aging.openInvoiceCount===1?'':'s'}${aging.overdueCount?` (${aging.overdueCount} past due)`:''}.`);
    section.id='ca-ar-aging';
    const grid=node('div',undefined,'ca-aging-grid');
    for(const [label,cents,overdue] of [
      ['Current',aging.currentCents,false],
      ['1–30 days past due',aging.days1To30Cents,aging.days1To30Cents>0],
      ['31–60 days past due',aging.days31To60Cents,aging.days31To60Cents>0],
      ['61–90 days past due',aging.days61To90Cents,aging.days61To90Cents>0],
      ['90+ days past due',aging.days90PlusCents,aging.days90PlusCents>0],
      ['Total open A/R',aging.totalOpenCents,false],
    ]){
      const card=node('div',undefined,'ca-aging-card'+(overdue?' is-overdue':''));
      card.append(node('span',label),node('strong',money(cents)));
      grid.append(card);
    }
    section.append(grid);
    content.append(section);
  }
  async function showInvoices(query=''){
    const sequence=begin('invoices','invoices');
    const response=await loadDirectory(sequence,query?'?query='+encodeURIComponent(query):'',data=>{
      if(data)renderAgingSummary(data.aging);
      finder('Find an invoice',button('+ Create an invoice',()=>invoiceForm(),'ca-button ca-primary'),searchBox('Invoice number or customer name','invoice-search',showInvoices,query));
    });
    if(!response)return;
    records(query?'Matching invoices':'Saved invoices',response.invoices||[],invoiceCard,query?'No matching invoices. Try the invoice number or customer name.':'No invoices saved yet. Choose Create an invoice to get started.');
  }
  function lineTable(parent,lines){const scroll=node('div',undefined,'ca-table-scroll');scroll.tabIndex=0;const table=node('table',undefined,'ca-table'),head=node('thead'),row=node('tr');for(const label of ['Item / service','Qty','Before tax','Tax','Total'])row.append(node('th',label));head.append(row);const body=node('tbody');for(const line of lines){const row=node('tr');for(const text of [line.name,line.quantity,money(line.subtotalCents),money(line.taxCents),money(line.totalCents)])row.append(node('td',text));body.append(row);}table.append(head,body);scroll.append(table);parent.append(scroll);}
  function invoiceCustomerChoices(rows){
    const eligible=rows.filter(row=>row.active&&row.consent.granted);
    const counts=new Map(),key=row=>row.name.trim().toLocaleLowerCase('en-US');
    for(const row of eligible)counts.set(key(row),(counts.get(key(row))||0)+1);
    return eligible.map(row=>{
      if(counts.get(key(row))===1)return [row.id,row.name];
      const identifier=[row.company,row.phone||row.email||row.address].filter(Boolean).join(' · ');
      return [row.id,[row.name,identifier,'Record '+row.id.slice(-8)].filter(Boolean).join(' · ')];
    });
  }
  async function invoiceForm(customerId='',{requestId:draftRequestId}={}){const sequence=begin('invoice-form','invoices');formDescriptor={view:'invoice-form',customerId,requestId:draftRequestId||crypto.randomUUID()};const [current,contacts]=await Promise.all([call('/options',undefined,'GET'),call('?view=customers',undefined,'GET')]);if(!same(sequence))return;options=current;state=contacts;content.append(button('Back to invoices',()=>leave(()=>showInvoices()),'ca-button ca-back'));if(!options.taxConfigured){empty(content,'A manager must finish the register tax settings before an invoice can be created.');return;}const box=panel('Create an invoice','Choose approved products, packing or services. Use New shipment to collect postage and buy carrier labels.'),form=node('form',undefined,'ca-form'),customer=field('Customer','invoice-customer',{required:true,value:customerId,choices:[['','Choose a saved customer'],...invoiceCustomerChoices(state.customers||[])]}),due=field('Due date — optional','invoice-due',{type:'date'}),note=field('Note — optional','invoice-note',{type:'textarea',max:500}),rows=node('div',undefined,'ca-invoice-items');form.append(customer.label,rows);const editors=[];const choices=[['','Choose an item or service'],...options.items.map(item=>['item:'+item.id,item.name+' · '+money(item.unitPriceCents)+(item.trackStock?' · sell in Register':'')]),...options.services.filter(row=>row.enabled).map(row=>['service:'+row.id,row.name+' · '+money(row.unitPriceCents)+' / page'])];
    const addLine=()=>{const row=node('div',undefined,'ca-invoice-item'),pick=field('Item / service','invoice-item-'+crypto.randomUUID(),{required:true,choices}),quantity=field('Quantity / pages','invoice-quantity-'+crypto.randomUUID(),{type:'number',value:'1',required:true}),copies=field('Copies','invoice-copies-'+crypto.randomUUID(),{type:'number',value:'1',required:true});quantity.input.min=copies.input.min='1';quantity.input.step=copies.input.step='1';setCopiesEnabled(copies,false);for(const option of pick.input.options)if(!options.inventorySupported&&options.items.some(item=>item.trackStock&&option.value==='item:'+item.id))option.disabled=true;const editor={row,pick,quantity,copies};pick.input.addEventListener('change',()=>{const service=options.services.find(value=>'service:'+value.id===pick.input.value);setCopiesEnabled(copies,service?.copies);});const remove=button('Remove item',()=>{row.remove();editors.splice(editors.indexOf(editor),1);form.dispatchEvent(new Event('input',{bubbles:true}));});row.append(pick.label,quantity.label,copies.label,remove);rows.append(row);editors.push(editor);form.dispatchEvent(new Event('input',{bubbles:true}));};addLine();const add=button('+ Add another item',addLine),review=node('button','Review invoice','ca-button ca-primary');review.id='ca-review-invoice';review.type='submit';const result=node('div');result.id='ca-invoice-preview';form.append(add,due.label,note.label,review);let previewSequence=0;const invalidate=()=>{previewSequence++;result.replaceChildren();};form.addEventListener('input',invalidate);form.addEventListener('change',invalidate);form.addEventListener('submit',event=>{event.preventDefault();run(async()=>{const ownPreview=++previewSequence,payload={customerId:customer.input.value,dueDate:due.input.value,note:note.input.value.trim(),items:editors.map(editor=>{const[value,id]=editor.pick.input.value.split(':');if(value==='item')return {catalogItemId:id,quantity:count(editor.quantity.input.value)};return {serviceId:id,pages:count(editor.quantity.input.value),copies:copiesCount(editor.copies)};})},response=await call('/invoices/preview',payload);if(!same(sequence)||ownPreview!==previewSequence)return;result.replaceChildren(node('h3','Review the invoice'));
      const billTo=response.preview.customer;
      const selected=state.customers.find(row=>row.id===payload.customerId);
      if(selected&&selected.revision!==response.preview.customerRevision){
        Object.assign(selected,billTo,{revision:response.preview.customerRevision});
        const labels=new Map(invoiceCustomerChoices(state.customers));
        for(const option of customer.input.options)if(labels.has(option.value))option.textContent=labels.get(option.value);
      }
      facts(result,[['Bill to',[billTo.name,billTo.company].filter(Boolean).join(' · ')],['Billing address',billTo.address],['Contact',billTo.phone||billTo.email]]);
      lineTable(result,response.preview.lines);total(result,response.preview);result.append(node('p','Saving this invoice records an amount due. It does not record a payment or buy a shipping label.','ca-help'));const requestId=formDescriptor.requestId,save=button('Save invoice',()=>run(async()=>{
        let saved;
        try{
          saved=await call('/invoices',{...payload,requestId,staff:actor(),expectedOptionsFingerprint:response.preview.optionsFingerprint});
        }catch(error){
          if(['ACCOUNT_CHANGED','ACCOUNT_PRICES_CHANGED','ACCOUNT_CUSTOMER_CONSENT_REQUIRED'].includes(error.code))invalidate();
          throw error;
        }
        await showInvoice(saved.invoice.id);
      }), 'ca-button ca-primary');save.id='ca-save-invoice';result.append(save);});});box.append(form,result);content.append(box);}
  async function takePayment(charge,reload){if(!canUse()||!dialog.open)return;const capturedActor=actor(),sequence=generation;if(typeof openRegister!=='function')throw Error('Open the installed register to take this payment.');await openRegister({sourceType:'customer-accounts',sourceId:charge.id,returnTo:'customer-accounts',returnLabel:'Back to customer account',onPaid:async receipt=>{if(!receipt?.id)throw Error('The saved register receipt reference is missing. Open Saved sales before taking more money.');await call('/charges/'+encodeURIComponent(charge.id)+'/confirm-payment',{staff:capturedActor,saleId:receipt.id});if(same(sequence))await reload();}});}
  async function showInvoice(id){const sequence=begin('invoice','invoices'),response=await call('/invoices/'+encodeURIComponent(id),undefined,'GET');if(!same(sequence))return;currentId=id;const invoice=response.invoice,box=panel(invoice.number+' · '+invoice.customer.name);box.append(badge(paymentNames[invoice.paymentStatus],invoice.balanceCents>0));facts(box,[['Invoice date',invoice.issuedDate],['Due date',invoice.dueDate],['Customer',invoice.customer.name],['Billing address',invoice.customer.address]]);lineTable(box,invoice.lines);total(box,invoice);const balance=node('div',undefined,'ca-balance');balance.append(node('span','Remaining to pay'),node('strong',money(invoice.balanceCents)));box.append(balance,node('p','Payments are verified from saved register receipts. Refunds restore the balance. No payment checkbox is used.','ca-help'));if(['issued','void'].includes(invoice.status))box.append(button('Print invoice',()=>printInvoice(invoice)));
    if(invoice.status==='issued'&&invoice.balanceCents>0){
      const reminderNotice=()=>buildArReminderNotice({business:getContext()?.state?.settings||invoice.business||{},invoice,today:state?.aging?.asOf||state?.asOf});
      box.append(
        button('Copy payment reminder',()=>{const r=reminderNotice();if(navigator.clipboard?.writeText)navigator.clipboard.writeText(r.subject+'\n\n'+r.body).then(()=>status(`Copied "${r.heading}" reminder to clipboard.`),()=>status(r.subject));else status(r.subject);}),
        button('Print reminder notice',()=>{
          if(!same(sequence))return;
          const {heading,print}=reminderNotice();
          printDocument(heading,{business:{name:print.storeName,address:print.contactBits}},sheet=>{
            sheet.append(node('p',print.asOf),node('p','Hello '+print.customerName+','),node('p',print.lead));
            facts(sheet,print.rows);
            sheet.append(node('p',print.instructions),node('p','Thank you for your business, '+print.storeName+'.'),
              node('p','This notice reflects local saved register records. No automated message was sent.'));
          });
        })
      );
    }content.append(button('Back to invoices',()=>showInvoices(),'ca-button ca-back'),box);
    if(['issuing','voiding'].includes(invoice.status)){const waiting=panel(invoice.status==='issuing'?'Finish saving this invoice':'Finish cancelling this invoice',invoice.status==='issuing'?'Stock must be confirmed before this invoice is issued. No payment is allowed yet. Retry the saved action or ask a manager to cancel it.':'Payments are stopped while this cancellation finishes. Any saved payment must be fully refunded from its register receipt before stock can be returned.');if(invoice.status==='issuing'||manager()){const resume=button(invoice.status==='issuing'?'Finish saving invoice':'Finish cancelling invoice',()=>run(async()=>{await call('/invoices/'+id+'/resume',{staff:actor()});await showInvoice(id);}),'ca-button ca-primary');resume.id='ca-resume-invoice';waiting.append(resume);}else waiting.append(node('p','A manager must finish this cancellation.','ca-help'));content.append(waiting);}
    if(invoice.status==='issued'&&invoice.balanceCents>0){const pay=panel('Take a payment','Enter what the customer will pay now. This amount includes the tax already saved on the invoice.'),form=node('form',undefined,'ca-form'),value=field('Payment amount including tax ($)','invoice-payment-amount',{value:dollars(invoice.balanceCents),required:true,max:12});value.input.inputMode='decimal';const submit=node('button','Open register & take payment','ca-button ca-primary');submit.id='ca-pay-invoice';submit.type='submit';form.append(value.label,submit);let attempt=null;form.addEventListener('submit',event=>{event.preventDefault();run(async()=>{const grossCents=amount(value.input.value),fingerprint=JSON.stringify({id,grossCents});if(attempt?.fingerprint!==fingerprint)attempt={fingerprint,id:crypto.randomUUID()};const result=await call('/invoices/'+id+'/payment',{requestId:attempt.id,staff:actor(),grossCents});await takePayment(result.charge,()=>showInvoice(id));});});pay.append(form);content.append(pay);}
    const history=panel('Register payments & refunds');for(const charge of response.charges||[]){const row=node('div',undefined,'ca-payment-row');row.append(node('strong',money(charge.totalCents)),node('span',charge.status==='paid'?'Paid · '+charge.receiptNumber:charge.status==='refunded'?'Refunded · '+charge.receiptNumber:'Prepared amount — not paid'));if(charge.receiptNumber)row.append(button('View register receipt',()=>run(()=>openRegister({saleId:charge.saleId}))));history.append(row);}if(!response.charges?.length)empty(history,'No register payment attempts yet.');content.append(history);if(manager()&&(['issued','issuing'].includes(invoice.status))&&invoice.paidCents===0&&(invoice.invoiceFingerprint||!response.charges?.length)){const extra=node('details',undefined,'ca-panel');extra.append(node('summary','Manager: void an invoice entered in error'));const reason=field('Reason','void-reason',{required:true,max:300});extra.append(reason.label,button('Void invoice',()=>run(async()=>{if(!manager())throw Error('Unlock manager access before voiding an invoice.');await call('/invoices/'+id+'/void',{requestId:crypto.randomUUID(),staff:actor(),reason:reason.input.value.trim()});await showInvoice(id);})));content.append(extra);}}
  async function showStatement(id,{from='',to=''}={}){if(from&&to&&from>to)throw new Error('Choose a Through date on or after From.');const sequence=generation,query=new URLSearchParams();if(from)query.set('from',from);if(to)query.set('to',to);const response=await call('/customers/'+encodeURIComponent(id)+'/statement'+(query.size?'?'+query.toString():''),undefined,'GET');if(!same(sequence))return;begin('statement');currentId=id;const box=panel(response.customer.name+' · Account statement');const period=node('form',undefined,'ca-search'),start=field('From — optional','statement-from',{type:'date',value:from}),end=field('Through — optional','statement-to',{type:'date',value:to}),filter=node('button','Show these dates','ca-button');filter.type='submit';period.append(start.label,end.label,filter);period.addEventListener('submit',event=>{event.preventDefault();run(()=>showStatement(id,{from:start.input.value,to:end.input.value}));});box.append(period);facts(box,[['Opening balance',money(response.openingBalanceCents)],['Closing balance',money(response.closingBalanceCents)]]);const table=node('table',undefined,'ca-table'),head=node('thead'),row=node('tr');for(const text of ['Date','Reference','Detail','Charge','Payment','Balance'])row.append(node('th',text));head.append(row);const body=node('tbody');for(const item of response.entries){const row=node('tr');for(const text of [item.date,item.reference,item.description,item.debitCents?money(item.debitCents):'—',item.creditCents?money(item.creditCents):'—',money(item.balanceCents)])row.append(node('td',text));body.append(row);}table.append(head,body);const scroll=node('div',undefined,'ca-table-scroll');scroll.tabIndex=0;scroll.append(table);box.append(scroll,node('p',response.notice,'ca-help'),button('Print statement',()=>printStatement(response)));content.append(button('Back to customer',()=>run(()=>showCustomer(id)),'ca-button ca-back'),box);}
  async function showServices(){
    const sequence=begin('services','services'),[current,services]=await Promise.all([call('/options',undefined,'GET'),call('?view=services',undefined,'GET')]);
    if(!same(sequence))return;state=services;options=current;
    const enabled=current.services.filter(row=>row.enabled),box=panel('Print / copy / scan price','Choose the service and number of pages. Review the price before taking payment.');
    if(!enabled.length){
      empty(box,'Ask the owner to set service prices before taking an order.');
      if(manager())box.append(button('Set service prices',()=>renderSettings(),'ca-button ca-primary'));
      content.append(box);return;
    }
    if(!current.taxConfigured){
      empty(box,'Finish the approved register tax settings before pricing this service.');
      content.append(box);return;
    }
    const form=node('form',undefined,'ca-form ca-service-form'),service=field('Service','service-type',{required:true,choices:[['','Choose a service'],...enabled.map(row=>[row.id,row.name])]}),
      pages=field('Number of pages','service-pages',{type:'number',value:'1',required:true}),copies=field('Number of copies','service-copies',{type:'number',value:'1',required:true}),
      quantities=node('div',undefined,'ca-service-quantities');
    pages.input.min=copies.input.min='1';pages.input.step=copies.input.step='1';
    const show=node('button','Show price','ca-button ca-primary');show.id='ca-service-preview';show.type='submit';
    const result=node('section',undefined,'ca-quote');result.id='ca-service-price';result.setAttribute('aria-live','polite');
    let previewSequence=0;
    function resetPreview(){
      previewSequence++;
      const previewHeading=node('h3');previewHeading.append(icon('receipt',23),node('span','Price preview'));
      result.replaceChildren(previewHeading,node('p','The total and tax will appear here after you select Show price.','ca-panel-copy'));
    }
    const update=()=>{setCopiesEnabled(copies,enabled.find(row=>row.id===service.input.value)?.copies);resetPreview();};
    service.input.addEventListener('change',update);
    for(const input of [pages.input,copies.input])input.addEventListener('input',resetPreview);
    quantities.append(pages.label,copies.label);form.append(service.label,quantities,show);
    form.addEventListener('submit',event=>{
      event.preventDefault();run(async()=>{
        const ownPreview=++previewSequence,payload={serviceId:service.input.value,pages:count(pages.input.value),copies:copiesCount(copies)},
          response=await call('/services/preview',payload);
        if(!same(sequence)||ownPreview!==previewSequence)return;
        result.replaceChildren(node('h3',response.preview.name));
        facts(result,[['Before tax',money(response.preview.subtotalCents)],['Tax',money(response.preview.taxCents)]]);
        total(result,response.preview);
        const requestId=crypto.randomUUID(),save=button(response.preview.totalCents?'Take payment in register':'Save free service job',()=>run(async()=>{
          const saved=await call('/services',{...payload,requestId,staff:actor(),expectedOptionsFingerprint:response.preview.optionsFingerprint});
          await showJob(saved.charge.id);
          if(saved.charge.totalCents)await takePayment(saved.charge,()=>showJob(saved.charge.id));
        }),'ca-button ca-primary');
        save.id='ca-service-pay';result.append(save);
      });
    });
    const layout=node('div',undefined,'ca-service-layout');layout.append(form,result);box.append(layout);content.append(box);
    formDescriptor={view:'services'};update();
    if(manager())box.append(button('Manager: set service prices',()=>leave(()=>renderSettings()),'ca-button ca-service-settings'));
    if(state?.jobs?.length){
      records('Recent service jobs',state.jobs,job=>{
        const row=node('div',undefined,'ca-record'),copy=node('div',undefined,'ca-record-copy');
        copy.append(node('h4',job.name),node('p',money(job.totalCents)));
        row.append(copy,button('Open job',()=>leave(()=>run(()=>showJob(job.id)))));
        return row;
      },'No service jobs saved yet.');
    }
  }
  async function showJob(id){const sequence=begin('job','services'),job=await call('/services/'+encodeURIComponent(id),undefined,'GET');if(!same(sequence))return;currentId=id;const box=panel(job.name);facts(box,[['Before tax',money(job.subtotalCents)],['Tax',money(job.taxCents)],['Payment',job.status==='paid'?'Paid in register · '+job.receiptNumber:job.status==='no_charge'?'Explicitly free under saved prices':job.status==='refunded'?'Payment refunded':'Payment needed']]);total(box,job);if(job.status==='pending'){if(job.expiresAt<=Date.now())box.append(node('p','This price expired. Show a fresh service price before taking payment.','ca-help'));else box.append(button('Take payment in register',()=>run(()=>takePayment(job,()=>showJob(id))),'ca-button ca-primary'));}if(job.saleId)box.append(button('View register receipt',()=>run(()=>openRegister({saleId:job.saleId}))));if(job.completedAt)box.append(badge('Staff recorded this job finished · '+job.completedBy));else if(['paid','no_charge'].includes(job.status)){const done=checkbox('I actually finished this print, copy or scan job.','job-completed');box.append(done.label,button('Save job as finished',()=>run(async()=>{await call('/charges/'+id+'/complete',{requestId:crypto.randomUUID(),staff:actor(),completedConfirmed:done.input.checked});await showJob(id);}),'ca-button ca-primary'));}content.append(button('Back to print / copy / scan',()=>showServices(),'ca-button ca-back'),box);}
  async function renderSettings(){const sequence=begin('settings','services');if(!manager()){empty(content,'Unlock Store setup to change the service prices.');return;}const response=await call('?view=services',undefined,'GET');if(!same(sequence)||!manager())return;state=response;const box=panel('Printing, copying & scanning prices','Enter the customer price per page. Use 0.00 only when the service is free.'),form=node('form',undefined,'ca-form'),fields=[];for(const service of response.services){const row=node('fieldset',undefined,'ca-price-row');row.append(node('legend',service.name));const enabled=checkbox('Offer this service','enabled-'+service.id),price=field('Price per '+service.unit+' ($)','price-'+service.id,{value:dollars(service.unitPriceCents),max:12});enabled.input.checked=service.enabled;price.input.inputMode='decimal';price.input.disabled=!service.enabled;price.input.required=service.enabled;enabled.input.addEventListener('change',()=>{price.input.disabled=!enabled.input.checked;price.input.required=enabled.input.checked;});row.append(enabled.label,price.label);form.append(row);fields.push({service,enabled,price});}const save=node('button','Save service prices','ca-button ca-primary');save.id='ca-save-prices';save.type='submit';form.append(save);const requestId=crypto.randomUUID();form.addEventListener('submit',event=>{event.preventDefault();run(async()=>{if(!manager())throw Error('Manager access ended. Unlock Store setup before saving prices.');await call('/prices',{requestId,staff:actor(),expectedRevision:response.pricingRevision,services:fields.map(row=>({id:row.service.id,enabled:row.enabled.input.checked,unitPriceCents:row.price.input.value.trim()?amount(row.price.input.value):null}))});if(!same(sequence)||!manager())return;await load();await showServices();status('Service prices saved.');});});box.append(form);content.append(box);}
  function clearPrint(){
    printSheet.replaceChildren();
    printSheet.hidden=true;
    document.body.classList.remove('ca-printing');
  }
  function printDocument(title,record,render){
    if(!canUse()){expireAccess();return;}
    printSheet.replaceChildren(node('p',record.business?.name||'ToughShip','ca-print-business'),
      node('p',record.business?.address||''),node('h1',title));
    render(printSheet);
    printSheet.hidden=false;
    document.body.classList.add('ca-printing');
    try{window.print();}finally{clearPrint();}
  }
  function printInvoice(invoice){printDocument('INVOICE '+invoice.number,invoice,sheet=>{sheet.append(node('p',invoice.customer.name),node('p',invoice.customer.address),node('strong',paymentNames[invoice.paymentStatus]));facts(sheet,[['Issued',invoice.issuedDate],['Due date',invoice.dueDate]]);lineTable(sheet,invoice.lines);facts(sheet,[['Invoice total',money(invoice.totalCents)],['Paid in register',money(invoice.paidCents)],['Remaining to pay',money(invoice.balanceCents)]]);if(invoice.note)sheet.append(node('p',invoice.note));sheet.append(node('p','This invoice does not buy postage or authorize a shipping label. Payments are matched to saved ToughShip register receipts.'));});}
  function printStatement(statement){printDocument('ACCOUNT STATEMENT',statement,sheet=>{sheet.append(node('p',statement.customer.name),node('p',statement.customer.address));facts(sheet,[['Opening balance',money(statement.openingBalanceCents)],['Closing balance',money(statement.closingBalanceCents)]]);for(const item of statement.entries)sheet.append(node('p',`${item.date} · ${item.reference} · ${item.description} · ${money(item.debitCents||item.creditCents)} · balance ${money(item.balanceCents)}`));sheet.append(node('p',statement.notice));});}
  function leave(action){if(busy)return;if(!dirty){Promise.resolve(action()).catch(error);return;}pendingLeave=action;leavePanel.hidden=false;leavePanel.scrollIntoView({block:'nearest'});keepEditing.focus();}
  function suspendTask(){
    if(!dialog.open||busy)return false;
    const ordinary=['customer-form','invoice-form','services'].includes(currentView)&&formDescriptor;
    if(currentView==='settings'){suspendedTask=null;return false;}
    const inputs=ordinary?[...content.querySelectorAll('form input,form select,form textarea')]:[],fields=inputs.map(input=>({value:input.value,checked:input.checked,type:input.type})),focused=inputs.includes(document.activeElement)?document.activeElement:lastEdited;
    suspendedTask={descriptor:ordinary?structuredClone(formDescriptor):{view:currentView,id:currentId},fields,dirty:ordinary&&dirty,lineCount:currentView==='invoice-form'?content.querySelectorAll('.ca-invoice-item').length:0,focus:inputs.indexOf(focused)};
    suspending=true;dialog.close();clear();return true;
  }
  async function restoreTask(saved){
    const description=saved.descriptor;restoring=true;
    try{
      if(description.view==='customer-form')customerForm(description.customer,{requestId:description.requestId});
      else if(description.view==='invoice-form'){await invoiceForm(description.customerId,{requestId:description.requestId});for(let i=1;i<saved.lineCount;i++)[...content.querySelectorAll('button')].find(button=>button.textContent.trim()==='+ Add another item')?.click();}
      else if(description.view==='services')await showServices();
      else if(description.view==='customer'&&description.id)await showCustomer(description.id);
      else if(description.view==='invoice'&&description.id)await showInvoice(description.id);
      else if(description.view==='statement'&&description.id)await showStatement(description.id);
      else if(description.view==='job'&&description.id)await showJob(description.id);
      else if(description.view==='invoices')await showInvoices();else await showCustomers();
      if(!dialog.open||!canUse())return;
      const fields=[...content.querySelectorAll('form input,form select,form textarea')];
      saved.fields.forEach((value,index)=>{const input=fields[index];if(!input||input.type!==value.type)return;input.value=value.value;if(input.type==='checkbox')input.checked=value.checked;});
      for(const input of fields)input.dispatchEvent(new Event(input.tagName==='SELECT'?'change':'input',{bubbles:true}));
      dirty=!!saved.dirty;lastEdited=fields[saved.focus]||null;
      if(saved.fields.length)status('Your unfinished details are kept. Check the customer and review current prices before saving.');
      lastEdited?.focus({preventScroll:true});
    }finally{restoring=false;}
  }
  async function open({settings=false,tab='customers',resume,customerId}={}){if(busy)return;if(dialog.open&&dirty&&!resume){leave(()=>{dirty=false;open({settings,tab,customerId});});return;}if(!resume)suspendedTask=null;if(!dialog.open)dialog.showModal();identity.hidden=tabs.hidden=false;syncActor();title.focus();if(!local()){localOnly();return;}if(!canUse()){expireAccess();return;}const sequence=++generation;await run(async()=>{if(!await load()||!same(sequence))return;if(resume)await restoreTask(resume);else if(settings)await renderSettings();else if(customerId)await showCustomer(customerId);else if(tab==='services')await showServices();else if(tab==='invoices')await showInvoices();else await showCustomers();});}
  function clear(){dialog.dataset.ownerSettings='false';generation++;dirty=false;pendingLeave=null;lastEdited=null;formDescriptor=null;leavePanel.hidden=true;clearTimeout(managerTimer);clearTimeout(accessTimer);state=options=null;content.replaceChildren();clearPrint();clearError();status('');}
  close.addEventListener('click',()=>leave(()=>dialog.close()));dialog.addEventListener('cancel',event=>{event.preventDefault();leave(()=>dialog.close());});
  dialog.addEventListener('shipsimple:request-back',event=>{
    event.preventDefault();
    leave(event.detail.confirm);
  });
  dialog.addEventListener('close',()=>{if(!dialog.open){clear();if(suspending)suspending=false;else suspendedTask=null;}});
  for(const event of ['input','change'])content.addEventListener(event,event=>{if(!busy&&!restoring&&['customer-form','invoice-form','services','settings'].includes(currentView)&&event.target.closest('form')){dirty=true;lastEdited=event.target;}});
  document.addEventListener('shipsimple:suspend-task',event=>{if(event.detail?.dialogId===dialog.id)suspendTask();});
  document.addEventListener('shipsimple:resume-task',event=>{if(event.detail?.dialogId!==dialog.id||!suspendedTask||busy||dialog.open||!canUse()||!staffContext()?.current)return;const saved=suspendedTask;suspendedTask=null;open({resume:saved}).catch(error);});
  for(const event of ['shipsimple:manager','shipsimple:state'])document.addEventListener(event,()=>{staffAccess=null;if(!dialog.open)return;syncActor();if(!canUse())expireAccess();else{armAccess();if(!manager())hideManager();}});
  document.addEventListener('shipsimple:staff',event=>{staffAccess=event.detail||null;if(!dialog.open)return;syncActor();if(!canUse())expireAccess();else{armAccess();if(!manager())hideManager();}});
  document.addEventListener('shipsimple:owner-activity',()=>{staffAccess=null;if(dialog.open){armAccess();armOwner();}});document.addEventListener('shipsimple:staff-activity',event=>{const detail=event.detail;if(staffAccess?.current&&staffAccess.current.id===detail?.staffId&&Number.isFinite(detail?.expiresAt)&&detail.expiresAt>staffAccess.current.expiresAt)staffAccess.current.expiresAt=detail.expiresAt;if(dialog.open)armAccess();});
  return {open};
}
