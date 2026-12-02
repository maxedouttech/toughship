import {registerOnlyCopy} from './record-scope-copy.mjs';
import {RECEIPT_PAPER_OPTIONS,savedReceiptPaper,saveReceiptPaper,installReceiptPaperStyles,prepareReceiptPaper,clearReceiptPaper} from './receipt-paper.mjs';
import {icon} from './counter-icons.mjs';
import {captureCounterReplyScope,counterReplyScopeCurrent} from './counter-session-core.mjs';
const el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(css)n.className=css;return n;};
const button=(text,action,primary=false)=>{const n=el('button',text,'dc-button'+(primary?' dc-primary':''));n.type='button';n.addEventListener('click',action);return n;};
const STORAGE='shipsimple-device-checks-v1';
/** Guided human checks. Opening this window never operates equipment. */
export function initDeviceCheck({api,getContext,openPrinterSetup,openDrawer,openCardSetup}={}){
 const css=el('link');css.rel='stylesheet';css.href='./device-check-ui.css';document.head.append(css);
 const dialog=el('dialog',undefined,'dc-dialog');dialog.id='device-check-dialog';dialog.setAttribute('aria-labelledby','device-check-title');
 const header=el('header',undefined,'dc-heading'),heading=el('div'),title=el('h2','Printers & equipment');title.id='device-check-title';title.tabIndex=-1;
 const stationLabel=el('p',undefined,'dc-station');stationLabel.id='dc-station';heading.append(title,stationLabel);
 const close=button('Back to counter',finish);close.id='dc-close';header.append(heading,close);
 const intro=el('p',undefined,'dc-intro'),message=el('p',undefined,'dc-message');message.id='dc-message';message.setAttribute('role','status');message.hidden=true;
 const body=el('div',undefined,'dc-body'),print=el('section',undefined,'dc-print-sample');print.id='dc-print-sample';print.hidden=true;dialog.append(header,intro,message,body,print);document.body.append(dialog);
 let view='home',receiptAttempt=false,shownStation=null,shownEmployee=null,shownZebra=null,returnToTrial=false;
 const station=()=>getContext()?.state?.station||{id:'local',name:'This register'};
 const access=()=>{const s=getContext()?.state,c=s?.staff?.current;return !!s&&!s.staff?.signInRequired&&!!c&&(!Number.isFinite(c.expiresAt)||c.expiresAt>Date.now());};
 function status(text,error=false){message.textContent=text||'';message.hidden=!text;message.classList.toggle('dc-error',error);}
 function remembered(kind){try{const value=JSON.parse(localStorage.getItem(STORAGE)||'{}')[station().id]?.[kind];return Number.isSafeInteger(value)&&value>0?value:null;}catch{return null;}}
 function remember(kind){try{let data=JSON.parse(localStorage.getItem(STORAGE)||'{}');if(!data||typeof data!=='object'||Array.isArray(data))data={};data[station().id]={...(data[station().id]||{}),[kind]:Date.now()};localStorage.setItem(STORAGE,JSON.stringify(data));}catch{}}
 function lastCheck(kind){const at=remembered(kind);return at?'Last confirmed on this PC: '+new Date(at).toLocaleString():'No check confirmed on this PC yet.';}
 function passed(kind,text){if(!access()||station().id!==shownStation)return;remember(kind);show('home');status(text);}
 function choice(name,kind,picture,copy,label){const card=el('section',undefined,'dc-card'),h=el('h3');h.append(icon(picture,32),document.createTextNode(name));const last=el('p',lastCheck(kind),'dc-last-check');last.dataset.check=kind;card.append(h,el('p',copy,'dc-help'));if(kind==='zebra'){const selected=el('p',getContext()?.state?.shipping?.printerName||'No label printer chosen yet.','dc-device-name');selected.id='dc-zebra-name';card.append(selected);}card.append(last);const start=button(label,()=>kind==='scale'?document.dispatchEvent(new CustomEvent('shipsimple:test-usb-scale')):show(kind),true);start.id='dc-test-'+kind;card.append(start);body.append(card);}
 function cardReaders(){
  const card=el('section',undefined,'dc-card'),heading=el('h3');
  heading.append(icon('card',32),document.createTextNode('Card readers'));
  const testOnly=getContext()?.state?.register?.stripeTerminal?.testOnly===true;
  card.append(heading,el('p',testOnly?'Use Stripe test mode to try a simulated payment. Have the owner PIN ready.':'Choose your payment provider. Have the owner PIN ready to set up this register’s reader.','dc-help'));
  for(const [id,label] of [['square-terminal','Square Terminal'],['stripe-terminal',testOnly?'Stripe test payment':'Stripe Terminal']]){
   const setup=button(label,async()=>{
    if(!access())return;
    const scope=captureCounterReplyScope(getContext()?.state),trial=returnToTrial,fromRegister=view==='card';
    const sameEmployee=()=>access()&&counterReplyScopeCurrent(scope,getContext()?.state,'staff');
    const isCurrent=()=>dialog.open&&setup.isConnected&&sameEmployee();
    const back=()=>{
     if(dialog.open||!sameEmployee())return;
     open({returnTo:fromRegister?'register':trial?'store-trial':undefined});
     document.getElementById(setup.id)?.focus();
    };
    const choices=card.querySelectorAll('button');
    for(const choice of choices)choice.disabled=true;
    try{
     if(await openCardSetup(id,{isCurrent,back})){
      if(isCurrent())dialog.close();
     }else if(isCurrent())status('Card reader setup could not open. Try again.',true);
    }catch{
     if(isCurrent())status('Card reader setup could not open. Try again.',true);
    }finally{
     for(const choice of choices)choice.disabled=false;
    }
   },true);
   setup.id='dc-'+id;
   card.append(setup);
  }
  body.append(card);
 }
 function steps(part,lines){const list=el('ol',undefined,'dc-steps');for(const line of lines)list.append(el('li',line));part.append(list);}
 function panel(titleText,picture){const section=el('section',undefined,'dc-step'),h=el('h3');h.append(icon(picture,34),document.createTextNode(titleText));const back=button('Back to equipment',()=>show('home'));back.id='dc-back';section.append(back,h);body.append(section);return section;}
 function help(part,text){part.querySelector('.dc-trouble')?.remove();const p=el('p',text,'dc-trouble');p.setAttribute('role','status');part.append(p);}
 function zebraSampleAllowed(){
  const state=getContext()?.state;
  if(!api||!access()||!state.shipping?.printerName||!state.shipping.verified)return false;
  return state.staff.permissions?.includes('printer_test')===true||state.staff.ownerUnlocked===true&&state.manager?.expiresAt>Date.now();
 }
 function zebraView(){const shipping=getContext()?.state?.shipping;return JSON.stringify([shipping?.printerName,shipping?.dpi,shipping?.verified,zebraSampleAllowed()]);}
 function zebraSample(part){
  steps(part,['Turn on the label printer and load 4 × 6 labels.','Print one sample. Check the border and make sure the words are easy to read.']);
  const confirm=button('Yes, the label printed clearly',()=>passed('zebra','Label-printer check saved on this PC.'));
  confirm.id='dc-zebra-sample-confirm';confirm.hidden=true;
  const sample=button('Print sample label',async()=>{
   if(sample.disabled||!zebraSampleAllowed())return;
   const scope=captureCounterReplyScope(getContext().state),printerView=zebraView();
   const current=()=>dialog.open&&part.isConnected&&printerView===zebraView()&&counterReplyScopeCurrent(scope,getContext()?.state,'staff');
   sample.disabled=true;status('Sending one sample to this register’s label printer…');
   try{
    const result=await api('/api/printer/sample',{confirmed:true,requestId:crypto.randomUUID()});
    if(!current())return;
    status(result.message);
    confirm.hidden=false;confirm.focus({preventScroll:true});
   }catch(error){
    if(!current())return;
    status(error.ambiguous?'Check the label printer and the Windows print queue before opening this check again.':error.message,true);
   }
  },true);
  sample.id='dc-zebra-sample';
  part.append(sample,confirm);
 }
 function show(next='home'){
  view=next;if(view!=='receipt')receiptAttempt=false;body.replaceChildren();status('');shownStation=station().id;shownEmployee=captureCounterReplyScope(getContext()?.state);shownZebra=zebraView();stationLabel.textContent=station().name;body.dataset.view=view;intro.textContent='Choose what to set up or test on this register.';
  if(!getContext()?.state){body.append(el('p','Open ToughShip on the Windows PC to use these checks.','dc-help'));return;}
  if(!access()){body.append(el('p','Sign in with your name and PIN first.','dc-help'));return;}
  if(view==='card'){
   intro.textContent='Card payments use the reader assigned to this register.';
   if(openCardSetup&&!getContext().state.practice)cardReaders();
  }else if(view==='home'){
   choice('Barcode scanner','scanner','barcode','Scan a product and check its number.','Test scanner');
   choice('Shipping label printer','zebra','printer','Choose or test this PC’s 4 × 6 label printer (Zebra, Star, Epson, Rollo, DYMO, Brother, or any Windows queue).','Check label printer');
   choice('Receipt printer','receipt','receipt','Print a short sample on your Star, Epson, ESC/POS, or Windows receipt printer.','Test receipt printer');
   choice('Cash drawer','drawer','cash','Check the drawer by hand, then count cash if needed.','Check cash drawer');
   choice('Package scale','scale','scale','Read a live USB weight and compare it with this scale’s display. No shipment weight changes.','Test USB scale');
   if(openCardSetup&&!getContext().state.practice)cardReaders();
   body.append(el('p','These are checks you do yourself. Test again after changing equipment.','dc-footnote'));
   const scale=el('details',undefined,'dc-scale');scale.append(el('summary','Other scales or manual weight entry'),el('p','For a scale without supported USB HIDPOS readings, type the weight shown on its display. A scale that types like a keyboard can fill the reading box after you click it.'),button('Enter a weight manually',()=>{if(!access())return;dialog.close();import('./operations.mjs').then(m=>m.openScaleReading());}));body.append(scale);
  }else if(view==='scanner'){
   intro.textContent='Check that your scanner reads a product barcode correctly.';const part=panel('Test your scanner','barcode');steps(part,['Click the scan box below.','Scan a product barcode.','Compare the number here with the number printed below the barcode.']);
   const label=el('label','Scan here','dc-field'),input=el('input');input.id='dc-scanner-input';input.maxLength=120;input.autocomplete='off';input.spellcheck=false;label.append(input);const read=el('p','Waiting for your scan…','dc-scan-result');read.id='dc-scan-result';read.setAttribute('role','status');
   const match=button('The numbers match',()=>passed('scanner','Scanner check saved.'),true);match.id='dc-scanner-confirm';match.disabled=true;
   const update=()=>{const value=input.value.trim(),valid=value.length>0&&value.length<=120&&!/[\u0000-\u001f\u007f]/u.test(value);read.textContent=valid?'Scanned number: '+value:'Waiting for your scan…';match.disabled=!valid;};input.addEventListener('input',update);input.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Enter'){event.preventDefault();update();}});
   part.append(label,read,match,button('It did not work',()=>{input.value='';update();help(part,'Check that the scanner is plugged in. Click Scan here and try another barcode. If it still will not read, ask the person who set up this PC.');}));requestAnimationFrame(()=>{if(dialog.open&&view==='scanner')input.focus({preventScroll:true});});
  }else if(view==='zebra'){
   intro.textContent='Shipping labels use the 4 × 6 label printer chosen for this PC (Zebra, Star, Epson, Rollo, DYMO, Brother, or Windows driver).';
   const part=panel('Check your label printer','printer'),shipping=getContext().state.shipping||{},name=el('p',shipping.printerName?'Saved printer: '+shipping.printerName:'Choose a label printer in setup.','dc-device-name');
   name.id='dc-zebra-name';part.append(name);
   if(zebraSampleAllowed())zebraSample(part);
   else part.append(el('p',shipping.verified?'Ask the owner for permission to print a sample label.':'Ask the owner to choose and verify this register’s printer first.','dc-help'));
   part.append(button('Open label printer setup',()=>{if(!access())return;dialog.close();openPrinterSetup?.();}),el('p','Printer setup requires the owner PIN.','dc-last-check'));
  }else if(view==='receipt'){
   intro.textContent='Check a sample before printing a customer receipt.';const part=panel('Test your receipt printer','receipt'),paperLabel=el('label','Receipt paper','dc-field'),paper=el('select');paper.id='dc-receipt-paper';for(const[value,label]of RECEIPT_PAPER_OPTIONS)paper.append(new Option(label,value));paper.value=savedReceiptPaper(station().id);installReceiptPaperStyles();paperLabel.append(paper);paper.addEventListener('change',()=>{saveReceiptPaper(station().id,paper.value);receiptAttempt=false;confirm.disabled=true;});part.append(paperLabel,el('p',registerOnlyCopy('Receipt paper size')+' In the print window, choose the matching paper in your receipt printer’s settings.','dc-help'));steps(part,['Turn on the receipt printer and check its paper.','Choose Print test receipt below.','In the print window, choose your receipt printer and print.']);const sample=button('Print test receipt',()=>{if(!access())return;printReceipt(paper.value);receiptAttempt=true;confirm.disabled=false;},true);sample.id='dc-print-receipt';const confirm=button('Yes, the receipt printed clearly',()=>{if(receiptAttempt)passed('receipt','Receipt-printer check saved.');});confirm.id='dc-receipt-confirm';confirm.disabled=!receiptAttempt;part.append(sample,el('p','Only confirm after you can read the actual paper. Cancelling the print window is not a successful test.','dc-help'),confirm,button('No receipt came out',()=>{receiptAttempt=false;confirm.disabled=true;help(part,'Check the printer’s power, paper and connection. Try Print test receipt again and choose the correct printer. If it still will not print, ask the person who set up this PC.');}));
  }else if(view==='drawer'){
   intro.textContent='This is a hands-on check. ToughShip does not open the drawer automatically.';const part=panel('Check your cash drawer','cash');steps(part,['Use the drawer’s key or manual release.','Open the drawer, then close it.']);part.append(button('The drawer opens and closes',()=>passed('drawer','Cash-drawer check saved.'),true),button('I cannot open it',()=>help(part,'Use the correct key and check the lock. Ask the person who set up the drawer if it will not open. Automatic drawer opening is not connected.')));const count=el('div',undefined,'dc-cash-count');count.append(el('h4','Need to count the cash?'));const state=getContext().state,canCount=!state.staff?.permissionPolicy&&state.manager?.unlocked===true&&(!state.manager.expiresAt||state.manager.expiresAt>Date.now())&&state.staff?.ownerUnlocked!==false||!!state.staff?.current&&state.staff.permissions?.includes('cash_management');if(canCount)count.append(el('p','Enter the cash already in this drawer, or count it at closing.'),button('Open cash count',()=>{if(!access())return;dialog.close();openDrawer?.();}));else count.append(el('p','Ask a supervisor to enter the starting cash or the closing count.'));part.append(count);
  }
  dialog.scrollTop=0;
 }
 function printReceipt(paper='letter'){saveReceiptPaper(station().id,paper);prepareReceiptPaper(paper);print.replaceChildren(el('h2','ToughShip printer test'),el('p',station().name),el('strong','TEST — NO SALE'),el('p','Can you read this receipt clearly?'),el('p','0123456789 · $12.34'),el('p',new Date().toLocaleString()));print.hidden=false;document.documentElement.classList.add('device-check-print');try{window.print();status('Check the paper, then choose whether it printed clearly.');}finally{document.documentElement.classList.remove('device-check-print');clearReceiptPaper();print.hidden=true;}}
 function open(options={}){returnToTrial=options.returnTo==='store-trial'&&document.getElementById('store-trial-dialog')?.open===true;const fromRegister=options.returnTo==='register'&&document.getElementById('register-dialog')?.open===true;close.textContent=fromRegister?'Back to register':returnToTrial?'Back to checklist':'Back to counter';receiptAttempt=false;print.replaceChildren();print.hidden=true;document.documentElement.classList.remove('device-check-print');show(fromRegister?'card':'home');if(!dialog.open)dialog.showModal();title.focus({preventScroll:true});}
 function finish(){const returning=returnToTrial&&document.getElementById('store-trial-dialog')?.open===true;dialog.close();returnToTrial=false;if(!returning&&document.getElementById('manager-dialog')?.open)document.getElementById('manager-close')?.click();}
 dialog.addEventListener('cancel',event=>{event.preventDefault();finish();});dialog.addEventListener('close',()=>{if(dialog.open)return;receiptAttempt=false;body.replaceChildren();print.replaceChildren();print.hidden=true;document.documentElement.classList.remove('device-check-print');});
 document.addEventListener('shipsimple:state',()=>{
  if(!dialog.open)return;
  if(!access()){dialog.close();return;}
  if(station().id!==shownStation||!counterReplyScopeCurrent(shownEmployee,getContext()?.state,'staff')){receiptAttempt=false;show();return;}
  if((view==='home'||view==='zebra')&&shownZebra!==zebraView()){show(view);return;}
  stationLabel.textContent=station().name;
 });
 document.addEventListener('shipsimple:resume-task',event=>{if(event.detail?.dialogId==='device-check-dialog'&&access()&&!dialog.open)open();});
 document.addEventListener('shipsimple:usb-scale-tested',event=>{if(!access()||event.detail?.stationId!==station().id)return;remember('scale');if(dialog.open&&view==='home'){show('home');status('Scale display comparison confirmed on this PC. This does not calibrate the scale.');}});
 return {open};
}
