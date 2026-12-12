import {privateViewIdentity,privateViewAllowed,privateViewCurrent} from './private-view-scope.mjs';
const el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(css)n.className=css;return n;};
const money=n=>Number.isSafeInteger(n)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100):'Needs review';
const names={invoice:'Invoice',invoice_void:'Invoice voided',charge:'Payment amount prepared',service:'Service charge',payment:'Payment recorded',refund:'Refund recorded'};

/** Read-only original viewer: never opens/moves/populates the active Register. */
export function initAccountCustomerHistory({api,getContext}={}){
 const css=el('link');css.rel='stylesheet';css.href=new URL('./account-customer-history-ui.css',import.meta.url).href;document.head.append(css);
 const dialog=el('dialog',undefined,'ca-dialog ach-dialog');dialog.id='account-history-dialog';dialog.setAttribute('aria-labelledby','account-history-title');
 const header=el('header',undefined,'ca-heading'),title=el('h2','Customer history');title.id='account-history-title';title.tabIndex=-1;
 const close=el('button','Close','ca-button');close.type='button';close.id='account-history-close';header.append(title,close);
 const status=el('p','','ca-help');status.id='account-history-status';status.setAttribute('role','status');const body=el('div',undefined,'ach-body');dialog.append(header,status,body);document.body.append(dialog);
 let epoch=0,sequence=0,active=null,busy=false,focusBefore=null,staffOverride=null,timer;
 const state=()=>{const s=getContext()?.state;return s&&staffOverride?{...s,staff:staffOverride}:s;};
 const allowed=()=>!!state()&&document.body.dataset.hubOffline!=='true'&&privateViewAllowed(state(),{capability:'counter'});
 const current=own=>dialog.open&&active===own&&epoch===own.epoch&&allowed()&&privateViewCurrent(state(),own.key,{capability:'counter'});
 const button=(label,work)=>{const n=el('button',label,'ca-button');n.type='button';n.addEventListener('click',()=>{try{Promise.resolve(work()).catch(()=>{});}catch{}});return n;};
 function mask(){epoch++;sequence++;active=null;busy=false;clearTimeout(timer);body.replaceChildren();status.textContent='';dialog.removeAttribute('aria-busy');if(dialog.open)dialog.close();}
 function privacy(){if(active&&!current(active))mask();clearTimeout(timer);const expires=state()?.staff?.current?.expiresAt;if(active&&Number.isFinite(expires))timer=setTimeout(privacy,Math.max(1,Math.min(expires-Date.now()+5,2147483647)));}
 async function fresh(own){if(!current(own))return false;const live=await api('/api/session',undefined,'GET');return current(own)&&privateViewCurrent(live,own.key,{capability:'counter'});}
 async function load(own,{offset=0,originalKind,originalId}={}){
  if(busy||!current(own))return;const run=++sequence;busy=true;dialog.setAttribute('aria-busy','true');status.textContent='Opening original linked records…';
  for(const n of body.querySelectorAll('button,input'))n.disabled=true;
  try{
   if(!await fresh(own)){if(current(own)&&run===sequence)mask();return;}const query=new URLSearchParams(own.range||{});if(offset)query.set('offset',String(offset));if(own.data?.source)query.set('source',own.data.source);if(originalKind){query.set('originalKind',originalKind);query.set('originalId',originalId);}
   const data=await api('/api/customer-accounts/customers/'+encodeURIComponent(own.id)+'/history?'+query,undefined,'GET');
   if(!current(own)||run!==sequence)return;if(!await fresh(own)){if(current(own)&&run===sequence)mask();return;}if(!current(own)||run!==sequence)return;
   own.data=data;own.range={from:data.range.from,to:data.range.to};status.textContent='';render(own);
  }catch(error){
   if(current(own)&&run===sequence){
    status.textContent=error.message||'The original records could not be checked. Keep this view and try again.';
    body.replaceChildren();
    if(own.range)body.append(rangeForm(own));
    body.append(latestButton(own));
   }
  }
  finally{if(current(own)&&run===sequence){busy=false;dialog.setAttribute('aria-busy','false');for(const n of body.querySelectorAll('button,input'))n.disabled=false;}}
 }
 function facts(parent,entries){const list=el('dl',undefined,'ca-facts');for(const[label,value]of entries){const row=el('div');row.append(el('dt',label),el('dd',value));list.append(row);}parent.append(list);}
 function lines(parent,rows){const table=el('table',undefined,'ach-lines'),head=el('tr');for(const text of ['Item','Quantity','Tax','Total'])head.append(el('th',text));const thead=el('thead');thead.append(head);const tbody=el('tbody');for(const line of rows){const tr=el('tr');for(const value of [line.name,line.quantity,money(line.taxCents),money(line.totalCents)])tr.append(el('td',value));tbody.append(tr);}table.append(thead,tbody);parent.append(table);}
 function latestButton(own){
  return button('Show latest history',()=>{
   own.data=null;
   own.range=null;
   return load(own);
  });
 }
 function rangeForm(own){
  const form=el('form',undefined,'ca-search');
  function dateField(key,label){
   const field=el('input'),wrap=el('label',label);
   field.type='date';field.id='account-history-'+key;
   field.value=own.range[key];
   wrap.htmlFor=field.id;wrap.append(field);form.append(wrap);
   return field;
  }
  const from=dateField('from','From'),to=dateField('to','Through');
  const show=el('button','Show history','ca-button');
  show.type='submit';form.append(show);
  form.addEventListener('submit',event=>{
   event.preventDefault();
   if(!current(own)||busy)return;
   if(from.value&&to.value&&(from.value>to.value||to.valueAsNumber-from.valueAsNumber>365*86400000)){
    status.textContent=from.value>to.value?'Choose a Through date on or after From.':'Choose a date range of 366 days or fewer.';
    to.focus();
    return;
   }
   own.range={from:from.value,to:to.value};own.data=null;
   void load(own);
  });
  return form;
 }
 function render(own){
  if(!current(own))return;const data=own.data;body.replaceChildren();title.textContent=data.detail?'Original '+(data.detail.kind==='service'?'service record':data.detail.kind):data.customer.name+' — History';
  body.append(el('p',data.coverage.description,'ca-help'));if(!data.customer.active)body.append(el('p','No new work for this archived customer. These are saved historical records.','ca-badge is-attention'));
  if(data.detail){const detail=data.detail;body.append(button('Back to history',()=>load(own,{offset:data.page.offset})));facts(body,[['Reference',detail.receiptNumber||detail.number||detail.name||detail.id],['Original total',money(detail.totalCents)],['Status',detail.status||'Recorded paid receipt']]);
   if(detail.lines)lines(body,detail.lines);
   if(detail.kind==='receipt'){const section=el('section',undefined,'ca-panel');section.append(el('h3','This customer’s linked charge'),el('p','Other lines above remain part of the original mixed receipt. They are not assigned to this customer.','ca-help'));for(const charge of detail.linkedCharges)facts(section,[['Original charge ID',charge.chargeId],['Original line ID',charge.lineId],['Linked amount',money(charge.totalCents)]]);section.append(el('h3','Refunds for these linked charges'));for(const refund of detail.refunds)section.append(el('p',money(refund.linkedAmountCents)+' — '+refund.id));if(!detail.refunds.length)section.append(el('p','No recorded refund for these linked charges.'));body.append(section);}return;
  }
  body.append(rangeForm(own),el('p','Dates use '+data.range.timeZone+'. Choose up to 366 days. Opening a record does not change your unfinished sale.','ca-help'));
  const list=el('div',undefined,'ca-list');for(const row of data.rows){const card=el('article',undefined,'ca-record'),text=el('div');text.append(el('strong',names[row.kind]||'Original record'),el('p',row.reference),el('p',money(row.amountCents)+' · '+new Intl.DateTimeFormat('en-US',{timeZone:data.range.timeZone,dateStyle:'medium',timeStyle:'short'}).format(row.at)),el('p',row.status==='confirmation_pending'?'Payment recorded; account confirmation pending':row.status.replaceAll('_',' ')));card.append(text,button('Open original '+(row.original.kind==='service'?'service record':row.original.kind),()=>load(own,{offset:data.page.offset,originalKind:row.original.kind,originalId:row.original.id})));list.append(card);}if(!data.rows.length)list.append(el('p','No linked account activity found for these dates. Shipping and mailbox history are in their own tools.','ca-empty'));body.append(list,el('p','Showing '+(data.rows.length?data.page.offset+1:0)+'–'+(data.page.offset+data.rows.length)+' of '+data.page.total+' linked entries in this range.','ca-help'));
  const pages=el('div',undefined,'ca-actions');if(data.page.offset)pages.append(button('Previous records',()=>load(own,{offset:Math.max(0,data.page.offset-100)})));if(data.page.hasMore)pages.append(button('More records',()=>load(own,{offset:data.page.nextOffset})));pages.append(latestButton(own));body.append(pages);
 }
 async function open(customerId){if(!allowed())return;mask();focusBefore=document.activeElement;const own={id:customerId,key:privateViewIdentity(state()),epoch:++epoch,range:null,data:null};active=own;title.textContent='Customer history';dialog.showModal();title.focus();privacy();await load(own);}
 close.addEventListener('click',mask);dialog.addEventListener('cancel',event=>{event.preventDefault();mask();});dialog.addEventListener('close',()=>{if(dialog.open)return;if(active)mask();if(focusBefore?.isConnected&&!document.querySelector('dialog[open]'))focusBefore.focus({preventScroll:true});});
 for(const name of ['shipsimple:state','shipsimple:manager'])document.addEventListener(name,()=>{staffOverride=null;privacy();});document.addEventListener('shipsimple:staff',event=>{staffOverride=event.detail||null;privacy();});document.addEventListener('shipsimple:staff-needed',mask);
 document.addEventListener('shipsimple:shared-update',event=>{if(active&&event.detail?.domains?.some(d=>['all','customer-accounts','register'].includes(d)))status.textContent='Saved records changed. Choose Show latest history before opening another record.';});window.addEventListener('pagehide',mask);
 return {open};
}
