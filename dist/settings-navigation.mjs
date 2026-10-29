import {icon} from './counter-icons.mjs';

const GROUPS=Object.freeze([
 {id:'store',title:'Store details',icon:'store',copy:'Store address, receipt logo, prices and screen size.'},
 {id:'shipping',title:'Shipping & printer',icon:'printer',copy:'Zebra printer, shipping accounts and rate options.'},
 {id:'items',title:'Items & register',icon:'barcode',copy:'Products, barcodes, packing prices and tax.'},
 {id:'mailboxes',title:'Mailboxes & customers',icon:'mailbox',copy:'Mailbox prices, renewals, customer records and email.'},
 {id:'staff',title:'Staff & registers',icon:'shield',copy:'Staff PINs, time clock, registers and devices.'},
 {id:'records',title:'Backups & reports',icon:'backup',copy:'Backups, sales reports and bookkeeping.'}
]);
const $=id=>document.getElementById(id);
const el=(tag,text,css)=>{const value=document.createElement(tag);if(text!==undefined)value.textContent=text;if(css)value.className=css;return value;};
const words=value=>String(value).toLocaleLowerCase('en-US').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const setButtonText=(button,text)=>{if(!button||button.textContent.trim()===text)return;const label=button.querySelector('.ss-icon-label');if(label)label.textContent=text;else{const svg=button.querySelector(':scope > svg');button.replaceChildren();if(svg)button.append(svg);button.append(document.createTextNode(text));}};
// Existing live nodes and their original handlers are retained.
const DEFINITIONS=[
 ['#store-form','store-details','Store name, address & shipping prices','store','Change store details, markup or the extra shipment fee.','address zip phone contact markup percentage 20 pickup business'],
 ['#receipt-branding-settings','receipt-logo','Receipt logo','store','Choose, preview or remove the logo on receipts.','image picture jpg png branding'],
 ['#manager-message-templates','message-templates','Ready-made emails & receipt messages','store','Preview ready-to-use wording, customize it or return to the defaults.','email receipt template templates message wording greeting closing footer default'],
 ['.pricing-shortcut','shipping-prices','Shipping price rules','shipping','Set prices by carrier or service.','markup margin profit minimum discount'],
 ['#shipping-setup','shipping-printer','Zebra label printer','shipping','Choose this PC’s printer and check a test label.','print zd421 usb bluetooth dpi 4x6'],
 ['#easypost-setup','automatic-shipping','Automatic shipping rates & labels','shipping','Connect approved carrier accounts for automatic shipping.','easypost fedex ups dhl usps account api'],
 ['.connection-settings','advanced-carriers','Advanced carrier connections','shipping','Direct carrier credentials for an existing integration.','api key password fedex ups usps dhl',true],
 ['#address-preferences-form','address-suggestions','Address suggestions','shipping','Choose how address suggestions work.','autocomplete autofill typing city zip privacy'],
 ['#enable-delivery-check','delivery-checks','Address checks & tracking','shipping','Choose delivery address checks and tracking updates.','validation residential status'],
 ['.counter-connection-details','browser-helper','Browser helper options','shipping','Options for using existing carrier websites.','login website auto import quote',true],
 ['#search-mode','rate-mode','Rate comparison mode','shipping','Choose the existing rate-comparison option.','compare auto manual',true],
 ['.carrier-section-actions','carrier-shortcuts','Carrier website tools','shipping','Browser helper and package-detail shortcuts.','copy website login',true,'form'],
 ['.connection-note','connection-help','Carrier connection help','shipping','Open the existing carrier connection help.','website manual',true],
 ['.counter-packing-settings','packing-prices','Packing materials & labor prices','items','Add, change or remove packing charges.','box tape bubble wrap packing price labor'],
 ['#counter-settings','box-sizes','Saved box sizes & barcodes','items','Save the outside sizes of the boxes you use.','packaging dimensions measurements barcode'],
 ['.register-manager-shortcut','register-setup','Register tax & payments','items','Set tax rates, payment types and receipt text.','sales exempt cash check till receipt footer'],
 ['#manager-retail-inventory','inventory','Items & stock','items','Add products, categories, barcodes or import a spreadsheet.','retail inventory csv template sticker label quantity stock'],
 ['#manager-counter-utilities','handling-labels','Print handling labels','items','Print Fragile, This side up or a custom note.','sticker note label'],
 ['#manager-stock-orders','supplier-orders','Supplier orders & deliveries','items','Order supplies and count stock when it arrives.','purchase stock receive supplier'],
 ['#manager-label-designer','label-designer','Design a custom label','items','Make a store or shelf label.','label shelf design'],
 ['#manager-mail-services','mailbox-setup','Mailbox numbers & rental prices','mailboxes','Set up mailbox sizes, prices and subscriptions.','rent subscription lease renew receiving package'],
 ['#manager-mailbox-forms','mailbox-forms','Mailbox customer paperwork','mailboxes','Prepare a Form 1583 draft for review.','usps form 1583 customer identity'],
 ['#manager-mailbox-id-report','mailbox-id','Mailbox ID review dates','mailboxes','Check customer identification review dates.','identity expiry compliance'],
 ['#manager-customers','customer-accounts','Customer accounts & service prices','mailboxes','Manage customers, invoices and service prices.','billing invoice balance service'],
 ['#manager-customer-import','customer-import','Import or export customers','mailboxes','Use a spreadsheet to move customer contacts.','csv spreadsheet addressbook contact'],
 ['#manager-notifications','customer-email','Customer email','mailboxes','Set up customer messages and email.','notification smtp message'],
 ['#remove-selected-customer','remove-customer','Remove a saved customer','mailboxes','Review the selected saved customer before removing it.','delete forget contact privacy',true,'form'],
 ['#manager-staff','staff-setup','Staff names, PINs & hours','staff','Add staff, choose access and review time records.','time clock sign in password pin permissions employees'],
 ['#manager-store-network','two-registers','Add or rename registers','staff','Connect more PCs to the shared store. Each keeps its own drawer and Zebra.','network wifi hub pc pair computer two multi registers station'],
 ['#manager-device-check','device-check','Check this register’s devices','staff','Check the scanner, printers and cash drawer beside this PC.','hardware device scanner barcode zebra receipt printer drawer test'],
 ['#manager-bookkeeper-export','bookkeeping','Bookkeeping export','records','Download records for the bookkeeper.','accounting csv tax report'],
 ['#manager-report-hub','report-hub','Reports & item sales','records','See item sales, refunds, stock history and totals for each register.','reports retail product item barcode sales units discount tax refund inventory stock movement daily register'],
 ['#manager-shipping-overview','shipping-reports','Shipping sales & costs','records','Review shipping sales and carrier costs.','profit margin report'],
 ['#manager-carrier-paperwork','carrier-paperwork','Carrier pickup paperwork','records','Prepare the paperwork for packages being collected by a carrier.','manifest closeout pickup scan sheet'],
 ['.counter-manager-tools','backups','Backups & restore','records','Save a spare copy or recover store records.','backup recovery password encrypted restore'],
 ['#local-reports-button','shipment-reports','Shipment reports','records','Review the saved shipment reports.','report shipping'],
 ['.shipment-history-strip','shipment-history','Saved shipments','records','Find a shipment in the saved history.','history tracking search'],
 ['.counter-primary-nav','counter-shortcuts','Other counter shortcuts','records','The existing shipment and package shortcuts.','new shipment packages find',true,'form'],
 ['#manager-readiness','store-check','Check store setup','store','Review what still needs to be set up.','readiness checklist start'],
 ['#settings-open-display','screen-display','Screen size & colors','store','Choose larger controls or a different screen color.','display text big font dark light contrast'],
 ['#settings-open-practice','practice','Practice using ShipSimple','store','Try the counter with temporary sample records.','help training demo learn']
];
let initialized;
export function initSettingsNavigation({getContext=()=>({})}={}){
 if(initialized)return initialized;
 const manager=$('manager-dialog'),settings=$('manager-settings');if(!manager||!settings)return null;
 const sheet=el('link');sheet.rel='stylesheet';sheet.href=new URL('./settings-navigation.css',import.meta.url).href;document.head.append(sheet);manager.classList.add('settings-hub');
 const close=$('manager-close'),lock=$('manager-lock'),old=[...settings.children].filter(node=>node!==lock),footer=el('footer',undefined,'settings-hub-footer');if(lock)footer.append(lock);
 const trail=el('nav',undefined,'settings-trail');trail.setAttribute('aria-label','Settings navigation');const back=el('button','Back to all settings','settings-back'),location=el('span');back.id='settings-back';back.type='button';location.id='settings-location';trail.append(back,location);manager.insertBefore(trail,settings);
 const content=el('div',undefined,'settings-category-content');content.id='settings-category-content';
 const home=el('section',undefined,'settings-overview');home.id='settings-panel-overview';home.append(el('h3','What do you want to change?'));
 const searchLabel=el('label','Find a setting','settings-search-label'),search=el('input');search.id='settings-search';search.type='search';search.placeholder='Try logo, printer, tax or mailbox';search.autocomplete='off';searchLabel.append(search);home.append(searchLabel);
 const cards=el('nav',undefined,'settings-overview-cards');cards.setAttribute('aria-label','Store setting categories');const results=el('div',undefined,'settings-search-results');results.id='settings-search-results';results.hidden=true;home.append(cards,results);
 const groupView=el('section',undefined,'settings-group-view');groupView.id='settings-group-view';groupView.hidden=true;const groupTitle=el('h3'),groupCopy=el('p','Choose one option.','settings-category-intro'),list=el('div',undefined,'settings-task-list');list.id='settings-task-list';groupView.append(groupTitle,groupCopy,list);
 const hosts=el('div');hosts.id='settings-task-panels';hosts.hidden=true;content.append(home,groupView,hosts);settings.append(content,footer);
 const tasks=new Map(),owners=new WeakMap(),routed=new WeakSet();let view='home',group='store',taskId=null,lastOpen=false,lastUnlocked=false,lastInitial=false,queued=false,requested=null,sequence=0;
 const groupById=id=>GROUPS.find(value=>value.id===({customers:'mailboxes',network:'staff',display:'store'}[id]||id));
 const busy=()=>close?.disabled===true;
 function setView(kind){const feedback=$('counter-settings-status');if(feedback){if(view!==kind||manager.dataset.settingsTask!==(taskId||''))feedback.textContent='';feedback.hidden=kind!=='task'||!['box-sizes','address-suggestions','remove-customer'].includes(taskId);}if(kind!=='home')results.replaceChildren();if(kind!=='group')list.replaceChildren();view=kind;manager.dataset.settingsView=kind;manager.dataset.settingsGroup=group;manager.dataset.settingsTask=taskId||'';home.hidden=kind!=='home';groupView.hidden=kind!=='group';hosts.hidden=kind!=='task';trail.hidden=kind==='home';back.disabled=busy();for(const record of tasks.values())record.panel.hidden=kind!=='task'||record.id!==taskId;}
 function resetScroll(){content.scrollTop=0;}
 function showHome({reset=false,focus=false}={}){if(reset)search.value='';taskId=null;setView('home');renderSearch();resetScroll();if(focus)search.focus({preventScroll:true});}
 function showGroup(id){const found=groupById(id);if(!found)return showHome();group=found.id;taskId=null;groupTitle.textContent=found.title;location.textContent=found.title;back.textContent='Back to all settings';setView('group');renderList(list,[...tasks.values()].filter(value=>value.group===group));resetScroll();groupTitle.tabIndex=-1;groupTitle.focus({preventScroll:true});}
 function openTask(id,{focus=false,intent=true}={}){const record=tasks.get(id);if(!record)return;if(!available(record))return showGroup(record.group);if(intent)requested=id;if(record.action){showGroup(record.group);if(focus)document.getElementById('settings-task-'+record.id)?.focus({preventScroll:true});return;}group=record.group;taskId=id;location.textContent=groupById(group).title;back.textContent='Back to '+groupById(group).title;const same=view==='task'&&manager.dataset.settingsTask===id;setView('task');if(record.source instanceof HTMLDetailsElement)record.source.open=true;if(!same)resetScroll();if(focus)record.heading.focus({preventScroll:true});}
 function activate(record){if(busy())return;requested=null;if(record.action){if(!record.action.disabled)record.action.click();}else openTask(record.id,{focus:true});}
 function taskButton(record){const button=el('button',undefined,'settings-task-choice');button.type='button';button.id='settings-task-'+record.id;button.dataset.settingsTask=record.id;button.append(icon(groupById(record.group).icon,25));const copy=el('span',undefined,'settings-task-copy');copy.append(el('strong',record.title),el('span',record.copy));button.append(copy,el('span','›','settings-task-arrow'));button.disabled=busy()||record.action?.disabled===true;button.addEventListener('click',()=>activate(record));return button;}
 function available(record){return record.id!=='remove-customer'||!$('remove-selected-customer')?.hidden;}
 function renderList(target,records){records=records.filter(available);target.replaceChildren();const common=records.filter(record=>!record.advanced),advanced=records.filter(record=>record.advanced);for(const record of common)target.append(taskButton(record));if(advanced.length){const more=el('details',undefined,'settings-more');more.append(el('summary','Advanced & less-used options'));for(const record of advanced)more.append(taskButton(record));target.append(more);}if(!records.length)target.append(el('p','There are no settings in this group yet.','settings-category-intro'));}
 function renderSearch(){const query=words(search.value);cards.hidden=!!query;results.hidden=!query;if(!query){results.replaceChildren();return;}const tokens=query.split(' '),matches=[...tasks.values()].filter(record=>available(record)&&tokens.every(token=>record.search.includes(token)));results.replaceChildren(el('p',matches.length?'Choose the setting you need.':'No match. Try a shorter word, such as logo or printer.','settings-category-intro'));for(const record of matches)results.append(taskButton(record));}
 for(const item of GROUPS){const card=el('button',undefined,'settings-overview-card');card.type='button';card.id='settings-card-'+item.id;card.append(icon(item.icon,31),el('strong',item.title),el('span',item.copy));card.addEventListener('click',()=>{if(!busy()){requested=null;showGroup(item.id);}});cards.append(card);}
 search.addEventListener('input',renderSearch);back.addEventListener('click',()=>{if(busy())return;requested=null;if(view==='task')showGroup(group);else showHome({reset:true,focus:true});});
 function definition(node){return DEFINITIONS.find(([selector])=>node.matches?.(selector)||node.querySelector?.(selector));}
 function findRecord(node){for(let current=node;current&&current!==manager;current=current.parentElement){const found=owners.get(current);if(found)return found;}return null;}
 function reveal(node){const record=findRecord(node);if(record)openTask(record.id,{intent:true});}
 function keep(node,config,action){if(!node||routed.has(node))return;routed.add(node);let id=config[1];while(tasks.has(id))id=config[1]+'-'+(++sequence);const record={id,title:config[2],group:config[3],copy:config[4],advanced:config[6]===true,action,source:node};record.search=words([record.title,record.copy,config[5],groupById(record.group).title].join(' '));const panel=el('section',undefined,'settings-task-panel settings-category-panel');panel.id='settings-panel-'+id;panel.hidden=true;const heading=el('h3',record.title,'settings-task-title');heading.tabIndex=-1;record.heading=heading;record.panel=panel;panel.append(heading,node);hosts.append(panel);tasks.set(id,record);owners.set(node,record);if(action)owners.set(action,record);if(typeof node.scrollIntoView==='function'){const native=node.scrollIntoView;node.scrollIntoView=function(options){reveal(node);return native.call(node,options);};}node.addEventListener('invalid',()=>reveal(node),true);const title=node.querySelector?.(':scope > h3');if(title&&words(title.textContent)===words(record.title))title.classList.add('settings-repeated-title');}
 function route(node){if(!node||node===content||node===footer||node===lock||routed.has(node))return;
  if(node.id==='counter-settings'){const status=node.querySelector('#counter-settings-status');if(status)content.prepend(status);const privacy=node.querySelector('#address-preferences-form');if(privacy){const wrap=el('section');wrap.append(privacy);route(wrap);}const remove=node.querySelector('#remove-selected-customer');if(remove){const wrap=el('section');wrap.append(remove);route(wrap);new MutationObserver(()=>{if(view==='home')renderSearch();else if(view==='group'&&group==='mailboxes')renderList(list,[...tasks.values()].filter(record=>record.group===group));else if(taskId==='remove-customer'&&remove.hidden)showGroup('mailboxes');}).observe(remove,{attributes:true,attributeFilter:['hidden']});}const heading=node.querySelector(':scope > h3');if(heading)heading.textContent='Saved box sizes';const duplicate=node.querySelector(':scope > h4');if(duplicate?.textContent==='Saved outside box sizes')duplicate.remove();}
  if(node.id==='simple-counter-tools'){for(const child of [...node.children])if(child.tagName!=='SUMMARY')route(child);node.remove();routed.add(node);return;}
  const buttons=node.matches?.('button')?[node]:[...node.querySelectorAll('button')],editable=node.matches?.('form')||node.querySelector?.('form,input,select,textarea'),known=definition(node);
  if(!editable&&buttons.length>1&&known?.[7]!=='form'){routed.add(node);for(const button of buttons){const entry=definition(button);if(entry)keep(button,entry,entry[7]==='form'?null:button);else keep(button,['',button.id||'other-'+(++sequence),button.textContent.trim()||'Other store tool','records','Open this existing store tool.','',true],button);}node.remove();return;}
  const config=known||['',node.id||'other-'+(++sequence),node.querySelector?.('h3,h4,summary')?.textContent?.trim()||buttons[0]?.textContent?.trim()||'Other store settings','records','Open the existing options.','',true];
  const action=!editable&&buttons.length===1&&config[7]!=='form'?buttons[0]:null;keep(node,config,action);
 }
 old.forEach(route);
 function addShortcut(id,title,callback){const button=el('button',title,'secondary-button');button.type='button';button.id=id;button.addEventListener('click',callback);route(button);}
 addShortcut('settings-open-display','Screen size & colors',()=>{$('help-button')?.click();$('counter-display-preferences')?.scrollIntoView({block:'start'});});
 addShortcut('settings-open-practice','Practice using ShipSimple',()=>$('open-practice')?.click());
 function renameLabel(id,title){const label=$(id)?.closest('label');if(!label)return;const text=[...label.childNodes].find(node=>node.nodeType===Node.TEXT_NODE);if(text)text.textContent=title+' ';}
 function simplifyStore(){const form=$('store-form'),grid=form?.querySelector('.settings-grid');if(!form||!grid)return;for(const[id,title]of Object.entries({'store-street':'Store shipping address','store-contact-name':'Store contact name','store-contact-phone':'Store phone number','store-contact-email':'Store email address','store-percent':'Add to carrier price (%)','store-flat':'Extra fee per shipment ($)'}))renameLabel(id,title);
  if(!form.querySelector('.settings-form-block')){const storeBlock=el('fieldset',undefined,'settings-form-block'),priceBlock=el('fieldset',undefined,'settings-form-block'),prices=el('div',undefined,'settings-price-fields');storeBlock.append(el('legend','Your store'));priceBlock.append(el('legend','Your shipping prices'));form.insertBefore(storeBlock,grid);storeBlock.append(grid);for(const id of ['store-percent','store-flat','store-pickup']){const label=$(id)?.closest('label');if(label)prices.append(label);}priceBlock.append(prices);const example=$('store-example'),hint=[...form.children].find(node=>node.matches?.('p.field-hint'));if(example)priceBlock.append(example);if(hint){hint.textContent='The register adds any configured tax. Set packing materials and labor prices under Items & register.';priceBlock.append(hint);}storeBlock.after(priceBlock);}
 }
 function finishLabels(){setButtonText(close,'Back to counter');if(close)close.setAttribute('aria-label','Back to counter');if(lock)setButtonText(lock,'Back to counter');setButtonText($('settings-button'),'Store settings');setButtonText($('help-button'),'Help & practice');setButtonText($('station-utilities'),'Labels & tools');if($('manager-title'))$('manager-title').textContent='Store settings';for(const record of tasks.values())if(record.action)setButtonText(record.action,record.title);simplifyStore();}
 function sync(){finishLabels();const state=getContext()?.state,initial=!!state&&!state.manager?.configured,unlocked=initial||state?.manager?.unlocked===true,open=manager.open;
  if($('manager-message'))$('manager-message').textContent=initial?'First, enter your store details and create an owner PIN.':unlocked?'Use Save to keep changes. Back to counter closes settings.':'Enter your owner PIN or passphrase to open settings.';
  if(initial){openTask('store-details',{intent:false});trail.hidden=true;}else if(lastInitial){requested=null;showHome({reset:true});}else if(open&&(!lastOpen||unlocked&&!lastUnlocked)){if(requested&&tasks.has(requested))openTask(requested,{intent:false});else showHome({reset:true});requested=null;}
  lastOpen=open;lastUnlocked=unlocked;lastInitial=initial;if(!unlocked)trail.hidden=true;back.disabled=busy();search.disabled=busy();for(const button of cards.querySelectorAll('button'))button.disabled=busy();
 }
 function ingest(){queued=false;for(const node of [...settings.children,...footer.children])if(node!==content&&node!==footer&&node!==lock)route(node);if(view==='home')renderSearch();else if(view==='group')renderList(list,[...tasks.values()].filter(record=>record.group===group));sync();}
 const queue=()=>{if(!queued){queued=true;queueMicrotask(ingest);}};
 new MutationObserver(records=>{if(records.some(record=>(record.target===settings||record.target===footer)&&record.addedNodes.length))queue();}).observe(settings,{childList:true,subtree:true});
 new MutationObserver(sync).observe(manager,{attributes:true,attributeFilter:['open']});if(close)new MutationObserver(sync).observe(close,{attributes:true,attributeFilter:['disabled']});
 for(const event of ['shipsimple:manager','shipsimple:state'])document.addEventListener(event,sync);
 document.addEventListener('shipsimple:settings-section',event=>{const node=event.detail?.id&&$(event.detail.id);if(node)reveal(node);});
 manager.addEventListener('close',()=>{lastOpen=false;lastUnlocked=false;requested=null;showHome({reset:true});});
 document.addEventListener('click',event=>{const more=$('fast-more-tools');if(more&&event.target instanceof Element&&event.target.closest('#fast-more-tools button'))queueMicrotask(()=>{more.open=false;});},true);
 showHome();sync();
 function decorate(dialog){if(!(dialog instanceof HTMLDialogElement))return;const heading=[...dialog.children].find(child=>child.matches('.dialog-heading,header,[class$="-heading"]'))||dialog.querySelector(':scope > form > .dialog-heading');if(!heading||!heading.querySelector('button'))return;dialog.classList.add('easy-dialog');heading.classList.add('easy-dialog-heading');for(const button of heading.querySelectorAll('button'))if(['×','✕'].includes(button.textContent.trim()))setButtonText(button,'Close');}
 for(const dialog of document.querySelectorAll('dialog'))decorate(dialog);
 new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes){if(!(node instanceof Element))continue;if(node.matches('dialog'))decorate(node);for(const dialog of node.querySelectorAll('dialog'))decorate(dialog);if(record.target instanceof Element){const dialog=record.target.closest('dialog');if(dialog&&!dialog.classList.contains('easy-dialog'))decorate(dialog);}}}).observe(document.body,{childList:true,subtree:true});
 initialized={select(id){if(id==='overview')showHome();else if(groupById(id))showGroup(id);else openTask(id);},openSection(id){const node=$(id);if(node)reveal(node);},groups:GROUPS.map(value=>({...value})),tasks:()=>[...tasks.values()].map(({id,title,group,advanced,source,action})=>({id,title,group,advanced,sourceId:source.id,actionId:action?.id||''}))};return initialized;
}
