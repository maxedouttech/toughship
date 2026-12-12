import {privateViewAllowed,privateViewIdentity} from './private-view-scope.mjs';
import {api,getContext,refreshConnectedState} from './connected.mjs';
import {formatMoney,parseMoneyToCents} from './quote-core.mjs';
import {setPackingCatalog,getPackingCatalog,getPackingSelection,setPackingQuantity,getMappedPackingQuantity} from './packing-state.mjs';
import {announce} from './app.mjs';
import {icon} from './counter-icons.mjs';
const $=id=>document.getElementById(id),node=(tag,value,css)=>{const el=document.createElement(tag);if(value!==undefined)el.textContent=value;if(css)el.className=css;return el;};
let initialized=false,dialog,busy=false,loadSequence=0,catalogRevision=0,inlineUnlock=false,expiryTimer,inventoryItems=[];
let publicLoad=0,publicOwner=null,publicFetching=null;
function counterIdentity(){const staff=getContext().state?.staff;if(staff?.identityRequired&&(staff.signInRequired||!staff.current))return null;return staff?.current?.id||'counter';}
async function loadCounterPrices({force=false}={}){
  const identity=counterIdentity();if(!identity){publicOwner=publicFetching=null;publicLoad++;return;}if(publicFetching===identity||!force&&publicOwner===identity)return;
  const sequence=++publicLoad;publicOwner=publicFetching=identity;
  try{const catalog=await api('/api/packing/catalog',undefined,'GET');if(sequence!==publicLoad||counterIdentity()!==identity)return;const before=getPackingCatalog();if(JSON.stringify(before)===JSON.stringify(catalog))return;let hadCharges=false;try{hadCharges=getPackingSelection().packingLines.length>0;}catch{}setPackingCatalog(catalog);if(before.revision!==catalog.revision&&hadCharges){const message='Packing prices changed. The old packing charges were cleared. Add them again or scan the box again before payment.';error(message);announce(message);}else error('');}
  catch(cause){if(sequence!==publicLoad||counterIdentity()!==identity)return;publicOwner=null;$('packing-price-note').textContent='Packing prices could not be loaded. Open Add packing charges to try again.';error(cause.message);}
  finally{if(sequence===publicLoad)publicFetching=null;}
}
function button(label,css='secondary-button'){const value=node('button',label,css);value.type='button';return value;}
function packingIcon(name){return /labor|work|service|pack(ing)? fee/i.test(name)?'tools':/tape/i.test(name)?'tape':/bubble|fill|cushion|paper/i.test(name)?'cushioning':/envelope|mailer/i.test(name)?'envelope':/tube/i.test(name)?'tube':'parcel';}
function picture(name,css='packing-item-picture'){const value=node('span',undefined,css);value.setAttribute('aria-hidden','true');value.append(icon(packingIcon(name),28));return value;}
function moneyField(input){const wrap=node('span',undefined,'packing-money-field'),prefix=node('span','$');wrap.dataset.moneyWrapper='true';prefix.setAttribute('aria-hidden','true');wrap.append(prefix,input);return wrap;}
function publicCatalog(catalog){return {revision:catalog.revision,items:catalog.items.map(({unitCostCents,...item})=>item)};}
function error(message){$('packing-error').textContent=message||'';}
function addPriceRow(parent,id,label){if($(id))return;const row=node('div'),title=node('dt',label),price=node('dd');row.id=id;row.hidden=true;price.id=id.replace('-row','-total');row.append(title,price);parent?.append(row);}
export async function initPacking(){
  if(initialized||!getContext().state)return;initialized=true;
  const details=node('details',undefined,'packing-section');details.id='packing-section';const summary=node('summary'),heading=node('span','Add packing charges'),total=node('strong','Optional');heading.id='packing-section-title';total.id='packing-summary-total';summary.append(heading,total);details.append(summary);
  const toolbar=node('div',undefined,'packing-section-toolbar'),description=node('p','Add supplies and packing work for this customer.','field-hint'),setup=button('Edit packing items & prices','text-button');setup.id='packing-setup-link';setup.addEventListener('click',openPackingSetup);toolbar.append(description,setup);details.append(toolbar,node('p','Use Add or Remove to change the quantity. These charges cover the whole shipment, with no shipping markup.','field-hint packing-counter-help'));
  const items=node('div',undefined,'packing-choices');items.id='packing-choices';const hint=node('p','Loading local packing items…','field-hint');hint.id='packing-price-note';const selected=node('div',undefined,'packing-selected');selected.id='packing-selected';selected.setAttribute('aria-live','polite');const alert=node('p',undefined,'field-error');alert.id='packing-error';alert.setAttribute('role','alert');details.append(items,hint,selected,alert);document.querySelector('#package-form .form-actions').before(details);
  // Quantity fields belong to retail packing, not the carrier parcel details.
  details.addEventListener('input',event=>event.stopPropagation());details.addEventListener('change',event=>event.stopPropagation());
  addPriceRow($('receipt-content')?.querySelector('.price-breakdown')||document.querySelector('#price-content .price-breakdown')||document.querySelector('.price-panel .price-breakdown'),'manual-packing-row','Packing charges');addPriceRow($('auto-price-content')?.querySelector('.price-breakdown'),'auto-packing-row','Packing charges');
  createManagerDialog();document.addEventListener('shipsimple:packing-changed',renderPacking);document.addEventListener('shipsimple:manager',managerStateChanged);document.addEventListener('shipsimple:state',()=>{managerStateChanged();loadCounterPrices({force:true});});document.addEventListener('shipsimple:shared-update',()=>loadCounterPrices({force:true}));details.addEventListener('toggle',()=>{if(details.open)loadCounterPrices({force:true});});
  await loadCounterPrices();
}
const quantityViews=new Map();
let rowKey;
function renderPacking(){
  if(!initialized)return;let selected;try{selected=getPackingSelection();}catch(cause){error(cause.message);return;}
  const catalog=getPackingCatalog(),area=$('packing-choices');const enabled=catalog.items.filter(item=>item.enabled),priced=enabled.filter(item=>Number.isSafeInteger(item.unitPriceCents));
  $('packing-price-note').textContent=!enabled.length?'No packing items have been added. You can continue with shipping only. A manager can use Edit packing items & prices to add items.':priced.length?'Packing is optional. Only add items this customer needs.':'A manager needs to set packing prices once. Choose Edit packing items & prices. You can continue with shipping only.';
  // Retain the controls across quantity changes. A blur must not remove the
  // button that is about to receive a click, or reset the keyboard position.
  const nextKey=JSON.stringify(enabled.map(item=>[item,getMappedPackingQuantity(item.id)]));
  const rebuild=rowKey!==nextKey;
  if(rebuild){rowKey=nextKey;quantityViews.clear();area.replaceChildren();}
  if(rebuild)for(const item of enabled){
    const row=node('div',undefined,'packing-choice');row.dataset.packingItem=item.id;const name=node('div',undefined,'packing-choice-name');name.append(node('strong',item.name),node('span',item.unitPriceCents===null?'Price not set':`${formatMoney(item.unitPriceCents)} each`));
    let quantity=0;
    const controls=node('div',undefined,'packing-quantity'),less=button('Remove'),quantityLabel=node('label','Quantity','packing-quantity-label'),input=document.createElement('input'),more=button('Add','primary-button');
    quantityLabel.append(input);
    const included=getMappedPackingQuantity(item.id);
    if(included)name.append(node('small',`${included} included from saved boxes. Remove those charges on their box cards.`,'field-hint'));
    less.setAttribute('aria-label',`Remove one ${item.name}`);
    more.setAttribute('aria-label',`Add one ${item.name}`);
    input.type='number';
    input.min=String(included);
    input.max='1000';
    input.step='1';
    input.inputMode='numeric';
    input.disabled=item.unitPriceCents===null;
    input.setAttribute('aria-label',`${item.name} quantity`);
    input.setAttribute('aria-describedby','packing-error');
    const change=value=>{
      try{
        if(!Number.isInteger(value))throw Error('Enter a whole quantity. To remove a charge, enter 0 or use Remove.');
        setPackingQuantity(item.id,value);
        error('');
      }catch(cause){
        error(cause.message);
        input.value=String(quantity);
      }
    };
    less.addEventListener('click',()=>change(quantity-1));
    more.addEventListener('click',()=>change(quantity+1));
    input.addEventListener('change',()=>change(input.valueAsNumber));
    input.addEventListener('keydown',event=>{
      if(event.key==='Enter'){
        event.preventDefault();
        event.stopPropagation();
        change(input.valueAsNumber);
      }
    });
    controls.append(less,quantityLabel,more);
    row.append(picture(item.name),name,controls);
    area.append(row);
    quantityViews.set(item.id,value=>{
      const active=document.activeElement;
      quantity=value;
      input.value=String(quantity);
      row.dataset.selected=String(quantity>0);
      less.disabled=quantity<=included||input.disabled;
      more.disabled=quantity>=1000||input.disabled;
      if((active===more||active===less)&&active.disabled)input.focus({preventScroll:true});
    });
  }
  for(const [id,update] of quantityViews)update(selected.packingLines.find(line=>line.itemId===id)?.quantity||0);




  $('packing-section-title').textContent=selected.packingLines.length?'Packing charges':'Add packing charges';$('packing-summary-total').textContent=selected.packingLines.length?formatMoney(selected.packingTotalCents):'Optional';const summary=$('packing-selected');summary.replaceChildren();if(selected.lines.length){for(const line of selected.lines){const receiptLine=node('p');receiptLine.append(node('span',`${line.quantity} × ${line.name}`),node('span',formatMoney(line.lineTotalCents)));summary.append(receiptLine);}const total=node('p',undefined,'packing-selected-total');total.append(node('span','Packing total'),node('strong',formatMoney(selected.packingTotalCents)));summary.append(total);}
}
let originalCatalog=null,pendingExit=null,managerKey=null,lastInput=null;
function catalogText(){
  const rows=[...$('packing-catalog-rows').children].filter(row=>row.dataset.removed!=='true');
  return JSON.stringify(rows.map(row=>[row.dataset.itemId,...[...row.querySelectorAll('[data-field]')].map(input=>input.type==='checkbox'?input.checked:input.value.trim())]));
}
function endDecision(){
  pendingExit=null;
  $('packing-discard-panel').hidden=true;
  $('packing-catalog-form').inert=false;
}
function clearPrivate(){
  clearTimeout(expiryTimer);
  loadSequence++;
  catalogRevision=0;
  inventoryItems=[];
  originalCatalog=managerKey=lastInput=null;
  endDecision();
  $('packing-manager-pin').value='';
  $('packing-catalog-search').value='';
  $('packing-catalog-rows').replaceChildren();
  $('packing-catalog-form').hidden=true;
  updateCatalogSummary();
}
function authorized(){
  const state=getContext().state;
  return privateViewAllowed(state,{owner:true})&&document.body.dataset.staffEntryRequired!=='true'&&
    (!managerKey||managerKey===privateViewIdentity(state));
}
function managerStateChanged(){
  if(!dialog?.open)return;
  if(!authorized()){
    if(managerKey&&managerKey!==privateViewIdentity(getContext().state))inlineUnlock=false;
    clearPrivate();
    $('packing-unlock-form').hidden=false;
    $('packing-manager-error').textContent='Manager access is locked. Unlock to review packing prices.';
  }
}
async function closeManager(finish=()=>dialog.close()){
  if(busy)return;
  if(inlineUnlock){
    busy=true;
    try{
      await api('/api/lock',{});
      inlineUnlock=false;
      await refreshConnectedState({invalidateQuotes:false});
    }catch{
      clearPrivate();
      $('packing-manager-error').textContent='Manager access could not be locked. Try closing this window again.';
      return;
    }finally{busy=false;}
  }
  clearPrivate();
  finish();
}
function setupExit(form,close){
  const panel=node('section',undefined,'packing-discard-panel');
  panel.id='packing-discard-panel';
  panel.hidden=true;
  panel.setAttribute('role','alert');
  const keep=button('Keep editing','primary-button'),discard=button('Discard changes');
  panel.append(node('h3','Leave without saving?'),node('p','Your packing prices and stock links have unsaved changes.'),keep,discard);
  dialog.append(panel);
  form.addEventListener('focusin',event=>{if(event.target.matches('input,select'))lastInput=event.target;});
  const resume=()=>{
    if(!authorized())return managerStateChanged();
    endDecision();
    (lastInput?.isConnected&&!lastInput.closest('[hidden]')?lastInput:$('packing-catalog-search')).focus();
  };
  const request=finish=>{
    if(busy)return;
    if(originalCatalog===null||originalCatalog===catalogText())return closeManager(finish);
    if(!authorized())return managerStateChanged();
    pendingExit=finish||(()=>dialog.close());
    form.inert=true;
    panel.hidden=false;
    keep.focus();
  };
  keep.addEventListener('click',resume);
  discard.addEventListener('click',()=>{
    if(!pendingExit)return;
    if(!authorized())return managerStateChanged();
    const finish=pendingExit;
    endDecision();
    closeManager(finish);
  });
  close.addEventListener('click',()=>request());
  dialog.addEventListener('cancel',event=>{event.preventDefault();if(pendingExit)resume();else request();});
  dialog.addEventListener('shipsimple:request-back',event=>{event.preventDefault();request(event.detail?.confirm);});
  dialog.addEventListener('close',()=>{if(!dialog.open)clearPrivate();});
  document.addEventListener('shipsimple:staff',managerStateChanged);
  document.addEventListener('shipsimple:staff-entry',managerStateChanged);
  form.addEventListener('input',event=>{
    if(!event.target.hasAttribute('aria-invalid'))return;
    event.target.removeAttribute('aria-invalid');
    $('packing-manager-error').textContent='';
  });
}
function invalidField(input){
  $('packing-catalog-search').value='';
  filterCatalogRows();
  const details=input.closest('details');
  if(details)details.open=true;
  input.setAttribute('aria-invalid','true');
  input.setAttribute('aria-describedby','packing-manager-error');
  requestAnimationFrame(()=>{if(dialog.open&&input.isConnected)input.focus();});
  throw Error('Use dollar prices with up to two decimal places, or leave the price blank.');
}


function createManagerDialog(){
  dialog=node('dialog',undefined,'packing-manager-dialog');dialog.id='packing-manager-dialog';dialog.setAttribute('aria-labelledby','packing-manager-title');const header=node('div',undefined,'dialog-heading packing-manager-heading'),title=node('div',undefined,'packing-manager-heading-copy');title.append(node('p','SUPPLIES & PACKING WORK','eyebrow'));const h=node('h2','Packing items & prices');h.id='packing-manager-title';title.append(h,node('p','A clear name. One customer price. Ready for the counter.','packing-heading-description'));const close=button('Close','secondary-button');close.id='packing-manager-close';close.setAttribute('aria-label','Close packing items and prices');const hero=picture('Packing box','packing-manager-picture');header.append(hero,title,close);const hint=node('p','Set the price customers pay for each box, material or packing service. Past receipts keep their original prices.','dialog-intro'),alert=node('p',undefined,'field-error');alert.id='packing-manager-error';alert.setAttribute('role','alert');
  const unlock=node('form');unlock.id='packing-unlock-form';unlock.append(node('h3','Owner access'),node('p','Enter the owner PIN to change packing items and prices.','packing-unlock-copy'));const label=node('label','Manager PIN or passphrase'),pin=document.createElement('input');pin.id='packing-manager-pin';pin.type='password';pin.autocomplete='current-password';pin.maxLength=128;pin.required=true;label.append(pin);const unlockButton=node('button','Unlock to manage items','primary-button full-width');unlockButton.type='submit';unlock.append(label,unlockButton);
  const form=node('form');form.id='packing-catalog-form';form.hidden=true;form.noValidate=true;const toolbar=node('div',undefined,'packing-catalog-toolbar'),count=node('p','Your packing items');count.id='packing-item-count';const rows=node('div',undefined,'packing-catalog-rows');rows.id='packing-catalog-rows';const empty=node('p','No items yet. Choose Add item to create your first material or labor charge.','packing-empty');empty.id='packing-catalog-empty';empty.hidden=true;const add=button('Add item','primary-button');add.id='packing-add-item';add.addEventListener('click',()=>{if([...rows.children].filter(row=>row.dataset.removed!=='true').length>=100){$('packing-manager-error').textContent='Use up to 100 packing items.';return;}$('packing-catalog-search').value='';addCatalogRow({id:'custom-'+crypto.randomUUID(),name:'',unitPriceCents:null,unitCostCents:null,enabled:true});rows.lastElementChild.querySelector('[data-field=name]').focus();});toolbar.append(count,add);const searchRow=node('div',undefined,'packing-catalog-find'),searchLabel=node('label','Find a packing item'),search=document.createElement('input');search.id='packing-catalog-search';search.type='search';search.placeholder='Type an item name';search.autocomplete='off';search.maxLength=80;search.setAttribute('aria-controls','packing-catalog-rows');search.addEventListener('input',filterCatalogRows);searchLabel.append(search);const noMatch=node('p','No matching items. Try a different name.','packing-empty');noMatch.id='packing-catalog-no-match';noMatch.hidden=true;searchRow.append(searchLabel);rows.addEventListener('toggle',updateCatalogSummary,true);window.addEventListener('resize',()=>{if(dialog.open)updateCatalogSummary();});const save=node('button','Save changes','primary-button');save.id='packing-save-catalog';save.type='submit';const cancel=button('Cancel');cancel.id='packing-cancel';cancel.addEventListener('click',()=>closeManager());const footer=node('div',undefined,'packing-catalog-footer'),note=node('p','Save changes to update the store. Cancel keeps your saved prices.','field-hint'),actions=node('div',undefined,'packing-catalog-actions');actions.append(cancel,save);footer.append(note,actions);form.append(toolbar,searchRow,empty,noMatch,rows,footer);dialog.append(header,hint,alert,unlock,form);document.body.append(dialog);
  setupExit(form,close);
  unlock.addEventListener('submit',async event=>{event.preventDefault();if(busy)return;busy=true;unlockButton.disabled=true;$('packing-manager-error').textContent='';try{await api('/api/unlock',{pin:pin.value});pin.value='';inlineUnlock=true;await refreshConnectedState({invalidateQuotes:false});await loadManagerCatalog();}catch(cause){pin.value='';$('packing-manager-error').textContent=cause.message;}finally{busy=false;unlockButton.disabled=false;}});
  form.addEventListener('submit',async event=>{event.preventDefault();if(busy||pendingExit)return;if(!authorized())return managerStateChanged();busy=true;let savedChanges=false;rows.inert=true;save.disabled=true;cancel.disabled=add.disabled=true;$('packing-manager-error').textContent='';try{const items=[...rows.children].filter(row=>row.dataset.removed!=='true').map(row=>{const value=key=>row.querySelector(`[data-field=${key}]`).value.trim(),amount=key=>{const raw=value(key);if(!raw)return null;const cents=parseMoneyToCents(raw);if(cents===null)invalidField(row.querySelector('[data-field='+key+']'));return cents;};return {id:row.dataset.itemId,name:value('name'),unitPriceCents:amount('price'),unitCostCents:amount('cost'),enabled:row.querySelector('[data-field=enabled]').checked,...(value('inventory')?{inventoryItemId:value('inventory')}:{})};});const saved=await api('/api/packing/catalog',{expectedRevision:catalogRevision,items});savedChanges=true;setPackingCatalog(publicCatalog(saved));announce('Packing list saved.');await closeAfterSave();}catch(cause){$('packing-manager-error').textContent=savedChanges?'Your changes were saved. Close this window to finish locking manager access.':cause.message;if(cause.status===401||cause.status===403){clearPrivate();unlock.hidden=false;}}finally{busy=false;rows.inert=false;save.disabled=cancel.disabled=add.disabled=false;}});
}
async function closeAfterSave(){clearPrivate();if(inlineUnlock){await api('/api/lock',{});inlineUnlock=false;await refreshConnectedState({invalidateQuotes:false});}dialog.close();}
function addCatalogRow(item){
  const row=node('fieldset',undefined,'packing-catalog-item');row.dataset.itemId=item.id;const legend=node('legend',item.name||'New item');row.append(legend);const fields=node('div',undefined,'packing-item-fields'),illustration=picture(item.name,'packing-catalog-picture'),availability=node('span',undefined,'packing-item-availability');fields.append(illustration,availability);function updateAvailability(){const enabled=fields.querySelector('[data-field=enabled]')?.checked??item.enabled,raw=fields.querySelector('[data-field=price]')?.value.trim()||'',valid=raw!==''&&parseMoneyToCents(raw)!==null;availability.textContent=!enabled?'Hidden at counter':valid?'Ready to sell':'Set a price to sell';availability.dataset.state=!enabled?'hidden':valid?'ready':'unpriced';}for(const[key,label,value]of [['name','Item name',item.name],['price','Customer price ($)',item.unitPriceCents===null?'':(item.unitPriceCents/100).toFixed(2)]]){const owner=node('label',label),input=document.createElement('input');input.type='text';input.dataset.field=key;input.value=value;input.maxLength=key==='name'?80:12;input.autocomplete='off';if(key==='name')input.placeholder='e.g. Medium box or Packing labor';else{input.inputMode='decimal';input.placeholder='0.00';input.addEventListener('input',updateAvailability);}owner.append(key==='price'?moneyField(input):input);fields.append(owner);if(key==='name')input.addEventListener('input',()=>{legend.textContent=input.value.trim()||'New item';illustration.replaceChildren(icon(packingIcon(input.value),28));updateRemoveLabel();});}
  const options=node('details',undefined,'packing-item-options');options.append(node('summary','Stock count & more options'));const cost=node('label','Your cost ($) · optional'),costInput=document.createElement('input');costInput.dataset.field='cost';costInput.inputMode='decimal';costInput.maxLength=12;costInput.autocomplete='off';costInput.placeholder='0.00';costInput.value=item.unitCostCents===null?'':(item.unitCostCents/100).toFixed(2);cost.append(moneyField(costInput));const enabled=node('label','Show this item at the counter','checkbox-label'),checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.dataset.field='enabled';checkbox.checked=item.enabled;checkbox.addEventListener('change',updateAvailability);enabled.prepend(checkbox);const stock=node('label','Take stock from · optional'),stockInput=document.createElement('select');stockInput.dataset.field='inventory';const none=node('option','Do not count stock');none.value='';stockInput.append(none);const eligible=inventoryItems.filter(value=>value.active&&value.trackStock&&['products','packing'].includes(value.category));for(const value of eligible){const option=node('option',value.name+' · '+value.stockQuantity+' in stock');option.value=value.id;stockInput.append(option);}if(item.inventoryItemId&&!eligible.some(value=>value.id===item.inventoryItemId)){const old=node('option','Saved item is unavailable — choose another');old.value=item.inventoryItemId;stockInput.append(old);}stockInput.value=item.inventoryItemId||'';stock.append(stockInput);options.append(stock,node('p','Each paid charge takes 1 of this item from Items & stock. Leave labor unlinked. An unpaid sale does not use stock.','field-hint packing-stock-hint'),cost,enabled,node('p','Your cost stays in manager reports. Uncheck Show to hide an item without deleting it.','field-hint'));if(!eligible.length)options.append(node('p','To start counting supplies, add them in Items & stock and turn on Keep a count of this item in stock. Then return here to choose one.','field-hint'));fields.append(options);updateAvailability();
  const remove=button('Remove item','text-button packing-remove-item'),removed=node('div',undefined,'packing-removed-message'),removedText=node('span'),undo=button('Undo','secondary-button');remove.prepend(icon('trash',18));undo.dataset.action='undo';removed.hidden=true;removed.append(removedText,undo);function updateRemoveLabel(){remove.setAttribute('aria-label','Remove item: '+(row.querySelector('[data-field=name]')?.value.trim()||'New item'));}remove.addEventListener('click',()=>{if(busy)return;row.dataset.removed='true';fields.hidden=remove.hidden=true;removedText.textContent=(row.querySelector('[data-field=name]').value.trim()||'New item')+' will be removed when you save.';removed.hidden=false;updateCatalogSummary();undo.focus();});undo.addEventListener('click',()=>{if(busy)return;delete row.dataset.removed;fields.hidden=remove.hidden=false;removed.hidden=true;updateCatalogSummary();remove.focus();});row.append(fields,remove,removed);$('packing-catalog-rows').append(row);updateRemoveLabel();updateCatalogSummary();
}
function filterCatalogRows(){const query=$('packing-catalog-search')?.value.trim().toLocaleLowerCase()||'',rows=$('packing-catalog-rows');if(!rows)return;let shown=0;for(const row of rows.children){const name=row.querySelector('[data-field=name]')?.value.toLocaleLowerCase()||'';row.hidden=!!query&&!name.includes(query);if(!row.hidden)shown++;}if($('packing-catalog-no-match'))$('packing-catalog-no-match').hidden=!query||shown>0;}
function updateCatalogSummary(){const rows=$('packing-catalog-rows');if(!rows)return;const remaining=[...rows.children].filter(row=>row.dataset.removed!=='true').length,removed=rows.children.length-remaining;if($('packing-item-count'))$('packing-item-count').textContent=`${remaining} item${remaining===1?'':'s'}${removed?' · '+removed+' to remove':''}`;if($('packing-catalog-empty'))$('packing-catalog-empty').hidden=remaining!==0;filterCatalogRows();requestAnimationFrame(()=>{if($('packing-item-count'))$('packing-item-count').dataset.overflow=String(dialog?.open&&!$('packing-catalog-form').hidden&&rows.scrollHeight>rows.clientHeight+1);});}
async function loadManagerCatalog(){
  managerKey=privateViewIdentity(getContext().state);
  const sequence=++loadSequence;const [catalog,inventory]=await Promise.all([api('/api/packing/catalog?costs=1',undefined,'GET'),api('/api/register/catalog?costs=1',undefined,'GET')]);if(sequence!==loadSequence||!dialog.open)return;if(!authorized())return managerStateChanged();inventoryItems=inventory.items||[];$('packing-catalog-rows').replaceChildren();catalogRevision=catalog.revision;for(const item of catalog.items)addCatalogRow(item);originalCatalog=catalogText();$('packing-catalog-rows').scrollTop=0;updateCatalogSummary();$('packing-unlock-form').hidden=true;$('packing-catalog-form').hidden=false;const expires=getContext().state?.manager?.expiresAt||Date.now();clearTimeout(expiryTimer);expiryTimer=setTimeout(managerStateChanged,Math.max(0,expires-Date.now()+25));
}
export async function openPackingSetup(){
  await initPacking();if(!dialog)return;if(dialog.open)return;clearPrivate();$('packing-manager-error').textContent='';$('packing-unlock-form').hidden=false;dialog.showModal();if(getContext().state?.manager?.unlocked){try{await loadManagerCatalog();}catch(cause){$('packing-manager-error').textContent=cause.message;}}else $('packing-manager-pin').focus();
}
document.addEventListener('shipsimple:packing-setup-open',openPackingSetup);
