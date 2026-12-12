import {cardReceiptRows,normalizeCardPresentReceipt} from './card-receipt.mjs';
import {createReceiptLogo,waitForReceiptLogo} from './receipt-branding-ui.mjs';
import {RECEIPT_PAPER_OPTIONS,savedReceiptPaper,saveReceiptPaper,installReceiptPaperStyles,prepareReceiptPaper} from './receipt-paper.mjs';
import {registerOnlyCopy} from './record-scope-copy.mjs';
import {refundedTotalCents} from './refund-summary-core.mjs';

export function receiptTenderLabel(record) {
  const methods = record.methods ?? record.tenders?.map(tender => tender.method) ?? [];
  const labels = { cash: 'Cash', check: 'Check', card: 'Card' };
  return [...new Set(methods)].map(method => labels[method] || 'Other').join(' + ');
}

export function receiptRefundLabel(record, money) {
  const returned = record.refundedTotalCents ?? refundedTotalCents(record);
  if (!returned) return '';
  const label = returned === record.totalCents ? 'Fully refunded' : 'Partially refunded';
  return label + ' · ' + money(returned);
}

export function receiptCardProvider(record){
  if(record.payment?.provider==='stripe')return 'Stripe';
  if(record.payment?.provider==='square'||record.tenders?.some(tender=>tender.method==='card'))return 'Square';
  return null;
}

// A saved receipt can be read or printed without reopening its checkout.
export function createRegisterReceiptUI({el,action,money,itemName,summary,api,notice,onRefundPage}){
  const thermalJobs=new Set();
  const brandedRecords=new WeakSet();

  async function read(saleId,query){
    const path='/api/register/sales/'+encodeURIComponent(saleId)+'/receipt';
    const response=await api(query?path+'?'+new URLSearchParams(query):path,undefined,'GET');
    const record=response.receipt||response;
    brandedRecords.add(record);
    return record;
  }

  function heading(record,settings){
    const header=el('div',undefined,'register-receipt-header');
    const business=record.business||{},address=business.address||{};
    header.append(el('strong',business.name||settings.businessName||'ToughShip'));
    const location=[address.city,address.state,address.postalCode].filter(Boolean).join(' ');
    const addressText=[...(address.streetLines||[]),location].filter(Boolean).join(' · ');
    if(addressText)header.append(el('p',addressText));
    header.append(el('p','Receipt '+(record.receiptNumber||record.id||'')));
    if(record.stationName)header.append(el('p',record.stationName));
    if(Number.isFinite(record.createdAt))header.append(el('p',new Date(record.createdAt).toLocaleString()));
    if(record.actor?.name)header.append(el('p','Handled by: '+record.actor.name));
    header.append(el('span',record.payment?.status==='paid'?'PAID':'Saved sale','register-status-pill'));
    const refund = receiptRefundLabel(record, money);
    if (refund) header.append(el('strong', refund, 'register-no-print register-refund-status'));
    return header;
  }

  function lineItems(record){
    const table=el('table',undefined,'register-receipt-lines');
    const head=el('thead'),headingRow=el('tr'),body=el('tbody');
    for(const title of ['Item','Qty','Amount'])headingRow.append(el('th',title));
    head.append(headingRow);
    for(const line of record.lines||[]){
      const row=el('tr'),name=el('td',itemName(line));
      if(line.unitDiscountCents){
        name.append(el('small',`Discount ${money(line.unitDiscountCents)} each · ${money(line.unitDiscountCents*line.quantity)} on this line`,'register-discount-note'));
      }
      row.append(name,el('td',String(line.quantity)),el('td',money(line.subtotalCents)));
      body.append(row);
    }
    table.append(head,body);
    return table;
  }

  function appendPayments(box,record){
    const provider=receiptCardProvider(record);
    for(const tender of record.tenders||[]){
      const label={cash:'Cash received',check:'Check received',card:provider+' Terminal payment'}[tender.method]||'Payment received';
      const reference=tender.method!=='card'&&tender.reference?' · '+tender.reference:'';
      box.append(el('p',`${label}: ${money(tender.amountCents)}${reference}`));
    }
    if(!provider)return;
    const cardDetails=normalizeCardPresentReceipt(record.payment?.cardPresentReceipt,record.payment?.provider);
    const rows=cardReceiptRows(record.payment);
    if(rows.length){
      const fields=el('p',undefined,'card-receipt-fields');
      for(const [label,value] of rows){
        if(fields.childNodes.length)fields.append(el('br'));
        fields.append(document.createTextNode(label+': '+value));
      }
      box.append(fields);
    }
    if(cardDetails?.hostedReceiptUrl){
      const actions=el('div',undefined,'register-actions register-no-print');
      const link=el('a',`Open ${provider} card receipt`,'secondary-button');
      link.href=cardDetails.hostedReceiptUrl;
      link.target='_blank';
      link.rel='noopener noreferrer';
      actions.append(link);
      box.append(actions);
    }else if(provider!=='Stripe'||!cardDetails?.applicationName||!cardDetails?.aid){
      box.append(el('p',`For a separate card receipt, ask the owner to open this payment in ${provider} Dashboard.`,'field-hint register-no-print'));
    }
  }

  function printControls({header,record,stationId,nativePrinter,dialog,current}){
    const saleId=record.id||record.saleId;
    const buttons=el('div',undefined,'register-actions register-receipt-actions register-no-print');
    const paperLabel=el('label','Receipt size'),paper=el('select');
    paper.id='register-receipt-paper';
    for(const [value,label] of RECEIPT_PAPER_OPTIONS)paper.append(new Option(label,value));
    paper.value=savedReceiptPaper(stationId);
    installReceiptPaperStyles();
    paperLabel.append(paper);
    paper.addEventListener('change',()=>{if(current())saveReceiptPaper(stationId,paper.value);});

    let artworkReady=false;
    const printReceipt=action('Print receipt',()=>{
      if(!artworkReady||!current())return;
      dialog.dataset.paper=saveReceiptPaper(stationId,paper.value);
      prepareReceiptPaper(paper.value);
      window.print();
    },'primary-button');
    printReceipt.id='register-print-receipt';
    printReceipt.disabled=true;

    const jobKey=JSON.stringify([stationId,saleId]);
    const thermal=action('Thermal receipt',async()=>{
      if(!current()||thermalJobs.has(jobKey))return;
      thermalJobs.add(jobKey);
      thermal.disabled=true;
      try{
        const result=await api('/api/printer-routing/print-sale',{saleId,kickDrawer:false});
        if(current()){
          const format=result.paperWidth&&result.protocol?` (${result.paperWidth} · ${result.protocol})`:'';
          notice(`Sent receipt${format} to ${result.printerName}.`);
        }
      }catch(error){
        if(current())notice(error.message||'Assign a receipt printer in Printers & Cash Drawer first.',true);
      }finally{
        thermalJobs.delete(jobKey);
        if(current())thermal.disabled=false;
      }
    });
    thermal.id='register-print-80mm';
    buttons.append(paperLabel,printReceipt);
    if(nativePrinter)buttons.append(thermal);

    // A historical receipt includes current branding. A payment response contains ledger fields only.
    async function prepareArtwork(){
      if(!current())return;
      try{
        const logo=brandedRecords.has(record)||Object.hasOwn(record,'receiptLogo')
          ?record.receiptLogo
          :(await api('/api/receipt-branding',undefined,'GET',{timeoutMs:3000})).logo;
        if(!current())return;
        const image=createReceiptLogo(logo);
        if(image)header.prepend(image);
        await waitForReceiptLogo(image);
      }catch{
        if(current())buttons.append(el('p','The logo could not be loaded. You can still print this saved receipt.','field-hint'));
      }finally{
        if(current()){
          artworkReady=true;
          printReceipt.disabled=false;
        }
      }
    }
    queueMicrotask(prepareArtwork);
    return buttons;
  }

  function appendRefundHistory(box,record,current){
    if(!record.refunds?.length&&!record.refundSummary?.count)return;
    const history=el('section');
    history.append(el('h3','Refunds already recorded'));
    if(record.refundPage)history.append(el('p',`${record.refundSummary.count} saved refunds · ${money(refundedTotalCents(record))} returned in total`,'field-hint'));
    function append(page){
      onRefundPage?.(page);
      for(const saved of page.refunds||[])history.append(el('p',`${money(saved.totalCents)} · ${new Date(saved.createdAt).toLocaleString()} · ${saved.reason||'Refund'}`));
    }
    append(record);
    if(record.refundPage?.hasMore){
      let offset=record.refundPage.nextOffset,loading=false;
      const more=action('Show more saved refunds',async()=>{
        if(!current()||loading)return;
        more.disabled=loading=true;
        try{
          const page=await read(record.id||record.saleId,{refundOffset:offset,refundHead:record.refundPage.sourceHead});
          if(!current())return;
          more.remove();
          append(page);
          offset=page.refundPage?.nextOffset;
          if(page.refundPage?.hasMore)history.append(more);
        }catch(error){
          if(current())notice(error.message||'Could not load more saved refunds.',true);
        }finally{
          loading=false;
          if(current())more.disabled=false;
        }
      });
      history.append(more);
    }
    box.append(history);
  }

  function display(box,record,{settings,stationId,nativePrinter,dialog,current}){
    const header=heading(record,settings);
    box.append(header,lineItems(record),summary(record));
    appendPayments(box,record);
    if(record.changeCents)box.append(el('p','Change given: '+money(record.changeCents),'register-change'));
    const footer=record.business?.receiptFooter??settings.receiptFooter;
    if(footer)box.append(el('p',footer));
    const buttons=printControls({header,record,stationId,nativePrinter,dialog,current});
    box.append(buttons,el('p',registerOnlyCopy('Receipt paper size')+' Choose this register’s printer in the print window.','register-no-print field-hint'));
    appendRefundHistory(box,record,current);
    return buttons;
  }

  return {display,read};
}
