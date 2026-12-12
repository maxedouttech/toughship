import {formatMoney,parseMoneyToCents} from './quote-core.mjs';
import {icon} from './counter-icons.mjs';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;};
const button=(text,action,primary=false)=>{const n=el('button',text,'rc-button'+(primary?' rc-primary':''));n.type='button';n.addEventListener('click',action);return n;};
const money=cents=>formatMoney(cents);
function moneyField(label,id,value,onInput){const wrap=el('label',label,'rc-field'),shell=el('span',undefined,'rc-money');shell.dataset.moneyWrapper='true';const prefix=el('span','$','rc-dollar'),input=el('input');input.id=id;input.type='text';input.inputMode='decimal';input.maxLength=12;input.autocomplete='off';input.dataset.money='usd';input.value=value===null?'':(value/100).toFixed(2);prefix.setAttribute('aria-hidden','true');shell.append(prefix,input);wrap.append(shell);input.addEventListener('input',()=>onInput(input.value));input.addEventListener('blur',()=>{const parsed=parseMoneyToCents(input.value.trim());if(parsed!==null&&parsed>=0){input.value=(parsed/100).toFixed(2);onInput(input.value);}});return {wrap,input};}
function styles(){if(document.getElementById('return-charge-styles'))return;const css=el('link');css.id='return-charge-styles';css.rel='stylesheet';css.href='./return-charges-ui.css';document.head.append(css);}

export function mountReturnCharges(container,{record,api,getContext,openRegister,getStaff=()=>'',draft=null}={}){
 styles();const section=el('section',undefined,'rc-panel');section.id='return-charge-panel';container.append(section);
 let alive=true,busy=false,options=null,status=null,loadFailed=false,editing=false,printSelected=false,packingSelected=false,printingQuantity=record.packageCount,printingPrice='',laborPrice='',items=new Map(),request=null,uncertain=false,needsReview=false,addMore=false,newCharge=false,notice='',removeRegisterClose=null,fieldIssue=null,focusAfter=null,expiryTimer=null;
 const supplyNames=new Map(draft?.supplyNames||[]);
 let supplyQuery=draft?.supplyQuery||'';
 if(draft){({editing,printSelected,packingSelected,printingQuantity,printingPrice,laborPrice,request,uncertain,needsReview,addMore,newCharge}=draft);items=new Map(draft.items);if(request)uncertain=true;}
 const viewer=()=>getContext()?.state?.staff?.current?.id||getContext()?.state?.staff?.current?.name||'counter',initialViewer=viewer();
 const deadline=()=>{const state=getContext()?.state,staff=state?.staff;if(Number.isFinite(staff?.current?.expiresAt))return staff.current.expiresAt;if(staff?.enabled&&staff.ownerUnlocked&&Number.isFinite(state?.manager?.expiresAt))return state.manager.expiresAt;return Infinity;};
 const current=()=>alive&&section.isConnected&&getContext()?.state&&!getContext().state.staff?.signInRequired&&deadline()>Date.now()&&document.body.dataset.hubOffline!=='true'&&viewer()===initialViewer,owner=()=>getContext()?.state?.manager?.unlocked===true&&(!Number.isFinite(getContext().state.manager.expiresAt)||getContext().state.manager.expiresAt>Date.now()),staff=()=>getContext()?.state?.staff?.current?.name||String(getStaff()||'').trim()||(getContext()?.state?.staff?.ownerUnlocked?'Owner':'Counter staff');
 function accessChanged(){clearTimeout(expiryTimer);if(!alive)return;if(!current()){document.dispatchEvent(new CustomEvent('shipsimple:return-access-ended'));if(!alive)return;request=null;items.clear();printingPrice='';laborPrice='';section.replaceChildren(el('p','Sign in again to review the saved return fees.','rc-warning'));return;}if(Number.isFinite(deadline()))expiryTimer=setTimeout(accessChanged,Math.max(1,Math.min(deadline()-Date.now()+5,2147483647)));}
 const call=(path,payload,method='POST')=>api('/api/return-charges'+path,payload,method);
 function lock(value){busy=value;section.setAttribute('aria-busy',String(value));for(const n of section.querySelectorAll('button,input')){if(value){n.dataset.rcWasDisabled=String(n.disabled);n.disabled=true;}else if(n.dataset.rcWasDisabled!==undefined){n.disabled=n.dataset.rcWasDisabled==='true';delete n.dataset.rcWasDisabled;}}}
 function clearIssue(){section.querySelector('#rc-field-error')?.remove();if(fieldIssue){const {input,invalid,described}=fieldIssue;if(invalid===null)input.removeAttribute('aria-invalid');else input.setAttribute('aria-invalid',invalid);if(described===null)input.removeAttribute('aria-describedby');else input.setAttribute('aria-describedby',described);fieldIssue=null;}focusAfter=null;}
 function invalid(text,selector){throw Object.assign(Error(text),{returnChargeField:selector});}
 function showIssue(error){clearIssue();const input=section.querySelector(error.returnChargeField);if(!input){notice=error.message;render();return;}fieldIssue={input,invalid:input.getAttribute('aria-invalid'),described:input.getAttribute('aria-describedby')};const hint=el('p',error.message,'rc-warning');hint.id='rc-field-error';hint.setAttribute('role','alert');input.setAttribute('aria-invalid','true');input.setAttribute('aria-describedby',[fieldIssue.described,'rc-field-error'].filter(Boolean).join(' '));(input.closest('.rc-field,.rc-item')||input).after(hint);focusAfter=input;}
 async function run(fn){if(busy)return;clearIssue();lock(true);notice='';try{await fn();}catch(error){if(current()){if(error.returnChargeField)showIssue(error);else{notice=error.message||'This charge could not be confirmed. Check the saved sale before adding it again.';render();}}}finally{lock(false);if(focusAfter?.isConnected){focusAfter.focus({preventScroll:true});(focusAfter.closest('.rc-field,.rc-item')||focusAfter).scrollIntoView({block:'nearest'});focusAfter=null;}}}
 async function refresh(){const [a,b]=await Promise.all([call('/options',undefined,'GET'),call('/'+record.id,undefined,'GET')]);if(!current())return;options=a;status=b;if(b.pendingRequest){request=b.pendingRequest;uncertain=true;}if(!editing){printingPrice=a.settings.printingUnitPriceCents===null?'':(a.settings.printingUnitPriceCents/100).toFixed(2);laborPrice=a.settings.packingLaborCents===null?'':(a.settings.packingLaborCents/100).toFixed(2);}render();}
 async function loadSavedCharges(){
  loadFailed=false;render();
  try{await refresh();}catch{if(current()){loadFailed=true;render();}}
 }
 function resetRequest(){request=null;notice='';}
 function changed(){resetRequest();drawTotals();}
 function packingSupplies(block){
  const searchWrap=el('label','Find packing supplies','rc-field'),search=el('input');
  search.id='rc-item-search';
  search.type='search';
  search.placeholder='Box, tape or another item';
  search.value=supplyQuery;
  searchWrap.append(search);
  const list=el('div',undefined,'rc-items');
  list.id='rc-items';
  const catalog=new Map(options.items.map(item=>[item.id,item]));
  let limit=12;
  function supplyRow(item){
    const row=el('label',undefined,'rc-item'),words=el('span');
    words.append(el('strong',item.name),el('small',money(item.unitPriceCents)+' each'));
    const qty=el('input');
    qty.type='number';
    qty.min=0;
    qty.max=1000;
    qty.step=1;
    qty.value=items.has(item.id)?(items.get(item.id)??''):0;
    if(items.get(item.id)===null)qty.placeholder='Re-enter';
    qty.setAttribute('aria-label','Quantity of '+item.name);
    qty.dataset.itemId=item.id;
    qty.addEventListener('input',()=>{
      // Number inputs expose incomplete text such as "2e" as an empty value.
      // Keep it invalid across filters and staff switches until explicitly fixed.
      const value=qty.validity.badInput?null:Number(qty.value);
      if(value!==0){
        items.set(item.id,value);
        supplyNames.set(item.id,item.name);
      }else items.delete(item.id);
      changed();
    });
    row.append(words,qty);
    return row;
  }
  function unavailableRow(id){
    const name=supplyNames.get(id)||'Selected supply';
    const row=el('div',undefined,'rc-item rc-warning');
    const remove=button('Remove',()=>{
      clearIssue();
      items.delete(id);
      changed();
      fill();
      search.focus();
    });
    remove.dataset.removeSupply=id;
    remove.setAttribute('aria-label','Remove unavailable supply '+name);
    const quantity=items.get(id);
    const explanation=el('span',name+(quantity===null?'':' × '+quantity)+' is no longer available. Remove it to continue.');
    explanation.id='rc-unavailable-'+id;
    remove.setAttribute('aria-describedby',explanation.id);
    row.append(explanation,remove);
    return row;
  }
  function fill(){
    list.replaceChildren();
    const query=supplyQuery.trim().toLowerCase();
    const matching=options.items.filter(item=>item.name.toLowerCase().includes(query));
    const page=matching.slice(0,limit);
    const visible=new Set(page.map(item=>item.id));
    const retained=[...items.keys()].filter(id=>!visible.has(id));
    // Keep quantities reachable even when the current filter or page omits them.
    if(retained.length){
      list.append(el('strong','Other selected supplies'));
      for(const id of retained)list.append(catalog.has(id)?supplyRow(catalog.get(id)):unavailableRow(id));
      list.append(el('strong','Search results'));
    }
    for(const item of page)list.append(supplyRow(item));
    if(!matching.length)list.append(el('p','No matching item. Add packing supplies in Items & stock.','rc-muted'));
    if(matching.length>limit){
      list.append(button('Show '+Math.min(12,matching.length-limit)+' more supplies',()=>{
        const next=matching[limit].id;
        limit+=12;
        fill();
        list.querySelector('[data-item-id="'+next+'"]')?.focus();
      }));
    }
  }
  search.addEventListener('input',()=>{
    supplyQuery=search.value;
    limit=12;
    fill();
  });
  fill();
  block.append(searchWrap,list,button('Remove packing fees',()=>{
    packingSelected=false;
    items.clear();
    supplyQuery='';
    changed();
    render();
  }));
 }
 function amounts(){
  const lines=[];if(printSelected){const unit=parseMoneyToCents(printingPrice.trim());if(unit===null||unit<0||!Number.isInteger(printingQuantity)||printingQuantity<1||printingQuantity>1000)return null;lines.push({name:'Label printing',quantity:printingQuantity,unitPriceCents:unit,category:'services'});}
  if(packingSelected&&laborPrice.trim()){const unit=parseMoneyToCents(laborPrice.trim());if(unit===null||unit<0)return null;lines.push({name:'Packing work',quantity:1,unitPriceCents:unit,category:'services'});}
  for(const[id,quantity]of items){const item=options?.items.find(i=>i.id===id);if(!item||!Number.isInteger(quantity)||quantity<1||quantity>1000)return null;lines.push({...item,quantity});}
  let subtotal=0,tax=0;for(const line of lines){const value=line.quantity*line.unitPriceCents;if(!Number.isSafeInteger(value)||value>100000000)return null;subtotal+=value;const rule=options?.taxRules?.[line.category];if(!rule)return null;tax+=Number((BigInt(value)*BigInt(rule.rateMillionths)+500000n)/1000000n);}return {lines,subtotal,tax,total:subtotal+tax};
 }
 function drawTotals(){const target=section.querySelector('#rc-totals');if(!target)return;target.replaceChildren();const value=amounts();if(!options?.taxConfigured){target.append(el('p','The owner must finish approved register tax settings before charging.','rc-warning'));return;}if(!value){
    const missing=[...items.keys()].some(id=>!options.items.some(item=>item.id===id));
    target.append(el('p',missing?'Remove unavailable supplies to see the current total.':'Check the prices and quantities to see the total.',missing?'rc-warning':'rc-muted'));
    return;
  }for(const line of value.lines){const row=el('div',undefined,'rc-total-row');row.append(el('span',`${line.name}${line.quantity>1?' × '+line.quantity:''}`),el('strong',money(line.quantity*line.unitPriceCents)));target.append(row);}for(const[label,amount]of [['Before tax',value.subtotal],['Tax',value.tax],['Total to add',value.total]]){const row=el('div',undefined,'rc-total-row');row.append(el('span',label),el('strong',money(amount)));if(label==='Total to add')row.classList.add('rc-grand');target.append(row);}}
 function pick(type){editing=true;if(type==='printing')printSelected=true;else packingSelected=true;render();section.querySelector(type==='printing'?'#rc-print-price':'#rc-packing-work')?.focus();}
 function render(){if(!alive||!section.isConnected)return;section.replaceChildren();const head=el('div',undefined,'rc-heading');head.append(icon('register',29),el('h3','Retail items & return fees'));section.append(head);
  if(notice){const p=el('p',notice,'rc-warning');p.id='rc-message';p.setAttribute('role','alert');section.append(p);}
  if(!getContext()?.state){section.append(el('p','Open the Windows app to add return fees to the register.','rc-muted'));return;}
  if(loadFailed){
   const explanation=el('p','The return is saved. Its printing and packing charges could not be loaded.','rc-warning');explanation.setAttribute('role','alert');
   const retry=button('Try loading charges again',()=>run(loadSavedCharges),true);retry.id='rc-load-again';
   section.append(explanation,retry);return;
  }
  if(!options||!status){const loading=el('p','Loading the return’s saved charges…','rc-muted');loading.setAttribute('role','status');section.append(loading);return;}
  if(uncertain){section.append(el('p','Check the saved fees before entering them again. This uses the original request, so a successful add is reused.','rc-warning'));const retry=button('Check saved fees',()=>run(addFees),true);retry.id='rc-retry';section.append(retry);if(needsReview&&status.cartId)section.append(button('Review the unfinished sale',()=>run(pay)));return;}
  if(!editing&&status.cartId){const labels={paid:'Paid',unpaid:'Added to the sale',other_register:'This sale is at another register',needs_review:'Check the saved receipt',preparing:'Check the saved charge'};section.append(el('strong',labels[status.status]||'Saved return sale','rc-state'));for(const line of status.charges||[]){const row=el('div',undefined,'rc-total-row');row.append(el('span',line.name),el('strong',money(line.amountCents)));section.append(row);}if(status.cart){for(const[label,value]of [['Tax',status.cart.taxCents],['Sale total',status.cart.totalCents]]){const row=el('div',undefined,'rc-total-row');row.append(el('span',label),el('strong',money(value)));section.append(row);}}
   if(status.status==='needs_review')section.append(el('p','Some fees were changed, removed or refunded. Open the saved receipt before collecting any more money.','rc-warning'));
   if(status.status==='unpaid'&&!status.preparing)section.append(el('p','In the register, scan or choose retail items. The items and these fees will be on one receipt.','rc-muted'));
   const open=button(status.status==='paid'||status.saleId?'Open paid receipt':status.status==='unpaid'&&!status.preparing?'Add items or take payment':'Open this saved sale',()=>run(pay),true);open.id='rc-pay';section.append(open);if(record.status!=='cancelled'&&status.status==='unpaid')section.append(button('Add more fees to this sale',()=>{addMore=true;newCharge=false;editing=true;printSelected=false;packingSelected=false;items.clear();supplyQuery='';resetRequest();render();}));if(record.status!=='cancelled'&&status.status==='paid')section.append(button('Add another charge',()=>{newCharge=true;addMore=false;editing=true;printSelected=false;packingSelected=false;items.clear();supplyQuery='';resetRequest();render();}));
   if(status.preparing)section.append(el('p','A previous add may have stopped part-way. Keep this saved sale and check it before adding the same work again.','rc-warning'));return;
  }
  if(record.status==='cancelled'){section.append(el('p','This return record is cancelled. Existing charges can still be reviewed, but new fees cannot be added here.','rc-warning'));return;}
  section.append(el('p','Add any printing or packing fees first. Then add retail items in the register for one checkout.','rc-muted'));const choices=el('div',undefined,'rc-actions'),printing=button(printSelected?'Printing selected':'Add printing',()=>pick('printing')),packing=button(packingSelected?'Packing selected':'Add packing',()=>pick('packing'));printing.id='rc-add-printing';packing.id='rc-add-packing';choices.append(printing,packing);if(!editing&&status.status==='none'&&openRegister){const retail=button('Start retail sale',()=>run(()=>openSale()),true);retail.id='rc-retail-only';choices.append(retail);}section.append(choices);
  if(!editing&&status.status==='none')section.append(el('p','A free drop-off is already recorded. The drop-off receipt shows which boxes you received.','rc-muted'));
  if(!editing)return;
  if(printSelected&&record.returnDetails?.labelDocument){
   const pages=record.returnDetails.labelDocument.pages.length;
   section.append(el('p',`${pages} label page${pages===1?'':'s'} matched to this return. Charge for the labels you printed for this customer.`,'rc-muted'));
  }
  if(newCharge)section.append(el('p','This creates a new sale for additional work. The earlier paid receipt is kept.','rc-warning'));
  if(printSelected){const block=el('section',undefined,'rc-box');block.append(el('h4','Label printing'));const row=el('div',undefined,'rc-grid'),quantityWrap=el('label','Number of labels to charge for','rc-field'),quantity=el('input');quantity.id='rc-print-quantity';quantity.type='number';quantity.min=1;quantity.max=1000;quantity.step=1;quantity.value=printingQuantity;quantityWrap.append(quantity);quantity.addEventListener('input',()=>{printingQuantity=Number(quantity.value);changed();});const price=moneyField('Price per label ($)','rc-print-price',parseMoneyToCents(printingPrice.trim()),value=>{printingPrice=value;changed();});price.input.value=printingPrice;row.append(quantityWrap,price.wrap);block.append(row,el('p','The label count starts with the box count. Change it to the number you are charging for. Opening or printing a file does not add a fee by itself.','rc-muted'),button('Remove printing fee',()=>{printSelected=false;changed();render();}));section.append(block);}
  if(packingSelected){const block=el('section',undefined,'rc-box');block.append(el('h4','Packing'));const work=moneyField('Packing work ($) · optional','rc-packing-work',parseMoneyToCents(laborPrice.trim()),value=>{laborPrice=value;changed();});work.input.value=laborPrice;block.append(work.wrap,el('p','Printing and packing work use the register’s Services tax setting. Supplies use each saved item’s category. Prices here are before tax.','rc-muted'));
   packingSupplies(block);
   section.append(block);
  }
  const totals=el('div',undefined,'rc-totals');totals.id='rc-totals';section.append(totals);drawTotals();const add=button(request?'Check saved fees':'Add fees to sale',()=>run(addFees),true);add.id='rc-add-cart';add.disabled=!options.taxConfigured;section.append(add,button('Cancel fee entry',()=>{editing=false;printSelected=false;packingSelected=false;items.clear();supplyQuery='';request=null;render();}));if(owner())section.append(button('Set usual printing & packing prices',()=>openReturnChargeSettings({api,getContext,onSaved:refresh})));if(busy)lock(true);
 }
 async function addFees(){if(!current())return;if(!request){if(printSelected){if(!Number.isInteger(printingQuantity)||printingQuantity<1||printingQuantity>1000)invalid('Enter the number of labels, from 1 to 1,000.','#rc-print-quantity');if(parseMoneyToCents(printingPrice.trim())===null)invalid('Enter the price to charge for each label.','#rc-print-price');}if(packingSelected&&laborPrice.trim()&&parseMoneyToCents(laborPrice.trim())===null)invalid('Enter a packing-work price such as 5.00, or leave it blank.','#rc-packing-work');for(const[id,quantity]of items){
    if(!options.items.some(item=>item.id===id)){
      focusAfter=section.querySelector(`[data-remove-supply="${id}"]`);
      return;
    }
    if(!Number.isInteger(quantity)||quantity<1||quantity>1000)invalid('Enter the item quantity, from 1 to 1,000.',`[data-item-id="${id}"]`);
   }
   const value=amounts();if(!value||!value.total)throw Error('Enter at least one priced printing or packing fee. Free work does not need a sale.');request={requestId:crypto.randomUUID(),expectedOptionsFingerprint:options.fingerprint,...(printSelected?{printing:{quantity:printingQuantity,unitPriceCents:parseMoneyToCents(printingPrice.trim())}}:{}),...(packingSelected&&laborPrice.trim()?{packingLaborCents:parseMoneyToCents(laborPrice.trim())}:{}),items:[...items].map(([itemId,quantity])=>({itemId,quantity})),staff:staff(),...(status.cartId?{expectedCartId:status.cartId}:{}),...(addMore?{addMoreConfirmed:true}:{}),...(newCharge?{newChargeConfirmed:true}:{})};}
  try{const result=await call('/'+record.id+'/prepare',request);if(!current())return;status=result;editing=false;request=null;uncertain=false;needsReview=false;addMore=false;newCharge=false;document.dispatchEvent(new CustomEvent('shipsimple:cart-selected',{detail:{cartId:result.cartId}}));render();focusAfter=section.querySelector('#rc-pay');}catch(error){if(!current())return;if(error.status&&error.status<500){if(uncertain){needsReview=true;notice=error.message;render();return;}request=null;if(['RETURN_CHARGE_PRICES_CHANGED','REGISTER_TAX_SETUP_REQUIRED','RETURN_CHARGE_CHANGED'].includes(error.code)){await refresh();if(!current())return;if(status.preparing)needsReview=true;notice='Prices or tax settings changed. Your entered fees are kept; review the current item prices and total before choosing Add fees to sale again.';render();return;}}else{uncertain=true;notice='The add reply was interrupted. Choose Check saved fees before adding the same work again.';render();return;}throw error;}
 }
 function pay(){if(status?.cartId)return openSale(status.cartId);}
 async function openSale(cartId){
  if(!openRegister)return;
  removeRegisterClose?.();
  const options=cartId?{
   cartId,returnFees:status.status==='unpaid'&&!status.preparing,
   onPaid:async()=>{if(current())await refresh();},
  }:{newSale:true};
  await openRegister({...options,returnTo:'returns'});
  const modal=document.getElementById('register-dialog');
  if(!modal?.open||!current())return;
  modal.querySelector('#register-search')?.focus({preventScroll:true});
  const returned=()=>{
   if(modal.open)return;
   modal.removeEventListener('close',returned);removeRegisterClose=null;
   if(current())refresh().then(()=>section.querySelector(cartId?'#rc-pay':'#rc-retail-only')?.focus({preventScroll:true})).catch(error=>{if(current()){notice=error.message;render();}});
  };
  modal.addEventListener('close',returned);
  removeRegisterClose=()=>modal.removeEventListener('close',returned);
 }
 section.addEventListener('input',()=>{if(fieldIssue)clearIssue();});section.addEventListener('change',()=>{if(fieldIssue)clearIssue();});
 for(const name of ['shipsimple:state','shipsimple:staff'])document.addEventListener(name,accessChanged);
 if(current()){accessChanged();void loadSavedCharges();}else render();
 return {destroy(){alive=false;clearTimeout(expiryTimer);for(const name of ['shipsimple:state','shipsimple:staff'])document.removeEventListener(name,accessChanged);removeRegisterClose?.();section.remove();},refresh,snapshot:()=>structuredClone({editing,printSelected,packingSelected,printingQuantity,printingPrice,laborPrice,items:[...items],supplyNames:[...supplyNames].filter(([id])=>items.has(id)),supplyQuery,request,uncertain,needsReview,addMore,newCharge}),hasDraft:()=>editing&&(printSelected||packingSelected||items.size>0)&&!uncertain,isBusy:()=>busy};
}

export async function openReturnChargeSettings({api,getContext,onSaved}={}){
 styles();const dialog=el('dialog',undefined,'rc-settings');dialog.id='return-charge-settings-dialog';dialog.setAttribute('aria-labelledby','rc-settings-title');const head=el('header'),title=el('h2','Usual printing & packing prices');title.id='rc-settings-title';head.append(title,button('Close',()=>{if(!busy)dialog.close();}));const body=el('div',undefined,'rc-settings-body');dialog.append(head,body);document.body.append(dialog);const fit=()=>{const zoom=Number.parseFloat(getComputedStyle(document.documentElement).zoom)||1;dialog.style.maxWidth=Math.max(240,Math.min(680,document.documentElement.clientWidth/zoom-20))+'px';dialog.style.maxHeight=Math.max(180,innerHeight/zoom-20)+'px';};fit();window.addEventListener('resize',fit);const fitObserver=new MutationObserver(fit);fitObserver.observe(document.documentElement,{attributes:true,attributeFilter:['style']});dialog.addEventListener('close',()=>{window.removeEventListener('resize',fit);fitObserver.disconnect();});let busy=false,request=null,expiryTimer=null;const initialViewer=getContext()?.state?.staff?.current?.id||'owner',validOwner=()=>{const state=getContext()?.state,manager=state?.manager,staff=state?.staff;return manager?.unlocked===true&&(!Number.isFinite(manager.expiresAt)||manager.expiresAt>Date.now())&&!staff?.signInRequired&&(!Number.isFinite(staff?.current?.expiresAt)||staff.current.expiresAt>Date.now())&&(staff?.current?.id||'owner')===initialViewer&&document.body.dataset.hubOffline!=='true';},accessChanged=()=>{clearTimeout(expiryTimer);if(!dialog.open)return;if(!validOwner()){for(const input of body.querySelectorAll('input'))input.value='';body.replaceChildren(el('p','Owner access ended. Reopen these prices after unlocking Store settings to check the saved result.','rc-warning'));return;}const state=getContext().state,until=Math.min(Number.isFinite(state.manager.expiresAt)?state.manager.expiresAt:Infinity,Number.isFinite(state.staff?.current?.expiresAt)?state.staff.current.expiresAt:Infinity);if(Number.isFinite(until))expiryTimer=setTimeout(accessChanged,Math.max(1,Math.min(until-Date.now()+5,2147483647)));};for(const name of ['shipsimple:manager','shipsimple:state','shipsimple:staff'])document.addEventListener(name,accessChanged);dialog.addEventListener('close',()=>{clearTimeout(expiryTimer);for(const name of ['shipsimple:manager','shipsimple:state','shipsimple:staff'])document.removeEventListener(name,accessChanged);});dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();
 const say=text=>{let p=body.querySelector('#rc-settings-message');if(!p){p=el('p',undefined,'rc-warning');p.id='rc-settings-message';p.setAttribute('role','alert');body.append(p);}p.textContent=text;};
 try{const current=await api('/api/return-charges/options',undefined,'GET');if(!dialog.open)return;if(!validOwner()){body.append(el('p','Unlock Store settings as the owner to save these default prices.'));return;}body.append(el('p','Leave either price blank to enter it when needed. These are suggested fees; nothing is charged automatically.','rc-muted'));
  const printing=moneyField('Printing price per label ($)','rc-default-print',current.settings.printingUnitPriceCents,()=>request=null),packing=moneyField('Packing work fee ($)','rc-default-packing',current.settings.packingLaborCents,()=>request=null),form=el('form');form.append(printing.wrap,packing.wrap,el('p','Printing and packing work use the register’s Services tax setting. The owner sets approved tax rules in Register settings.','rc-muted'));const save=button('Save usual prices',async()=>{if(busy)return;const parse=input=>input.value.trim()?parseMoneyToCents(input.value.trim()):null;const a=parse(printing.input),b=parse(packing.input);if(printing.input.value.trim()&&a===null||packing.input.value.trim()&&b===null){say('Enter prices such as 2.00, or leave the field blank.');return;}busy=true;dialog.setAttribute('aria-busy','true');const controls=[...dialog.querySelectorAll('button,input')],disabled=controls.map(n=>n.disabled);for(const n of controls)n.disabled=true;try{request??={requestId:crypto.randomUUID(),expectedRevision:current.settings.revision,printingUnitPriceCents:a,packingLaborCents:b};await api('/api/return-charges/settings',request);if(!dialog.open)return;if(!validOwner()){body.replaceChildren(el('p','Owner access ended. Reopen these prices after unlocking Store settings to check the saved result.','rc-warning'));return;}await onSaved?.();if(dialog.open)dialog.close();}catch(error){if(dialog.open)say(error.message);}finally{busy=false;dialog.setAttribute('aria-busy','false');for(const[n,i]of controls.map((n,i)=>[n,i]))if(n.isConnected)n.disabled=disabled[i];}},true);save.id='rc-settings-save';form.addEventListener('submit',e=>{e.preventDefault();save.click();});form.append(save);body.append(form);accessChanged();
 }catch(error){if(dialog.open)say(error.message);}
}
