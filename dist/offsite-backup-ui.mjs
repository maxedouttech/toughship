const route='/api/backups/offsite/';

export function initOffsiteBackupUi({container,api,manager,lock}){
  const section=document.createElement('details');
  section.innerHTML=`
    <summary>Keep a copy away from the store</summary>
    <p class="field-hint">Ask your setup person for an offsite WebDAV folder and an app password. ShipSimple sends only the encrypted backup. Keep the separate backup password where you can find it if this PC breaks.</p>
    <p data-offsite-status role="status"></p>
    <form data-offsite-form novalidate>
      <label>Offsite folder address<input name="folder" type="url" autocomplete="off" placeholder="https://" maxlength="1000"></label>
      <label>Folder username<input name="username" autocomplete="off" maxlength="256"></label>
      <label>Folder app password<input name="password" type="password" autocomplete="new-password" maxlength="512"></label>
      <button type="submit" class="secondary-button">Save offsite folder</button>
    </form>
    <div class="dialog-actions" data-offsite-actions hidden>
      <button type="button" class="primary-button" data-offsite-copy>Copy latest backup and check it</button>
      <button type="button" class="secondary-button" data-offsite-disconnect>Disconnect offsite folder</button>
    </div>
    <p class="field-hint">Choose Copy latest backup and check it after a new backup. A verified copy means ShipSimple read back the same file from the folder. Test opening it on a spare PC before relying on it for recovery.</p>`;
  container.after(section);
  const status=section.querySelector('[data-offsite-status]'),form=section.querySelector('form'),actions=section.querySelector('[data-offsite-actions]'),copy=section.querySelector('[data-offsite-copy]'),disconnect=section.querySelector('[data-offsite-disconnect]');
  const {folder,username,password}=form.elements;
  const dialog=section.closest('dialog');
  let generation=0,timer=null,pending=false,parentBusy=false,value=null;
  const valid=own=>generation===own&&dialog?.open&&manager();

  function buttons(){
    const busy=pending||parentBusy||value?.running;
    for(const control of form.elements)control.disabled=busy||!value?.backupConfigured;
    actions.hidden=!value?.folder;
    copy.disabled=busy||!value?.latestBackupAvailable;
    disconnect.disabled=busy;
  }

  function render(next){
    value=next;
    if(document.activeElement!==folder)folder.value=next.folder;
    if(document.activeElement!==username)username.value=next.username;
    const proof=next.checked;
    const last=proof?`${next.current?'Latest backup':'Previous backup'} read back and verified ${new Date(proof.checkedAt).toLocaleString()}. `:'';
    status.textContent=next.running?'Reading back the encrypted backup. You can close this screen and keep working.':next.error?last+next.error:next.folder?last||'Offsite folder saved. Copy a backup to check that it works.':next.backupConfigured?'No offsite folder connected.':'Set up your local backups above first.';
    status.classList.toggle('field-error',!!next.error);
    buttons();
    if(next.running)timer=setTimeout(refresh,3000);
  }

  async function run(action,payload){
    clearTimeout(timer);
    const own=generation;
    if(!valid(own)||pending)return;
    pending=true;buttons();
    try{
      const next=await api(route+action,payload,action==='status'?'GET':'POST');
      if(valid(own))render(next);
    }catch(error){
      if(!valid(own))return;
      if(error.status===401)lock();
      else{status.textContent=error.message||'Could not check the offsite folder. Open this section to try again.';status.classList.add('field-error');}
    }finally{if(valid(own)){pending=false;buttons();}}
  }

  function refresh(){if(section.open)void run('status');}
  section.addEventListener('toggle',()=>{if(section.open)refresh();else clearTimeout(timer);});
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const payload={folder:folder.value.trim(),username:username.value,password:password.value};
    password.value='';
    void run('settings',payload);
  });
  copy.addEventListener('click',()=>void run('copy',{}));
  disconnect.addEventListener('click',()=>void run('settings',{disconnect:true}));
  buttons();
  return {refresh,setParentBusy(busy){parentBusy=busy;buttons();},clear(){
    generation++;clearTimeout(timer);section.open=false;pending=false;value=null;
    for(const input of [folder,username,password])input.value='';
    status.textContent='';buttons();
  }};
}
