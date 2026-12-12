import {STAFF_CAPABILITIES,STAFF_PRESETS,STAFF_ROLE_LABELS,staffPermissions} from './staff-policy-core.mjs';
import {icon} from './counter-icons.mjs';

const taskGroups=[
  ['Counter work',['counter','discounts','refunds','customer_admin','printer_test']],
  ['Stock and deliveries',['catalog','inventory_receive','stock_count']],
  ['Money and oversight',['cash_management','reports','cost_view','approve_actions']]
];
const taskNotes={
  customer_admin:'Counter access required. Forwarding must still be a draft.',
  catalog:'Opening stock orders also requires access to count approved deliveries.',
  printer_test:'Uses this register’s saved, verified printer. The owner manages setup.',
  reports:'Square deposits and carrier bills use the owner PIN.',
  cost_view:'Shows purchase costs and margins.',
  approve_actions:'Use your own PIN for another employee’s action above the limit.'
};
// Neither changing the job nor pointing out a missing task should silently
// add a permission. The server still checks each capability independently.
const requires={customer_admin:'counter',catalog:'inventory_receive'};
const missingTask=(key,permissions)=>requires[key]&&!permissions.includes(requires[key]);
const roleDescriptions={
  counter:'Run the counter and handle routine discounts and refunds.',
  supervisor:'Lead the counter, manage cash and help with stock.',
  shift_lead:'Run the counter, manage cash and approve exceptions.',
  inventory_manager:'Prepare orders, receive deliveries and count stock.',
  bookkeeper:'View and export sales reports.',
  receiving:'Count deliveries against approved orders.'
};
const el=(tag,content,css)=>{
  const node=document.createElement(tag);
  if(content!==undefined)node.textContent=content;
  if(css)node.className=css;
  return node;
};
const preset=role=>STAFF_PRESETS[role]||[];
const matchesPreset=(role,permissions)=>permissions.length===preset(role).length&&permissions.every(key=>preset(role).includes(key));

export function ensureStaffPolicyStyles(){
  if(document.getElementById('staff-policy-visibility'))return;
  const style=el('link');
  style.rel='stylesheet';
  style.id='staff-policy-visibility';
  style.href=new URL('./staff-policy-ui.css',import.meta.url).href;
  document.head.append(style);
}

export function staffPermissionOverview(policy){
  const overview=el('div',undefined,'staff-access-overview');
  const notes=[
    ['customers','Employee PIN',policy?'Staff sign in with their own PIN. Their allowed tasks are ready to use. Staff with approval access use their own PIN to approve another person’s action.':'Staff use their own PIN to sign in. With job permissions enabled, staff can use their allowed tasks and designated staff can approve exceptions.'],
    ['lock','Owner PIN','Use the owner PIN for employee access, prices and tax, account connections, and backup or restore.']
  ];
  for(const [glyph,title,copy] of notes){
    const item=el('div',undefined,'staff-access-note');
    const detail=el('div');
    detail.append(el('strong',title),el('p',copy));
    item.append(icon(glyph,22),detail);
    overview.append(item);
  }
  return overview;
}

export function staffPermissionGuide(){
  const guide=el('details',undefined,'staff-access-disclosure');
  const cards=el('div',undefined,'staff-access-roles');
  for(const [role,label] of Object.entries(STAFF_ROLE_LABELS)){
    const card=el('article',undefined,'staff-access-role');
    const tasks=el('ul');
    for(const key of preset(role))tasks.append(el('li',STAFF_CAPABILITIES[key]));
    card.append(el('strong',label),el('p',roleDescriptions[role]),tasks);
    cards.append(card);
  }
  guide.append(el('summary','See what each job can do'),cards);
  return guide;
}

export function staffPermissionBadge(person,policy){
  const info=el('div',undefined,'staff-access-badges');
  info.append(el('span',STAFF_ROLE_LABELS[person.role],'staff-access-badge'));
  if(policy&&!matchesPreset(person.role,staffPermissions(person,policy)))info.append(el('span','Custom access','staff-access-badge'));
  if(!person.active)info.append(el('span','Sign-in disabled','staff-access-badge'));
  return info;
}

export function staffPermissionEditor({person,role,policy,check,button}){
  const panel=el('section',undefined,'staff-access-editor');
  const heading=el('h4','What this person can do');
  const overview=el('div',undefined,'staff-access-selection');
  const badge=el('span',undefined,'staff-access-badge');
  const granted=el('ul',undefined,'staff-access-granted');
  const choices=el('details',undefined,'staff-access-disclosure');
  const groups=el('div',undefined,'staff-access-groups');
  const inputs=new Map();
  const originalRole=role.value;
  const current=staffPermissions({role:role.value,permissions:person.permissions},policy);
  const changes=el('div',undefined,'staff-access-changes');
  changes.setAttribute('role','status');
  const warning=el('div',undefined,'staff-access-caution staff-access-required');
  warning.setAttribute('role','status');
  const warningText=el('p');
  const showRequired=button('Review required tasks',()=>{
    const enabled=values();
    const first=enabled.find(key=>missingTask(key,enabled));
    if(!first)return;
    choices.open=true;
    const task=inputs.get(requires[first]);
    task.focus({preventScroll:true});
    task.scrollIntoView({block:'center'});
  });
  warning.append(warningText,showRequired);
  const other=Object.keys(STAFF_CAPABILITIES).filter(key=>!taskGroups.some(([,keys])=>keys.includes(key)));
  for(const [title,keys] of [...taskGroups,['Other tasks',other]]){
    const group=el('fieldset',undefined,'staff-access-group');
    group.append(el('legend',title));
    for(const key of keys){
      if(!Object.hasOwn(STAFF_CAPABILITIES,key))continue;
      const choice=check(STAFF_CAPABILITIES[key],'staff-permission-'+key,current.includes(key));
      if(taskNotes[key]){
        const note=el('small',taskNotes[key]);
        note.id='staff-access-note-'+key;
        choice.input.setAttribute('aria-label',STAFF_CAPABILITIES[key]);
        choice.input.setAttribute('aria-describedby',note.id);
        choice.wrap.lastElementChild.append(note);
      }
      inputs.set(key,choice.input);
      group.append(choice.wrap);
    }
    if(group.childElementCount>1)groups.append(group);
  }
  const values=()=>[...inputs].filter(([,input])=>input.checked).map(([key])=>key);
  const restore=button('Restore saved access',()=>{
    role.value=originalRole;
    for(const [key,input] of inputs)input.checked=current.includes(key);
    update();
    role.dispatchEvent(new Event('input',{bubbles:true}));
    role.focus();
  });
  const reset=button('Use job defaults',()=>{
    setDefaults();
    role.dispatchEvent(new Event('input',{bubbles:true}));
    choices.querySelector('summary').focus();
  });
  function update(){
    const enabled=values();
    const defaults=matchesPreset(role.value,enabled);
    badge.textContent=defaults?'Job defaults':'Custom access';
    reset.disabled=defaults;
    const blocked=enabled.filter(key=>missingTask(key,enabled));
    warning.hidden=!blocked.length;
    warningText.textContent=blocked.map(key=>
      '“'+STAFF_CAPABILITIES[key]+'” needs “'+STAFF_CAPABILITIES[requires[key]]+'” before this person can use it.'
    ).join(' ');
    const available=enabled.filter(key=>!blocked.includes(key));
    granted.replaceChildren(...(available.length?available.map(key=>el('li',STAFF_CAPABILITIES[key])):[el('li','Time clock only')]));

    const added=enabled.filter(key=>!current.includes(key));
    const removed=current.filter(key=>!enabled.includes(key));
    const changed=role.value!==originalRole||!!added.length||!!removed.length;
    restore.hidden=!person.id||!changed;
    changes.replaceChildren();
    if(!person.id||!changed)return;
    if(role.value!==originalRole)changes.append(el('p','Job changes from '+STAFF_ROLE_LABELS[originalRole]+' to '+STAFF_ROLE_LABELS[role.value]+'.'));
    for(const [label,keys] of [['Adding',added],['Removing',removed]]){
      if(!keys.length)continue;
      const row=el('p');
      row.append(el('strong',label+' '),keys.map(key=>STAFF_CAPABILITIES[key]).join(' · '));
      changes.append(row);
    }
  }
  function setDefaults(){
    for(const [key,input] of inputs)input.checked=preset(role.value).includes(key);
    update();
  }
  role.addEventListener('change',setDefaults);
  groups.addEventListener('change',update);
  overview.append(heading,badge);
  choices.append(el('summary','Change allowed tasks'),groups,reset);
  panel.append(overview,granted,changes,restore,warning,choices);
  update();
  return {panel,values};
}

const gates={counter:['#station-new-shipment','#station-register','#station-history','#station-mail-services','#station-mailboxes','#station-mail-receive','#station-mail-collect','#station-mail-renew','#station-customers','#station-returns','#package','.quote-sidebar','#station-status','.intro','.workflow'],reports:['#station-reports'],stock_count:['#station-stocktake'],owner:['#station-inventory']};
function addTaskShortcut({id,label,target,glyph,visible}){
  const dock=document.querySelector('#ss3-workspace-dock .ss3-dock-tabs');
  const nav=dock||document.querySelector('.cs-primary-nav')||document.getElementById(target)?.parentElement;
  if(!nav)return;
  let shortcut=document.getElementById(id);
  if(!shortcut){
    const action=document.getElementById(target);
    if(!action)return;
    shortcut=el('button',undefined,'station-nav-button');
    shortcut.id=id;
    shortcut.type='button';
    shortcut.append(icon(glyph,20),label);
    shortcut.addEventListener('click',()=>document.getElementById(target)?.click());
  }
  if(shortcut.parentElement!==nav)nav.append(shortcut);
  shortcut.classList.toggle('ss3-tab-btn',!!dock);
  shortcut.dataset.staffHidden=String(!visible);
  shortcut.hidden=!visible;
}

export function reflectStaffPolicy(state){
  const staff=state?.staff,active=!!staff?.permissionPolicy&&!!staff.current,grants=staff?.permissions||[];
  const jobOnly=active&&!grants.includes('counter');
  const stockOrders=grants.includes('catalog')&&!missingTask('catalog',grants);
  document.body.dataset.staffJobOnly=String(jobOnly);
  for(const [permission,selectors] of Object.entries(gates)){
    for(const node of document.querySelectorAll(selectors.join(','))){
      node.dataset.staffHidden=String(active&&!grants.includes(permission));
    }
  }
  const tools=document.getElementById('station-utilities');
  if(tools)tools.dataset.staffHidden=String(jobOnly);
  for(const node of document.querySelectorAll('#cu-dialog .cu-tabs button'))node.dataset.staffHidden=String(jobOnly&&node.id!=='cu-stock-orders');
  addTaskShortcut({id:'staff-receiving-shortcut',label:'Receive a delivery',target:'cu-stock-orders',glyph:'parcel',visible:active&&grants.includes('inventory_receive')&&!(jobOnly&&grants.includes('catalog'))});
  addTaskShortcut({id:'staff-stock-orders-shortcut',label:'Stock orders',target:'cu-stock-orders',glyph:'stock',visible:jobOnly&&stockOrders});
  addTaskShortcut({id:'staff-reports-shortcut',label:'Sales reports',target:'station-reports',glyph:'chart',visible:jobOnly&&grants.includes('reports')});
  addTaskShortcut({id:'staff-stock-count-shortcut',label:'Count stock',target:'station-stocktake',glyph:'stock',visible:jobOnly&&grants.includes('stock_count')});
  addTaskShortcut({id:'staff-printer-test-shortcut',label:'Check equipment',target:'station-devices',glyph:'printer',visible:jobOnly&&grants.includes('printer_test')});
  let home=document.getElementById('staff-permission-home');
  if(!home){
    home=el('section',undefined,'staff-permission-home');
    home.id='staff-permission-home';
    document.querySelector('main')?.prepend(home);
  }
  home.hidden=!jobOnly;
  if(jobOnly){
    const hasTask=grants.some(key=>['inventory_receive','stock_count','reports','printer_test'].includes(key));
    home.replaceChildren(el('h2','Welcome, '+staff.current.name),el('p',hasTask?'Choose a task above. You can open your time clock from your name at the top.':'Use your time clock from your name at the top, or ask the owner if you need access to another task.'));
  }
  ensureStaffPolicyStyles();
}
