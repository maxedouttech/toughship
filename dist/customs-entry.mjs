import {getPackageInputs} from './packages-ui.mjs';
import {normalizeInternationalCustoms,customsWorksheetSummary,customsDescriptionAdvice,CUSTOMS_HELP} from './customs-core.mjs';
import {formatMoney} from './quote-core.mjs';
import {icon} from './counter-icons.mjs';
import {initContentsSafety,validateContentsScreening} from './contents-safety-ui.mjs';
import {customsRouteReview} from './contents-safety-core.mjs';
export {getContentsScreeningInput,validateContentsScreening} from './contents-safety-ui.mjs';
const $=id=>document.getElementById(id),el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(css)n.className=css;return n;};
let current=null;
export function getCustomsInput(){return current?.read();}
export function getCustomsDraftInput(){return current?.readDraft();}
export function applyCustomsDraftInput(value){return current?.applyDraft(value);}
export function validateCustomsEntry(){return current?.validate()??true;}
function helpLinks(parent){for(const item of CUSTOMS_HELP){const a=el('a',item.label+' ↗');a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';parent.append(a);}}
export function initCustomsEntry({getContext=()=>({})}={}){
 if(current)return current;
 const link=el('link');link.rel='stylesheet';link.href=new URL('./customs-entry.css',import.meta.url).href;document.head.append(link);
 initContentsSafety({getContext});
 const routeHelp=el('section',undefined,'customs-route-help');routeHelp.id='customs-route-help';routeHelp.hidden=true;routeHelp.setAttribute('aria-labelledby','customs-route-title');const routeTitle=el('h3','This address needs a carrier check');routeTitle.id='customs-route-title';const routeMessage=el('p',undefined,'customs-help');routeHelp.append(routeTitle,routeMessage);const routeWebsite=el('button','Use carrier websites','secondary-button');routeWebsite.type='button';routeWebsite.addEventListener('click',()=>{$('mode-select').value='manual';$('mode-select').dispatchEvent(new Event('change',{bubbles:true}));});routeHelp.append(routeWebsite);for(const [label,url]of [['USPS territory & freely associated route help','https://pe.usps.com/text/dmm300/608.htm'],['USPS military & diplomatic route help','https://pe.usps.com/text/dmm300/703.htm']]){const a=el('a',label+' ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';routeHelp.append(a);}$('international-note').before(routeHelp);
 const section=el('section',undefined,'customs-entry');section.id='itemized-customs';section.hidden=true;section.setAttribute('aria-labelledby','itemized-customs-title');
 const titleRow=el('div',undefined,'customs-title-row'),heading=el('h3','International customs');heading.id='itemized-customs-title';titleRow.append(icon('international',30),heading);section.append(titleRow,el('p','List what is actually inside each box. The carrier receives these details with the price request and keeps them with the labels.','customs-help'));
 const steps=el('ol',undefined,'customs-steps');for(const[name,text,picture]of [['List the items','Give a specific description for each type of item.','parcels'],['Check the value','Use the actual value of one item, including gifts.','cash'],['Review export details','Ask the shipper or experienced staff to check the filing statement.','document']]){const row=el('li');row.append(icon(picture,25),el('strong',name),el('span',text));steps.append(row);}section.append(steps);
 const grid=el('div',undefined,'customs-entry-grid'),fields={},boxes=el('div'),error=el('p',undefined,'field-error');error.id='itemized-customs-error';error.setAttribute('role','alert');error.tabIndex=-1;
 function field(parent,key,label,{options,max=100,decimal=false,value='',money=false,hint}={}){
  const wrap=el('label'),caption=el('span',label),input=el(options?'select':'input');input.id='customs-'+key;input.autocomplete='off';
  if(options)for(const[code,text]of options)input.append(new Option(text,code));else{input.type='text';input.maxLength=max;if(decimal)input.inputMode='decimal';}input.value=value;wrap.append(caption);
  if(money){const amount=el('span',undefined,'customs-money');amount.append(el('span','$','customs-dollar'),input);wrap.append(amount);}else wrap.append(input);
  if(hint){const help=el('small',hint,'customs-field-help');help.id=input.id+'-help';input.setAttribute('aria-describedby',help.id);wrap.append(help);}parent.append(wrap);return input;
 }
 fields.reason=field(grid,'reason','Why is it being sent?',{options:[['','Choose the reason'],['SALE','Sale'],['GIFT','Gift'],['RETURN','Return'],['SAMPLE','Sample'],['DOCUMENTS','Documents only — no goods']]});
 fields.signer=field(grid,'signer','Shipper’s full name for customs',{max:70});fields.invoiceNumber=field(grid,'invoice','Invoice number — optional',{max:30});
 const useName=el('button','Use sender’s name','text-button');useName.type='button';useName.id='customs-use-sender';useName.addEventListener('click',()=>{const name=$('counter-sender-name')?.value.trim();if(!name){error.textContent='Enter the sender’s full name first.';error.focus();return;}fields.signer.value=name;invalidateChecks();changed();});fields.signer.closest('label').append(useName);
 section.append(grid);
 const paperwork=el('details',undefined,'customs-paperwork');paperwork.id='customs-paperwork';const paperTitle=el('summary','Export paperwork — shipper or experienced staff');paperwork.append(paperTitle,el('p','Enter the applicable filing number or exemption supplied by the shipper. ToughShip does not choose an exemption or file export information.','customs-help'));
 const paperGrid=el('div',undefined,'customs-entry-grid');fields.exportStatement=field(paperGrid,'export-statement','Checked export filing number or exemption',{max:100,hint:'Use the actual statement. Do not guess or copy an exemption from another shipment.'});paperwork.append(paperGrid);
 const exportCheck=el('label',undefined,'checkbox-label'),exportConfirmed=el('input');exportConfirmed.type='checkbox';exportConfirmed.id='customs-export-confirmed';exportCheck.append(exportConfirmed,el('span','The shipper or experienced staff checked the export filing requirements and this statement.'));paperwork.append(exportCheck);section.append(boxes,paperwork);
 const guides=el('details',undefined,'customs-guide-links');guides.append(el('summary','Need help with a description, code or destination?'));helpLinks(guides);section.append(guides);
 const summary=el('p',undefined,'customs-entry-total'),filingWarning=el('p',undefined,'customs-review-note');filingWarning.hidden=true;section.append(summary,filingWarning);
 const declaration=$('customs-check').closest('label'),originalParent=declaration.parentNode,originalNext=declaration.nextSibling;
 for(const child of [...declaration.childNodes])if(child!==$('customs-check'))child.remove();declaration.append(el('span','I checked the contents and actual values with the shipper. The recipient agrees to pay import duties and taxes.'));section.append(declaration,error);$('international-note').before(section);
 const manualHelp=el('details',undefined,'customs-manual-help');manualHelp.id='customs-website-help';manualHelp.hidden=true;manualHelp.append(el('summary','International customs help for carrier websites'),el('p','Have the shipper describe every item, its material and use. Keep each box’s quantities, actual values and manufacture countries together. The carrier may need a commercial invoice, export filing statement and other destination paperwork.','customs-help'),el('p','Use the carrier’s current customs process. Do not guess HS codes, an export exemption or import charges. The recipient-paid duties agreement does not mean all import charges are included.','customs-help'));helpLinks(manualHelp);section.after(manualHelp);
 const groups=new Map();let itemKey=0;
 const routeReview=()=>customsRouteReview({origin:getContext()?.state?.settings?.origin,destination:{countryCode:$('country').value,state:$('destinationState')?.value,city:$('destinationCity')?.value}});
 const enabled=()=>!!getContext()?.state?.easypost?.configured&&getContext().automatic&&$('country').value!=='US'&&!routeReview();
 function invalidateChecks(){ $('customs-check').checked=false;exportConfirmed.checked=false; }
 function changed(){error.textContent='';updateTotal();section.dispatchEvent(new Event('input',{bubbles:true}));}
 function addItem(group,initial={}){
  if(group.items.length>=20)return;
  const row=el('fieldset',undefined,'customs-entry-item'),legend=el('legend','Item '+(group.items.length+1)),itemGrid=el('div',undefined,'customs-entry-grid'),inputs={},key=++itemKey;row.append(legend,itemGrid);
  inputs.description=field(itemGrid,key+'-description','What exactly is it?',{max:70,value:initial.description||'',hint:'Use the item, material and use. Example: cotton T-shirts.'});inputs.description.placeholder='Example: cotton T-shirts';
  inputs.quantity=field(itemGrid,key+'-quantity','How many?',{decimal:true,value:initial.quantity||'1',max:4});
  inputs.unitValue=field(itemGrid,key+'-value','Value of ONE item (USD)',{decimal:true,max:12,value:initial.unitValue||'',money:true});
  inputs.unitWeightOunces=field(itemGrid,key+'-weight','Weight of ONE item (oz)',{decimal:true,max:12,value:initial.unitWeightOunces||'',hint:'Item only, without the box or packing.'});
  inputs.hsCode=field(itemGrid,key+'-hs','Checked HS / export code',{max:14,value:initial.hsCode||'',hint:'6–10 digits. Use a code checked for this item.'});
  inputs.countryOfManufacture=field(itemGrid,key+'-country','Where was it made?',{options:[['','Choose the actual manufacture country'],...[...$('country').options].map(option=>[option.value,option.textContent])],value:initial.countryOfManufacture||''});
  const advice=el('p',undefined,'customs-description-advice');advice.hidden=true;inputs.description.addEventListener('input',()=>{advice.textContent=customsDescriptionAdvice(inputs.description.value);advice.hidden=!advice.textContent;});row.append(advice);
  const actions=el('div',undefined,'customs-item-actions'),duplicate=el('button','Copy this item','text-button'),remove=el('button','Remove item','text-button');duplicate.type=remove.type='button';const item={row,inputs};
  duplicate.addEventListener('click',()=>{addItem(group,values(item));invalidateChecks();changed();});remove.addEventListener('click',()=>{group.items=group.items.filter(entry=>entry!==item);row.remove();group.add.disabled=false;for(const entry of group.items)entry.row.querySelector('.customs-item-actions button').disabled=false;group.items.forEach((entry,index)=>entry.row.querySelector('legend').textContent='Item '+(index+1));invalidateChecks();changed();});actions.append(duplicate,remove);row.append(actions);group.items.push(item);group.list.append(row);group.add.disabled=group.items.length>=20;for(const entry of group.items)entry.row.querySelector('.customs-item-actions button').disabled=group.items.length>=20;changed();return item;
 }
 const values=item=>Object.fromEntries(Object.entries(item.inputs).map(([key,input])=>[key,input.value.trim()]));
 function synchronize(){
  const ids=[...document.querySelectorAll('#package-boxes > .package-box')].map(node=>node.id);
  for(const[id,group]of groups)if(!ids.includes(id)){group.node.remove();groups.delete(id);invalidateChecks();}
  ids.forEach((id,index)=>{let group=groups.get(id);if(!group){const node=el('section',undefined,'customs-entry-box'),heading=el('h4'),list=el('div'),add=el('button','Add another item','secondary-button'),copy=el('button','Copy items from Box 1','text-button');add.type=copy.type='button';copy.title='Copy what you entered, then review this box’s quantities and weights.';group={node,heading,list,add,copy,items:[]};node.append(heading,list,add,copy);groups.set(id,group);add.addEventListener('click',()=>{addItem(group);invalidateChecks();});copy.addEventListener('click',()=>{const source=groups.get(document.querySelector('#package-boxes > .package-box')?.id);if(!source||source===group)return;for(const item of group.items)item.row.remove();group.items=[];for(const item of source.items)addItem(group,values(item));invalidateChecks();changed();});addItem(group);invalidateChecks();}group.heading.replaceChildren(icon('parcel',23),document.createTextNode('Contents of Box '+(index+1)));group.copy.hidden=index===0;group.node.hidden=fields.reason.value==='DOCUMENTS';boxes.append(group.node);});updateTotal();
 }
 function read(){if(!enabled())return undefined;return {version:2,reason:fields.reason.value,signer:fields.signer.value.trim(),exportStatement:fields.exportStatement.value.trim(),invoiceNumber:fields.invoiceNumber.value.trim(),confirmed:$('customs-check').checked,exportConfirmed:exportConfirmed.checked,dutiesPayer:'recipient',boxes:[...document.querySelectorAll('#package-boxes > .package-box')].map((box,index)=>({sequenceNumber:index+1,items:fields.reason.value==='DOCUMENTS'?[]:(groups.get(box.id)?.items||[]).map(values)}))};}
 function updateTotal(){if(!enabled())return;const raw=read(),review=customsWorksheetSummary(raw);paperTitle.textContent=fields.exportStatement.value.trim()&&exportConfirmed.checked?'Export paperwork — checked':'Export paperwork — needs shipper review';summary.textContent=review.documents?'Documents only. No goods value is added.':review.complete?'Actual goods value for all boxes: '+formatMoney(review.valueCents):'Enter the quantity and value of each item to see the goods total.';filingWarning.hidden=!review.exportValueReview;filingWarning.textContent='One export classification totals more than $2,500 across the boxes. Ask the shipper or experienced staff to check filing requirements. Lower values can also need filing or a license.';$('customsValue').value=String(review.valueCents/100);$('contentsKind').value=review.documents?'documents':'goods';$('contents').value=raw.boxes.flatMap(box=>box.items).map(item=>item.description).join('; ').slice(0,200);}
 function refresh(){const next=enabled(),international=$('country').value!=='US',route=routeReview();routeHelp.hidden=!route;routeMessage.textContent=route?.message||'';routeWebsite.hidden=!getContext()?.automatic;section.hidden=!next;manualHelp.hidden=!international||next||!!route;document.body.classList.toggle('customs-itemized',next);$('contents').closest('label').hidden=next;const legacy=$('contents').closest('details')?.querySelector('summary');if(legacy){legacy.childNodes[0].textContent=next?'Extra shipping options ':international?'Contents & customs ':'Contents & extra services ';const hint=legacy.querySelector('.optional-label');if(hint)hint.textContent=international&&!next?'required for international':'optional';}if(next){if(declaration.parentNode!==section)section.insertBefore(declaration,error);synchronize();}else if(declaration.parentNode===section){originalParent.insertBefore(declaration,originalNext?.isConnected?originalNext:null);}}
 function validate(){if(!validateContentsScreening())return false;const route=routeReview();if(route&&getContext()?.automatic){refresh();routeHelp.scrollIntoView({block:'nearest'});routeWebsite.focus();return false;}if(!enabled())return true;try{const pieces=getPackageInputs().map(box=>({weight:{pounds:Number(box.weightLb||0)+Number(box.weightOz||0)/16}}));normalizeInternationalCustoms(read(),pieces);error.textContent='';return true;}catch(e){error.textContent=e.message;if(!fields.exportStatement.value.trim()||!exportConfirmed.checked)paperwork.open=true;error.focus();return false;}}
 section.addEventListener('input',event=>{if(event.target!==section){error.textContent='';if(event.target!==$('customs-check')&&event.target!==exportConfirmed)invalidateChecks();updateTotal();}});fields.reason.addEventListener('change',()=>{invalidateChecks();synchronize();});
 // Keep entered goods, but a different destination needs a new shipper review.
 const destinationKey=()=>JSON.stringify(['country','destinationState','destinationCity','destination'].map(id=>$(id)?.value?.trim()||''));
 let lastDestination=destinationKey();
 function refreshDestination(){
  const next=destinationKey();
  if(next!==lastDestination){
   lastDestination=next;
   invalidateChecks();
  }
  refresh();
 }
 for(const name of ['shipsimple:boxes-changed','shipsimple:state'])document.addEventListener(name,refresh);
 document.addEventListener('shipsimple:address-filled',refreshDestination);
 $('country').addEventListener('change',refreshDestination);
 $('mode-select').addEventListener('change',refresh);
 for(const id of ['destinationState','destinationCity','destination'])for(const type of ['input','change'])$(id)?.addEventListener(type,refreshDestination);
 $('confirm-reset').addEventListener('click',()=>{for(const group of groups.values())group.node.remove();groups.clear();fields.reason.value='';fields.signer.value=fields.exportStatement.value=fields.invoiceNumber.value='';invalidateChecks();paperwork.open=false;error.textContent='';refresh();});
 function readDraft(){return {version:1,reason:fields.reason.value,signer:fields.signer.value,exportStatement:fields.exportStatement.value,invoiceNumber:fields.invoiceNumber.value,boxes:[...document.querySelectorAll('#package-boxes > .package-box')].map(box=>({items:(groups.get(box.id)?.items||[]).map(values)}))};}
 function applyDraft(value){
  for(const key of ['reason','signer','exportStatement','invoiceNumber'])fields[key].value=value?.[key]||'';
  synchronize();[...document.querySelectorAll('#package-boxes > .package-box')].forEach((box,index)=>{const group=groups.get(box.id);if(!group)return;for(const item of group.items)item.row.remove();group.items=[];for(const item of value?.boxes?.[index]?.items||[])addItem(group,item);if(!group.items.length&&fields.reason.value!=='DOCUMENTS')addItem(group);});
  invalidateChecks();paperwork.open=false;error.textContent='';refresh();
 }
 current={read,readDraft,applyDraft,validate,refresh};refresh();return current;
}
