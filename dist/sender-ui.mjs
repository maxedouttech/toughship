import {normalizeSender} from './sender-core.mjs';

const $=id=>document.getElementById(id);
const fields=['name','phone','street','street2','city','state','zip'];
let initialized=false;
const node=(tag,copy,css)=>{const el=document.createElement(tag);if(copy!==undefined)el.textContent=copy;if(css)el.className=css;return el;};
export function getSenderInput(){
  if(!$('counter-sender-name'))return undefined;
  const value=Object.fromEntries(fields.map(key=>[key,$('counter-sender-'+key).value.trim()]));
  if(!Object.values(value).some(Boolean))return undefined;
  return {name:value.name,phone:value.phone,address:{streetLines:[value.street,value.street2],city:value.city,state:value.state,postalCode:value.zip,countryCode:'US'}};
}
export function validateSenderFields({show=false,focus=false}={}){
  const unit=$('counter-sender-street2');if(unit?.dataset.addressUnitReview==='required'){const message=unit.validationMessage||'Check the apartment / suite for this return address.';if(focus)$(unit.id+'-review-keep')?.focus();return {valid:false,errors:{[unit.id]:message},message};}
  if(show)for(const key of fields){const el=$('counter-sender-'+key);if(el)el.removeAttribute('aria-invalid');const error=$('counter-sender-'+key+'-error');if(error)error.textContent='';}
  try{normalizeSender(getSenderInput());return {valid:true,errors:{}};}catch(error){
    const errors=error.fields||error.errors||{'counter-sender-name':error.message};
    if(show)for(const[id,message]of Object.entries(errors)){const input=$(id),hint=$(id+'-error');if(input)input.setAttribute('aria-invalid','true');if(hint)hint.textContent=message;}
    if(focus)$(Object.keys(errors)[0])?.focus();return {valid:false,errors,message:error.message};
  }
}
function input(label,key,{type='text',max=100,placeholder}={}){
  const wrapper=node('label',label),field=node('input');field.id='counter-sender-'+key;field.type=type;field.maxLength=max;field.autocomplete='off';if(placeholder)field.placeholder=placeholder;const error=node('span',undefined,'field-error');error.id=field.id+'-error';field.setAttribute('aria-describedby',error.id);wrapper.append(field,error);return wrapper;
}
export function senderLines(sender=getSenderInput()){
  if(!sender)return [];
  return ['CUSTOMER / SENDER — RETURN ADDRESS',sender.name,sender.phone,...sender.address.streetLines,[sender.address.city,sender.address.state,sender.address.postalCode].filter(Boolean).join(' '),'United States'].filter(Boolean);
}
export function initSenderSection({onChange,copy,announce}={}){
  if(initialized)return;initialized=true;
  const recipient=document.querySelector('.counter-recipient'),route=document.querySelector('.route-fields'),destination=$('destination-details'),save=document.querySelector('.customer-save-row');
  if(!recipient||!route)return;
  const group=node('div',undefined,'shipping-people');group.id='shipping-people';recipient.before(group);
  const sender=node('section',undefined,'people-card people-sender');sender.id='customer-sender';sender.setAttribute('aria-labelledby','customer-sender-title');
  const heading=node('div',undefined,'people-heading');heading.append(node('span','1','people-number'));const titles=node('div');const title=node('h3','CUSTOMER / SENDER');title.id='customer-sender-title';titles.append(title,node('p','The person sending this package.'));heading.append(titles);sender.append(heading,node('p','Enter the customer in front of you. Their return address is where an undeliverable package should come back.','people-explanation'));
  const contact=node('div',undefined,'people-contact-grid');contact.append(input('Customer’s full name','name',{max:70}),input('Phone number','phone',{type:'tel',max:25}));sender.append(contact);
  const addressTitle=node('h4','CUSTOMER’S RETURN ADDRESS');sender.append(addressTitle);
  const town=node('div',undefined,'people-town-grid');town.append(input('Return ZIP code','zip',{max:10,placeholder:'95354'}),input('Return city','city',{max:80}),input('Return state','state',{max:2,placeholder:'CA'}));sender.append(town,node('p','Return country: United States','field-hint'));
  const street=node('div',undefined,'people-street-grid');street.append(input('Return street address','street'),input('Apartment / suite (if any)','street2'));sender.append(street);
  const tools=node('div',undefined,'people-tools'),copyButton=node('button','Copy customer & return address','secondary-button');copyButton.type='button';copyButton.id='copy-sender-details';copyButton.addEventListener('click',()=>{if(!getSenderInput()){announce?.('Enter the customer and their return address first.');$('counter-sender-name').focus();return;}const checked=validateSenderFields({show:true,focus:true});if(!checked.valid){announce?.('Finish the highlighted customer and return-address fields first.');return;}copy?.(senderLines().join('\n'),'Customer and return address copied. Check the carrier’s return-address fields before pasting.');});tools.append(copyButton);sender.append(tools,node('p','Use this return address when completing the label on the carrier website. It is separate from the store’s shipping location.','people-return-instruction'));
  recipient.classList.add('people-card','people-recipient');const oldHeading=recipient.querySelector('.counter-section-heading');oldHeading.replaceChildren();oldHeading.className='people-heading';oldHeading.append(node('span','2','people-number'));const recipientTitles=node('div'),recipientTitle=node('h3','SHIP TO / RECIPIENT');recipientTitle.id='counter-recipient-title';recipientTitles.append(recipientTitle,node('p','The person receiving this package.'));oldHeading.append(recipientTitles);oldHeading.after(node('p','Enter the delivery name, phone number and address. This is where the package is going.','people-explanation'));
  const originLabel=$('origin').closest('label'),arrow=route.querySelector('.route-arrow');arrow?.remove();
  const origin=node('section',undefined,'people-store-origin');origin.setAttribute('aria-label','Store shipping location');const originCopy=node('div');originCopy.append(node('strong','PACKAGES LEAVE FROM THE STORE'),node('p','Prices use the store’s shipping location. The customer’s return address stays separate.'));origin.append(originCopy,originLabel);originLabel.childNodes[0].textContent='Store shipping ZIP code';originLabel.querySelector('input').setAttribute('aria-label','Store shipping ZIP code');
  group.append(sender,recipient);recipient.append(route,destination,save);group.after(origin);
  document.querySelector('.package-boxes')?.classList.add('people-package-details');
  const packageTitle=node('h3','3. BOXES & SHIPPING DETAILS','people-package-title');document.querySelector('.package-boxes')?.before(packageTitle);
  sender.addEventListener('input',event=>{const target=event.target;target.removeAttribute('aria-invalid');const error=$(target.id+'-error');if(error)error.textContent='';onChange?.();});
  $('confirm-reset').addEventListener('click',()=>{for(const key of fields)$('counter-sender-'+key).value='';validateSenderFields({show:true});});
  document.addEventListener('shipsimple:sender-intake',event=>{
    const details=event.detail||{};for(const key of fields)$('counter-sender-'+key).value='';$('counter-sender-name').value=details.name||'';$('counter-sender-phone').value=details.phone||'';onChange?.();sender.scrollIntoView({block:'start'});$('counter-sender-street').focus();
  });
}
