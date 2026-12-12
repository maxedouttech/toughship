import {saveCsv} from './local-file-download.mjs';
import {volatileImportEntries,rememberVolatileImport,removeVolatileImport} from './import-draft-core.mjs';
import {createImportDraftSupport} from './import-drafts-ui.mjs';
const el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(css)n.className=css;return n;};
const amount=value=>new Intl.NumberFormat('en-US').format(value);
export function initCustomerImport({api,getContext}={}){
  const css=el('link');css.rel='stylesheet';css.href=new URL('./customer-import-ui.css',import.meta.url).href;document.head.append(css);
  const dialog=el('dialog',undefined,'ci-dialog');dialog.id='customer-import-dialog';dialog.setAttribute('aria-labelledby','ci-title');const head=el('header',undefined,'ci-heading'),title=el('h2','Import or export customer contacts');title.id='ci-title';title.tabIndex=-1;const close=el('button','Close','secondary-button');close.id='ci-close';close.type='button';head.append(title,close);const notice=el('p',undefined,'ci-notice');notice.id='ci-notice';notice.setAttribute('role','status');notice.hidden=true;const error=el('p',undefined,'field-error');error.id='ci-error';error.setAttribute('role','alert');error.hidden=true;const body=el('div');body.id='ci-body';dialog.append(head,notice,error,body);document.body.append(dialog);
  let epoch=0,busy=false,activeRun,timer,access=null,csvBase64='',plan=null,fileInput,targetInput,result,saveButton,pendingPayload=null,draftEmployee=null,draftIdentity=null,fileName='',csvTarget=null,draftPending=null,targetDescription=null,targetDescriptions={};
  // Unacknowledged typing may stay in this window for its original employee; durable copies use protected storage.
  const suspendedImports=new Map(),employee=()=>((access||getContext()?.state?.staff)?.current?.id);
  const local=()=>!!getContext()?.state;
  const owner=()=>{const state=getContext()?.state,manager=state?.manager;return !!manager?.unlocked&&(!Number.isFinite(manager.expiresAt)||manager.expiresAt>Date.now())&&(access?.ownerUnlocked??state?.staff?.ownerUnlocked)!==false;};
  const identity=()=>{const who=(access||getContext()?.state?.staff)?.current;return JSON.stringify([who?.id,who?.signedInAt,who?.signInKey]);};
  const current=sequence=>dialog.open&&sequence===epoch&&owner()&&(!draftIdentity||draftIdentity===identity());
  const drafts=createImportDraftSupport({api,kind:'customer_import',identity,employee,enabled:()=>dialog.open&&owner()&&/^[0-9a-f-]{36}$/i.test(employee()||''),container:dialog,capture:()=>csvBase64?{version:1,target:csvTarget||targetInput?.value||'accounts',csvBase64,...(fileName?{fileName}:{}),...(draftPending?{pendingCommit:draftPending}:{})}:null,restore:restoreDraft});
  async function restoreDraft(data){
    if(!data)return;
    const sequence=++epoch;
    clearSource();
    clearError();
    textNotice('Opening your saved file…');
    targetInput.value=data.target;
    if(targetDescription)targetDescription.textContent=targetDescriptions[data.target]||'';
    csvBase64=data.csvBase64;csvTarget=data.target;fileName=data.fileName||'';
    draftPending=data.pendingCommit||null;draftEmployee=employee();draftIdentity=identity();
    updateFileLabel();
    syncReviewControls();
    try{
      if(draftPending){await recover(sequence);return;}
      await previewCurrent(sequence);
      if(current(sequence)){textNotice('Your file is back. Check every person and permission again before saving.');drafts.schedule();}
    }catch(value){
      if(current(sequence))showError(value);
      throw value;
    }finally{
      if(current(sequence))syncReviewControls();
    }
  }
  dialog.insertBefore(drafts.panel,notice);
  function updateFileLabel(){const line=body.querySelector('#ci-file-status');if(line){line.textContent=csvBase64?'Using file: '+(fileName||'Your saved contact file'):'';line.hidden=!csvBase64;}}
  function clearReview(){
    plan=null;saveButton=null;
    result?.replaceChildren();
  }
  function clearSource({keepPicker=false}={}){
    clearReview();
    clearPending();
    csvBase64='';fileName='';csvTarget=null;
    if(fileInput&&!keepPicker)fileInput.value='';
    updateFileLabel();
    textNotice('');
  }
  function focusResult(box){
    const heading=box.querySelector('h3');
    heading.tabIndex=-1;heading.focus({preventScroll:true});
    box.scrollIntoView({block:'start'});
  }
  function textNotice(text){notice.textContent=text||'';notice.hidden=!text;}
  const staleReview=value=>['CUSTOMER_IMPORT_CHANGED','CUSTOMER_IMPORT_EXPIRED'].includes(value?.code);
  function showError(value){
    if(!dialog.open||!owner())return;
    error.textContent=value?.message||String(value);error.hidden=false;
    if(draftPending){
      const check=button('Check saved result',recover,'primary-button');
      check.id='ci-check-result';error.append(check);
    }else if(staleReview(value)&&csvBase64){
      if(plan)plan.canSave=false;
      for(const input of result.querySelectorAll('.ci-review'))input.checked=false;
      const review=button('Review latest contact details',previewCurrent,'primary-button');
      review.id='ci-refresh-review';error.append(review);
    }
    error.tabIndex=-1;error.focus();
  }
  function clearError(){error.textContent='';error.hidden=true;}
  function rememberUnacknowledged(){const latest=drafts.unacknowledged();if(draftEmployee&&latest)rememberVolatileImport(suspendedImports,draftEmployee,latest);}
  function clearPrivate(){
    rememberUnacknowledged();epoch++;activeRun=null;busy=false;dialog.setAttribute('aria-busy','false');
    clearSource();draftIdentity=null;draftEmployee=null;body.replaceChildren();clearError();
    fileInput=targetInput=result=null;drafts.panel.inert=false;close.disabled=false;
  }
  function expire(){if(owner()&&(!draftIdentity||draftIdentity===identity()))return;clearTimeout(timer);const file=fileInput?.files?.[0],latest=drafts.unacknowledged();if(draftEmployee&&latest)rememberVolatileImport(suspendedImports,draftEmployee,latest);else if(draftEmployee&&(csvBase64||file)&&!/^[0-9a-f-]{36}$/i.test(draftEmployee))suspendedImports.set(draftEmployee,{csvBase64,file,target:targetInput?.value});clearPrivate();drafts.hide();textNotice('Customer details are hidden. Your last saved import is kept privately for your next sign-in. Sign back in with your name and unlock Store setup to resume.');}
  function arm(){clearTimeout(timer);const expiresAt=getContext()?.state?.manager?.expiresAt;if(Number.isFinite(expiresAt)&&expiresAt>Date.now())timer=setTimeout(expire,Math.min(expiresAt-Date.now()+5,2147483647));}
  async function call(path,payload,method='POST'){if(!local())throw Error('Open the installed Windows app for local customer imports.');if(!owner())throw Error('Unlock owner access in Store setup first.');return api('/api/customer-import'+path,payload,method);}
  async function run(work){
    if(busy||!owner())return;
    const sequence=epoch,token={};activeRun=token;
    busy=true;clearError();dialog.setAttribute('aria-busy','true');
    syncReviewControls();
    try{await work(sequence);}
    catch(value){if(current(sequence))showError(value);}
    finally{
      if(activeRun===token){
        activeRun=null;busy=false;dialog.setAttribute('aria-busy','false');
        if(dialog.open&&owner())syncReviewControls();
      }
    }
  }
  function button(text,work,css='secondary-button'){const n=el('button',text,css);n.type='button';n.addEventListener('click',()=>run(work));return n;}
  function panel(heading,copy){const n=el('section',undefined,'ci-panel');n.append(el('h3',heading));if(copy)n.append(el('p',copy,'ci-copy'));return n;}
  function download(file){
    if(!owner()||!dialog.open)return;
    saveCsv(file.filename,file.csvText);
  }
  function pending(){return draftPending||pendingPayload;}
  function clearPending(){pendingPayload=null;draftPending=null;}
  function showReceipt(receipt,recovered=false){
    if(!owner())return;
    drafts.complete(receipt.requestId).catch(()=>{});
    for(const remembered of volatileImportEntries(suspendedImports,employee())){
      if(remembered.data.csvBase64===csvBase64&&remembered.data.target===(csvTarget||targetInput?.value)){
        removeVolatileImport(suspendedImports,employee(),remembered.id);
      }
    }
    body.querySelector('#ci-resume-import')?.remove();
    // The initial saved count may predate the import, including a recovered one.
    const selected=targetInput.selectedOptions[0];
    if(selected)selected.textContent=selected.textContent.split(' · ')[0];
    clearSource();
    const box=panel(recovered?'Saved import found':'Contacts saved','No invoices, payments, postage or historical balances were imported.');
    box.id='ci-saved';
    const labels={added:'added',updated:'updated',stopped:'stopped for future use',unchanged:'same contact details',skipped:'skipped'};
    for(const [key,label] of Object.entries(labels))box.append(el('p',amount(receipt.counts[key])+' '+label));
    box.append(el('p','Saved by '+receipt.staff+' · '+new Date(receipt.at).toLocaleString(),'ci-copy'));
    result.append(box);focusResult(box);
    textNotice(recovered?'The original saved result was recovered. Nothing was imported twice.':'Import finished. Existing shipment and invoice history remains.');
  }
  async function recover(sequence,{deferPreview=false}={}){
    const saved=pending();if(!saved)return false;
    let found;
    try{
      found=await call('/receipts/'+encodeURIComponent(saved.requestId)+'?target='+saved.target,undefined,'GET');
    }catch(value){
      if(!current(sequence))return true;
      if(value.status===404||value.code==='CUSTOMER_IMPORT_RECEIPT_NOT_FOUND'){
        clearPending();drafts.schedule();
        // A rejected stale review has one explicit refresh button. Do not fetch
        // an automatic replacement only to disable it with the original error.
        if(deferPreview){textNotice('');return false;}
        if(csvBase64)await previewCurrent(sequence);
        if(current(sequence))textNotice('The original request has no saved import result. Review this fresh preview before saving.');
        return false;
      }
      textNotice('The earlier import needs a saved-result check. Check the connection and choose Check saved result.');
      throw value;
    }
    if(!current(sequence))return true;
    if(saved.contentFingerprint&&found.receipt.contentFingerprint!==saved.contentFingerprint)throw Error('The saved result differs from this file. Keep this draft and ask the owner to review it.');
    clearPending();showReceipt(found.receipt,true);return true;
  }
  function syncReviewControls(){
    const locked=busy||!!draftPending;
    drafts.panel.inert=locked;
    for(const control of body.querySelectorAll('button,input,select'))control.disabled=locked;
    for(const input of result?.querySelectorAll('.ci-review')||[])input.disabled=locked||!plan?.canSave;
    updateSave();
  }
  function updateSave(){
    if(!saveButton)return;
    const checked=result.querySelectorAll('.ci-review:checked').length;
    saveButton.disabled=busy||!!draftPending||!owner()||!plan?.canSave||checked===0;
    saveButton.textContent=draftPending?'Saved result needs checking':checked?'Save '+amount(checked)+' reviewed row'+(checked===1?'':'s'):'Check rows before saving';
    result.querySelector('#ci-review-count').textContent=amount(checked)+' of '+amount(plan.rows.length)+' reviewed';
  }
  function displayAddress(value){if(typeof value==='string')return value;return value?[...(value.streetLines||[]),[value.city,value.state,value.postalCode].filter(Boolean).join(' '),value.countryCode,value.residential?'Home':'Business'].filter(Boolean).join(' · '):'';}
  function contactLines(value){if(!value)return 'New contact';return [value.name,value.company,value.phone,value.email,displayAddress(value.address)].filter(Boolean).join('\n');}
  async function previewCurrent(sequence){
    if(!csvBase64)throw Error('Choose your filled-in CSV file first.');
    if(draftPending)return recover(sequence);
    clearReview();
    const selectedTarget=targetInput.value,file=csvBase64;
    const value=await call('/preview',{target:selectedTarget,csvBase64:file});
    if(current(sequence)&&selectedTarget===targetInput.value&&csvBase64===file)renderPreview(value);
  }
  function renderPreview(value){
    result.replaceChildren();plan=value;const box=panel('Review before saving','Check each contact and their permission before selecting a row. Only selected rows will be saved.');box.id='ci-preview';
    const context=el('div',undefined,'ci-review-context'),count=el('span');
    count.id='ci-review-count';count.setAttribute('role','status');
    context.append(el('strong',fileName||'Saved contact file'),count);box.append(context);
    for(const issue of value.errors||[])box.append(el('p','Row '+issue.line+': '+issue.message,'field-error'));
    if(value.alreadyImportedRows?.length)box.append(el('p',amount(value.alreadyImportedRows.length)+' rows from this exact file were imported before. They will not be applied again. Export current contacts to make further changes.','ci-copy'));
    const names={add:'Add a new contact',update:'Update the matched local contact',stop:'Stop permission for future use and keep history',unchanged:'Keep these details and record reviewed permission'};
    for(const row of value.rows){
      const card=el('article',undefined,'ci-row'),label=el('label',undefined,'ci-review-label'),check=el('input');
      check.type='checkbox';check.className='ci-review';check.dataset.line=String(row.line);check.disabled=!value.canSave;
      label.append(check,el('strong','Row '+row.line+' · '+row.after.name));
      const details=el('div',undefined,'ci-review-details');
      details.id='ci-detail-'+row.line;
      check.setAttribute('aria-describedby',details.id);
      details.append(el('p',names[row.action],'ci-action'),el('p',row.consent==='stop'?'Stop future use':'Save with customer permission','ci-permission'));
      if(row.permissionBefore==='stop'&&row.consent==='yes')details.append(el('p','Currently stopped. Saving this reviewed row will allow future use again.','ci-permission'));
      else if(row.before&&row.permissionBefore==='not_recorded')details.append(el('p','No current permission is recorded. Confirm it before saving this row.','ci-copy'));
      const compare=el('div',undefined,'ci-compare');
      for(const [heading,contact] of [['Current saved details',row.before],['After this import',row.after]]){
        const side=el('div');side.append(el('h4',heading),el('p',contactLines(contact),'ci-contact'));compare.append(side);
      }
      card.append(label,details,compare);
      check.addEventListener('change',updateSave);box.append(card);
    }
    saveButton=button('Check rows before saving',async sequence=>{
      if(draftPending){await recover(sequence);return;}
      const reviewedRows=[...result.querySelectorAll('.ci-review:checked')].map(input=>Number(input.dataset.line));const base={target:plan.target,requestId:crypto.randomUUID(),previewId:plan.previewId,contentFingerprint:plan.contentFingerprint,planFingerprint:plan.planFingerprint,baseFingerprint:plan.baseFingerprint,reviewedRows,confirmed:true};
      const text=JSON.stringify({planFingerprint:plan.planFingerprint,reviewedRows:[...reviewedRows].sort((a,b)=>a-b)}),hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));if(!current(sequence))return;base.selectionFingerprint=[...new Uint8Array(hash)].map(byte=>byte.toString(16).padStart(2,'0')).join('');pendingPayload=base;draftPending={requestId:base.requestId,target:base.target,contentFingerprint:base.contentFingerprint};await drafts.saveNow({version:1,target:base.target,csvBase64,...(fileName?{fileName}:{}),pendingCommit:draftPending});if(!current(sequence))return;
      try{
        const response=await call('/commit',base);
        if(!current(sequence))return;
        clearPending();showReceipt(response.receipt,response.recovered);
      }catch(value){
        if(!current(sequence))return;
        const found=await recover(sequence,{deferPreview:staleReview(value)});
        if(!found)throw value;
      }
    },'primary-button');saveButton.id='ci-commit';box.append(saveButton);result.append(box);updateSave();focusResult(box);
  }
  function render(state){
    draftEmployee=employee();draftIdentity=identity();
    const info=panel('1. Download a template','Choose the list you want to bring in. Customer accounts and shipping recipients are saved separately.');info.classList.add('ci-import-step');const label=el('label','Where should these contacts be saved?');targetInput=el('select');targetInput.id='ci-target';for(const target of state.targets)targetInput.append(new Option(target.name+' · '+target.count+' saved',target.id));label.append(targetInput);const description=el('p',state.targets[0].description,'ci-copy');targetDescription=description;targetDescriptions=Object.fromEntries(state.targets.map(target=>[target.id,target.description]));info.append(label,description,el('p','Contact details only. Existing invoices and payment history stay unchanged.','ci-copy'));const actions=el('div',undefined,'ci-actions');actions.append(button('Download empty template',async sequence=>{const file=await call('/template?target='+targetInput.value,undefined,'GET');if(current(sequence))download(file);}),button('Export current contacts',async sequence=>{const file=await call('/export?target='+targetInput.value,undefined,'GET');if(current(sequence))download(file);}));info.append(actions);body.append(info);
    const fill=panel('2. Fill it in','Open the downloaded file in Excel or another spreadsheet program. Keep the column headings, then add the contact details.');fill.classList.add('ci-import-step');fill.append(el('p','In the consent column, enter yes if the customer agreed to be saved, or stop if permission has ended. You will review every person before saving.','ci-copy'));const details=el('details',undefined,'ci-import-details');details.append(el('summary','More details: file format & matching'));for(const text of ['Save as CSV UTF-8. Use up to 500 rows and a file no larger than 128 KiB. Keep street, city, state, postal code and country in their own columns.','For a new person, leave ID blank. To update an existing person, export current contacts first and keep that person’s ID.','Unknown IDs and unclear email or phone matches are rejected. A name or address alone never merges people.','This tool imports contact details only. It does not create invoices, payments, shipping labels or payment history.'])details.append(el('p',text,'ci-copy'));fill.append(details);body.append(fill);
    const upload=panel('3. Upload and review','Choose your filled-in file. Nothing is saved until you review the changes, check the rows you want and choose Save.');upload.classList.add('ci-import-step');fileInput=el('input');fileInput.type='file';fileInput.accept='.csv,text/csv';fileInput.id='ci-file';fileInput.setAttribute('aria-label','Choose a contacts CSV file');const preview=button('Preview contact changes',previewCurrent,'primary-button');preview.id='ci-preview-file';const fileStatus=el('p',undefined,'ci-copy');fileStatus.id='ci-file-status';fileStatus.hidden=true;upload.append(fileInput,fileStatus,preview);body.append(upload);result=el('section');result.id='ci-result';body.append(result);
    const reports=panel('Export account balances','Download a report of saved account balances for your records. This report cannot be uploaded as payment history.');reports.append(button('Export account balances',async sequence=>{const file=await call('/account-report',undefined,'GET');if(current(sequence))download(file);}));body.append(reports);
    targetInput.addEventListener('change',()=>{if(draftPending){targetInput.value=draftPending.target;showError(Error('Check the original saved import before changing this file.'));return;}rememberUnacknowledged();epoch++;arm();clearSource();description.textContent=state.targets.find(target=>target.id===targetInput.value).description;clearError();textNotice('The list changed. Choose the matching template and file.');});
    fileInput.addEventListener('change',async()=>{if(draftPending){fileInput.value='';showError(Error('Check the original saved import before choosing another file.'));return;}rememberUnacknowledged();const sequence=++epoch;clearSource({keepPicker:true});clearError();const file=fileInput.files?.[0];if(!file)return;try{if(!file.name.toLowerCase().endsWith('.csv')||file.size>state.maxCsvBytes)throw Error('Choose a CSV file up to 128 KiB.');const bytes=new Uint8Array(await file.arrayBuffer());new TextDecoder('utf-8',{fatal:true}).decode(bytes);if(!current(sequence))return;let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));csvBase64=btoa(binary);csvTarget=targetInput.value;fileName=file.name.replace(/[\u0000-\u001f\u007f-\u009f<>]/g,'').slice(0,160);draftPending=null;updateFileLabel();drafts.schedule();textNotice('File ready. Preview it before saving.');}catch(value){if(current(sequence)){fileInput.value='';showError(value instanceof TypeError?Error('Save the file as CSV UTF-8, then choose it again.'):value);}}});
  }
  function offerLatestTyping(){const entries=volatileImportEntries(suspendedImports,employee());body.querySelector('#ci-latest-typing')?.remove();if(!entries.length)return;const box=panel('Your latest typing is still in this window','A save could not be confirmed before leaving. Continue a file to check the latest contacts and permissions again.');box.id='ci-latest-typing';for(const saved of entries){const row=el('div',undefined,'ci-actions');row.append(el('p',(saved.data.fileName||'Contact file')+' · '+(saved.data.target==='recipients'?'Shipping recipients':'Billing customers')),button('Continue latest typing',async()=>{await drafts.resumeLocal(saved.data);if(!owner())return;removeVolatileImport(suspendedImports,employee(),saved.id);row.remove();if(!volatileImportEntries(suspendedImports,employee()).length)box.remove();},'primary-button'),button('Discard this typing',()=>{removeVolatileImport(suspendedImports,employee(),saved.id);row.remove();if(!volatileImportEntries(suspendedImports,employee()).length)box.remove();textNotice('This unsaved typing was discarded. Your other drafts and saved contacts stay in place.');}));box.append(row);}body.prepend(box);}
  async function open(){if(dialog.open)dialog.close();dialog.showModal();clearPrivate();textNotice('');title.focus();if(!local()){textNotice('Customer imports run only in the installed Windows app.');return;}if(!owner()){expire();return;}arm();await run(async sequence=>{const state=await call('/state',undefined,'GET');if(!current(sequence))return;render(state);offerLatestTyping();await drafts.refresh();if(!current(sequence))return;const recovered=await recover(sequence);if(!current(sequence)||recovered)return;if(/^[0-9a-f-]{36}$/i.test(employee()||''))return;const saved=suspendedImports.get(employee());if(saved){const resume=panel('Your unfinished import is ready','Your file is kept privately in this window until it closes. Review the latest contact details before saving.');resume.id='ci-resume-import';const go=button('Resume your import',async resumeSequence=>{if(suspendedImports.get(employee())!==saved)return;targetInput.value=saved.target;targetInput.dispatchEvent(new Event('change'));resumeSequence=epoch;csvBase64=saved.csvBase64;if(!csvBase64&&saved.file){const bytes=new Uint8Array(await saved.file.arrayBuffer());if(!current(resumeSequence))return;let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));csvBase64=btoa(binary);}await previewCurrent(resumeSequence);if(!current(resumeSequence))return;suspendedImports.delete(employee());resume.remove();textNotice('Your file is back. Check each person again before saving.');},'primary-button');go.id='ci-resume-import-button';resume.append(go);body.prepend(resume);}});}
  function closeImport(){
    if(busy||!dialog.open)return;
    if(!owner()){dialog.close();return;}
    return run(async sequence=>{
      close.disabled=true;
      try{
        await drafts.flush();
        if(!current(sequence))return;
        dialog.close();clearPrivate();drafts.hide();
      }finally{
        if(sequence===epoch)close.disabled=false;
      }
    });
  }
  close.addEventListener('click',closeImport);dialog.addEventListener('close',()=>{if(!dialog.open){const latest=drafts.unacknowledged();if(draftEmployee&&latest)rememberVolatileImport(suspendedImports,draftEmployee,latest);clearTimeout(timer);clearPrivate();drafts.hide();}});dialog.addEventListener('cancel',event=>{event.preventDefault();closeImport();});
  document.addEventListener('shipsimple:owner-activity',()=>{access=null;if(dialog.open&&owner())arm();});for(const name of ['shipsimple:state','shipsimple:manager'])document.addEventListener(name,()=>{access=null;if(dialog.open){if(!owner()||draftIdentity&&draftIdentity!==identity())expire();else arm();}});document.addEventListener('shipsimple:staff',event=>{access=event.detail||null;if(dialog.open){if(!owner()||draftIdentity&&draftIdentity!==identity())expire();else arm();}});
  return {open};
}
