import {getContext} from './connected.mjs';
import {getManualSelection} from './app.mjs';
import {COUNTER_PROFILE} from './counter-profile.mjs';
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
  const guide=$('help-dialog').querySelector('.guide-list');guide.replaceChildren();
  let copy=automatic?[
    ['Enter the package','Fill in Customer / sender and their return address, then Ship to / recipient and the delivery address. Enter every box’s packed weight and outside size.'],
    ['Choose a shipping price','Click Find shipping prices. Choose the service the customer wants. The total includes the store markup and selected packing charges.'],
    websiteCompletion?['Finish on the carrier website','Save this shipment’s payment in the ShipSimple register. Buy and print every box’s label on the selected carrier website. Return here and choose Save finished shipment.']:['Check, take payment, then buy','Click Check shipment before payment. Check the details, save the exact payment for this shipment in the ShipSimple register. Only then confirm buying and printing the label.'],
    websiteCompletion?['Save the tracking and receipt','Keep the exact saved paid receipt with this shipment. Enter every box’s tracking number, check all printed labels, then save. Print a customer receipt if needed.']:['Check each label and finish','Check the actual printed label for every box and any customs documents. Save the label check. You can print a customer receipt from the saved shipment.']
  ]:[
    ['Enter the package','Fill in Customer / sender and their return address, then Ship to / recipient and the delivery address. Enter every box’s packed weight and outside size.'],
    ['Enter prices from the carrier websites','Click Continue to shipping prices to check your package, or go straight to the price fields. Sign in on the carrier website in another browser tab and get a final total for every box. Type the service and price here, or use Browser helper. Select the quote the customer wants.'],
    ['Take payment, then buy the labels','Choose Buy & print labels. Use the exact saved paid receipt for this shipment from the ShipSimple register. Follow the guide on the selected carrier website and record each purchase before continuing. The carrier purchase button stays a staff action.'],
    ['Save the finished shipment','In Buy & print labels, check each tracking number and every physical label, then Save finished shipment. Print a customer receipt if needed. Already bought and printed outside the guide? Use Save finished shipment below the guide button.']
  ];
  if(document.body.classList.contains('simple-counter')&&websiteCompletion)copy=[
    ['Enter the customer and delivery address','The customer / sender section is for the person sending the package and their return address. The ship-to section is for the person receiving it.'],
    ['Enter each packed box','Enter the weight, outside measurements and contents value. Prices load automatically when the details are complete.'],
    ['Choose a price and collect payment','Choose the service the customer wants. The displayed customer price includes your store markup and packing. Collect this shipment’s payment through the ShipSimple register.'],
    ['Buy, print and finish','Choose Buy & print labels, confirm payment, then follow the label steps. Check every printed label and save the finished shipment.']
  ];
  if(!COUNTER_PROFILE.automaticQuotes)copy=[
    ['Enter the shipment','Enter the customer, delivery address and each packed box.'],
    ['Get the carrier cost',`Open ${COUNTER_PROFILE.activeCarriers.map(id=>id==='fedex'?'the store’s FedEx portal':id==='ups'?'UPS':id).join(' or ')}. Enter the service and what the carrier charges the store, before your markup.`],
    ['Collect payment and finish','Save this shipment’s payment in the ShipSimple register. After payment, complete labels in the store’s usual shipping system. Save the finished shipment and tracking here.']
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
  steps(finish,['Save this shipment’s payment in the ShipSimple register.','Choose Buy & print labels and follow the saved steps on the carrier website.','Check every printed label, then Save finished shipment.']);$('copy-total').after(finish);
  const autoFinish=finish.cloneNode(true);autoFinish.id='auto-website-finish-steps';$('auto-copy-total').after(autoFinish);
  extraActions(manual,['copy-summary'],'Copy shipment details');extraActions(automatic,['auto-copy-note','print-quote'],'Print or copy shipment details');
  const helper=$('browser-helper-button');if(helper){const actions=node('div',undefined,'carrier-section-actions');actions.append(helper,$('copy-package'));document.querySelector('.carriers-panel .section-heading').append(actions);helper.className='secondary-button';helper.title='Help fill the carrier website and bring a reviewed price back here';}
  const connections=document.querySelector('.connection-settings');if(connections){const details=node('details',undefined,'manager-advanced');details.append(node('summary','Advanced: automatic carrier connections'));connections.before(details);details.append(connections);}
  const note=document.querySelector('.connection-note');if(note){const details=node('details',undefined,'manager-advanced counter-connection-details');details.append(node('summary','Manager: carrier connections'));note.before(details);details.append(note);}
  document.querySelector('footer').lastElementChild.textContent='Saved shipments and receipts stay on this Windows PC.';
  for(const event of ['shipsimple:state','shipsimple:selection','shipsimple:manual-selection','shipsimple:invalidate','shipsimple:simple-ready'])document.addEventListener(event,updateGuide);updateGuide();
}
