import {icon} from './counter-icons.mjs';
import {formatMoney} from './quote-core.mjs';
import {privateViewIdentity,privateViewCurrent} from './private-view-scope.mjs';

const el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(css)n.className=css;return n;};
const money=value=>Number.isSafeInteger(value)?formatMoney(value):'Not recorded';
const knownStock=item=>Number.isSafeInteger(item?.stockQuantity)&&(item.trackStock===true||item.retired===true);
const number=value=>Number.isFinite(value)?new Intl.NumberFormat('en-US',{maximumFractionDigits:3}).format(value):'—';
const KINDS={overview:'Sales summary',daily:'Sales by day',categories:'Sales by category / item type',registers:'Sales by register',payments:'Payment totals',refunds:'Refund details',items:'Retail item sales',item:'One item’s history',stock:'Stock & reorder',movements:'Stock history'};
const PRESETS=[['today','Today'],['week','This week'],['month','This month'],['custom','Custom dates']];
const GROUPS={sales:['overview','daily','categories','registers','payments','refunds'],items:['items','item'],stock:['stock','movements']};
const ITEM_FILTERS=['item','movements'];
const groupFor=kind=>Object.keys(GROUPS).find(group=>GROUPS[group].includes(kind))||'sales';
const reportItemLabel=item=>item.name+(item.barcode?' · '+item.barcode:'')+(item.retired?' · retired':item.active===false?' · stopped':'');
export function matchReportItem(catalog,query){
 const term=String(query||'').trim().toLocaleLowerCase('en-US');if(!term)return null;
 const exactLabel=catalog.filter(item=>reportItemLabel(item).toLocaleLowerCase('en-US')===term);if(exactLabel.length===1)return exactLabel[0];
 const exactBarcode=catalog.filter(item=>[item.barcode,...(item.extraBarcodes||[])].some(code=>code&&String(code).toLocaleLowerCase('en-US')===term));if(exactBarcode.length===1)return exactBarcode[0];if(exactBarcode.length)return null;
 const exactName=catalog.filter(item=>item.name.toLocaleLowerCase('en-US')===term);return exactName.length===1?exactName[0]:null;
}
const dates=(today,preset)=>{if(preset==='month')return {from:today.slice(0,8)+'01',to:today};if(preset==='week'){const date=new Date(today+'T12:00:00Z');date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));return {from:date.toISOString().slice(0,10),to:today};}return {from:today,to:today};};

export function initReportHub({api,getContext,onUnlock,openShipping,openBookkeeping,openMailbox,openCloseout}={}){
 const sheet=el('link');sheet.rel='stylesheet';sheet.href='./reports-hub-ui.css';document.head.append(sheet);
 const dialog=el('dialog',undefined,'rh-dialog');dialog.id='reports-hub-dialog';dialog.setAttribute('aria-labelledby','rh-title');
 const head=el('header',undefined,'rh-head'),title=el('h2','Reports');title.id='rh-title';title.tabIndex=-1;const close=button('Close',()=>dialog.close(),'rh-close');close.id='rh-close';head.append(title,close);
 const message=el('p',undefined,'rh-message');message.id='rh-message';message.setAttribute('role','status');message.hidden=true;
 const body=el('div',undefined,'rh-body');body.id='rh-body';dialog.append(head,message,body);document.body.append(dialog);
 let epoch=0,sequence=0,storeChange=0,busy=false,access=null,timer,report=null,meta=null,catalog=null,itemQuery=null,url=null,controller=null,view='home',viewBinding=null,filters={kind:'overview',from:'',to:'',stationId:'all',itemId:'',lowStockOnly:false,offset:0,limit:100},preset='today',comparisonIdentity=null,comparisonFilters={days:7,stationId:'all'};
 const context=()=>getContext?.()?.state;
 const sessionBinding=(state,staff=state?.staff)=>JSON.stringify([staff?.enabled,staff?.signInRequired,staff?.current?.id,staff?.current?.signInKey||staff?.current?.signedInAt,staff?.current?.role,staff?.current?.authVersion,staff?.permissionPolicy?.revision,staff?.permissions||[],state?.station?.id,state?.manager?.unlocked,state?.manager?.leaseId,staff?.ownerUnlocked]);
 const binding=()=>sessionBinding(context(),access||context()?.staff);
 const comparisonState=()=>access?{...context(),staff:access}:context();
 function permitted(){const state=context(),staff=access||state?.staff,owner=state?.manager;if(!state||staff?.signInRequired)return false;const person=staff?.current;if(person&&Number.isFinite(person.expiresAt)&&person.expiresAt<=Date.now())return false;if(!staff?.permissionPolicy&&owner?.unlocked===true&&(!owner.expiresAt||owner.expiresAt>Date.now())&&staff?.ownerUnlocked!==false)return true;return staff?.enabled===true&&Number.isFinite(person.expiresAt)&&person.expiresAt>Date.now()&&staff.permissions?.includes('reports');}
 const current=token=>dialog.open&&epoch===token&&viewBinding!==null&&viewBinding===binding()&&permitted()&&document.body.dataset.staffEntryRequired!=='true'&&(comparisonIdentity===null||privateViewCurrent(comparisonState(),comparisonIdentity,{capability:'reports'}));
 function say(text,error=false){message.textContent=text||'';message.hidden=!text;message.classList.toggle('rh-error',error);message.setAttribute('role',error?'alert':'status');}
 function button(text,action,css='',picture){const node=el('button',undefined,'rh-button '+css);node.type='button';if(picture)node.append(icon(picture,22));node.append(el('span',text));node.addEventListener('click',action);return node;}
 function field(label,id,type='text'){const wrap=el('label',label,'rh-field'),input=el(type==='select'?'select':'input');input.id=id;if(type!=='select')input.type=type;wrap.append(input);return {wrap,input};}
 function clear(){epoch++;sequence++;controller?.abort();controller=null;busy=false;report=null;comparisonIdentity=null;viewBinding=null;catalog=null;itemQuery=null;meta=null;body.replaceChildren();if(url){URL.revokeObjectURL(url);url=null;}dialog.setAttribute('aria-busy','false');document.documentElement.classList.remove('reports-hub-print');}
 function showAccessChanged(){const options={kind:filters.kind,itemId:filters.itemId||undefined};clearTimeout(timer);clear();view='changed';body.append(el('h3','Open reports again'),el('p','The sign-in or owner access changed. The earlier report and download are hidden.','rh-copy'),button('Open reports',()=>open(options),'rh-primary','chart'));say('Check the signed-in name, then open a fresh report. Your store records have not changed.');}
 function reflectAccess(){if(!dialog.open)return;if(!permitted()||document.body.dataset.staffEntryRequired==='true')showLocked();else if(viewBinding!==null&&(viewBinding!==binding()||comparisonIdentity!==null&&!privateViewCurrent(comparisonState(),comparisonIdentity,{capability:'reports'})))showAccessChanged();else arm();}
 function showLocked(){clear();view='locked';body.append(el('h3','Reports are locked'),el('p','Sign in as a supervisor, or unlock Store settings with the owner PIN. Your store records have not changed.','rh-copy'));if(onUnlock)body.append(button('Unlock reports',()=>{const options={itemId:filters.itemId||undefined,kind:filters.kind};dialog.close();onUnlock(options);},'rh-primary','lock'));say('Report amounts and downloads are hidden until access is unlocked.');}
 function arm(){clearTimeout(timer);const state=context(),deadlines=[state?.manager?.expiresAt,(access||state?.staff)?.current?.expiresAt].filter(value=>Number.isFinite(value)&&value>Date.now());if(deadlines.length)timer=setTimeout(reflectAccess,Math.min(...deadlines)-Date.now()+5);}
 function parameters(extra={}){const value={...filters,...extra},params=new URLSearchParams({kind:value.kind,from:value.from,to:value.to,stationId:value.kind==='stock'?'all':value.stationId,offset:String(value.offset),limit:String(value.limit)});if(value.itemId)params.set('itemId',value.itemId);if(value.kind==='stock'&&value.lowStockOnly)params.set('lowStockOnly','1');return params;}
 async function call(params){return api('/api/register/retail-reports?'+params,undefined,'GET',{signal:controller?.signal,timeoutMs:120000});}
 function lockBody(){for(const node of body.querySelectorAll('button,input,select')){if(!node.hasAttribute('data-rh-disabled'))node.dataset.rhDisabled=String(node.disabled);node.disabled=true;}}
 async function run(action){if(busy||!permitted())return;if(viewBinding===null||viewBinding!==binding()){showAccessChanged();return;}const token=epoch,request=++sequence;busy=true;dialog.setAttribute('aria-busy','true');say('Reading saved records…');lockBody();controller=new AbortController();try{await action(token);}catch(error){if(!dialog.open||token!==epoch)return;if(!current(token)){reflectAccess();return;}if(error.status===401||error.status===403){showLocked();return;}if(String(error.code||'').includes('CHANGED')){report=null;body.querySelector('#rh-results')?.replaceChildren();toggleExports(false);}say(error.message||'The report could not be opened. Try again.',true);}finally{if(request===sequence&&token===epoch){if(!current(token)){reflectAccess();return;}busy=false;dialog.setAttribute('aria-busy','false');for(const node of body.querySelectorAll('[data-rh-disabled]')){node.disabled=node.dataset.rhDisabled==='true';delete node.dataset.rhDisabled;}toggleExports(!!report);arm();}}}
 function setMeta(value){meta={today:value.today||meta?.today||value.filters.to,timeZone:value.timeZone,businessName:value.businessName,stations:value.stations||[]};if(!filters.from){filters.from=value.filters.from;filters.to=value.filters.to;}}
 async function initialize(token){const initial=await call(new URLSearchParams({kind:'overview'}));if(!current(token))return;setMeta(initial);renderHome(initial);say('Choose a report. Nothing here changes sales or stock.');}
 function renderHome(today){view='home';report=null;comparisonIdentity=null;body.replaceChildren();title.textContent='Reports';body.append(el('h3','What would you like to see?','rh-main-title'),el('p',(meta?.businessName||'Your store')+' · Sales, stock and item history.','rh-copy'));
  if(today?.summary){const strip=el('section',undefined,'rh-totals rh-home-totals');strip.setAttribute('aria-label','Today’s totals');strip.append(total('Today’s sales after refunds',today.summary.netSalesCents),total('Today’s tax after refunds',today.summary.netTaxCents),total('Payments collected after refunds',today.summary.netCollectedCents));body.append(strip);}body.append(el('p','Report dates follow your store’s calendar ('+(meta?.timeZone||'store time zone')+').','rh-home-calendar'));
  body.append(el('p','Today is still in progress. Compare completed days to see two full calendar periods.','rh-copy'),button('Compare completed days',showComparison,'rh-back','chart'));
  if(openCloseout){const choice=button('Close the day',()=>{dialog.close();openCloseout();},'rh-back','register');choice.id='rh-close-the-day';choice.title='Review cash drawer counts and saved card payment totals';body.append(choice);}
  const zBtn=button('End-of-shift Z-report & drawer counter',()=>{dialog.close();document.dispatchEvent(new CustomEvent('shipsimple:zreport-open'));},'rh-back','register');zBtn.id='rh-z-report';body.append(zBtn);
  const grid=el('div',undefined,'rh-choices');for(const [label,copy,picture,kind]of [['Sales summary','Sales, refunds, tax, daily totals and payment types.','chart','overview'],['Store analytics dashboard','Visual revenue trends, carrier package share and peak-hour heatmap.','chart','analytics'],['Retail item sales','See which products sold and open any item’s history.','barcode','items'],['One item’s history','Choose a product to see its sales and refunds.','history','item'],['Stock & reorder','See current quantities and products running low.','packing','stock'],['Stock history','See stock added, sold, returned or adjusted.','document','movements'],['Other business reports','Shipping costs, drop-off commissions, bookkeeping and mailbox tools.','tools','other']]){const choice=button(label,()=>kind==='other'?renderOther():kind==='analytics'?(dialog.close(),document.dispatchEvent(new CustomEvent('shipsimple:analytics-open'))):show(kind),'rh-choice',picture);choice.append(el('small',copy));choice.dataset.reportKind=kind;choice.id='rh-choice-'+kind;grid.append(choice);}body.append(grid);
 }
 function total(label,cents){const part=el('div',undefined,'rh-total');part.append(el('span',label),el('strong',money(cents)));return part;}
 function back(){return button('Back to all reports',()=>run(async token=>{const initial=await call(new URLSearchParams({kind:'overview'}));if(current(token))renderHome(initial);}),'rh-back','back');}
 function renderOther(){view='other';report=null;title.textContent='Other business reports';body.replaceChildren(back(),el('h3','More reports for the store','rh-main-title'));const marginAction=()=>showMargin();const marginBtn=button('Gross margin & COGS (owner)',marginAction,'rh-choice','chart');marginBtn.id='rh-choice-margin';marginBtn.append(el('small','Recorded catalog cost of goods sold, gross profit and margin % by item.'));body.append(marginBtn);const commBtn=button('Drop-off commissions (Access Point / HAL)',()=>showDropoffCommission(),'rh-choice','parcels');commBtn.id='rh-choice-dropoff-commission';commBtn.append(el('small','Reconcile UPS Access Point, FedEx HAL, USPS and DHL drop-offs & returns with configurable per-package payout rates.'));body.append(commBtn);const choices=[['Shipping sales & costs','See postage income, saved carrier costs and amounts that need review.',openShipping,'truck'],['Carrier bills','Owner: compare imported carrier invoice charges with saved shipments.',()=>document.dispatchEvent(new CustomEvent('shipsimple:carrier-billing-open')),'document'],['Bookkeeping exports','Prepare the existing records for your bookkeeper.',openBookkeeping,'document'],['Mailbox reports & tools','Open mailbox rentals, renewals and customer records.',openMailbox,'mailbox']];for(const[label,copy,action,picture]of choices){if(!action)continue;const b=button(label,()=>{dialog.close();action();},'rh-choice',picture);b.append(el('small',copy));body.append(b);}say('These open the store’s existing protected tools.');}
 async function showDropoffCommission(){
  if(busy||!permitted())return;
  view='dropoff-commission';report=null;title.textContent='Drop-off commissions';
  body.replaceChildren(back());
  const todayVal=meta?.today||new Date().toISOString().slice(0,10);
  const fromVal=todayVal.slice(0,8)+'01',toVal=todayVal;
  const form=el('form',undefined,'rh-controls');form.id='rh-comm-controls';
  const grid=el('div',undefined,'rh-filter-grid');
  const fromF=field('From','rh-comm-from','date'),toF=field('Through','rh-comm-to','date');
  fromF.input.value=fromVal;toF.input.value=toVal;fromF.input.required=toF.input.required=true;
  const upsF=field('UPS rate ($/pkg)','rh-comm-ups','number');upsF.input.step='0.05';upsF.input.min='0';upsF.input.value='1.00';
  const fedexF=field('FedEx rate ($/pkg)','rh-comm-fedex','number');fedexF.input.step='0.05';fedexF.input.min='0';fedexF.input.value='1.00';
  const uspsF=field('USPS rate ($/pkg)','rh-comm-usps','number');uspsF.input.step='0.05';uspsF.input.min='0';uspsF.input.value='0.50';
  const dhlF=field('DHL rate ($/pkg)','rh-comm-dhl','number');dhlF.input.step='0.05';dhlF.input.min='0';dhlF.input.value='1.00';
  grid.append(fromF.wrap,toF.wrap,upsF.wrap,fedexF.wrap,uspsF.wrap,dhlF.wrap);
  form.append(grid);
  const rateParams=extra=>{
    const p=new URLSearchParams({
      from:fromF.input.value,
      to:toF.input.value,
      rate_ups:String(Math.round((Number(upsF.input.value)||0)*100)),
      rate_fedex:String(Math.round((Number(fedexF.input.value)||0)*100)),
      rate_usps:String(Math.round((Number(uspsF.input.value)||0)*100)),
      rate_dhl:String(Math.round((Number(dhlF.input.value)||0)*100)),
      ...extra
    });
    return p;
  };
  const actions=el('div',undefined,'rh-actions');
  const viewBtn=button('Reconcile commissions',()=>{},'rh-primary','chart');viewBtn.type='submit';viewBtn.id='rh-comm-view';
  const csvBtn=button('Download commission CSV',()=>run(async token=>{
    const value=await api('/api/reports/dropoff-commission?'+rateParams({format:'csv'}),undefined,'GET',{signal:controller?.signal});
    if(!current(token))return;
    if(url)URL.revokeObjectURL(url);
    url=URL.createObjectURL(new Blob([value.csv],{type:'text/csv;charset=utf-8'}));
    const link=el('a');link.href=url;link.download=value.filename;document.body.append(link);link.click();link.remove();
    say('Drop-off commission CSV downloaded.');
  }),'','download');csvBtn.id='rh-comm-download';csvBtn.disabled=true;
  actions.append(viewBtn,csvBtn);form.append(actions);
  const result=el('section');result.id='rh-results';
  const loadComm=()=>run(async token=>{
    const data=await api('/api/reports/dropoff-commission?'+rateParams({}),undefined,'GET',{signal:controller?.signal});
    if(!current(token))return;
    report=data;csvBtn.disabled=false;
    result.replaceChildren();
    result.append(el('h3','Carrier drop-off & Access Point reconciliation','rh-result-title'),el('p',`${data.filters.from} through ${data.filters.to} · ${data.timeZone}`,'rh-result-scope'));
    const s=data.summary,strip=el('div',undefined,'rh-totals');
    const pkgCard=el('div',undefined,'rh-total');pkgCard.append(el('span','Total drop-off & return packages'),el('strong',number(s.totalPackages)));
    const splitCard=el('div',undefined,'rh-total');splitCard.append(el('span','Drop-offs / Prepaid returns'),el('strong',`${number(s.totalDropoffPackages)} / ${number(s.totalReturnPackages)}`));
    const handedCard=el('div',undefined,'rh-total');handedCard.append(el('span','Handed off to carrier'),el('strong',`${number(s.totalHandedOverPackages)} (${number(s.totalInStorePackages)} in store)`));
    strip.append(pkgCard,splitCard,handedCard,total('Estimated carrier payout',s.totalEstimatedPayoutCents));
    result.append(strip);
    result.append(table(
      ['Carrier','Program','Drop-offs','Returns','Total pkgs','Handed off','Rate / pkg','Est. payout'],
      data.rows.map(r=>[r.carrierName,r.program,number(r.dropoffPackages),number(r.returnPackages),number(r.totalPackages),number(r.handedOverPackages),money(r.rateCents),money(r.estimatedPayoutCents)])
    ));
    if(data.daily?.length){
      result.append(el('h4','Daily package volume','rh-result-title'));
      result.append(table(
        ['Date','UPS','FedEx','USPS','DHL','Total pkgs','Est. payout'],
        data.daily.map(d=>[d.date,number(d.ups),number(d.fedex),number(d.usps),number(d.dhl),number(d.totalPackages),money(d.estimatedPayoutCents)])
      ));
    }else{
      result.append(el('div','No drop-offs or prepaid returns recorded for these dates yet.','rh-empty'));
    }
    const details=el('details',undefined,'rh-details');details.append(el('summary','How drop-off commissions are reconciled'));for(const note of data.notices||[])details.append(el('p',note));result.append(details);
    say('Drop-off commission reconciliation ready.');
  });
  form.addEventListener('submit',event=>{event.preventDefault();if(form.reportValidity())loadComm();});
  body.append(form,result);
  await loadComm();
 }
 async function showMargin(){
  if(busy||!permitted())return;
  view='margin';report=null;title.textContent='Gross margin & COGS';
  body.replaceChildren(back());
  const fromVal=filters.from||meta?.today||'',toVal=filters.to||meta?.today||'';
  const form=el('form',undefined,'rh-controls');form.id='rh-margin-controls';
  const grid=el('div',undefined,'rh-filter-grid'),fromF=field('From','rh-margin-from','date'),toF=field('Through','rh-margin-to','date');
  fromF.input.value=fromVal;toF.input.value=toVal;fromF.input.required=toF.input.required=true;
  grid.append(fromF.wrap,toF.wrap);form.append(grid);
  const actions=el('div',undefined,'rh-actions');
  const viewBtn=button('View gross margin',()=>{},'rh-primary','chart');viewBtn.type='submit';viewBtn.id='rh-margin-view';
  const csvBtn=button('Download margin CSV',()=>run(async token=>{
    const params=new URLSearchParams({from:fromF.input.value,to:toF.input.value,format:'csv'});
    const value=await api('/api/reports/margin?'+params,undefined,'GET',{signal:controller?.signal});
    if(!current(token))return;
    if(url)URL.revokeObjectURL(url);
    url=URL.createObjectURL(new Blob([value.csv],{type:'text/csv;charset=utf-8'}));
    const link=el('a');link.href=url;link.download=value.filename;document.body.append(link);link.click();link.remove();
    say('Gross margin CSV downloaded.');
  }),'','download');csvBtn.id='rh-margin-download';csvBtn.disabled=true;
  actions.append(viewBtn,csvBtn);form.append(actions);
  const result=el('section');result.id='rh-results';
  const loadMargin=()=>run(async token=>{
    const params=new URLSearchParams({from:fromF.input.value,to:toF.input.value});
    const data=await api('/api/reports/margin?'+params,undefined,'GET',{signal:controller?.signal});
    if(!current(token))return;
    report=data;csvBtn.disabled=false;
    result.replaceChildren();
    result.append(el('h3','Recorded-cost gross margin','rh-result-title'),el('p',`${data.filters.from} through ${data.filters.to} · ${data.timeZone}`,'rh-result-scope'));
    const s=data.summary,strip=el('div',undefined,'rh-totals');
    strip.append(total('Known-cost revenue',s.knownCostRevenueCents),total('Recorded COGS',s.knownCogsCents),total('Known gross profit',s.knownGrossProfitCents));
    const pctCard=el('div',undefined,'rh-total');pctCard.append(el('span','Gross margin %'),el('strong',s.knownMarginBasisPoints===null?'Not comparable':(s.knownMarginBasisPoints/100).toFixed(2)+'%'));strip.append(pctCard);
    result.append(strip);
    if(s.unknownCostRevenueCents)result.append(el('p',`Excluded from margin %: ${money(s.unknownCostRevenueCents)} revenue (${number(s.unknownUnits)} units) had no recorded catalog cost at sale time (e.g. postage, services, or blank cost).`,'rh-copy'));
    if(!data.rows?.length){result.append(el('div','No sales or refunds found for these dates.','rh-empty'));}
    else{result.append(table(['Item','Category','Net units','Net revenue','Recorded COGS','Gross profit','Margin %'],data.rows.map(r=>[r.name,r.category,number(r.netUnits),money(r.netRevenueCents),r.knownUnits||r.knownCogsCents?money(r.knownCogsCents):'Unknown',r.knownUnits||r.knownCogsCents?money(r.knownGrossProfitCents):'Unknown',r.knownMarginBasisPoints===null?'—':(r.knownMarginBasisPoints/100).toFixed(2)+'%'])));}
    const details=el('details',undefined,'rh-details');details.append(el('summary','How recorded-cost margin is calculated'));for(const note of data.notices||[])details.append(el('p',note));result.append(details);
    say('Gross margin report ready.');
  });
  form.addEventListener('submit',event=>{event.preventDefault();if(form.reportValidity())loadMargin();});
  body.append(form,result);
  await loadMargin();
 }
 function itemField(){
  const items=catalog||[],found=items.find(row=>row.id===filters.itemId),isStockHistory=filters.kind==='movements';
  const label=el('label',isStockHistory?'Find an item by name or barcode (optional)':'Find an item by name or barcode','rh-field rh-item-field'),input=el('input');
  input.id='rh-item-search';input.type='search';input.autocomplete='off';input.disabled=catalog===null;
  input.placeholder=catalog===null?'Choose View report to load item names':'Type an item name or scan its barcode';
  input.value=itemQuery??(found?reportItemLabel(found):filters.itemId?'Saved item '+filters.itemId:'');
  input.setAttribute('list','rh-item-options');const options=el('datalist');options.id='rh-item-options';
  for(const item of items){const option=el('option');option.value=reportItemLabel(item);options.append(option);}
  label.append(input,options);
  input.addEventListener('input',()=>{
   itemQuery=input.value;
   const exact=matchReportItem(items,itemQuery);
   filters.itemId=exact?.id||'';filters.offset=0;
   if(exact)changed('Selected '+exact.name+'. Choose View report.');
   else if(isStockHistory&&!itemQuery.trim())changed('Choose View report to see stock history for all items.');
   else changed('Choose an item from the list or scan its full barcode.');
  });
  return label;
 }
 function renderControls(){view='report';report=null;comparisonIdentity=null;title.textContent=KINDS[filters.kind];body.replaceChildren(back());const form=el('form',undefined,'rh-controls');form.id='rh-controls';const group=groupFor(filters.kind),kind=field('Report','rh-kind','select');for(const value of GROUPS[group])kind.input.append(new Option(KINDS[value],value));kind.input.value=filters.kind;kind.input.addEventListener('change',()=>show(kind.input.value));form.append(kind.wrap);
  const presets=el('div',undefined,'rh-presets');presets.setAttribute('aria-label','Report dates');for(const[id,label]of PRESETS){const select=button(label,()=>{preset=id;if(id==='custom'){presets.querySelectorAll('button').forEach(n=>n.setAttribute('aria-pressed',String(n.dataset.preset===id)));body.querySelector('#rh-from')?.focus();return;}Object.assign(filters,dates(meta.today,id),{offset:0});renderControls();loadReport();});select.dataset.preset=id;select.setAttribute('aria-pressed',String(preset===id));select.disabled=filters.kind==='stock';presets.append(select);}form.append(presets);
  const dateGrid=el('div',undefined,'rh-filter-grid'),from=field('From','rh-from','date'),to=field('Through','rh-to','date'),station=field('Register','rh-station','select');from.input.value=filters.from;to.input.value=filters.to;from.input.required=to.input.required=true;station.input.append(new Option('All registers','all'));for(const entry of meta.stations||[])if(entry.id!=='all')station.input.append(new Option(entry.name,entry.id));if(![...station.input.options].some(n=>n.value==='unassigned'))station.input.append(new Option('Before register setup','unassigned'));station.input.value=filters.kind==='stock'?'all':filters.stationId;for(const input of [from.input,to.input,station.input])input.disabled=filters.kind==='stock';
  for(const input of [from.input,to.input])input.addEventListener('change',()=>{filters.from=from.input.value;filters.to=to.input.value;filters.offset=0;preset='custom';presets.querySelectorAll('button').forEach(n=>n.setAttribute('aria-pressed',String(n.dataset.preset==='custom')));changed('Dates changed. Choose View report.');});station.input.addEventListener('change',()=>{filters.stationId=station.input.value;filters.offset=0;changed('Register changed. Choose View report.');});dateGrid.append(from.wrap,to.wrap,station.wrap);form.append(dateGrid);
  if(ITEM_FILTERS.includes(filters.kind))form.append(itemField());if(filters.kind==='stock'){const check=el('label',undefined,'rh-check'),input=el('input');input.type='checkbox';input.id='rh-low-stock';input.checked=filters.lowStockOnly;input.addEventListener('change',()=>{filters.lowStockOnly=input.checked;filters.offset=0;changed('Stock filter changed. Choose View report.');});check.append(input,el('span','Only items running low'));form.append(check,el('p','These are current stock counts for the whole store. Date and register filters do not show past stock levels.','rh-copy'));}
  const actions=el('div',undefined,'rh-actions'),submit=button('View report',()=>{},'rh-primary','chart');submit.id='rh-view';submit.type='submit';const csv=button('Download spreadsheet (CSV)',download,'','download');csv.id='rh-download';csv.disabled=true;const print=button('Print this page',printReport,'','printer');print.id='rh-print';print.disabled=true;actions.append(submit,csv,print);form.append(actions);form.addEventListener('submit',event=>{event.preventDefault();if(form.reportValidity())loadReport();});body.append(form);const results=el('section');results.id='rh-results';body.append(results);toggleExports(false);if(busy)lockBody();
 }
 const comparisonParameters=extra=>new URLSearchParams({days:String(comparisonFilters.days),stationId:comparisonFilters.stationId,...extra});
 async function comparisonCall(extra={}){return api('/api/register/retail-reports/comparison?'+comparisonParameters(extra),undefined,'GET',{signal:controller?.signal,timeoutMs:120000});}
 function comparisonPercent(value){return value.percentBasisPoints===null?'Not comparable':number(value.percentBasisPoints/100)+'%';}
 async function showComparison(){if(busy||!permitted())return;comparisonIdentity=privateViewIdentity(comparisonState());view='comparison';report=null;title.textContent='Compare completed periods';body.replaceChildren(back());const form=el('form',undefined,'rh-controls rh-comparison-controls');form.id='rh-comparison-controls';
  const days=field('Completed days','rh-comparison-days','select');for(const[n,label]of [[1,'Yesterday / Previous day'],[7,'Last 7 completed days / Previous 7'],[30,'Last 30 completed days / Previous 30']])days.input.append(new Option(label,String(n)));days.input.value=String(comparisonFilters.days);
  const station=field('Register','rh-comparison-station','select');station.input.append(new Option('All registers','all'));for(const row of meta?.stations||[])station.input.append(new Option(row.name,row.id));if(![...station.input.options].some(n=>n.value==='unassigned'))station.input.append(new Option('Before register setup','unassigned'));if(![...station.input.options].some(n=>n.value===comparisonFilters.stationId))comparisonFilters.stationId='all';station.input.value=comparisonFilters.stationId;
  for(const input of [days.input,station.input])input.addEventListener('change',()=>{comparisonFilters={days:Number(days.input.value),stationId:station.input.value};changed('Choices changed. Choose View comparison.');});const grid=el('div',undefined,'rh-comparison-fields');grid.append(days.wrap,station.wrap);form.append(grid,el('p','Both periods end before today. Dates follow your store calendar, including daylight-saving changes.','rh-copy'));
  const actions=el('div',undefined,'rh-actions'),viewButton=button('View comparison',()=>{},'rh-primary','chart');viewButton.id='rh-comparison-view';viewButton.type='submit';const downloadButton=button('Download comparison (CSV)',downloadComparison,'','download');downloadButton.id='rh-download';downloadButton.disabled=true;actions.append(viewButton,downloadButton);form.append(actions);form.addEventListener('submit',event=>{event.preventDefault();loadComparison();});body.append(form);const result=el('section');result.id='rh-results';body.append(result);dialog.scrollTop=0;await loadComparison();
 }
 async function loadComparison(){await run(async token=>{const selected=JSON.stringify(comparisonFilters),change=storeChange,value=await comparisonCall();if(!current(token)||selected!==JSON.stringify(comparisonFilters))return;if(change!==storeChange){changed('Saved records changed. Choose View comparison again.');return;}renderComparison(value);});}
 function renderComparison(value){if(value.kind!=='comparison'||value.periodMode!=='completed_calendar_days'||value.current?.complete!==true||value.prior?.complete!==true)throw Error('The two completed periods could not be checked.');report=value;setMeta(value);const result=body.querySelector('#rh-results');result.replaceChildren();result.append(el('h3','Two completed calendar periods','rh-result-title'),el('p',`Current: ${value.current.from} through ${value.current.to} · Previous: ${value.prior.from} through ${value.prior.to} · ${value.timeZone}`,'rh-result-scope'),el('p','Today is still in progress and is excluded. Equal calendar spans are not adjusted for opening hours or holidays.','rh-copy'));
  const entries=[['Sales after refunds','netSalesCents'],['Tax after refunds','netTaxCents'],['Money after refunds','netCollectedCents']];result.append(table(['Measure','Current period','Previous period','Change','Change (%)'],entries.map(([label,key])=>[label,money(value.current.summary[key]),money(value.prior.summary[key]),money(value.changes[key].deltaCents),comparisonPercent(value.changes[key])])));
  const chart=el('figure',undefined,'rh-comparison-chart');chart.append(el('figcaption','Sales after refunds, before tax. The centre line is $0.00.','rh-copy'));const maximum=Math.max(1,Math.abs(value.current.summary.netSalesCents),Math.abs(value.prior.summary.netSalesCents));for(const[label,amount,style]of [['Current',value.current.summary.netSalesCents,'current'],['Previous',value.prior.summary.netSalesCents,'prior']]){const row=el('div',undefined,'rh-comparison-bar-row');row.append(el('strong',label),el('span',money(amount)));const track=el('div',undefined,'rh-comparison-track'),bar=el('span',undefined,'rh-comparison-bar '+style),width=Math.abs(amount)/maximum*50;track.setAttribute('aria-hidden','true');bar.style.width=width+'%';bar.style.left=(amount<0?50-width:50)+'%';track.append(bar);row.append(track);chart.append(row);}result.append(chart);
  result.append(el('h4','Daily values','rh-result-title'),table(['Current day','Previous day','Current sales','Previous sales','Sales change'],value.rows.map(row=>[row.current.date,row.prior.date,money(row.current.netSalesCents),money(row.prior.netSalesCents),money(row.changes.netSalesCents.deltaCents)])),el('p','The spreadsheet contains these exact daily values and the full control totals. Percent is not comparable when the previous amount is zero or negative.','rh-page-note'));
  const details=el('details',undefined,'rh-details');details.append(el('summary','What this comparison includes'));for(const note of value.notices||[])details.append(el('p',note));result.append(details);toggleExports(true);say('Comparison ready.');
 }
 async function downloadComparison(){if(report?.kind!=='comparison')return;await run(async token=>{const shown=report,identity=comparisonIdentity,value=await comparisonCall({format:'csv',captureFingerprint:shown.captureFingerprint});if(!current(token)||report!==shown||identity!==comparisonIdentity)return;if(typeof value.csv!=='string'||new TextEncoder().encode(value.csv).length>32*1024*1024||!/^[A-Za-z0-9._-]+\.csv$/.test(value.filename||''))throw Error('The comparison spreadsheet could not be checked. View it again.');const live=await api('/api/session',undefined,'GET',{signal:controller?.signal});if(!current(token)||report!==shown||identity!==comparisonIdentity)return;if(!privateViewCurrent(live,identity,{capability:'reports'})){showAccessChanged();return;}if(url)URL.revokeObjectURL(url);const downloadUrl=URL.createObjectURL(new Blob([value.csv],{type:'text/csv;charset=utf-8'}));url=downloadUrl;const link=el('a');link.href=downloadUrl;link.download=value.filename;document.body.append(link);if(current(token)){link.click();say('Comparison downloaded.');}link.remove();setTimeout(()=>{URL.revokeObjectURL(downloadUrl);if(url===downloadUrl)url=null;},1000);});}
 function changed(message){report=null;body.querySelector('#rh-results')?.replaceChildren();toggleExports(false);say(message);}
 function toggleExports(ready){for(const id of ['rh-download','rh-print']){const node=document.getElementById(id);if(node&&dialog.contains(node)){if(node.hasAttribute('data-rh-disabled'))node.dataset.rhDisabled=String(!ready);node.disabled=busy||!ready;}}}
 async function show(kind,itemId){if(busy)return;if(kind!==filters.kind||itemId!==undefined)itemQuery=null;filters={...filters,kind,offset:0,itemId:itemId??(ITEM_FILTERS.includes(kind)?filters.itemId:'')};if(kind!=='stock')filters.lowStockOnly=false;renderControls();dialog.scrollTop=0;await run(readReport);}
 function itemSelectionIssue(){
  if(!ITEM_FILTERS.includes(filters.kind)||catalog===null||filters.itemId)return '';
  if(itemQuery?.trim())return filters.kind==='movements'?'Choose an item from the list or clear the search to see all items.':'Choose an item from the list or scan its full barcode.';
  if(filters.kind==='item')return catalog.length?'Choose an item, then choose View report.':'There are no active items to choose. You can open earlier item sales from Retail item sales.';
  return '';
 }
 async function loadReport(){const issue=itemSelectionIssue();if(issue){say(issue,true);body.querySelector('#rh-item-search')?.focus();return;}await run(readReport);}
 async function readReport(token){
  if(catalog===null&&ITEM_FILTERS.includes(filters.kind)){
   const value=await call(new URLSearchParams({kind:'item-options'}));
   if(!current(token))return;
   if(!Array.isArray(value.items))throw Error('Item names could not be loaded. Choose View report to try again.');
   catalog=value.items;
   renderControls();
  }
  const issue=itemSelectionIssue();if(issue){say(issue,true);return;}
  const snapshot=JSON.stringify(filters),change=storeChange,value=await call(parameters());
  if(!current(token)||snapshot!==JSON.stringify(filters))return;
  if(change!==storeChange){report=null;body.querySelector('#rh-results')?.replaceChildren();say('Store records changed while this report was opening. Choose View report again.');return;}
  setMeta(value);renderResult(value);
 }
 function table(headers,rows){const wrap=el('div',undefined,'rh-table-wrap'),table=el('table'),head=el('thead'),tr=el('tr'),tbody=el('tbody');for(const label of headers){const th=el('th',label);th.scope='col';tr.append(th);}head.append(tr);for(const cells of rows){const row=el('tr');for(const cell of cells){const td=el('td');if(cell instanceof Node)td.append(cell);else td.textContent=String(cell??'');row.append(td);}tbody.append(row);}table.append(head,tbody);wrap.append(table);return wrap;}
 function itemLink(row){const b=button(row.name||'Saved item',()=>show('item',row.id),'rh-item-link');b.dataset.itemReport=row.id;return b;}
 function metricsRows(rows,key){return rows.map(row=>[key(row),number(row.netUnits),money(row.soldSubtotalCents),money(row.refundedSubtotalCents),money(row.netSalesCents),money(row.netTaxCents)]);}
 function renderResult(value){report=value;const result=body.querySelector('#rh-results');if(!result)return;result.replaceChildren();title.textContent=KINDS[value.kind];const printTitle=el('div',undefined,'rh-print-heading');printTitle.append(el('h1',value.businessName||'ShipSimple'),el('h2',KINDS[value.kind]));result.append(printTitle,el('h3',value.item?.name||KINDS[value.kind],'rh-result-title'));
  const isStock=value.kind==='stock',scope=(meta.stations||[]).find(row=>row.id===value.filters.stationId)?.name||(value.filters.stationId==='unassigned'?'Before register setup':'All registers');result.append(el('p',isStock?'Current shared stock':`${value.filters.from} through ${value.filters.to} · ${scope} · ${value.timeZone}`,'rh-result-scope'),el('p','Snapshot taken '+new Date(value.capturedAt).toLocaleString(undefined,{timeZone:value.timeZone})+' · '+value.timeZone,'rh-page-note'));
  if(!isStock&&value.filters.to===value.today)result.append(el('p','This period includes today so far. Today is not a complete calendar day.','rh-copy'));
  const summary=value.summary||{},totals=el('div',undefined,'rh-totals');if(isStock){for(const[label,text]of [['Counted items',number(summary.trackedItemCount)],['Items running low',number(summary.lowStockItemCount)],['Units in stock',number(summary.inventoryUnits)]]){const card=el('div',undefined,'rh-total');card.append(el('span',label),el('strong',text));totals.append(card);}}else if(value.kind!=='movements')totals.append(total('Sales after refunds',summary.netSalesCents),total('Tax after refunds',summary.netTaxCents),total('Money after refunds',summary.netCollectedCents));if(totals.childElementCount)result.append(totals);
  if(!isStock&&value.kind!=='movements')result.append(el('p',`${number(summary.salesCount)} paid sales · ${number(summary.refundCount)} refunds · ${number(summary.unitsSold)} units sold · ${number(summary.unitsRefunded)} units refunded`,'rh-copy'));
  const rows=value.rows||[];if(!rows.length)result.append(el('div',isStock?(filters.lowStockOnly?'No items are running low.':'No saved inventory items match this report.'):'No matching sales, refunds or stock changes for these choices. Try a wider date range.','rh-empty'));
  else if(['overview','daily'].includes(value.kind))result.append(table(['Day','Net units','Sales before refunds','Refunds before tax','Sales after refunds','Tax after refunds'],metricsRows(rows,row=>row.date)));
  else if(value.kind==='items')result.append(table(['Item','Net units','Sales before refunds','Refunds before tax','Sales after refunds','Tax after refunds'],metricsRows(rows,itemLink)));
  else if(['categories','registers'].includes(value.kind))result.append(table([value.kind==='categories'?'Category / item type':'Register','Net units','Sales before refunds','Refunds before tax','Sales after refunds','Tax after refunds'],metricsRows(rows,row=>row.name)));
  else if(value.kind==='payments')result.append(table(['Payment type','Money received','Refunds returned','Money after refunds','Sales','Refunds'],rows.map(row=>[({cash:'Cash',check:'Check',card:'Card'})[row.method]||row.method,money(row.collectedCents),money(row.refundedCents),money(row.netCollectedCents),number(row.salesCount),number(row.refundCount)])));
  else if(value.kind==='refunds')result.append(table(['Refund date','Receipt','Register','Reason','Before tax','Tax','Returned'],rows.map(row=>[row.localDate,row.receiptNumber,row.stationName,row.reason,money(row.subtotalCents),money(row.taxCents),money(row.totalCents)])));
  else if(value.kind==='item')result.append(table(['Date','What happened','Item name on receipt','Receipt','Register','Units','Before tax','Tax','Total'],rows.map(row=>[row.localDate,row.type==='refund'?'Refund':'Sale',row.nameAtSale||value.item?.name||'Saved item',row.receiptNumber,row.stationName,number(row.quantity),money(row.subtotalCents),money(row.taxCents),money(row.totalCents)])));
  else if(value.kind==='stock')result.append(table(['Item','Barcode','Count now','Reorder at','Selling price','Status'],rows.map(row=>[itemLink(row),row.barcode||'—',knownStock(row)?number(row.stockQuantity):'Not counted',row.trackStock?number(row.reorderPoint):'—',money(row.unitPriceCents),row.retired?'Retired — stock kept':row.active===false?'Stopped':row.lowStock?'Running low':'Selling now'])));
  else if(value.kind==='movements')result.append(table(['Date','Item','Barcode','Before','Change','New count','What happened','Reason','Employee','Register'],rows.map(row=>[row.localDate,row.name,row.barcode||'—',Number.isSafeInteger(row.previousQuantity)?number(row.previousQuantity):'Not recorded',(row.quantityDelta>0?'+':'')+number(row.quantityDelta),Number.isSafeInteger(row.quantity)?number(row.quantity):'Not recorded',({sale:'Sold',refund:'Returned',manual:'Stock count changed',adjustment:'Stock count changed',opening_stock:'Opening stock',stock_count:'Stock count changed',stock_import:'Inventory import',receiving:'Delivery received',purchase:'Delivery received',purchase_receipt:'Delivery received',invoice_issue:'Reserved for invoice',invoice_void:'Invoice reservation released'})[row.kind]||row.kind,row.reason||'Not recorded',row.employeeName||'Not recorded',row.stationName||'Not recorded'])));
  if(value.item){const detail=el('section',undefined,'rh-item-summary');detail.append(el('h3',value.item.historicalOnly?'Saved item history':value.item.retired?'Retired item details':'Current item details'),el('p',(value.item.barcode?'Barcode: '+value.item.barcode+' · ':'')+(value.item.retailCategoryName||value.item.category||'Saved item')));if(value.item.historicalOnly)detail.append(el('p','This item is no longer in the item list. Its original receipts remain here; current stock and selling price are not available.'));else detail.append(el('p',value.item.retired?(knownStock(value.item)?number(value.item.stockQuantity)+' '+(value.item.stockQuantity===1?'unit':'units')+' kept for review. Restore the original item before selling it again.':'Retired. Original receipts and stock history are kept.'):value.item.trackStock?`${number(value.item.stockQuantity)} currently in stock · reorder at ${number(value.item.reorderPoint)}`:'Stock is not counted for this item.'),el('p',(value.item.retired?'Last saved selling price: ':'Current selling price: ')+money(value.item.unitPriceCents)));result.append(detail);}
  const detail=el('details',undefined,'rh-details');detail.append(el('summary','Discounts & what the totals mean'));if(!isStock&&value.kind!=='movements')detail.append(el('p',`Discounts on these sales: ${money(summary.discountCents)}. Discount portion of refunds: ${money(summary.refundDiscountCents)}. Net discounts: ${money(summary.netDiscountCents)}.`));for(const text of value.notices||[])detail.append(el('p',text));result.append(detail);
  const start=value.filters.offset||0,count=rows.length,totalRows=value.rowCount||0;result.append(el('p',count?`${start+1}–${start+count} of ${totalRows} rows. The spreadsheet includes every matching row; printing includes this page.`:'No rows to show.','rh-page-note'));if(start>0||value.hasMore){const pager=el('div',undefined,'rh-pagination');const prev=button('Previous page',()=>pageRows(Math.max(0,start-filters.limit)),'','back'),next=button('Next page',()=>pageRows(start+filters.limit),'','next');prev.disabled=start===0;next.disabled=!value.hasMore;pager.append(prev,next);result.append(pager);}toggleExports(true);say('Report ready.');
 }
 async function pageRows(offset){if(!report)return;const fingerprint=report.captureFingerprint;await run(async token=>{const params=parameters({offset});if(fingerprint)params.set('captureFingerprint',fingerprint);const value=await call(params);if(current(token)&&report?.captureFingerprint===fingerprint){filters.offset=offset;renderResult(value);}});}
 async function download(){if(!report)return;await run(async token=>{const shown=report,params=parameters();params.set('format','csv');if(shown.captureFingerprint)params.set('captureFingerprint',shown.captureFingerprint);const value=await call(params);if(!current(token)||report!==shown)return;if(typeof value.csv!=='string'||new TextEncoder().encode(value.csv).length>32*1024*1024||!/^[A-Za-z0-9._-]+\.csv$/.test(value.filename||''))throw Error('The spreadsheet file could not be checked. View this report again.');const live=await api('/api/session',undefined,'GET',{signal:controller?.signal});if(!current(token)||report!==shown)return;if(sessionBinding(live)!==viewBinding){showAccessChanged();return;}if(!current(token))return;if(url)URL.revokeObjectURL(url);const downloadUrl=URL.createObjectURL(new Blob([value.csv],{type:'text/csv;charset=utf-8'}));url=downloadUrl;const link=el('a');link.href=downloadUrl;link.download=value.filename;document.body.append(link);if(current(token)){link.click();say('Spreadsheet downloaded.');}link.remove();setTimeout(()=>{URL.revokeObjectURL(downloadUrl);if(url===downloadUrl)url=null;},1000);});}
 function printReport(){if(!report||busy||!current(epoch))return;document.documentElement.classList.add('reports-hub-print');try{window.print();}finally{document.documentElement.classList.remove('reports-hub-print');}}
 async function open(options={}){clear();access=null;filters={kind:KINDS[options.kind]?options.kind:(options.itemId?'item':'overview'),from:'',to:'',stationId:'all',itemId:options.itemId||'',lowStockOnly:false,offset:0,limit:100};preset='today';if(!dialog.open)dialog.showModal();dialog.scrollTop=0;title.textContent='Reports';title.focus({preventScroll:true});if(!context()){body.append(el('p','Reports run in the installed Windows app.','rh-copy'));return;}if(!permitted()){showLocked();return;}viewBinding=binding();arm();const opened=epoch;await run(async token=>{await initialize(token);if(current(token)&&(options.itemId||options.kind)){renderControls();await readReport(token);}});if(current(opened)&&!meta)body.append(button('Try again',()=>open(options),'rh-primary','chart'));}
 close.addEventListener('keydown',event=>{if(event.key==='Escape')dialog.close();});dialog.addEventListener('close',()=>{if(dialog.open)return;clearTimeout(timer);clear();say('');});dialog.addEventListener('cancel',()=>{clearTimeout(timer);clear();});
 for(const name of ['shipsimple:state','shipsimple:manager'])document.addEventListener(name,()=>{access=null;reflectAccess();});document.addEventListener('shipsimple:staff',event=>{access=event.detail;reflectAccess();});document.addEventListener('shipsimple:staff-entry',event=>{if(event.detail?.required&&dialog.open)showLocked();});document.addEventListener('shipsimple:shared-update',event=>{if(dialog.open&&(event.detail?.domains||[]).some(value=>['all','register','inventory-purchasing','shipments'].includes(value))){storeChange++;if(report){toggleExports(false);report=null;say('Store records changed. View the report again before printing or downloading.');}}});
 document.addEventListener('shipsimple:item-report',event=>{if(event.detail?.itemId)open({itemId:event.detail.itemId});});document.addEventListener('shipsimple:stock-report-open',()=>open({kind:'movements'}));return {open};
}
