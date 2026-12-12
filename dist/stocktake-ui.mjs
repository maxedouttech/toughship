import {icon} from './counter-icons.mjs';
import {createStocktakeClient} from './stocktake-client.mjs';

const el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(css)n.className=css;return n;};
const field=(label,id,{type='text',value=''}={})=>{const wrap=el('label',undefined,'st-field'),input=el('input');input.id=id;input.type=type;input.value=value;input.autocomplete='off';wrap.append(el('span',label),input);return {wrap,input};};
const check=(label,id)=>{const wrap=el('label',undefined,'st-check'),input=el('input');input.type='checkbox';input.id=id;wrap.append(input,el('span',label));return {wrap,input};};
const btn=(label,action,{id,primary=false,picture}={})=>{const n=el('button',undefined,'st-button'+(primary?' st-primary':''));n.type='button';if(id)n.id=id;if(picture)n.append(icon(picture,22));n.append(el('span',label));n.addEventListener('click',action);return n;};

export function initStocktake({api,getContext,refreshContext=async()=>{}}){
 const css=el('link');css.rel='stylesheet';css.href='./stocktake-ui.css';document.head.append(css);
 const dialog=el('dialog',undefined,'st-dialog');dialog.id='stocktake-dialog';dialog.setAttribute('aria-labelledby','st-title');
 const head=el('header',undefined,'st-head'),heading=el('div'),title=el('h2');title.id='st-title';title.tabIndex=-1;title.append(icon('barcode',30),el('span','Count stock'));heading.append(title,el('p','Scan an item. Count what is here. Save and scan the next one.'));
 const body=el('div',undefined,'st-body'),foot=el('footer',undefined,'st-foot'),status=el('p',undefined,'st-status'),recovery=el('div',undefined,'st-actions');status.id='st-status';status.setAttribute('role','status');foot.append(status,recovery);head.append(heading,btn('Pause & close',()=>run(close),{id:'st-close'}));dialog.append(head,body,foot);document.body.append(dialog);
 let busy=false,seq=0,ownerStaffId=null,ownerIdentity=null,selected=null,quantityInput=null,searchInput=null,searchResults=null,editorSaved='',timer,poll,searchSeq=0,screen='list',review=null;
 const volatile=new Map(); // Plain unsaved editor values, private to the original employee in this page.
 const staff=()=>getContext()?.state?.staff,current=()=>staff()?.current,identity=()=>[current()?.id,current()?.signedInAt,current()?.signInKey],key=()=>JSON.stringify(identity());
 const allowed=()=>!!current()?.id&&!staff()?.signInRequired&&(!current()?.expiresAt||current().expiresAt>Date.now()),owner=()=>getContext()?.state?.manager?.unlocked===true&&(!getContext()?.state?.manager?.expiresAt||getContext().state.manager.expiresAt>Date.now())&&staff()?.ownerUnlocked!==false;
 const client=createStocktakeClient({api:scopedApi,identity});
 const fresh=n=>n===seq&&dialog.open&&ownerIdentity===key()&&allowed();
 const say=(text,error=false)=>{status.textContent=text||'';status.classList.toggle('st-error',error);status.setAttribute('role',error?'alert':'status');};
 async function scopedApi(path,payload,method){const n=seq,who=ownerIdentity,result=await api(path,payload,method);if(!fresh(n)||who!==ownerIdentity)throw Object.assign(Error('The employee or count window changed. The original saved work is kept.'),{code:'STOCKTAKE_EMPLOYEE_CHANGED'});return result;}
 const call=(path,payload,method)=>scopedApi('/api/stocktakes'+path,payload,method|| (payload===undefined?'GET':'POST'));
 function editor(){return selected&&quantityInput?{itemId:selected.itemId,quantityText:quantityInput.value,stockFingerprint:selected.stockFingerprint}:null;}
 const editorKey=value=>JSON.stringify(value);
 function remember(){const s=client.current().session,data=editor();if(ownerStaffId&&s&&data&&editorKey(data)!==editorSaved){const values=volatile.get(ownerStaffId)||new Map();values.set(s.id,structuredClone(data));volatile.set(ownerStaffId,values);}}
 function forgetMatching(sessionId,data){const values=volatile.get(ownerStaffId);if(values&&editorKey(values.get(sessionId))===editorKey(data)){values.delete(sessionId);if(!values.size)volatile.delete(ownerStaffId);}}
 function applyBusy(){dialog.setAttribute('aria-busy',String(busy));for(const n of dialog.querySelectorAll('button'))n.disabled=busy;if(screen==='review')updatePostButton();const clean=body.querySelector('#st-cleanup');if(clean)clean.disabled=busy||!body.querySelector('#st-cleanup-reviewed')?.checked;}
 async function run(work){if(busy)return;busy=true;applyBusy();const n=seq;try{return await work();}catch(error){if(fresh(n)){say(error.message||'This save could not be confirmed. Keep your typing and check the original save.',true);showRecovery();}}finally{if(n===seq){busy=false;if(fresh(n))applyBusy();}}}
 function showRecovery(){recovery.replaceChildren();if(client.current().pending)recovery.append(btn('Check original save',()=>run(async()=>{const n=seq,result=await client.recover();if(!fresh(n))return;if(result?.receipt)return completed(result);await showCount();say(result?.needsReview?'No saved stock result was found. Review the saved counts before posting.':'The original save is checked. Your latest typing is kept.');}),{id:'st-check-save'}));else if(client.current().session)recovery.append(btn('Continue latest saved count here',()=>run(async()=>{remember();const s=await client.open(client.current().session.id);await continueCount(s);}),{id:'st-open-latest'}));}
 async function flush(){clearTimeout(timer);const data=editor(),s=client.current().session;if(!s||!data||editorKey(data)===editorSaved)return true;remember();if(client.current().busy)return false;if(client.current().pending)await client.recover();const n=seq;await client.mutate('editor',{editor:data});if(fresh(n)){editorSaved=editorKey(data);forgetMatching(s.id,data);say('Typed quantity saved securely. Choose Save count to include it in the count.');}return true;}
 function schedule(){remember();clearTimeout(timer);say('Saving your typed quantity…');timer=setTimeout(()=>{if(!busy)run(flush);else schedule();},650);}
 async function close(){const n=seq,who=ownerIdentity;remember();try{await flush();}catch{if(n===seq)remember();}if(n===seq&&who===ownerIdentity&&fresh(n))dialog.close();}
 function wipe(){remember();seq++;busy=false;clearTimeout(timer);clearInterval(poll);selected=null;quantityInput=null;searchInput=null;searchResults=null;review=null;editorSaved='';body.replaceChildren();recovery.replaceChildren();status.textContent='';client.reset();ownerStaffId=null;ownerIdentity=null;if(dialog.open)dialog.close();}
 function banner(label,description){const n=el('section',undefined,'st-banner');n.append(el('h3',label),el('p',description));return n;}
 async function list({offset=0}={}){const n=seq;screen='list';selected=null;quantityInput=null;review=null;recovery.replaceChildren();body.replaceChildren();const data=await client.read('/list?offset='+offset);if(!fresh(n))return;
  const intro=banner('A quick count of what is on your shelves','Keep scanning and counting without reopening the item list. Inventory changes only after the owner reviews and posts the finished count.');
  const blind=check('Hide saved quantities while counting','st-blind'),start=btn('Start a stock count',()=>run(async()=>{await client.create(blind.input.checked);await showCount();}),{id:'st-start',primary:true,picture:'barcode'});intro.append(blind.wrap,el('p','Optional: helps staff count what is physically here without copying the saved number.','st-help'),start);body.append(intro);
  const cards=el('section',undefined,'st-list');cards.append(el('h3','Your saved counts'));
  const local=volatile.get(ownerStaffId);
  for(const s of data.sessions){const card=el('article',undefined,'st-card');card.dataset.countId=s.id;card.append(el('h4',s.status==='counting'?`${s.countedItems} product${s.countedItems===1?'':'s'} counted`:`${s.countedItems} products · ${s.status==='posted'?'Stock updated':'Discarded count'}`),el('p',`${new Date(s.updatedAt).toLocaleString()} · ${s.stationName}`,'st-help'));
   card.append(btn(s.status==='counting'?(s.pendingPost?'Check original posting':'Continue this count'):'View saved result',()=>run(async()=>{const value=await client.open(s.id);await continueCount(value);}),{id:'st-continue-'+s.id}));
   if(s.status==='counting'&&local?.has(s.id))card.append(btn('Continue latest unsaved typing',()=>run(async()=>{const latest=structuredClone(local.get(s.id)),value=await client.open(s.id);await continueCount(value,{localEditor:latest});}),{id:'st-local-'+s.id}));cards.append(card);
  }
  if(offset>0)cards.append(btn('Previous saved counts',()=>run(()=>list({offset:Math.max(0,offset-30)}))));if(data.hasMore)cards.append(btn('Next saved counts',()=>run(()=>list({offset:offset+30}))));if(!data.sessions.length)cards.append(el('p','No counts yet. Start one above.','st-help'));body.append(cards);
  body.append(btn('Owner: recover an unfinished count',()=>run(ownerRecovery),{id:'st-owner-recovery'}));say('Counts belong to the signed-in employee. Pause & close keeps the saved count.');applyBusy();
 }
 async function continueCount(s,{localEditor}={}){if(s.status!=='counting'){const n=seq;const result=await client.read('/'+s.id+'/review');if(fresh(n)){if(result.receipt)completed({receipt:result.receipt,session:s});else{body.replaceChildren(banner('Discarded stock count','This count was kept as history. It did not change inventory.'),btn('Back to your counts',()=>run(list)));}}return;}
  await client.claim(s);if(s.pendingPost)return showReview();await showCount({localEditor});
 }
 function barcodeLabel(item) {
  return item.barcode ? 'Barcode ' + item.barcode : 'No barcode saved';
 }
 function countedLabel(count) {
  return count+' product'+(count===1?'':'s')+' counted';
 }
 function needsQuantityAction(){
  if (!selected || quantityInput.value === '') return false;
  say('Save the current count first, or choose Clear typed quantity before changing items.',true);
  quantityInput.focus();
  return true;
 }
 let quantityVersion=0;
 async function clearSavedQuantity(){
  const n=seq,s=client.current().session,previous=editor(),version=quantityVersion;
  clearTimeout(timer);
  // Leave the input editable. The reply clears only the typing that initiated
  // this request, even if a second edit happens to have the same digits.
  await client.mutate('editor',{editor:null});
  if(!fresh(n))return false;
  editorSaved=editorKey(null);
  forgetMatching(s.id,previous);
  if(version!==quantityVersion||editorKey(previous)!==editorKey(editor())){
   schedule();
   quantityInput?.focus();
   return false;
  }
  return true;
 }
 function hideSelection(){
  selected=null;
  quantityInput.value='';
  body.querySelector('#st-selected-panel').hidden=true;
 }
 async function selectItem(itemId,{restore,recount=false,lookupCurrent=()=>true}={}){
  // Review restores the saved editor before selecting a row. Only the explicit
  // recount of that very item may replace what is still typed there.
  if (!restore && !(recount && selected?.itemId === itemId) && needsQuantityAction()) return;
  const n=seq,s=client.current().session,previous=editor();
  const unchanged=()=>{
   if(!fresh(n)||!lookupCurrent())return false;
   if(editorKey(previous)===editorKey(editor()))return true;
   say('Your quantity changed while the item loaded. Save it or clear it before changing items.',true);
   quantityInput?.focus();
   return false;
  };
  const proof=await client.read('/'+s.id+'/item/'+itemId);
  if(!unchanged())return;
  if(!restore&&previous&&previous.itemId!==itemId){
   // Backspace can leave the saved quantity in place until the next autosave.
   // Retire that editor before a timer or Save count can write the next item.
   clearTimeout(timer);
   if(s.editor?.itemId===previous.itemId){
    if(!await clearSavedQuantity())return;
   }else forgetMatching(s.id,previous);
   if(!unchanged())return;
   say('');
  }
  selected={...proof,stockFingerprint:restore?.stockFingerprint||proof.stockFingerprint};
  quantityInput.value=restore?.quantityText||'';
  searchInput.value='';
  searchResults.replaceChildren();
  const selectedPanel=body.querySelector('#st-selected-panel');
  selectedPanel.hidden=false;
  body.querySelector('#st-selected-name').textContent=proof.name;
  body.querySelector('#st-selected-code').textContent=barcodeLabel(proof);
  body.querySelector('#st-selected-stock').textContent=s.blind
   ? 'Enter the number of individual units physically here.'
   : `Saved stock: ${proof.stockQuantity} individual units. Enter what you physically counted.`;
  const counted=s.rows.find(row=>row.itemId===itemId);
  const notice=body.querySelector('#st-replacement');
  notice.hidden=!counted;
  notice.textContent=counted
   ? `Already counted: ${counted.quantity} ${counted.quantity===1?'unit':'units'}. Enter the full new total to replace that count.`
   : '';
  body.querySelector('#st-save-count span').textContent=counted?'Replace count & scan next':'Save count & scan next';
  if(restore&&restore.stockFingerprint!==proof.stockFingerprint)
   say('This item changed since that quantity was typed. Choose Count again and physically recount it before saving.',true);
  else say('Enter the physical quantity, then press Enter to save and scan the next item.');
  quantityInput.focus();
  quantityInput.select();
 }

 // A scanner can submit the next barcode while either lookup is still in flight.
 // Only a submitted query may select an item. Edits alone retire the old results.
 let activeSearch;
 function editSearch(){
  searchSeq++;
  if(activeSearch?.input===searchInput)activeSearch.again=false;
  searchResults.replaceChildren(el('p','Press Enter or choose Find item to search.','st-help'));
  if(!selected||quantityInput.value!=='')return;
  const {session:s,busy:saving,pending}=client.current();
  if(!s||s.editor||saving||pending)return;
  clearTimeout(timer);
  forgetMatching(s.id,editor());
  editorSaved=editorKey(null);
  hideSelection();
 }
 async function search(chosenId){
  if(!searchInput||needsQuantityAction())return;
  const n=seq,input=searchInput,s=client.current().session;
  if(!s)return;
  const task={input};
  activeSearch=task;
  try{
   do {
    const choice=chosenId;
    chosenId=null;
    task.again=false;
    task.version=++searchSeq;
    const query=input.value.trim();
    const version=task.version;
    const current=()=>fresh(n)&&input===searchInput&&version===searchSeq;
    if(selected&&client.current().session?.editor?.itemId===selected.itemId){
     // The previous quantity was erased. A failed search must not leave that
     // product active or let an old autosave reinstate its empty editor.
     if(needsQuantityAction()||!await clearSavedQuantity())return;
     hideSelection();
     if(!current())continue;
    }
    say('Scan a barcode or choose a matching item.');
    if(choice){
     await selectItem(choice,{lookupCurrent:current});
     continue;
    }
    searchResults.replaceChildren(el('p','Finding items…','st-help'));
    let found;
    try{found=await client.read('/'+s.id+'/items?q='+encodeURIComponent(query));}
    catch(error){
     if(!current())continue;
     searchResults.replaceChildren();
     throw error;
    }
    if(!current())continue;
    searchResults.replaceChildren();
    if(found.matchedItemId&&query){
     await selectItem(found.matchedItemId,{lookupCurrent:current});
     continue;
    }
    const rows=new Set(s.rows.map(row=>row.itemId));
    if(found.total>found.items.length)searchResults.append(el('p',
     `Showing ${found.items.length} of ${found.total} items. Type more of the name or scan a barcode.`,'st-help'));
    for(const item of found.items){
     const choose=btn(item.name,()=>run(()=>search(item.id)),{id:'st-find-'+item.id});
     choose.append(el('span',barcodeLabel(item),'st-help st-barcode'));
     if(rows.has(item.id))choose.append(el('span','Already counted','st-counted'));
     searchResults.append(choose);
    }
    if(!found.items.length)searchResults.append(el('p','No matching stocked item. Check the barcode or type part of its name.','st-help'));
   } while(task.again&&fresh(n)&&input===searchInput);
  }finally{if(activeSearch===task)activeSearch=null;}
 }

 function searchForm(entry){
  const find=field('Barcode or item name','st-search');
  searchInput=find.input;
  searchInput.maxLength=100;
  searchInput.placeholder='Scan a barcode, or type a name';
  const form=el('form',undefined,'st-find-form'),searchButton=btn('Find item',()=>{});
  searchButton.type='submit';
  form.append(find.wrap,searchButton);
  searchInput.addEventListener('input',editSearch);
  searchInput.addEventListener('keydown',event=>{
   if(event.key!=='Enter'||event.isComposing||activeSearch?.input!==event.target)return;
   event.preventDefault();
   activeSearch.again=activeSearch.version!==searchSeq;
  });
  form.addEventListener('submit',event=>{event.preventDefault();run(search);});
  searchResults=el('div',undefined,'st-find-results');
  searchResults.id='st-search-results';
  searchResults.setAttribute('aria-live','polite');
  entry.append(form,searchResults);
 }
 async function showCount({localEditor}={}){const s=client.current().session;if(!s)return list();if(s.status!=='counting')return continueCount(s);screen='count';review=null;recovery.replaceChildren();body.replaceChildren();selected=null;quantityInput=null;
  const toolbar=el('div',undefined,'st-count-toolbar');
  const progress=el('div',countedLabel(s.countedItems)+(s.blind?' · Saved quantities hidden':''),'st-progress');
  progress.id='st-progress';
  const actions=el('div',undefined,'st-actions');
  actions.append(btn('Review counts',()=>run(async()=>{await flush();await showReview();}),{id:'st-review',primary:true,picture:'check'}),btn('Your saved counts',()=>run(async()=>{await flush();await list();}),{id:'st-list'}));
  toolbar.append(progress,actions);
  body.append(toolbar);
  const layout=el('div',undefined,'st-layout'),entry=el('section',undefined,'st-panel'),counted=el('section',undefined,'st-panel');
  entry.append(el('h3','Scan or find the next item'));
  searchForm(entry);
  const panel=el('form',undefined,'st-editor');panel.id='st-selected-panel';panel.hidden=true;const name=el('p',undefined,'st-selected');name.id='st-selected-name';const code=el('p',undefined,'st-help');code.id='st-selected-code';const stock=el('p',undefined,'st-help');stock.id='st-selected-stock';const amount=field('How many individual units are here?','st-quantity');amount.wrap.classList.add('st-quantity');quantityInput=amount.input;quantityInput.inputMode='numeric';quantityInput.pattern='[0-9]+';quantityInput.maxLength=7;quantityInput.addEventListener('input',()=>{quantityVersion++;schedule();});const save=btn('Save count & scan next',()=>{},{id:'st-save-count',primary:true,picture:'check'});save.type='submit';const replacement=el('p',undefined,'st-replacement');
  replacement.id='st-replacement';
  replacement.setAttribute('role','status');
  const resetActions=el('div',undefined,'st-actions');
  resetActions.append(btn('Clear typed quantity',()=>run(async()=>{if(!await clearSavedQuantity())return;
   hideSelection();
   say('Typed quantity cleared. Scan or choose the next item.');
   searchInput.focus();}),{id:'st-clear-typed'}),btn('Count this item again',()=>run(async()=>{const id=selected.itemId;await selectItem(id,{recount:true});schedule();}),{id:'st-recount-selected'}));
  panel.append(name,code,stock,replacement,amount.wrap,save,resetActions);
  panel.addEventListener('submit',event=>{event.preventDefault();run(async()=>{clearTimeout(timer);const data=editor();if(!data||!/^\d{1,7}$/.test(data.quantityText)||Number(data.quantityText)>1000000)throw Error('Enter the whole number of individual units you counted, from 0 to 1,000,000.');remember();const n=seq,result=await client.mutate('count',{itemId:data.itemId,quantity:Number(data.quantityText),stockFingerprint:data.stockFingerprint});if(!fresh(n))return;forgetMatching(result.id,data);const newer=editor();if(editorKey(newer)!==editorKey(data)){editorSaved=editorKey(null);say('Count saved. The newer typed quantity still needs Save count.');schedule();return;}editorSaved=editorKey(null);await showCount();say(countedLabel(result.countedItems)+'. Scan the next item.');});});entry.append(panel);counted.append(el('h3','Counted in this session'));const rows=el('div',undefined,'st-list');rows.id='st-counted-list';
  for(const row of [...s.rows].reverse()){const card=el('article',undefined,'st-card');card.append(el('h4',row.itemName),el('p',barcodeLabel(row),'st-help st-barcode'),el('p',`${row.quantity} individual units counted`),btn('Count again',()=>run(()=>selectItem(row.itemId)),{id:'st-recount-'+row.itemId}));rows.append(card);}if(!s.rows.length)rows.append(el('p','Your saved counts will appear here.','st-help'));counted.append(rows);layout.append(entry,counted);body.append(layout);
  editorSaved=editorKey(s.editor);const restore=localEditor||s.editor;if(restore){await selectItem(restore.itemId,{restore});if(localEditor){editorSaved=editorKey(s.editor);say('Latest unsaved typing is restored for review. It still needs to save.',true);schedule();}}else{editorSaved=editorKey(null);await search();if(!selected)searchInput.focus();}applyBusy();
 }
 function updatePostButton(){const post=body.querySelector('#st-post'),confirmed=body.querySelector('#st-reviewed');if(post)post.disabled=busy||!review?.canPost||!confirmed?.checked||!owner();}
 async function unlockIn(panel,after){const form=el('form',undefined,'st-owner-form'),pin=field('Owner PIN','st-owner-pin',{type:'password'});pin.input.inputMode='numeric';pin.input.maxLength=12;const submit=btn('Approve as owner',()=>{},{id:'st-owner-approve',primary:true});submit.type='submit';form.append(el('strong','Owner approval'),el('p','Enter the owner PIN here. The signed-in employee stays the same.','st-help'),pin.wrap,submit);form.addEventListener('submit',event=>{event.preventDefault();run(async()=>{try{const n=seq;await scopedApi('/api/unlock',{pin:pin.input.value});pin.input.value='';await refreshContext();if(fresh(n))await after();}finally{pin.input.value='';}});});panel.append(form);}
 async function showReview(){const n=seq,s=client.current().session,data=await client.read('/'+s.id+'/review');if(!fresh(n))return;if(data.receipt)return completed({receipt:data.receipt,session:data.session});review=data;screen='review';selected=null;quantityInput=null;recovery.replaceChildren();body.replaceChildren(banner('Check your physical counts','Check any differences below. A sale or stock change after an item was counted must be resolved by physically counting that item again.'));
  const rows=el('div',undefined,'st-list');for(const row of data.rows||[]){const card=el('article',undefined,'st-card'+(row.conflict?' st-conflict':''));card.append(el('h4',row.itemName),el('p',barcodeLabel(row),'st-help st-barcode'),el('p',`Counted: ${row.quantity} · Saved now: ${row.currentQuantity??'Unavailable'} · Change: ${row.delta>0?'+':''}${row.delta??'Check item'}`));if(row.conflict)card.append(el('p',row.message||'Stock changed after this item was counted. Count it again before posting.','st-error'));card.append(btn('Count again',()=>run(async()=>{await showCount();await selectItem(row.itemId);}),{id:'st-review-recount-'+row.itemId}),btn('Remove from this count',()=>run(async()=>{if(!confirm('Remove this item from the unfinished count? Saved inventory stays in place.'))return;await client.mutate('remove',{itemId:row.itemId,confirmed:true});await showReview();}),{id:'st-remove-'+row.itemId}));rows.append(card);}body.append(rows);
  if(data.session.editor)body.append(el('p','A typed item quantity still needs Save count or Clear typed quantity. Return to counting before posting.','st-error'));
  body.append(el('p',`${data.rows?.length||0} products reviewed · ${data.rows?.filter(r=>!r.conflict&&r.delta!==0).length||0} quantities would change`,'st-review-total'));
  const approved=check('I checked these physical counts and want to update inventory.','st-reviewed');approved.input.addEventListener('change',updatePostButton);const actions=el('div',undefined,'st-actions');actions.append(btn('Back to counting',()=>run(showCount),{id:'st-back-counting'}),btn('Post stock counts',()=>run(async()=>{if(!approved.input.checked||!owner())throw Error('Check the counts and get owner approval before posting.');const result=await client.mutate('post',{confirmed:true});completed(result);document.dispatchEvent(new CustomEvent('shipsimple:shared-update',{detail:{domains:['register','stocktakes']}}));}),{id:'st-post',primary:true,picture:'check'}));body.append(approved.wrap,actions);
  if(!owner())await unlockIn(body,showReview);body.append(btn('Discard this unfinished count',()=>run(async()=>{if(!confirm('Discard this unfinished count? Inventory stays unchanged and the count is kept as history.'))return;await client.mutate('discard',{confirmed:true});await list();}),{id:'st-discard'}));say(data.canPost?'Check the counts, then post once.':'Recount changed items or finish the typed quantity before posting.');applyBusy();
 }
 function completed(result){screen='complete';selected=null;quantityInput=null;review=null;recovery.replaceChildren();const receipt=result.receipt;body.replaceChildren(banner('Stock count saved',`${receipt.lines.length} products checked. ${receipt.changedItems} stock quantities updated.`),el('p',`Saved by ${receipt.actor.name} · ${receipt.stationName} · ${new Date(receipt.createdAt).toLocaleString()}`,'st-help'),el('p','The original saved result is permanent. Checking it again will not adjust stock again.','st-help'),btn('Back to your counts',()=>run(list),{id:'st-done',primary:true}));say(result.recovered?'The original stock result was recovered. Stock was not updated twice.':'Inventory is updated across the shared store.');}
 async function ownerRecovery(){const entry=seq;remember();try{await flush();}catch{if(entry===seq)remember();}if(!fresh(entry))return;if(!owner()){screen='owner';body.replaceChildren(banner('Recover an unfinished count','An owner can hand a count to an active employee if the original employee is unavailable.'));await unlockIn(body,ownerRecovery);return;}const n=seq,data=await client.read('/recovery'),people=await scopedApi('/api/staff/admin',undefined,'GET');if(!fresh(n))return;screen='owner';selected=null;quantityInput=null;body.replaceChildren(banner('Owner: recover an unfinished count','Only the count name, employee and progress are shown here. Handing it over keeps the original counted-by history. The new employee must choose Continue this count.'));
  for(const row of data.sessions){const card=el('article',undefined,'st-card');card.append(el('h4',`${row.ownerName} · ${row.countedItems} products`),el('p',`${row.stationName} · ${new Date(row.updatedAt).toLocaleString()}`,'st-help'));if(row.pendingPost){card.append(el('p','An original posting needs to be checked before this count can move.','st-help'),btn('Check original stock result',()=>run(async()=>{await call('/resolve',{epoch:data.epoch,requestId:crypto.randomUUID(),sessionId:row.id,expectedRevision:row.revision,confirmed:true});await ownerRecovery();say('The original result was checked. No new stock adjustment was started.');}),{id:'st-resolve-'+row.id}));}else{const select=el('select'),label=el('label','Employee who will continue','st-field');select.id='st-target-'+row.id;select.append(new Option('Choose an employee',''));for(const person of people.people||people.staff?.people||[])if(person.active&&person.id!==row.ownerStaffId)select.append(new Option(person.name,person.id));label.append(select);const reason=field('Reason for handing over this count','st-reason-'+row.id);reason.input.maxLength=300;card.append(label,reason.wrap,btn('Hand over this count',()=>run(async()=>{if(!select.value||!reason.input.value.trim())throw Error('Choose the employee and enter a short reason.');await call('/handover',{epoch:data.epoch,requestId:crypto.randomUUID(),sessionId:row.id,expectedRevision:row.revision,targetStaffId:select.value,reason:reason.input.value.trim(),confirmed:true});await ownerRecovery();say('Count handed over. The selected employee can continue it after signing in.');}),{id:'st-handover-'+row.id}));}body.append(card);}const cleanup=await client.read('/cleanup');if(!fresh(n))return;const cleanCard=banner('Old discarded count notes','Only discarded temporary counts older than 7 days can be removed here. Unfinished counts and all saved inventory results stay in place. This does not verify an offsite backup.');if(cleanup.discarded.length){let cleanupPayload=null;const units=cleanup.discarded.reduce((sum,row)=>sum+row.countedItems,0),confirm=check(`Remove ${cleanup.discarded.length} old discarded count notes (${units} temporary product counts).`,'st-cleanup-reviewed'),button=btn('Remove reviewed temporary notes',()=>run(async()=>{if(!confirm.input.checked)throw Error('Review exactly which old discarded notes will be removed.');cleanupPayload??={epoch:cleanup.epoch,requestId:crypto.randomUUID(),expectedRevision:cleanup.expectedRevision,ids:cleanup.discarded.map(row=>row.sessionId),confirmed:true};await call('/cleanup',cleanupPayload);client.reset();await ownerRecovery();say('Reviewed discarded notes were removed. Unfinished counts and saved inventory results were kept.');}),{id:'st-cleanup',primary:true});button.disabled=true;confirm.input.addEventListener('change',()=>button.disabled=!confirm.input.checked||busy);cleanCard.append(confirm.wrap,button);}else cleanCard.append(el('p','No discarded temporary notes are old enough to remove.','st-help'));body.append(cleanCard);if(!data.sessions.length)body.append(el('p','There are no unfinished counts to recover.','st-help'));body.append(btn('Back to your counts',()=>run(list)));applyBusy();
 }
 async function open(){if(!allowed())return;if(dialog.open){title.focus();return;}remember();seq++;busy=false;ownerStaffId=current().id;ownerIdentity=key();client.reset();dialog.showModal();title.focus();say('Opening your saved counts…');await run(list);clearInterval(poll);poll=setInterval(()=>{if(dialog.open&&(!allowed()||ownerIdentity!==key()))wipe();},500);}
 document.addEventListener('shipsimple:before-employee-change',event=>{remember();event.detail?.waitUntil?.(flush());});
 for(const name of ['shipsimple:staff','shipsimple:state','shipsimple:staff-entry'])document.addEventListener(name,event=>{if(name==='shipsimple:staff-entry'&&event.detail?.locking===true)return;if(dialog.open&&(!allowed()||ownerIdentity!==key()))wipe();});
 dialog.addEventListener('cancel',event=>{event.preventDefault();if(!busy)run(close);});dialog.addEventListener('close',()=>{if(dialog.open)return;remember();seq++;busy=false;clearTimeout(timer);clearInterval(poll);selected=null;quantityInput=null;body.replaceChildren();recovery.replaceChildren();status.textContent='';client.reset();ownerStaffId=null;ownerIdentity=null;});
 document.addEventListener('shipsimple:shared-update',event=>{if(dialog.open&&(event.detail?.domains||[]).some(d=>['all','register','stocktakes'].includes(d))&&screen==='review')say('The shared store may have changed. Review again before posting; changed stock will require a recount.');});
 return {open,flush};
}
