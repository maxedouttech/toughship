import {icon} from './counter-icons.mjs';

const GROUPS=Object.freeze([
  {id:'store',title:'Store & prices',icon:'store',copy:'Store address, receipt logo and shipping prices.'},
  {id:'shipping',title:'Carriers & label printer',icon:'printer',copy:'Connect carrier accounts and set up the Zebra printer.'},
  {id:'items',title:'Items, stock & register',icon:'barcode',copy:'Retail items, barcodes, packing prices, stock and tax setup.'},
  {id:'mailboxes',title:'Mailboxes & receiving',icon:'mailbox',copy:'Mailbox numbers, rental prices, renewals and customer paperwork.'},
  {id:'customers',title:'Customers & messages',icon:'customers',copy:'Customer contacts, invoices, service prices and email.'},
  {id:'network',title:'Two registers',icon:'register',copy:'Connect the second PC. Each register keeps its own drawer and Zebra.'},
  {id:'staff',title:'Staff & access',icon:'shield',copy:'Staff sign-in, permissions and time records.'},
  {id:'records',title:'Backups & reports',icon:'backup',copy:'Keep a spare copy of store records and open business reports.'},
  {id:'display',title:'Screen & help',icon:'help',copy:'Screen colors, larger controls, number pad and practice.'}
]);
const $=id=>document.getElementById(id);
const el=(tag,text,css)=>{const value=document.createElement(tag);if(text!==undefined)value.textContent=text;if(css)value.className=css;return value;};
const setButtonText=(button,text)=>{if(!button||button.textContent.trim()===text)return;const label=button.querySelector('.ss-icon-label');if(label){if(label.textContent!==text)label.textContent=text;}else{const svg=button.querySelector(':scope > svg');button.replaceChildren();if(svg)button.append(svg);button.append(document.createTextNode(text));}};
let initialized;

// Presentation only. Existing forms, buttons, event handlers and permission checks stay in use.
export function initSettingsNavigation({getContext=()=>({})}={}){
  if(initialized)return initialized;
  const manager=$('manager-dialog'),settings=$('manager-settings');if(!manager||!settings)return null;
  const stylesheet=el('link');stylesheet.rel='stylesheet';stylesheet.href=new URL('./settings-navigation.css',import.meta.url).href;document.head.append(stylesheet);
  manager.classList.add('settings-hub');
  const layout=el('div',undefined,'settings-layout'),nav=el('nav',undefined,'settings-category-nav'),content=el('div',undefined,'settings-category-content'),footer=el('footer',undefined,'settings-hub-footer');
  nav.setAttribute('aria-label','Store setting categories');content.id='settings-category-content';
  const panels=new Map(),buttons=new Map(),owners=new WeakMap(),routed=new WeakSet();let active='overview',queued=false,lastOpen=false;
  const overview=el('section',undefined,'settings-category-panel settings-overview');overview.id='settings-panel-overview';overview.tabIndex=-1;
  const homeTitle=el('h3','What would you like to set up?');homeTitle.id='settings-overview-title';overview.setAttribute('aria-labelledby',homeTitle.id);overview.append(homeTitle,el('p','Choose one area below. Your settings stay in place when you switch areas.','settings-category-intro'));
  const cards=el('div',undefined,'settings-overview-cards');overview.append(cards);panels.set('overview',overview);content.append(overview);
  function select(id,{focus=false}={}){if(!panels.has(id))id='overview';active=id;for(const[key,panel]of panels)panel.hidden=key!==id;for(const[key,button]of buttons){button.classList.toggle('is-current',key===id);if(key===id)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');}content.scrollTop=0;if(focus)panels.get(id).focus({preventScroll:true});}
  function makeNav(id,title,name){const b=el('button',undefined,'settings-category-button');b.type='button';b.id='settings-category-'+id;b.setAttribute('aria-controls','settings-panel-'+id);b.append(icon(name,22),el('span',title));b.addEventListener('click',()=>select(id));buttons.set(id,b);nav.append(b);return b;}
  makeNav('overview','Settings home','settings');
  for(const group of GROUPS){const panel=el('section',undefined,'settings-category-panel');panel.id='settings-panel-'+group.id;panel.tabIndex=-1;panel.hidden=true;const h=el('h3',group.title,'settings-category-title');h.id='settings-title-'+group.id;panel.setAttribute('aria-labelledby',h.id);panel.append(h,el('p',group.copy,'settings-category-intro'));panels.set(group.id,panel);content.append(panel);makeNav(group.id,group.title,group.icon);const card=el('button',undefined,'settings-overview-card');card.type='button';card.id='settings-card-'+group.id;card.append(icon(group.icon,30),el('strong',group.title),el('span',group.copy));card.addEventListener('click',()=>select(group.id,{focus:true}));cards.append(card);}
  layout.append(nav,content);
  const lock=$('manager-lock');if(lock)footer.append(lock);footer.append(el('p','Close settings to return to the counter. Owner access locks when you close.','settings-footer-note'));
  const old=[...settings.children].filter(child=>child!==lock);settings.append(layout,footer);
  const has=(node,selector)=>node.matches?.(selector)||node.querySelector?.(selector);
  function groupFor(node){
    if(has(node,'#store-form,.pricing-shortcut,#receipt-branding-settings'))return 'store';
    if(has(node,'#easypost-setup,#shipping-setup,.connection-settings,#enable-delivery-check,#mode-select,#quote-entry,#dhl-auto-sync,.counter-connection-details,.carrier-section-actions,.connection-note'))return 'shipping';
    if(has(node,'.counter-packing-settings,.register-manager-shortcut,#manager-retail-inventory,#manager-stock-orders,#manager-items,#manager-inventory'))return 'items';
    if(has(node,'#manager-mail-services,#manager-mailbox-forms,#manager-mailbox-id-report,#manager-mailbox-setup'))return 'mailboxes';
    if(has(node,'#manager-customers,#manager-customer-import,#manager-notifications'))return 'customers';
    if(has(node,'#manager-store-network'))return 'network';
    if(has(node,'#manager-staff'))return 'staff';
    if(has(node,'#counter-display-preferences,#counter-practice'))return 'display';
    return 'records';
  }
  function revealFor(node){const id=owners.get(node);if(id)select(id);}
  function add(node,id=groupFor(node)){
    if(!node||routed.has(node))return;routed.add(node);owners.set(node,id);panels.get(id).append(node);
    // Old setup shortcuts scroll their target after opening settings. Reveal that target's category first.
    if(typeof node.scrollIntoView==='function'){const native=node.scrollIntoView;node.scrollIntoView=function(options){revealFor(node);return native.call(node,options);};}
    node.addEventListener('invalid',()=>revealFor(node),true);
  }
  function launcher(id,group,copy){const button=$(id);if(!button||routed.has(button))return;const card=el('section',undefined,'settings-launcher');if(copy)card.append(el('p',copy,'settings-launcher-copy'));card.append(button);routed.add(button);add(card,group);}
  function route(node){
    if(!node||node===layout||node===footer||node===lock||routed.has(node))return;
    if(node.id==='manager-readiness'){overview.insertBefore(node,cards);routed.add(node);return;}
    if(node.id==='counter-settings'){
      const privacy=node.querySelector('#address-preferences-form');if(privacy){const section=el('section',undefined,'settings-address-help');section.append(el('h3','Address suggestions'),privacy);add(section,'shipping');}
      const remove=node.querySelector('#remove-selected-customer');if(remove){const section=el('section');section.append(remove);add(section,'customers');}
      const shared=node.querySelector('#counter-settings-status');if(shared){shared.classList.add('settings-global-status');content.prepend(shared);}
      const heading=node.querySelector(':scope > h3');if(heading)heading.textContent='Saved box sizes';const duplicate=node.querySelector(':scope > h4');if(duplicate?.textContent==='Saved outside box sizes')duplicate.remove();add(node,'items');return;
    }
    if(node.matches('.connection-settings')){const advanced=el('details',undefined,'settings-advanced');advanced.append(el('summary','Advanced: direct carrier connections'),node);add(advanced,'shipping');routed.add(node);return;}
    if(node.id==='simple-counter-tools'){
      for(const child of [...node.children])if(child.tagName!=='SUMMARY')route(child);
      node.remove();routed.add(node);return;
    }
    if(has(node,'#manager-counter-utilities')){
      launcher('manager-counter-utilities','items','Print handling labels and manage store label tools.');
      launcher('manager-stock-orders','items','Order from suppliers and count received stock.');
      launcher('manager-label-designer','items','Make a label for a store item or shelf.');
      launcher('manager-carrier-paperwork','shipping','Prepare carrier paperwork for ready shipments.');
      launcher('manager-bookkeeper-export','records','Download records for the bookkeeper.');
      launcher('manager-shipping-overview','records','Review shipping sales and carrier costs.');
      routed.add(node);node.remove();return;
    }
    if(node.matches('.shipment-history-strip,.counter-primary-nav')){node.classList.add('settings-occasional-tools');}
    add(node);
  }
  old.forEach(route);
  // These operator tools remain available in Help without owner access. Settings only points to them.
  const displayLink=el('button','Open screen colors & controls','secondary-button');displayLink.type='button';displayLink.id='settings-open-display';displayLink.addEventListener('click',()=>{$('help-button')?.click();$('counter-display-preferences')?.scrollIntoView({block:'start'});});
  const practiceLink=el('button','Open the practice workspace','secondary-button');practiceLink.type='button';practiceLink.id='settings-open-practice';practiceLink.addEventListener('click',()=>$('open-practice')?.click());
  const displayHelp=el('p','Screen preferences and practice are also available without unlocking settings: choose Help & practice in More tools.','field-hint');panels.get('display').append(displayLink,practiceLink,displayHelp);
  function finishLabels(){setButtonText($('settings-button'),'Store settings');setButtonText($('help-button'),'Help & practice');setButtonText($('station-utilities'),'Labels & tools');const title=$('manager-title');if(title&&title.textContent!=='Store settings')title.textContent='Store settings';}
  // Some original tool handlers stop the click at the button. Close the menu consistently anyway.
  document.addEventListener('click',event=>{const more=$('fast-more-tools');if(more&&event.target instanceof Element&&event.target.closest('#fast-more-tools button'))queueMicrotask(()=>{more.open=false;});},true);
  function sync(){finishLabels();const state=getContext()?.state,initial=!!state&&!state.manager?.configured;if(initial&&active!=='store')select('store');if(manager.open&&!lastOpen){content.scrollTop=0;nav.scrollTop=0;if(!initial)select('overview');}lastOpen=manager.open;}
  function ingest(){queued=false;for(const node of [...settings.children,...footer.children])if(node!==layout&&node!==footer&&node!==lock&&!node.matches('.settings-footer-note'))route(node);sync();}
  const queue=()=>{if(!queued){queued=true;queueMicrotask(ingest);}};
  const settingsObserver=new MutationObserver(records=>{if(records.some(record=>(record.target===settings||record.target===footer)&&record.addedNodes.length))queue();});settingsObserver.observe(settings,{childList:true,subtree:true});
  const visibility=new MutationObserver(sync);visibility.observe(manager,{attributes:true,attributeFilter:['open']});
  for(const event of ['shipsimple:manager','shipsimple:state'])document.addEventListener(event,sync);
  document.addEventListener('shipsimple:settings-section',event=>{const target=event.detail?.id&&$(event.detail.id);if(!target)return;const panel=target.closest('.settings-category-panel');if(panel)select(panel.id.replace('settings-panel-',''));});
  manager.addEventListener('close',()=>{lastOpen=false;select(getContext()?.state?.manager?.configured?'overview':'store');});
  select('overview');sync();

  function decorate(dialog){if(!(dialog instanceof HTMLDialogElement))return;const heading=[...dialog.children].find(child=>child.matches('.dialog-heading,header,[class$="-heading"]'))||dialog.querySelector(':scope > form > .dialog-heading');if(!heading||!heading.querySelector('button'))return;dialog.classList.add('easy-dialog');heading.classList.add('easy-dialog-heading');for(const button of heading.querySelectorAll('button')){const text=button.textContent.trim();if(text==='×'||text==='✕')setButtonText(button,'Close');}}
  for(const dialog of document.querySelectorAll('dialog'))decorate(dialog);
  const dialogObserver=new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes){if(!(node instanceof Element))continue;if(node.matches('dialog'))decorate(node);for(const dialog of node.querySelectorAll('dialog'))decorate(dialog);if(record.target instanceof Element){const dialog=record.target.closest('dialog');if(dialog&&!dialog.classList.contains('easy-dialog'))decorate(dialog);}}});dialogObserver.observe(document.body,{childList:true,subtree:true});
  initialized={select,openSection(id){const node=$(id),panel=node?.closest('.settings-category-panel');if(panel)select(panel.id.replace('settings-panel-',''));},groups:GROUPS.map(group=>({...group}))};return initialized;
}
