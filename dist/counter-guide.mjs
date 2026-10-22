import {getContext} from './connected.mjs';
import {getManualSelection} from './app.mjs';
const $=id=>document.getElementById(id),node=(tag,value,css)=>{const el=document.createElement(tag);if(value!==undefined)el.textContent=value;if(css)el.className=css;return el;};
let initialized=false;
function steps(parent,copy){const list=node('ol',undefined,'counter-next-steps');for(const line of copy)list.append(node('li',line));parent.append(list);return list;}
function extraActions(parent,ids,label){const details=node('details',undefined,'counter-extra-actions');details.append(node('summary',label));for(const id of ids)if($(id))details.append($(id));parent.append(details);}
function priceDetails(parent){const table=parent.querySelector('.price-breakdown');if(!table)return;const details=node('details',undefined,'counter-price-details');details.append(node('summary','See the price breakdown'));table.before(details);details.append(table);}
function updateGuide(){
  const context=getContext(),automatic=!!context.state&&context.automatic,websiteCompletion=!automatic||context.selected?.purchaseSupported===false,configured=context.state?.carriers.filter(carrier=>carrier.configured).length||0;
  if(context.state){$('search-mode').hidden=!configured;$('website-method-note').hidden=!!configured;document.querySelector('.markup-setting').hidden=true;document.querySelector('.mode-label strong').textContent='Shipping counter';document.querySelector('.mode-label div span').textContent='Prices in US dollars';}
  $('novice-next-step').textContent=automatic?(websiteCompletion?'1. Enter the customer / sender, ship-to recipient and each box. 2. Choose a price. 3. Take payment, then finish labels on the carrier website.':'1. Enter the customer / sender, ship-to recipient and each box. 2. Find a price. 3. Check the shipment and take payment.'):'1. Enter the customer / sender, ship-to recipient and each box. 2. Enter carrier prices below. 3. Take payment, buy the labels and save the shipment.';
  $('step-three').lastChild.textContent=websiteCompletion?' Pay & save':' Payment & labels';
  document.querySelector('.quiet-card p').textContent=websiteCompletion?'Take payment in Silver, then buy and print on the selected carrier website. Return here to save the finished shipment.':'Check the shipment, confirm payment in Silver, then buy and print. Reprint an existing label from shipment history.';
  document.querySelector('#auto-price-content .pos-note').textContent=websiteCompletion?'Enter this total in Silver and collect payment. Buy and print on the carrier website, then return and choose Save finished shipment.':'First choose Check shipment before payment. After checking the details, collect payment in Silver, then confirm buying and printing the label.';
  const guide=$('help-dialog').querySelector('.guide-list');guide.replaceChildren();
  const copy=automatic?[
    ['Enter the package','Fill in Customer / sender and their return address, then Ship to / recipient and the delivery address. Enter every box’s packed weight and outside size.'],
    ['Choose a shipping price','Click Find shipping prices. Choose the service the customer wants. The total includes the store markup and selected packing charges.'],
    websiteCompletion?['Finish on the carrier website','Enter the displayed total in Silver and collect payment. Buy and print every box’s label on the selected carrier website. Return here and choose Save finished shipment.']:['Check, take payment, then buy','Click Check shipment before payment. Check the details, enter the total in Silver and collect payment. Only then confirm buying and printing the label.'],
    websiteCompletion?['Save the tracking and receipt','Enter the Silver ticket and every box’s tracking number. Confirm payment and label completion, then save. Print a customer receipt if needed.']:['Check each label and finish','Check the actual printed label for every box and any customs documents. Save the label check. You can print a customer receipt from the saved shipment.']
  ]:[
    ['Enter the package','Fill in Customer / sender and their return address, then Ship to / recipient and the delivery address. Enter every box’s packed weight and outside size.'],
    ['Enter prices from the carrier websites','Click Continue to shipping prices to check your package, or go straight to the price fields. Sign in on the carrier website in another browser tab and get a final total for every box. Type the service and price here, or use Browser helper. Select the quote the customer wants.'],
    ['Take payment, then buy the labels','Enter the displayed total in Silver and collect payment. On the selected carrier website, buy and print a label for every box. ShipSimple does not buy labels in this website workflow.'],
    ['Save the finished shipment','Return here and choose Save finished shipment. Enter the Silver ticket and each box’s tracking number. Confirm payment and label completion, then save. Print a customer receipt if needed.']
  ];
  copy.forEach(([title,description],index)=>{const li=node('li'),body=node('div');body.append(node('strong',title),node('p',description));li.append(node('b',String(index+1)),body);guide.append(li);});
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
  steps(finish,['Enter the total in Silver and collect payment.','On the selected carrier website, buy and print every box’s label.','Return here and choose Save finished shipment.']);$('copy-total').after(finish);
  const autoFinish=finish.cloneNode(true);autoFinish.id='auto-website-finish-steps';$('auto-copy-total').after(autoFinish);
  extraActions(manual,['copy-summary'],'Copy shipment details');extraActions(automatic,['auto-copy-note','print-quote'],'Print or copy shipment details');
  const helper=$('browser-helper-button');if(helper){const actions=node('div',undefined,'carrier-section-actions');actions.append(helper,$('copy-package'));document.querySelector('.carriers-panel .section-heading').append(actions);helper.className='secondary-button';helper.title='Help fill the carrier website and bring a reviewed price back here';}
  const connections=document.querySelector('.connection-settings');if(connections){const details=node('details',undefined,'manager-advanced');details.append(node('summary','Advanced: automatic carrier connections'));connections.before(details);details.append(connections);}
  const note=document.querySelector('.connection-note');if(note){const details=node('details',undefined,'manager-advanced counter-connection-details');details.append(node('summary','Manager: carrier connections'));note.before(details);details.append(note);}
  document.querySelector('footer').lastElementChild.textContent='Saved shipments and receipts stay on this Windows PC.';
  for(const event of ['shipsimple:state','shipsimple:selection','shipsimple:manual-selection','shipsimple:invalidate'])document.addEventListener(event,updateGuide);updateGuide();
}
