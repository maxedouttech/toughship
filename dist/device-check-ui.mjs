import {icon} from './counter-icons.mjs';

const el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(css)n.className=css;return n;};
const button=(text,action,primary=false)=>{const n=el('button',text,'dc-button'+(primary?' dc-primary':''));n.type='button';n.addEventListener('click',action);return n;};
const STORAGE='shipsimple-device-checks-v1';
export function initDeviceCheck({api,getContext,openPrinterSetup,openDrawer}={}){
 const css=el('link');css.rel='stylesheet';css.href='./device-check-ui.css';document.head.append(css);
 const dialog=el('dialog',undefined,'dc-dialog');dialog.id='device-check-dialog';dialog.setAttribute('aria-labelledby','device-check-title');
 const header=el('header',undefined,'dc-heading'),title=el('h2','Check this register’s devices');title.id='device-check-title';title.tabIndex=-1;
 const close=button('Back to counter',finish);close.id='dc-close';header.append(title,close);
 const intro=el('p',undefined,'dc-intro'),message=el('p',undefined,'dc-message');message.id='dc-message';message.setAttribute('role','status');message.hidden=true;
 const body=el('div',undefined,'dc-body'),print=el('section',undefined,'dc-print-sample');print.id='dc-print-sample';print.hidden=true;dialog.append(header,intro,message,body,print);document.body.append(dialog);
 let busy=false,printers=[],printersChecked=false,sequence=0;
 const station=()=>getContext()?.state?.station||{id:'local',name:'This register'};
 const owner=()=>{const value=getContext()?.state?.manager;return value?.unlocked===true&&(!value.expiresAt||value.expiresAt>Date.now());};
 function status(text,error=false){message.textContent=text||'';message.hidden=!text;message.classList.toggle('dc-error',error);}
 function remembered(kind){try{const value=JSON.parse(localStorage.getItem(STORAGE)||'{}')[station().id]?.[kind];return Number.isSafeInteger(value)&&value>0?value:null;}catch{return null;}}
 function remember(kind){try{let data=JSON.parse(localStorage.getItem(STORAGE)||'{}');if(!data||typeof data!=='object'||Array.isArray(data))data={};data[station().id]={...(data[station().id]||{}),[kind]:Date.now()};localStorage.setItem(STORAGE,JSON.stringify(data));}catch{}const target=dialog.querySelector('[data-check="'+kind+'"]');if(target)showChecked(target,kind);}
 function showChecked(target,kind){const at=remembered(kind);target.textContent=at?'Last confirmed here: '+new Date(at).toLocaleString():'Not checked here yet.';}
 function card(name,kind,copy){const part=el('section',undefined,'dc-card'),heading=el('h3');heading.append(icon(kind==='scanner'?'barcode':kind==='drawer'?'register':'printer',29),document.createTextNode(name));part.append(heading,el('p',copy,'dc-help'));body.append(part);return part;}
 function confirmation(part,kind,label){const saved=el('p',undefined,'dc-last-check');saved.dataset.check=kind;showChecked(saved,kind);part.append(saved,button(label,()=>{remember(kind);status('Your check was saved on this register.');}));}
 async function run(action){if(busy)return;busy=true;dialog.setAttribute('aria-busy','true');close.disabled=true;status('');try{await action();}catch(error){status(error.message||'This check could not finish. Try again.',true);}finally{busy=false;close.disabled=false;dialog.removeAttribute('aria-busy');}}
 function render(){
  body.replaceChildren();const state=getContext()?.state;intro.textContent=station().name+' · Check the devices beside this PC. A saved check records what you confirmed; it does not monitor cables.';
  if(!state){body.append(el('p','Open the installed Windows app to check this register.','dc-help'));return;}if(state.staff?.signInRequired){body.append(el('p','Sign in with your staff name before checking devices.','dc-help'));return;}
  const scanner=card('Barcode scanner','scanner','Click the box below, then scan any product barcode. Check that the number on screen matches the number under the barcode. This does not add an item to a sale.');
  const label=el('label','Scan a product barcode','dc-field'),input=el('input');input.id='dc-scanner-input';input.maxLength=120;input.autocomplete='off';input.spellcheck=false;label.append(input);const read=el('p','Waiting for a scan…','dc-scan-result');read.id='dc-scan-result';read.setAttribute('role','status');
  const confirmed=el('p',undefined,'dc-last-check');confirmed.dataset.check='scanner';showChecked(confirmed,'scanner');const match=button('The number matches',()=>{remember('scanner');status('Scanner check saved on '+station().name+'.');});match.id='dc-scanner-confirm';match.disabled=true;
  const update=()=>{const value=input.value.trim(),valid=value.length>0&&value.length<=120&&!/[\u0000-\u001f\u007f]/u.test(value);read.textContent=valid?'Read: '+value:'Waiting for a scan…';match.disabled=!valid;};input.addEventListener('input',update);input.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Enter'){event.preventDefault();update();}});scanner.append(label,read,match,confirmed);
  const shipping=state.shipping||{},zebra=card('Shipping label printer','zebra','Each register uses its own Zebra. Check a real 4 × 6 label at this PC before shipping.');
  const selected=el('p',shipping.printerName?'Selected: '+shipping.printerName:'No shipping printer selected.','dc-device-name');selected.id='dc-zebra-name';zebra.append(selected,el('p',shipping.verified?'A physical test is recorded for this printer setup.':'A physical test still needs to be confirmed.','dc-last-check'),button('Set up & test this Zebra',()=>{dialog.close();openPrinterSetup?.();},true));
  const receipt=card('Receipt printer','receipt','Receipts use the Windows print window. Choose the receipt printer there. Print a sample, then check the actual paper.');receipt.append(button('Open print window for a test receipt',()=>run(printReceipt),true));confirmation(receipt,'receipt','The test receipt printed clearly');
  const drawer=card('Cash drawer','drawer','Open this drawer by hand or with its key. Check that it opens and closes, then count the cash already inside. Automatic drawer opening is not connected.');confirmation(drawer,'drawer','This drawer opens & closes');drawer.append(button('Enter starting cash / count drawer',()=>{dialog.close();openDrawer?.();},true));
  const windows=card('Printers listed by Windows','windows','This checks the printer names reported for this register. A Windows listing alone does not prove that paper printed.');
  const list=el('div');list.id='dc-printer-list';windows.append(list);paintPrinters(list);const find=button('Check Windows printer list',()=>run(async()=>{if(!owner())throw Error('Open Store settings with the owner PIN to check the Windows printer list.');const token=++sequence,data=await api('/api/printers',undefined,'GET');if(token!==sequence||!dialog.open)return;printers=Array.isArray(data.printers)?data.printers:[];printersChecked=true;paintPrinters(list);status('Windows printer list checked for '+station().name+'.');}));find.id='dc-find-printers';windows.append(find);
  body.append(el('p','Scanner and drawer checks stay on this PC. Changing a cable or device means checking it again.','dc-footnote'));
 }
 function paintPrinters(list){list.replaceChildren();if(!printers.length){list.append(el('p',printersChecked?'No printers were reported. Check the Windows printer setup and this PC’s connection, then try again.':'Use Check Windows printer list to look for installed printers.','dc-help'));return;}for(const item of printers){const row=el('p',undefined,'dc-windows-printer');row.append(el('strong',String(item.name||'Unnamed printer')),el('span',item.model==='ZD421'?'Zebra ZD421 · listed in Windows':'Listed in Windows'));list.append(row);}}
 async function printReceipt(){
  print.replaceChildren(el('h2','ShipSimple printer test'),el('p',station().name),el('strong','TEST — NO SALE'),el('p','Receipt text should be clear and fully visible.'),el('p','0123456789 · $12.34'),el('p',new Date().toLocaleString()));print.hidden=false;
  document.documentElement.classList.add('device-check-print');try{window.print();status('Check the actual receipt. Choose “The test receipt printed clearly” only after it prints.');}finally{document.documentElement.classList.remove('device-check-print');print.hidden=true;}
 }
 function open(){if(busy)return;sequence++;printers=[];printersChecked=false;status('');render();if(!dialog.open)dialog.showModal();dialog.scrollTop=0;title.focus({preventScroll:true});}
 function finish(){if(busy)return;dialog.close();if(document.getElementById('manager-dialog')?.open)document.getElementById('manager-close')?.click();}
 dialog.addEventListener('cancel',event=>{event.preventDefault();finish();});dialog.addEventListener('close',()=>{sequence++;printers=[];const input=document.getElementById('dc-scanner-input');if(input)input.value='';document.documentElement.classList.remove('device-check-print');});
 document.addEventListener('shipsimple:state',()=>{if(dialog.open&&!busy){const state=getContext()?.state;if(!state||state.staff?.signInRequired){dialog.close();return;}intro.textContent=station().name+' · Check the devices beside this PC. A saved check records what you confirmed; it does not monitor cables.';}});
 return {open};
}
