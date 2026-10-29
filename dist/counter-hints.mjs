// Small, optional explanations. Hint content is static and never reads field values.
const HINTS=[
 ['#weightLb,#weightOz,[data-box-field="weightLb"],[data-box-field="weightOz"]','Weigh the packed box, including its packing materials. Use pounds and ounces together.'],
 ['#length,#width,#height,[data-box-field="length"],[data-box-field="width"],[data-box-field="height"]','Measure the outside of the packed box in inches. Include any part that sticks out.'],
 ['#shipDate','Choose the day this package will be given to the carrier. A different date needs fresh shipping prices.'],
 ['#addressType','Choose whether the delivery address is a home, business or PO Box. This can change the available shipping services.'],
 ['#declaredValue,[data-box-field="declaredValue"]','Enter the goods’ value if the selected service asks for it. Review the carrier’s coverage rules.'],
 ['#fast-cash-received,#register-cash-received','Enter the cash the customer handed you. ShipSimple calculates the change.'],
 ['#register-till-opening','Count the cash already in this drawer before today’s sales. This is the starting cash, not a sale.'],
 ['#station-open-setup','Choose website prices or connected automatic rates. Your entered addresses and box measurements stay here.'],
 ['#ri-barcode','Scan the product’s existing barcode, or create a store barcode if it does not have one. Save the item before printing its stickers.'],
 ['#ri-reorder','This is a low-stock reminder. It does not automatically order more products.'],
 ['#ip-count-reviewed','Count only the usable items that arrived. Saving the reviewed delivery adds that quantity to stock.'],
 ['#ms-lease-start','Choose when this rental begins. Later renewal dates change after the rental payment is saved and linked.'],
 ['#mw-arrange','Match the drawing to your real mailbox wall. Moving a door here does not change its customer, rental or payment.'],
 ['#mw-columns','Choose how many mailboxes are side by side in each row of your real wall.'],
 ['#rh-download','Download every matching row for the report you reviewed, including rows on other pages.'],
 ['#rh-print','Print the visible page of detail with the report totals. The printed row count shows what is included.'],
 ['#settings-search','Type what you want to change, such as printer, tax, mailbox or receipt.'],
 ['#ci-file','Import contact details only. Balances and payment history stay with their original records.'],
 ['#staff-idle','This signs staff out after inactivity. It does not clock them out.'],
 ['#manager-lock','Return to the counter and lock owner settings. Use each form’s Save button to keep its changes first.']
];

let initialized;
export function initCounterHints(){
 if(initialized)return initialized;
 const stylesheet=document.createElement('link');stylesheet.rel='stylesheet';stylesheet.href=new URL('./counter-hints.css',import.meta.url).href;document.head.append(stylesheet);
 const guide=document.getElementById('help-dialog');if(guide){const copy=document.createElement('p');copy.className='field-hint';copy.textContent='For a short hint, pause over a field or move to it with Tab. Hints disappear when you type. Escape hides a hint without changing your entry.';guide.append(copy);}
 const tip=document.createElement('div');tip.id='counter-hint';tip.className='counter-hint';tip.setAttribute('role','tooltip');tip.hidden=true;
 const popover=typeof tip.showPopover==='function';if(popover)tip.setAttribute('popover','manual');document.body.append(tip);
 const rules=HINTS.map(([selector,text],index)=>{const description=document.createElement('span');description.id='counter-hint-description-'+index;description.hidden=true;description.textContent=text;document.body.append(description);return {selector,text,id:description.id};});
 let active=null,hovered=null,focused=null,dismissed=null,openTimer,closeTimer,frame=0,lastPointer=0;
 const visible=target=>target?.isConnected&&!target.disabled&&!target.closest('[hidden],[inert]')&&target.type!=='password'&&target.getClientRects().length>0;
 const ruleFor=target=>rules.find(rule=>target?.matches?.(rule.selector));
 function targetFor(target){if(!(target instanceof Element))return null;for(const rule of rules){const found=target.closest(rule.selector);if(found&&visible(found))return found;}return null;}
 function annotate(root){if(!(root instanceof Element||root instanceof Document))return;for(const rule of rules){const targets=[...(root instanceof Element&&root.matches(rule.selector)?[root]:[]),...root.querySelectorAll(rule.selector)];for(const target of targets){const ids=(target.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean);if(!ids.includes(rule.id))target.setAttribute('aria-describedby',[...ids,rule.id].join(' '));}}}
 function hide(){clearTimeout(openTimer);clearTimeout(closeTimer);openTimer=closeTimer=null;if(popover&&tip.matches(':popover-open'))tip.hidePopover();tip.hidden=true;active=null;}
 function place(){frame=0;if(!active||!visible(active)){hide();return;}const r=active.getBoundingClientRect(),dialog=active.closest('dialog[open]'),bounds=dialog?.getBoundingClientRect(),leftEdge=Math.max(12,(bounds?.left??0)+10),rightEdge=Math.min(innerWidth-12,(bounds?.right??innerWidth)-10),topEdge=Math.max(12,(bounds?.top??0)+10),bottomEdge=Math.min(innerHeight-12,(bounds?.bottom??innerHeight)-10);tip.style.maxWidth=Math.max(100,Math.min(340,rightEdge-leftEdge))+'px';const width=tip.offsetWidth,height=tip.offsetHeight;let left=Math.max(leftEdge,Math.min(r.left,rightEdge-width)),top=r.top-height-9;if(top<topEdge)top=r.bottom+9;if(top+height>bottomEdge)top=Math.max(topEdge,bottomEdge-height);tip.style.left=Math.round(left)+'px';tip.style.top=Math.round(top)+'px';}
 function show(target){clearTimeout(openTimer);if(!visible(target)||target===dismissed)return;const rule=ruleFor(target);if(!rule)return;hide();const host=target.closest('dialog[open]')||document.body;host.append(tip);tip.textContent=rule.text;tip.hidden=false;active=target;if(popover)tip.showPopover();place();}
 function schedule(target,delay){clearTimeout(openTimer);clearTimeout(closeTimer);if(!target||target===dismissed)return;openTimer=setTimeout(()=>{if(target===hovered||target===focused)show(target);},delay);}
 function closeLater(){clearTimeout(closeTimer);closeTimer=setTimeout(()=>{if(active!==focused&&active!==hovered&&!tip.matches(':hover'))hide();},140);}
 document.addEventListener('pointerover',event=>{if(tip.contains(event.target)){clearTimeout(closeTimer);return;}if(event.pointerType==='touch')return;const target=targetFor(event.target);if(target===hovered)return;hovered=target;if(target){if(!tip.contains(event.relatedTarget))dismissed=null;schedule(target,650);}else closeLater();});
 document.addEventListener('pointerout',event=>{if(tip.contains(event.relatedTarget))return;const next=targetFor(event.relatedTarget);if(hovered&&next!==hovered){hovered=next;if(dismissed&&!next)dismissed=null;closeLater();}if(tip.contains(event.target))closeLater();});
 document.addEventListener('focusin',event=>{focused=targetFor(event.target);dismissed=null;if(active&&active!==focused)hide();if(focused&&Date.now()-lastPointer>500)schedule(focused,350);});
 document.addEventListener('focusout',()=>{focused=null;closeLater();});
 document.addEventListener('pointerdown',event=>{lastPointer=Date.now();dismissed=targetFor(event.target);hide();},true);
 document.addEventListener('click',()=>hide(),true);
 document.addEventListener('input',event=>{if(targetFor(event.target)){dismissed=targetFor(event.target);hide();}},true);
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&active){dismissed=active;hide();event.preventDefault();event.stopImmediatePropagation();return;}if(event.key.length===1||['Backspace','Delete','Enter'].includes(event.key)){dismissed=targetFor(event.target);hide();}},true);
 const reposition=()=>{if(active&&!frame)frame=requestAnimationFrame(place);};window.addEventListener('resize',reposition);document.addEventListener('scroll',reposition,true);
 document.addEventListener('close',()=>hide(),true);window.addEventListener('blur',()=>hide());
 const observer=new MutationObserver(records=>{for(const record of records){if(record.type==='childList')for(const added of record.addedNodes)if(added instanceof Element&&added!==tip)annotate(added);}if(active&&!visible(active))hide();});observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','hidden','inert']});
 for(const name of ['shipsimple:staff','shipsimple:manager','shipsimple:state'])document.addEventListener(name,()=>hide());
 window.addEventListener('beforeprint',hide);window.addEventListener('pagehide',()=>{hide();observer.disconnect();cancelAnimationFrame(frame);},{once:true});
 annotate(document);initialized={hide};return initialized;
}
