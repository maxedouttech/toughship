import {icon} from './counter-icons.mjs';
import {formatMoney} from './quote-core.mjs';
import {resolveCatalogIdentifier} from './catalog-identifiers-core.mjs';
import {refreshConnectedState} from './connected.mjs';
import {privateViewAllowed,privateViewIdentity} from './private-view-scope.mjs';

const el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(css)n.className=css;return n;};
const button=(text,action,primary=false)=>{const b=el('button',text,'ri-button '+(primary?'ri-primary':'ri-secondary'));b.type='button';if(action)b.addEventListener('click',action);return b;};
const UUID=/^[a-f0-9-]{36}$/i;

export function initRetailTagBatches({api,getContext,onPrinterSetup}={}){
 if(document.getElementById('retail-tag-batches-dialog'))throw Error('Price-tag batches are already initialized.');
 const style=el('link');style.rel='stylesheet';style.href=new URL('./retail-tag-batches-ui.css',import.meta.url).href;document.head.append(style);
 const dialog=el('dialog',undefined,'ri-dialog rtb-dialog');dialog.id='retail-tag-batches-dialog';dialog.dataset.ownerActivity='true';dialog.setAttribute('aria-labelledby','rtb-title');
 const head=el('header',undefined,'rtb-head'),picture=el('span',undefined,'rtb-heading-icon');picture.append(icon('label',30));
 const heading=el('div'),title=el('h2','Print price tags');title.id='rtb-title';title.tabIndex=-1;
 const identity=el('p',undefined,'rtb-identity');heading.append(title,identity);
 const close=button('Back to items',()=>{if(!busy)dialog.close();});close.id='rtb-close';head.append(picture,heading,close);
 const note=el('p',undefined,'rtb-status');note.id='rtb-status';note.setAttribute('role','status');
 const body=el('div',undefined,'rtb-body');body.id='rtb-body';dialog.append(head,note,body);document.body.append(dialog);
 let state,batch,selection=[],view='selection',busy=false,epoch=0,runId=0,who='',returnOnClose=true,pendingPrepare=null,activeCommandId=null,pendingUnlock=null,history={q:'',offset:0,limit:20,token:null};
 const pointerKey='shipsimple-original-tag-batch-v1',staff=()=>getContext()?.state?.staff,current=()=>staff()?.current;
 const context=()=>getContext()?.state;
 const key=()=>privateViewIdentity(context());
 const staffReady=()=>privateViewAllowed(context());
 const owner=()=>privateViewAllowed(context(),{owner:true,capability:'cost_view'});
 // Unlock alone may change the manager lease and legacy owner permissions. Every
 // other staff, policy and station field must remain the original button scope.
 const unlockStaffKey=value=>privateViewIdentity({...value,manager:{},staff:{...value?.staff,permissions:[],ownerUnlocked:false}});
 let draftStaff,focusWhenReady;
 function checkDraftStaff(){
  const clerk=unlockStaffKey(context());
  if(clerk===draftStaff)return;
  draftStaff=clerk;
  selection=[];pendingPrepare=null;
  history={q:'',offset:0,limit:20,token:null};
 }
 function acceptUnlock(){
  const pending=pendingUnlock;
  if(!pending||pending.run!==runId||pending.token!==epoch||!dialog.open||!pending.expected||pending.expected!==key()||pending.staff!==unlockStaffKey(context())||!owner())return false;
  pending.scope.person=key();who=key();return true;
 }
 const stale=()=>Object.assign(Error('The employee changed. Open the original saved tag batch.'),{code:'TAG_VIEW_CHANGED'});
 function message(text,error=false){note.textContent=text||'';note.classList.toggle('rtb-error',error);note.setAttribute('role',error?'alert':'status');}
 function setBusy(value){
  busy=value;dialog.setAttribute('aria-busy',String(value));
  for(const n of dialog.querySelectorAll('button,input,select')){
   if(n.id==='rtb-pause')continue;
   if(value){if(!n.hasAttribute('data-rtb-disabled'))n.dataset.rtbDisabled=String(n.disabled);n.disabled=true;}
   else if(n.hasAttribute('data-rtb-disabled')){n.disabled=n.dataset.rtbDisabled==='true';delete n.dataset.rtbDisabled;}
  }
 }
 const live=(token,person)=>token===epoch&&person===key()&&dialog.open&&staffReady()&&(view==='locked'||owner());
 async function call(path,payload){
  const token=epoch,person=key();let value;
  try{value=await api('/api/retail-tag-batches'+path,payload,payload===undefined?'GET':'POST');}
  catch(error){if(!live(token,person))throw stale();throw error;}
  if(!live(token,person))throw stale();return value;
 }
 async function run(action){
  if(busy)return;const own=++runId,token=epoch,scope={run:own,token,person:key()};setBusy(true);
  try{await action(()=>{if(own!==runId||!live(token,scope.person))throw stale();return true;},scope);}
  catch(error){if(own===runId&&live(token,scope.person)&&error.code!=='TAG_VIEW_CHANGED'){message(error.message||'The reply is uncertain. Check the saved original batch before another copy.',true);if(state&&['TAG_PROFILE_REQUIRED','TAG_PROFILE_CHANGED','TAG_ORIGINAL_SOURCE_UNAVAILABLE'].includes(error.code)){state.profileNeedsReview=true;if(typeof onPrinterSetup==='function'){const setup=button('Check this register’s printer setup',()=>onPrinterSetup());setup.id='rtb-printer-setup';body.prepend(setup);}}if(batch||pointer()&&(!error.status||error.status>=500))showOriginalAction();}}
  finally{if(own===runId&&live(token,scope.person)){
   setBusy(false);
   if(focusWhenReady?.isConnected)focusWhenReady.focus();
   focusWhenReady=null;
  }}
 }
 function identityText(){identity.textContent=[current()?.name,state?.station?.name||getContext()?.state?.station?.stationName||'This register'].filter(Boolean).join(' · ');}
 function remember(id,requestId=null){try{sessionStorage.setItem(pointerKey,JSON.stringify({version:1,batchId:id,requestId,stationId:state?.station?.id||null}));}catch{}}
 function pointer(){try{const p=JSON.parse(sessionStorage.getItem(pointerKey)||'null');if(p?.version===1&&UUID.test(p.batchId))return p;}catch{}return null;}
 function stage(next){view=next;body.replaceChildren();message('');who=key();identityText();}
 function append(...nodes){body.append(...nodes);if(busy)setBusy(true);}
 function showOriginalAction(){
  if(body.querySelector('#rtb-check-original'))return;
  const b=button('Check original saved batch',()=>run(async()=>{const id=batch?.id||pointer()?.batchId;if(id)await openSaved(id);}));
  b.id='rtb-check-original';body.prepend(b);if(busy)setBusy(true);
 }
 async function loadState(search){const token=epoch,person=key(),params=search?new URLSearchParams({q:search.q,offset:String(search.offset),limit:String(search.limit),...(search.token?{token:search.token}:{})}):null,next=await call('/state'+(params?'?'+params:''));if(!live(token,person))throw stale();state=next;identityText();return state;}
 async function openSaved(id){const token=epoch,person=key(),result=await call('/batches/'+id);if(!live(token,person))throw stale();batch=result.batch;remember(batch.id);renderBatch();}
 function gate(){
  stage('locked');
  append(el('h3',staffReady()?'Unlock price-tag tools':'Sign in at the register first'),
   el('p',staffReady()?'Use the owner PIN to work with saved products and tag batches. Your unfinished sale and original tag attempts stay saved.':'After signing in, open Price tags from Items & stock.','rtb-help'));
  if(!staffReady())return;
  if(staff()?.permissionPolicy&&!staff()?.permissions?.includes('cost_view')){body.replaceChildren(el('h3','Price tags need product-price access'),el('p','Your job does not include price-tag tools. Ask the owner to review your employee permissions.','rtb-help'));return;}
  const form=el('form',undefined,'rtb-unlock'),label=el('label','Owner PIN or passphrase','rtb-field'),pin=el('input');
  pin.type='password';pin.id='rtb-owner-pin';pin.autocomplete='current-password';pin.maxLength=128;label.append(pin);
  const unlock=button('Unlock price tags',()=>{
   if(busy||!pin.value)return;
   run(async (guard,scope)=>{
    const pending={run:scope.run,token:scope.token,scope,staff:unlockStaffKey(context()),expected:null};pendingUnlock=pending;
    try{
     let unlocked;try{unlocked=await api('/api/unlock',{pin:pin.value});}finally{pin.value='';}
     if(pendingUnlock!==pending||scope.run!==runId||scope.token!==epoch||pending.staff!==unlockStaffKey(context())||pending.staff!==unlockStaffKey(unlocked)||!privateViewAllowed(unlocked,{owner:true,capability:'cost_view'}))throw stale();
     pending.expected=privateViewIdentity(unlocked);
     await refreshConnectedState({invalidateQuotes:false});
     if(!acceptUnlock())throw stale();pendingUnlock=null;guard();
     await loadState();guard();const original=pointer();if(original)await openSaved(original.batchId);else renderSelection();
    }finally{if(pendingUnlock===pending)pendingUnlock=null;}
   });
  },true);
  unlock.id='rtb-owner-unlock';form.append(label,unlock);form.addEventListener('submit',e=>e.preventDefault());append(form);
 }
 function mask(){
  checkDraftStaff();
  epoch++;runId++;pendingUnlock=null;setBusy(false);body.querySelectorAll('input[type=password]').forEach(n=>n.value='');body.replaceChildren();message('');
  state=null;batch=null;activeCommandId=null;who=key();
  if(dialog.open){if(!staffReady()){returnOnClose=false;dialog.close();}else gate();}
 }
 function selectedItem(id){return state.catalog.items.find(row=>row.id===id&&row.active!==false);}
 const validCopies=value=>/^[1-9]\d*$/.test(String(value))&&Number(value)<=100;
 function copies(value){if(!validCopies(value))throw Error('Enter a whole copy count from 1 to 100 for each product.');return Number(value);}
 function selectionPayload(){
  if(!selection.length)throw Error('Add at least one product first.');
  const items=selection.map(row=>({itemId:row.itemId,quantity:copies(row.quantity)}));
  if(items.reduce((n,row)=>n+row.quantity,0)>1000)throw Error('Keep this batch to 1,000 tags or fewer.');
  return items;
 }
 function renderSelection(){
  stage('selection');batch=null;
  const intro=el('section',undefined,'rtb-intro');
  intro.append(el('h3','Add products. Set how many tags.'),el('p','Review the prices and label size once, then print the whole batch. No inventory or selling price is changed.','rtb-help'));append(intro);
  const layout=el('div',undefined,'rtb-layout'),products=el('section',undefined,'rtb-panel'),media=el('section',undefined,'rtb-panel rtb-media');
  const searchLabel=el('label','Scan a barcode or find a product','rtb-field'),search=el('input'),results=el('div',undefined,'rtb-matches'),selected=el('div',undefined,'rtb-selected');
  search.id='rtb-product-search';search.type='search';search.autocomplete='off';search.placeholder='Scan barcode or type product name';searchLabel.append(search);
  results.setAttribute('role','group');results.setAttribute('aria-label','Matching products');products.append(searchLabel,results,selected);
  const mediaLabel=el('label','Loaded tag size','rtb-field'),size=el('select');size.id='rtb-media';
  for(const row of state.sizes)size.append(new Option(row.label,row.id));size.value=state.profile?.labelSizeId||'2x1';mediaLabel.append(size);
  const barcodeLabel=el('label',undefined,'rtb-check'),include=el('input');include.type='checkbox';include.id='rtb-include-barcodes';include.checked=state.profile?.includeBarcodes!==false;
  barcodeLabel.append(include,el('span','Include the product’s barcode when it has one'));
  const total=el('p',undefined,'rtb-total');total.id='rtb-total';total.setAttribute('role','status');
  const review=button('Review tags',()=>run(async guard=>{
   const items=selectionPayload();
   if(state.profileNeedsReview||!state.profile||state.profile.labelSizeId!==size.value||state.profile.includeBarcodes!==include.checked){
    const saved=await call('/profile',{requestId:crypto.randomUUID(),expectedRevision:state.profile?.revision??null,labelSizeId:size.value,includeBarcodes:include.checked});guard();state.profile=saved.profile;state.profileNeedsReview=false;
   }
   const source={profileRevision:state.profile.revision,items},fingerprint=JSON.stringify(source);
   if(!pendingPrepare||pendingPrepare.fingerprint!==fingerprint)pendingPrepare={fingerprint,payload:{requestId:crypto.randomUUID(),...source}};
   remember(pendingPrepare.payload.requestId);const prepared=await call('/prepare',pendingPrepare.payload);guard();batch=prepared.batch;remember(batch.id);pendingPrepare=null;selection=[];renderBatch();
  }),true);
  review.id='rtb-review';
  media.append(icon('label',45),el('h3','One size for this batch'),mediaLabel,barcodeLabel,
   el('p','Use this register’s checked Zebra. Load the chosen stock and check the first printed tag. Selecting a size does not verify the physical roll.','rtb-help'),
   total,review,button('Saved batches',()=>run(renderHistory)));
  layout.append(products,media);append(layout);
  function updateTotal(){
   let text,invalid=false;
   try{
    if(selected.querySelector('.rtb-error'))throw Error('Remove unavailable products before review.');
    const n=selection.length?selectionPayload().reduce((sum,row)=>sum+row.quantity,0):0;
    text=n+' tag'+(n===1?'':'s')+' · '+selection.length+' product'+(selection.length===1?'':'s');
   }catch(error){text=error.message;invalid=true;}
   total.textContent=text;
   total.classList.toggle('rtb-invalid',invalid);
   review.disabled=invalid||!selection.length;
   if(busy)review.dataset.rtbDisabled=String(review.disabled);
  }
  function rows(){
   selected.replaceChildren();if(!selection.length)selected.append(el('p','Your products will appear here.','rtb-empty'));
   for(const row of selection){
    const item=selectedItem(row.itemId),card=el('article',undefined,'rtb-product');
    if(!item)card.append(el('p','This product is no longer available. Remove it and choose a current item.','rtb-error'));
    else{const words=el('div');words.append(el('h4',item.name),el('p',formatMoney(item.unitPriceCents)+(item.barcode?' · '+item.barcode:' · Price only — no saved barcode'),'rtb-help'));card.append(words);}
    const label=el('label','Copies','rtb-field rtb-copies'),quantity=el('input');quantity.type='number';quantity.min='1';quantity.max='100';quantity.step='1';quantity.inputMode='numeric';quantity.value=row.quantity;quantity.dataset.itemId=row.itemId;
    const productName=item?item.name+(item.barcode?' · '+item.barcode:''):'unavailable product';
    quantity.setAttribute('aria-label','Tag copies for '+productName);label.append(quantity);
    const validate=()=>quantity.setAttribute('aria-invalid',String(!validCopies(quantity.value)));
    validate();
    quantity.addEventListener('focus',()=>quantity.select());quantity.addEventListener('input',()=>{row.quantity=quantity.value;pendingPrepare=null;message('');validate();updateTotal();});
    const remove=button('Remove',()=>{selection=selection.filter(value=>value!==row);pendingPrepare=null;message('');rows();search.focus();});
    remove.setAttribute('aria-label','Remove '+productName);
    card.append(label,remove);selected.append(card);
   }
   updateTotal();if(busy)setBusy(true);
  }
  function choose(item,resolution){
   const found=selection.find(row=>row.itemId===item.id);
   if(found){const next=copies(found.quantity)+1;if(next>100)throw Error('This product already has 100 copies. Type the count you need.');found.quantity=String(next);}
   else{if(selection.length>=100)throw Error('Keep a batch to 100 products or fewer.');selection.push({itemId:item.id,quantity:'1'});}
   pendingPrepare=null;search.value='';results.replaceChildren();rows();
   message(resolution?.kind==='case'?'Product selected. Tag copies are set here; its case quantity was not applied.':'Product added. Set its tag copies.');search.focus();
  }
  function matches(){
   message('');results.replaceChildren();const text=search.value.trim();if(!text)return [];
   const resolved=resolveCatalogIdentifier(state.catalog,text);if(resolved.status==='blocked'){message(resolved.message,true);return [];}
   const exact=resolved.status==='matched'?state.catalog.items.find(row=>row.id===resolved.itemId&&row.active!==false):null,words=text.toLowerCase().split(/\s+/);
   const items=exact?[exact]:state.catalog.items.filter(row=>row.active!==false&&words.every(word=>[row.name,row.barcode].join(' ').toLowerCase().includes(word)));
   if(!items.length)results.append(el('p','No matching products. Check the barcode or try a product name.','rtb-help'));
   for(const item of items.slice(0,10)){
    const pick=button(item.name+' · '+formatMoney(item.unitPriceCents),()=>{try{choose(item,item===exact?resolved:null);}catch(error){message(error.message,true);}});
    pick.append(el('small',item.barcode?'Barcode '+item.barcode:'Price only — no saved barcode'));
    results.append(pick);
   }
   if(items.length>10)results.append(el('p','Showing the first 10 matches. Type more to narrow the list.','rtb-help'));
   return items;
  }
  search.addEventListener('input',matches);
  search.addEventListener('keydown',event=>{
   if(event.key==='Enter'){event.preventDefault();event.stopPropagation();try{
    const items=matches(),resolved=resolveCatalogIdentifier(state.catalog,search.value.trim());
    if(resolved.status==='matched'){const item=state.catalog.items.find(row=>row.id===resolved.itemId&&row.active!==false);if(item)choose(item,resolved);}
    else if(items.length===1&&items[0].name.toLowerCase()===search.value.trim().toLowerCase())choose(items[0]);
    else results.querySelector('button')?.focus();
   }catch(error){message(error.message,true);}}
   else if(event.key==='ArrowDown'){event.preventDefault();results.querySelector('button')?.focus();}
  });
  products.addEventListener('keydown',event=>{
   if(event.key==='Escape'&&results.childElementCount){
    event.preventDefault();event.stopPropagation();results.replaceChildren();search.focus();search.select();
   }
   if(!results.contains(event.target)||!['ArrowDown','ArrowUp'].includes(event.key))return;
   event.preventDefault();
   const buttons=[...results.querySelectorAll('button')],index=buttons.indexOf(event.target);
   (buttons[index+(event.key==='ArrowDown'?1:-1)]||search).focus();
  });
  rows();if(busy)focusWhenReady=search;else search.focus();
 }
 function loadedReview(){
  const label=el('label',undefined,'rtb-check rtb-loaded'),input=el('input');input.type='checkbox';input.id='rtb-loaded';
  label.append(input,el('span','I checked the products, prices and copies, and loaded '+(state.sizes.find(row=>row.id===batch.profile.labelSizeId)?.label||batch.profile.labelSizeId)+' labels in this register’s Zebra.'));
  return {label,input};
 }
 function renderBatch(){
  stage('batch');const current=batch,originalHere=current.stationId===state.station.id,summary=el('section',undefined,'rtb-batch-heading');
  summary.append(icon('label',42),el('h3',current.totalTags+' tags · '+current.items.length+' products'),el('p','Saved by '+current.staff.name+' · '+new Date(current.createdAt).toLocaleString(),'rtb-help'));append(summary);
  if(!originalHere)append(el('p','This original batch belongs to '+current.stationName+'. Its printer attempts cannot move to another register.','rtb-warning'));
  if(current.originalQueueAvailable===false)append(el('p','The original printer queue is unavailable at this register. Original attempts stay saved. Review a new batch with the current printer setup before making new copies.','rtb-warning'));
  if(!current.sourcesCurrent)append(el('p',current.sourceMessage||'Product prices or media changed. Review a new batch before printing.','rtb-warning'));
  const list=el('section',undefined,'rtb-panel');
  for(const line of current.items){const row=el('article',undefined,'rtb-product'),words=el('div');words.append(el('h4',line.name),el('p',line.showBarcode?line.barcode:'Price only — no barcode','rtb-help'));row.append(words,el('strong',formatMoney(line.unitPriceCents),'rtb-price'),el('strong',line.quantity+(line.quantity===1?' copy':' copies'),'rtb-copy-badge'));list.append(row);}
  append(list);
  const attempts=current.attempts,unstarted=current.items.filter(line=>!attempts.some(row=>row.lineId===line.id)),latestReview=current.reviews.at(-1);
  const remaining=latestReview?.originalSourceAvailable&&latestReview.attemptsDigest===current.attemptsDigest?current.items.map(line=>({lineId:line.id,quantity:line.quantity-latestReview.goodCounts.find(row=>row.lineId===line.id).quantity})):null;
  const remainingCount=remaining?.reduce((n,row)=>n+row.quantity,0),review=loadedReview(),actions=el('div',undefined,'rtb-actions');let extraCopies=null;
  function print(type,reviewId=null){
   if(!review.input.checked){message('Check the products, copy counts and loaded tag size first.',true);review.input.focus();return;}
   const requestId=crypto.randomUUID();activeCommandId=requestId;remember(current.id,requestId);
   run(async guard=>{renderSending();const result=await call('/batches/'+current.id+'/print',{requestId,expectedFingerprint:current.fingerprint,type,reviewId,confirmed:true,stockLoaded:true,printerChecked:type!=='initial'});guard();batch=result.batch;activeCommandId=null;remember(batch.id);renderBatch();});
  }
  if(originalHere&&current.sourcesCurrent&&current.originalQueueAvailable!==false){
   if(!current.commands.length)actions.append(button('Print '+current.totalTags+' tags',()=>print('initial'),true));
   else if(!current.active&&!current.needsReview&&unstarted.length){const n=unstarted.reduce((sum,row)=>sum+row.quantity,0);actions.append(button('Continue unstarted products · '+n+' tags',()=>print('continue',latestReview?.id||null),true));}
   if(remaining&&remainingCount>0)actions.append(button('Print remaining '+remainingCount+' tags',()=>print('remaining',latestReview.id),true));
   if(latestReview&&remainingCount===0)append(el('p','You reported that all '+current.totalTags+' original tags are good.','rtb-help'));
   if(latestReview&&remaining&&attempts.length){const more=el('details',undefined,'rtb-more');more.append(el('summary','Print extra original copies'),el('p','This sends the full original '+current.totalTags+' tags again. Use it only after checking the queue and the copies you need.','rtb-help'),button('Print all '+current.totalTags+' original tags again',()=>print('reprint',latestReview.id)));extraCopies=more;}
  }
  if(actions.childNodes.length||extraCopies)append(review.label);if(actions.childNodes.length)append(actions);if(extraCopies)append(extraCopies);
  if(current.commands.length){
   const status=el('section',undefined,'rtb-panel');status.append(el('h3',current.needsReview?'Check the original print result':'Original print history'));
   for(const command of current.commands){const relevant=attempts.filter(row=>row.commandId===command.id),n=relevant.filter(row=>row.status==='queued').reduce((sum,row)=>sum+row.quantity,0);status.append(el('p',command.staff.name+' · '+(command.status==='running'&&!current.active?'Interrupted — review before continuing':command.status==='finished'?'Finished sending':command.status)+' · '+n+' tags accepted by Windows','rtb-help'));}
   status.append(el('p','Windows acceptance is not proof that a physical tag printed. Check the tags and scan the first barcode. An uncertain result never retries automatically.','rtb-help'),button('Check saved result',()=>run(()=>openSaved(current.id))),button('Count good tags / reprint missing',()=>renderPhysicalReview()));append(status);
  }
  const footer=el('div',undefined,'rtb-actions');
  footer.append(button(current.sourcesCurrent&&current.originalQueueAvailable!==false?'Start another batch':'Refresh prices & review a new batch',()=>run(async guard=>{selection=current.items.map(row=>({itemId:row.itemId,quantity:String(row.quantity)}));await loadState();guard();pendingPrepare=null;renderSelection();})),button('Saved batches',()=>run(renderHistory)));append(footer);if(busy)setBusy(true);
 }
 function renderSending(){
  stage('sending');append(el('h3','Sending this original batch'),el('p','Each product keeps its own saved price, barcode and copy count. You can pause after the current product.','rtb-help'));
  const pause=button('Pause after this product',async()=>{
   if(!activeCommandId)return;const token=epoch,person=key();pause.disabled=true;
   try{await call('/batches/'+batch.id+'/pause',{requestId:crypto.randomUUID(),commandId:activeCommandId});if(live(token,person))message('Pausing after the current product. Its original result will stay saved.');}
   catch(error){if(live(token,person))message(error.message,true);}
  });pause.id='rtb-pause';append(pause);
 }
 function renderPhysicalReview(){
  stage('physical');const current=batch;
  append(el('h3','Count the good tags you have'),el('p','Check the original register’s Windows queue and printer. No original request may still be waiting to print. Enter good physical tags, up to the original copies for each product.','rtb-help'));
  const form=el('form',undefined,'rtb-panel'),inputs=[];form.addEventListener('submit',event=>event.preventDefault());
  for(const line of current.items){const label=el('label',line.name+' · '+line.quantity+' originally requested','rtb-field'),input=el('input');input.type='number';input.min='0';input.max=String(line.quantity);input.step='1';input.inputMode='numeric';input.value=current.attempts.some(row=>row.lineId===line.id)?'':'0';input.placeholder='Good physical tags';input.dataset.lineId=line.id;label.append(input);form.append(label);inputs.push(input);}
  const consent=el('label',undefined,'rtb-check'),checked=el('input');checked.type='checkbox';checked.id='rtb-queue-checked';
  for(const input of inputs)input.addEventListener('input',()=>{checked.checked=false;message('');});
  consent.append(checked,el('span','I checked the original queue and good tags. No original tag request is still waiting to print.'));
  const save=button('Save checked counts',()=>run(async guard=>{
   if(!checked.checked)throw Error('Check the original Windows queue and good tags first.');
   const counts=inputs.map(input=>{const line=current.items.find(row=>row.id===input.dataset.lineId);if(!/^(?:0|[1-9]\d*)$/.test(input.value)||Number(input.value)>line.quantity)throw Error('Enter a whole good-tag count for every product.');return {lineId:line.id,quantity:Number(input.value)};});
   const result=await call('/batches/'+current.id+'/review',{requestId:crypto.randomUUID(),expectedAttemptsDigest:current.attemptsDigest,goodCounts:counts,queueChecked:true});guard();batch=result.batch;renderBatch();
   if(!batch.reviews.at(-1)?.originalSourceAvailable)message('The original queue is unavailable. These physical counts are saved, but this old batch cannot print here. Prepare a new reviewed batch if needed.',true);
  }),true);
  save.id='rtb-save-counts';form.append(consent,save,button('Back to saved batch',()=>renderBatch()));append(form);
 }
 async function renderHistory(guard=()=>{}){
  try{await loadState(history);}catch(error){if(error.code!=='TAG_LIST_CHANGED')throw error;guard();stage('history');append(el('p',error.message,'rtb-warning'),button('Refresh saved batches',()=>{history={...history,offset:0,token:null};run(renderHistory);},true));return;}
  guard();stage('history');append(el('h3','Saved batches at this register'),el('p','Open the original record to check its attempts. Opening a batch never prints it.','rtb-help'));
  const search=el('section',undefined,'rtb-actions'),label=el('label','Find a saved batch','rtb-field'),input=el('input');input.type='search';input.id='rtb-history-search';input.maxLength=100;input.placeholder='Product, barcode, employee or date';input.value=history.q;label.append(input);
  const find=()=>{history={...history,q:input.value.trim(),offset:0,token:null};run(renderHistory);};input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();event.stopPropagation();find();}});
  search.append(label,button('Find saved batches',find));append(search);
  const list=el('section',undefined,'rtb-panel');
  for(const row of state.batches){const card=el('article',undefined,'rtb-product'),words=el('div');words.append(el('h4',row.totalTags+' tags · '+row.products+' products'),el('p',new Date(row.createdAt).toLocaleString()+' · '+row.staff.name+' · '+(row.needsReview?'Review original result':row.status),'rtb-help'));card.append(words,button('Open original batch',()=>run(()=>openSaved(row.id))));list.append(card);}
  if(!state.batches.length)list.append(el('p',history.q?'No batches match. Try the product barcode, original name or date.':'Your reviewed batches will appear here.'));
  const page=state.page,pages=el('div',undefined,'rtb-actions');pages.append(el('p',page.total?(page.offset+1)+'–'+Math.min(page.offset+page.limit,page.total)+' of '+page.total+' saved batches':'No matching saved batches','rtb-help'));
  if(page.hasPrevious)pages.append(button('Previous '+page.limit,()=>{history={...history,offset:Math.max(0,page.offset-page.limit),token:page.token};run(renderHistory);}));
  if(page.hasNext)pages.append(button('Next '+page.limit,()=>{history={...history,offset:page.offset+page.limit,token:page.token};run(renderHistory);}));
  pages.append(button('Refresh results',()=>{history={...history,offset:0,token:null};run(renderHistory);}));
  append(list,pages,button('New batch',()=>renderSelection(),true));
 }
 async function open(){
  checkDraftStaff();
  if(dialog.open){title.focus();return;}resetView();returnOnClose=true;dialog.showModal();identityText();title.focus();who=key();
  if(!owner()||!staffReady()){gate();return;}
  await run(async guard=>{await loadState();guard();const original=pointer();if(original)try{await openSaved(original.batchId);return;}catch(error){if(error.status!==404)throw error;message('The earlier preview was not saved. Review your product selection again.');}renderSelection();});
 }
 dialog.addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target.tagName!=='BUTTON'){event.preventDefault();event.stopPropagation();}});
 dialog.addEventListener('cancel',event=>{event.preventDefault();if(!busy)dialog.close();});
 function resetView(){epoch++;runId++;pendingUnlock=null;setBusy(false);body.querySelectorAll('input[type=password]').forEach(n=>n.value='');body.replaceChildren();message('');}
 dialog.addEventListener('close',()=>{if(dialog.open)return;resetView();if(returnOnClose&&staffReady())queueMicrotask(()=>document.dispatchEvent(new CustomEvent('shipsimple:inventory-home')));});
 function reflectAccess(){identityText();if(!dialog.open||acceptUnlock())return;if(who!==key()||!staffReady()||view!=='locked'&&!owner())mask();}
 for(const event of ['shipsimple:staff','shipsimple:manager','shipsimple:state'])document.addEventListener(event,reflectAccess);
 setInterval(()=>{if(dialog.open)reflectAccess();},500);
 document.addEventListener('shipsimple:staff-entry',event=>{if(dialog.open&&event.detail?.required)mask();});
 document.addEventListener('shipsimple:retail-tag-batches-open',()=>open());
 return {open};
}
