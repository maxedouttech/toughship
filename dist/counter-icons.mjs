// Original ShipSimple line illustrations. No font, external sprite, IDs or network.
const NS='http://www.w3.org/2000/svg';
const shapes={
 packing:'<path class="ss-icon-wash" d="m4 10 8 3 8-3v9l-8 3-8-3Z"/><path d="m4 10 8 3 8-3M12 13v9M4 10v9l8 3 8-3v-9M4 10 1 6l8-3 3 4 3-4 8 3-3 4M9 3v-1h6v1"/>',
 tube:'<path class="ss-icon-wash" d="M7 3h10v18H7Z"/><ellipse cx="12" cy="3" rx="5" ry="2"/><path d="M7 3v18c0 3 10 3 10 0V3M7 18c0 3 10 3 10 0M10 8v6"/>',
 up:'<path d="M12 21V3m-7 7 7-7 7 7"/>',
 down:'<path d="M12 3v18m-7-7 7 7 7-7"/>',
 parcel:'<path class="ss-icon-wash" d="m3 7 9-4 9 4v11l-9 4-9-4Z"/><path d="m3 7 9 4 9-4M12 11v11M3 7v11l9 4 9-4V7l-9-4-9 4Zm4.5-2 9 4v4M6 15l3 1.3"/>',
 parcels:'<path class="ss-icon-wash" d="m2 12 5-2 5 2v7l-5 2-5-2Zm11-7 5-2 5 2v8l-5 2-5-2Z"/><path d="m2 12 5 2 5-2M7 14v7m-5-9v7l5 2 5-2v-7l-5-2-5 2Zm11-7 5 2 5-2m-5 2v8m-5-10v8l5 2 5-2V5l-5-2-5 2Z"/>',
 sender:'<circle class="ss-icon-wash" cx="9" cy="8" r="4"/><path d="M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21v-2a6 6 0 0 1 11-3M16 15h6m-3-3 3 3-3 3M14 21h8"/>',
 recipient:'<circle class="ss-icon-wash" cx="15" cy="8" r="4"/><path d="M15 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm7 9v-2a6 6 0 0 0-11-3M2 15h6m-3-3 3 3-3 3M2 21h8"/>',
 address:'<path class="ss-icon-wash" d="M12 22s8-8 8-13a8 8 0 1 0-16 0c0 5 8 13 8 13Z"/><path d="M12 22s8-8 8-13a8 8 0 1 0-16 0c0 5 8 13 8 13Z"/><circle cx="12" cy="9" r="2.7"/>',
 store:'<path class="ss-icon-wash" d="M4 10h16v11H4ZM4 3h16l2 6H2Z"/><path d="M4 13v8h16v-8M2 9l2-6h16l2 6M2 9v1a2.5 2.5 0 0 0 5 0V9m0 1a2.5 2.5 0 0 0 5 0V9m0 1a2.5 2.5 0 0 0 5 0V9m0 1a2.5 2.5 0 0 0 5 0V9M9 21v-6h6v6"/>',
 scale:'<rect class="ss-icon-wash" x="3" y="5" width="18" height="16" rx="3"/><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 5V3h10v2M7 13a5 5 0 0 1 10 0Zm5-2 2-3M8 18h8"/>',
 ruler:'<path class="ss-icon-wash" d="M3 16 16 3l5 5L8 21Z"/><path d="M3 16 16 3l5 5L8 21ZM7 12l2 2m1-5 2 2m1-5 2 2M4 17l2 2m10-16 5 5"/>',
 envelope:'<rect class="ss-icon-wash" x="2" y="5" width="20" height="15" rx="3"/><rect x="2" y="5" width="20" height="15" rx="3"/><path d="m3 7 9 7 9-7M3 19l6-6m12 6-6-6"/>',
 pouch:'<path class="ss-icon-wash" d="M6 5h12l2 15a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1Z"/><path d="M6 5h12l2 15a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1ZM8 5V3h8v2M7 8h10M9 12h6"/>',
 irregular:'<path class="ss-icon-wash" d="m3 8 5-5h8l5 5v9l-6 4H7l-4-6Z"/><path d="m3 8 5-5h8l5 5v9l-6 4H7l-4-6ZM3 8l8 3 10-3M11 11v10m-3-18 8 5"/>',
 tape:'<ellipse class="ss-icon-wash" cx="11" cy="8" rx="8" ry="5"/><path d="M3 8v6c0 3 4 5 8 5h3m5-11v4M3 8c0-3 4-5 8-5s8 2 8 5-4 5-8 5-8-2-8-5Zm14 6h5v7h-8l3-3Z"/><ellipse cx="11" cy="8" rx="3" ry="1.6"/>',
 cushioning:'<rect class="ss-icon-wash" x="3" y="3" width="18" height="18" rx="3"/><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="2"/><circle cx="16" cy="8" r="2"/><circle cx="8" cy="16" r="2"/><circle cx="16" cy="16" r="2"/>',
 tools:'<path class="ss-icon-wash" d="M14 4a6 6 0 0 0-7 7L3 16a3 3 0 0 0 5 4l5-6a6 6 0 0 0 7-7l-4 4-3-3 4-4Z"/><path d="M14 4a6 6 0 0 0-7 7L3 16a3 3 0 0 0 5 4l5-6a6 6 0 0 0 7-7l-4 4-3-3 4-4ZM6 17l.1.1"/>',
 compare:'<path class="ss-icon-wash" d="M3 4h7v17H3Zm11 4h7v13h-7Z"/><path d="M3 4h7v17H3Zm11 4h7v13h-7ZM5.5 8h2M5.5 12h2m9 0h2m-13 4h2m9 0h2M12 2h9m-3-2 3 2-3 2"/>',
 truck:'<path class="ss-icon-wash" d="M2 5h12v13H2Zm12 5h4l4 4v4h-8Z"/><path d="M2 18V5h12v13m0-8h4l4 4v4h-3M7 18h9M14 14h8"/><circle cx="5" cy="18" r="3"/><circle cx="18" cy="18" r="3"/>',
 register:'<path class="ss-icon-wash" d="M5 3h13v7H5ZM3 14h18v7H3Z"/><path d="M5 3h13v7H5ZM3 14l2-4h13l3 4v7H3Zm0 3h18M10 20h4M8 6h7m-8 6h.1m4 0h.1m4 0h.1"/>',
 receipt:'<path class="ss-icon-wash" d="M5 2 8 4l4-2 4 2 3-2v20l-3-2-4 2-4-2-3 2Z"/><path d="M5 2 8 4l4-2 4 2 3-2v20l-3-2-4 2-4-2-3 2ZM8 8h8m-8 4h8m-8 4h4"/>',
 cash:'<rect class="ss-icon-wash" x="2" y="6" width="20" height="13" rx="2"/><rect x="2" y="6" width="20" height="13" rx="2"/><path d="M5 3h14M2 10a4 4 0 0 0 4-4m12 0a4 4 0 0 0 4 4M2 15a4 4 0 0 1 4 4m12 0a4 4 0 0 1 4-4"/><circle cx="12" cy="12.5" r="3"/>',
 card:'<rect class="ss-icon-wash" x="2" y="5" width="20" height="14" rx="3"/><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 9h20M6 15h4m4 0h4"/>',
 printer:'<path class="ss-icon-wash" d="M2 9h20v9H2Z"/><path d="M6 8V2h12v6M6 18H2V9h20v9h-4M6 14h12v8H6Zm3 3h6M5 11h.1"/>',
 label:'<path class="ss-icon-wash" d="M3 3h10l9 9-10 10-9-9Z"/><path d="M3 3h10l9 9-10 10-9-9Z"/><circle cx="7.5" cy="7.5" r="1.3"/><path d="m10 13 4-4m-1 7 4-4"/>',
 barcode:'<rect class="ss-icon-wash" x="2" y="4" width="20" height="16" rx="2"/><path d="M2 8V4h4m12 0h4v4M2 16v4h4m12 0h4v-4M6 8v8m3-8v8m3-8v8m2-8v8m4-8v8"/>',
 history:'<circle class="ss-icon-wash" cx="13" cy="12" r="9"/><path d="M3 10a9 9 0 1 1 1 7M3 4v6h6m4-4v6l4 2"/>',
 customers:'<circle class="ss-icon-wash" cx="9" cy="8" r="4"/><path d="M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21v-2a7 7 0 0 1 14 0v2M17 4a4 4 0 0 1 0 8m2 3a6 6 0 0 1 3 6"/>',
 mailbox:'<path class="ss-icon-wash" d="M3 11a7 7 0 0 1 14 0v6H3Zm14 6h5v-6a7 7 0 0 0-7-7"/><path d="M3 11a7 7 0 0 1 14 0v6H3Zm14 6h5v-6a7 7 0 0 0-7-7M8 17v5m4-5v5M6 12h8m0-4h7V2h-5v6"/>',
 document:'<path class="ss-icon-wash" d="M5 2h9l5 5v15H5Z"/><path d="M5 2h9l5 5v15H5Zm9 0v6h5M8 12h8m-8 4h8m-8 3h4"/>',
 chart:'<path class="ss-icon-wash" d="M4 15h4v6H4Zm6-5h4v11h-4Zm6-6h4v17h-4Z"/><path d="M2 2v20h20M6 18v-3m6 3v-8m6 8V4"/>',
 clock:'<circle class="ss-icon-wash" cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 3"/>',
 lock:'<rect class="ss-icon-wash" x="4" y="10" width="16" height="12" rx="3"/><rect x="4" y="10" width="16" height="12" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3m-5 5v3"/>',
 shield:'<path class="ss-icon-wash" d="m12 2 9 4v6c0 5-5 9-9 11-4-2-9-6-9-11V6Z"/><path d="m12 2 9 4v6c0 5-5 9-9 11-4-2-9-6-9-11V6Zm-5 10 3 3 7-7"/>',
 settings:'<circle class="ss-icon-wash" cx="12" cy="12" r="9"/><path d="m9 3 1-2h4l1 2 3 2 2 .2 2 3-1 2v3l1 2-2 3-2 .2-3 2-1 2h-4l-1-2-3-2-2-.2-2-3 1-2v-3l-1-2 2-3L6 5Z"/><circle cx="12" cy="12" r="3"/>',
 help:'<circle class="ss-icon-wash" cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="10"/><path d="M9 8a3 3 0 1 1 4 3c-1 .4-1 1-1 3m0 3h.1"/>',
 add:'<circle class="ss-icon-wash" cx="12" cy="12" r="10"/><path d="M12 5v14M5 12h14"/>',
 remove:'<circle class="ss-icon-wash" cx="12" cy="12" r="10"/><path d="M5 12h14"/>',
 trash:'<path class="ss-icon-wash" d="m5 7 1 15h12l1-15Z"/><path d="M3 6h18M8 6V2h8v4M5 6l1 16h12l1-16M10 10v8m4-8v8"/>',
 edit:'<path class="ss-icon-wash" d="m4 15 11-11 5 5L9 20l-6 1Z"/><path d="m4 15 11-11a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3L9 20l-6 1Zm9-9 5 5M4 15l5 5"/>',
 save:'<path class="ss-icon-wash" d="M3 3h15l3 3v15H3Z"/><path d="M3 3h15l3 3v15H3ZM7 3v6h10V3M7 21v-8h10v8m-3-5v3"/>',
 copy:'<rect class="ss-icon-wash" x="7" y="7" width="14" height="15" rx="2"/><rect x="7" y="7" width="14" height="15" rx="2"/><path d="M17 7V2H2v15h5m4-6h6m-6 4h6"/>',
 upload:'<path class="ss-icon-wash" d="M3 16h18v6H3Z"/><path d="M3 16v6h18v-6M12 16V2m-5 5 5-5 5 5"/>',
 download:'<path class="ss-icon-wash" d="M3 16h18v6H3Z"/><path d="M3 16v6h18v-6M12 2v14m-5-5 5 5 5-5"/>',
 search:'<circle class="ss-icon-wash" cx="10" cy="10" r="7"/><circle cx="10" cy="10" r="7"/><path d="m15 15 7 7"/>',
 check:'<circle class="ss-icon-wash" cx="12" cy="12" r="10"/><path d="m5 12 5 5L20 6"/>',
 close:'<path d="m6 6 12 12M18 6 6 18"/>',
 back:'<path d="M21 12H3m7-7-7 7 7 7"/>',
 next:'<path d="M3 12h18m-7-7 7 7-7 7"/>',
 refresh:'<path class="ss-icon-wash" d="M3 12a9 9 0 1 0 3-7Z"/><path d="M3 12a9 9 0 1 0 3-7M3 3v9h9"/>',
 email:'<rect class="ss-icon-wash" x="2" y="5" width="20" height="15" rx="3"/><rect x="2" y="5" width="20" height="15" rx="3"/><path d="m3 7 9 7 9-7M16 2h5"/>',
 international:'<circle class="ss-icon-wash" cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12h20M4 6h16M4 18h16"/>',
 stock:'<path class="ss-icon-wash" d="m3 12 4-2 5 2v8l-5 2-4-2Zm10-8 4-2 5 2v8l-5 2-4-2Z"/><path d="m3 12 4 2 5-2M7 14v8m-4-10v8l4 2 5-2v-8l-5-2-4 2Zm10-8 4 2 5-2m-5 2v8m-4-10v8l4 2 5-2V4l-5-2-4 2Z"/>',
 supplier:'<path class="ss-icon-wash" d="M3 8 12 3l9 5v14H3Z"/><path d="M3 8 12 3l9 5v14H3ZM8 22v-8h8v8M7 9h.1m5-2h.1M17 9h.1m-5 9h.1"/>',
 calendar:'<rect class="ss-icon-wash" x="3" y="4" width="18" height="18" rx="2"/><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M7 2v5m10-5v5M3 10h18m-14 4h.1m5 0h.1m5 0h.1m-10 4h.1m5 0h.1"/>',
 eye:'<path class="ss-icon-wash" d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12Z"/><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12Z"/><circle cx="12" cy="12" r="3"/>',
 backup:'<path class="ss-icon-wash" d="M3 13h18v9H3Z"/><path d="M3 13h18v9H3Zm4 4h6M8 9 12 5l4 4m-4 4V2m6 16h.1"/>',
 practice:'<path class="ss-icon-wash" d="m3 8 9-5 9 5-9 5Z"/><path d="m3 8 9-5 9 5-9 5Zm4 3v7c3 3 7 3 10 0v-7m4-3v8"/>',
 return:'<path class="ss-icon-wash" d="m9 8 6-3 6 3v10l-6 3-6-3Z"/><path d="m9 8 6-3 6 3v10l-6 3-6-3M9 8l6 3 6-3m-6 3v10M2 8h7m-4-3-3 3 3 3M2 16h5"/>',
 cart:'<path class="ss-icon-wash" d="M5 7h17l-2 10H7Z"/><path d="M1 3h3l3 14h13l2-10H5m3 10-1 3h13M10 7V4h8v3M10 10v4m6-4v4"/><circle cx="9" cy="22" r="1"/><circle cx="19" cy="22" r="1"/>',
 stamp:'<path class="ss-icon-wash" d="M5 2h14v2h3v4h-2v3h2v4h-2v3h2v4H2v-4h2v-3H2v-4h2V8H2V4h3Z"/><path d="M5 2h14v2h3v4h-2v3h2v4h-2v3h2v4H2v-4h2v-3H2v-4h2V8H2V4h3ZM7 7h10v10H7Zm3 4 2-2 2 2m-4 3h4"/>'
};
export const COUNTER_ICON_NAMES=Object.freeze(Object.keys(shapes));
export function icon(name,size=24){
  if(!Object.hasOwn(shapes,name))throw new TypeError('Choose a known counter icon.');
  if(!Number.isFinite(size)||size<12||size>64)throw new TypeError('Counter icons use sizes from12to64.');
  const svg=document.createElementNS(NS,'svg');svg.classList.add('ss-icon');svg.dataset.icon=name;svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('width',String(size));svg.setAttribute('height',String(size));svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.7');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');svg.innerHTML=shapes[name];return svg;
}
const IDS={
 'fast-paste-sender':'copy','fast-paste-recipient':'copy','fa-title':'address','fa-read':'eye','fa-use':'check','fast-cash-buy':'printer','history-title':'history','psl-title':'barcode','psl-close':'close','psl-preview':'eye','psl-print':'printer','manager-shipping-overview':'chart','so-title':'chart','so-view':'eye','so-download':'download','so-close':'close','history-find':'search','history-clear':'refresh','history-next':'next','history-previous':'back','station-new-shipment':'parcel','station-register':'register','station-customers':'customers','station-history':'history','station-mail-services':'mailbox','station-utilities':'label','station-staff':'customers','settings-button':'settings','help-button':'help',
 'station-step-1':'address','station-step-2':'parcels','station-step-3':'compare','station-step-4':'printer','customer-sender-title':'sender','counter-recipient-title':'recipient',
 'price-title':'cash','package-title':'parcels','carriers-title':'compare','pb-title':'cash','pb-add':'add','pb-close':'close','settings-title':'settings','help-title':'help','connections-title':'compare','reset-title':'refresh','register-title':'register','ca-title':'customers','cu-title':'label','ms-title':'mailbox','me-title':'mailbox','ci-title':'upload','ip-title':'stock','ld-title':'label','mf-title':'document','mi-title':'calendar','nt-title':'email','ae-title':'chart','staff-title':'customers','readiness-title':'shield','il-title':'printer','pricing-title':'compare','reports-title':'chart','backup-title':'backup','packing-manager-title':'tape','operations-title':'parcels','carrier-closeout-title':'truck','browser-helper-title':'tools',
 'packing-section-title':'packing','add-package-box':'parcels','copy-package':'copy','copy-sender-details':'copy','copy-total':'register','copy-summary':'copy','new-package':'refresh','confirm-reset':'parcel','station-back':'back','station-next':'next','station-carrier-link':'truck','station-open-setup':'settings','station-use-websites':'international','review-label':'check','buy-label':'printer','manual-complete-button':'check','auto-manual-complete-button':'check','station-manual-register':'register','website-begin-button':'truck','station-register-shipment':'register',
 'manager-readiness':'shield','manager-staff':'customers','manager-mail-services':'mailbox','manager-customers':'customers','manager-counter-utilities':'label','manager-customer-import':'upload','manager-stock-orders':'stock','manager-label-designer':'label','manager-carrier-paperwork':'truck','manager-notifications':'email','manager-mailbox-forms':'document','manager-mailbox-id-report':'calendar','manager-bookkeeper-export':'chart','packing-setup-link':'edit','packing-add-item':'tape','packing-save-catalog':'save','packing-cancel':'back',
 'cu-labels-tab':'label','cu-catalog-tab':'barcode','cu-import-label':'printer','cu-stock-orders':'stock','cu-postage-balance':'cash','postage-balance-title':'envelope','cu-label-designer':'edit','ca-notifications':'email','history-carrier-paperwork':'truck','cu-preview-label':'eye','cu-print-zebra':'printer','cu-print-browser':'printer','cu-download-zpl':'download','cu-preview-csv':'eye','cu-save-csv':'save','mi-export':'download',
 'open-practice':'practice','practice-fill-example':'parcels','practice-close':'back','practice-label-preview':'eye','practice-inline-label-preview':'eye','report-csv':'download','report-save':'save','report-today':'calendar','local-reports-button':'chart','browser-helper-button':'tools','register-pay-cash':'cash','print-quote':'printer'
};
const ACTIONS=new Map(Object.entries({
 'close':'close','cancel':'back','back':'back','save':'save','save changes':'save','save settings':'save','save draft':'save','add':'add','remove':'remove','add item':'add','+ add item':'add','remove item':'trash','remove box':'remove','remove this stamp type':'remove','use box 1 size':'copy','undo':'return','edit':'edit','edit details':'edit','search':'search','find':'search','refresh':'refresh','try prices again':'refresh','download csv':'download','export csv':'download','save this view as csv':'download','print receipt':'printer','print customer receipt':'printer','print drop-off receipt':'printer','show dates':'calendar','show report':'chart','open rental':'mailbox','renew rental':'calendar','rent this mailbox':'mailbox','receive package':'parcels','receive prepaid package':'parcels','add customer':'customers','new customer':'customers','new invoice':'receipt','open this mailbox record':'mailbox','suppliers':'supplier','orders & low stock':'stock','forwarding':'truck','renewal follow-up':'calendar','incoming packages':'parcels','mailboxes':'mailbox','send this email':'email','queue this email':'email','preview email':'eye','check secure connection':'shield','create a label layout':'edit','preview label':'eye','print one copy':'printer','make shelf label':'barcode','preview & print':'printer','duplicate':'copy','save as new template':'copy','add heading':'add','add note':'add','add barcode':'barcode','add separator':'add','add logo':'upload','move up':'up','move down':'down','record carrier handoff':'truck','back to today':'back','back to mailboxes':'back','back to mailbox drafts':'back'
}));
const ENVELOPES=new Set(['FedExEnvelope','UPSLetter','FlatRateEnvelope','FlatRateLegalEnvelope','FlatRatePaddedEnvelope','FlatRateWindowEnvelope','FlatRateCardboardEnvelope','SmallFlatRateEnvelope','ExpressFlatRateEnvelope','ExpressFlatRateLegalEnvelope','ExpressFlatRatePaddedEnvelope','DHLExpressEnvelope']);
const POUCHES=new Set(['FedExPak','Pak','DHLFlyer']);
const TUBES=new Set(['FedExTube','Tube']);
const PACKAGING_ICONS={box:'parcel',envelope:'envelope',pouch:'pouch',irregular:'irregular',fedex:'parcel',ups:'parcel',usps:'parcel',dhl:'parcel','usps-parcel':'parcel','usps-letter':'envelope','usps-flat':'envelope','usps-letter-postage':'envelope','usps-flat-postage':'envelope'};
const SKIP='svg,option,label,input,textarea,select,script,style,template,[data-no-counter-icons],#cu-print-sheet,#ms-print-sheet,#ops-custody-receipt,.register-receipt,.customer-receipt,.receipt-content,.print-only,[data-print-only]';
const normalize=value=>String(value||'').replace(/\s+/g,' ').trim().toLowerCase();
let installed;
export function initCounterIcons({root=document}={}){
  if(installed)return installed;
  if(!document.getElementById('counter-icons-style')){const sheet=document.createElement('link');sheet.id='counter-icons-style';sheet.rel='stylesheet';sheet.href=new URL('./counter-icons.css',import.meta.url).href;document.head.append(sheet);}
  function decorate(target,name){
    if(!target||target.closest(SKIP)||!Object.hasOwn(shapes,name))return;
    const current=[...target.children].filter(child=>child.classList.contains('ss-icon'));
    if(current.length===1&&current[0].dataset.icon===name)return;
    for(const child of current)child.remove();
    target.prepend(icon(name,target.matches('h1,h2,h3,legend')?28:22));target.classList.add('ss-icon-label');
  }
  function refresh(){
    for(const [id,name]of Object.entries(IDS))decorate(root.querySelector('#'+id),name);
    const heading=root.querySelector('#station-step-title'),stepNames={addresses:'address',boxes:'parcels','shipping options':'compare','payment & labels':'printer'};if(heading)decorate(heading,stepNames[normalize(heading.textContent)]);
    for(const target of root.querySelectorAll('.people-store-origin > div > strong'))decorate(target,'store');
    for(const target of root.querySelectorAll('.station-payment > h2'))decorate(target,'printer');
    for(const target of root.querySelectorAll('.station-mini-summary > h3'))decorate(target,'parcel');
    for(const target of root.querySelectorAll('.pb-stamp-row > legend'))decorate(target,'envelope');
    for(const target of root.querySelectorAll('#rate-options .select-quote'))decorate(target,'check');
    for(const box of root.querySelectorAll('#package-boxes > .package-box')){const kind=box.querySelector('select[id$="-packaging-kind"]')?.value||'box',stock=box.querySelector('select[id$="-carrier-packaging"]')?.value,name=['fedex','ups','usps','dhl'].includes(kind)?ENVELOPES.has(stock)?'envelope':POUCHES.has(stock)?'pouch':TUBES.has(stock)?'tube':'parcel':PACKAGING_ICONS[kind]||'parcel';decorate(box.querySelector(':scope > .box-legend'),name);decorate(box.querySelector('.packaging-choice > summary'),name);decorate(box.querySelector('.packaging-mailing > legend'),'envelope');decorate(box.querySelector('.weight-group > legend'),'scale');decorate(box.querySelector('.size-group > legend'),'ruler');}
    for(const row of root.querySelectorAll('#packing-choices > .packing-choice')){decorate(row.querySelector('.packing-choice-name > strong'),'packing');for(const button of row.querySelectorAll('.packing-quantity > button')){const key=normalize(button.textContent);if(key==='add'||key==='remove')decorate(button,key);}}
    for(const target of root.querySelectorAll('dialog button,.station-step-actions button,.packing-quantity button,.box-tools button')){const name=ACTIONS.get(normalize(target.textContent));if(name)decorate(target,name);}
    for(const target of root.querySelectorAll('[data-counter-icon]'))decorate(target,target.dataset.counterIcon);
  }
  let queued=false,stopped=false;
  const observer=new MutationObserver(records=>{
    if(stopped||queued||records.every(record=>[...record.addedNodes,...record.removedNodes].every(node=>node.nodeType===1&&node.classList?.contains('ss-icon'))))return;
    queued=true;queueMicrotask(()=>{queued=false;if(!stopped)refresh();});
  });
  refresh();observer.observe(root===document?document.body:root,{childList:true,subtree:true});
  installed={refresh,disconnect(){stopped=true;observer.disconnect();installed=null;}};return installed;
}
