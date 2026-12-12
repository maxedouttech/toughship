import {privateViewIdentity,privateViewAllowed,privateViewCurrent} from './private-view-scope.mjs';
const el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(css)n.className=css;return n;};
const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
const carriers={fedex:'FedEx',ups:'UPS',usps:'USPS',dhl:'DHL Express'};
export function initShippingOverview({api,getContext}={}){
  const sheet=el('link');sheet.rel='stylesheet';sheet.href=new URL('./shipping-overview-ui.css',import.meta.url).href;document.head.append(sheet);
  const dialog=el('dialog',undefined,'so-dialog');dialog.id='shipping-overview-dialog';dialog.setAttribute('aria-labelledby','so-title');
  const head=el('header',undefined,'so-heading'),title=el('h2','Shipping sales & costs');title.id='so-title';title.tabIndex=-1;
  const close=el('button','Close','secondary-button');close.type='button';close.id='so-close';head.append(title,close);
  const notice=el('p',undefined,'so-notice');notice.id='so-notice';notice.setAttribute('role','status');
  const error=el('p',undefined,'field-error');error.id='so-error';error.setAttribute('role','alert');error.hidden=true;
  const body=el('div');body.id='so-body';dialog.append(head,notice,error,body);document.body.append(dialog);
  let epoch=0,runId=0,busy=false,timer,access=null,report=null,url=null,viewIdentity=null,viewEmployee=null;const selections=new Map(),buttonStates=new Map();
  const state=()=>getContext?.()?.state;
  const privateState=()=>state()?{...state(),staff:access||state().staff}:null,identity=()=>privateViewIdentity(privateState()),allowed={owner:true,capability:'cost_view'},owner=()=>privateViewAllowed(privateState(),allowed);
  const current=n=>dialog.open&&epoch===n.epoch&&runId===n.run&&viewIdentity===n.identity&&privateViewCurrent(privateState(),n.identity,allowed);
  const viewChanged=()=>Object.assign(Error('The employee or owner access changed. Reopen this report with your current sign-in.'),{code:'SHIPPING_OVERVIEW_VIEW_CHANGED'});
  function remember(){const from=body.querySelector('#so-from'),to=body.querySelector('#so-to');if(viewEmployee&&from&&to){selections.delete(viewEmployee);selections.set(viewEmployee,{from:from.value,to:to.value});if(selections.size>50)selections.delete(selections.keys().next().value);}}
  function lock(value){busy=value;dialog.setAttribute('aria-busy',String(value));if(value){for(const node of body.querySelectorAll('button,input,select,textarea')){if(!buttonStates.has(node))buttonStates.set(node,node.disabled);node.disabled=true;}}else{for(const[node,disabled]of buttonStates)if(node.isConnected)node.disabled=disabled;buttonStates.clear();}}
  const say=text=>{notice.textContent=text;notice.hidden=!text;};
  function clear(){remember();epoch++;runId++;lock(false);viewIdentity=null;viewEmployee=null;report=null;body.replaceChildren();error.hidden=true;error.textContent='';if(url){URL.revokeObjectURL(url);url=null;}}
  function mask(){clearTimeout(timer);clear();say('Private shipping figures are hidden. Sign in with an authorized name and reopen this report to continue.');}
  function expire(){if(!dialog.open)return;if(owner()&&viewIdentity===identity()){arm();return;}mask();}
  function arm(){clearTimeout(timer);const until=Math.min(privateState()?.manager?.expiresAt||Infinity,privateState()?.staff?.current?.expiresAt||Infinity);if(Number.isFinite(until)&&until>Date.now())timer=setTimeout(expire,until-Date.now()+5);}
  async function call(path){const ownEpoch=epoch,key=identity();if(!owner()||viewIdentity!==key)throw viewChanged();let value;try{value=await api('/api/shipping-overview'+path,undefined,'GET',{timeoutMs:120000});}catch(error){if(ownEpoch!==epoch||key!==identity()||!owner())throw viewChanged();throw error;}if(ownEpoch!==epoch||key!==identity()||viewIdentity!==key||!owner())throw viewChanged();return value;}
  async function live(n){if(!current(n))return false;let latest;try{latest=await api('/api/session',undefined,'GET');}catch(error){if(current(n))mask();throw error;}if(!current(n))return false;if(!privateViewCurrent(latest,n.identity,allowed)){mask();return false;}return true;}
  async function run(work){
    if(busy||!owner()||viewIdentity!==identity())return;
    const own={epoch,identity:viewIdentity,run:++runId};
    lock(true);error.hidden=true;
    let focus;
    try{await work(own);}
    catch(e){
      if(!current(own)||e.code==='SHIPPING_OVERVIEW_VIEW_CHANGED')return;
      if(e.status===401||e.status===403||e.code==='SHIPPING_OVERVIEW_OWNER_REQUIRED'){mask();return;}
      if(String(e.code||'').includes('SOURCE_CHANGED')){
        report=null;body.querySelector('#so-results')?.replaceChildren();
        say('Records changed. View the updated report before downloading.');
      }else say('');
      error.textContent=e.message||'The report could not be opened. Try again.';
      error.hidden=false;
      if(!body.childElementCount)body.append(button('Retry loading report dates','so-retry',loadOptions));
      focus=body.querySelector('#so-retry,#so-view');
      dialog.scrollTop=0;body.scrollTop=0;
    }finally{
      if(current(own)){
        lock(false);
        if(focus)focus.focus({preventScroll:true});
      }
    }
  }
  function button(label,id,work,primary=false){const b=el('button',label,primary?'primary-button':'secondary-button');b.type='button';b.id=id;b.addEventListener('click',()=>run(work));return b;}
  function table(headers,rows){const wrap=el('div',undefined,'so-table-scroll'),t=el('table'),thead=el('thead'),tr=el('tr'),tbody=el('tbody');headers.forEach(h=>tr.append(el('th',h)));thead.append(tr);for(const row of rows){const r=el('tr');row.forEach(v=>r.append(el('td',v)));tbody.append(r);}t.append(thead,tbody);wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',headers[0]+' table');wrap.append(t);return wrap;}
  function totalsCard(label,cents,copy){const card=el('section',undefined,'so-total');card.append(el('h3',label),el('strong',money(cents)),el('p',copy));return card;}
  function renderReport(result,value){
    report=value;result.replaceChildren();const t=value.totals;
    result.append(el('h3','Paid shipping sales'),el('p',`${value.from} through ${value.to} · ${value.timeZone}. Refunds include all saved refunds for those sales as of ${new Date(value.generatedAt).toLocaleString(undefined,{timeZone:value.timeZone})}.`,'so-copy'));
    const cards=el('div',undefined,'so-totals');cards.append(totalsCard('Shipping after refunds',t.shippingNetCents,`${money(t.shippingGrossCents)} charged · ${money(t.shippingRefundedCents)} refunded. Packing and tax are separate.`),totalsCard('Packing after refunds',t.packingNetCents,`${money(t.packingGrossCents)} charged · ${money(t.packingRefundedCents)} refunded.`),totalsCard('Tax after refunds',t.taxNetCents,'Saved register tax on these shipping and packing lines.'));
    result.append(cards,el('p',`${t.saleCount} paid receipt${t.saleCount===1?'':'s'} · ${t.shipmentCount} shipping group${t.shipmentCount===1?'':'s'} · ${t.boxCount} physical piece${t.boxCount===1?'':'s'}.`,'so-copy'));
    const cost=el('section',undefined,'so-cost-panel');cost.append(el('h3','Check what the cost figures include'),table(['Cost evidence','Amount','Shipments'],[['Saved carrier purchase responses',money(t.carrierResponseCostCents),t.carrierResponseCostCount],['Carrier website costs entered by staff',money(t.staffReportedCostCents),t.staffReportedCostCount],['Missing a usable cost','Needs review',t.missingCostCount],['Unresolved carrier or void records','Needs review',t.unresolvedCount]]));
    cost.append(el('p',`${t.unfulfilledPaidCount} paid shipment${t.unfulfilledPaidCount===1?'':'s'} still need fulfillment. ${value.excludedLegacyOrUnpaidCount||0} legacy or unpaid record${value.excludedLegacyOrUnpaidCount===1?'':'s'} excluded.`,'so-copy'));
    cost.append(totalsCard('Shipping less recorded carrier cost',t.comparableDifferenceCents,`For ${t.comparableCount} comparable shipment${t.comparableCount===1?'':'s'} only. ${money(t.comparableShippingNetCents)} shipping after refunds less ${money(t.comparableCarrierCostCents)} recorded carrier cost.`));
    cost.append(el('p','This difference does not include packing materials, labor, overhead or final carrier invoice adjustments. A carrier void is not proof of a financial credit. Missing or unresolved costs are excluded from the difference.','so-copy'));result.append(cost);
    if(value.byCarrier?.length)result.append(el('h3','By carrier'),table(['Carrier','Shipping after refunds','Packing after refunds','Missing / unresolved costs'],value.byCarrier.map(r=>[carriers[r.carrier]||r.carrier,money(r.shippingNetCents),money(r.packingNetCents),`${r.missingCostCount} / ${r.unresolvedCount}`])));
    if(value.notices?.length){const list=el('ul',undefined,'so-copy');value.notices.forEach(n=>list.append(el('li',n)));result.append(list);}
    const details=el('details');details.append(el('summary','See the shipping records included'));const limit=100,rows=value.rows||[];details.append(table(['Paid receipt','Carrier / service','Shipping after refunds','Recorded carrier cost'],rows.slice(0,limit).map(r=>[r.receiptNumber,`${carriers[r.carrier]||r.carrier} · ${r.serviceName||'Shipment'}`,money(r.shippingNetCents),r.carrierCostCents===null?'Needs review':`${money(r.carrierCostCents)} · ${r.costBasis==='staff_reported'?'staff entered':r.costBasis==='carrier_response'?'purchase response':'needs review'}`])));if(rows.length>limit)details.append(el('p',`First ${limit} of ${rows.length} records shown. Download the CSV for every included record.`));result.append(details);
    result.append(button('Download this report (CSV)','so-download',async own=>{if(report!==value||!matchesDates(value))throw Error('View the report again before downloading.');const params=new URLSearchParams({from:value.from,to:value.to,captureFingerprint:value.captureFingerprint});const file=await call('/export?'+params);if(!current(own)||report!==value)return;if(file.captureFingerprint!==value.captureFingerprint||typeof file.csv!=='string'||new TextEncoder().encode(file.csv).length>16*1024*1024||!/^(?:toughship|shipsimple)-[a-z0-9_-]+\.csv$/i.test(file.filename))throw Error('The report file could not be checked. View the report again.');if(!await live(own)||report!==value||!matchesDates(value))return;if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(new Blob([file.csv],{type:'text/csv;charset=utf-8'}));const link=el('a');link.href=url;link.download=file.filename;link.hidden=true;document.body.append(link);if(!current(own)){link.remove();URL.revokeObjectURL(url);url=null;return;}link.click();link.remove();const old=url;setTimeout(()=>{URL.revokeObjectURL(old);if(url===old)url=null;},1000);say('The report was downloaded. No payments or carrier records were changed.');},true));
    say('Report ready. Check the cost evidence before using the figures.');
    const heading=result.querySelector('h3');
    heading.tabIndex=-1;heading.focus({preventScroll:true});heading.scrollIntoView({block:'nearest'});
  }
  function matchesDates(value){
    return body.querySelector('#so-from')?.value===value.from&&body.querySelector('#so-to')?.value===value.to;
  }
  async function loadOptions(own){
    body.replaceChildren();say('Checking the store dates…');
    const options=await call('/options');
    if(await live(own)&&current(own))renderOptions(options);
  }
  function renderOptions(options){
    body.replaceChildren();const intro=el('p',options.businessName+' · Store time zone: '+options.timeZone,'so-copy'),form=el('form'),grid=el('div',undefined,'so-date-grid');
    const from=el('input'),to=el('input');from.type=to.type='date';from.id='so-from';to.id='so-to';from.required=to.required=true;from.value=selections.get(viewEmployee)?.from??options.today.slice(0,8)+'01';to.value=selections.get(viewEmployee)?.to??options.today;
    for(const[label,input]of [['First paid-sale date',from],['Last paid-sale date',to]]){const wrap=el('label',label);wrap.append(input);grid.append(wrap);}
    const result=el('section');result.id='so-results';const view=el('button','View shipping report','primary-button');view.type='submit';view.id='so-view';form.append(grid,el('p','Choose up to one year. This report uses the original paid-sale dates. The Register daily report shows payments and refunds made on each day.','so-copy'),view);
    const changed=()=>{
      remember();epoch++;runId++;lock(false);arm();report=null;result.replaceChildren();
      to.removeAttribute('aria-invalid');to.removeAttribute('aria-describedby');error.hidden=true;say('Dates changed. View the updated report.');
    };
    form.addEventListener('input',changed);
    form.addEventListener('change',changed);
    form.addEventListener('submit',event=>{
      event.preventDefault();
      if(busy)return;
      if(from.valueAsNumber>to.valueAsNumber||to.valueAsNumber-from.valueAsNumber>=366*86400000){
        changed();say('');error.hidden=false;
        error.textContent=from.valueAsNumber>to.valueAsNumber?'The last date must be on or after the first date.':'Choose at most 366 days, including both dates.';
        to.setAttribute('aria-invalid','true');to.setAttribute('aria-describedby',error.id);to.focus();return;
      }
      run(async own=>{
        result.replaceChildren();report=null;say('Reading the saved shipping receipts and costs…');
        const value=await call('?'+new URLSearchParams({from:from.value,to:to.value}));
        if(!await live(own)||!current(own))return;
        if(!matchesDates(value))throw Error('The report dates changed. View the selected dates again.');
        renderReport(result,value);
      });
    });
    body.append(intro,form,result);if(busy)lock(true);
    say('Choose the dates, then view the report.');
  }
  async function open(){if(dialog.open)dialog.close();clear();viewIdentity=identity();viewEmployee=privateState()?.staff?.current?.id||null;dialog.showModal();title.focus();if(!state()){say('Open this report in the installed Windows app.');return;}if(!owner()){expire();return;}arm();await run(loadOptions);}
  close.addEventListener('click',()=>{clearTimeout(timer);clear();say('');dialog.close();});dialog.addEventListener('close',()=>{if(!dialog.open){clearTimeout(timer);clear();say('');}});dialog.addEventListener('cancel',clear);document.addEventListener('shipsimple:owner-activity',()=>{access=null;expire();});for(const e of ['shipsimple:state','shipsimple:manager'])document.addEventListener(e,()=>{access=null;expire();});document.addEventListener('shipsimple:staff',e=>{access=e.detail||null;expire();});return {open};
}
