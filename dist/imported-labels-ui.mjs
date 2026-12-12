import {recordSaved} from './record-scope-copy.mjs';
import {prepareImportedLabel,drawImportedBitmap} from './imported-labels-raster.mjs';
import {privateViewIdentity,privateViewAllowed,privateViewCurrent} from './private-view-scope.mjs';
import {classifyReturnTracking} from './return-labels-core.mjs';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const button=(text,action,cls='il-button')=>{const n=el('button',text,cls);n.type='button';if(action)n.addEventListener('click',action);return n;};
const access={capability:'counter'},MAX_PENDING=8,MAX_BYTES=24*1024*1024;
export function initImportedLabels({api,getContext}={}){
 if(!document.getElementById('imported-labels-styles')){const css=el('link');css.id='imported-labels-styles';css.rel='stylesheet';css.href='./imported-labels-ui.css';document.head.append(css);}
 const dialog=el('dialog',undefined,'il-dialog');dialog.id='imported-labels-dialog';dialog.setAttribute('aria-labelledby','il-title');
 const head=el('header',undefined,'il-head'),title=el('h2','Print an existing label');title.id='il-title';title.tabIndex=-1;
 const close=button('Close',()=>{if(!busy)dialog.close();},'il-button il-close');head.append(title,close);
 const body=el('div',undefined,'il-body'),status=el('p',undefined,'il-status');status.id='il-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');dialog.append(head,body);document.body.append(dialog);
 let state=null,saved=null,busy=false,view=null,runToken=null,sequence=0,expiryTimer;
 // Private, bounded window memory. Never shared with another employee or replayed automatically.
 const pending=new Map(),files=new Map(),urls=new Set();
 const currentState=()=>getContext()?.state,call=(path,payload,method='POST')=>api('/api/imported-labels'+path,payload,method);
 const ownerKey=()=>{const s=currentState(),p=s?.staff?.current,t=s?.station||s?.register?.station||{};return JSON.stringify([p?.id??'staff-disabled-owner',t.id??t.stationId??null,t.deviceId??null,s?.practice?.id??(s?.practice?'practice':null)]);};
 const current=s=>!!s&&dialog.open&&view===s&&privateViewCurrent(currentState(),s.identity,access);
 function message(text,{error=false}={}){status.textContent=text||'';status.classList.toggle('il-error',error);status.setAttribute('role',error?'alert':'status');}
 function setBusy(value){busy=value;dialog.setAttribute('aria-busy',String(value));for(const n of dialog.querySelectorAll('button,input')){if(value){if(!n.hasAttribute('data-il-was-disabled'))n.dataset.ilWasDisabled=String(n.disabled);n.disabled=true;}else if(n.hasAttribute('data-il-was-disabled')){n.disabled=n.dataset.ilWasDisabled==='true';delete n.dataset.ilWasDisabled;}}}
 function clearPrivateDom(){for(const n of body.querySelectorAll('input[type=file]'))n.value='';for(const c of body.querySelectorAll('canvas')){c.width=0;c.height=0;}for(const url of urls)URL.revokeObjectURL(url);urls.clear();body.replaceChildren();}
 function cleanup(){clearTimeout(expiryTimer);view=null;runToken=null;sequence++;setBusy(false);clearPrivateDom();status.textContent='';state=null;saved=null;}
 function mask(){cleanup();body.append(el('p','This label screen is closed because the signed-in employee or access changed. Open Print an existing label again to continue.','il-copy'));title.focus();}
 function watch(){clearTimeout(expiryTimer);if(!view||!dialog.open)return;if(!current(view)){mask();return;}expiryTimer=setTimeout(watch,500);}
 async function run(action,scope=view){if(busy||!current(scope))return;const token={scope,id:++sequence};runToken=token;setBusy(true);try{await action(scope);}catch(error){if(current(scope)&&runToken===token){message(error.message||'The result could not be confirmed. Check the earlier saved label before trying another copy.',{error:true});if(pending.has(scope.owner))render(scope);}}finally{if(current(scope)&&runToken===token){runToken=null;setBusy(false);}}}
 function remember(scope,note){const bytes=JSON.stringify(note).length;let total=bytes;for(const [key,value]of pending)if(key!==scope.owner)total+=value.bytes;if(bytes>MAX_BYTES||total>MAX_BYTES||!pending.has(scope.owner)&&pending.size>=MAX_PENDING)throw Error('Earlier label results still need checking in this window. Check those saved labels before another import.');pending.set(scope.owner,{...note,bytes});return pending.get(scope.owner);}
 function forget(scope,note){if(pending.get(scope.owner)===note)pending.delete(scope.owner);}
 async function refreshList(scope){
  let result;
  try{result=await call('',undefined,'GET');}
  catch{
   if(!current(scope))return false;
   // A failed list read never undoes an accepted upload or print. Keep the
   // returned preview, retire the old print controls and retry only the GET.
   scope.listError=true;
   render(scope);
   const outcome=saved?(saved.requiresQueueCheck?'Check the printer before requesting another copy. ':'Showing the last confirmed label. '):'';
   message(outcome+'Saved labels could not be loaded. Refresh the list to continue.',{error:true});
   return false;
  }
  if(!current(scope))return false;
  scope.listError=false;state=result;return true;
 }
 dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});dialog.addEventListener('close',()=>{if(!dialog.open)cleanup();});
 function printerCopy(){if(state?.printer?.restoreReviewRequired)return 'A manager must review restored records before labels can be imported or printed.';if(state?.printer?.held)return 'Finish the current shipping purchase before printing an existing label.';if(!state?.printer?.ready)return 'A manager must finish the 4 × 6 Zebra setup and physical printer test before printing.';return 'Zebra is ready. Use 4 × 6 labels.';}
 const caption=v=>({ready:'Ready to print',queued:'Sent to Windows — check printer',unknown:'Check printer before another copy',failed:'Print needs attention',printing:'Sending to Windows'}[v]||'Check saved result');
 async function accept(scope,note,result){if(!current(scope))return;saved=result;forget(scope,note);files.delete(scope.owner);message(note.kind==='upload'?recordSaved('Label',currentState())+' Check the preview before printing.':'The earlier print result is shown below. Check the Windows queue and physical labels before another copy.');if(await refreshList(scope))render(scope);}
 async function recover(scope,note){
  let result;try{result=await call('/'+note.labelId,undefined,'GET');}catch(error){if(current(scope)&&error.status===404&&note.kind==='upload'){note.retryAllowed=true;message('The earlier file is not saved yet. You can check again or retry saving that same file. Nothing has printed.',{error:true});render(scope);return;}throw error;}
  if(!current(scope))return;saved=result;
  if(note.kind==='upload'||result.attempts?.some(a=>a.id===note.requestId)){await accept(scope,note,result);return;}
  note.retryAllowed=true;message('No saved print result is visible yet. Nothing was sent again. Check the printer, then check again or retry the original print request.',{error:true});if(await refreshList(scope))render(scope);
 }
 function render(scope=view){
  if(!current(scope))return;clearPrivateDom();body.append(el('p',scope.onMatched?'Choose the customer’s label file. Match each page to the tracking number on it, then print or return to the boxes.':'Use a label already supplied by the carrier or customer. Choose the file, check it, then print.','il-copy'));
  const note=pending.get(scope.owner);
  if(note){const panel=el('section',undefined,'il-choice');panel.append(el('h3',note.kind==='upload'?'Check your earlier label':'Check your earlier print result'),el('p','The earlier reply was not confirmed here. Check the saved original first. Nothing retries automatically.','il-copy'),button(note.kind==='upload'?'Check earlier saved label':'Check earlier print result',()=>run(s=>recover(s,note),scope)));
   if(note.retryAllowed){let checked;if(note.kind==='print'){const label=el('label',undefined,'il-check');checked=el('input');checked.type='checkbox';label.append(checked,el('span','I checked the Windows queue and physical labels. Finish only the original print request.'));panel.append(label);}const retry=button(note.kind==='upload'?'Retry saving the same file':'Retry original print request',()=>run(async s=>{if(checked&&!checked.checked)return;const result=await call(note.kind==='upload'?'':'/'+note.labelId+'/print',note.payload);if(current(s))await accept(s,note,result);},scope));retry.disabled=!!checked;checked?.addEventListener('change',()=>retry.disabled=!checked.checked);panel.append(retry);}body.append(panel);}
  if(scope.listError){
   const retry=button('Refresh saved labels',()=>run(async s=>{
    if(await refreshList(s)){message('Saved labels refreshed. No additional copy was requested.');render(s);}
   },scope));
   body.append(status,retry);retry.id='il-refresh';
   if(saved)renderSaved(scope);
   if(busy)setBusy(true);
   return;
  }
  const choice=el('section',undefined,'il-choice'),file=el('input'),label=el('label');
  file.id='il-file';file.type='file';file.accept='.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg';
  file.disabled=!!note;choice.hidden=!!saved;
  label.append(el('span','1. Choose the label file'),file);
  choice.append(label,el('p','Portrait 4 × 6 PDF, PNG or JPEG · up to 2 MB · up to 8 PDF label pages','il-muted'));
  const heldFile=files.get(scope.owner);
  if(heldFile&&!note&&!saved){
   choice.append(button('Continue with '+heldFile.name,()=>prepare(heldFile,scope)),button('Clear selected file',()=>{
    if(!current(scope)||busy)return;
    files.delete(scope.owner);message('');render(scope);document.getElementById('il-file')?.focus();
   }));
  }
  file.addEventListener('change',()=>{
   if(!current(scope)||busy)return;
   const selected=file.files?.[0];
   files.delete(scope.owner);
   if(!selected){message('');render(scope);return;}
   if(selected.size>2*1024*1024||files.size>=MAX_PENDING){
    render(scope);
    message(selected.size>2*1024*1024?'Choose a label file no larger than 2 MB.':'Finish the earlier label files in this window before starting another.',{error:true});
    document.getElementById('il-file')?.focus();return;
   }
   files.set(scope.owner,selected);prepare(selected,scope);
  });
  body.append(choice,el('p',printerCopy(),'il-copy'),status);
  if(saved)renderSaved(scope);
  const recent=el('section',undefined,'il-recent');recent.append(el('h3','Recently saved labels'));const list=el('div',undefined,'il-recent-list');
  function fillRecent(){
   if(!current(scope))return;
   list.replaceChildren();
   const query=scope.search?.trim().toLocaleLowerCase()||'';
   const matches=(state?.labels||[]).filter(item=>item.filename.toLocaleLowerCase().includes(query));
   for(const item of matches.slice(0,10)){
    const open=button('',()=>run(async s=>{
     let result;
     try{result=await call('/'+item.id,undefined,'GET');}
     catch(error){
      if(current(s)){saved=null;render(s);}
      throw error;
     }
     if(!current(s))return;
     saved=result;message('Saved label opened. No postage has been bought and nothing has printed.');render(s);
     body.querySelector('.il-result h3')?.focus();
    },scope));
    open.append(el('strong',item.filename),el('span',`${item.pageCount} ${item.pageCount===1?'label':'labels'} · ${caption(item.status)}`));list.append(open);
   }
   if(!matches.length)list.append(el('p',query?'No saved label matches that file name.':'Saved labels will appear here.','il-muted'));
   if(matches.length>10)list.append(el('p',`Showing 10 of ${matches.length}. Enter a file name to find an older label.`,'il-muted'));
  }
  if(state?.labels?.length>1||scope.search){
   const find=el('label',undefined,'il-search'),search=el('input');
   search.id='il-search';search.type='search';search.maxLength=120;search.value=scope.search||'';
   find.append(el('span','Find a saved label by file name'),search);
   search.addEventListener('input',()=>{scope.search=search.value;fillRecent();});
   search.addEventListener('keydown',event=>{
    if(event.isComposing||!['ArrowDown','Enter'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    const matches=list.querySelectorAll('button');
    if(event.key==='Enter'&&matches.length===1)matches[0].click();
    else matches[0]?.focus();
   });
   recent.append(find);
  }
  fillRecent();recent.append(list);body.append(recent);if(busy)setBusy(true);
 }
 function prepare(file,scope){
  return run(async s=>{
   message('Preparing your label…');
   let prepared;
   try{prepared=await prepareImportedLabel(file,{dpi:state?.printer?.dpi||203});}
   catch(error){
    if(current(s)){
     files.delete(s.owner);render(s);
    }
    throw error;
   }
   if(!current(s))return;
   const requestId=crypto.randomUUID();
   const note=remember(s,{kind:'upload',labelId:requestId,requestId,payload:{requestId,...prepared}});
   const result=await call('',note.payload);
   if(current(s))await accept(s,note,result);
  },scope);
 }
 function renderSaved(scope){
  const record=saved,section=el('section',undefined,'il-result'),preview=el('div',undefined,'il-label-pages');
  const forReturn=typeof scope.onMatched==='function',matching=forReturn&&!scope.listError&&!pending.has(scope.owner)&&record.status!=='printing',matchInputs=[];
  const savedMatches=scope.returnMatch?.id===record.id?scope.returnMatch.pages:[];
  function useMatches(){
   if(!matching||!current(scope)||busy||pending.has(scope.owner))return false;
   const pages=[],seen=new Set();
   for(const [index,input]of matchInputs.entries()){
    const value=classifyReturnTracking(input.value);
    if(value.kind!=='tracking'||seen.has(value.normalized)){
     message(value.kind==='tracking'?'Each page needs a different tracking number.':'Scan or type the tracking number shown on page '+(index+1)+'.',{error:true});
     input.setAttribute('aria-invalid','true');input.focus();return false;
    }
    seen.add(value.normalized);pages.push({pageNumber:index+1,trackingNumber:value.normalized});
   }
   const match={id:record.id,sha256:record.originalSha256,pages},problem=scope.onMatched(match);
   if(problem){message(problem,{error:true});return false;}
   scope.returnMatch=match;
   return true;
  }
  for(const [index,page]of record.pages.entries()){
   const figure=el('figure'),canvas=drawImportedBitmap(page),pageNumber=index+1;
   canvas.setAttribute('role','img');canvas.setAttribute('aria-label',`Label preview ${pageNumber} of ${record.pageCount}`);
   figure.append(canvas,el('figcaption',`Label ${pageNumber} of ${record.pageCount}`));
   if(matching){
    const label=el('label',`Tracking number on page ${pageNumber}`,'il-choice'),input=el('input');
    input.id='il-match-page-'+pageNumber;input.type='text';input.maxLength=150;input.autocomplete='off';input.spellcheck=false;
    input.value=savedMatches[index]?.trackingNumber||'';
    input.addEventListener('input',()=>input.removeAttribute('aria-invalid'));
    input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();(matchInputs[index+1]||document.getElementById('il-use-matches'))?.focus();}});
    label.append(input);figure.append(label);matchInputs.push(input);
   }
   preview.append(figure);
  }
  const details=el('div');details.append(el('h3',forReturn?'2. Check and match each label':'2. Check the label'),el('p',record.filename),el('p','Check the address, barcode and every page. The complete page prints at 4 × 6 inches without stretching or cropping.'));
  details.querySelector('h3').tabIndex=-1;
  if(matching)details.append(el('p','Scan or type the tracking number under each preview. Check the number on every page.','il-muted'),el('h3','3. Print or go back to the return'));
  if(record.status!=='ready')details.append(el('p',record.status==='queued'?'Sent to the Windows queue. Check the physical labels before attaching them.':record.status==='printing'?'This group is being sent to Windows. Wait for the result before requesting another copy.':'The last print result needs attention. Check the Windows queue and every physical label. Nothing retries automatically.','il-note-strong'));
  const needsCheck=record.requiresQueueCheck===true;let checked;
  if(needsCheck){const label=el('label',undefined,'il-check');checked=el('input');checked.type='checkbox';checked.id='il-queue-checked';label.append(checked,el('span','I checked the Windows queue and the physical printer. I need another copy of every label shown.'));details.append(label);}
  const printText=needsCheck?`Print ${record.pageCount===1?'another copy':'all labels again'}`:forReturn?`Match and print ${record.pageCount===1?'label':record.pageCount+' labels'}`:`Print ${record.pageCount===1?'on Zebra':`all ${record.pageCount} labels on Zebra`}`;
  const print=button(printText,()=>{
   if(forReturn&&!useMatches())return;
   return run(async s=>{
    if(pending.has(s.owner))throw Error('Check the earlier saved result before another print.');if(needsCheck&&!checked.checked)throw Error('Check the Windows queue and printer before making another copy.');
    const requestId=crypto.randomUUID(),note=remember(s,{kind:'print',labelId:record.id,requestId,payload:{requestId,confirmed:true,reprint:needsCheck,printerChecked:checked?.checked===true}}),answer=await call('/'+record.id+'/print',note.payload);if(current(s))await accept(s,note,answer);
   },scope);
  },'il-button il-primary');print.id='il-print';const blocked=()=>scope.listError||!state?.printer?.ready||record.status==='printing'||pending.has(scope.owner)||needsCheck&&!checked?.checked;print.disabled=blocked();checked?.addEventListener('change',()=>print.disabled=blocked());
  const actions=el('div',undefined,'il-actions');actions.append(print);
  if(matching){
   const use=button(savedMatches.length?'Back to return with these matches':'Use these matches without printing',()=>{if(useMatches())dialog.close();});
   use.id='il-use-matches';actions.append(use);
  }
  actions.append(button('Choose a different label',()=>{if(!current(scope))return;saved=null;message('');render(scope);document.getElementById('il-file')?.focus();}));
  details.append(actions,el('p','Check the physical label before using it. Importing a file does not buy postage or verify the label’s validity.','il-muted'));
  const original=el('details',undefined,'il-original');original.append(el('summary','Save a copy of the original file'),button('Download original file',()=>run(async s=>{const result=await call('/'+record.id+'/original',undefined,'GET');if(!current(s))return;const bytes=Uint8Array.from(atob(result.dataBase64),char=>char.charCodeAt(0));if(!current(s))return;const url=URL.createObjectURL(new Blob([bytes],{type:result.mime}));urls.add(url);try{if(!current(s))return;const a=el('a');a.href=url;a.download=result.filename;a.click();}finally{urls.delete(url);URL.revokeObjectURL(url);}},scope)));details.append(original);section.append(preview,details);body.append(section);
 }
 async function open(options={}){
  if(dialog.open&&view&&current(view)){title.focus();return;}cleanup();close.textContent=options.returnTo==='returns'?'Back to return':'Close';close.setAttribute('aria-label',close.textContent);if(!dialog.open)dialog.showModal();title.focus();
  if(!currentState()){body.append(el('p','Open the installed Windows app to print existing labels. This web preview cannot read local files or use the store’s Zebra.','il-copy'));return;}
  if(!privateViewAllowed(currentState(),access)){body.append(el('p','Sign in with permission to use the counter, then open Print an existing label again.','il-copy'));return;}
  const scope={identity:privateViewIdentity(currentState()),owner:ownerKey(),id:++sequence,onMatched:options.onMatched};view=scope;watch();await run(async s=>{if(await refreshList(s))render(s);},scope);
 }
 for(const event of ['shipsimple:staff','shipsimple:state','shipsimple:manager'])document.addEventListener(event,()=>{if(view&&!current(view))mask();});
 return {open};
}
