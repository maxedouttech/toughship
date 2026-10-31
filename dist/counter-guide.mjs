import {getContext} from './connected.mjs';
import {getManualSelection} from './app.mjs';
const $=id=>document.getElementById(id),node=(tag,value,css)=>{const el=document.createElement(tag);if(value!==undefined)el.textContent=value;if(css)el.className=css;return el;};
let initialized=false;
function steps(parent,copy){const list=node('ol',undefined,'counter-next-steps');for(const line of copy)list.append(node('li',line));parent.append(list);return list;}
function extraActions(parent,ids,label){const details=node('details',undefined,'counter-extra-actions');details.append(node('summary',label));for(const id of ids)if($(id))details.append($(id));parent.append(details);}
function priceDetails(parent){const table=parent.querySelector('.price-breakdown');if(!table)return;const details=node('details',undefined,'counter-price-details');details.append(node('summary','See the price breakdown'));table.before(details);details.append(table);}
function updateGuide(){
  if(document.body.classList.contains('counter-station'))return;
  const context=getContext(),automatic=!!context.state&&context.automatic,websiteCompletion=!automatic||context.selected?.purchaseSupported===false,configured=context.state?.carriers.filter(carrier=>carrier.configured).length||0;
  if(context.state){$('search-mode').hidden=!configured;$('website-method-note').hidden=!!configured;document.querySelector('.markup-setting').hidden=true;document.querySelector('.mode-label strong').textContent='Shipping counter';document.querySelector('.mode-label div span').textContent='Prices in US dollars';}
  $('novice-next-step').textContent=automatic?(websiteCompletion?'1. Enter the customer / sender, ship-to recipient and each box. 2. Choose a price. 3. Take payment, then finish labels on the carrier website.':'1. Enter the customer / sender, ship-to recipient and each box. 2. Find a price. 3. Check the shipment and take payment.'):'1. Enter the customer / sender, ship-to recipient and each box. 2. Enter carrier prices below. 3. Take payment, buy the labels and save the shipment.';
  $('step-three').lastChild.textContent=websiteCompletion?' Pay & save':' Payment & labels';
  document.querySelector('.quiet-card p').textContent=websiteCompletion?'Choose Buy & print labels. Save payment in the ShipSimple register, then follow the saved steps on the carrier website. Check every printed label before saving.':'Check the shipment, save payment in the ShipSimple register, then buy and print. Reprint an existing label from shipment history.';
  document.querySelector('#auto-price-content .pos-note').textContent=websiteCompletion?'Save this shipment’s payment in the ShipSimple register. Choose Buy & print on carrier website, then follow the saved steps. Save finished shipment is for labels already completed outside the guide.':'First choose Check shipment before payment. After checking the details, save payment in the ShipSimple register, then confirm buying and printing the label.';
  $('website-finish-steps').hidden=automatic;
  $('auto-website-finish-steps').hidden=!automatic||!websiteCompletion;
  if($('manual-finish-status'))$('manual-finish-status').hidden=!getManualSelection();
}
export function initCounterGuide(){
  if(initialized)return;initialized=true;
  const next=node('p',undefined,'novice-next-step');next.id='novice-next-step';document.querySelector('.workflow').after(next);
  const method=node('p','Shipping prices come from the store’s carrier website logins.','website-method-note');method.id='website-method-note';$('search-mode').after(method);
  const manual=$('price-content'),automatic=$('auto-price-content');priceDetails(manual);priceDetails(automatic);
  const finish=node('section',undefined,'website-finish-steps');finish.id='website-finish-steps';finish.append(node('h3','After choosing the price'));
  steps(finish,['Save this shipment’s payment in the ShipSimple register.','Choose Buy & print labels and follow the saved steps on the carrier website.','Check every printed label, then Save finished shipment.']);$('copy-total').after(finish);
  const autoFinish=finish.cloneNode(true);autoFinish.id='auto-website-finish-steps';$('auto-copy-total').after(autoFinish);
  extraActions(manual,['copy-summary'],'Copy shipment details');extraActions(automatic,['auto-copy-note','print-quote'],'Print or copy shipment details');
  const helper=$('browser-helper-button');if(helper){const actions=node('div',undefined,'carrier-section-actions');actions.append(helper,$('copy-package'));document.querySelector('.carriers-panel .section-heading').append(actions);helper.className='secondary-button';helper.title='Help fill the carrier website and bring a reviewed price back here';}
  const connections=document.querySelector('.connection-settings');if(connections){const details=node('details',undefined,'manager-advanced');details.append(node('summary','Advanced: automatic carrier connections'));connections.before(details);details.append(connections);}
  const note=document.querySelector('.connection-note');if(note){const details=node('details',undefined,'manager-advanced counter-connection-details');details.append(node('summary','Manager: carrier connections'));note.before(details);details.append(note);}
  document.querySelector('footer').lastElementChild.textContent='Shipments and receipts are saved for this store.';
  for(const event of ['shipsimple:state','shipsimple:selection','shipsimple:manual-selection','shipsimple:invalidate','shipsimple:simple-ready'])document.addEventListener(event,updateGuide);updateGuide();
}
