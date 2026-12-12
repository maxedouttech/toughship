import {icon} from './counter-icons.mjs';
import {PRACTICE_LESSONS} from './practice-lessons-core.mjs';
import {privateViewIdentity,privateViewAllowed} from './private-view-scope.mjs';
import {initPracticeTooltips} from './practice-coach-tooltips.mjs';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
export function initPracticeLessons({api,getContext,banner,openRegister,openMail,refreshContext=async()=>{},announce=()=>{}}){
  const css=el('link');css.rel='stylesheet';css.href=new URL('./practice-lessons-ui.css',import.meta.url).href;document.head.append(css);
  const shelf=el('section',undefined,'pl-shelf');shelf.id='practice-lessons';shelf.setAttribute('aria-label','Short practice lessons');banner.after(shelf);
  const coach=el('section',undefined,'pl-coach');coach.id='practice-lesson-coach';coach.setAttribute('aria-label','Current practice lesson');
  const launcher=el('section',undefined,'pl-launcher');launcher.id='practice-lesson-launcher';launcher.setAttribute('aria-label','Resume practice guidance');let launcherSignature='';
  let model=null,armed=false,busy=false,minimized=false,epoch=0,identity=null,rendered='',lastDialog=null,stopped=false,nextRead=0,activeRead=0;
  const allowed=()=>!!getContext()?.state?.staff?.current&&privateViewAllowed(getContext()?.state,{capability:'counter'})&&document.body.dataset.staffEntryRequired!=='true';
  const key=()=>privateViewIdentity(getContext()?.state),current=(seq,binding)=>!stopped&&seq===epoch&&binding===key()&&allowed();
  const button=(text,fn,id)=>{const b=el('button',text,'secondary-button');b.type='button';if(id)b.id=id;b.addEventListener('click',fn);return b;};
  const tooltips=initPracticeTooltips({getProgress:()=>armed?model?.progress:null,isAllowed:allowed});

  let loadFailed=false;
  function hintButton(id){
    const label=id==='practice-shelf-hints'?'Walkthrough hints':'Hints';
    const toggle=button('',()=>{
      tooltips.setEnabled(!tooltips.isEnabled());
      for(const area of [shelf,coach,launcher]){
        const other=area.querySelector('[data-practice-hints]');
        if(other)updateHintToggle(other);
      }
    },id);
    toggle.dataset.practiceHints=label;
    updateHintToggle(toggle);
    return toggle;
  }
  function updateHintToggle(toggle){
    const on=tooltips.isEnabled();
    toggle.textContent=toggle.dataset.practiceHints+(on?': On':': Off');
    toggle.setAttribute('aria-pressed',String(on));
  }
  function compactState(toggle){
    coach.classList.toggle('is-minimized',minimized);
    toggle.textContent=minimized?'Expand guide':'Compact';
    toggle.setAttribute('aria-expanded',String(!minimized));
  }
  function progressStatus(){
    const status=el('span',loadFailed?'Practice progress could not load.':'Loading practice progress…','pl-progress-pill');
    status.setAttribute('role','status');
    if(loadFailed)status.append(button('Retry',()=>{
      loadFailed=false;
      renderShelf();
      position();
      void refresh();
    }));
    return status;
  }
  const canResume=()=>model?.progress.active&&!model.progress.complete;

  function renderLauncher(){
    const signature=JSON.stringify([identity,model?.progress.active,model?.progress.complete,busy,loadFailed]);
    if(signature===launcherSignature)return;
    launcherSignature=signature;
    launcher.replaceChildren(el('strong','Practice mode'));
    if(!model)launcher.append(progressStatus());
    if(canResume()){
      const resume=button('Continue '+model.progress.title,()=>command('resume',model.progress.active),'practice-lesson-resume');
      resume.disabled=busy;
      launcher.append(resume);
    }
    const hintToggle=hintButton('practice-hints-toggle-paused');
    launcher.append(hintToggle);
    const choices=el('details');
    choices.append(el('summary','Choose a practice lesson'));
    for(const lesson of PRACTICE_LESSONS){
      const choice=button(lesson.title,()=>command(canResume()&&model.progress.active===lesson.id?'resume':'start',lesson.id));
      choice.dataset.practiceLesson=lesson.id;
      choice.disabled=busy||!model;
      choices.append(choice);
    }
    launcher.append(choices);
  }

  function position(){
    const dialogs=[...document.querySelectorAll('#register-dialog[open],#ms-dialog[open]')],target=lastDialog?.open?lastDialog:dialogs.at(-1),parent=target||banner;
    if(!allowed()){coach.remove();launcher.remove();tooltips.update();return;}
    const heading=target?.querySelector(':scope > .dialog-heading,:scope > .ms-heading');
    if(!armed||!model?.progress.active){
      coach.remove();
      if(target){
        renderLauncher();
        if(launcher.parentElement!==target){if(heading)heading.after(launcher);else target.prepend(launcher);}
      }else launcher.remove();
      tooltips.update();
      return;
    }
    launcher.remove();
    if(coach.parentElement!==parent){if(heading)heading.after(coach);else parent.prepend(coach);}
    coach.classList.toggle('is-in-dialog',!!target);
    coach.classList.toggle('is-minimized',minimized);
    coach.style.setProperty('--pl-heading-height',(heading?.offsetHeight||0)+'px');
    const next=coach.querySelector('#practice-lesson-open'),action=model.progress.action;
    if(next)next.hidden=!!target&&(['register','new-sale'].includes(action)&&target.id==='register-dialog'&&!!document.getElementById('register-search'));
    const stopButton=coach.querySelector('#practice-lesson-stop');if(stopButton?.disabled)stopButton.disabled=false;
    const fill=coach.querySelector('#practice-lesson-fill');if(fill)fill.hidden=!document.querySelector(model.progress.active==='package'?'#ms-receive-tracking':'#ms-lease-name');
    tooltips.update();
  }

  function renderShelf(){
    shelf.replaceChildren();
    const doneCount=(model?.progress.done||[]).length;
    const heading=el('div',undefined,'pl-shelf-title');
    heading.append(icon('practice',24),el('h2','Interactive practice lessons'));
    if(allowed()){
      const progressBadge=model?el('span',`${doneCount} of ${PRACTICE_LESSONS.length} completed`,'pl-progress-pill'):progressStatus();
      const hintBtn=hintButton('practice-shelf-hints');
      heading.append(progressBadge,hintBtn);
    }
    shelf.append(heading,el('p',allowed()?'Pick a real-world counter scenario below, or try a practice shipment. Live hints highlight each button and stay out of your way inside Register and Mailboxes.':'Sign in with the practice employee PIN to try a guided lesson.','field-hint'));
    const cards=el('div',undefined,'pl-cards');
    for(const lesson of PRACTICE_LESSONS){
      const done=model?.progress.done.includes(lesson.id),resume=model?.progress.active===lesson.id&&!done;
      const b=button('',()=>command(resume?'resume':'start',lesson.id),'practice-lesson-'+lesson.id);
      if(done)b.classList.add('is-done');
      if(resume)b.classList.add('is-active');
      b.append(icon(done?'check':lesson.icon,22),el('span',(resume?'Continue: ':done?'Try again: ':'')+lesson.title),el('small',lesson.time));
      b.disabled=busy||!allowed()||!model;
      cards.append(b);
    }
    shelf.append(cards);
  }

  function maskReply(){epoch++;activeRead=0;busy=false;armed=false;minimized=false;model=null;loadFailed=false;rendered='';launcherSignature='';coach.remove();launcher.remove();renderShelf();tooltips.update();void refreshContext({invalidateQuotes:false}).catch(()=>{});}
  async function verifyReply(value,seq,binding){const fresh=await api('/api/staff/state',undefined,'GET');if(!current(seq,binding))return false;const local=getContext()?.state?.staff,viewer=value?.viewer,p=fresh?.current;if(!viewer||!p||p.id!==viewer.id||p.signInKey!==viewer.signInKey||p.role!==viewer.role||(fresh.permissionPolicy?.revision??null)!==viewer.policyRevision||local?.current?.id!==viewer.id||local.current.signInKey!==viewer.signInKey||local.current.role!==viewer.role||(local.permissionPolicy?.revision??null)!==viewer.policyRevision){maskReply();return false;}return true;}
  function sampleFill(){const values=model?.progress.active==='package'?{'ms-receive-tracking':model.samples.trackingNumber,'ms-receive-carrier':'ups','ms-receive-name':'Sample Customer','ms-receive-phone':'2095550111','ms-receive-shelf':'PRACTICE A1'}:{'ms-lease-mailbox':model.samples.mailboxId,'ms-lease-name':'Sample Customer','ms-lease-phone':'2095550111','ms-lease-address':'10 Sample Lane, Modesto CA 95354'};let count=0;for(const[id,value]of Object.entries(values)){const n=document.getElementById(id);if(n&&!n.disabled&&!n.readOnly){n.value=value;n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}));count++;}}announce(count?'Sample text filled. Review the form and choose any required sample confirmations yourself.':'Open the receive or rental form first.');tooltips.update();}
  async function openTask(action){if(!allowed()||!model)return;if(document.querySelector('#register-dialog[aria-busy="true"],#ms-dialog[aria-busy="true"]')){announce('Wait for the current practice save before opening another task.');return;}const p=model.progress;if(action==='confirm-closed'){if(document.getElementById('register-dialog')?.open){announce('Use Close at the top of the Register first. Your sale stays saved.');return;}return command('closed');}if(action==='resume-sale')return openRegister?.({cartId:p.unfinishedCartId});if(action==='new-sale')return openRegister?.({newSale:true});if(action==='register')return openRegister?.(p.active==='cash'&&p.cashCartId?{cartId:p.cashCartId}:{newSale:true});if(action==='packages')return openMail?.(p.packageId?{packageId:p.packageId}:{});if(action==='mailboxes')return openMail?.(p.leaseId?{leaseId:p.leaseId}:{tab:'mailboxes'});}

  function renderCoach(){
    const p=model?.progress;
    if(!armed||!p?.active){coach.remove();tooltips.update();return;}
    const signature=JSON.stringify([p,model.samples,busy]);
    if(signature===rendered){position();return;}
    rendered=signature;
    coach.replaceChildren();
    const heading=el('div',undefined,'pl-coach-heading'),title=el('div',undefined,'pl-coach-title');
    title.append(icon(p.complete?'check':p.icon,22),el('strong',p.title),el('span',p.complete?'Practice complete':'Practice only','pl-badge'));

    const controls=el('div',undefined,'pl-coach-controls');
    const hintBtn=hintButton('practice-lesson-hints');
    const compactBtn=button('',()=>{minimized=!minimized;compactState(compactBtn);},'practice-lesson-toggle-size');
    compactBtn.setAttribute('aria-controls','practice-lesson-instruction practice-lesson-body');
    compactState(compactBtn);
    const close=button('Stop lesson',()=>{const old=model;armed=false;minimized=false;epoch++;activeRead=0;busy=false;coach.remove();renderShelf();tooltips.update();if(old&&allowed()){const seq=epoch,binding=key();void api('/api/practice/lessons',{action:'stop',expectedRevision:old.progress.revision}).catch(()=>{}).finally(()=>{if(current(seq,binding))void refresh();});}},'practice-lesson-stop');
    controls.append(hintBtn,compactBtn,close);
    heading.append(title,controls);
    coach.append(heading);

    const instruction=el('p',p.instruction,'pl-instruction');
    instruction.id='practice-lesson-instruction';
    instruction.tabIndex=-1;
    instruction.setAttribute('role','status');
    coach.append(instruction);

    const detailsWrap=el('div',undefined,'pl-coach-body');
    detailsWrap.id='practice-lesson-body';
    const actions=el('div',undefined,'pl-actions'),labels={register:'Open the Register','new-sale':'Start a sample sale','resume-sale':'Reopen my original sample sale','confirm-closed':'I closed it — continue',packages:p.packageId?'Open my sample package':'Open Incoming packages',mailboxes:p.leaseId?'Open my sample rental':'Open Mailboxes'};
    if(p.action){const next=button(labels[p.action],()=>openTask(p.action).catch(error=>announce(error.message)),'practice-lesson-open');next.classList.add('primary-button');next.disabled=busy;actions.append(next);}
    if(['items','cash'].includes(p.active)){actions.append(el('span','Practice tape $1.00 + Practice marker $2.00','pl-example'));if(p.active==='cash')actions.append(button('Start another sample sale',()=>openRegister?.({newSale:true}),'practice-lesson-new-sale'));}
    if(p.active==='package'||p.active==='mailbox'){const fill=button('Fill sample text',sampleFill,'practice-lesson-fill');fill.disabled=busy;actions.append(fill,el('span',p.active==='package'?'Tracking: '+model.samples.trackingNumber+' · Sample Customer · Shelf PRACTICE A1':'Sample mailbox 101 · $5.00 a month · Sample Customer','pl-example'));}
    if(actions.childElementCount)detailsWrap.append(actions);
    if(p.action==='confirm-closed')detailsWrap.append(el('p','This navigation step is confirmed by you. It is not a physical equipment check.','field-hint'));
    if(p.active==='mailbox')detailsWrap.append(el('p','Sample paperwork only. Practice does not verify identity documents or certify mailbox compliance.','field-hint'));
    const more=el('details',undefined,'pl-more');more.append(el('summary','Choose another lesson'));
    for(const lesson of PRACTICE_LESSONS){const b=button(lesson.title,()=>command(model?.progress.active===lesson.id?'resume':'start',lesson.id));b.disabled=busy;more.append(b);}
    const disclosures=el('div',undefined,'pl-disclosures');
    if(['items','cash','unfinished'].includes(p.active)){const codes=el('details',undefined,'pl-more');codes.append(el('summary','Sample barcodes to type or scan'),el('p','PRACTICE-TAPE · $1.00   |   PRACTICE-MARKER · $2.00','pl-example'));disclosures.append(codes);}
    disclosures.append(more);
    detailsWrap.append(disclosures);
    coach.append(detailsWrap);
    position();
  }

  function syncIdentity(){const next=key();if(next!==identity||!allowed()){if(identity!==next||armed||model){identity=next;epoch++;activeRead=0;armed=false;minimized=false;model=null;loadFailed=false;busy=false;rendered='';launcherSignature='';coach.remove();launcher.remove();renderShelf();tooltips.update();}return false;}return true;}
  async function refresh(){
    if(stopped||!allowed()||busy||activeRead||loadFailed)return;
    syncIdentity();
    const seq=epoch,binding=key(),read=++nextRead;
    activeRead=read;
    try{
      const value=await api('/api/practice/lessons',undefined,'GET');
      if(!current(seq,binding)||activeRead!==read||!await verifyReply(value,seq,binding)||activeRead!==read)return;
      const changed=JSON.stringify(model)!==JSON.stringify(value);
      model=value;
      if(changed){renderShelf();renderCoach();position();}
    }catch(error){
      if(current(seq,binding)&&activeRead===read){
        if([401,403].includes(error.status)||error.code?.startsWith('STAFF_'))maskReply();
        else if(!model){loadFailed=true;renderShelf();position();}
        else announce(error.message);
      }
    }finally{if(activeRead===read)activeRead=0;}
  }

  async function command(action,lessonId){
    if(!allowed()||busy||!model)return;
    const trigger=document.activeElement;
    const guideFocus=[shelf,launcher,coach].some(area=>area.contains(trigger));
    activeRead=0;
    const seq=epoch,binding=key();
    let accepted=false;
    busy=true;
    renderShelf();
    renderCoach();
    try{
      const latest=await api('/api/practice/lessons',undefined,'GET');
      if(!current(seq,binding)||!await verifyReply(latest,seq,binding))return;
      model=latest;
      const value=await api('/api/practice/lessons',{action,...(lessonId?{lessonId}:{}),expectedRevision:model.progress.revision});
      if(!current(seq,binding)||!await verifyReply(value,seq,binding))return;
      model=value;
      armed=true;
      minimized=false;
      rendered='';
      tooltips.resetDismissed();
      accepted=true;
    }catch(error){
      if(current(seq,binding)){
        if([401,403].includes(error.status)||error.code?.startsWith('STAFF_'))maskReply();
        else{model=null;announce(error.message);}
      }
    }finally{
      if(current(seq,binding)){
        busy=false;
        renderShelf();
        renderCoach();
        if(!model)void refresh();
        if(accepted&&guideFocus&&(document.activeElement===document.body||document.activeElement===trigger)){
          coach.querySelector('#practice-lesson-instruction')?.focus();
        }
      }
    }
  }
  const changed=()=>{syncIdentity();position();if(allowed())void refresh();};for(const name of ['shipsimple:state','shipsimple:staff','shipsimple:manager'])document.addEventListener(name,changed);
  const toggled=event=>{if(event.target?.matches?.('#register-dialog,#ms-dialog')&&event.target.open)lastDialog=event.target;syncIdentity();position();};document.addEventListener('toggle',toggled,true);
  const observer=new MutationObserver(()=>{syncIdentity();position();if(allowed()&&!model)void refresh();});observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['open','disabled','data-staff-entry-required','data-counter-step']});
  const timer=setInterval(()=>{syncIdentity();if(armed||!model)void refresh();},800);
  identity=key();renderShelf();void refresh();window.addEventListener('resize',position);
  return {stop(){stopped=true;epoch++;clearInterval(timer);observer.disconnect();tooltips.stop();coach.remove();launcher.remove();for(const name of ['shipsimple:state','shipsimple:staff','shipsimple:manager'])document.removeEventListener(name,changed);document.removeEventListener('toggle',toggled,true);window.removeEventListener('resize',position);}};
}
