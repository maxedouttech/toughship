import {privateViewIdentity} from './private-view-scope.mjs';
import {recordSaved} from './record-scope-copy.mjs';
import {prepareDesignerLogo,drawDesignerBitmap} from './label-designer-logo.mjs';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;},button=(text,action,primary=false)=>{const n=el('button',text,'ld-button'+(primary?' ld-primary':''));n.type='button';if(action)n.addEventListener('click',action);return n;};
function field(label,id,{value='',type='text',options,max=180,required=false}={}){const wrap=el('label',undefined,'ld-field'),input=el(options?'select':type==='textarea'?'textarea':'input');input.id='ld-'+id;if(options)for(const [key,text]of options){const option=el('option',text);option.value=key;input.append(option);}else if(type!=='textarea')input.type=type;input.value=value??'';input.maxLength=max;input.required=required;wrap.append(el('span',label),input);return {wrap,input};}
const check=(label,id,value=false)=>{const wrap=el('label',undefined,'ld-check'),input=el('input');input.type='checkbox';input.id='ld-'+id;input.checked=value;wrap.append(input,el('span',label));return {wrap,input};};
const requestFor=()=>{let previous,id;return payload=>{const key=JSON.stringify(payload);if(key!==previous){previous=key;id=crypto.randomUUID();}return {requestId:id,...payload};};};
const caption=value=>({ready:'Ready to print',printing:'Sending to Windows',queued:'Sent to Windows — check physical label',unknown:'Check Windows queue and physical printer',failed:'Print needs attention'}[value]||value),typeName=type=>({heading:'Heading',note:'Note',barcode:'Code 39 barcode',separator:'Separator line',logo:'Store logo'}[type]);
export function initLabelDesigner({api,getContext}={}){
  if(!document.getElementById('ld-style')){const css=el('link');css.id='ld-style';css.rel='stylesheet';css.href='./label-designer-ui.css';document.head.append(css);}const dialog=el('dialog',undefined,'ld-dialog');dialog.id='ld-dialog';dialog.setAttribute('aria-labelledby','ld-title');const head=el('header',undefined,'ld-head'),title=el('h2','Make a store label');title.id='ld-title';title.tabIndex=-1;head.append(title,button('Close',closeDesigner));const body=el('div',undefined,'ld-body'),status=el('p',undefined,'ld-status');status.id='ld-status';status.setAttribute('role','status');dialog.append(head,body);document.body.append(dialog);
  let busy=false,generation=0,view='list',job=null,printingId=null,draft=null,timer;
  let originalLayout=null,sessionKey=null,pendingLeave=null,lastField=null,focusAfter=null;
  const guard=el('section',undefined,'ld-panel ld-leave');
  const question=el('h3'),description=el('p'),choices=el('div',undefined,'ld-actions');
  const keep=button('Keep editing',keepEditing,true);
  const discard=button('Discard changes',()=>{
    const next=pendingLeave?.action;
    if(!next)return;
    if(!accessCurrent())return wipe();
    endGuard();
    next();
  });
  guard.id='ld-leave';
  guard.hidden=true;
  guard.setAttribute('role','alert');
  question.id='ld-leave-question';
  guard.setAttribute('aria-labelledby',question.id);
  choices.append(keep,discard);
  guard.append(question,description,choices);
  dialog.append(guard);
  function accessCurrent(){
    const state=getContext()?.state;
    return allowed()&&sessionKey===privateViewIdentity(state)&&(view!=='edit'||owner());
  }
  function endGuard(){
    pendingLeave=null;
    guard.hidden=true;
    body.hidden=false;
  }
  function clearDraft(){
    endGuard();
    originalLayout=null;
    draft=null;
    lastField=null;
    focusAfter=null;
  }
  function changed(){
    if(view==='edit')return draft&&JSON.stringify(draft)!==originalLayout;
    return view==='fill'&&[...body.querySelectorAll('input,textarea')].some(input=>input.value!=='');
  }
  function focusField(input){
    if(!input?.isConnected)return;
    if(busy){focusAfter=input;return;}
    input.focus({preventScroll:true});
    const rect=input.getBoundingClientRect();
    if(rect.top<head.getBoundingClientRect().bottom||rect.bottom>dialog.getBoundingClientRect().bottom)
      input.scrollIntoView({block:'center'});
  }
  function keepEditing(){
    if(!pendingLeave)return;
    if(!accessCurrent())return wipe();
    const {scroll}=pendingLeave;
    endGuard();
    dialog.scrollTop=scroll;
    focusField(lastField?.isConnected?lastField:body.querySelector('input,textarea,select'));
  }
  function leave(action){
    if(busy)return;
    if(!changed()){action();return;}
    if(!accessCurrent())return wipe();
    if(pendingLeave){keep.focus();return;}
    pendingLeave={action,scroll:dialog.scrollTop};
    question.textContent=view==='edit'?'Keep your layout changes?':'Keep your label text?';
    description.textContent=view==='edit'
      ? 'These changes have not been saved. Keep editing to review the layout, or discard your changes.'
      : 'This label has not been saved or printed. Keep editing to finish it, or discard the text.';
    body.hidden=true;
    guard.hidden=false;
    dialog.scrollTop=0;
    keep.focus();
  }
  function closeDesigner(){leave(()=>dialog.close());}
  function chooseLayout(){leave(()=>run(list));}
  body.addEventListener('focusin',event=>{
    if(event.target.matches('input,select,textarea,.ld-block h3'))lastField=event.target;
  });
  const owner=()=>{const state=getContext()?.state,m=state?.manager,staff=state?.staff,expired=staff?.current&&Number.isFinite(staff.current.expiresAt)&&staff.current.expiresAt<=Date.now();return m?.unlocked===true&&staff?.ownerUnlocked!==false&&!expired&&(!Number.isFinite(m.expiresAt)||m.expiresAt>Date.now());};
  const allowed=()=>{if(document.body.dataset.staffEntryRequired==='true'||document.body.dataset.hubOffline==='true'||getContext()?.state?.staff?.signInRequired)return false;if(owner())return true;const s=getContext()?.state?.staff;if(s?.enabled!==true)return !!getContext()?.state;return !!s.current&&Number.isFinite(s.current.expiresAt)&&s.current.expiresAt>Date.now()&&!s.signInRequired;};
  const call=(path,payload,method='POST')=>api('/api/label-designer'+path,payload,method),message=(text,error=false)=>{status.textContent=text||'';status.classList.toggle('ld-error',error);status.setAttribute('role',error?'alert':'status');};
  function lock(value){busy=value;dialog.setAttribute('aria-busy',String(value));for(const n of dialog.querySelectorAll('button,input,select,textarea'))if(value){if(!n.hasAttribute('data-ld-disabled'))n.dataset.ldDisabled=String(n.disabled);n.disabled=true;}else if(n.hasAttribute('data-ld-disabled')){n.disabled=n.dataset.ldDisabled==='true';delete n.dataset.ldDisabled;}}
  async function run(action){
    if(busy||pendingLeave||!accessCurrent())return;
    lock(true);
    try{await action();}
    catch(error){
      if(dialog.open&&accessCurrent())message(error.message||'The saved result could not be confirmed. Check the Windows queue before printing another copy.',true);
    }finally{
      lock(false);
      if(dialog.open&&accessCurrent())focusField(focusAfter);
      focusAfter=null;
    }
  }
  function begin(kind){generation++;clearDraft();view=kind;dialog.dataset.ownerSettings=String(kind==='edit');body.replaceChildren(status);message('');if(kind!=='preview'){job=null;printingId=null;}return generation;}
  function append(...nodes){body.append(...nodes);if(busy)lock(true);}
  function privateResult(seq,needsOwner=false){return seq===generation&&dialog.open&&accessCurrent()&&(!needsOwner||owner());}
  function wipe(){
    resetView();
    body.replaceChildren(status);
    message('Access ended. Close and reopen this tool after signing in.',true);
  }
  function preview(page,parent,description='Complete 4 × 6 label. Preview is scaled on screen; printing uses the exact saved pixels.'){const figure=el('figure',undefined,'ld-preview');figure.append(drawDesignerBitmap(page),el('figcaption',description));parent.replaceChildren(figure);}
  async function list(){const seq=begin('list'),data=await call('',undefined,'GET');if(!privateResult(seq))return;append(el('p','Custom handling, shelf and store labels · 4 × 6 inches · no postage is bought.','ld-note'));if(data.owner&&owner())append(button('Create a label layout',()=>edit(),true));if(!data.templates.length)append(el('p','No custom layouts are saved yet. The owner can create the first layout above.','ld-note'));for(const template of data.templates){const row=el('article',undefined,'ld-row'),info=el('div');info.append(el('h3',template.name+(template.active?'':' · Stopped')),el('p',`${template.blockCount} blocks · layout revision ${template.revision}`));row.append(info);if(template.active)row.append(button('Use this label',()=>run(()=>fill(template.id)),true));if(data.owner&&owner())row.append(button('Edit layout',()=>run(async()=>{const seq=generation,value=await call('/templates/'+template.id,undefined,'GET');if(privateResult(seq,true))edit(value.template);})));append(row);}if(data.recentJobs.length){const recent=el('details',undefined,'ld-recent');recent.append(el('summary','Recent label and print results'));for(const saved of data.recentJobs){const row=el('article',undefined,'ld-row');row.append(el('div',`${saved.templateName} · ${caption(saved.status)} · ${new Date(saved.createdAt).toLocaleString()}`),button('Open saved label',()=>run(async()=>{const seq=begin('preview'),value=await call('/jobs/'+saved.id,undefined,'GET');if(privateResult(seq)){job=value.job;showJob(value.printer);}})));recent.append(row);}append(recent);}}
  async function fill(id){const seq=begin('fill'),data=await call('/templates/'+id,undefined,'GET');if(!privateResult(seq))return;const template=data.template,form=el('form',undefined,'ld-form ld-panel');form.append(el('h3',template.name),el('p','1. Fill in the label. Text prints in CAPITAL letters; Code 39 uses 1–18 CAPITAL letters, digits or - . $ / + %.','ld-note'));const fields=template.blocks.filter(row=>row.source==='fill').map(block=>{const value=field(block.label+(block.required?'':' — optional'),'value-'+block.id,{type:block.type==='note'?'textarea':'text',max:block.type==='barcode'?18:block.type==='note'?180:64,required:block.required});form.append(value.wrap);return {block,...value};});if(!fields.length)form.append(el('p','This layout uses saved fixed text. Preview the complete label before printing.'));const caps=button('Use capital letters',()=>{for(const item of fields)item.input.value=item.input.value.toUpperCase();}),submit=button('Preview label',null,true);submit.type='submit';const actions=el('div',undefined,'ld-actions');if(fields.length)actions.append(caps);actions.append(submit,button('Choose another layout',chooseLayout));form.append(actions);const request=requestFor();form.addEventListener('submit',event=>{event.preventDefault();if(!form.reportValidity())return;run(async()=>{const current=generation,value=await call('/preview',request({templateId:id,templateRevision:template.revision,values:Object.fromEntries(fields.map(item=>[item.block.id,item.input.value]))}));if(!privateResult(current))return;begin('preview');job=value.job;showJob(value.printer);});});append(form);focusField(fields[0]?.input);}
  function showJob(printer){view='preview';body.replaceChildren(status);const section=el('section',undefined,'ld-result'),image=el('div'),info=el('div');preview(job.page,image);info.append(el('h3','2. Check the complete label'),el('p',job.templateName),el('p',`4 × 6 inches · ${job.dpi} DPI · ${caption(job.status)}`,'ld-note'),el('p','Check every word, the barcode and the NOT POSTAGE footer. This is a store label, not a paid carrier label.'));const needs=job.requiresQueueCheck,review=check(needs?'I checked the Windows queue and physical printer. I need one more copy of this exact label.':'I checked the complete preview and want one copy.','print-reviewed');info.append(review.wrap);const print=button(needs?'Print one more copy':'Print one copy on Zebra',()=>run(async()=>{if(!review.input.checked)throw Error(needs?'Check the Windows queue and physical output before making another copy.':'Check the complete label preview first.');printingId??=crypto.randomUUID();const seq=generation;let value;try{value=await call('/jobs/'+job.id+'/print',{requestId:printingId,confirmed:true,reprint:needs,printerChecked:needs&&review.input.checked});}catch(error){try{const saved=await call('/jobs/'+job.id,undefined,'GET');if(privateResult(seq)){job=saved.job;showJob(saved.printer);}}catch{}throw error;}if(!privateResult(seq))return;job=value.job;printingId=null;showJob(value.printer);message(job.status==='queued'?'Sent to the Windows queue. Check the physical label before using it.':'The saved print needs a queue and physical-printer check. Nothing repeats automatically.');}),true);print.id='ld-print';print.disabled=!printer.ready||job.status==='printing'||!review.input.checked;review.input.addEventListener('change',()=>{print.disabled=!printer.ready||job.status==='printing'||!review.input.checked;});info.append(print);if(!printer.ready)info.append(el('p','The owner must configure and physically test the 4 × 6 Zebra before printing.','ld-note'));info.append(button('Refresh saved print result',()=>run(async()=>{const seq=generation,value=await call('/jobs/'+job.id,undefined,'GET');if(privateResult(seq)){job=value.job;showJob(value.printer);}})),button('Make another label',()=>run(()=>fill(job.templateId))),button('Back to label layouts',()=>run(list)));section.append(image,info);append(section);}
  function newBlock(type){const id=crypto.randomUUID();if(type==='separator')return {id,type};if(type==='logo')return {id,type,size:'medium',align:'center'};return {id,type,size:type==='heading'?'large':'medium',align:'center',font:type==='heading'?'bold':'standard',source:type==='heading'?'fixed':'fill',...(type==='heading'?{text:'STORE LABEL'}:{label:type==='barcode'?'Store reference':'Handling note',required:true})};}
  function edit(existing){if(!owner())throw Error('Unlock owner access to create or edit label layouts.');begin('edit');draft=existing?structuredClone(existing):{name:'',active:true,blocks:[newBlock('heading'),newBlock('note')]};originalLayout=JSON.stringify(draft);renderEditor();focusField(body.querySelector('#ld-template-name'));}
  function renderEditor(focusIndex,sourceChanged=false){view='edit';body.replaceChildren(status);const form=el('form',undefined,'ld-form'),panel=el('section',undefined,'ld-panel'),name=field('Layout name','template-name',{value:draft.name,max:80,required:true}),active=check('Available for staff to use','template-active',draft.active);name.input.addEventListener('input',()=>draft.name=name.input.value);active.input.addEventListener('change',()=>draft.active=active.input.checked);panel.append(el('h3',draft.id?'Edit saved layout':'Create a label layout'),el('p','Blocks print from top to bottom. Saved revisions and print history are kept when a layout is edited or stopped.','ld-note'),name.wrap,active.wrap);form.append(panel);const blocks=el('div'),example=el('section',undefined,'ld-example');example.id='ld-layout-preview';example.tabIndex=-1;example.setAttribute('aria-label','Layout preview');example.append(el('p','Preview the layout to check spacing. Staff fields use sample text here.','ld-note'));
    function invalidated(){example.replaceChildren(el('p','Layout changed. Preview it again to check the complete label.','ld-note'));}
    for(const [index,block]of draft.blocks.entries()){const card=el('section',undefined,'ld-panel ld-block'),head=el('div',undefined,'ld-block-head');head.append(el('h3',`${index+1}. ${typeName(block.type)}`));const tools=el('div',undefined,'ld-actions');for(const [name,delta]of [['Move up',-1],['Move down',1]]){const move=button(name,()=>{[draft.blocks[index],draft.blocks[index+delta]]=[draft.blocks[index+delta],draft.blocks[index]];renderEditor(index+delta);});move.disabled=index+delta<0||index+delta>=draft.blocks.length;move.setAttribute('aria-label',`${name}: ${typeName(block.type)} ${index+1}`);tools.append(move);}tools.append(button('Duplicate block',()=>{if(draft.blocks.length>=12){message('Use up to 12 blocks.',true);return;}draft.blocks.splice(index+1,0,{...structuredClone(block),id:crypto.randomUUID()});renderEditor(index+1);}),button('Remove block',()=>{draft.blocks.splice(index,1);renderEditor(Math.min(index,draft.blocks.length-1));}));head.append(tools);card.append(head);
      if(block.type!=='separator'){const choices=el('div',undefined,'ld-grid'),size=field('Size','block-size-'+index,{options:[['small','Small'],['medium','Medium'],['large','Large']],value:block.size}),align=field('Alignment','block-align-'+index,{options:[['left','Left'],['center','Center'],['right','Right']],value:block.align});for(const [key,item]of [['size',size],['align',align]])item.input.addEventListener('change',()=>{block[key]=item.input.value;invalidated();});choices.append(size.wrap,align.wrap);if(block.type!=='logo'){const font=field('Font','block-font-'+index,{options:[['standard','Standard'],['bold','Bold']],value:block.font});font.input.addEventListener('change',()=>{block.font=font.input.value;invalidated();});choices.append(font.wrap);}card.append(choices);
        if(block.type==='logo'){const logo=field('Choose a local PNG or JPEG logo (up to 512 KB)','block-logo-'+index,{type:'file'});logo.input.accept='.png,.jpg,.jpeg,image/png,image/jpeg';logo.input.addEventListener('change',()=>{const file=logo.input.files?.[0];if(!file)return;const seq=generation;run(async()=>{const prepared=await prepareDesignerLogo(file);if(!privateResult(seq,true))return;Object.assign(block,prepared);delete block.sha256;renderEditor(index);});});card.append(logo.wrap);if(block.bitmapBase64){const saved=el('div',undefined,'ld-logo-thumb');saved.append(drawDesignerBitmap({...block,rowBytes:Math.ceil(block.width/8)}));card.append(saved,el('p','Prepared as black and white. The full label preview shows its exact print pixels.','ld-small'));}}
        else{const source=field('What goes in this block?','block-source-'+index,{options:[['fixed','Saved fixed text'],['fill','Staff fill in a field']],value:block.source});source.input.addEventListener('change',()=>{block.source=source.input.value;if(block.source==='fixed'){block.text='';delete block.label;delete block.required;}else{block.label=typeName(block.type);block.required=true;delete block.text;}renderEditor(index,true);});card.append(source.wrap);if(block.source==='fixed'){const text=field(block.type==='barcode'?'Fixed Code 39 value — CAPITAL letters':'Fixed label text — CAPITAL letters','block-text-'+index,{type:block.type==='note'?'textarea':'text',value:block.text,max:block.type==='barcode'?18:block.type==='note'?180:64,required:true});text.input.addEventListener('input',()=>{block.text=text.input.value;invalidated();});card.append(text.wrap,button('Use capital letters',()=>{block.text=text.input.value.toUpperCase();text.input.value=block.text;invalidated();}));}else{const label=field('Field name shown to staff','block-label-'+index,{value:block.label,max:60,required:true}),required=check('Staff must fill in this field','block-required-'+index,block.required);label.input.addEventListener('input',()=>{block.label=label.input.value;invalidated();});required.input.addEventListener('change',()=>{block.required=required.input.checked;invalidated();});card.append(label.wrap,required.wrap);}}
      }blocks.append(card);
    }
    form.append(blocks);const add=el('section',undefined,'ld-panel');add.append(el('h3','Add a block'));const addActions=el('div',undefined,'ld-actions');for(const type of ['heading','note','barcode','separator','logo']){const action=button('+ '+typeName(type),()=>{if(draft.blocks.length>=12){message('Use up to 12 blocks.',true);return;}draft.blocks.push(newBlock(type));renderEditor(draft.blocks.length-1);});action.disabled=draft.blocks.length>=12;addActions.append(action);}add.append(addActions);form.append(add);const payload=()=>({name:draft.name.trim(),active:draft.active,blocks:structuredClone(draft.blocks)}),actions=el('div',undefined,'ld-actions'),request=requestFor(),save=button('Save layout',null,true);save.type='submit';
    actions.append(button('Preview layout',()=>{
      if(!form.reportValidity())return;
      run(async()=>{
        const seq=generation,value=await call('/layout-preview',{template:payload()});
        if(!privateResult(seq,true))return;
        preview(value.page,example,'Layout preview · staff fields use sample text · not printed.');
        focusField(example);
      });
    }),save);
    if(draft.id)actions.append(button('Save as a new layout',()=>{if(form.reportValidity())run(()=>saveLayout(true));}));actions.append(button('Cancel',chooseLayout));form.append(actions,example);form.addEventListener('submit',event=>{event.preventDefault();if(!form.reportValidity())return;run(()=>saveLayout(false));});async function saveLayout(asNew){if(!owner())throw Error('Owner access ended. Reopen the layout before saving.');const seq=generation,saved=await call('/templates',request({template:payload(),...(!asNew&&draft.id?{id:draft.id,expectedRevision:draft.revision}:{})}));if(!privateResult(seq,true))return;await list();message(recordSaved(asNew?'New layout':'Layout',getContext()?.state)+(asNew?' The original layout was kept.':' Staff can fill it in and preview before printing.'));}append(form);
    if(Number.isInteger(focusIndex)){
      const card=blocks.children[focusIndex];
      const blockTitle=card?.querySelector('h3');
      if(blockTitle)blockTitle.tabIndex=-1;
      focusField(sourceChanged?card.querySelector('[id^="ld-block-source-"]'):blockTitle||add.querySelector('button'));
    }
  }
  async function open(){
    if(busy)return;
    if(dialog.open){focusField(pendingLeave?keep:lastField||title);return;}
    resetView();
    sessionKey=privateViewIdentity(getContext()?.state);
    dialog.showModal();
    title.focus();
    if(!getContext()?.state){
      begin('list');
      append(el('p','Open the installed Windows app to save and print local store labels.','ld-note'));
      return;
    }
    if(!accessCurrent())return wipe();
    timer=setInterval(checkAccess,500);
    await run(list);
  }
  function resetView(){
    generation++;
    clearInterval(timer);
    clearDraft();
    sessionKey=job=printingId=null;
    view='list';
    dialog.dataset.ownerSettings='false';
    body.replaceChildren();
    message('');
  }
  function checkAccess(){
    if(dialog.open&&sessionKey&&!accessCurrent())wipe();
  }
  dialog.addEventListener('cancel',event=>{
    event.preventDefault();
    if(pendingLeave)keepEditing();else closeDesigner();
  });
  dialog.addEventListener('shipsimple:request-back',event=>{
    if(!busy&&!changed())return;
    event.preventDefault();
    leave(event.detail?.confirm||(()=>dialog.close()));
  });
  dialog.addEventListener('close',()=>{if(!dialog.open)resetView();});
  for(const name of ['shipsimple:staff','shipsimple:staff-entry','shipsimple:manager','shipsimple:state'])
    document.addEventListener(name,checkAccess);
  return {open};


}
