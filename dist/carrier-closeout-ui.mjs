import {api,refreshConnectedState} from './connected.mjs';
import {downloadLocalFile} from './local-file-download.mjs';
const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
const money=value=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(value/100);
const carrier=value=>({fedex:'FedEx',ups:'UPS'}[value]||value);
export function initCarrierCloseout({getContext,openManager=()=>{},announce=()=>{}}={}){
  const link=el('link');link.rel='stylesheet';link.href='./carrier-closeout-ui.css';document.head.append(link);
  const dialog=el('dialog',undefined,'cc-dialog');dialog.id='carrier-closeout-dialog';dialog.setAttribute('aria-labelledby','carrier-closeout-title');const heading=el('div',undefined,'dialog-heading'),title=el('h2','Prepare carrier paperwork');title.id='carrier-closeout-title';title.tabIndex=-1;const close=button('Close',()=>{if(!busy)dialog.close();});heading.append(title,close);const message=el('p','','cc-message');message.id='carrier-closeout-message';message.setAttribute('role','status');const body=el('div');body.id='carrier-closeout-content';dialog.append(heading,el('p','Work from saved, paid shipments. Check the labels on every box first. Preparing a form does not record a physical handoff or carrier acceptance.','cc-intro'),message,body);document.body.append(dialog);
  let busy=false,generation=0,ownerVisible=false,state,privacyTimer,staffAccess;
  const pending={form:null,pickup:null};
  const pathFor=kind=>kind==='form'?'forms':'pickups';
  const requestLabel=kind=>kind==='form'?'carrier form':'pickup inquiry';
  const savedRequest=kind=>state?.[pathFor(kind)].find(record=>record.id===pending[kind]?.id);
  const documentDownloads=new Set();
  function cancelDocumentDownloads(){for(const controller of documentDownloads)controller.abort();documentDownloads.clear();}
  const signedOut=()=>!!(staffAccess||getContext?.().state?.staff)?.signInRequired;
  const owner=()=>{const m=getContext?.().state?.manager;return m?.unlocked===true&&Number.isFinite(m.expiresAt)&&m.expiresAt>Date.now();};
  async function downloadDocument(link,record){
    if(busy||link.dataset.downloading==='true'||signedOut())return;
    const sequence=generation,label=link.textContent,controller=new AbortController();
    const current=()=>{const staff=staffAccess||getContext?.().state?.staff;return link.isConnected&&dialog.open&&sequence===generation&&!signedOut()&&(!Number.isFinite(staff?.current?.expiresAt)||staff.current.expiresAt>Date.now());};
    documentDownloads.add(controller);link.dataset.downloading='true';link.setAttribute('aria-disabled','true');link.setAttribute('aria-busy','true');link.textContent='Opening original PDF…';note('Opening the saved carrier PDF…');
    try{const started=await downloadLocalFile('/api/carrier-closeout/forms/'+encodeURIComponent(record.id)+'/document',{filename:'carrier-paperwork-'+record.id+'.pdf',expectedTypes:['application/pdf'],maxBytes:32*1024*1024,timeoutMs:20000,isCurrent:current,signal:controller.signal});if(started&&current())note('Download started. Open the original PDF and follow the carrier’s printing instructions.');}
    catch(error){if(current())note((error.message||'The original PDF could not be downloaded.')+' Choose Download again.',true);if([401,403].includes(error.status))refreshConnectedState({invalidateQuotes:false}).catch(()=>{});}
    finally{documentDownloads.delete(controller);if(link.isConnected){link.textContent=label;delete link.dataset.downloading;link.removeAttribute('aria-disabled');link.removeAttribute('aria-busy');}}
  }
  function button(label,work,primary=false){const b=el('button',label,primary?'primary-button':'secondary-button');b.type='button';if(work)b.addEventListener('click',work);return b;}
  const note=(text,error=false)=>{message.textContent=text||'';message.classList.toggle('cc-error',error);};
  async function run(work){
    if(busy)return;
    busy=true;dialog.setAttribute('aria-busy','true');
    const controls=dialog.querySelectorAll('button:enabled,input:enabled');
    for(const control of controls)control.disabled=true;
    note('Please wait…');
    try{
      await work();
      if(message.textContent==='Please wait…')note('');
    }catch(error){
      note(error.message||'The response was interrupted. Open the saved request before trying anything again.',true);
    }finally{
      busy=false;dialog.setAttribute('aria-busy','false');
      for(const control of controls)if(control.isConnected)control.disabled=false;
      if(signedOut()){generation++;body.replaceChildren();dialog.close();}
    }
  }
  function section(title,copy){const area=el('section',undefined,'cc-panel');area.append(el('h3',title));if(copy)area.append(el('p',copy,'cc-help'));return area;}
  function check(label,id){const wrap=el('label',undefined,'cc-check'),input=el('input');input.type='checkbox';input.id=id;wrap.append(input,el('span',label));return {wrap,input};}
  function status(record){return ({creating:'Response needed',unknown:'Waiting for the original carrier response',processing:'Carrier is preparing it',ready:'Original PDF saved',failed:'Carrier could not supply it',quoted:'Pickup inquiry only'}[record.status]||record.status);}
  function reconcile(kind,record){
    const request=pending[kind];
    if(!request||record?.id!==request.id)return;
    // An unrelated saved form cannot settle an interrupted submission. Unknown
    // and creating records still need recovery of this original carrier result.
    const ids=record.members.map(member=>member.jobId).sort();
    if(JSON.stringify(ids)!==request.members)return;
    if(['ready','quoted','failed','processing'].includes(record.status))pending[kind]=null;
  }
  async function refresh({keepIfMissing}={}){
    const seq=++generation;
    let data;
    try{data=await api('/api/carrier-closeout',undefined,'GET');}
    catch(error){
      if(seq===generation&&dialog.open&&!signedOut()){
        body.replaceChildren(button('Refresh saved paperwork',()=>run(refresh),true));
        throw Error('Could not check saved paperwork. Refresh before making another request.');
      }
      return false;
    }
    if(seq!==generation||!dialog.open||signedOut())return false;
    state=data;
    const missing=keepIfMissing&&!savedRequest(keepIfMissing);
    for(const kind of ['form','pickup'])reconcile(kind,savedRequest(kind));
    if(!missing)render();
    return true;
  }
  async function submitRequest(kind,payload){
    const fingerprint=JSON.stringify(payload),previous=pending[kind];
    if(previous&&(savedRequest(kind)||previous.fingerprint!==fingerprint)){
      throw Error('Check the original '+requestLabel(kind)+' before changing these details.');
    }
    const request=pending[kind]??={
      id:crypto.randomUUID(),fingerprint,members:JSON.stringify(payload.jobIds||[payload.jobId])
    };
    const path=kind==='form'?'/forms':'/pickups/inquire';
    let result;
    try{result=await api('/api/carrier-closeout'+path,{...payload,requestId:request.id});}
    catch(error){
      if(!previous&&error.status>=400&&error.status<500&&![401,403,408].includes(error.status)){
        pending[kind]=null;
        throw error;
      }
      // Leave the exact inputs in place when no receipt is available. Only
      // an explicit retry of those same details can reuse the request ID.
      if(!await refresh({keepIfMissing:kind}))return;
      if(!pending[kind])note('The original '+requestLabel(kind)+' was saved. Check its result below.');
      else if(savedRequest(kind))note('Open the original saved result below before requesting another '+requestLabel(kind)+'.',true);
      else note('The original result is uncertain. Check these same details and confirm again to retry the original request.',true);
      return;
    }
    const record=result[kind];
    reconcile(kind,record);
    if(await refresh())note(record.message,['unknown','failed'].includes(record.status));
  }
  async function recover(record){
    const kind=record.kind==='pickup'?'pickup':'form';
    const result=await api('/api/carrier-closeout/'+pathFor(kind)+'/'+record.id+'/recover',{});
    const original=result[kind];
    reconcile(kind,original);
    if(await refresh())note(original.message,['unknown','failed'].includes(original.status));
  }
  function resetReviewOnEdit(container,confirmation){
    const clear=event=>{if(event.target!==confirmation)confirmation.checked=false;};
    container.addEventListener('input',clear);
    container.addEventListener('change',clear);
  }
  function render(){ownerVisible=false;body.replaceChildren();
    for(const kind of ['form','pickup']){
      if(!pending[kind])continue;
      const saved=savedRequest(kind);
      const warning=el('p',saved?'Recover the original '+requestLabel(kind)+' under Saved paperwork before starting another.':
        'The original '+requestLabel(kind)+' has no saved result yet. Review the same details before retrying.','cc-pending');
      body.append(warning);
    }
    if(!state.settings.enabled){const area=section('Carrier paperwork is turned off','The owner can enable requests using the existing EasyPost carrier connection. Carrier accounts differ: a configured account does not guarantee that a ScanForm is available.');if(!owner())area.append(button('Open Store setup',()=>{dialog.close();openManager();}));body.append(area);}else renderSelection();
    renderSaved();if(owner())renderSetup();else body.append(el('p','Owner setup is available after unlocking Store setup.','cc-help'));
  }
  function renderSelection(){const area=section('1. Choose packages for one form','Select one carrier, store origin and shipping date. Every box in a multi-box shipment stays together.'),groups=new Map();for(const row of state.eligible){if(!groups.has(row.groupId))groups.set(row.groupId,[]);groups.get(row.groupId).push(row);}if(!groups.size){area.append(el('p','No new eligible shipments. Buy, print and physically check the labels first, or open a saved request below.'));body.append(area);return;}
    for(const rows of groups.values()){
      const group=el('fieldset',undefined,'cc-group');
      group.append(el('legend',`${carrier(rows[0].carrier)} · ${rows[0].shipDate} · ${rows[0].environment==='production'?'Live':'Test'}`));
      const boxes=[];
      for(const row of rows){
        const box=check(`${row.receiptNumber||'Saved shipment'} · ${row.packageCount} box${row.packageCount===1?'':'es'} · ${row.trackingNumbers.join(', ')}`,'cc-job-'+row.jobId);
        boxes.push({row,...box});group.append(box.wrap);
      }
      const confirmed=check('I checked every selected physical label and reviewed this exact package list.','cc-confirm-'+rows[0].groupId);
      resetReviewOnEdit(group,confirmed.input);
      const prepare=button('Prepare original carrier form',()=>run(async()=>{
        const jobIds=boxes.filter(box=>box.input.checked).map(box=>box.row.jobId).sort();
        if(!jobIds.length||!confirmed.input.checked)throw Error('Choose the packages and confirm that you checked their physical labels.');
        confirmed.input.checked=false;
        await submitRequest('form',{jobIds,confirmed:true});
      }),true);
      prepare.disabled=!!savedRequest('form');
      group.append(confirmed.wrap,prepare);
      if(rows.length===1&&rows[0].packageCount===1){
        const pickup=button('Check pickup fees — no booking',()=>pickupForm(rows[0]));
        pickup.disabled=!!savedRequest('pickup');
        group.append(pickup);
      }
      area.append(group);
    }
    body.append(area);if(state.excluded?.length){const excluded=el('details',undefined,'cc-panel');excluded.append(el('summary',`${state.excluded.length} shipment(s) need review or use carrier website paperwork`));for(const row of state.excluded)excluded.append(el('p',`${carrier(row.carrier)}: ${row.reason}`));body.append(excluded);}
  }
  function renderSaved(){
    const area=section('2. Saved paperwork & pickup inquiries','Recover opens the original provider request. It does not buy labels, book pickups, print, or submit another form.');
    const needsRecovery=record=>record.id===pending.form?.id||record.id===pending.pickup?.id;
    const records=[...state.forms,...state.pickups].sort((a,b)=>Number(needsRecovery(b))-Number(needsRecovery(a))||b.createdAt-a.createdAt);
    for(const record of records){
      const row=el('article',undefined,'cc-record');
      const label=record.kind==='pickup'?'Pickup inquiry':'Carrier form';
      const heading=el('h4',[carrier(record.carrier),record.shipDate,label].join(' · '));
      row.append(heading,el('strong',status(record),needsRecovery(record)?'cc-pending':undefined),el('p',record.message));
      const count=record.members.reduce((sum,member)=>sum+member.pieces.length,0);
      const receipts=record.members.map(member=>member.receiptNumber).filter(Boolean).join(', ');
      row.append(el('small',count+(count===1?' box':' boxes')+(receipts?' · '+receipts:'')));
      if(record.hasDocument){
        const link=el('a','Download original carrier PDF','secondary-button');
        link.href='/api/carrier-closeout/forms/'+record.id+'/document';
        link.download='carrier-paperwork-'+record.id+'.pdf';
        link.addEventListener('click',event=>{event.preventDefault();downloadDocument(link,record);});
        row.append(link,el('p','Print this document using the carrier’s instructions. This screen has not printed it or recorded acceptance.','cc-help'));
      }
      if(['creating','unknown','processing'].includes(record.status))row.append(button('Recover original result',()=>run(()=>recover(record))));
      for(const rate of record.rates||[])row.append(el('p',rate.service+': '+money(rate.amountCents)+' · not paid or booked'));
      area.append(row);
    }
    if(!records.length)area.append(el('p','No carrier paperwork has been prepared yet.'));
    body.append(area);
  }
  function renderSetup(){ownerVisible=true;const details=el('details',undefined,'cc-panel cc-owner');details.id='cc-owner-settings';details.append(el('summary','Owner: allow carrier paperwork requests'));const enabled=check('Allow carrier paperwork and pickup fee inquiries','cc-enabled'),live=check('Allow Live requests on the store’s own carrier accounts','cc-live-enabled');enabled.input.checked=state.settings.enabled;live.input.checked=state.settings.liveEnabled;details.append(el('p','Live form requests are real carrier actions. A ScanForm may be unavailable for FedEx or UPS; the carrier response decides. Pickup booking is disabled. No carrier payment is collected here.','cc-help'),enabled.wrap,live.wrap,button('Save paperwork settings',()=>run(async()=>{if(!owner())throw Error('Owner access ended. Unlock Store setup and reopen this screen.');await api('/api/carrier-closeout/settings',{enabled:enabled.input.checked,liveEnabled:live.input.checked});await refresh();note('Carrier paperwork settings saved.');})));body.append(details);}
  function pickupForm(row){body.replaceChildren();const form=el('form',undefined,'cc-panel'),fields={};form.append(el('h3','Check a pickup time and fee'),el('p','One original package only. This retrieves options; it does not book a driver or pay a fee. For grouped or multi-box pickups, use the carrier directly.','cc-help'));for(const [key,label]of [['minDatetime','Package ready after'],['maxDatetime','Pickup before']]){const wrap=el('label',label),input=el('input');input.type='datetime-local';input.required=true;wrap.append(input);form.append(wrap);fields[key]=input;}const instructions=el('label','Driver instructions — optional'),input=el('input');input.maxLength=300;instructions.append(input);form.append(instructions);const account=check('This store is the pickup address on the carrier account.','cc-account-address'),confirm=check('I reviewed the package, address and time. Retrieve fees only; do not book.','cc-pickup-confirm');form.append(account.wrap,confirm.wrap);const submit=button('Get pickup fees');submit.type='submit';form.append(submit,button('Back to paperwork',()=>render()));
    resetReviewOnEdit(form,confirm.input);
    form.addEventListener('submit',event=>{
      event.preventDefault();
      if(!form.reportValidity())return;
      run(async()=>{
        if(!confirm.input.checked)throw Error('Enter the pickup window and confirm this is an inquiry only.');
        confirm.input.checked=false;
        await submitRequest('pickup',{
          jobId:row.jobId,
          minDatetime:new Date(fields.minDatetime.value).toISOString(),
          maxDatetime:new Date(fields.maxDatetime.value).toISOString(),
          instructions:input.value.trim(),isAccountAddress:account.input.checked,confirmed:true
        });
      });
    });
    body.append(form);
  }
  async function open(){if(busy)return;resetView();staffAccess=null;clearInterval(privacyTimer);privacyTimer=setInterval(()=>{if(dialog.open&&ownerVisible&&!owner()){ownerVisible=false;body.querySelector('.cc-owner')?.remove();}},500);if(!dialog.open)dialog.showModal();title.focus();body.replaceChildren(el('p','Opening saved carrier paperwork…'));if(!getContext?.().state){note('Open the installed Windows app to use protected local shipment records.',true);return;}await run(refresh);}
  function resetView(){cancelDocumentDownloads();clearInterval(privacyTimer);generation++;body.replaceChildren();ownerVisible=false;}
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});dialog.addEventListener('close',()=>{if(!dialog.open)resetView();});for(const type of ['shipsimple:manager','shipsimple:staff','shipsimple:state'])document.addEventListener(type,event=>{staffAccess=type==='shipsimple:staff'?event.detail:null;if(!dialog.open)return;if(signedOut()){cancelDocumentDownloads();generation++;body.replaceChildren();note('Staff access ended. Sign in before opening saved paperwork again.');if(!busy)dialog.close();return;}if(ownerVisible&&!owner()){ownerVisible=false;body.querySelector('.cc-owner')?.remove();note('Owner access ended. Saved paperwork and ordinary counter work are unchanged.');}});return {open};
}
