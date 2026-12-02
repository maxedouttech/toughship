import {icon} from './counter-icons.mjs';

const element=(tag,text,css)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(css)node.className=css;return node;};
const WORKSPACES=[
 ['stocktake-dialog','.st-head','Physical stock count','Scan each product and enter what is physically here.','registers'],
 ['retail-inventory-dialog','.ri-head','Items & supplies','Products, barcodes and stock, in one place.','registers'],
 ['reports-hub-dialog','.rh-head','Your store at a glance','Choose a report, then the dates you want to see.','prices'],
 ['ca-dialog','.ca-heading','Customer care','Find a customer, an invoice or a service price.','store'],
 ['ms-dialog','.ms-heading','Mailboxes & packages','Manage mailbox rentals or find a package waiting here.','store'],
 ['device-check-dialog','.dc-heading','This register','Choose the piece of equipment you want to check.','printer'],
 ['returns-dialog','.rd-head','Customer returns','Start with the label or code the customer brought.','shipping'],
 ['shipping-overview-dialog','.so-heading','Shipping reports','Review saved shipping sales and carrier costs.','shipping'],
 ['accounting-export-dialog','.ae-heading','For your bookkeeper','Review the dates, then download the records you need.','prices'],
 ['backup-dialog','.dialog-heading','Keep your store records safe','Save a backup or recover your saved store records.','backups'],
 ['notifications-dialog','.nt-heading','Customer messages','Choose the messages your store sends to customers.','extras'],
 ['staff-dialog','.staff-heading','Your team','Clock in, take a break or review the team’s hours.','store'],
 ['cu-dialog','.cu-heading','Everyday label tools','Choose a label, check the preview, then print.','printer'],
 ['customer-import-dialog','.ci-heading','Your address book','Bring in customer contacts or save a copy for your records.','store'],
 ['imported-labels-dialog','.il-head','A label you already have','Open the customer’s saved label, then check the print preview.','printer'],
 ['ip-dialog','.ip-head','Stock & deliveries','Find a supplier, place an order or receive a delivery.','registers'],
 ['ld-dialog','.ld-head','Your store’s labels','Use a saved label or make a new one for the store.','printer'],
 ['mf-dialog','.mf-head','Mailbox paperwork','Prepare and manage the customer’s mailbox application drafts.','store'],
 ['carrier-billing-dialog','.cb-head','Carrier costs','Compare carrier invoices with the store’s saved shipping records.','prices'],
 ['continuity-dialog','.ct-heading','Store backup connection','Check the backup device and keep the registers ready.','backups'],
 ['carrier-closeout-dialog','.dialog-heading','Carrier paperwork','Prepare forms for saved shipments or reopen the original result.','shipping'],
 ['pricing-dialog','.dialog-heading','Shipping prices','Set the markup or a special rule for a carrier.','prices']
];
const TOOL_HELP={
 'station-history':'Find saved shipments and tracking.',
 'station-dropoffs':'Receive prepaid packages.',
 'station-customers':'Accounts, invoices & service prices.',
 'station-claims':'Track damaged or lost package claims.',
 'station-postage-prices':'USPS stamps & retail price reference.',
 'station-pickup-alerts':'Notify customers of waiting packages.',
 'station-mail-services':'Packages waiting for customer pickup.',
 'station-mailboxes':'Rentals, renewals and the mailbox wall.',
 'station-stocktake':'Scan products and count shelf stock.',
 'station-inventory':'Retail items, photos, icons & stock.',
 'station-utilities':'Notary logbook, Fragile labels & CSV.',
 'station-reports':'Daily sales, margins & store totals.',
 'station-devices':'Test Zebra, receipt printer & readers.',
 'settings-button':'Store info, markup, EasyPost & PINs.',
 'station-z-report':'End-of-shift cash count & Z-Report.',
 'station-customs-invoice':'International customs & HS tariff.',
 'station-freight-crating':'LTL freight & custom wood crating.',
 'station-setup-guide':'Guided store setup, step by step.',
 'help-button':'Shortcuts, screen colors & text size.'
};
const INTRO_WORKSPACES=new Set(['retail-inventory-dialog','reports-hub-dialog','ca-dialog','ms-dialog','device-check-dialog','shipping-overview-dialog','accounting-export-dialog','backup-dialog','notifications-dialog','staff-dialog','customer-import-dialog','ip-dialog','mf-dialog','carrier-billing-dialog','continuity-dialog','pricing-dialog']);
let current;
export function initCounterWorkspaces(){
 if(current)return current;
 const sheet=element('link');sheet.rel='stylesheet';sheet.href=new URL('./counter-workspaces.css',import.meta.url).href;document.head.append(sheet);
 function enhance(dialog){
  const definition=WORKSPACES.find(([id])=>dialog.id===id);if(!definition)return;
  const [,selector,eyebrow,copy,art]=definition,head=dialog.querySelector(selector),title=head?.querySelector('h2');if(!head||!title||head.dataset.workspacePolished)return;
  head.dataset.workspacePolished='true';head.classList.add('cw-workspace-head');dialog.dataset.counterWorkspace='true';
  let text=title.parentElement;if(text===head){text=element('div');head.insertBefore(text,title);text.append(title);}text.classList.add('cw-heading-copy');
  const picture=element('span',undefined,'cw-heading-picture'),image=element('img');image.src=new URL('./setup-art/'+art+'.svg',import.meta.url).href;image.alt='';image.width=84;image.height=70;picture.setAttribute('aria-hidden','true');picture.append(image);text.prepend(picture);
  const kicker=text.querySelector('[class$="-kicker"],.eyebrow');if(kicker){kicker.textContent=eyebrow;kicker.classList.add('cw-heading-kicker');}else{const note=element('p',eyebrow,'cw-heading-kicker');title.before(note);}
  if(![...text.children].some(node=>node.tagName==='P'&&!node.classList.contains('cw-heading-kicker'))){const description=element('p',copy,'cw-heading-description');if(INTRO_WORKSPACES.has(dialog.id))description.dataset.counterIntro='true';title.after(description);}
  // These static subtitles are introductory only. Register/employee identity,
  // changing status and all task instructions remain outside this allowlist.
  for(const subtitle of text.querySelectorAll('.ri-subtitle,.ca-subtitle'))subtitle.dataset.counterIntro='true';
  for(const button of head.querySelectorAll('button'))if(button.textContent.trim()==='×'){button.replaceChildren(icon('close',18),element('span','Close'));button.classList.add('cw-close');}
 }
 function refineTools(){const menu=document.getElementById('cs-tools-content');if(!menu)return;for(const [id,copy]of Object.entries(TOOL_HELP)){const button=menu.querySelector('#'+id);if(!button||button.dataset.workspacePolished)continue;button.dataset.workspacePolished='true';const name=button.getAttribute('aria-label')||button.textContent.trim();button.setAttribute('aria-label',name);const label=element('span',undefined,'cw-tool-title ss-icon-label');for(const child of [...button.childNodes])if(!(child instanceof Element&&child.classList.contains('ss-icon')))label.append(child);button.append(label);const note=element('small',copy,'cw-tool-copy');note.id='cw-tool-copy-'+id;button.append(note);button.setAttribute('aria-describedby',[button.getAttribute('aria-describedby'),note.id].filter(Boolean).join(' '));}}
 const refresh=()=>{for(const dialog of document.querySelectorAll('dialog'))enhance(dialog);refineTools();};
 refresh();
 const observer=new MutationObserver(records=>{if(records.some(record=>[...record.addedNodes].some(node=>node.nodeType===1&&(node.matches?.('dialog')||node.querySelector?.('dialog')))))refresh();});observer.observe(document.body,{childList:true});
 document.addEventListener('beforetoggle',event=>{if(event.target instanceof HTMLDialogElement&&event.newState==='open')enhance(event.target);},true);
 document.addEventListener('shipsimple:tools-organized',refineTools);
 window.addEventListener('pagehide',()=>observer.disconnect(),{once:true});
 return current={refresh};
}
