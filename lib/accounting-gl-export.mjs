import {validateRegisterState} from './register.mjs';
import {accountingFail,accountingRange,accountingLocalDate,accountingMoney,accountingSum,accountingCsv,accountingHash} from './accounting-export-format.mjs';

export const ACCOUNTING_GL_FORMATS=Object.freeze(['qbo','iif','xero']);

export const DEFAULT_GL_ACCOUNTS=Object.freeze({
  cash:'Undeposited Cash',
  checks:'Undeposited Checks',
  cardClearing:'Card Merchant Clearing',
  productSales:'Product Sales',
  packingSales:'Packing Revenue',
  postageSales:'Shipping & Postage Revenue',
  serviceSales:'Service & Mailbox Revenue',
  salesDiscounts:'Sales Discounts',
  salesTaxPayable:'Sales Tax Payable',
  salesRefunds:'Sales Returns & Refunds',
  cogs:'Cost of Goods Sold',
  inventoryAsset:'Inventory Asset',
});

export const DEFAULT_XERO_ACCOUNTS=Object.freeze({
  cash:'090',
  checks:'091',
  cardClearing:'092',
  productSales:'200',
  packingSales:'201',
  postageSales:'202',
  serviceSales:'203',
  salesDiscounts:'260',
  salesTaxPayable:'820',
  salesRefunds:'270',
  cogs:'310',
  inventoryAsset:'630',
});

const ACCOUNT_KEYS=Object.freeze(Object.keys(DEFAULT_GL_ACCOUNTS));

function sanitizeAccountName(value,fallback){
  if(value===undefined||value===null||value==='')return fallback;
  if(typeof value!=='string')accountingFail('ACCOUNTING_GL_ACCOUNT_INVALID','Account names must be plain text.');
  const trimmed=value.trim();
  if(!trimmed)return fallback;
  if(trimmed.length>80||/[\u0000-\u001f\u007f\t\r\n]/u.test(trimmed))accountingFail('ACCOUNTING_GL_ACCOUNT_INVALID','Account names must be 80 characters or fewer with no control characters.');
  return trimmed;
}

export function normalizeGlAccounts(raw,format='qbo'){
  if(raw!==undefined&&(typeof raw!=='object'||raw===null||Array.isArray(raw)))accountingFail('ACCOUNTING_GL_ACCOUNT_INVALID','Account mappings must be an object.');
  if(raw&&Object.keys(raw).some(key=>!ACCOUNT_KEYS.includes(key)))accountingFail('ACCOUNTING_GL_ACCOUNT_INVALID','Unsupported account mapping key.');
  const defaults=format==='xero'?DEFAULT_XERO_ACCOUNTS:DEFAULT_GL_ACCOUNTS;
  const result={};
  for(const key of ACCOUNT_KEYS)result[key]=sanitizeAccountName(raw?.[key],defaults[key]);
  return result;
}

function usDate(isoDay){
  const [y,m,d]=isoDay.split('-');
  return `${m}/${d}/${y}`;
}

function iifField(value){
  let text=String(value??'').replace(/[\t\r\n\u0000-\u001f\u007f]/gu,' ');
  if(/^[\s]*[=+@-]/u.test(text)&&!/^-?\d+(?:\.\d{2})?$/.test(text))text="'"+text;
  return text;
}

function categoryRevenueKey(category){
  if(category==='products')return 'productSales';
  if(category==='packing')return 'packingSales';
  if(category==='postage')return 'postageSales';
  return 'serviceSales';
}

function addEntry(map,key,amountCents){
  if(!amountCents)return;
  map.set(key,accountingSum([map.get(key)||0,amountCents]));
}

export function buildDailyGlEntries(source,request,{includeCogs=true}={}){
  const range=accountingRange({from:request.from,to:request.to,includeStaff:Boolean(request.includeStaff)});
  if(!source||typeof source!=='object'||!source.registerState||typeof source.timeZone!=='string')accountingFail('ACCOUNTING_SOURCE_INCONSISTENT','Saved register records and time zone are required.',409);
  validateRegisterState(source.registerState);
  const r=source.registerState,zone=source.timeZone;
  const dayOf=ts=>accountingLocalDate(ts,zone);
  const inRange=ts=>{const d=dayOf(ts);return d>=range.from&&d<=range.to;};

  const days=new Map();
  const bucket=day=>{
    let entry=days.get(day);
    if(!entry){
      entry={day,saleCount:0,refundCount:0,debits:new Map(),credits:new Map(),cogsCents:0};
      days.set(day,entry);
    }
    return entry;
  };

  for(const sale of Object.values(r.sales||{})){
    if(!inRange(sale.createdAt))continue;
    const b=bucket(dayOf(sale.createdAt));
    b.saleCount++;
    addEntry(b.debits,'cash',sale.payment.cashAppliedCents||0);
    addEntry(b.debits,'checks',sale.payment.checkAppliedCents||0);
    addEntry(b.debits,'cardClearing',sale.payment.cardAppliedCents||0);
    for(const line of sale.lines||[]){
      const discountTotal=(line.unitDiscountCents||0)*line.quantity;
      const grossTotal=accountingSum([line.subtotalCents,discountTotal]);
      addEntry(b.credits,categoryRevenueKey(line.category),grossTotal);
      if(discountTotal>0)addEntry(b.debits,'salesDiscounts',discountTotal);
      if(line.taxCents>0)addEntry(b.credits,'salesTaxPayable',line.taxCents);
    }
  }

  for(const refund of Object.values(r.refunds||{})){
    if(!inRange(refund.createdAt))continue;
    const b=bucket(dayOf(refund.createdAt));
    b.refundCount++;
    if(refund.subtotalCents>0)addEntry(b.debits,'salesRefunds',refund.subtotalCents);
    if(refund.taxCents>0)addEntry(b.debits,'salesTaxPayable',refund.taxCents);
    const tenderKey=refund.method==='cash'?'cash':refund.method==='check'?'checks':'cardClearing';
    addEntry(b.credits,tenderKey,refund.totalCents);
  }

  if(includeCogs){
    for(const record of Object.values(r.recordedCatalogCosts||{})){
      if(record.kind!=='sale'||!inRange(record.recordedAt))continue;
      const sale=r.sales?.[record.sourceId];
      if(!sale)continue;
      let dayCogs=0;
      for(const line of record.lines||[]){
        if(line.cost?.status==='known'&&Number.isSafeInteger(line.cost.totalCostCents)&&line.cost.totalCostCents>0){
          dayCogs=accountingSum([dayCogs,line.cost.totalCostCents]);
        }
      }
      if(dayCogs>0){
        const b=bucket(dayOf(record.recordedAt));
        b.cogsCents=accountingSum([b.cogsCents,dayCogs]);
        addEntry(b.debits,'cogs',dayCogs);
        addEntry(b.credits,'inventoryAsset',dayCogs);
      }
    }
  }

  const ordered=[...days.values()].sort((a,b)=>a.day.localeCompare(b.day));
  const journals=[];
  let grandDebitCents=0,grandCreditCents=0;

  for(const b of ordered){
    const lines=[];
    for(const key of ACCOUNT_KEYS){
      const d=b.debits.get(key)||0;
      const c=b.credits.get(key)||0;
      if(d>0)lines.push({accountKey:key,debitCents:d,creditCents:0});
      if(c>0)lines.push({accountKey:key,debitCents:0,creditCents:c});
    }
    if(!lines.length)continue;
    const totalDebitCents=accountingSum(lines.map(l=>l.debitCents));
    const totalCreditCents=accountingSum(lines.map(l=>l.creditCents));
    if(totalDebitCents!==totalCreditCents){
      accountingFail('ACCOUNTING_GL_UNBALANCED',`Daily journal for ${b.day} did not balance (${totalDebitCents} vs ${totalCreditCents}).`,409);
    }
    grandDebitCents=accountingSum([grandDebitCents,totalDebitCents]);
    grandCreditCents=accountingSum([grandCreditCents,totalCreditCents]);
    journals.push({
      day:b.day,
      journalNo:`SS-${b.day.replaceAll('-','')}`,
      saleCount:b.saleCount,
      refundCount:b.refundCount,
      cogsCents:b.cogsCents,
      totalDebitCents,
      totalCreditCents,
      lines,
    });
  }

  return {range,journals,totalDebitCents:grandDebitCents,totalCreditCents:grandCreditCents};
}

export function buildAccountingGlExport(source,request,{format='qbo',accounts,includeCogs=true}={}){
  if(!ACCOUNTING_GL_FORMATS.includes(format))accountingFail('ACCOUNTING_GL_FORMAT_INVALID','Choose QuickBooks Online (qbo), QuickBooks Desktop (iif), or Xero (xero).');
  const mapped=normalizeGlAccounts(accounts,format);
  const built=buildDailyGlEntries(source,request,{includeCogs});
  return renderGlExport(built,{format,mapped,businessName:String(source.businessName||'ShipSimple')});
}

export async function buildAccountingGlExportReader(source,request,{format='qbo',accounts,includeCogs=true}={}){
  if(!ACCOUNTING_GL_FORMATS.includes(format))accountingFail('ACCOUNTING_GL_FORMAT_INVALID','Choose QuickBooks Online (qbo), QuickBooks Desktop (iif), or Xero (xero).');
  const range=accountingRange({from:request.from,to:request.to,includeStaff:Boolean(request.includeStaff)});
  const reader=source?.registerReader;
  if(!reader||typeof reader.scan!=='function'||typeof source.timeZone!=='string')accountingFail('ACCOUNTING_READER_REQUIRED','The journal export needs its original captured financial reader.',503);
  const mapped=normalizeGlAccounts(accounts,format);
  const zone=source.timeZone;
  const dayOf=ts=>accountingLocalDate(ts,zone);
  const inRange=ts=>{const d=dayOf(ts);return d>=range.from&&d<=range.to;};
  const days=new Map();
  const bucket=day=>{
    let entry=days.get(day);
    if(!entry){entry={day,saleCount:0,refundCount:0,debits:new Map(),credits:new Map(),cogsCents:0};days.set(day,entry);}
    return entry;
  };
  for await(const page of reader.scan('sales',{pageSize:100,pageBytes:2*1024*1024})){
    for(const sale of page){
      if(!inRange(sale.createdAt))continue;
      const b=bucket(dayOf(sale.createdAt));
      b.saleCount++;
      addEntry(b.debits,'cash',sale.payment.cashAppliedCents||0);
      addEntry(b.debits,'checks',sale.payment.checkAppliedCents||0);
      addEntry(b.debits,'cardClearing',sale.payment.cardAppliedCents||0);
      for(const line of sale.lines||[]){
        const discountTotal=(line.unitDiscountCents||0)*line.quantity;
        const grossTotal=accountingSum([line.subtotalCents,discountTotal]);
        addEntry(b.credits,categoryRevenueKey(line.category),grossTotal);
        if(discountTotal>0)addEntry(b.debits,'salesDiscounts',discountTotal);
        if(line.taxCents>0)addEntry(b.credits,'salesTaxPayable',line.taxCents);
      }
    }
  }
  for await(const page of reader.scan('refunds',{pageSize:100,pageBytes:2*1024*1024})){
    for(const refund of page){
      if(!inRange(refund.createdAt))continue;
      const b=bucket(dayOf(refund.createdAt));
      b.refundCount++;
      if(refund.subtotalCents>0)addEntry(b.debits,'salesRefunds',refund.subtotalCents);
      if(refund.taxCents>0)addEntry(b.debits,'salesTaxPayable',refund.taxCents);
      const tenderKey=refund.method==='cash'?'cash':refund.method==='check'?'checks':'cardClearing';
      addEntry(b.credits,tenderKey,refund.totalCents);
    }
  }
  if(includeCogs&&await reader.has('recordedCatalogCosts')){
    for await(const page of reader.scan('recordedCatalogCosts',{pageSize:100,pageBytes:2*1024*1024})){
      for(const record of page){
        if(record.kind!=='sale'||!inRange(record.recordedAt))continue;
        let dayCogs=0;
        for(const line of record.lines||[]){
          if(line.cost?.status==='known'&&Number.isSafeInteger(line.cost.totalCostCents)&&line.cost.totalCostCents>0){
            dayCogs=accountingSum([dayCogs,line.cost.totalCostCents]);
          }
        }
        if(dayCogs>0){
          const b=bucket(dayOf(record.recordedAt));
          b.cogsCents=accountingSum([b.cogsCents,dayCogs]);
          addEntry(b.debits,'cogs',dayCogs);
          addEntry(b.credits,'inventoryAsset',dayCogs);
        }
      }
    }
  }
  const ordered=[...days.values()].sort((a,b)=>a.day.localeCompare(b.day));
  const journals=[];
  let grandDebitCents=0,grandCreditCents=0;
  for(const b of ordered){
    const lines=[];
    for(const key of ACCOUNT_KEYS){
      const d=b.debits.get(key)||0,c=b.credits.get(key)||0;
      if(d>0)lines.push({accountKey:key,debitCents:d,creditCents:0});
      if(c>0)lines.push({accountKey:key,debitCents:0,creditCents:c});
    }
    if(!lines.length)continue;
    const totalDebitCents=accountingSum(lines.map(l=>l.debitCents));
    const totalCreditCents=accountingSum(lines.map(l=>l.creditCents));
    if(totalDebitCents!==totalCreditCents)accountingFail('ACCOUNTING_GL_UNBALANCED',`Daily journal for ${b.day} did not balance (${totalDebitCents} vs ${totalCreditCents}).`,409);
    grandDebitCents=accountingSum([grandDebitCents,totalDebitCents]);
    grandCreditCents=accountingSum([grandCreditCents,totalCreditCents]);
    journals.push({day:b.day,journalNo:`SS-${b.day.replaceAll('-','')}`,saleCount:b.saleCount,refundCount:b.refundCount,cogsCents:b.cogsCents,totalDebitCents,totalCreditCents,lines});
  }
  return renderGlExport({range,journals,totalDebitCents:grandDebitCents,totalCreditCents:grandCreditCents},{format,mapped,businessName:String(source.businessName||'ShipSimple')});
}

function renderGlExport({range,journals,totalDebitCents,totalCreditCents},{format,mapped,businessName}){

  let filename,mimeType,bytes;

  if(format==='qbo'){
    const columns=['JournalNo','JournalDate','AccountName','Debits','Credits','Description','Name'];
    const rows=[];
    for(const j of journals){
      const memo=`ShipSimple POS ${j.day} (${j.saleCount} sales, ${j.refundCount} refunds)`;
      for(const line of j.lines){
        rows.push([
          j.journalNo,
          usDate(j.day),
          mapped[line.accountKey],
          line.debitCents?accountingMoney(line.debitCents):'',
          line.creditCents?accountingMoney(line.creditCents):'',
          memo,
          businessName,
        ]);
      }
    }
    filename=`ShipSimple-quickbooks-online-${range.from}-to-${range.to}.csv`;
    mimeType='text/csv; charset=utf-8';
    bytes=accountingCsv(columns,rows);
  }else if(format==='xero'){
    const columns=['*Narration','*Date','Description','*AccountCode','*TaxRate','*Amount'];
    const rows=[];
    for(const j of journals){
      const narration=`ShipSimple Daily Summary ${j.day}`;
      const desc=`${businessName} POS (${j.saleCount} sales, ${j.refundCount} refunds)`;
      for(const line of j.lines){
        const signedCents=line.debitCents>0?line.debitCents:-line.creditCents;
        rows.push([
          narration,
          j.day,
          desc,
          mapped[line.accountKey],
          'Tax Exempt (0%)',
          accountingMoney(signedCents),
        ]);
      }
    }
    filename=`ShipSimple-xero-journal-${range.from}-to-${range.to}.csv`;
    mimeType='text/csv; charset=utf-8';
    bytes=accountingCsv(columns,rows);
  }else{
    const lines=[
      '!TRNS\tTRNSID\tTRNSTYPE\tDATE\tACCNT\tNAME\tAMOUNT\tDOCNUM\tMEMO',
      '!SPL\tSPLID\tTRNSTYPE\tDATE\tACCNT\tNAME\tAMOUNT\tDOCNUM\tMEMO',
      '!ENDTRNS',
    ];
    for(const j of journals){
      const dateStr=usDate(j.day);
      const memo=iifField(`ShipSimple POS ${j.day} (${j.saleCount} sales, ${j.refundCount} refunds)`);
      const name=iifField(businessName);
      const docNum=iifField(j.journalNo);
      j.lines.forEach((line,index)=>{
        const signedCents=line.debitCents>0?line.debitCents:-line.creditCents;
        const rowType=index===0?'TRNS':'SPL';
        lines.push([
          rowType,
          '',
          'GENERAL JOURNAL',
          dateStr,
          iifField(mapped[line.accountKey]),
          name,
          accountingMoney(signedCents),
          docNum,
          memo,
        ].join('\t'));
      });
      lines.push('ENDTRNS');
    }
    filename=`ShipSimple-quickbooks-desktop-${range.from}-to-${range.to}.iif`;
    mimeType='text/plain; charset=utf-8';
    bytes=Buffer.from(lines.join('\r\n')+'\r\n','utf8');
  }

  return {
    format,
    filename,
    mimeType,
    bytes,
    sha256:accountingHash(bytes),
    accounts:mapped,
    summary:{
      from:range.from,
      to:range.to,
      journalDays:journals.length,
      lineCount:journals.reduce((n,j)=>n+j.lines.length,0),
      totalDebitCents,
      totalCreditCents,
      balanced:totalDebitCents===totalCreditCents,
      cogsIncludedCents:accountingSum(journals.map(j=>j.cogsCents)),
    },
  };
}
