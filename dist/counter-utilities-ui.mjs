import {saveBlob,saveCsv} from './local-file-download.mjs';
// Optional local counter tools. The server owns printable bytes and catalog changes.
import {calculateShreddingCents,calculateNotaryCents,calculatePackingTierEstimate,PACKING_TIERS} from './ancillary-calc-core.mjs';
import {createServiceHandoff} from './service-cart.mjs';
import {privateViewCurrent,privateViewIdentity} from './private-view-scope.mjs';
import {calculateBoxDimWeight} from './dim-weight-core.mjs';
import {parseMoneyToCents} from './quote-core.mjs';
const el=(tag,text,css)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);if(css)node.className=css;return node;};
const money=value=>Number.isSafeInteger(value)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(value/100):'Not set';
const PRESETS=[{id:'fragile',title:'FRAGILE',note:'HANDLE WITH CARE'},{id:'liquid',title:'LIQUID',note:'KEEP UPRIGHT'},{id:'perishable',title:'PERISHABLE',note:'TIME SENSITIVE'},{id:'this-side-up',title:'THIS SIDE UP',note:'KEEP UPRIGHT'},{id:'custom',title:'',note:''}];
export function initCounterUtilities({api,getContext,getActiveCartId,openRegister,openInventory}={}){
  if(typeof api!=='function'||typeof getContext!=='function')throw new TypeError('Counter tools require the local app connection.');
  const link=el('link');link.rel='stylesheet';link.href=new URL('./counter-utilities-ui.css',import.meta.url).href;document.head.append(link);
  const dialog=el('dialog',undefined,'cu-dialog');dialog.id='cu-dialog';dialog.setAttribute('aria-labelledby','cu-title');
  const head=el('header',undefined,'cu-heading'),copy=el('div');copy.append(el('p','OPTIONAL COUNTER TOOLS','cu-kicker'));const heading=el('h2','Labels & tools');heading.id='cu-title';heading.tabIndex=-1;copy.append(heading,el('p','Print a handling label. Find retail products in Items & stock.','cu-subtitle'));const close=button('Close');close.id='cu-close';head.append(copy,close);
  const tabs=el('nav',undefined,'cu-tabs');tabs.setAttribute('aria-label','Counter tools');tabs.setAttribute('role','tablist');const labelsTab=button('Handling labels',()=>showLabels(),'cu-tab'),calcTab=button('Shred, notary & pack',()=>showCalculators(),'cu-tab'),catalogTab=button('Items & stock',()=>{if(busy)return;if(typeof openInventory==='function'){dialog.close();clearPrivate();openInventory({tab:'import'});}else showCatalog();},'cu-tab');labelsTab.id='cu-labels-tab';calcTab.id='cu-calc-tab';catalogTab.id='cu-catalog-tab';for(const tab of [labelsTab,calcTab,catalogTab])tab.setAttribute('role','tab');tabs.append(labelsTab,calcTab,catalogTab);
  const alert=el('p',undefined,'cu-error');alert.id='cu-error';alert.hidden=true;alert.tabIndex=-1;alert.setAttribute('role','alert');const notice=el('p',undefined,'cu-status');notice.id='cu-status';notice.hidden=true;notice.setAttribute('role','status');const content=el('div',undefined,'cu-content');content.id='cu-content';const printSheet=el('article',undefined,'cu-print-sheet');printSheet.id='cu-print-sheet';printSheet.hidden=true;dialog.append(head,tabs,alert,notice,content,printSheet);document.body.append(dialog);
  let retailBinding=null,retailSizeId='4x6',retailPreviewTimer=null,retailMode='barcode',retailShowBarcode=true;
  const retailSizeKey='shipsimple.retail-label-size.v1';
  const retailSizes=()=>state?.retailLabelSizes||[{id:'4x6',label:'4 × 6 in',widthInches:4,heightInches:6}];
  const retailSize=()=>retailSizes().find(size=>size.id===retailSizeId)||retailSizes().find(size=>size.id==='4x6');
  let state=null,view='labels',busy=false,inputs=null,preview=null,previewSequence=0,labelPrintRequest=null,csvInput=null,csvFile=null,csvDraft=null,csvReview=null,managerTimer=null,catalogGeneration=0,loadSequence=0,buttonStates=new Map();
  const local=()=>!!getContext()?.state;
  const managerSession=()=>{const current=getContext()?.state?.manager;return current?.unlocked===true&&(!Number.isFinite(current.expiresAt)||current.expiresAt>Date.now());};
  const manager=()=>state?.manager===true&&managerSession();
  const catalogCurrent=sequence=>dialog.open&&view==='catalog'&&sequence===catalogGeneration&&manager();
  function button(text,action,css='cu-button'){const value=el('button',text,css);value.type='button';if(action)value.addEventListener('click',action);return value;}
  function field(text,id,{type='text',max=200,required=false,options}={}){const label=el('label',text),input=el(options?'select':type==='textarea'?'textarea':'input');input.id='cu-'+id;if(options)for(const [value,name]of options)input.append(new Option(name,value));else if(type==='textarea'){input.rows=4;input.maxLength=max;}else{input.type=type;input.maxLength=max;}input.required=required;input.autocomplete='off';label.htmlFor=input.id;label.append(input);return {label,input};}
  function check(text,id){const label=el('label',undefined,'cu-check'),input=el('input');input.type='checkbox';input.id='cu-'+id;label.append(input,el('span',text));return {label,input};}
  function clearError(){alert.hidden=true;alert.textContent='';}
  function error(value){alert.textContent=value?.message||String(value);alert.hidden=false;alert.focus();}
  function status(text){notice.textContent=text;notice.hidden=!text;}
  function lock(value){busy=value;dialog.setAttribute('aria-busy',String(value));if(value){buttonStates=new Map([...dialog.querySelectorAll('button,#cu-retail-label-size,#cu-retail-label-quantity,#cu-stock-size-confirmed,#cu-retail-label-style,#cu-retail-include-barcode')].map(node=>[node,node.disabled]));for(const node of buttonStates.keys())node.disabled=true;}else{for(const[node,disabled]of buttonStates)if(node.isConnected)node.disabled=disabled;buttonStates.clear();if(retailBinding){const print=document.getElementById('cu-print-zebra');if(print)print.disabled=preview?.used===true||preview?.printReady!==true||document.getElementById('cu-stock-size-confirmed')?.checked!==true;}else if(preview?.used)document.getElementById('cu-print-zebra')?.setAttribute('disabled','');}}
  async function run(action){
    if(busy)return;
    clearError();
    lock(true);
    try { await action(); }
    catch(e){ if(dialog.open) error(e); }
    finally { lock(false); }
  }
  async function call(path,payload,method='POST'){if(!local())throw Error('Open the installed Windows app to use these local tools.');return api('/api/counter-utilities'+path,payload,method);}
  function activeTab(){for(const[node,on]of [[labelsTab,view==='labels'],[calcTab,view==='calculators'],[catalogTab,view==='catalog']]){node.classList.toggle('is-current',on);node.setAttribute('aria-selected',String(on));if(on)node.setAttribute('aria-current','page');else node.removeAttribute('aria-current');}}
  function localOnly(){content.replaceChildren(el('p','These tools run in the Windows app. This web preview does not read products, save imports or print to the store’s Zebra.','cu-note'));clearError();status('');}
  function clearCatalog(){catalogGeneration++;if(csvInput)csvInput.value='';if(csvFile)csvFile.value='';csvDraft=null;csvReview?.replaceChildren();csvInput=null;csvFile=null;csvReview=null;}
  function hideManagerCatalog(){clearTimeout(managerTimer);managerTimer=null;if(state)state.manager=false;clearCatalog();if(dialog.open&&view==='catalog')showCatalog();}
  function scheduleOwner(){clearTimeout(managerTimer);const until=getContext()?.state?.manager?.expiresAt;if(dialog.open&&state?.manager&&managerSession()&&Number.isFinite(until))managerTimer=setTimeout(()=>{if(!dialog.open)return;if(managerSession())scheduleOwner();else hideManagerCatalog();},Math.max(1,Math.min(until-Date.now()+5,2147483647)));}
  async function load(){const sequence=++loadSequence;if(!local())return;const response=await call('/state',undefined,'GET');if(sequence!==loadSequence||!dialog.open)return;state=response;if(state.manager&&!managerSession()){hideManagerCatalog();return;}scheduleOwner();}
  function retailQuantity(){const value=document.getElementById('cu-retail-label-quantity')?.value??'1',max=state?.retailLabelMaxQuantity||100,count=Number(value);if(!/^\d+$/.test(value)||!Number.isSafeInteger(count)||count<1||count>max)throw Error('Enter a whole number from 1 to '+max+'.');return count;}
  function labelValue(){return {presetId:inputs.preset.input.value,title:inputs.title.input.value,note:inputs.note.input.value,barcode:retailBinding&&retailMode==='price'&&!retailShowBarcode?'':inputs.barcode.input.value,...(retailBinding?{retailItem:{id:retailBinding.id,name:retailBinding.name,barcode:retailBinding.barcode,...(retailMode==='price'?{unitPriceCents:retailBinding.unitPriceCents}:{})},labelSizeId:retailSizeId,quantity:retailQuantity(),retailLabelStyle:retailMode,...(retailMode==='price'?{showBarcode:retailShowBarcode}:{})}:{})};}
  function resetPreview(){previewSequence++;preview=null;labelPrintRequest=null;document.getElementById('cu-label-result')?.replaceChildren();document.getElementById('cu-print-zebra')?.setAttribute('disabled','');document.getElementById('cu-download-zpl')?.setAttribute('disabled','');if(retailBinding){const picture=document.getElementById('cu-label-preview');if(picture){picture.style.minHeight=picture.getBoundingClientRect().height+'px';picture.replaceChildren(el('p','Sticker preview not ready · '+retailSize().label,'cu-help'));}}status('');}
  function labelPicture(label){const article=el('article',undefined,'cu-label-picture');if(retailBinding){const size=retailSize();article.style.aspectRatio=String(size.widthInches/size.heightInches);article.classList.toggle('cu-compact-sticker',size.heightInches<=2);article.append(el('h4',retailBinding.name));if(retailMode==='price')article.append(el('strong',preview?.retailLabelStyle==='price'?preview.priceText:money(retailBinding.unitPriceCents),'cu-price-value'));}else article.append(el('h4',label.title||'Your heading'),el('p',label.note||'','cu-label-note'));if(label.barcode){const block=el('div',undefined,'cu-barcode-note');block.append(el('strong',label.barcode),el('span',retailBinding?'The barcode bars print above this number.':'Code 128 prints on the Zebra. The browser does not render the barcode.'));article.append(block);}if(!retailBinding)article.append(el('small','HANDLING LABEL — NOT POSTAGE'));return article;}
  function updateRetailPicture(){const picture=document.getElementById('cu-label-preview');if(!picture)return;picture.style.minHeight='';picture.replaceChildren(el('p','Approximate sticker preview · '+retailSize().label,'cu-preview-caption'),labelPicture(labelValue()));heading.textContent=retailMode==='price'?'Merchandise price tag':'Product barcode sticker';}
  async function prepareRetailPreview(){resetPreview();const seq=previewSequence,result=await call('/labels/preview',labelValue());if(seq!==previewSequence||view!=='labels'||!dialog.open||!retailBinding)return;preview=result;labelPrintRequest=crypto.randomUUID();updateRetailPicture();renderPrintActions();status('');}
  function scheduleRetailPreview(delay=300){clearTimeout(retailPreviewTimer);resetPreview();const problem=document.getElementById('cu-retail-quantity-error');try{retailQuantity();if(problem){problem.hidden=true;problem.textContent='';}}catch(e){if(problem){problem.textContent=e.message;problem.hidden=false;}return;}const refresh=()=>{if(!dialog.open||!retailBinding)return;if(busy){retailPreviewTimer=setTimeout(refresh,100);return;}run(prepareRetailPreview);};retailPreviewTimer=setTimeout(refresh,delay);}
  function printerMessage(parent){const printer=state?.printer||{};const note=el('p',printer.held?'Direct printing is paused while a shipping purchase needs attention.':printer.printReady?`Zebra ready in ToughShip: ${printer.name} · ${printer.dpi} DPI. Check each physical label.`:'Direct printing needs the configured 4 × 6 Zebra and its completed physical printer test. You can print text-only labels using the browser.','cu-note');parent.append(note);}
  let calculatorCurrent=null;
  for (const type of ['shipsimple:staff','shipsimple:state','shipsimple:manager']) {
    document.addEventListener(type,()=>{
      if(dialog.open && view==='calculators' && calculatorCurrent && !calculatorCurrent()) {
        dialog.close();
        clearPrivate();
      }
    });
  }
  dialog.addEventListener('close',()=>{if(!dialog.open)clearPrivate();});
  function showCalculators(){
    if(busy || (view==='calculators' && calculatorCurrent?.())) return;
    copy.querySelector('.cu-subtitle').textContent='Calculate a service charge, record a notary entry or add a service to the current sale.';
    dialog.dataset.ownerSettings='false';retailBinding=null;dialog.classList.remove('cu-retail');tabs.hidden=false;
    clearCatalog();view='calculators';activeTab();clearError();status('');content.replaceChildren();inputs=null;resetPreview();
    const viewer=privateViewIdentity(getContext()?.state);
    const current=()=>dialog.open && view==='calculators' && shredPanel.isConnected &&
      privateViewCurrent(getContext()?.state,viewer);
    calculatorCurrent=current;
    const submit=createServiceHandoff({api,getActiveCartId,current});

    // Register and journal writes take a snapshot. Keep the visible fields
    // identical to the submitted values until the server has replied.
    const withFieldsLocked=action=>run(async()=>{
      if (!current()) return;
      const editable=[...content.querySelectorAll('input:enabled,select:enabled,textarea:enabled')];
      for(const input of editable) input.disabled=true;
      try { await action(); }
      finally { for(const input of editable) input.disabled=false; }
    });

    function chargeControls({panel,grid,calculate,details,hint,copyLabel,registerLabel='Add to Register',preset}) {
      const result=el('div',undefined,'cu-calc-result');
      result.setAttribute('role','status');
      const actions=el('div',undefined,'cu-actions');
      const copy=button(copyLabel,async()=>{
        const charge=calculate();
        if(!charge || !current()) return;
        const text=charge.description+' — '+money(charge.totalCents);
        try {
          await navigator.clipboard.writeText(text);
          if(current()) status('Copied '+text+'.');
        } catch {
          if(current()) status('Select and copy this charge manually. '+text);
        }
      });
      const add=button(registerLabel,()=>withFieldsLocked(async()=>{
        const charge=calculate();
        if(!charge || charge.totalCents<=0) return;
        status('Adding '+charge.description+' to Register…');
        let cart;
        try { cart=await submit({name:charge.description,amountCents:charge.totalCents}); }
        catch(problem) {
          if(current()) {
            status('Check the sale in Register before retrying. Your entries are still here.');
            error(problem);
          }
          return;
        }
        if(!current()) return;
        dialog.close();
        clearPrivate();
        openRegister?.({cartId:cart.id});
      }),'cu-button cu-primary');
      const refresh=()=>{
        const charge=calculate();
        copy.disabled=!charge;
        add.disabled=!charge || charge.totalCents<=0;
        if(!charge) result.replaceChildren(el('span',hint));
        else result.replaceChildren(el('strong',money(charge.totalCents)),el('span',details(charge)));
      };
      if(preset) actions.append(button(preset.label,()=>{preset.apply();refresh();}));
      grid.addEventListener('input',refresh);
      actions.append(copy,add);
      panel.append(grid,result,actions);
      refresh();
    }

    const shredPanel=el('section',undefined,'cu-panel cu-calc-panel');
    shredPanel.append(el('h3','Secure document shredding'),el('p','Weigh documents on the counter scale and calculate per-pound shredding charges.','cu-panel-copy'));
    const shredGrid=el('div',undefined,'cu-calc-grid');
    const shredLb=field('Weight (lb)','shred-lb',{type:'number'}),shredRate=field('Rate per lb ($)','shred-rate',{type:'text'}),shredMin=field('Minimum charge ($)','shred-min',{type:'text'});
    shredLb.input.step='any';
    shredLb.input.min='0';
    shredRate.input.value='1.50';
    shredMin.input.value='5.00';
    shredGrid.append(shredLb.label,shredRate.label,shredMin.label);
    chargeControls({
      panel:shredPanel,grid:shredGrid,copyLabel:'Copy charge',
      preset:{label:'Banker box (30 lb)',apply:()=>{shredLb.input.value='30';}},
      calculate:()=>calculateShreddingCents({
        pounds:Number(shredLb.input.value),
        rateCentsPerLb:parseMoneyToCents(shredRate.input.value),
        minimumCents:parseMoneyToCents(shredMin.input.value)
      }),
      hint:'Enter a positive weight, a rate and a minimum charge. Enter 0 for no minimum.',
      details:r=>r.description+' · '+money(r.rateCentsPerLb)+'/lb'+(r.minimumApplied?' (minimum applied)':'')
    });

    const notaryPanel=el('section',undefined,'cu-panel cu-calc-panel');
    notaryPanel.append(el('h3','Notary public fee calculator'),el('p','Calculate per-act notary fees plus any optional witness or travel charge.','cu-panel-copy'));
    const notaryGrid=el('div',undefined,'cu-calc-grid');
    const notaryActs=field('Number of notarized acts','notary-acts',{type:'number'}),notaryFee=field('Fee per act ($)','notary-fee',{type:'text'}),notaryExtra=field('Witness / extra fee ($)','notary-extra',{type:'text'});
    notaryActs.input.min='1';
    notaryActs.input.max='100';
    notaryActs.input.value='1';
    notaryFee.input.value='15.00';
    notaryExtra.input.value='0.00';
    notaryGrid.append(notaryActs.label,notaryFee.label,notaryExtra.label);
    const currentNotary=()=>{
      const acts=Number(notaryActs.input.value);
      if(!/^\d+$/.test(notaryActs.input.value) || acts>100) return null;
      const charge=calculateNotaryCents({
        acts,feePerActCents:parseMoneyToCents(notaryFee.input.value),
        extraFeeCents:parseMoneyToCents(notaryExtra.input.value)
      });
      return charge && charge.totalCents<=10000000 ? charge : null;
    };
    chargeControls({
      panel:notaryPanel,grid:notaryGrid,calculate:currentNotary,
      copyLabel:'Copy notary fee',registerLabel:'Add Notary to Register',
      hint:'Enter 1–100 whole acts and valid dollar amounts. Enter 0 for no extra fee.',
      details:r=>r.description+' · '+money(r.feePerActCents)+'/act'
    });

    const packPanel=el('section',undefined,'cu-panel cu-calc-panel');
    packPanel.append(el('h3','Custom box & packing estimator'),el('p','Estimate packing materials + labor by united inches (L + W + H) and preview carrier DIM weight.','cu-panel-copy'));
    const packGrid=el('div',undefined,'cu-calc-grid cu-calc-grid-4');
    const pL=field('Length (in)','pack-l',{type:'number'}),pW=field('Width (in)','pack-w',{type:'number'}),pH=field('Height (in)','pack-h',{type:'number'}),pTier=field('Packing level','pack-tier',{options:PACKING_TIERS.map(t=>[t.id,t.label])});
    for(const {input} of [pL,pW,pH]) input.step='any';
    packGrid.append(pL.label,pW.label,pH.label,pTier.label);
    const dimensions=()=>({length:Number(pL.input.value),width:Number(pW.input.value),height:Number(pH.input.value)});
    chargeControls({
      panel:packPanel,grid:packGrid,copyLabel:'Copy packing quote',
      calculate:()=>calculatePackingTierEstimate({...dimensions(),tierId:pTier.input.value}),
      hint:'Enter three positive dimensions up to 500 inches each.',
      details:r=>{
        const dim=calculateBoxDimWeight(dimensions());
        return r.description+' · '+r.unitedInches+' united in'+(dim?' · UPS/FedEx DIM '+dim.upsFedexDimLb+' lb':'');
      }
    });

    const notaryLogPanel=el('section',undefined,'cu-panel cu-notary-log-panel');
    notaryLogPanel.id='cu-notary-log-panel';
    notaryLogPanel.append(el('h3','Electronic Notary Public Logbook'),el('p','Encrypted, sequentially numbered notary journal stored locally on this PC. Record only the last 4 characters of an ID—never full license or Social Security numbers.','cu-panel-copy'));
    if(!local()){
      notaryLogPanel.append(el('p','Open the installed Windows app to save or search electronic notary journal entries.','cu-note'));
    }else{
      const nlForm=el('form',undefined,'cu-form cu-notary-form');
      const nlGrid1=el('div',undefined,'cu-calc-grid');
      const nlAct=field('Notarial act','nl-act',{options:[['acknowledgment','Acknowledgment'],['jurat','Jurat'],['oath_affirmation','Oath / Affirmation'],['copy_certification','Copy Certification'],['signature_witnessing','Signature Witnessing']]});
      const nlDoc=field('Document title','nl-doc',{max:160,required:true});nlDoc.input.placeholder='e.g. Power of Attorney';
      const nlDocDate=field('Document date (optional)','nl-doc-date',{type:'date'});
      nlGrid1.append(nlAct.label,nlDoc.label,nlDocDate.label);

      const nlGrid2=el('div',undefined,'cu-calc-grid');
      const nlSigner=field('Signer full name','nl-signer',{max:120,required:true});
      const nlAddr=field('Signer address (optional)','nl-addr',{max:200});
      const nlIdMethod=field('Identification method','nl-id-method',{options:[['government_id','Government-issued photo ID'],['personal_knowledge','Personal knowledge'],['credible_witness','Credible witness']]});
      nlGrid2.append(nlSigner.label,nlAddr.label,nlIdMethod.label);

      const nlGrid3=el('div',undefined,'cu-calc-grid cu-calc-grid-4');
      const nlIdType=field('ID type','nl-id-type',{max:60});nlIdType.input.placeholder="Driver's License / Passport";
      const nlIdLast4=field('ID last 4 only','nl-id-last4',{max:4});nlIdLast4.input.placeholder='4 chars max';
      const nlIdExp=field('ID expiration (optional)','nl-id-exp',{type:'date'});
      const nlThumb=check('Thumbprint captured on paper / pad','nl-thumb');
      nlGrid3.append(nlIdType.label,nlIdLast4.label,nlIdExp.label,nlThumb.label);
      const syncIdMethod=()=>{
        const photoId=nlIdMethod.input.value==='government_id';
        nlIdType.input.required=photoId;
        for(const {input,label} of [nlIdType,nlIdLast4,nlIdExp]) {
          label.hidden=input.disabled=!photoId;
          if(!photoId) input.value='';
        }
      };
      nlIdMethod.input.addEventListener('change',syncIdMethod);
      syncIdMethod();

      const nlGrid4=el('div',undefined,'cu-calc-grid');
      const nlNotary=field('Notary name','nl-notary',{max:100,required:true});nlNotary.input.value=getContext()?.state?.staff?.current?.name||'';
      const nlComm=field('Commission # (optional)','nl-comm',{max:40});
      const nlNote=field('Notes (optional)','nl-note',{max:300});
      nlGrid4.append(nlNotary.label,nlComm.label,nlNote.label);

      const nlSummaryLine=el('p','','cu-help');
      const syncNlFee=()=>{const r=currentNotary();nlSummaryLine.textContent=r?`The journal will record ${r.acts} ${r.acts===1?'act':'acts'} and a fee of ${money(r.totalCents)}. Use Add Notary to Register separately to collect payment.`:'Set valid acts and fees in the notary fee calculator above.';};
      for(const inp of [notaryActs.input,notaryFee.input,notaryExtra.input])inp.addEventListener('input',syncNlFee);
      syncNlFee();

      const nlActions=el('div',undefined,'cu-actions');
      const nlSave=button('Save notary journal entry',null,'cu-button cu-primary');nlSave.type='submit';nlSave.id='cu-nl-save';
      const nlExport=button('Export journal (.csv)',()=>run(async()=>{
        if(!current()) return;
        const exp=await api('/api/notary-log/export',undefined,'GET');
        if(!current()) return;
        saveCsv(exp.filename,exp.csvText);
        status(`Exported ${exp.rowCount} notary log entries (${exp.chainValid?'chain verified':'chain warning'}).`);
      }));nlExport.id='cu-nl-export';
      nlActions.append(nlSave,nlExport);

      nlForm.append(nlGrid1,nlGrid2,nlGrid3,nlGrid4,nlSummaryLine,nlActions);

      const nlSearchWrap=el('div',undefined,'cu-notary-search');
      const nlSearch=field('Search saved notary entries','nl-search',{type:'search',max:100});nlSearch.input.placeholder='Signer, document, notary, or entry #';
      const nlStats=el('p','','cu-help');nlStats.id='cu-nl-stats';nlStats.setAttribute('role','status');
      const nlList=el('div',undefined,'cu-table-scroll');nlList.id='cu-nl-list';
      nlSearchWrap.append(nlSearch.label,nlStats,nlList);

      let searchSequence=0;
      const loadNotaryLog=async(query='')=>{
        if(!current()) return;
        const sequence=++searchSequence;
        nlList.replaceChildren();
        nlStats.textContent='Checking the journal…';
        try{
          const params=new URLSearchParams({limit:'50'});
          if(query.trim())params.set('query',query.trim());
          const data=await api('/api/notary-log?'+params,undefined,'GET');
          if(!current() || sequence!==searchSequence)return;
          nlStats.textContent=`${data.summary.totalEntries} entries · ${data.summary.totalActs} acts · ${money(data.summary.totalFeeCents)} recorded · ${data.summary.chainValid?'Tamper-evident chain verified':'Chain check failed'}`;
          nlList.replaceChildren();
          if(!data.entries.length){nlList.append(el('p',query.trim()?'No journal entries match this search.':'No notary entries recorded yet.','cu-note'));return;}
          const table=el('table',undefined,'cu-table');
          const thead=el('thead'),tr=el('tr');
          for(const h of ['#','Date','Signer','Document','Act','ID','Fee','Notary'])tr.append(el('th',h));
          thead.append(tr);
          const tbody=el('tbody');
          for(const e of data.entries){
            const row=el('tr');
            const idText=e.idMethod==='government_id'?[e.idType,e.idLast4?'•••'+e.idLast4:''].filter(Boolean).join(' '):e.idMethod.replace('_',' ');
            for(const val of [e.entryNumber,new Date(e.performedAt).toLocaleDateString(),e.signerName,e.documentTitle,e.actType.replace('_',' '),idText,money(e.feeCents),e.notaryName])row.append(el('td',val));
            tbody.append(row);
          }
          table.append(thead,tbody);
          nlList.append(table);
        }catch(e){
          if(current() && sequence===searchSequence) nlStats.textContent=e?.message||'Could not load notary logbook.';
        }
      };

      let previousSave;
      nlForm.addEventListener('submit',event=>{
        event.preventDefault();
        const calc=currentNotary();
        if(!calc){error(Error('Set valid acts and fee in the Notary fee calculator above first.'));return;}
        withFieldsLocked(async()=>{
          const entry={
            actType:nlAct.input.value,
            documentTitle:nlDoc.input.value.trim(),
            documentDate:nlDocDate.input.value,
            signerName:nlSigner.input.value.trim(),
            signerAddress:nlAddr.input.value.trim(),
            idMethod:nlIdMethod.input.value,
            idType:nlIdType.input.value.trim(),
            idLast4:nlIdLast4.input.value.trim(),
            idExpiry:nlIdExp.input.value,
            thumbprintTaken:nlThumb.input.checked,
            actsCount:calc.acts,
            feeCents:calc.totalCents,
            notaryName:nlNotary.input.value.trim(),
            commissionNumber:nlComm.input.value.trim(),
            note:nlNote.input.value.trim(),
          };
          const fingerprint=JSON.stringify(entry);
          if(previousSave?.fingerprint!==fingerprint) previousSave={fingerprint,requestId:crypto.randomUUID()};
          const saved=await api('/api/notary-log/entries',{...entry,requestId:previousSave.requestId});
          if(!current()) return;
          previousSave=null;
          for(const field of [nlDoc,nlDocDate,nlSigner,nlAddr,nlIdType,nlIdLast4,nlIdExp,nlNote]) field.input.value='';
          nlThumb.input.checked=false;
          nlIdMethod.input.selectedIndex=nlAct.input.selectedIndex=0;
          syncIdMethod();
          status(`Saved Notary Logbook entry #${saved.entry.entryNumber} for ${saved.entry.signerName}.`);
          await loadNotaryLog(nlSearch.input.value);
        });
      });

      let nlSearchTimer=null;
      nlSearch.input.addEventListener('input',()=>{
        clearTimeout(nlSearchTimer);
        searchSequence++;
        nlList.replaceChildren();
        nlStats.textContent='Searching the journal…';
        nlSearchTimer=setTimeout(()=>loadNotaryLog(nlSearch.input.value),220);
      });
      notaryLogPanel.append(nlForm,nlSearchWrap);
      void loadNotaryLog();
    }

    content.append(shredPanel,notaryPanel,notaryLogPanel,packPanel);
  }
  function showLabels(){calculatorCurrent=null;dialog.dataset.ownerSettings='false';retailBinding=null;retailMode='barcode';retailShowBarcode=true;dialog.classList.remove('cu-retail');tabs.hidden=false;copy.querySelector('.cu-kicker').textContent='OPTIONAL COUNTER TOOLS';copy.querySelector('.cu-subtitle').textContent='Print a handling label. Find retail products in Items & stock.';close.textContent='Close';heading.textContent='Labels & tools';clearCatalog();view='labels';activeTab();clearError();content.replaceChildren();inputs=null;resetPreview();if(!local()){localOnly();return;}
    const intro=el('section',undefined,'cu-panel');intro.append(el('h3','Make a handling label'),el('p','These are package-handling notes. They do not buy postage, create tracking or replace a shipping label.','cu-panel-copy'));printerMessage(intro);
    const form=el('form',undefined,'cu-form');form.noValidate=true;const preset=field('Label type','preset',{options:PRESETS.map(item=>[item.id,item.id==='custom'?'Custom note':item.title])}),title=field('Big heading','label-title',{max:40,required:true}),note=field('Note — optional','label-note',{type:'textarea',max:137}),barcode=field('Store barcode — optional','label-barcode',{max:24});barcode.label.append(el('span','Up to 24 letters or numbers with spaces, dots, hyphens or underscores. This is not carrier tracking.','cu-help'));note.label.append(el('span','Up to three lines, 45 characters per line. Use English letters, numbers and simple punctuation.','cu-help'));inputs={preset,title,note,barcode};title.input.value=PRESETS[0].title;note.input.value=PRESETS[0].note;
    const grid=el('div',undefined,'cu-label-layout'),fields=el('div',undefined,'cu-label-fields'),picture=el('div',undefined,'cu-preview');picture.id='cu-label-preview';const updatePicture=()=>{picture.replaceChildren(el('p',retailBinding?'Sticker preview':'APPROXIMATE BROWSER PREVIEW','cu-preview-caption'),labelPicture(labelValue()));};preset.input.addEventListener('change',()=>{const selected=PRESETS.find(item=>item.id===preset.input.value);title.input.value=selected.title;note.input.value=selected.note;resetPreview();updatePicture();});for(const input of [title.input,note.input,barcode.input])input.addEventListener('input',()=>{resetPreview();updatePicture();});
    const submit=button('Prepare label preview',null,'cu-button cu-primary');submit.type='submit';submit.id='cu-preview-label';fields.append(preset.label,title.label,note.label,barcode.label,submit);grid.append(fields,picture);form.append(grid);form.addEventListener('submit',event=>{event.preventDefault();if(!form.reportValidity())return;if(retailBinding){clearTimeout(retailPreviewTimer);run(prepareRetailPreview);return;}const sequence=++previewSequence,value=labelValue();run(async()=>{const result=await call('/labels/preview',value);if(sequence!==previewSequence||view!=='labels')return;preview=result;labelPrintRequest=crypto.randomUUID();picture.replaceChildren(el('p',retailBinding?'Sticker preview':'APPROXIMATE BROWSER PREVIEW','cu-preview-caption'),labelPicture(result.label));renderPrintActions();status('Preview ready. The barcode and final font layout are produced by the Zebra, so check a physical sample.');});});intro.append(form);content.append(intro);const result=el('section',undefined,'cu-panel');result.id='cu-label-result';content.append(result);updatePicture();
  }
  function renderPrintActions(){const result=document.getElementById('cu-label-result');result.replaceChildren(el('h3','Print one copy'));const queueCheck=check('I checked the Windows queue and printer. I need a new copy.','queue-checked');queueCheck.label.hidden=!state?.customPrintReviewRequired;result.append(queueCheck.label);
    const stock=retailBinding?check(retailSize().label+' labels are loaded in this Zebra.','stock-size-confirmed'):null;if(stock)result.append(stock.label);
    const count=preview?.quantity||1,tag=retailMode==='price';const print=button(retailBinding?(count===1?'Print 1 '+(tag?'price tag':'sticker'):'Print '+count+(tag?' price tags':' stickers')):'Print one label on Zebra',()=>run(async()=>{if(!preview)return;if(retailBinding&&!stock.input.checked)throw Error('Load '+retailSize().label+' labels and check the box before printing.');const answer=await call('/labels/print',{previewId:preview.previewId,requestId:labelPrintRequest,confirmed:true,printerChecked:queueCheck.input.checked,...(retailBinding?{stockSizeConfirmed:stock.input.checked,quantity:preview.quantity}:{})});preview.used=true;status(answer.message);state.customPrintReviewRequired=answer.requiresQueueCheck===true;print.disabled=true;result.append(el('p',answer.status==='queued'?'Sent to the Windows queue. Look at the printer and inspect the label.':'Do not click repeatedly. Check the queue and physical printer before preparing another copy.','cu-note'));await load();}),'cu-button cu-primary');print.id='cu-print-zebra';print.disabled=preview?.printReady!==true||!!retailBinding;
    stock?.input.addEventListener('change',()=>{print.disabled=busy||preview?.printReady!==true||preview?.used===true||!stock.input.checked;});
    const browser=button('Print text label using browser',()=>{if(!preview)return;if(preview.label.barcode){error(Error('The browser cannot print this barcode. Use the tested Zebra or remove the barcode for a text-only label.'));return;}printSheet.replaceChildren(labelPicture(preview.label));printSheet.hidden=false;document.body.classList.add('cu-printing');const cleanup=()=>{document.body.classList.remove('cu-printing');printSheet.hidden=true;};window.addEventListener('afterprint',cleanup,{once:true});try{window.print();}finally{setTimeout(cleanup,1000);}});browser.id='cu-print-browser';browser.hidden=!!retailBinding;browser.disabled=!!preview?.label.barcode;browser.title=preview?.label.barcode?'Code 128 requires the Zebra printer':'Browser dialog: select 4 × 6 inches and check the physical output';
    const downloadZpl=button('Download Zebra label file',()=>{if(!preview)return;const bytes=Uint8Array.from(atob(preview.zplBase64),char=>char.charCodeAt(0));saveBlob('ToughShip-handling-label.zpl',new Blob([bytes],{type:'application/octet-stream'}));});downloadZpl.id='cu-download-zpl';const actions=el('div',undefined,'cu-actions');actions.append(print,browser);const advanced=el('details',undefined,'cu-details');advanced.hidden=!!retailBinding;advanced.append(el('summary','Advanced: Zebra file'),el('p','This is the generated handling-label file. Downloading it does not print or buy anything.','cu-help'),downloadZpl);result.append(actions,el('p',retailBinding?(preview?.label.barcode?'Printed labels include the barcode bars and number. Check the name and price, then scan the first barcode.':'Check the product name and selling price on the first tag. No barcode was included.'):'Text-only browser printing depends on the printer dialog. Physical output and barcode scanning have not been verified on this PC.','cu-help'),advanced);
  }
  function showCatalog(){calculatorCurrent=null;dialog.dataset.ownerSettings='true';clearCatalog();view='catalog';activeTab();clearError();content.replaceChildren();resetPreview();if(!local()){localOnly();return;}if(!manager()){clearCatalog();content.append(el('h3','Manager access required'),el('p','Unlock Store setup to import or export product prices and costs. Return here after unlocking.','cu-note'));return;}
    const intro=el('section',undefined,'cu-panel');intro.append(el('h3','Product list: export or import'),el('p','Export a copy of your current products first. An import updates matching IDs or barcodes and adds new products. Items missing from the CSV stay unchanged.','cu-panel-copy'));const tools=el('div',undefined,'cu-actions');tools.append(button('Export current product list',()=>run(async()=>{if(!manager())throw Error('Unlock manager access first.');const sequence=catalogGeneration,value=await call('/catalog/export',undefined,'GET');if(!catalogCurrent(sequence))return;saveCsv(value.filename,value.csvText);status('Product CSV downloaded. Spreadsheet formula cells are protected. Keep this business file private.');})),button('Download blank template',()=>run(async()=>{if(!manager())throw Error('Unlock manager access first.');const sequence=catalogGeneration,value=await call('/catalog/template',undefined,'GET');if(!catalogCurrent(sequence))return;saveCsv(value.filename,value.csvText);})));intro.append(tools);content.append(intro);
    const panel=el('section',undefined,'cu-panel');panel.append(el('h3','1. Choose the CSV file'),el('p','Use the template’s exact headings. Prices use USD amounts such as 4.50, without a dollar sign or thousands separator. Stock fields are whole counts. Use true or false for the yes/no columns.','cu-panel-copy'));const file=field('CSV file','csv-file',{type:'file'});file.input.accept='.csv,text/csv';csvFile=file.input;const text=field('CSV contents','csv-text',{type:'textarea',max:131072});text.input.rows=10;csvInput=text.input;csvInput.spellcheck=false;const previewButton=button('2. Preview changes',()=>run(async()=>{if(!manager())throw Error('Unlock manager access first.');if(new TextEncoder().encode(csvInput.value).length>(state?.maxCsvBytes||131072))throw Error('Choose a CSV file smaller than 128 KB. You can import it in smaller parts.');const sequence=catalogGeneration,draft=await call('/catalog/preview',{csvText:csvInput.value});if(!catalogCurrent(sequence))return;csvDraft=draft;renderCsvPreview();}),'cu-button cu-primary');previewButton.id='cu-preview-csv';file.input.addEventListener('change',()=>run(async()=>{if(!manager())throw Error('Unlock manager access first.');const selected=file.input.files?.[0];if(!selected)return;if(selected.size>(state?.maxCsvBytes||131072))throw Error('Choose a CSV file smaller than 128 KB.');const sequence=catalogGeneration,text=await selected.text();if(!catalogCurrent(sequence))return;csvInput.value=text;csvDraft=null;csvReview.replaceChildren();status('File loaded for review. No products have been saved yet.');}));csvInput.addEventListener('input',()=>{csvDraft=null;csvReview.replaceChildren();});panel.append(file.label,text.label,el('p','Stock quantities replace saved counts; they are not quantities to add. Blank cost keeps a matching item’s saved cost. Tax settings are never changed by this import.','cu-help'),previewButton);content.append(panel);csvReview=el('section',undefined,'cu-panel');csvReview.id='cu-csv-review';content.append(csvReview);
  }
  function renderCsvPreview(){if(!manager()||view!=='catalog'||!dialog.open||!csvReview){clearCatalog();return;}csvReview.replaceChildren(el('h3','3. Review before saving'));if(!csvDraft)return;const counts=el('div',undefined,'cu-import-counts');for(const[name,value]of [['New items',csvDraft.addCount],['Updated items',csvDraft.updateCount],['Unchanged rows',csvDraft.unchangedCount],['Other saved items kept',csvDraft.preservedCount]]){const box=el('div');box.append(el('strong',value),el('span',name));counts.append(box);}csvReview.append(counts);
    if(csvDraft.errors?.length){const errors=el('ul',undefined,'cu-csv-errors');for(const item of csvDraft.errors)errors.append(el('li',`${item.row?'Row '+item.row+': ':''}${item.field?item.field+' — ':''}${item.message}`));csvReview.append(el('p','Fix these errors in the CSV and preview it again. Nothing has been saved.','cu-note'),errors);}
    if(csvDraft.changes?.length){const region=el('div',undefined,'cu-table-scroll');region.tabIndex=0;region.setAttribute('role','region');region.setAttribute('aria-label','Product import changes, horizontally scrollable');const table=el('table',undefined,'cu-table'),caption=el('caption','Proposed new values'),head=el('thead'),row=el('tr');for(const label of ['Row','Change','Product','Category','Barcode','Price','Stock'])row.append(el('th',label));head.append(row);const body=el('tbody');for(const item of csvDraft.changes){const row=el('tr');for(const value of [item.row,item.action,item.name,item.category,item.barcode||'—',item.price,item.stockQuantity])row.append(el('td',value));body.append(row);}table.append(caption,head,body);region.append(table);csvReview.append(region);}
    if(!csvDraft.canSave){if(!csvDraft.errors?.length)csvReview.append(el('p','No changes need saving. Existing items match these rows.','cu-note'));return;}
    const confirmed=check('I reviewed the new values and want to save these changes.','csv-confirmed'),save=button('Save reviewed product changes',()=>run(async()=>{if(!manager())throw Error('Manager access expired. Preview again after unlocking.');if(!confirmed.input.checked)throw Error('Review and confirm the changes before saving.');const answer=await call('/catalog/import',{previewId:csvDraft.previewId,requestId:requestId,expectedRevision:csvDraft.baseRevision,confirmed:true});clearCatalog();status(`${answer.addCount} new items and ${answer.updateCount} updated items saved. Other products were kept.`);document.dispatchEvent(new CustomEvent('shipsimple:register-catalog-updated'));await load();}),'cu-button cu-primary'),requestId=crypto.randomUUID();save.id='cu-save-csv';save.disabled=true;confirmed.input.addEventListener('change',()=>{save.disabled=!confirmed.input.checked;});csvReview.append(confirmed.label,save,el('p','If prices or stock change before you save, ToughShip stops the import and asks for a fresh preview.','cu-help'));
  }
  async function open(options={}){if(busy)return;if(dialog.open){dialog.close();clearPrivate();}dialog.showModal();heading.focus();status('');if(!local()){view='labels';activeTab();localOnly();return;}await run(async()=>{await load();showLabels();if(options.retailItem){const item=options.retailItem;const wantsPrice=item.labelStyle==='price',validBarcode=typeof item.barcode==='string'&&/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,23}$/.test(item.barcode);if(typeof item.name!=='string'||typeof item.barcode!=='string'||!wantsPrice&&!validBarcode||wantsPrice&&(!Number.isSafeInteger(item.unitPriceCents)||item.unitPriceCents<0)||/[^\x20-\x7e]/.test(item.name)||item.name.length>100)throw Error('This item name or barcode needs a supported label template. Its saved item has not changed.');const lines=[];let rest=item.name;while(rest.length>45){let end=rest.lastIndexOf(' ',45);if(end<1)end=45;lines.push(rest.slice(0,end));rest=rest.slice(end).trimStart();}if(rest)lines.push(rest);retailBinding={id:item.id,name:item.name,barcode:item.barcode,unitPriceCents:item.unitPriceCents};retailMode=wantsPrice?'price':'barcode';retailShowBarcode=validBarcode;dialog.classList.add('cu-retail');tabs.hidden=true;const printerNote=content.querySelector('.cu-note');if(printerNote&&!state?.printer?.printReady)printerNote.textContent=state?.printer?.held?'Printing is paused while a shipping purchase needs attention.':'Set up and test this register’s Zebra in Store settings before printing stickers.';copy.querySelector('.cu-kicker').textContent='PRODUCT BARCODE';copy.querySelector('.cu-subtitle').textContent='Choose the size of the stickers loaded in this register’s Zebra.';inputs.barcode.input.readOnly=true;inputs.title.input.readOnly=true;inputs.note.input.readOnly=true;inputs.note.input.rows=2;inputs.preset.label.hidden=true;inputs.title.label.hidden=true;document.getElementById('cu-preview-label').hidden=true;inputs.note.label.firstChild.textContent='Product name';inputs.barcode.label.firstChild.textContent='Barcode';inputs.preset.input.value='custom';inputs.title.input.value='STORE ITEM';inputs.note.input.value=lines.join('\n');inputs.barcode.input.value=item.barcode;inputs.barcode.input.dispatchEvent(new Event('input',{bubbles:true}));close.textContent='Back to items';heading.textContent='Product barcode sticker';content.querySelector('h3').textContent='Check your product';content.querySelector('.cu-panel-copy').textContent='Check the name and barcode, then choose Print. Your saved item stays as it is.';try{const saved=localStorage.getItem(retailSizeKey);retailSizeId=retailSizes().some(size=>size.id===saved)?saved:'4x6';}catch{retailSizeId='4x6';}
      const sizeField=field('Sticker size','retail-label-size',{options:retailSizes().map(size=>[size.id,size.label])});sizeField.input.value=retailSizeId;const sizeHelp=el('p','Use a matching label roll. After stickers, reload 4 × 6 labels before shipping.','cu-retail-stock-help');sizeField.label.append(sizeHelp);const fields=content.querySelector('.cu-label-fields'),quantityField=field('Number of stickers','retail-label-quantity',{type:'number',required:true});quantityField.input.min='1';quantityField.input.max=String(state?.retailLabelMaxQuantity||100);quantityField.input.step='1';quantityField.input.value='1';quantityField.input.inputMode='numeric';const quantityError=el('span',undefined,'cu-quantity-error');quantityError.id='cu-retail-quantity-error';quantityError.hidden=true;quantityError.setAttribute('role','status');quantityField.input.setAttribute('aria-describedby',quantityError.id);quantityField.label.append(quantityError);const optionsRow=el('div',undefined,'cu-retail-options');optionsRow.append(sizeField.label,quantityField.label);const styleField=field('What to print','retail-label-style',{options:[['price','Price tag with selling price'],['barcode','Barcode sticker only']]}),include=check('Include scannable barcode and its number','retail-include-barcode');styleField.input.value=retailMode;styleField.input.querySelector('option[value=barcode]').disabled=!validBarcode;include.input.checked=retailShowBarcode;include.input.disabled=!validBarcode;const tagControls=el('div',undefined,'cu-retail-tag-controls'),priceNote=el('p',Number.isSafeInteger(item.unitPriceCents)?'Saved selling price: '+money(item.unitPriceCents):'A barcode sticker does not show a price.','cu-help');tagControls.append(styleField.label,include.label,priceNote);const refreshTagOptions=()=>{include.label.hidden=retailMode!=='price';inputs.barcode.label.hidden=retailMode==='price'&&!retailShowBarcode;copy.querySelector('.cu-kicker').textContent=retailMode==='price'?'PRODUCT PRICE TAG':'PRODUCT BARCODE';heading.textContent=retailMode==='price'?'Merchandise price tag':'Product barcode sticker';content.querySelector('.cu-panel-copy').textContent=retailMode==='price'?'Check the saved selling price, choose the label size and quantity, then print.':'Check the saved product and barcode, choose the label size and quantity, then print.';quantityField.label.firstChild.textContent=retailMode==='price'?'Number of price tags':'Number of stickers';sizeField.label.firstChild.textContent=retailMode==='price'?'Price tag size':'Sticker size';};styleField.input.addEventListener('change',()=>{retailMode=styleField.input.value;refreshTagOptions();scheduleRetailPreview(0);});include.input.addEventListener('change',()=>{retailShowBarcode=include.input.checked;refreshTagOptions();scheduleRetailPreview(0);});const sourceDetails=el('details',undefined,'cu-saved-source');sourceDetails.id='cu-saved-item-details';sourceDetails.append(el('summary','Review saved product details'),inputs.note.label,inputs.barcode.label);fields.prepend(el('strong',item.name,'cu-retail-product-name'),tagControls,optionsRow);refreshTagOptions();fields.append(document.getElementById('cu-label-result'),sourceDetails);quantityField.input.addEventListener('input',()=>scheduleRetailPreview());quantityField.input.addEventListener('change',()=>scheduleRetailPreview(0));sizeField.input.addEventListener('change',()=>{if(busy){sizeField.input.value=retailSizeId;return;}retailSizeId=sizeField.input.value;try{localStorage.setItem(retailSizeKey,retailSizeId);}catch{}scheduleRetailPreview(0);});updateRetailPicture();await prepareRetailPreview();}});}
  function clearPrivate(){calculatorCurrent=null;clearError();status('');dialog.dataset.ownerSettings='false';clearTimeout(retailPreviewTimer);retailPreviewTimer=null;retailBinding=null;dialog.classList.remove('cu-retail');tabs.hidden=false;loadSequence++;clearTimeout(managerTimer);clearCatalog();preview=null;labelPrintRequest=null;previewSequence++;content.replaceChildren();printSheet.replaceChildren();state=null;inputs=null;}
  function closeTool(){const returnToItems=!!retailBinding&&managerSession()&&typeof openInventory==='function';dialog.close();clearPrivate();if(returnToItems)openInventory({focusSearch:true});}
  close.addEventListener('click',()=>{if(busy){status('Finishing the current action. Wait for its result before closing.');return;}closeTool();});dialog.addEventListener('cancel',event=>{event.preventDefault();if(busy)status('Wait for the current action to finish.');else closeTool();});
  document.addEventListener('shipsimple:owner-activity',()=>{if(dialog.open&&managerSession())scheduleOwner();});for(const event of ['shipsimple:manager','shipsimple:state'])document.addEventListener(event,()=>{if(!dialog.open)return;if(!managerSession()){hideManagerCatalog();return;}run(async()=>{await load();if(view==='catalog')showCatalog();});});
  document.addEventListener('shipsimple:retail-barcode-label',event=>{const item=event.detail;if(item&&typeof item.name==='string'&&typeof item.barcode==='string')open({retailItem:item});});
  return {open};
}
