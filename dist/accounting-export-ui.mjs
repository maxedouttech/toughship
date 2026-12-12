import {privateViewIdentity,privateViewAllowed} from './private-view-scope.mjs';
const el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(css)n.className=css;return n;};
const money=cents=>{const n=BigInt(cents),a=n<0n?-n:n;return (n<0n?'-$':'$')+(a/100n)+'.'+String(a%100n).padStart(2,'0');};
export function initAccountingExport({api,getContext}={}){
 const css=el('link');css.rel='stylesheet';css.href=new URL('./accounting-export-ui.css',import.meta.url).href;document.head.append(css);const dialog=el('dialog',undefined,'ae-dialog');dialog.id='accounting-export-dialog';dialog.setAttribute('aria-labelledby','ae-title');const head=el('header',undefined,'ae-heading'),title=el('h2','Bookkeeper export');title.id='ae-title';title.tabIndex=-1;const close=el('button','Close','secondary-button');close.id='ae-close';close.type='button';head.append(title,close);const notice=el('p',undefined,'ae-notice');notice.id='ae-notice';notice.setAttribute('role','status');const error=el('p',undefined,'field-error');error.id='ae-error';error.setAttribute('role','alert');error.hidden=true;const body=el('div');body.id='ae-body';dialog.append(head,notice,error,body);document.body.append(dialog);let epoch=0,busy=false,timer,access=null,preview=null,downloadUrl=null,privacyGeneration=0,activeRun=0,viewIdentity=null,viewEmployee=null,savedGlAccounts=null,journalDraft=null;const selections=new Map(),buttonStates=new Map();
 const state=()=>getContext?.()?.state,privateState=()=>state()?{...state(),staff:access||state().staff}:null,identity=()=>privateViewIdentity(privateState()),owner=()=>privateViewAllowed(privateState(),{owner:true,capability:'cost_view'});
 const current=scope=>dialog.open&&scope.epoch===epoch&&scope.privacy===privacyGeneration&&scope.identity===identity()&&scope.run===activeRun&&owner();
 const viewChanged=()=>Object.assign(Error('The employee or owner access changed. Reopen the export to review it.'),{code:'ACCOUNTING_VIEW_CHANGED',status:409});
 function rememberSelection(){if(!viewEmployee)return;const from=body.querySelector('#ae-from'),to=body.querySelector('#ae-to'),staff=body.querySelector('#ae-include-staff');if(from&&to)selections.set(viewEmployee,{from:from.value,to:to.value,includeStaff:staff?.checked===true});}
 function lock(value){busy=value;dialog.setAttribute('aria-busy',String(value));if(value){for(const node of body.querySelectorAll('button,input,select,textarea')){if(!buttonStates.has(node))buttonStates.set(node,node.disabled);node.disabled=true;}}else{for(const[node,disabled]of buttonStates)if(node.isConnected)node.disabled=disabled;buttonStates.clear();}}
 const say=text=>{notice.textContent=text||'';notice.hidden=!text;};
 function clear(){rememberSelection();epoch++;privacyGeneration++;activeRun++;lock(false);viewIdentity=null;viewEmployee=null;preview=savedGlAccounts=journalDraft=null;body.replaceChildren();error.textContent='';error.hidden=true;if(downloadUrl){URL.revokeObjectURL(downloadUrl);downloadUrl=null;}}
 function expire(){if(!dialog.open)return;if(owner()&&viewIdentity===identity()){arm();return;}clearTimeout(timer);clear();say('Private exports are hidden. Sign in with an authorized name and reopen this export to continue. Amounts, review approval and file data were cleared.');}
 function arm(){clearTimeout(timer);const expires=Math.min(state()?.manager?.expiresAt||Infinity,privateState()?.staff?.current?.expiresAt||Infinity);if(Number.isFinite(expires)&&expires>Date.now())timer=setTimeout(expire,expires-Date.now()+5);}
 async function call(path,payload,method='POST'){const privacy=privacyGeneration,key=identity();if(!owner()||viewIdentity!==key)throw viewChanged();let value;try{value=await api('/api/accounting-export'+path,payload,method);}catch(error){if(privacy!==privacyGeneration||key!==identity()||!owner())throw viewChanged();throw error;}if(privacy!==privacyGeneration||key!==identity()||!owner())throw viewChanged();return value;}
 async function run(work){if(busy||!owner())return;const own=++activeRun,privacy=privacyGeneration,key=identity(),scope={epoch,privacy,identity:key,run:own},owns=()=>own===activeRun&&privacy===privacyGeneration&&key===identity()&&owner();lock(true);error.hidden=true;try{await work(scope);}catch(e){if(current(scope)&&e.code!=='ACCOUNTING_VIEW_CHANGED'){if(['ACCOUNTING_SOURCE_CHANGED','ACCOUNTING_PREVIEW_EXPIRED'].includes(e.code)){preview=null;document.getElementById('ae-result')?.replaceChildren();say('The earlier snapshot is no longer current. Choose Review the records again.');}error.textContent=e.message||'The export could not be confirmed. Preview the records again.';error.hidden=false;}}finally{if(owns())lock(false);}}
 const button=(label,work,primary=false,id)=>{const b=el('button',label,primary?'primary-button':'secondary-button');b.type='button';if(id)b.id=id;b.addEventListener('click',()=>run(work));return b;};
 function panel(heading,copy){const p=el('section',undefined,'ae-panel');p.append(el('h3',heading));if(copy)p.append(el('p',copy,'ae-copy'));return p;}
 function input(label,id,type,value){const wrap=el('label',label),field=el('input');field.id=id;field.type=type;field.value=value||'';wrap.append(field);return {wrap,field};}
 function check(label,id){const wrap=el('label',undefined,'ae-check'),field=el('input');field.id=id;field.type='checkbox';wrap.append(field,el('span',label));return {wrap,field};}
 function render(options,day){body.replaceChildren();savedGlAccounts=options.glAccounts||null;const saved=selections.get(viewEmployee),fromCloseout=typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&day<=options.today?day:null;const choose=panel('1. Choose the dates','Read-only local records for your bookkeeper. This does not send money, post to an accounting service or select an accounting method.');choose.append(el('p',options.businessName+' · Store time zone: '+options.timeZone,'ae-copy'));const grid=el('div',undefined,'ae-date-grid'),from=input('First date','ae-from','date',fromCloseout??saved?.from??options.today.slice(0,8)+'01'),to=input('Last date','ae-to','date',fromCloseout??saved?.to??options.today);grid.append(from.wrap,to.wrap);const staff=check('Include recorded employee time · optional','ae-include-staff');staff.field.disabled=options.staffTimeAvailable===false;staff.field.checked=!staff.field.disabled&&saved?.includeStaff===true;choose.append(grid,staff.wrap,el('p','One year or less, up to 32 MiB. The ZIP contains named CSV files, their source references, a data dictionary and control totals. Keep it private: owner costs and optional employee time are included.','ae-copy'));const result=el('section');
 result.id='ae-result';
 const guidance=el('p',undefined,'ae-copy ae-range');
 guidance.id='ae-range';guidance.setAttribute('role','status');
 const request=button('2. Review the records',async scope=>{
  // Retire the previous snapshot even if this replacement read fails.
  preview=null;
  result.replaceChildren();
  say('Reviewing the selected records…');
  try{
   const value=await call('/preview',{from:from.field.value,to:to.field.value,includeStaff:staff.field.checked});
   if(!current(scope))return;
   preview=value;
   renderReview(result,value);
  }catch(problem){
   if(current(scope))say('The review did not finish. Try reviewing the records again.');
   throw problem;
  }
 },true,'ae-preview');
 choose.append(guidance,request);
 body.append(choose,result);

 function validateRange(){
  const days=(to.field.valueAsNumber-from.field.valueAsNumber)/86400000+1;
  const limit=options.maxDays||366;
  const issue=!Number.isFinite(days)?'Enter both dates.':days<1?'The last date must be on or after the first date.':
   days>limit?'Choose at most '+limit+' days including both dates.':'';
  request.disabled=!!issue;
  guidance.textContent=issue||days+(days===1?' day':' days')+' · '+(staff.field.checked?'Employee time included':'Employee time excluded');
  guidance.classList.toggle('ae-invalid',!!issue);
 }
 const changed=()=>{
  rememberSelection();
  epoch++;
  arm();
  preview=null;
  result.replaceChildren();
  error.hidden=true;
  validateRange();
  say('Export options changed. Review the records before downloading.');
 };
 for(const field of [from.field,to.field,staff.field]){
  field.setAttribute('aria-describedby',guidance.id);
  field.addEventListener('input',changed);
 }
 validateRange();
 if(busy)lock(true);
 }

 async function downloadReviewed(scope,value,route,options={}){
  if(preview!==value||!current(scope))return;
  const file=await call(route,{previewId:value.previewId,captureFingerprint:value.captureFingerprint,reviewed:true,...options});
  if(!current(scope))return;
  const binary=atob(file.base64);
  if(binary.length!==file.bytes||binary.length>32*1024*1024)throw Error('The downloaded file size could not be verified. Review the records again.');
  const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  if(!current(scope))return;
  const hash=[...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
  if(hash!==file.sha256||file.captureFingerprint!==value.captureFingerprint)throw Error('The downloaded file could not be verified. Review the records again.');
  if(downloadUrl)URL.revokeObjectURL(downloadUrl);
  const type=route==='/download'?'application/zip':file.mimeType||'text/plain';
  const url=downloadUrl=URL.createObjectURL(new Blob([bytes],{type}));
  const link=el('a');
  link.href=url;link.download=file.filename;link.hidden=true;
  document.body.append(link);
  try{
   if(!current(scope))return;
   link.click();
   return file;
  }finally{
   link.remove();
   setTimeout(()=>{if(downloadUrl===url){URL.revokeObjectURL(url);downloadUrl=null;}},1000);
  }
 }

 function renderReview(result,value){result.replaceChildren();const s=value.summary,review=panel('3. Review before downloading','These are reconciled raw records and internal control totals. Your bookkeeper chooses how to map them. Invoice installments are already part of the Register receipts.');review.id='ae-review';review.append(el('p',s.from+' through '+s.to+' · '+s.timeZone,'ae-copy'));const totals=el('dl',undefined,'ae-totals');for(const[label,cents]of [['Net recorded customer collections',s.netCollectionsCents],['Net tax recorded in those receipts',s.netRecordedTaxCents],['Invoice balance before this period',s.invoiceOpeningCents],['Invoice balance after this period',s.invoiceClosingCents]])totals.append(el('dt',label),el('dd',money(cents)));review.append(totals);const counts=el('ul');for(const[label,count]of [['Paid receipts in this period',s.counts.activitySales],['Original receipts included as references',s.counts.referenceSales],['Refunds in this period',s.counts.refunds],['Invoices with balances or activity',s.counts.invoices],['Shipping cost records',s.counts.shipments],['Counted stock deliveries',s.counts.deliveries],['Employee time records',s.counts.staffShifts]])counts.append(el('li',count+' · '+label));review.append(counts);if(s.carrierBilling){const c=s.carrierBilling;review.append(el('p',c.activeInvoices+' reviewed carrier invoices · '+c.cancelledImports+' cancelled imports · '+c.unmatchedLines+' lines without a shipment match. Net billed '+money(c.netCents)+'.','ae-copy'));}const good=s.controls.collectionsDifferenceCents===0&&s.controls.invoiceBalanceDifferenceCents===0;review.append(el('p',good?'Internal controls match: receipt money and invoice balance movement each reconcile to zero difference.':'Control totals do not match. Reopen the original records before exporting.','ae-control'));const contents=el('details');contents.append(el('summary','Files included'));const list=el('ul');for(const f of s.files)list.append(el('li',f.name+' · '+f.rows+' rows'));contents.append(list);review.append(contents,el('p','Shipping estimates, staff-reported costs, purchase responses and reviewed carrier bills stay separate. Stock-at-capture is current stock, not a reconstructed historical count. These records do not prove bank clearance, supplier payment, final carrier billing or payroll.','ae-copy'));const approved=check('I reviewed this date range, record counts, totals and any journal settings I plan to use.','ae-reviewed');
 const zip=button('Download reviewed records',async scope=>{
  if(!approved.field.checked||!good)return;
  const file=await downloadReviewed(scope,value,'/download');
  if(file&&current(scope))say('ZIP download started. Share it privately with your bookkeeper.');
 },true,'ae-download');
 review.append(approved.wrap,zip);
 const glBox=el('details',undefined,'ae-gl-exports');glBox.append(el('summary','QuickBooks & Xero daily journal entries (optional)'));glBox.append(el('p','Download balanced daily double-entry journals (Debits = Credits) matching this reviewed snapshot. Verify account names or codes with your bookkeeper before importing.','ae-copy'));const includeCogs=check('Include recorded-cost COGS & Inventory entries when known','ae-gl-cogs');includeCogs.field.checked=journalDraft?.includeCogs??true;glBox.append(includeCogs.wrap);const glActions=el('div',undefined,'ae-gl-actions');
 const glFieldsMeta=[['cash','Cash account'],['checks','Checks account'],['cardClearing','Card clearing'],['productSales','Product sales'],['packingSales','Packing revenue'],['postageSales','Shipping / postage'],['serviceSales','Service / mailbox'],['salesDiscounts','Sales discounts'],['salesTaxPayable','Sales tax payable'],['salesRefunds','Returns & refunds'],['cogs','Cost of goods sold'],['inventoryAsset','Inventory asset']];
 const glMapDetails=el('details',undefined,'ae-gl-mapping');glMapDetails.append(el('summary','Customize QuickBooks account names & Xero codes'));
 const glMapGrid=el('div',undefined,'ae-gl-map-grid');
 const qboInputs={},xeroInputs={};
 for(const[key,label]of glFieldsMeta){const q=input(label+' (QuickBooks)','ae-gl-qbo-'+key,'text',journalDraft?.accounts.qbo[key]??savedGlAccounts?.qbo?.[key]??'');q.field.maxLength=80;qboInputs[key]=q.field;const x=input(label+' (Xero code)','ae-gl-xero-'+key,'text',journalDraft?.accounts.xero[key]??savedGlAccounts?.xero?.[key]??'');x.field.maxLength=80;xeroInputs[key]=x.field;glMapGrid.append(q.wrap,x.wrap);}
 const readGlInputs=()=>({qbo:Object.fromEntries(glFieldsMeta.map(([k])=>[k,qboInputs[k].value.trim()])),xero:Object.fromEntries(glFieldsMeta.map(([k])=>[k,xeroInputs[k].value.trim()]))});
 const journalNotice=el('p',undefined,'ae-copy ae-journal-note');
 journalNotice.setAttribute('role','status');
 const editMapping=button('Save account mapping',async scope=>{
  const result=await call('/gl-accounts',readGlInputs());
  if(!current(scope))return;
  savedGlAccounts=result.glAccounts;
  for(const [key] of glFieldsMeta){
   qboInputs[key].value=savedGlAccounts.qbo[key];
   xeroInputs[key].value=savedGlAccounts.xero[key];
  }
  changeJournal();
  say('Account mappings saved. Review the resulting names and codes before downloading.');
 },false,'ae-gl-save-map');
 glMapDetails.append(el('p','Blank fields use the default account. Save to apply these names and codes to future exports.','ae-copy'),glMapGrid,editMapping);
 glBox.append(glMapDetails,journalNotice);
 const downloadGl=async(scope,format,label)=>{
  if(!approved.field.checked||!good)return;
  const mapped=readGlInputs();
  const file=await downloadReviewed(scope,value,'/gl-export',{
   format,accounts:format==='xero'?mapped.xero:mapped.qbo,includeCogs:includeCogs.field.checked,
  });
  if(file&&current(scope))say(`${label} download started (${file.summary?.journalDays||0} days, balanced ${money(file.summary?.totalDebitCents||0)}). Review with your bookkeeper before importing.`);
 };
 glActions.append(button('QuickBooks Online (.csv)',n=>downloadGl(n,'qbo','QuickBooks Online journal'),false,'ae-gl-qbo'),button('QuickBooks Desktop (.iif)',n=>downloadGl(n,'iif','QuickBooks Desktop IIF'),false,'ae-gl-iif'),button('Xero Manual Journal (.csv)',n=>downloadGl(n,'xero','Xero manual journal'),false,'ae-gl-xero'));
 glBox.append(glActions);
 review.append(glBox);
 const downloads=[zip,...glActions.children];
 function syncApproval(){
  const ready=approved.field.checked&&good;
  for(const action of downloads){
   if(buttonStates.has(action))buttonStates.set(action,!ready);
   action.disabled=busy||!ready;
  }
  journalNotice.textContent=ready?'The reviewed journal is ready to download.':
    good?'Review the records and journal settings, then check the review box above.':'Fix the control totals before downloading.';
 }
 function changeJournal(){
  journalDraft={accounts:readGlInputs(),includeCogs:includeCogs.field.checked};
  approved.field.checked=false;
  syncApproval();
 }
 approved.field.disabled=!good;
 approved.field.addEventListener('change',syncApproval);
 glBox.addEventListener('input',changeJournal);
 syncApproval();
 result.append(review);say('Review ready · '+(value.bytes/1024).toFixed(1)+' KiB. Amounts come from the original saved records.');if(busy)lock(true);}
 async function open({day}={}){if(dialog.open)dialog.close();clear();viewIdentity=identity();viewEmployee=privateState()?.staff?.current?.id||null;dialog.showModal();title.focus();if(!state()){say('Bookkeeper export runs in the installed Windows app.');return;}if(!owner()){expire();return;}arm();say('Opening the local export options…');await run(async n=>{const options=await call('/options',undefined,'GET');if(current(n)){render(options,day);say('Choose dates, then review the records. Nothing is exported until you download.');}});}
 close.addEventListener('click',()=>{clearTimeout(timer);clear();say('');dialog.close();});dialog.addEventListener('close',()=>{if(!dialog.open){clearTimeout(timer);clear();say('');}});dialog.addEventListener('cancel',clear);document.addEventListener('shipsimple:owner-activity',()=>{access=null;if(dialog.open){if(owner()&&viewIdentity===identity())arm();else expire();}});for(const name of ['shipsimple:state','shipsimple:manager'])document.addEventListener(name,()=>{access=null;expire();});document.addEventListener('shipsimple:staff',e=>{access=e.detail||null;expire();});return {open};
}
