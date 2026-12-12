import {icon} from './counter-icons.mjs';
import {privateViewIdentity,privateViewAllowed} from './private-view-scope.mjs';
import {createImportDraftSupport} from './import-drafts-ui.mjs';
import {IDENTIFIER_CSV_HEADERS,identifierCsvTemplate,identifierImportRows,parseIdentifierCsv} from './identifier-import-core.mjs';
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const labels={item_id:'Product',current_barcode:'Main barcode (optional check)',extra_barcode:'Extra barcode',type:'What does this code do?',units_per_scan:'Individual units in one case',supplier_name:'Supplier name',supplier_sku:'Supplier SKU / case reference'};
const csvLine=fields=>IDENTIFIER_CSV_HEADERS.map(key=>'"'+String(fields[key]??'').replaceAll('"','""')+'"').join(',');
export function createCatalogIdentifiersUI({api,getContext,onUpdated}={}){
 for(const name of ['retail-inventory-ui.css','catalog-identifiers-ui.css'])if(!document.querySelector('link[href$="'+name+'"]')){const css=node('link');css.rel='stylesheet';css.href=new URL('./'+name,import.meta.url).href;document.head.append(css);}
 const dialog=node('dialog',undefined,'ri-dialog identifiers-dialog');dialog.id='catalog-identifiers-dialog';dialog.setAttribute('aria-labelledby','identifiers-title');const head=node('header',undefined,'ri-head'),title=node('h2','Extra barcodes & supplier references');title.id='identifiers-title';const body=node('div',undefined,'ri-body'),foot=node('footer',undefined,'ri-foot'),status=node('p',undefined,'ri-status');status.setAttribute('role','status');status.hidden=true;foot.hidden=true;foot.append(status);title.prepend(icon('barcode',30));head.append(title,button('Close',closeSafely));dialog.append(head,body,foot);document.body.append(dialog);
 const suspended=new Map();let data=null,catalog=null,summary=null,busy=false,generation=0,openedIdentity=null,openedEmployee=null,manualItemId=null,saveRequest=null,staffAccess=null,runVersion=0;
 const privateState=()=>getContext()?.state?{...getContext().state,staff:staffAccess||getContext().state.staff}:null,person=()=>privateState()?.staff?.current,identity=()=>privateViewIdentity(privateState()),owner=()=>privateViewAllowed(privateState(),{owner:true,capability:'cost_view'}),current=()=>dialog.open&&owner()&&openedIdentity===identity();
 const captureScope=()=>({generation,key:openedIdentity,employee:openedEmployee}),scopeCurrent=scope=>!!scope&&current()&&scope.generation===generation&&scope.key===identity()&&scope.key===openedIdentity&&scope.employee===openedEmployee;
 const viewChanged=()=>Object.assign(Error('The employee or owner access changed. Reopen Extra barcodes with your own name to continue.'),{code:'IDENTIFIERS_VIEW_CHANGED',status:409});
 const drafts=createImportDraftSupport({api,kind:'identifier_import',identity,employee:()=>person()?.id,enabled:current,container:dialog,capture:()=>data,restore:async value=>{data=value;saveRequest=value?.pendingCommit||null;if(saveRequest&&await recoverOriginal())return;await preview();}});dialog.insertBefore(drafts.panel,body);
 function button(text,work,primary=false){const b=node('button',text,'ri-button ri-'+(primary?'primary':'secondary'));b.type='button';b.addEventListener('click',()=>{if(!busy&&b.isConnected)void run(work);});return b;}
 function message(text,error=false){for(const b of foot.querySelectorAll('button'))b.remove();foot.hidden=!text;status.textContent=text;status.hidden=!text;status.classList.toggle('ri-error',error);status.setAttribute('role',error?'alert':'status');}
 function field(key,value=''){const wrap=node('label',labels[key],'ri-field');let input;if(key==='type'){input=node('select');for(const[value,label]of [['unit','Adds one item'],['case','Adds a case of individual items'],['supplier','Supplier reference only — does not scan']])input.append(new Option(label,value));}else if(key==='item_id'){input=node('select');input.append(new Option('Choose a saved product',''));for(const item of catalog.items)input.append(new Option(item.name,item.id));}else{input=node('input');input.type='text';input.autocomplete='off';input.maxLength=key==='supplier_name'?100:80;if(key==='units_per_scan')input.inputMode='numeric';}input.value=value;input.dataset.identifierField=key;wrap.append(input);return {wrap,input};}
 async function run(work){if(!current()||busy)return;const scope=captureScope(),own=++runVersion;busy=true;dialog.setAttribute('aria-busy','true');try{await work();}catch(error){if(own===runVersion&&scopeCurrent(scope)){message(error.message||'Check the original saved codes before trying again.',true);if(data?.pendingCommit){const retry=button('Check original saved result',recoverOriginal);retry.id='identifiers-check-result';foot.append(retry);}}}finally{if(own===runVersion&&scopeCurrent(scope)){busy=false;dialog.removeAttribute('aria-busy');}}}
 async function call(path,payload,method='POST'){const scope=captureScope();if(!scopeCurrent(scope))throw viewChanged();let result;try{result=await api('/api/register/inventory/identifiers'+path,payload,method);}catch(error){if(!scopeCurrent(scope))throw viewChanged();throw error;}if(!scopeCurrent(scope))throw viewChanged();return result;}
 async function reload(){const seq=generation,result=await call('',undefined,'GET');if(!current()||seq!==generation)return false;catalog=result.catalog;summary=result;return true;}
 async function keepDraft(){
  if(!data)return;
  await drafts.saveNow(data);
 }
 async function closeSafely(){
  const scope=captureScope();
  await keepDraft();
  if(scopeCurrent(scope))dialog.close();
 }
 async function back(){
  const scope=captureScope();
  await keepDraft();
  if(!scopeCurrent(scope))return;
  // A fresh import must claim its own draft, even in the same window.
  drafts.hide();
  home();
  message('');
  await drafts.refresh();
  if(scopeCurrent(scope))body.querySelector('button')?.focus();
 }
 function home(){body.replaceChildren();data=null;saveRequest=null;body.append(node('p','A product can have more than one barcode. Every approved code keeps the same product, price and tax. Supplier references are for looking up orders; they do not scan.','ri-note'));const actions=node('div',undefined,'ri-actions');actions.append(button('Add an extra barcode',()=>editNew(manualItemId),true),button('Download extra-code template',downloadTemplate));const upload=node('input');upload.type='file';upload.accept='.csv,text/csv';upload.id='identifiers-file';const label=node('label','Import extra codes from a file','ri-field');label.append(upload);upload.addEventListener('change',()=>void run(async()=>{const scope=captureScope(),file=upload.files[0];if(!file)return;upload.value='';message('');if(file.size>384*1024)throw Error('Choose a CSV file up to 384 KB.');const csv=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());if(!scopeCurrent(scope))return;parseIdentifierCsv(csv);drafts.hide();data={version:1,csv,fileName:file.name,edits:[],removedLines:[]};await preview();}));body.append(actions,label);if(manualItemId)showExisting(manualItemId);}
 function showExisting(itemId){const item=catalog.items.find(item=>item.id===itemId);if(!item)return;const box=node('section',undefined,'ri-optional');box.append(node('h3','Codes for '+item.name),node('p',item.barcode?'Main barcode: '+item.barcode:'No main barcode.','ri-small'));for(const row of summary.aliases.filter(row=>row.itemId===itemId)){const line=node('div',undefined,'ri-actions');line.append(node('span',row.code+' · '+(row.unitsPerScan===1?'1 item':row.unitsPerScan+' individual units')+(row.active?'':' · stopped')));if(row.active)line.append(button('Stop this code',()=>{const consent=node('section',undefined,'ri-import-confirm');consent.append(node('p','Stop '+row.code+'? It will no longer add this product. Its original product and quantity stay reserved.'),button('Keep code',home),button('Stop code',async()=>{const request={requestId:crypto.randomUUID(),expectedIdentifierFingerprint:summary.fingerprint,confirmed:true,operations:[{kind:'disable',aliasId:row.aliasId,itemId}]};await call('',request);if(!current())return;await reload();home();message('Code stopped. Its original history is kept.');onUpdated?.();},true));body.replaceChildren(consent);}));box.append(line);}for(const ref of summary.supplierReferences?.[itemId]||[]){const line=node('div',undefined,'ri-actions');line.append(node('span',ref.supplierName+' · '+ref.sku+' · reference only'),button('Remove reference',()=>{const confirmation=node('section',undefined,'ri-import-confirm');confirmation.append(node('p','Remove this supplier reference from the current item? Its original approval stays in history.'),button('Keep reference',home),button('Remove reference',async()=>{const references=(summary.supplierReferences[itemId]||[]).filter(row=>row.supplierName!==ref.supplierName||row.sku!==ref.sku);await call('',{requestId:crypto.randomUUID(),expectedIdentifierFingerprint:summary.fingerprint,confirmed:true,operations:[{kind:'suppliers',itemId,references}]});if(!current())return;await reload();home();message('Supplier reference removed. Earlier approvals are kept.');onUpdated?.();},true));body.replaceChildren(confirmation);}));box.append(line);}body.append(box);}
 function editNew(itemId){
  drafts.hide();
  const fresh={version:1,csv:identifierCsvTemplate()+csvLine({item_id:itemId||'',type:'unit',units_per_scan:'1'})+'\r\n',fileName:'Extra product codes.csv',edits:[],removedLines:[]};
  // An untouched manual entry should not become a blank private import.
  data=null;
  editRow(identifierImportRows(fresh)[0],fresh);
 }
 function editRow(row,fresh=null){
  if(data?.pendingCommit){
   message('Check the original saved result before editing this file. Your entries are kept.');
   const checkOriginal=button('Check original saved result',recoverOriginal);
   checkOriginal.id='identifiers-check-result';
   foot.append(checkOriginal);
   return;
  }
  const scope=captureScope();
  let editorData=data;
  message('');
  body.replaceChildren();
  const form=node('form',undefined,'ri-editor'),grid=node('div',undefined,'ri-editor-grid'),fields={};
  body.append(node('h3',fresh?'Add a product code':'Edit row '+row.line));
  for(const key of IDENTIFIER_CSV_HEADERS){
   const f=field(key,row.fields[key]);
   fields[key]=f;
   grid.append(f.wrap);
  }
  function sync(){
   const type=fields.type.input.value;
   fields.units_per_scan.wrap.hidden=type!=='case';
   fields.extra_barcode.wrap.hidden=type==='supplier';
   fields.supplier_name.wrap.hidden=fields.supplier_sku.wrap.hidden=type!=='supplier';
  }
  function update(){
   if(!scopeCurrent(scope)||data!==editorData||!form.isConnected)return;
   if(!data&&fresh)data=editorData=fresh;
   if(data.pendingCommit){
    message('Check the original save result before changing this draft.',true);
    return;
   }
   const values=Object.fromEntries(Object.entries(fields).map(([key,f])=>[key,f.input.value]));
   if(values.type==='unit')values.units_per_scan='1';
   if(values.type==='supplier'){
    values.extra_barcode='';
    values.units_per_scan='';
   }else{
    values.supplier_name='';
    values.supplier_sku='';
   }
   data.edits=data.edits.filter(edit=>edit.line!==row.line);
   data.edits.push({line:row.line,fields:values});
   sync();
   drafts.schedule();
  }
  sync();
  grid.addEventListener('input',update);
  grid.addEventListener('change',update);
  const review=node('button','Review codes','ri-button ri-primary');
  review.type='submit';
  form.addEventListener('submit',event=>{
   event.preventDefault();
   if(!form.isConnected||!scopeCurrent(scope)||data!==editorData)return;
   void run(async()=>{
    update();
    message('');
    await preview(row.line);
   });
  });
  form.append(grid,review,button('Back',back));
  body.append(form);
  const start=!fields.item_id.input.value?'item_id':fields.type.input.value==='supplier'?'supplier_name':'extra_barcode';
  fields[start].input.focus();
 }
 async function preview(focusLine){
  if(!data)return home();
  const scope=captureScope(),source=data;
  await drafts.saveNow(source);
  if(!scopeCurrent(scope)||source!==data)return;
  const draft=drafts.current().draft;
  if(!draft)throw Error('Sign in with your employee PIN before saving this unfinished file.');
  const snapshot=JSON.stringify(source);
  const review=await call('/import/preview',{draftId:draft.id});
  if(!scopeCurrent(scope)||source!==data)return;
  if(JSON.stringify(data)!==snapshot){
   message('You changed the codes while the review was loading. Review codes again to check your latest entries.');
   return;
  }
  renderReview(review,focusLine);
 }
 function renderReview(review,focusLine){
  body.replaceChildren();
  const heading=node('h3','Check these extra codes');
  body.append(heading,node('p','One scan adds the individual units shown below. Item prices, tax and stock counts do not change until an actual sale.','ri-note'));
  const list=node('div',undefined,'ri-list');
  let focus=heading;
  for(const row of review.rows){
   const card=node('article',undefined,'ri-item identifiers-import-row'),copy=node('div',undefined,'ri-item-copy');
   const title=node('h3',row.itemName||row.fields.extra_barcode||'Choose a product');
   title.id='identifiers-line-'+row.line;
   if(row.line===focusLine)focus=title;
   const units=row.fields.type==='case'?row.fields.units_per_scan:'1';
   const detail=row.fields.type==='supplier'
    ? row.fields.supplier_name+' · '+row.fields.supplier_sku+' · reference only'
    : row.fields.extra_barcode+' → '+units+(units==='1'?' individual item':' individual items');
   copy.append(node('small','Row '+row.line+(row.removed?' · Removed from this import':'')),title,node('p',detail));
   if(row.error)copy.append(node('p',row.error,'ri-error'));
   card.append(copy);
   if(!data.pendingCommit){
    const edit=button('Edit',()=>editRow(row));
    const toggle=button(row.removed?'Keep row':'Remove',async()=>{
     check.checked=false;
     save.disabled=true;
     message('');
     data.removedLines=row.removed?data.removedLines.filter(line=>line!==row.line):[...data.removedLines,row.line];
     drafts.schedule();
     await preview(row.line);
    });
    for(const action of [edit,toggle])action.setAttribute('aria-describedby',title.id);
    card.append(edit,toggle);
   }
   list.append(card);
  }
  body.append(list);
  focus.tabIndex=-1;
  focus.focus();
  for(const error of review.errors.filter(row=>row.line===null))body.append(node('p',error.message,'ri-error'));const consent=node('label',undefined,'ri-check'),check=node('input');check.type='checkbox';check.id='identifiers-reviewed';consent.append(check,node('span',review.caseRows?'I checked every product and the number of individual items in each case.':'I checked the products and codes above.'));const save=button('Save approved codes',async()=>{const scope=captureScope();if(!check.checked)throw Error('Check the products and individual-unit quantities first.');if(!review.canSave)throw Error('Edit or remove the rows needing attention first.');saveRequest=data.pendingCommit||{requestId:crypto.randomUUID(),contentFingerprint:review.contentFingerprint};data.pendingCommit=saveRequest;await drafts.saveNow(data);if(!scopeCurrent(scope))return;const draft=drafts.current().draft;let result;try{result=await call('/import/commit',{draftId:draft.id,...saveRequest,expectedIdentifierFingerprint:review.expectedIdentifierFingerprint,confirmed:true,caseQuantitiesConfirmed:true});}catch(error){if(scopeCurrent(scope)&&data&&error.status>=400&&error.status<500&&error.code!=='REGISTER_REQUEST_CONFLICT'){delete data.pendingCommit;saveRequest=null;drafts.schedule();const latest=button('Review latest codes',preview,true);latest.id='identifiers-refresh-review';body.append(latest);}throw error;}if(!scopeCurrent(scope))return;const closure=await drafts.complete(result.receipt.id);if(!scopeCurrent(scope))return;if(closure?.completed!==true){message('Your file is kept. Draft completion could not be confirmed. Check its saved result.');save.disabled=true;const checkOriginal=button('Check original saved result',recoverOriginal);checkOriginal.id='identifiers-check-result';foot.append(checkOriginal);return;}if(result.receipt.source?.draftId!==closure.draftId)throw Error('This saved completion differs from the original code draft. Keep the file for owner review.');data=null;saveRequest=null;await reload();if(!scopeCurrent(scope)||data!==null)return;home();message('Extra codes saved. Every register will use the same approved products and quantities.');onUpdated?.();await drafts.refresh();},true);save.id='identifiers-save';save.disabled=!review.canSave;body.append(consent,save,button('Back to codes',back));if(data.pendingCommit)body.append(button('Check original saved result',recoverOriginal));}
 async function recoverOriginal(){if(!data?.pendingCommit)return false;const scope=captureScope(),originalData=data,originalDraftId=drafts.current().draft?.id;try{const result=await call('/receipts/'+originalData.pendingCommit.requestId,undefined,'GET'),receipt=result.receipt;if(!scopeCurrent(scope)||data!==originalData)return true;if(receipt.source?.reviewFingerprint!==originalData.pendingCommit.contentFingerprint||originalDraftId&&receipt.source?.draftId!==originalDraftId)throw Error('This original result differs from the draft. Keep it and ask the owner to review it.');const closure=await drafts.complete(receipt.id);if(!scopeCurrent(scope)||data!==originalData)return true;if(closure?.completed!==true){message('Your file is kept. Draft completion could not be confirmed. Check its saved result.');const checkOriginal=button('Check original saved result',recoverOriginal);checkOriginal.id='identifiers-check-result';foot.append(checkOriginal);return true;}if(receipt.source?.draftId!==closure.draftId)throw Error('This saved completion differs from the original code draft. Keep the file for owner review.');data=null;saveRequest=null;await reload();if(!scopeCurrent(scope)||data!==null)return true;home();message('The original extra-code import was already saved. Nothing was added twice.');onUpdated?.();return true;}catch(error){if(!scopeCurrent(scope)||data!==originalData)return true;if(error.status!==404)throw error;message('No saved approval was found. Review these exact rows before retrying.');return false;}}
 async function downloadTemplate(){const a=node('a');a.href='/api/register/inventory/identifiers/template';a.download='ToughShip-extra-barcodes-template.csv';a.click();}
 function hide(){const unsaved=drafts.unacknowledged(),originalEmployee=openedEmployee,originalKey=openedIdentity;if(unsaved&&originalEmployee&&originalKey){suspended.set(originalKey,{employeeId:originalEmployee,data:structuredClone(unsaved)});if(suspended.size>16)suspended.delete(suspended.keys().next().value);}generation++;runVersion++;busy=false;dialog.removeAttribute('aria-busy');data=null;saveRequest=null;openedIdentity=null;openedEmployee=null;drafts.hide();body.replaceChildren();status.textContent='';status.hidden=true;foot.hidden=true;if(dialog.open)dialog.close();}
 dialog.addEventListener('cancel',event=>{event.preventDefault();if(!busy)void run(closeSafely);});dialog.addEventListener('close',()=>{if(!dialog.open)hide();});
 document.addEventListener('shipsimple:staff',event=>{staffAccess=event.detail||null;if(dialog.open&&!current())hide();});
 for(const name of ['shipsimple:state','shipsimple:manager','shipsimple:owner-activity','shipsimple:owner-lock','shipsimple:staff-entry'])document.addEventListener(name,event=>{if(name==='shipsimple:state'||name==='shipsimple:manager')staffAccess=null;if(dialog.open&&(!current()||name==='shipsimple:staff-entry'&&(event.detail?.required===true||event.detail?.locking===true)))hide();});
 return {async open({itemId=null}={}){if(!owner())throw Error('Unlock Store settings before changing extra product codes.');generation++;openedIdentity=identity();openedEmployee=person()?.id??null;manualItemId=itemId;const scope=captureScope();dialog.showModal();try{if(await reload()){if(!scopeCurrent(scope))return;home();await drafts.refresh();if(!scopeCurrent(scope))return;for(const [key,local]of suspended){if(local.employeeId!==openedEmployee)continue;const resume=button('Continue typing from this window',async()=>{const scope=captureScope();await drafts.saveNow(structuredClone(local.data));if(!scopeCurrent(scope))return;suspended.delete(key);data=structuredClone(local.data);saveRequest=data.pendingCommit||null;if(saveRequest&&await recoverOriginal())return;if(scopeCurrent(scope))await preview();},true);body.prepend(resume);}}}catch(error){if(scopeCurrent(scope))message(error.message||'Extra codes could not be opened. Keep your saved draft and try again.',true);}},hide};
}
