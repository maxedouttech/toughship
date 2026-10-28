import {api,getContext} from './connected.mjs';
import {announce} from './app.mjs';
import {formatMoney} from './quote-core.mjs';
import {getPackingSelection} from './packing-state.mjs';
import {initPacking,openPackingSetup} from './packing-ui.mjs';
import {initBackups,openBackups} from './backup-ui.mjs';
import {initCounterGuide} from './counter-guide.mjs';
import {initOperations,openToday,openFind} from './operations.mjs';
const $=id=>document.getElementById(id),node=(tag,value,css)=>{const element=document.createElement(tag);if(value!==undefined)element.textContent=value;if(css)element.className=css;return element;};
let initialized=false,receiptDialog,receiptSequence=0;
function button(label,action,css='secondary-button'){const result=node('button',label,css);result.type='button';result.addEventListener('click',action);return result;}
export function initCounterTools(){
  if(initialized||!getContext().state)return;initialized=true;
  const nav=node('nav',undefined,'counter-primary-nav');nav.setAttribute('aria-label','Counter tasks');nav.append(button('New shipment',()=>{const hasWork=['destination','destinationStreet','destinationStreet2','destinationCity','destinationState','weightLb','weightOz','length','width','height','silver-ticket',...['name','phone','company','email'].map(key=>'counter-recipient-'+key),...['name','phone','street','street2','city','state','zip'].map(key=>'counter-sender-'+key)].some(id=>$(id)?.value.trim())||getPackingSelection().packingLines.length||$('ops-active-intake')&&!$('ops-active-intake').hidden;if(hasWork){$('reset-dialog').showModal();return;}$('package-form').scrollIntoView({behavior:'smooth',block:'start'});$('destination').focus();},'primary-button'),button('Today’s packages',openToday),button('Find shipment',openFind));document.querySelector('.intro').after(nav);
  const manager=node('div',undefined,'counter-manager-tools');manager.append(node('span','Manager tools'),button('Backups & recovery',openBackups,'text-button'));document.querySelector('.counter-tools').after(manager);
  const packingSettings=node('section',undefined,'counter-packing-settings');packingSettings.append(node('h3','Packing items & prices'),node('p','Add, rename or remove materials and labor charges.','field-hint'),button('Manage packing items',openPackingSetup));$('manager-settings').prepend(packingSettings);
  initPacking();initBackups();initOperations();createReceiptDialog();initCounterGuide();
  document.addEventListener('shipsimple:packing-changed',()=>document.dispatchEvent(new CustomEvent('shipsimple:invalidate')));
  document.addEventListener('shipsimple:receipt-open',event=>openReceipt(event.detail?.jobId));
  document.addEventListener('shipsimple:scale-weight',event=>{const pounds=Number(event.detail?.pounds),ounces=Number(event.detail?.ounces||0);if(!Number.isFinite(pounds)||pounds<0||!Number.isFinite(ounces)||ounces<0||ounces>=16||pounds+ounces/16<=0){announce('Check the scale reading before applying it.');return;}$('weightLb').value=String(pounds);$('weightOz').value=String(ounces);$('weightLb').dispatchEvent(new Event('input',{bubbles:true}));$('weightOz').dispatchEvent(new Event('input',{bubbles:true}));announce('Reviewed weight applied to Box 1. Check the packed box and units.');});
  if(getContext().state.restoreReviewRequired)announce('Restored records need manager review in Backups & recovery before new direct carrier purchases.');
}
function createReceiptDialog(){
  receiptDialog=node('dialog',undefined,'customer-receipt-dialog');receiptDialog.id='customer-receipt-dialog';receiptDialog.setAttribute('aria-labelledby','customer-receipt-title');
  const heading=node('div',undefined,'dialog-heading'),title=node('h2','Customer receipt'),close=button('×',()=>receiptDialog.close(),'close-button');title.id='customer-receipt-title';close.setAttribute('aria-label','Close customer receipt');heading.append(title,close);
  const controls=node('div',undefined,'receipt-print-controls');const paper=node('label','Paper size'),select=document.createElement('select');select.id='receipt-paper';select.append(new Option('Letter / PDF','letter'),new Option('4 × 6 inches','4x6'));paper.append(select);controls.append(paper,button('Print receipt',()=>{receiptDialog.dataset.paper=select.value;document.documentElement.dataset.receiptPaper=select.value;document.body.classList.add('printing-customer-receipt');window.print();},'primary-button'));
  const notice=node('p','Shipment summary only. Open the exact saved paid receipt in the ShipSimple register for payment and tax details. Carrier shipping labels are printed separately.','field-hint');notice.classList.add('receipt-print-controls');const content=node('article');content.id='customer-receipt';receiptDialog.append(heading,controls,notice,content,button('Back to shipment',()=>receiptDialog.close(),'secondary-button full-width receipt-print-controls'));document.body.append(receiptDialog);
  receiptDialog.addEventListener('close',()=>{receiptSequence++;content.replaceChildren();document.body.classList.remove('printing-customer-receipt');delete document.documentElement.dataset.receiptPaper;});window.addEventListener('afterprint',()=>{document.body.classList.remove('printing-customer-receipt');delete document.documentElement.dataset.receiptPaper;});
}
async function openReceipt(id){
  if(typeof id!=='string')return;const own=++receiptSequence;$('customer-receipt').replaceChildren(node('p','Loading saved receipt…'));if(!receiptDialog.open)receiptDialog.showModal();
  try{const data=await api('/api/shipments/'+encodeURIComponent(id)+'/receipt',undefined,'GET');if(own!==receiptSequence||!receiptDialog.open)return;renderReceipt(data);}catch(error){if(own===receiptSequence)$('customer-receipt').replaceChildren(node('p',error.message,'field-error'));}
}
function renderReceipt(data){
  const root=$('customer-receipt');root.replaceChildren();root.append(node('h1',data.businessName),node('p',[...(data.businessAddress?.streetLines||[]),[data.businessAddress?.city,data.businessAddress?.state,data.businessAddress?.postalCode].filter(Boolean).join(' '),data.businessPhone].filter(Boolean).join(' · ')),node('h2',data.documentTitle));
  root.append(node('p','Receipt: '+(data.ticketNumber||'Not recorded')),node('p','Date: '+(data.createdAt?new Date(data.createdAt).toLocaleString():'Not recorded')),node('p','Shipment: '+data.receiptId,'receipt-reference'));
  if(!data.completed)root.append(node('p',data.completionNotice,'notice amber'));
  if(data.sender){const sender=data.sender;root.append(node('h3','Customer / sender — return address'),node('p',[sender.name,sender.phone,...(sender.streetLines||[]),[sender.city,sender.state,sender.postalCode].filter(Boolean).join(' '),sender.countryCode].filter(Boolean).join(' · ')));}
  const recipient=data.recipient||{};root.append(node('h3','Ship to'),node('p',[recipient.name,recipient.company,...(recipient.streetLines||[]),[recipient.city,recipient.state,recipient.postalCode].filter(Boolean).join(' '),recipient.countryCode].filter(Boolean).join(' · ')),node('p',String(data.carrier).toUpperCase()+' · '+data.serviceName),node('strong',data.packageCount+' box'+(data.packageCount===1?'':'es')));
  const tracking=node('ul',undefined,'receipt-tracking');for(const box of data.packages||[]){const line=node('li','Box '+box.sequenceNumber+': ');if(box.trackingUrl){const link=node('a',box.trackingNumber);link.href=box.trackingUrl;link.target='_blank';link.rel='noopener noreferrer';line.append(link);}else line.append(document.createTextNode(box.trackingNumber||'Tracking not recorded'));tracking.append(line);}root.append(tracking);
  const table=node('table',undefined,'receipt-charges'),body=node('tbody');for(const line of [{name:'Shipping service',lineTotalCents:data.shippingCustomerTotalCents},...(data.packingLines||[]).map(line=>({...line,name:line.name+' × '+line.quantity})),{name:'Total before register tax',lineTotalCents:data.customerTotalCents}]){const row=node('tr');row.append(node('td',line.name),node('td',Number.isSafeInteger(line.lineTotalCents)?formatMoney(line.lineTotalCents):'Not recorded'));body.append(row);}table.append(body);root.append(table,node('p',data.paymentNotice),node('p',data.priceNotice,'field-hint'),node('p',data.completionNotice,'field-hint'));
}
