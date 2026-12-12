import {icon} from './counter-icons.mjs';
import {workspacePreset,validPublicWorkspaceLayout} from './workspace-layout-core.mjs';
import {privateViewIdentity} from './private-view-scope.mjs';

const ACTIVE_CART_KEY='shipsimple-active-register-cart-v1';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;};
const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format((Number.isSafeInteger(cents)?cents:0)/100);
const quantity=value=>new Intl.NumberFormat('en-US',{maximumFractionDigits:3}).format(Number(value)||0);
const move=(node,parent)=>{if(node&&parent&&node.parentElement!==parent)parent.append(node);};

/** Keep the same form controls and payment handlers in a shorter shipping layout. */
function arrangeShippingCounter(){
 const rail=document.querySelector('.quote-sidebar'),price=rail?.querySelector(':scope>.price-panel');
 const payment=document.getElementById('station-payment'),addresses=document.getElementById('station-addresses'),boxes=document.getElementById('station-boxes');
 const manual=document.querySelector('.carriers-panel'),automatic=document.getElementById('automatic-results'),intro=document.querySelector('main>.intro');
 if(!payment||!price||!addresses||!boxes||!manual||!automatic||!intro||payment.dataset.shippingReview==='true')return;
 payment.dataset.shippingReview='true';payment.classList.add('cs-shipment-review');
 // The unified dock opens Ship without clearing the shipment. Keep the
 // separate, confirmed reset action available throughout the three steps.
 const heading=document.getElementById('station-step-title'),reset=document.getElementById('new-package');
 if(heading&&reset){
  const line=el('div',undefined,'cs-shipment-heading');
  heading.before(line);
  reset.type='button';
  reset.setAttribute('aria-haspopup','dialog');
  reset.setAttribute('aria-controls','reset-dialog');
  line.append(heading,reset);
 }
 payment.prepend(price);payment.setAttribute('aria-labelledby','price-title');
 const title=document.getElementById('price-title');if(title)title.textContent='Shipping & packing';
 const subtitle=price.querySelector('.receipt-subtitle');if(subtitle)subtitle.textContent='Markup and selected packing included. Before sales tax.';
 const packageTitle=el('h2','Boxes','cs-box-title');packageTitle.id='cs-box-title';boxes.prepend(packageTitle);
 boxes.setAttribute('aria-labelledby',packageTitle.id);
 const pricing=el('section',undefined,'cs-shipping-pricing');
 pricing.id='station-prices';pricing.hidden=document.body.dataset.counterStep!=='3';
 pricing.setAttribute('aria-label','Prices and payment');
 rail.before(pricing);
 pricing.append(manual,automatic,rail);
 const countryField=addresses.querySelector('.fast-delivery-country');
 const optionalContact=addresses.querySelector('.counter-contact-extras');
 const saveContact=addresses.querySelector('.customer-save-row');
 if(countryField&&optionalContact&&saveContact){
  const extras=el('div',undefined,'cs-address-extras');
  countryField.before(extras);
  extras.append(countryField,optionalContact,saveContact);
 }
 const checkoutHint=document.getElementById('station-checkout-empty');
 if(checkoutHint)checkoutHint.textContent='Choose a shipping price to see the total.';
 for(const id of ['counter-sender-street2','destinationStreet2']){
  const field=document.getElementById(id),label=field?.closest('label'),text=[...(label?.childNodes||[])].find(node=>node.nodeType===Node.TEXT_NODE&&node.textContent.trim());
  if(!text)continue;const caption=el('span','Apt / suite (if any)','cs-unit-caption');text.before(caption);text.remove();label.querySelector(':scope>.optional-label')?.remove();
 }
 const country=document.getElementById('country'),postal=document.getElementById('destination'),region=document.getElementById('destinationState'),regionLabel=document.getElementById('destination-region-label');
 const addressPlaceholders=()=>{if(postal)postal.placeholder=country?.value==='US'?'ZIP':'Postal';if(region)region.placeholder=country?.value==='US'?'CA':country?.value==='CA'?'ON':'';if(regionLabel)regionLabel.textContent=country?.value==='US'?'State':country?.value==='CA'?'Province':'Region';};
 addressPlaceholders();country?.addEventListener('change',addressPlaceholders);
 for(const [selector,label] of [
  ['.fast-sender-search-group','Sender'],
  ['.recipient-search-wrap','Recipient']
 ]){
  const search=addresses.querySelector(selector);if(!search)continue;
  const disclosure=el('details',undefined,'cs-address-lookup');
  const summary=el('summary','Use a saved or copied address');
  summary.setAttribute('aria-label',label+': Use a saved or copied address');
  search.before(disclosure);disclosure.append(summary,search);
 }
 const connection=document.querySelector('.station-connection');if(connection)intro.append(connection);
}

/** Keep the live tool buttons organized cleanly: 2 calm everyday groups + collapsible specialty/shortcuts drawer + instant filter. */
function refineTools(nav,staffProxy){
 const more=nav?.querySelector('#fast-more-tools'),summary=more?.querySelector('summary'),content=more?.querySelector('.fast-more-content');if(!content||!summary)return {organize(){},disconnect(){}};
 content.id='cs-tools-content';content.classList.add('cs-tools-content');summary.setAttribute('aria-controls',content.id);
 const chevron=el('span',undefined,'cs-tools-chevron');chevron.setAttribute('aria-hidden','true');summary.replaceChildren(icon('tools',20),el('span','Tools & setup'),chevron);
 const filterWrap=el('div',undefined,'cs-tools-filter-wrap');
 const filterInput=document.createElement('input');
 filterInput.type='search';filterInput.id='cs-tools-filter';filterInput.className='cs-tools-filter';
 filterInput.placeholder='Filter tools (e.g. claims, notary, printer, stock)…';
 filterInput.setAttribute('aria-label','Filter tools');
 filterWrap.append(filterInput);
 const primaryGroups=[
  ['cs-tools-services','Counter tools',['station-customers','station-claims','station-utilities','station-postage-prices','station-pickup-alerts']],
  ['cs-tools-support','Store & setup',['station-inventory','station-reports','station-devices','settings-button']]
 ].map(([id,name,ids])=>{const heading=el('h2',name,'cs-tools-group-title');heading.id=id;return {heading,ids};});
 const specialtyIds=[
  'station-z-report','station-stocktake','station-customs-invoice','station-freight-crating','station-setup-guide','help-button','cs-mobile-staff',
  'station-new-shipment','station-register','station-returns','station-dropoffs','station-history','station-packages','station-pickups',
  'station-mailboxes','station-mail-services','station-mail-receive','station-mail-collect','station-mail-renew'
 ];
 const advancedBox=document.createElement('details');advancedBox.id='cs-tools-more-group';advancedBox.className='cs-tools-advanced';
 const advancedSummary=el('summary','Specialty & quick shortcuts');advancedSummary.id='cs-tools-more-summary';
 const advancedGrid=el('div',undefined,'cs-tools-advanced-grid');
 advancedBox.append(advancedSummary,advancedGrid);
 const bottom=content.querySelector('.station-nav-bottom');
 for(const [id,picture]of [['settings-button','settings'],['help-button','help']]){
  const button=bottom?.querySelector('#'+id);if(!button)continue;
  button.classList.add('cs-tool-button');
  button.querySelector('span[aria-hidden=true]')?.remove();
  if(!button.querySelector('.ss-icon'))button.prepend(icon(picture,23));
 }
 const emptyNotice=el('div',undefined,'cs-tools-empty');
 emptyNotice.id='cs-tools-empty';emptyNotice.hidden=true;
 const emptyText=el('span','No matching tools here — try Quick Jump for kiosk, mode switches & more.');
 const emptyJump=el('button','Open Quick Jump (Ctrl+K)','cs-tools-empty-btn');
 emptyJump.type='button';
 emptyJump.addEventListener('click',()=>{more.open=false;document.getElementById('cmd-palette-open')?.click();});
 emptyNotice.append(emptyText,emptyJump);
 const applyFilter=()=>{
  const q=filterInput.value.trim().toLowerCase();
  let primaryMatches=0,advMatches=0;
  for(const {heading}of primaryGroups){heading.hidden=false;}
  for(const btn of content.querySelectorAll('.cs-tool-button')){
   const hay=(btn.textContent+' '+(btn.title||'')).toLowerCase();
   const match=!q||hay.includes(q);
   btn.classList.toggle('cs-tool-filtered-out',!match);
   if(match){if(advancedGrid.contains(btn))advMatches++;else primaryMatches++;}
  }
  for(const {heading,ids}of primaryGroups){
   const anyVisible=ids.some(id=>{const b=document.getElementById(id);return b&&content.contains(b)&&!advancedGrid.contains(b)&&!b.classList.contains('cs-tool-filtered-out')&&!b.hidden;});
   heading.hidden=!anyVisible;
  }
  if(q){advancedBox.open=advMatches>0;advancedBox.hidden=advMatches===0;}
  else{advancedBox.hidden=advancedGrid.childElementCount===0;}
  emptyNotice.hidden=!q||(primaryMatches+advMatches)>0;
 };
 filterInput.addEventListener('input',applyFilter);
 let lastSelected=[];
 const organize=(selected=lastSelected)=>{
  lastSelected=[...selected];
  const omit=new Set(selected);
  const allButtons=[...new Set([...content.querySelectorAll('button'),...advancedGrid.querySelectorAll('button')])].filter(b=>b!==emptyJump);
  const orderedPrimary=primaryGroups.map(({heading,ids})=>[heading,ids.map(id=>document.getElementById(id)).filter(Boolean)]);
  const primarySet=new Set(orderedPrimary.flatMap(([,buttons])=>buttons));
  const known=new Set([filterWrap,emptyNotice,advancedBox,bottom,...primaryGroups.map(g=>g.heading),...primarySet]);
  const specialtyOrdered=specialtyIds.map(id=>document.getElementById(id)).filter(b=>b&&!primarySet.has(b));
  const specialtySet=new Set(specialtyOrdered);
  const extras=allButtons.filter(node=>!known.has(node)&&!specialtySet.has(node));
  content.prepend(filterWrap);
  for(const [heading,buttons]of orderedPrimary){
   content.append(heading);
   for(const button of buttons){
    const descriptions=(button.getAttribute('aria-describedby')||'').split(/\s+/).filter(id=>id&&!primaryGroups.some(group=>group.heading.id===id));
    if(omit.has(button.id)){button.classList.remove('cs-tool-button');if(descriptions.length)button.setAttribute('aria-describedby',descriptions.join(' '));else button.removeAttribute('aria-describedby');continue;}
    button.classList.add('cs-tool-button');button.classList.remove('cs-package-task','cs-package-task-first');
    button.setAttribute('aria-describedby',[heading.id,...descriptions].join(' '));content.append(button);
   }
  }
  advancedGrid.replaceChildren();
  let advCount=0;
  for(const button of [...specialtyOrdered,...extras]){
   if(omit.has(button.id)){button.classList.remove('cs-tool-button');continue;}
   button.classList.add('cs-tool-button');button.classList.remove('cs-package-task','cs-package-task-first');
   advancedGrid.append(button);advCount++;
  }
  advancedSummary.textContent=`Specialty & quick shortcuts (${advCount})`;
  if(advCount>0)content.append(advancedBox);
  content.append(emptyNotice);
  if(bottom)content.append(bottom);
  document.dispatchEvent(new CustomEvent('shipsimple:tools-organized'));
  applyFilter();
 };
 const reports=nav.querySelector('#station-reports');if(reports)reports.dataset.counterIcon='chart';
 const dropoffs=document.getElementById('station-dropoffs');if(dropoffs)dropoffs.dataset.counterIcon='parcel';const incoming=document.getElementById('station-mail-services');if(incoming)incoming.title='Packages held here for customers to pick up.';
 let returnToTools=false;
 const fitMenu=()=>{
  if(!more.open){filterInput.value='';advancedBox.open=false;applyFilter();return;}
  organize(lastSelected);
  const rect=summary.getBoundingClientRect(),zoom=Number.parseFloat(getComputedStyle(document.documentElement).zoom)||1,below=innerHeight-rect.bottom-18*zoom,above=rect.top-18*zoom;
  const openAbove=below<250*zoom&&above>below;
  content.classList.toggle('cs-tools-above',openAbove);
  content.style.setProperty('--cs-tools-space',Math.max(44,Math.floor((openAbove?above:below)/zoom))+'px');
 };
 const closeOutside=event=>{if(more.open&&!more.contains(event.target))more.open=false;if(!more.contains(event.target)&&!document.querySelector('dialog[open]'))returnToTools=false;};
 const rememberLaunch=event=>{const button=event.target instanceof Element&&event.target.closest('button');if(button&&content.contains(button)&&!button.disabled)returnToTools=true;};
 const restoreFocus=()=>queueMicrotask(()=>{if(returnToTools&&!document.querySelector('dialog[open]')){returnToTools=false;summary.focus({preventScroll:true});}});
 more.addEventListener('toggle',fitMenu);window.addEventListener('resize',fitMenu);window.addEventListener('scroll',fitMenu,{passive:true});
 document.addEventListener('pointerdown',closeOutside);content.addEventListener('click',rememberLaunch,true);document.addEventListener('close',restoreFocus,true);
 return {organize,disconnect(){more.removeEventListener('toggle',fitMenu);window.removeEventListener('resize',fitMenu);window.removeEventListener('scroll',fitMenu);document.removeEventListener('pointerdown',closeOutside);content.removeEventListener('click',rememberLaunch,true);document.removeEventListener('close',restoreFocus,true);}};
}

/** The shell reads an explicitly selected cart. It never creates, edits or claims a sale. */
export function initCounterShell({api,getContext,getActiveCartId,openRegister}={}){
 const previous=document.getElementById('counter-shell-topbar');if(previous)return previous.counterShell;
 const css=el('link');css.rel='stylesheet';css.href=new URL('./counter-shell.css',import.meta.url).href;document.head.append(css);
 document.body.classList.add('cs-shell');
 const header=el('header',undefined,'cs-topbar');header.id='counter-shell-topbar';
 const masthead=el('div',undefined,'cs-masthead'),brandArea=el('div',undefined,'cs-brand-area'),identity=el('div',undefined,'cs-identity');
 const station=el('strong','This register');station.id='cs-station-name';const connection=el('span','Checking the store…','cs-connection');connection.id='cs-connection';identity.append(station,connection);
 const originalNav=document.querySelector('.station-navigation'),brand=originalNav?.querySelector('.brand')||document.querySelector('.brand');originalNav?.releaseFastNavigationLayout?.();move(brand,brandArea);brandArea.append(identity);
 const utilities=el('div',undefined,'cs-utilities');if(originalNav){originalNav.classList.add('cs-tools');move(originalNav,utilities);originalNav.setAttribute('aria-label','Store tools and staff');move(originalNav.querySelector('#station-history'),originalNav.querySelector('.fast-more-content'));}
 masthead.append(brandArea,utilities);
 const toolbarBand=el('div',undefined,'cs-toolbar-band');
 const toolbar=el('div',undefined,'cs-toolbar'),primary=el('nav',undefined,'cs-primary-nav');primary.setAttribute('aria-label','Main tasks');
 const navButtons=[];for(const[id,label,picture]of [['station-new-shipment','New shipment','parcel'],['station-returns','Returns','return'],['station-register','Register','register']]){
  const button=originalNav?.querySelector('#'+id)||document.getElementById(id);if(!button)continue;button.dataset.counterIcon=picture;button.replaceChildren(icon(picture,25),el('span',label));move(button,primary);navButtons.push(button);
 }
 const cartShortcut=el('button',undefined,'cs-cart-shortcut');cartShortcut.type='button';cartShortcut.id='cs-cart-shortcut';const shortcutLabel=el('span','Current sale'),shortcutTotal=el('strong',money(0)),shortcutCount=el('span','0','cs-cart-badge');shortcutCount.id='cs-cart-count';shortcutTotal.id='cs-cart-total';cartShortcut.append(icon('cart',24),shortcutLabel,shortcutCount,shortcutTotal);toolbar.append(primary,cartShortcut);toolbarBand.append(toolbar);header.append(masthead,toolbarBand);
 const staffProxy=el('button',undefined,'station-nav-button cs-mobile-staff');staffProxy.id='cs-mobile-staff';staffProxy.type='button';staffProxy.append(icon('clock',23),el('span','Time clock'));staffProxy.title='Clock in or out, or start and end a break.';staffProxy.addEventListener('click',()=>document.getElementById('station-staff')?.click());originalNav?.querySelector('.fast-more-content')?.prepend(staffProxy);
 const tools=refineTools(originalNav,staffProxy);
 const workspaceLabel=el('span','Standard workspace','cs-workspace-label');workspaceLabel.id='cs-workspace-label';identity.append(workspaceLabel);
 const actions={ship:'station-new-shipment',returns:'station-returns',register:'station-register',packages:'station-packages',items:'station-inventory','mail-receive':'station-mail-receive','mail-collect':'station-mail-collect','mail-renew':'station-mail-renew'};
 let navigationReady=false,layoutKey='',layoutViewer=null,layoutGeneration=0,layoutHint=null,layoutRead=null,layoutAgain=false;
 function syncLayoutIdentity(){const key=privateViewIdentity(getContext?.()?.state);if(key!==layoutViewer){layoutViewer=key;layoutGeneration++;layoutHint=null;layoutRead=null;layoutAgain=false;}return key;}
 function applyNavigation({initial=false}={}){
  if(!navigationReady)return;syncLayoutIdentity();const s=getContext?.()?.state,live=s?.dailyWorkspace,value=layoutHint?.identity===layoutViewer&&validPublicWorkspaceLayout(live)&&layoutHint.value.revision>=live.revision?layoutHint.value:live,preset=workspacePreset(!initial&&validPublicWorkspaceLayout(value)?value.preset:'standard'),key=preset.id;
  if(key===layoutKey)return;
  // A changed preference never closes, replaces or moves focus in an active task.
  const focused=document.activeElement,typing=focused?.closest?.('main')&&focused.matches('input,select,textarea,[contenteditable=true]')&&(focused.isContentEditable||focused.value!==focused.defaultValue);
  const movingFocus=primary.contains(focused)||Object.values(actions).includes(focused?.id);
  if(!initial&&(document.querySelector('dialog[open],main [aria-busy=true],main[aria-busy=true]')||typing||movingFocus||document.getElementById('fast-more-tools')?.open))return;
  const ids=preset.actions.map(action=>actions[action]),buttons=ids.map(id=>document.getElementById(id));if(buttons.some(button=>!button))return;
  tools.organize(ids);for(const button of buttons)button.classList.remove('cs-package-task','cs-package-task-first');primary.append(...buttons);layoutKey=key;renderKey='';primary.dataset.workspace=key;primary.style.setProperty('--workspace-actions',String(buttons.length));workspaceLabel.textContent=preset.name+' workspace';primary.setAttribute('aria-label',preset.name+' shortcuts');
 }
 const main=document.querySelector('main');if(main)main.before(header);else document.body.prepend(header);
 arrangeShippingCounter();
 const showTask=button=>{for(const task of primary.querySelectorAll('.station-nav-button')){const current=task===button;task.classList.toggle('is-current',current);if(current)task.setAttribute('aria-current','location');else task.removeAttribute('aria-current');}};
 const taskClicked=event=>{const button=event.target.closest('.station-nav-button');if(button?.parentElement===primary&&!button.disabled)showTask(button);};
 const taskClosed=()=>queueMicrotask(()=>{if(!document.querySelector('dialog[open]')){applyNavigation();showTask(primary.querySelector('.station-nav-button:not([hidden]):not([data-staff-hidden=true])'));}});
 primary.addEventListener('click',taskClicked);document.addEventListener('close',taskClosed,true);showTask(document.getElementById('station-new-shipment'));
 const cartPanel=el('section',undefined,'cs-cart-panel');cartPanel.id='counter-cart-panel';cartPanel.hidden=true;cartPanel.setAttribute('aria-labelledby','cs-cart-title');
 const cartHead=el('div',undefined,'cs-cart-heading'),cartTitle=el('h2','Register sale');cartTitle.id='cs-cart-title';const cartState=el('p','Choose or start a sale.','cs-cart-state');cartState.id='cs-cart-state';const titleBlock=el('div');titleBlock.append(cartTitle,cartState);cartHead.append(icon('cart',28),titleBlock);
 const toggle=el('button','Show items','cs-cart-toggle');toggle.type='button';toggle.id='cs-cart-toggle';toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-controls','cs-cart-body');cartHead.append(toggle);
 const cartBody=el('div',undefined,'cs-cart-body');cartBody.id='cs-cart-body';const list=el('ul',undefined,'cs-cart-lines');list.id='cs-cart-lines';
 const summary=el('dl',undefined,'cs-cart-summary');const rows={};for(const[label,key]of [['Items','subtotalCents'],['Tax','taxCents'],['Total','totalCents']]){const row=el('div'),dt=el('dt',label),dd=el('dd',money(0));row.append(dt,dd);summary.append(row);rows[key]=dd;}
 const message=el('p','','cs-cart-message');message.id='cs-cart-message';message.setAttribute('role','status');
 const open=el('button','Open register','cs-cart-open primary-button');open.type='button';open.id='cs-cart-open';
 const saved=el('button','Find an unfinished sale','cs-cart-saved');saved.type='button';saved.id='cs-cart-saved';
 cartBody.append(list,summary,message,open,saved);cartPanel.append(cartHead,cartBody);const rail=document.querySelector('.quote-sidebar');if(rail)rail.append(cartPanel);else main?.prepend(cartPanel);
 let selectedId=null,cart=null,status='empty',sequence=0,loading=false,viewer='',expiryTimer=null,expanded=false,lastRead=0,stopped=false,renderKey='';
 const state=()=>getContext?.()?.state;
 function ownerNow(s){return s?.manager?.unlocked===true&&(!Number.isFinite(s.manager.expiresAt)||s.manager.expiresAt>Date.now())&&s.staff?.ownerUnlocked!==false;}
 function allowed(){const s=state();if(!s||document.body.dataset.hubOffline==='true'||document.body.dataset.staffEntryRequired==='true'||s.staff?.signInRequired)return false;const current=s.staff?.current;if(current&&Number.isFinite(current.expiresAt)&&current.expiresAt<=Date.now())return false;if(s.staff?.enabled&&!current&&!ownerNow(s))return false;return true;}
 // Only the public four-field display choice is retained. A shared read never
 // installs its session, settings, permissions, customer fields or cart state.
 async function refreshLayout(){
  syncLayoutIdentity();if(stopped||!navigationReady||!allowed())return;if(layoutRead){layoutAgain=true;return;}const own={identity:layoutViewer,generation:layoutGeneration};layoutRead=own;
  const current=()=>layoutRead===own&&layoutGeneration===own.generation&&privateViewIdentity(state())===own.identity&&allowed();
  try{const reply=await api('/api/session',undefined,'GET');if(!current()||layoutAgain||privateViewIdentity(reply)!==own.identity||!validPublicWorkspaceLayout(reply.dailyWorkspace))return;const value=reply.dailyWorkspace,live=state()?.dailyWorkspace;if(validPublicWorkspaceLayout(live)&&(value.revision<live.revision||value.revision===live.revision&&value.preset!==live.preset)||layoutHint&&value.revision<layoutHint.value.revision)return;layoutHint={identity:own.identity,value:Object.freeze({version:1,revision:value.revision,preset:value.preset,configured:value.configured})};applyNavigation();renderKey='';render();}catch{/* Keep the current shortcuts; the connection controls own reconnecting. */}finally{if(layoutRead===own){layoutRead=null;if(layoutAgain){layoutAgain=false;queueMicrotask(()=>refreshLayout());}}}
 }
 function remembered(){try{const value=sessionStorage.getItem(ACTIVE_CART_KEY);return UUID.test(value||'')?value:null;}catch{return null;}}
 function chosen(){const value=selectedId||getActiveCartId?.()||remembered();return UUID.test(value||'')?value.toLowerCase():null;}
 function viewerKey(){const s=state();return [s?.station?.id,s?.staff?.current?.id,s?.staff?.current?.expiresAt,s?.staff?.signInRequired,s?.staff?.enabled?ownerNow(s):'counter',document.body.dataset.hubOffline].join('|');}
 function setExpanded(value){expanded=value;cartPanel.classList.toggle('cs-expanded',value);toggle.setAttribute('aria-expanded',String(value));toggle.textContent=value?'Hide items':'Show items';}
 toggle.addEventListener('click',()=>setExpanded(!expanded));
 const openCurrentSale=()=>{if(!allowed()||loading&&!cart)return;showTask(document.getElementById('station-register'));if(status==='moved')openRegister?.({drafts:true});else if(cart?.status==='open')openRegister?.({cartId:cart.id});else openRegister?.({newSale:true});};
 cartShortcut.addEventListener('click',openCurrentSale);
 open.addEventListener('click',openCurrentSale);
 saved.addEventListener('click',()=>{if(allowed()){showTask(document.getElementById('station-register'));openRegister?.({drafts:true});}});
 function lineIcon(line){if(line.kind==='shipping')return 'truck';const name=String(line.name||'').toLowerCase();if(/\bstamps?\b|postage/.test(name))return 'stamp';if(/\bbox(es)?\b|carton/.test(name))return 'parcel';if(/print|label/.test(name))return 'printer';if(line.category==='packing')return 'packing';return line.itemId?'barcode':'receipt';}
 function render(){
  const s=state(),can=allowed()&&status!=='locked',lines=can&&cart?.status==='open'?cart.lines||[]:[],count=lines.reduce((n,row)=>n+(Number(row.quantity)||0),0),staffButton=document.getElementById('station-staff');
  const key=JSON.stringify({can,status,checking:loading&&!cart,station:s?.station,practice:!!s?.practice,offline:document.body.dataset.hubOffline,staffDisabled:!staffButton||staffButton.disabled||staffButton.hidden,count,lineCount:lines.length,attention:lines.some(line=>line.unavailable||line.discountInvalid),lines:lines.slice(0,40).map(({id,name,quantity,unitPriceCents,unitDiscountCents,subtotalCents,unavailable,discountInvalid})=>({id,name,quantity,unitPriceCents,unitDiscountCents,subtotalCents,unavailable,discountInvalid})),totals:cart?[cart.subtotalCents,cart.taxCents,cart.totalCents,cart.needsReview,cart.reviewRequired,cart.taxConfigured]:null});if(key===renderKey)return;renderKey=key;
  list.replaceChildren();cartPanel.dataset.empty=String(!lines.length);
  const needsReview=!!cart&&(cart.needsReview===true||cart.reviewRequired===true||cart.taxConfigured===false||lines.some(line=>line.unavailable||line.discountInvalid));
  // The header always opens the register. A second empty sale card adds no
  // useful task; active work and warnings still have their own real totals.
  cartPanel.hidden=!can||!lines.length&&!needsReview&&!['error','moved'].includes(status);
  for(const line of lines.slice(0,40)){const row=el('li'),picture=icon(lineIcon(line),25),text=el('div',undefined,'cs-cart-item'),name=el('strong',line.name||'Saved item'),detail=el('span',quantity(line.quantity)+' × '+money(line.unitPriceCents)+(line.unitDiscountCents>0?' · discount included':''));text.append(name,detail);if(line.unavailable||line.discountInvalid)text.append(el('small','Review this item in the register','cs-cart-line-warning'));row.append(picture,text,el('strong',money(line.subtotalCents),'cs-cart-line-total'));list.append(row);}
  if(!lines.length){const empty=el('li',undefined,'cs-cart-empty');empty.append(icon('cart',42),el('strong',!s?'Your register cart appears here':!can?'Sign in to see the current sale':status==='moved'?'This sale is at another register':status==='paid'?'Payment saved':'No sale selected'),el('span',!s?'Open the Windows app to add items and take payment.':!can?'Saved items stay in the store.':status==='moved'?'Open unfinished sales to continue it here.':status==='paid'?'Start a new sale for the next customer.':'Add boxes, stamps, retail items or service charges.'));list.append(empty);}
  if(lines.length>40)list.append(el('li',`${lines.length-40} more lines in the register.`, 'cs-cart-more'));
  for(const key of Object.keys(rows))rows[key].textContent=money(can&&cart?.status==='open'?cart[key]:0);
  shortcutCount.textContent=quantity(count);shortcutTotal.textContent=money(can&&cart?.status==='open'?cart.totalCents:0);shortcutLabel.textContent=lines.length?'Current sale':'Register cart';
  cartState.textContent=!s?(location.hostname==='127.0.0.1'?'Store connection unavailable':'Windows app required'):!can?'Access is locked':status==='moved'?'Saved at another register':status==='paid'?'Ready for the next customer':needsReview?'Needs review in the register':cart?.status==='open'?`${quantity(count)} ${count===1?'item':'items'} · saved on this register`:'Choose or start a sale.';
  message.textContent=status==='error'?'The current sale could not be checked. Open the register to review it before taking payment.':needsReview&&lines.length?'Prices, tax or an item need review before payment. Open the register to check the current sale.':'';message.hidden=!message.textContent;
  open.textContent=status==='moved'?'Open unfinished sales':needsReview&&lines.length?'Review in register':cart?.status==='open'&&lines.length?'Review & take payment':'Add items to a sale';open.disabled=!can||loading&&!cart;saved.disabled=!can;cartShortcut.disabled=!can||loading&&!cart;cartShortcut.setAttribute('aria-label',status==='moved'?'Open unfinished sales':`Open current sale: ${quantity(count)} ${count===1?'item':'items'}, ${shortcutTotal.textContent}`);cartShortcut.title=status==='moved'?'Find the sale and move it to this register.':'Open this sale in Register to add items or take payment.';
  const stationName=s?.station?.name||'This register';station.textContent=stationName;connection.textContent=!s?(location.hostname==='127.0.0.1'?'Connection unavailable':'Web preview'):document.body.dataset.hubOffline==='true'?'Store connection unavailable':s.practice?'Practice workspace':s.station?.shared?'Connected to shared store':'Saved on this PC';connection.dataset.state=!s?'preview':document.body.dataset.hubOffline==='true'?'offline':s.practice?'practice':'ready';
  for(const button of primary.querySelectorAll('.station-nav-button'))button.disabled=!allowed();
  staffProxy.disabled=!staffButton||staffButton.disabled||staffButton.hidden;
 }
 async function refresh({force=false}={}){
  if(stopped)return;applyNavigation();const nextViewer=viewerKey();if(nextViewer!==viewer){viewer=nextViewer;sequence++;cart=null;status='empty';}
  clearTimeout(expiryTimer);const deadline=state()?.staff?.current?.expiresAt;if(Number.isFinite(deadline)&&deadline>Date.now())expiryTimer=setTimeout(()=>{sequence++;cart=null;status='empty';render();},Math.min(deadline-Date.now()+5,2147483647));
  if(!allowed()){sequence++;cart=null;status='empty';loading=false;render();return;}
  const id=chosen();if(!id){cart=null;status='empty';loading=false;render();return;}
  if(loading||!force&&Date.now()-lastRead<1500){render();return;}
  const token=++sequence,key=viewer;loading=true;lastRead=Date.now();render();
  try{const result=await api('/api/register/carts/'+encodeURIComponent(id)+'?preview=1',undefined,'GET'),value=result.cart||result;if(stopped||token!==sequence||key!==viewer||!allowed())return;
   const currentStation=state()?.station?.id;if(value.canClaim===true||value.stationId&&currentStation&&value.stationId!==currentStation){cart=null;status='moved';return;}
   if(value.status==='paid'){cart=null;status='paid';selectedId=null;return;}
   if(value.status!=='open'){cart=null;status='empty';return;}cart=value;status='ready';
  }catch(error){if(token!==sequence||stopped)return;cart=null;status=error.code==='REGISTER_CART_OTHER_STATION'?'moved':error.status===404?'empty':error.status===401||error.status===403?'locked':'error';}
  finally{if(token===sequence){loading=false;render();}}
 }
 async function selectCart(id){if(!UUID.test(id||'')||!allowed())return false;const before=selectedId,target=id.toLowerCase(),key=viewerKey();selectedId=target;sequence++;loading=false;await refresh({force:true});if(selectedId!==target||viewerKey()!==key)return false;if(cart?.id===target&&cart.status==='open'){try{sessionStorage.setItem(ACTIVE_CART_KEY,target);}catch{}setExpanded(true);return true;}selectedId=before;sequence++;loading=false;cart=null;status='empty';await refresh({force:true});return false;}
 const stateChanged=()=>{syncLayoutIdentity();const key=viewerKey();if(key!==viewer){sequence++;cart=null;loading=false;}refresh({force:true});};
 for(const name of ['shipsimple:state','shipsimple:staff','shipsimple:manager','shipsimple:staff-entry'])document.addEventListener(name,stateChanged);
 document.addEventListener('shipsimple:register-view',event=>{if(event.detail?.paid){sequence++;selectedId=null;cart=null;status='paid';loading=false;render();return;}if(UUID.test(event.detail?.cartId||'')){sequence++;selectedId=event.detail.cartId.toLowerCase();loading=false;}refresh({force:true});});
 document.addEventListener('shipsimple:cart-selected',event=>selectCart(event.detail?.cartId));
 document.addEventListener('shipsimple:register-paid',event=>{const paidId=event.detail?.receipt?.cartId;if(!paidId||paidId!==chosen()){refresh({force:true});return;}sequence++;selectedId=null;cart=null;status='paid';loading=false;render();});
 document.addEventListener('shipsimple:shared-update',event=>{const domains=event.detail?.domains||[];if(domains.some(d=>['all','register','inventory-purchasing','workspace-layouts'].includes(d)))refresh({force:true});if(domains.some(d=>['all','workspace-layouts'].includes(d)))void refreshLayout();});
 const timer=setInterval(()=>{if(document.visibilityState==='visible')refresh();},2500);
 const fitHeader=()=>{document.documentElement.style.setProperty('--cs-header-height',Math.ceil(header.getBoundingClientRect().height)+'px');document.documentElement.style.setProperty('--cs-viewport-width',document.documentElement.clientWidth+'px');};new ResizeObserver(fitHeader).observe(header);fitHeader();refresh({force:true});
 const controller={refresh,selectCart,registerNavigation(){if(navigationReady)return;navigationReady=true;applyNavigation({initial:true});renderKey='';render();},get requestedCartId(){return allowed()?chosen():null;},get selectedCartId(){return cart?.status==='open'?cart.id:null;},disconnect(){stopped=true;sequence++;layoutGeneration++;layoutRead=null;layoutHint=null;clearInterval(timer);clearTimeout(expiryTimer);primary.removeEventListener('click',taskClicked);document.removeEventListener('close',taskClosed,true);tools.disconnect();}};header.counterShell=controller;return controller;
}
