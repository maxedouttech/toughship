import {icon} from './counter-icons.mjs';
import {formatMoney} from './quote-core.mjs';
const el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(css)n.className=css;return n;};
const GROUPS=[['letters','Letters & cards','envelope'],['flat-rate','USPS flat-rate boxes','parcel'],['extras','Extra services','check'],['international','International letters','international']];
const date=v=>{const d=new Date(v);return Number.isFinite(d.getTime())?d.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):'Not checked';};
const searchTerms=value=>value.toLowerCase().match(/\p{N}+(?:\.\p{N}+)?|\p{L}+/gu)||[];
function matches(row,words){
 const terms=searchTerms([row.label,row.notes,row.service].join(' '));
 return words.every(word=>/^\p{N}/u.test(word)?terms.includes(word):terms.some(term=>term.startsWith(word)));
}
let instance;
export const openPostagePrices=()=>instance?.open();
export function initPostagePrices({api,getContext}={}){
 if(instance)return instance;const css=el('link');css.rel='stylesheet';css.href=new URL('./postage-prices-ui.css',import.meta.url).href;document.head.append(css);
 const dialog=el('dialog',undefined,'postage-prices-dialog');dialog.id='postage-prices-dialog';dialog.setAttribute('aria-labelledby','postage-prices-title');const header=el('header'),title=el('div');title.append(el('p','A QUICK PRICE GUIDE','pp-kicker'));const h=el('h2','Postage prices');h.id='postage-prices-title';title.append(h);const close=el('button','Back to counter','secondary-button');close.type='button';close.id='postage-prices-close';header.append(title,close);
 const intro=el('p','USPS public retail prices, with your store’s shipping price guide alongside. Actual package prices still come from Find prices.','pp-intro'),status=el('p',undefined,'pp-status');status.id='postage-prices-status';status.setAttribute('role','status');
 const updateRow=el('div',undefined,'pp-update-row'),update=el('button',undefined,'secondary-button pp-update'),updateLabel=el('span','Update USPS prices');
 update.type='button';update.id='postage-prices-update';update.setAttribute('aria-describedby',status.id);update.append(icon('refresh',20),updateLabel);updateRow.append(status,update);
 const tabs=el('div',undefined,'pp-tabs');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Type of postage');const buttons=[];let group='letters',data=null,generation=0,poll,ticks=0;
 for(const[id,label,picture]of GROUPS){const b=el('button');b.type='button';b.dataset.group=id;b.append(icon(picture,21),el('span',label));b.addEventListener('click',()=>{group=id;search.value='';render();});tabs.append(b);buttons.push(b);}
 const search=el('input');search.id='postage-prices-search';search.type='search';search.placeholder='Search all postage prices';search.setAttribute('aria-label','Search all postage prices');search.addEventListener('input',render);
 const scope=el('p',undefined,'field-hint');scope.id='postage-search-scope';scope.hidden=true;scope.setAttribute('role','status');
 const content=el('div',undefined,'pp-content'),notes=el('div',undefined,'pp-notes');notes.append(el('strong','A guide, not a shipping quote'),el('p','The store column applies your saved shipping markup, minimum and shipment fee once to that row. It is before tax and packing. Retail stamp items keep their own saved register price. Extra-service fees must be combined with eligible postage; they are not separate shipment prices.'));
 const other=el('section',undefined,'pp-carriers');other.append(el('h3','FedEx, UPS & DHL'),el('p','Prices depend on the address, service, all boxes and your carrier account. Enter the shipment once, then use Find prices to compare the actual available quotes.'));
 const source=el('a','Open the official USPS price list ↗');source.href='https://pe.usps.com/text/dmm300/Notice123.htm';source.target='_blank';source.rel='noopener noreferrer';const scrollBody=el('section',undefined,'pp-body');scrollBody.tabIndex=0;scrollBody.setAttribute('role','region');scrollBody.setAttribute('aria-labelledby','postage-prices-title');scrollBody.append(intro,updateRow,tabs,search,scope,content,notes,other,source);dialog.append(header,scrollBody);document.body.append(dialog);
 function render(){
  const words=searchTerms(search.value),searching=words.length>0;
  for(const b of buttons)b.setAttribute('aria-pressed',String(!searching&&b.dataset.group===group));
  content.replaceChildren();scope.hidden=true;scope.textContent='';if(!data)return;
  const rows=data.rows.filter(row=>searching?matches(row,words):row.group===group);
  if(searching){scope.textContent=rows.length+' '+(rows.length===1?'match':'matches')+' across all postage categories.';scope.hidden=false;}
  if(!rows.length){content.append(el('p','No matching prices. Try the mail type, box size or service name.','pp-empty'));return;}
  const table=el('table'),head=el('thead'),tr=el('tr');
  for(const text of ['Mail or service','USPS retail','Store shipping guide']){const th=el('th',text);th.scope='col';tr.append(th);}
  head.append(tr);
  const body=el('tbody');
  for(const r of rows){const row=el('tr'),label=el('th'),price=el('td',formatMoney(r.priceCents),'pp-money'),retail=el('td',r.kind==='fee'?'Added to postage':r.storePriceCents===null?'Set store prices':formatMoney(r.storePriceCents),'pp-money');label.scope='row';label.append(el('strong',r.label),el('small',r.notes));row.append(label,price,retail);body.append(row);}
  table.append(head,body);content.append(table);
 }
 function show(value,{requested=false}={}){
  if(!value.referenceOnly||!Array.isArray(value.rows))throw Error('The price guide could not be checked.');
  data=value;
  const details=`USPS retail · effective ${date(value.effectiveDate+'T12:00:00')} · checked ${date(value.checkedAt)}.`;
  let note='Saved for quick use, including when offline.';
  if(value.refreshing)note='Checking USPS for updates…';
  else if(value.message)note=value.message;
  else if(requested)note=value.nextEffectiveDate?'USPS check complete. Showing the current saved prices.':'USPS check complete. Your price guide is up to date.';
  else if(value.stale)note='Saved guide — verify the current USPS price before quoting.';
  if(value.nextEffectiveDate)note+=' A newer list is published for '+date(value.nextEffectiveDate+'T12:00:00')+'.';
  status.classList.toggle('pp-warning',!!value.message||value.stale);
  status.textContent=details+' '+note;
  setUpdateState(value.refreshing);
  render();
 }
 function setUpdateState(checking){
  update.disabled=!!checking;
  updateLabel.textContent=checking?'Checking USPS…':'Update USPS prices';
 }
 async function load(own){
  try{
   const value=await api('/api/postage-prices',undefined,'GET');
   if(own!==generation||!dialog.open)return;
   show(value);
   if(value.refreshing&&ticks++<10)poll=setTimeout(()=>load(own),1200);
   else setUpdateState(false);
  }catch(e){
   if(own!==generation||!dialog.open)return;
   status.classList.add('pp-warning');status.textContent=e.message||'The price guide is unavailable. Use the official USPS price list.';
   setUpdateState(false);
  }
 }
 update.addEventListener('click',async()=>{
  if(update.disabled||!dialog.open)return;
  const own=++generation;clearTimeout(poll);setUpdateState(true);
  status.classList.remove('pp-warning');status.textContent='Checking the official USPS price list…';
  try{
   const value=await api('/api/postage-prices/refresh',{},'POST',{timeoutMs:15000});
   if(own!==generation||!dialog.open)return;
   show(value,{requested:true});
  }catch{
   if(own!==generation||!dialog.open)return;
   status.classList.add('pp-warning');
   status.textContent=data?'USPS could not be checked. The saved prices are still shown.':'USPS could not be checked. Use the official USPS price list.';
  }finally{
   if(own===generation&&dialog.open)setUpdateState(false);
  }
 });
 async function open(){clearTimeout(poll);const state=getContext()?.state;if(!state||state.staff?.signInRequired)throw Error('Sign in before opening the price guide.');const own=++generation;data=null;ticks=0;search.value='';render();update.hidden=!!state.practice;setUpdateState(true);status.classList.remove('pp-warning');status.textContent='Opening the saved price guide…';dialog.showModal();scrollBody.scrollTop=0;h.focus();await load(own);}h.tabIndex=-1;
 close.addEventListener('click',()=>dialog.close());dialog.addEventListener('close',()=>{if(dialog.open)return;generation++;clearTimeout(poll);data=null;content.replaceChildren();});document.addEventListener('shipsimple:staff-needed',()=>{if(dialog.open)dialog.close();});
 return instance={open};
}
