import {saveCsv} from './local-file-download.mjs';
import {recordSaved} from './record-scope-copy.mjs';
import {purchasingSearchControls,purchasingPageControls,purchasingListPath} from './purchasing-list-ui.mjs';
import {createPurchasingProductPicker} from './purchasing-selection-ui.mjs';
import {createPurchasingQuantity} from './purchasing-quantity-ui.mjs';
import {countSummary,deliveryLineSummary} from './purchasing-quantity-core.mjs';
import {watchSharedList} from './shared-refresh.mjs';
import {refreshConnectedState} from './connected.mjs';
const el=(tag,text,className)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);if(className)node.className=className;return node;};
const button=(label,action,primary=false)=>{const node=el('button',label,'ip-button'+(primary?' ip-primary':''));node.type='button';if(action)node.addEventListener('click',action);return node;};
const money=value=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(value/100);
const statusName=value=>({draft:'Draft — owner review needed',approved:'Approved — waiting for delivery',partially_received:'Partly received',received:'Fully received',cancelled:'Cancelled — history kept',posting:'Saving delivery — needs attention',voiding:'Cancelling pending count — needs attention',posted:'Stock added'}[value]||value);
function field(label,id,{type='text',value='',options,required=false,max=100,min,step}={}){const wrap=el('label',undefined,'ip-field'),name=el('span',label),input=el(options?'select':type==='textarea'?'textarea':'input');input.id='ip-'+id;if(options)for(const [key,title]of options){const option=el('option',title);option.value=key;input.append(option);}else if(type!=='textarea')input.type=type;input.value=value??'';input.required=required;if(type==='textarea'||type==='text'||type==='email'||type==='tel')input.maxLength=max;if(min!==undefined)input.min=min;if(step!==undefined)input.step=step;wrap.append(name,input);return {wrap,input};}
function check(label,id){const wrap=el('label',undefined,'ip-check'),input=el('input');input.type='checkbox';input.id='ip-'+id;wrap.append(input,el('span',label));return {wrap,input};}
const requestFor=seed=>{const requestId=seed||crypto.randomUUID(),request=payload=>({requestId,...payload});request.id=requestId;return request;};
const cents=value=>{if(!/^\d{1,7}(?:\.\d{1,2})?$/.test(value.trim()))throw Error('Enter each unit cost in dollars and cents, such as 1.25. Blank does not mean free.');const [whole,fraction='']=value.trim().split('.');const amount=Number(whole)*100+Number(fraction.padEnd(2,'0'));if(amount>100000000)throw Error('The unit cost is too large.');return amount;};
const quantity=input=>input.value.trim()===''?NaN:Number(input.value);

export function initInventoryPurchasing({api,getContext,listenForOpen=true}={}){
  if(!document.getElementById('ip-style')){const link=el('link');link.id='ip-style';link.rel='stylesheet';link.href='./inventory-purchasing-ui.css';document.head.append(link);}
  if(!document.getElementById('ip-fast-style')){const link=el('link');link.id='ip-fast-style';link.rel='stylesheet';link.href='./inventory-purchasing-fast.css';document.head.append(link);}
  const dialog=el('dialog',undefined,'ip-dialog');dialog.id='ip-dialog';dialog.setAttribute('aria-labelledby','ip-title');const head=el('header',undefined,'ip-head'),title=el('h2','Stock & orders');title.id='ip-title';title.tabIndex=-1;const close=button('Close',()=>leave(()=>dialog.close()));const headActions=el('div',undefined,'ip-head-actions'),signedIn=el('p',undefined,'ip-current-employee');signedIn.id='ip-current-employee';for(const[label,id,target]of [['Switch employee','ip-switch','staff-switch'],['Lock register','ip-lock','staff-lock']]){const action=button(label,()=>document.getElementById(target)?.click());action.id=id;headActions.append(action);}headActions.append(close);const titles=el('div');titles.append(title,signedIn);head.append(titles,headActions);const nav=el('nav',undefined,'ip-tabs');nav.setAttribute('aria-label','Stock tools');const ordersTab=button('Orders & low stock',()=>leave(()=>run(showList))),suppliersTab=button('Suppliers',()=>leave(()=>run(showSuppliers)));ordersTab.id='ip-tab-orders';suppliersTab.id='ip-tab-suppliers';nav.append(ordersTab,suppliersTab);const body=el('div',undefined,'ip-body'),message=el('p',undefined,'ip-status');message.id='ip-status';message.setAttribute('role','status');dialog.append(head,nav,body);document.body.append(dialog);
  let busy=false,generation=0,ownerOnScreen=false,privacyTimer,dirty=false,pendingLeave=null,lastEdited=null,descriptor=null,suspended=null,suspending=false,returnToInventory=false,currentTab='orders',restoring=false,pendingDelivery=null,privacyGeneration=0,activeRun=0,viewIdentity='';
  let orderSearch={query:'',status:'all',offset:0,limit:25,token:null},supplierSearch={query:'',status:'all',offset:0,limit:25,token:null};
  const leavePanel=el('section',undefined,'ip-leave');leavePanel.id='ip-leave-panel';leavePanel.hidden=true;leavePanel.setAttribute('role','alert');leavePanel.append(el('h3','Keep your unfinished changes?'),el('p','Keep editing, or discard these changes. Saved stock and orders will stay as they are.'));
  const keepEditing=button('Keep editing',()=>{pendingLeave=null;leavePanel.hidden=true;const target=lastEdited?.isConnected?lastEdited:body.querySelector('input,select,textarea');target?.focus();},true),discardChanges=button('Discard changes',()=>{const next=pendingLeave;clearDraft();if(next)Promise.resolve(next()).catch(error=>note(error.message,true));});keepEditing.id='ip-keep-editing';discardChanges.id='ip-discard-changes';leavePanel.append(keepEditing,discardChanges);dialog.insertBefore(leavePanel,body);close.id='ip-close';
  function clearDraft(){dirty=false;pendingLeave=null;lastEdited=null;leavePanel.hidden=true;}
  function leave(action){if(busy)return;if(!dirty){Promise.resolve(action()).catch(error=>note(error.message,true));return;}pendingLeave=action;leavePanel.hidden=false;leavePanel.scrollIntoView({block:'nearest'});keepEditing.focus();}
  const owner=()=>{const value=getContext()?.state?.manager;return value?.unlocked===true&&(!Number.isFinite(value.expiresAt)||value.expiresAt>Date.now());};
  const employeeKey=()=>{const staff=getContext()?.state?.staff,p=staff?.current;return JSON.stringify([staff?.signInRequired,p?.id,p?.signedInAt,p?.signInKey]);};
  const viewChanged=()=>Object.assign(Error('The employee changed. Open the saved stock record to continue.'),{code:'PURCHASING_VIEW_CHANGED'});
  const call=async(path,payload,method='POST')=>{const epoch=privacyGeneration,key=employeeKey();let value;try{value=await api('/api/inventory-purchasing'+path,payload,method);}catch(error){if(epoch!==privacyGeneration||key!==employeeKey())throw viewChanged();throw error;}if(epoch!==privacyGeneration||key!==employeeKey())throw viewChanged();return value;};
  const note=(text,error=false)=>{message.textContent=text||'';message.classList.toggle('ip-error',error);message.setAttribute('role',error?'alert':'status');};
  function lock(value){busy=value;dialog.setAttribute('aria-busy',String(value));for(const node of dialog.querySelectorAll('button,input,select,textarea'))if(value){if(!node.hasAttribute('data-ip-disabled'))node.dataset.ipDisabled=String(node.disabled);node.disabled=true;}else if(node.hasAttribute('data-ip-disabled')){node.disabled=node.dataset.ipDisabled==='true';delete node.dataset.ipDisabled;}}
  async function run(action){if(busy)return;const own=++activeRun,epoch=privacyGeneration,key=employeeKey(),current=()=>own===activeRun&&epoch===privacyGeneration&&key===employeeKey();lock(true);try{await action();}catch(error){if(current()&&error.code!=='PURCHASING_VIEW_CHANGED')note(error.message||'This action could not be confirmed. Open the saved order before repeating the count.',true);}finally{if(current())lock(false);}}
  function begin(tab){viewIdentity=employeeKey();generation++;descriptor={kind:tab};currentTab=tab;clearDraft();dialog.scrollTop=0;ownerOnScreen=false;body.replaceChildren(message);note('');ordersTab.setAttribute('aria-current',tab==='orders'?'page':'false');suppliersTab.setAttribute('aria-current',tab==='suppliers'?'page':'false');return generation;}
  function append(...nodes){body.append(...nodes);if(busy)lock(true);}
  function ownerData(data){if(data.capabilities?.canDraft===false)suppliersTab.hidden=true;else suppliersTab.hidden=false;if(data.owner&&!owner())throw Error('Owner access ended. Reopen stock orders to continue with costs hidden.');ownerOnScreen=!!data.owner;return data;}
  function updated(){orderSearch={...orderSearch,offset:0,token:null};document.dispatchEvent(new CustomEvent('shipsimple:inventory-updated'));}
  function download(value){
    if(!owner())throw Error('Unlock owner access to export supplier costs.');
    saveCsv(value.filename,value.csvText);
  }
  function listChanged(view,error){append(el('p',error.message,'ip-note'),button('Refresh results',()=>run(()=>{if(view==='suppliers'){supplierSearch={...supplierSearch,offset:0,token:null};return showSuppliers();}orderSearch={...orderSearch,offset:0,token:null};return showList();}),true));}
  async function showList(options={}){if(options.deliveries)orderSearch={...orderSearch,status:'waiting',offset:0,token:null};const seq=begin('orders');let data;try{data=ownerData(await call(purchasingListPath('orders',orderSearch),undefined,'GET'));}catch(error){if(error.code==='PURCHASING_RESULTS_CHANGED'){listChanged('orders',error);return;}throw error;}if(seq!==generation||!dialog.open)return;const canDraft=data.capabilities?.canDraft!==false;append(el('p',canDraft?'Plan orders here, then contact your supplier as usual. No order is sent and no supplier payment is made.':'Open an approved order and count what arrived. Only usable individual items are added to stock.','ip-note'));const actions=el('div',undefined,'ip-actions');if(canDraft)actions.append(button('New stock order',()=>run(()=>orderForm(data)),true));if(data.owner){const exports=el('details');exports.append(el('summary','Export records'));for(const[kind,label]of [['orders','Export orders'],['receipts','Export counted deliveries']])exports.append(button(label,()=>run(async()=>download(await call('/export/'+kind,undefined,'GET')))));actions.append(exports);}append(actions);
    if(canDraft&&data.lowStock.length){
      const low=el('details',undefined,'ip-panel'),count=data.lowStock.length;
      low.append(el('summary','Running low · '+count+(count===1?' product':' products')),
        el('p','Suggestions use current stock only. Check open orders before creating another draft.','ip-note'));
      for(const item of data.lowStock){
        const row=el('article',undefined,'ip-row'),info=el('div');
        info.append(el('strong',item.name));
        if(item.barcode)info.append(el('p','Barcode '+item.barcode,'ip-small'));
        info.append(el('p',item.stockQuantity+' in stock · reorder level '+item.reorderPoint+
          ' · suggested order: '+item.suggestedQuantity+(item.suggestedQuantity===1?' item':' items')));
        row.append(info,button('Make reorder draft',()=>run(()=>orderForm(data,{lines:[{itemId:item.id,quantity:item.suggestedQuantity}]}))));
        low.append(row);
      }
      append(low);
    }
    append(purchasingSearchControls({view:'orders',search:orderSearch,receivingOnly:!canDraft,onSearch:next=>run(()=>{orderSearch=next;return showList();})}));const saved=el('section',undefined,'ip-panel');saved.append(el('h3',orderSearch.status==='waiting'?'Orders waiting for delivery':'Saved stock orders'));for(const row of data.orders){const card=el('article',undefined,'ip-row'),info=el('div');info.append(el('h4','Order '+row.number+' · '+row.supplierName),el('p',row.pendingReceiptId?'Original count needs recovery — check it before counting more':statusName(row.status),row.pendingReceiptId?'ip-warning':''),el('p',row.lines.map(line=>line.name+': '+line.receivedQuantity+' of '+line.quantity+' usable received').join(' · ')));card.append(info,button('Open order',()=>run(()=>showDetail(row.id)),true));saved.append(card);}if(!data.orders.length)saved.append(el('p',orderSearch.query?'No orders match this search. Try the supplier name or order number.':orderSearch.status==='waiting'?'No approved orders are waiting for delivery.':!canDraft?'No approved deliveries match this view. Choose All approved deliveries, or ask the owner to check the stock order.':'No orders match this view. Choose All orders or prepare a draft if you need more stock.'));if(orderSearch.status==='waiting')saved.prepend(button('All stock orders',()=>run(()=>{orderSearch={...orderSearch,status:'all',offset:0,token:null};return showList();})));append(saved,purchasingPageControls({page:data.page,onPage:(offset,token)=>run(()=>{orderSearch={...orderSearch,offset,token};return showList();}),onRefresh:()=>run(()=>{orderSearch={...orderSearch,offset:0,token:null};return showList();})}));}
  async function showSuppliers(){const seq=begin('suppliers');let data;try{data=ownerData(await call(purchasingListPath('suppliers',supplierSearch),undefined,'GET'));}catch(error){if(error.code==='PURCHASING_RESULTS_CHANGED'){listChanged('suppliers',error);return;}throw error;}if(seq!==generation||!dialog.open)return;const canManage=data.capabilities?.canManageSuppliers??data.owner;append(el('p','Find saved suppliers here. The owner manages contacts and preferred product references.','ip-note'));if(canManage){const actions=el('div',undefined,'ip-actions');actions.append(button('Add supplier',()=>supplierForm(data),true),button('Preferred supplier references',()=>run(async()=>preferenceForm(ownerData(await call('',undefined,'GET'))))));append(actions);}append(purchasingSearchControls({view:'suppliers',search:supplierSearch,onSearch:next=>run(()=>{supplierSearch=next;return showSuppliers();})}));const list=el('section',undefined,'ip-panel');for(const supplier of data.suppliers){const row=el('article',undefined,'ip-row'),copy=el('div');copy.append(el('h3',supplier.name),el('p',[supplier.contact,supplier.phone,supplier.reference].filter(Boolean).join(' · ')||'No contact details entered','ip-small'));if(!supplier.active)copy.append(el('span','Stopped for new orders','ip-badge'));row.append(copy);if(canManage)row.append(button('Edit supplier',()=>supplierForm(data,supplier)));if(supplier.active&&data.capabilities?.canDraft!==false)row.append(button('New order',()=>run(async()=>{const full=ownerData(await call('',undefined,'GET'));orderForm(full,{supplierId:supplier.id});})));list.append(row);}if(!data.suppliers.length)list.append(el('p','No suppliers match. Try another name or reference.'));append(list,purchasingPageControls({page:data.page,onPage:(offset,token)=>run(()=>{supplierSearch={...supplierSearch,offset,token};return showSuppliers();}),onRefresh:()=>run(()=>{supplierSearch={...supplierSearch,offset:0,token:null};return showSuppliers();})}));}
  function preferenceForm(data,restored,resumeRequestId){if(!owner()||data.capabilities?.canManageSuppliers===false)throw Error('The owner must unlock supplier management before changing preferred references.');begin('suppliers');ownerOnScreen=true;const form=el('form',undefined,'ip-panel ip-form'),supplier=field('Preferred supplier','preferred-supplier',{options:[['','Choose a supplier'],...data.suppliers.filter(row=>row.active).map(row=>[row.id,row.name])],value:restored?.supplierId||'',required:true}),reference=field('Supplier SKU / item reference — optional','preferred-reference',{value:restored?.reference||'',max:80}),active=check('Suggest this supplier for new stock-order drafts','preferred-active'),request=requestFor(resumeRequestId),context=el('p',undefined,'ip-small');active.input.checked=restored?.active!==false;let originalRevision=restored?.revision??null,preferredItem=restored?.itemId;
    const picker=createPurchasingProductPicker({id:'ip-preferred-product',catalog:{items:data.catalog,identifierLookup:data.identifierLookup},value:restored?.itemId,onSelect(item){if(item.id===preferredItem)return;if(preferredItem)supplier.input.value='';preferredItem=item.id;const previous=(data.preferredSupplierItems||[]).find(row=>row.itemId===item.id);originalRevision=previous?.revision??null;if(previous){supplier.input.value=previous.supplierId;reference.input.value=previous.reference;active.input.checked=previous.active;}else{reference.input.value='';active.input.checked=true;}context.textContent=previous?'Current preferred reference loaded. Saving changes only future draft suggestions.':'No preferred supplier is saved for this product yet.';dirty=true;}});
    form.append(el('h3','Preferred supplier for a product'),el('p','Choose where you usually order this product. A saved reference suggests the supplier and SKU on new drafts. It never sends an order or changes item prices.','ip-note'),picker.wrap,context,supplier.wrap,reference.wrap,active.wrap);const review=restored?check('I checked this preferred supplier after signing in.','preferred-reviewed'):null;if(review)form.append(review.wrap);const save=button('Save preferred reference',null,true),cancel=button('Back to suppliers',()=>leave(()=>run(showSuppliers)));save.id='ip-preferred-save';save.type='button';const actions=el('div',undefined,'ip-actions');actions.append(save,cancel);form.append(actions);descriptor={kind:'preference',recordId:restored?.itemId||null,revision:originalRevision,requestId:request.id,read:()=>({itemId:picker.value,supplierId:supplier.input.value,reference:reference.input.value,active:active.input.checked,revision:originalRevision})};for(const type of ['input','change'])form.addEventListener(type,event=>{if(review&&event.target!==review.input)review.input.checked=false;});form.addEventListener('submit',event=>{event.preventDefault();note('Review the reference, then choose Save preferred reference.');});save.addEventListener('click',()=>{if(busy||!form.reportValidity())return;run(async()=>{if(!picker.value)throw Error('Choose a product from the matching list.');if(review&&!review.input.checked)throw Error('Check the preferred supplier after signing in before saving.');await call('/preferred-suppliers',request({expectedRevision:originalRevision,preference:{itemId:picker.value,supplierId:supplier.input.value,reference:reference.input.value.trim(),active:active.input.checked}}));await showSuppliers();note('Preferred supplier reference saved. Existing orders stay exactly as they were.');});});append(form);picker.focus();}
  function supplierForm(data,existing={},resumeRequestId){if(!owner())throw Error('Unlock owner access to edit suppliers.');begin('suppliers');ownerOnScreen=true;const form=el('form',undefined,'ip-panel ip-form');form.dataset.ownerActivity='true';form.append(el('h3',existing.id?'Edit supplier':'Add supplier'));const fields={};for(const [key,label,max]of [['name','Supplier name',100],['contact','Contact person — optional',100],['phone','Phone — optional',40],['email','Email — optional',150],['address','Address — optional',300],['reference','Store account / reference — optional',100]]){fields[key]=field(label,'supplier-'+key,{value:existing[key],required:key==='name',max,type:key==='email'?'email':'text'});form.append(fields[key].wrap);}const active=check('Show this supplier for new orders','supplier-active');active.input.checked=existing.active!==false;const save=button('Save supplier',null,true);save.type='submit';const actions=el('div',undefined,'ip-actions');actions.append(save,button('Cancel',()=>leave(()=>run(showSuppliers))));form.append(active.wrap,actions);const request=requestFor(resumeRequestId);descriptor={kind:'supplier',recordId:existing.id||null,revision:existing.revision??null,requestId:request.id,read:()=>({fields:Object.fromEntries(Object.entries(fields).map(([key,value])=>[key,value.input.value])),active:active.input.checked})};form.addEventListener('submit',event=>{event.preventDefault();if(!form.reportValidity())return;run(async()=>{if(!owner())throw Error('Unlock owner access before saving a supplier.');await call('/suppliers',request({...Object.fromEntries(Object.entries(fields).map(([key,value])=>[key,value.input.value.trim()])),active:active.input.checked,...(existing.id?{id:existing.id,expectedRevision:existing.revision}:{})}));supplierSearch={...supplierSearch,offset:0,token:null};await showSuppliers();note(recordSaved('Supplier',getContext()?.state));});});append(form);fields.name.input.focus();}
  function orderForm(data,existing={},resumeRequestId){begin('orders');ownerOnScreen=!!data.owner;if(data.capabilities?.canDraft===false)throw Error('This employee can count approved deliveries. A stock manager can prepare orders.');if(!data.suppliers.some(row=>row.active)){append(el('p','An active supplier is needed first. Ask the owner to add one under Suppliers.','ip-note'),button('Open suppliers',()=>run(showSuppliers),true));return;}if(!data.catalog.length){append(el('p','Add a product in Items & stock and turn on stock counting before creating an order.','ip-note'));return;}
    const form=el('form',undefined,'ip-form ip-panel');form.append(el('h3',existing.id?'Edit draft order '+existing.number:'New stock-order draft'),el('p','Scan or find a product, then enter how many to order. Cases use only quantities already approved for that product.','ip-note'));const supplier=field('Supplier','order-supplier',{options:[['','Choose a supplier'],...data.suppliers.filter(row=>row.active).map(row=>[row.id,row.name])],value:existing.supplierId||'',required:true}),lines=el('div',undefined,'ip-lines'),rows=[];let sequence=0;form.append(supplier.wrap,lines);
    let suggestedBy=null;
    function refreshReferences(suggest=true){
      // Only remove a value this form filled in itself. A supplier chosen by
      // the clerk or loaded from a saved order belongs to the whole order.
      if(suggestedBy){
        const {row,itemId}=suggestedBy;
        const removed=!rows.includes(row);
        if(removed||row.item.value!==itemId){
          supplier.input.value='';
          // The picker temporarily has no selection during every scan. Keep
          // its source until the clerk commits a replacement or removes it.
          if(removed||row.item.value)suggestedBy=null;
        }
      }
      for(const row of rows){
        const itemId=row.item.value;
        const preferred=(data.preferredSupplierItems||[]).find(pref=>pref.itemId===itemId&&pref.active);
        const savedSupplier=preferred&&data.suppliers.find(s=>s.id===preferred.supplierId&&s.active);
        const sameSource=suggestedBy?.row===row&&suggestedBy.itemId===itemId;
        // A preference could have changed while this draft was suspended.
        if(sameSource&&supplier.input.value&&supplier.input.value!==savedSupplier?.id){
          supplier.input.value='';
          suggestedBy=null;
        }
        row.reference.replaceChildren();
        row.reference.hidden=!savedSupplier;
        if(!savedSupplier)continue;
        row.reference.append(el('p','Preferred: '+savedSupplier.name+(preferred.reference?' · SKU '+preferred.reference:'')));
        if(suggest&&!supplier.input.value&&(rows.length===1||sameSource)){
          supplier.input.value=savedSupplier.id;
          suggestedBy={row,itemId};
        }else if(supplier.input.value!==savedSupplier.id){
          row.reference.append(button('Use this supplier',()=>{
            supplier.input.value=savedSupplier.id;
            supplier.input.dispatchEvent(new Event('change',{bubbles:true}));
          }));
        }
      }
    }
    supplier.input.addEventListener('change',()=>{suggestedBy=null;refreshReferences(false);});
    function addLine(value={}){const index=sequence++,row=el('div',undefined,'ip-fast-order-line'),reference=el('div',undefined,'ip-preferred-reference'),counts=createPurchasingQuantity({id:'ip-line-quantity-'+index,catalog:{items:data.catalog,identifierLookup:data.identifierLookup},itemId:value.itemId,value:value.quantityEvidence,quantity:value.quantity??1}),cost=data.owner?field('Cost per individual item ($)','line-cost-'+index,{value:Number.isInteger(value.unitCostCents)?(value.unitCostCents/100).toFixed(2):'',max:11}):null;
      // Typing in the picker clears its current value before the next selection.
      // Remember the product that the visible price was entered for.
      let selectedItemId = value.itemId;
      const picker = createPurchasingProductPicker({
        id:'ip-line-search-'+index, catalog:{items:data.catalog,identifierLookup:data.identifierLookup},
        value:value.itemId,
        onSelect(item,resolution) {
          if (cost && selectedItemId && item.id !== selectedItemId && cost.input.value !== '') {
            cost.input.value = '';
            note('The product changed. Enter the new unit cost before approving this order.');
          }
          selectedItemId = item.id;
          counts.setItem(item.id,{resolution});
          refreshReferences();
          dirty = true;
          counts.focus();
        }
      }), record={row,item:picker,counts,cost,reference};
      picker.input.addEventListener('input',()=>refreshReferences(false));
      row.append(picker.wrap,counts.wrap);if(cost){cost.input.inputMode='decimal';cost.input.placeholder='Owner enters actual unit cost';row.append(cost.wrap);}const actions=el('div',undefined,'ip-actions');actions.append(button('Remove item',()=>{row.remove();rows.splice(rows.indexOf(record),1);refreshReferences();dirty=true;}));row.append(reference,actions);rows.push(record);lines.append(row);
      if(value.suggestedItemId)suggestedBy={row:record,itemId:value.suggestedItemId};
      refreshReferences(!resumeRequestId);
      if(value.quantityRaw)counts.restore(value.quantityRaw);
      if(busy)lock(true);
    }
    for(const value of existing.lines?.length?existing.lines:[{}])addLine(value);const add=button('Add another product',()=>{addLine();dirty=true;rows.at(-1)?.item.focus();}),memo=field('Order note — optional','order-note',{type:'textarea',value:existing.note,max:500}),save=button('Save draft',null,true),actions=el('div',undefined,'ip-actions');save.type='submit';actions.append(save,button('Cancel',()=>leave(()=>run(showList))));form.append(add,memo.wrap,data.owner?el('p','Unit costs are per individual item. Leave unknown costs blank; 0.00 means the supplier actually charges nothing.','ip-small'):el('p','The owner enters costs and approves this draft.','ip-small'),actions);const request=requestFor(resumeRequestId);descriptor={kind:'order',recordId:existing.id||null,revision:existing.revision??null,requestId:request.id,read:()=>({
      supplierId:supplier.input.value,note:memo.input.value,
      lines:rows.map(row=>({
        itemId:row.item.value,quantityRaw:row.counts.raw(),
        suggestedItemId:suggestedBy?.row===row?suggestedBy.itemId:null
      }))
    })};
    form.addEventListener('submit',event=>{event.preventDefault();if(!form.reportValidity())return;run(async()=>{if(data.owner&&!owner())throw Error('Owner access ended. Reopen this draft before saving.');if(!rows.length)throw Error('Choose at least one stock product.');const payload={supplierId:supplier.input.value,lines:rows.map(record=>{if(!record.item.value)throw Error('Choose a product from the matching list in every row.');const evidence=record.counts.evidence();return {itemId:record.item.value,quantity:evidence.usableUnits,...(evidence.mode==='cases'?{quantityEvidence:evidence}:{}),...(data.owner?{unitCostCents:record.cost.input.value.trim()===''?null:cents(record.cost.input.value)}:{})};}),note:memo.input.value.trim(),...(existing.id?{id:existing.id,expectedRevision:existing.revision}:{})};const saved=await call('/orders',request(payload));orderSearch={...orderSearch,offset:0,token:null};await showDetail(saved.order.id);note('Draft saved. The owner reviews and approves it before a delivery is counted.');});});append(form);supplier.input.focus();}
  async function showDetail(id){const seq=begin('orders'),data=ownerData(await call('/orders/'+id,undefined,'GET'));if(seq!==generation||!dialog.open)return;descriptor={kind:'detail',recordId:id,revision:data.order.revision};renderDetail(data);}
  function renderDetail(data){const order=data.order,panel=el('section',undefined,'ip-panel');panel.append(el('h3',`Order ${order.number} · ${order.supplier.name}`),el('p',statusName(order.status),'ip-badge'));if(order.note)panel.append(el('p',order.note));const table=el('table',undefined,'ip-table'),thead=el('thead'),tr=el('tr');for(const label of ['Item','Ordered','Usable received','Still needed',...(data.owner?['Unit cost']:[])])tr.append(el('th',label));thead.append(tr);table.append(thead);const tbody=el('tbody');for(const line of order.lines){const row=el('tr');for(const value of [line.name,line.quantity,line.receivedQuantity,line.remainingQuantity,...(data.owner?[line.unitCostCents===null?'Not entered':money(line.unitCostCents)]:[])])row.append(el('td',value));tbody.append(row);}table.append(tbody);const scroll=el('div',undefined,'ip-table-scroll');scroll.append(table);panel.append(scroll);if(data.owner&&order.approval)panel.append(el('p',`Approved planned cost: ${money(order.approval.totalCostCents)} · cost of usable items only is added to delivery reports.`,'ip-small'));append(panel);
    if(order.status==='draft'){const actions=el('div',undefined,'ip-actions');actions.append(button('Edit draft',()=>run(async()=>{const list=ownerData(await call('',undefined,'GET'));orderForm(list,order);})));if(data.owner){const approval=check('I reviewed the order quantities and actual unit costs. This saves a local plan; I will contact the supplier separately.','approve-review'),approve=button('Approve order',()=>run(async()=>{if(!approval.input.checked)throw Error('Review the quantities and unit costs, then check the approval box.');const response=await call('/orders/'+order.id+'/approve',approvalRequest({expectedRevision:order.revision,confirmed:true}));await showDetail(response.order.id);note('Approved locally. Contact the supplier using your usual method.');}),true),approvalRequest=requestFor();append(approval.wrap);actions.append(approve);}else append(el('p','The owner must enter supplier costs and approve this draft.','ip-note'));append(actions);}
    else if(order.pendingReceiptId){const pending=data.receipts.find(row=>row.id===order.pendingReceiptId),section=el('section',undefined,'ip-panel ip-attention');section.append(el('h3','Finish saving the last delivery'),el('p','A count was already saved. Recover that same count before receiving anything else.'),button('Finish saving delivery',()=>run(async()=>{const saved=await call('/receipts/'+pending.id+'/recover',{});await showDeliveryResult(saved,pending.id);}),true));if(data.owner&&pending.status==='posting'){const reason=field('Why should this pending count be cancelled?','pending-cancel-reason',{max:300,required:true}),request=requestFor();section.append(reason.wrap,button('Cancel pending count',()=>run(async()=>{if(!reason.input.reportValidity())return;const saved=await call('/receipts/'+pending.id+'/cancel',request({reason:reason.input.value.trim()}));await showDeliveryResult(saved,pending.id);})));}append(section);}
    else if(['approved','partially_received'].includes(order.status))receivingForm(data);
    if (data.receipts.length) {
      const history = el('section',undefined,'ip-panel');
      history.append(el('h3','Counted deliveries'));
      for (const receipt of data.receipts) history.append(deliveryCard(receipt,order,data.owner));
      append(history);
    }
    if(data.owner&&!order.pendingReceiptId&&!['received','cancelled'].includes(order.status)){const cancel=el('details',undefined,'ip-panel');cancel.append(el('summary',order.status==='draft'?'Cancel this draft':'Cancel the remaining order'));const reason=field('Reason for cancellation','cancel-reason',{required:true,max:300}),request=requestFor();cancel.append(reason.wrap,el('p','History and usable stock already received are kept. This does not contact the supplier.','ip-small'),button('Cancel remaining order',()=>run(async()=>{if(!reason.input.reportValidity())return;await call('/orders/'+order.id+'/cancel',request({expectedRevision:order.revision,reason:reason.input.value.trim()}));await showDetail(order.id);note('Remaining order cancelled. Received inventory and delivery history were kept.');})));append(cancel);}append(button('Back to stock orders',()=>leave(()=>run(showList))));
  }
  function receivingForm(data,resumeRequestId,restored){const order=data.order,form=el('form',undefined,'ip-form ip-panel'),rows=[];form.append(el('h3','Count a delivery'),el('p','Count everything that arrived. Damaged items are part of that total and are subtracted before stock is added.','ip-note'));const catalog={items:data.catalog,identifierLookup:data.identifierLookup},remaining=order.lines.filter(row=>row.remainingQuantity>0),scanner=createPurchasingProductPicker({id:'ip-receive-find',catalog,allowedIds:remaining.map(row=>row.itemId),onSelect(item,resolution){const record=rows.find(row=>row.line.itemId===item.id);if(record){if(resolution?.kind==='case'){confirmed.input.checked=false;record.counts.setItem(item.id,{resolution});}record.counts.focus();record.row.scrollIntoView({block:'center'});}}});form.append(scanner.wrap);
    for(const[index,line]of remaining.entries()){const row=el('section',undefined,'ip-fast-receive-line'),counts=createPurchasingQuantity({id:'ip-receive-'+index,catalog,itemId:line.itemId,receiving:true});row.append(el('h4',line.name+' · '+line.remainingQuantity+' individual '+(line.remainingQuantity===1?'item':'items')+' still needed'),counts.wrap);if(line.supplierReference)row.append(el('p','Supplier SKU: '+line.supplierReference,'ip-small'));rows.push({line,row,counts});form.append(row);const prior=restored?.items?.find(value=>value.itemId===line.itemId);if(prior?.quantityRaw)counts.restore(prior.quantityRaw);else if(prior){const usable=String(prior.quantity??''),damaged=String(prior.damagedQuantity??'0');counts.restore({mode:'units',arrivedUnits:/^\d+$/.test(usable)&&/^\d+$/.test(damaged)?String(Number(usable)+Number(damaged)):'',damagedUnits:damaged});}}
    const memo=field('Delivery / shortage note — optional','receive-note',{type:'textarea',value:restored?.note||'',max:500}),confirmed=check('I checked all items that arrived, the damaged items and the individual units to add.','count-reviewed'),save=button('Save counted delivery',null,true),request=requestFor(resumeRequestId);save.id='ip-save-delivery';save.type='button';form.append(memo.wrap,confirmed.wrap,save);descriptor={kind:'receiving',recordId:order.id,revision:order.revision,requestId:request.id,read:()=>({note:memo.input.value,items:rows.map(row=>({itemId:row.line.itemId,quantityRaw:row.counts.raw()}))})};form.addEventListener('input',event=>{if(event.target!==confirmed.input)confirmed.input.checked=false;});form.addEventListener('change',event=>{if(event.target!==confirmed.input)confirmed.input.checked=false;});form.addEventListener('submit',event=>{event.preventDefault();note('Check the count, then choose Save counted delivery. Scanning cannot save stock.',true);});
    save.addEventListener('click',()=>{
      if (busy || !form.reportValidity()) return;
      run(async()=>{
        if (!confirmed.input.checked) throw Error('Check the confirmation after counting everything that arrived and all damaged items.');
        const items = rows.map(row=>{
          const quantityEvidence = row.counts.evidence();
          if (quantityEvidence.arrivedUnits > row.line.remainingQuantity) throw Error(row.line.name+': the total that arrived exceeds the outstanding order. Review the count.');
          return {itemId:row.line.itemId,quantityEvidence};
        });
        const payload = request({expectedRevision:order.revision,items,note:memo.input.value.trim(),countedConfirmed:true});
        pendingDelivery = {requestId:request.id,orderId:order.id,staffId:currentStaff()?.id||null,payload};
        keepDeliveryPointer(pendingDelivery);
        await submitDelivery(pendingDelivery);
      });
    });
    append(form);
  }

  async function submitDelivery(original) {
    let saved;
    try {
      saved = await call('/orders/'+original.orderId+'/receive',original.payload);
    } catch (error) {
      if (error.code === 'PURCHASING_VIEW_CHANGED') throw error;
      original.definitiveRefusal = error.status >= 400 && error.status < 500;
      return showDeliveryRecovery(error.message);
    }
    return showDeliveryResult(saved,original.requestId);
  }

  function deliveryCard(receipt,order,includeCosts=false) {
    const row = el('article',undefined,'ip-delivery');
    row.append(el('h4',new Date(receipt.receivedAt).toLocaleString()+' · '+statusName(receipt.status)));
    for (const line of receipt.items) {
      const item = order.lines?.find(item=>item.itemId===line.itemId);
      const price = includeCosts ? ' · '+money(line.unitCostCents)+' each' : '';
      row.append(el('p',(item?.name||'Saved item')+' · '+deliveryLineSummary(line,receipt.status)+price));
    }
    if (receipt.note) row.append(el('p',receipt.note));
    return row;
  }

  // A settled receipt is authoritative even if loading the latest order fails.
  // Keep the result on screen and make Refresh order a read-only operation.
  async function showDeliveryResult(data,receiptId) {
    const receipt = data.receipt || data.receipts.find(row=>row.id===receiptId);
    if (!receipt || !['posted','cancelled'].includes(receipt.status)) {
      return showDeliveryRecovery('Check the original count before receiving more stock.');
    }
    if (deliveryPointer()?.requestId === receiptId) clearDeliveryPointer();
    const order = data.order, token = begin('orders');
    descriptor = {kind:'delivery-result',recordId:order.id};
    const message = receipt.status === 'posted'
      ? 'Delivery saved. Damaged items were excluded. Stock was updated once.'
      : 'Delivery cancelled. No stock was added.';
    const panel = el('section',undefined,'ip-panel');
    panel.append(el('h3',message),deliveryCard(receipt,order),
      button('Refresh order',()=>run(refresh),true));
    append(panel);
    updated();
    await refresh();

    async function refresh() {
      let latest;
      try {
        latest = ownerData(await call('/orders/'+order.id,undefined,'GET'));
      } catch (error) {
        if (error.code === 'PURCHASING_VIEW_CHANGED' || token !== generation || !dialog.open) return;
        note('The latest order could not be loaded. Choose Refresh order to check it again.',true);
        return;
      }
      if (token !== generation || !dialog.open) return;
      renderDetailAfterRead(latest);
      note(message);
    }
  }
  const DELIVERY_POINTER='shipsimple-original-receiving-v1';
  function keepDeliveryPointer(value){try{sessionStorage.setItem(DELIVERY_POINTER,JSON.stringify({version:1,requestId:value.requestId,orderId:value.orderId,staffId:value.staffId}));}catch{}}
  function clearDeliveryPointer(){pendingDelivery=null;try{sessionStorage.removeItem(DELIVERY_POINTER);}catch{}}
  function deliveryPointer(){if(pendingDelivery)return pendingDelivery;try{const value=JSON.parse(sessionStorage.getItem(DELIVERY_POINTER)||'null');if(value?.version===1&&[value.requestId,value.orderId].every(id=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id))&&(!value.staffId||value.staffId===currentStaff()?.id))return value;}catch{}return null;}
  async function showDeliveryRecovery(reason){const original=deliveryPointer();if(!original)return;const token=begin('orders');descriptor={kind:'delivery-recovery',recordId:original.orderId,requestId:original.requestId};const panel=el('section',undefined,'ip-panel ip-receipt-recovery');panel.append(el('h3','Check the original delivery'),el('p','The reply was interrupted. Check this same delivery before entering another count.','ip-note'));if(reason)panel.append(el('p',reason,'ip-small'));append(panel);let found;
    try{found=await call('/receipts/'+original.requestId,undefined,'GET');}catch(error){if(error.status!==404)throw error;}if(token!==generation||!dialog.open)return;
    if(found){const receipt=found.receipt;panel.append(el('p','Counted by '+receipt.staff,'ip-small'),deliveryCard(receipt,found.order));
      if(receipt.status==='posted'||receipt.status==='cancelled'){panel.append(el('strong',receipt.status==='posted'?'The original delivery is saved. Stock was added once.':'The original pending count was cancelled. No stock was added.'),button('Open saved order',()=>run(()=>showDeliveryResult(found,original.requestId)),true));}
      else panel.append(button('Finish saving this original delivery',()=>run(async()=>{const result=await call('/receipts/'+original.requestId+'/recover',{});await showDeliveryResult(result,original.requestId);}),true));
    }else{panel.append(el('p','No saved delivery was found with this original request.'));if(original.payload&&!original.definitiveRefusal&&original.staffId===currentStaff()?.id){const review=check('I checked the original quantities above. Retry this exact count once.','retry-original-delivery');for(const line of original.payload.items)if(line.quantityEvidence)panel.append(el('p',countSummary(line.quantityEvidence)));panel.append(review.wrap,button('Retry this same counted delivery',()=>run(async()=>{if(!review.input.checked)throw Error('Review the exact original count before retrying.');await submitDelivery(original);}),true));}else panel.append(el('p',original.definitiveRefusal?'The original request was refused and no saved count was found. Review the latest order and enter a fresh count.':'The earlier typed count is unavailable in this window. Open the latest order and count the actual delivery again.','ip-small'));panel.append(button('Open latest order',()=>run(async()=>{clearDeliveryPointer();await showDetail(original.orderId);}),!original.payload||!!original.definitiveRefusal));}
    panel.append(button('Check saved delivery again',()=>run(()=>showDeliveryRecovery())));}


  const currentStaff=()=>{const staff=getContext()?.state?.staff,p=staff?.current;return !staff?.signInRequired&&p&&(!Number.isFinite(p.expiresAt)||p.expiresAt>Date.now())?p:null;};
  const canStock=()=>!!getContext()?.state&&(!getContext().state.staff?.identityRequired||!!currentStaff())&&(owner()||getContext().state.staff?.permissions?.includes('catalog')||getContext().state.staff?.permissions?.includes('inventory_receive'));
  function identity(){signedIn.textContent=currentStaff()?'Signed in: '+currentStaff().name:'';close.textContent=returnToInventory?'Back to items':'Close';}
  function snapshot(){if(!descriptor)return suspended;const saved={kind:descriptor.kind,recordId:descriptor.recordId||null,revision:descriptor.revision??null,requestId:descriptor.requestId||null,values:descriptor.read?.()||null,dirty,tab:currentTab,returnToInventory};return structuredClone(saved);}
  function suspendedSummary(saved){const values=saved.values;if(!values)return '';if(saved.kind==='preference')return 'Earlier supplier reference: '+(values.reference||'blank')+'.';if(saved.kind==='order')return 'Earlier unsaved quantities: '+values.lines.map(line=>line.quantityRaw?(line.quantityRaw.mode==='cases'?(line.quantityRaw.caseCount||'blank')+' cases + '+(line.quantityRaw.looseUnits||'0')+' items':line.quantityRaw.arrivedUnits||'blank'):line.quantity||'blank').join(', ')+'. '+(values.note||'');if(saved.kind==='receiving')return 'Earlier unsaved counts: '+values.items.map(item=>item.quantityRaw?(item.quantityRaw.mode==='cases'?(item.quantityRaw.caseCount||'blank')+' cases + '+(item.quantityRaw.looseUnits||'0')+' loose':(item.quantityRaw.arrivedUnits||'blank')+' arrived')+' / '+(item.quantityRaw.damagedUnits||'0')+' damaged':(item.quantity||'blank')+' usable / '+(item.damagedQuantity||'0')+' damaged').join('; ')+'. '+(values.note||'');return 'Your ordinary draft fields are kept in this window.';}
  function suspendTask(){if(!dialog.open)return;if(descriptor?.kind!=='access')suspended=snapshot();suspending=true;privacyGeneration++;activeRun++;generation++;lock(false);restoring=false;clearInterval(privacyTimer);clearDraft();body.replaceChildren(message);note('');ownerOnScreen=false;descriptor=null;dialog.close();}
  function gate(saved,needsOwner=false){begin('orders');descriptor={kind:'access'};suspended=saved;append(el('h3',needsOwner?'Unlock to continue this supplier':'Sign in to continue this stock work'),el('p','Your unfinished details are kept in this browser window. This screen will not save or count them again.','ip-note'));if(!needsOwner){append(el('p','Choose Switch employee and sign in with permission to prepare stock orders. The owner can manage staff permissions in Store setup.','ip-small'));return;}const form=el('form',undefined,'ip-panel'),pin=field('Owner PIN or passphrase','resume-pin',{type:'password',required:true,max:128}),submit=button('Unlock and continue',null,true);pin.input.autocomplete='current-password';pin.input.maxLength=128;submit.type='submit';form.append(pin.wrap,submit);form.addEventListener('submit',event=>{event.preventDefault();if(busy||!form.reportValidity())return;run(async()=>{try{await api('/api/unlock',{pin:pin.input.value});}finally{pin.input.value='';}await refreshConnectedState({invalidateQuotes:false});await restoreSnapshot(saved);});});append(form);}
  async function restoreSnapshot(saved){
    if(!canStock()){gate(saved);return;}const restoreEpoch=privacyGeneration;restoring=true;
    try{const token=++generation,data=ownerData(await call('',undefined,'GET'));if(token!==generation||!dialog.open)return;if(['order','supplier','preference'].includes(saved.kind)&&data.capabilities?.canDraft===false){gate(saved);return;}if((saved.kind==='receiving'||saved.kind==='delivery-recovery')&&deliveryPointer()?.orderId===saved.recordId){await showDeliveryRecovery();suspended=null;return;}
      if(saved.kind==='preference'){if(!owner()){gate(saved,true);return;}preferenceForm(data,saved.values,saved.requestId);
      }else if(saved.kind==='supplier'){
        if(!owner()){gate(saved,true);return;}const prior=saved.recordId?data.suppliers.find(row=>row.id===saved.recordId):data.suppliers.find(row=>row.id===saved.requestId);
        if(!saved.recordId&&prior||saved.recordId&&(!prior||prior.revision!==saved.revision)){await showSuppliers();note('The supplier already saved or changed while you were away. Check its current record before editing again.');suspended=null;return;}
        supplierForm(data,{...(prior||{}),...(saved.values?.fields||{}),active:saved.values?.active??prior?.active??true},saved.requestId);
      }else if(saved.kind==='order'){
        let prior;if(saved.recordId||saved.requestId){try{prior=ownerData(await call('/orders/'+(saved.recordId||saved.requestId),undefined,'GET'));}catch(error){if(error.status!==404)throw error;}}
        if(prior&&(!saved.recordId||prior.order.revision!==saved.revision||prior.order.status!=='draft')){renderDetailAfterRead(prior);note('This order already saved or changed while you were away. '+suspendedSummary(saved)+' Check its current details before making another change.');suspended=null;return;}
        if(saved.recordId&&!prior)throw Error('The saved order is unavailable. Your draft is kept; check the current stock orders.');
        const values=saved.values||{};orderForm(data,{...(prior?.order||{}),supplierId:values.supplierId??prior?.order.supplierId??'',note:values.note||'',lines:values.lines?.map(line=>({itemId:line.itemId,quantity:line.quantity,quantityRaw:line.quantityRaw,suggestedItemId:line.suggestedItemId}))||[]},saved.requestId);
      }else if(['receiving','detail','delivery-result'].includes(saved.kind)&&saved.recordId){
        const detail=ownerData(await call('/orders/'+saved.recordId,undefined,'GET'));renderDetailAfterRead(detail);
        if(saved.kind==='receiving'&&saved.values){if(detail.order.revision!==saved.revision||detail.order.pendingReceiptId||!['approved','partially_received'].includes(detail.order.status)){note('The saved order changed. '+suspendedSummary(saved)+' Check the latest remaining quantities and count again before adding stock.',true);suspended=null;return;}
          const form=body.querySelector('#ip-save-delivery')?.closest('form');form?.remove();receivingForm(detail,saved.requestId,saved.values);document.getElementById('ip-count-reviewed').checked=false;}
      }else if(saved.tab==='suppliers')await showSuppliers();else await showList();
      if(saved.values&&['supplier','order'].includes(saved.kind))requireRenewedReview();
      suspended=null;dirty=saved.dirty===true;note(saved.values?'Your unfinished details are kept. Check them before saving. Private unit costs and previous approval checks were cleared.':'Your stock screen is ready.');identity();
    }finally{if(restoreEpoch===privacyGeneration)restoring=false;}
  }
  function requireRenewedReview(){const form=body.querySelector('form'),save=form?.querySelector('button[type=submit]');if(!form||!save)return;const review=check('I checked these details after signing in.','resume-reviewed'),set=value=>{save.disabled=value;if(save.hasAttribute('data-ip-disabled'))save.dataset.ipDisabled=String(value);};form.insertBefore(review.wrap,save.closest('.ip-actions')||save);set(true);review.input.addEventListener('change',()=>set(!review.input.checked));for(const type of ['input','change'])form.addEventListener(type,event=>{if(event.target!==review.input){review.input.checked=false;set(true);}});form.addEventListener('submit',event=>{if(!review.input.checked){event.preventDefault();event.stopImmediatePropagation();note('Check these details after signing in before saving.',true);}},true);}
  function renderDetailAfterRead(data){begin('orders');descriptor={kind:'detail',recordId:data.order.id,revision:data.order.revision};renderDetail(data);}
  async function resumeTask(){if(!suspended||dialog.open||busy||!currentStaff()||document.querySelector('dialog[open]'))return;const saved=suspended;dialog.showModal();identity();await run(()=>restoreSnapshot(saved));startPrivacyTimer();}
  function startPrivacyTimer(){clearInterval(privacyTimer);privacyTimer=setInterval(()=>{if(dialog.open&&ownerOnScreen&&!owner()){suspendTask();if(currentStaff())queueMicrotask(()=>resumeTask());}},700);}
  async function open(options={}){if(busy)return;if(dialog.open){title.focus();return;}if(suspended){await resumeTask();return;}returnToInventory=options.returnToInventory===true;dialog.showModal();identity();title.focus();if(!getContext()?.state){begin('orders');append(el('p','Open the installed Windows app to use local stock orders.','ip-note'));return;}await run(()=>deliveryPointer()?showDeliveryRecovery():showList({deliveries:options.deliveries===true}));startPrivacyTimer();}
  dialog.addEventListener('cancel',event=>{event.preventDefault();if(!busy)leave(()=>dialog.close());});
  for(const type of ['input','change'])dialog.addEventListener(type,event=>{
    const form=event.target.closest('form');
    if(busy||!form||!body.contains(form)||form.classList.contains('ip-search-controls')||event.target.id==='ip-resume-pin')return;
    dirty=true;
    lastEdited=event.target;
  });
  dialog.addEventListener('close',()=>{if(dialog.open){suspending=false;return;}generation++;clearDraft();clearInterval(privacyTimer);body.replaceChildren();ownerOnScreen=false;descriptor=null;if(suspending)suspending=false;else{suspended=null;if(returnToInventory){returnToInventory=false;queueMicrotask(()=>{if(currentStaff()&&!document.querySelector('dialog[open]'))document.dispatchEvent(new CustomEvent('shipsimple:inventory-home'));});}}});
  document.addEventListener('shipsimple:suspend-task',event=>{if(event.detail?.dialogId==='ip-dialog')suspendTask();});document.addEventListener('shipsimple:resume-task',event=>{if(event.detail?.dialogId==='ip-dialog')resumeTask();});
  for(const event of ['shipsimple:staff','shipsimple:state','shipsimple:manager'])document.addEventListener(event,()=>{identity();if(dialog.open&&(getContext()?.state?.staff?.signInRequired||viewIdentity!==employeeKey()||ownerOnScreen&&!owner())){suspendTask();if(currentStaff())queueMicrotask(()=>resumeTask());}});
  if(listenForOpen)document.addEventListener('shipsimple:stock-orders-open',event=>open({deliveries:event.detail?.deliveries===true,returnToInventory:true}));
  watchSharedList({dialog,content:body,domains:['register','inventory-purchasing'],isSafe:()=>!busy&&!dirty&&canStock()&&['orders','suppliers','detail'].includes(descriptor?.kind),refresh:()=>run(()=>descriptor?.recordId?showDetail(descriptor.recordId):currentTab==='suppliers'?showSuppliers():showList()),onDeferred:()=>{if(dialog.open)note('Stock or orders changed elsewhere. Your unfinished details are kept. Check the current saved order before saving.');}});
  return {open};
}
