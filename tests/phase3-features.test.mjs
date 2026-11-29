import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createRegisterStore} from '../lib/register-store.mjs';
import {buildAccountingGlExport,buildAccountingGlExportReader} from '../lib/accounting-gl-export.mjs';
import {createNotaryLogStore,verifyNotaryChain} from '../lib/notary-log.mjs';
import {createNotaryLogApi} from '../lib/notary-log-api.mjs';
import {buildRecordedMarginReport,recordedMarginCsv} from '../lib/margin-report.mjs';
import {buildArAging} from '../lib/customer-accounts.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';

const TAX_RULES={
  products:{percent:'8.25',exempt:false},
  packing:{percent:'8.25',exempt:false},
  postage:{exempt:true},
  services:{exempt:true},
};

function makeFakeCipher(){
  return {
    id:'test-cipher-v1',
    async encrypt(plain){return Buffer.from(plain,'utf8').toString('base64');},
    async decrypt(ct){return Buffer.from(ct,'base64').toString('utf8');},
  };
}

async function makeHttpRes(){
  let status=0,headers={},body='';
  return {
    writeHead(s,h={}){status=s;headers=h;},
    setHeader(k,v){headers[k]=v;},
    end(chunk=''){body+=String(chunk);},
    get status(){return status;},
    get headers(){return headers;},
    json(){return JSON.parse(body);},
    get text(){return body;},
  };
}

test('Multi-shipment cart combines multiple shipments when keepOtherShipments is true and preserves default replace',async()=>{
  const shipments=new Map();
  const quotes=new Map();
  function addPrepared(carrier,serviceName,totalCents){
    const shipmentId=randomUUID(),quoteId=randomUUID();
    const shipment={origin:{zip:'94107',country:'US'},destination:{zip:'10001',country:'US'},packages:[{weightLb:2,length:10,width:8,height:6}]};
    shipments.set(shipmentId,{id:shipmentId,quoteId,status:'prepared',customerTotalCents:totalCents,shipment,packingLines:[]});
    quotes.set(quoteId,{quote:{id:quoteId,carrier,serviceName,totalCents},totalCents,expiresAt:Date.now()+600000,packing:{lines:[],catalogRevision:0}});
    return {shipmentId,quoteId};
  }
  const s1=addPrepared('ups','UPS Ground',1500);
  const s2=addPrepared('fedex','FedEx 2Day',2400);
  const s3=addPrepared('usps','Priority Mail',1100);

  const reg=await createRegisterStore({
    memory:true,
    verifyQuote:async p=>quotes.get(p.quoteId),
    verifyShipment:async id=>shipments.get(id),
  });
  await reg.configure({requestId:randomUUID(),expectedRevision:0,taxRules:TAX_RULES,acceptChecks:true,receiptFooter:'Thanks'});

  // Default behavior (without keepOtherShipments) replaces existing shipment
  let cart=await reg.createCart({requestId:randomUUID()});
  cart=await reg.addShipping(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,quoteId:s1.quoteId,shipmentId:s1.shipmentId});
  cart=await reg.addShipping(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,quoteId:s2.quoteId,shipmentId:s2.shipmentId});
  assert.equal(cart.lines.filter(l=>l.shipping).length,1);
  assert.equal(cart.lines[0].shipping.shipmentId,s2.shipmentId);

  // Opt-in multi-shipment combines 3 shipments in 1 cart
  cart=await reg.addShipping(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,quoteId:s1.quoteId,shipmentId:s1.shipmentId,keepOtherShipments:true});
  cart=await reg.addShipping(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,quoteId:s3.quoteId,shipmentId:s3.shipmentId,keepOtherShipments:true});
  assert.equal(cart.lines.filter(l=>l.shipping).length,3);
  assert.equal(cart.totalCents,1500+2400+1100);

  // Removing 1 shipment leaves the other 2 intact
  cart=await reg.removeShipping(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,shipmentId:s3.shipmentId});
  assert.equal(cart.lines.filter(l=>l.shipping).length,2);
  assert.equal(cart.totalCents,1500+2400);

  // Add s3 back and pay once -> creates 3 independent fulfillments linked to the 1 sale
  cart=await reg.addShipping(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,quoteId:s3.quoteId,shipmentId:s3.shipmentId,keepOtherShipments:true});
  const receipt=await reg.pay(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,tenders:[{method:'cash',amountCents:5000}]});
  assert.equal(receipt.totalCents,5000);
  assert.equal(receipt.fulfillments.length,3);
  const fulfilledIds=new Set(receipt.fulfillments.map(f=>f.id));
  assert.deepEqual(fulfilledIds,new Set([s1.shipmentId,s2.shipmentId,s3.shipmentId]));
  for(const job of [shipments.get(s1.shipmentId),shipments.get(s2.shipmentId),shipments.get(s3.shipmentId)]){
    const status=reg.shippingPayment(job);
    assert.equal(status.paid,true);
    assert.equal(status.saleId,receipt.id);
  }
});

test('QuickBooks Online CSV, QuickBooks Desktop IIF, and Xero CSV exports balance to exact cents with COGS and formula safety',async()=>{
  const fixedNow=Date.parse('2026-06-15T18:30:00Z');
  const reg=await createRegisterStore({memory:true,now:()=>fixedNow});
  await reg.configure({requestId:randomUUID(),expectedRevision:0,taxRules:TAX_RULES,acceptChecks:true,receiptFooter:'Thanks'});
  const boxId=randomUUID();
  await reg.saveCatalog({
    requestId:randomUUID(),
    expectedRevision:0,
    items:[{id:boxId,name:'12x12 Box',category:'packing',unitPriceCents:500,unitCostCents:175,barcode:'BOX12',trackStock:true,stockQuantity:50,reorderPoint:5,active:true}],
  });

  // Sale 1: 2 boxes ($10.00 + 8.25% tax = $10.83) + 1 service ($20.00 exempt) = $30.83 cash
  let cart=await reg.createCart({requestId:randomUUID()});
  cart=await reg.addItem(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,itemId:boxId,quantity:2});
  cart=await reg.addService(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,name:'Notary Service',amountCents:2000});
  const sale=await reg.pay(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,tenders:[{method:'cash',amountCents:4000}]});

  // Refund 1 box (restocked)
  const boxLine=sale.lines.find(l=>l.itemId===boxId);
  await reg.refund(sale.id,{requestId:randomUUID(),method:'cash',reason:'Customer changed mind',restock:true,lines:[{lineId:boxLine.id,quantity:1}]});

  const source={businessName:'=SUM(1+1) Pack & Ship',timeZone:'America/Los_Angeles',registerState:reg.read()};
  const range={from:'2026-06-15',to:'2026-06-15',includeStaff:false};

  const qbo=buildAccountingGlExport(source,range,{format:'qbo',includeCogs:true});
  assert.equal(qbo.summary.balanced,true);
  assert.equal(qbo.summary.journalDays,1);
  assert.equal(qbo.summary.cogsIncludedCents,350); // 2 * 175
  assert.equal(qbo.summary.totalDebitCents,qbo.summary.totalCreditCents);
  const qboText=qbo.bytes.toString('utf8');
  assert.ok(qboText.includes('JournalNo'));
  assert.ok(qboText.includes("'=SUM(1+1) Pack & Ship")); // Formula injection neutralized!

  const iif=buildAccountingGlExport(source,range,{format:'iif',includeCogs:true});
  assert.equal(iif.summary.balanced,true);
  const iifText=iif.bytes.toString('utf8');
  assert.ok(iifText.startsWith('!TRNS\t'));
  assert.ok(iifText.includes('ENDTRNS'));
  assert.ok(iifText.includes("'=SUM(1+1) Pack & Ship"));

  const xero=buildAccountingGlExport(source,range,{format:'xero',includeCogs:true});
  assert.equal(xero.summary.balanced,true);
  const xeroText=xero.bytes.toString('utf8');
  assert.ok(xeroText.includes('*Narration'));
  assert.ok(xeroText.includes('2026-06-15'));

  // Verify reader-based parity matches raw snapshot output identically!
  const reader=await reg.financialSnapshot({permission:'owner'});
  const qboFromReader=await buildAccountingGlExportReader({businessName:source.businessName,timeZone:source.timeZone,registerReader:reader},range,{format:'qbo',includeCogs:true});
  assert.deepEqual(qboFromReader.summary,qbo.summary);
  assert.equal(qboFromReader.sha256,qbo.sha256);
});

test('Encrypted Electronic Notary Logbook persists chained entries, rejects full IDs, detects tampering, and exports CSV',async()=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'ss-notary-'));
  try{
    const cipher=makeFakeCipher();
    let tick=Date.parse('2026-06-15T17:00:00Z');
    const log=await createNotaryLogStore({directory:dir,cipher,restrictPermissions:false,now:()=>tick});

    const req1=randomUUID();
    const e1=await log.addEntry({
      requestId:req1,
      actType:'acknowledgment',
      documentTitle:'Durable Power of Attorney',
      documentDate:'2026-06-15',
      signerName:'Jane Q. Citizen',
      signerAddress:'100 Main St, San Francisco, CA',
      idMethod:'government_id',
      idType:"CA Driver's License",
      idLast4:'9a4b',
      idExpiry:'2029-08-01',
      thumbprintTaken:true,
      actsCount:2,
      feeCents:3000,
      notaryName:'Alex Notary',
      commissionNumber:'2400123',
      note:'=HYPERLINK("http://evil") verified',
    },{actor:{name:'Alex'},stationId:randomUUID(),stationName:'Counter 1'});

    assert.equal(e1.entryNumber,1);
    assert.equal(e1.idLast4,'9A4B');
    assert.equal(e1.previousHash,'');
    assert.match(e1.hash,/^[a-f0-9]{64}$/);

    // Idempotent retry returns exact entry without duplicating
    const e1Retry=await log.addEntry({
      requestId:req1,
      actType:'acknowledgment',
      documentTitle:'Durable Power of Attorney',
      documentDate:'2026-06-15',
      signerName:'Jane Q. Citizen',
      signerAddress:'100 Main St, San Francisco, CA',
      idMethod:'government_id',
      idType:"CA Driver's License",
      idLast4:'9a4b',
      idExpiry:'2029-08-01',
      thumbprintTaken:true,
      actsCount:2,
      feeCents:3000,
      notaryName:'Alex Notary',
      commissionNumber:'2400123',
      note:'=HYPERLINK("http://evil") verified',
    });
    assert.equal(e1Retry.id,e1.id);

    // Rejects full ID number (> 4 chars)
    await assert.rejects(()=>log.addEntry({
      actType:'jurat',
      documentTitle:'Affidavit',
      signerName:'Bob',
      idMethod:'government_id',
      idType:'Driver License',
      idLast4:'D1234567',
      actsCount:1,
      feeCents:1500,
      notaryName:'Alex Notary',
    }),{code:'NOTARY_INVALID_INPUT'});

    tick+=60000;
    const e2=await log.addEntry({
      actType:'jurat',
      documentTitle:'Sworn Affidavit',
      signerName:'Robert Smith',
      idMethod:'personal_knowledge',
      actsCount:1,
      feeCents:1500,
      notaryName:'Alex Notary',
    });
    assert.equal(e2.entryNumber,2);
    assert.equal(e2.previousHash,e1.hash);
    assert.equal(log.verifyChain(),true);

    // Reload from disk verifies encryption envelope & chain
    const reloaded=await createNotaryLogStore({directory:dir,cipher,restrictPermissions:false,now:()=>tick});
    const listed=reloaded.list({query:'Jane'});
    assert.equal(listed.total,1);
    assert.equal(listed.summary.totalActs,2);
    assert.equal(listed.summary.totalFeeCents,3000);
    assert.equal(listed.summary.chainValid,true);

    // Formula-safe CSV export
    const csv=reloaded.exportCsv({});
    assert.equal(csv.rowCount,2);
    assert.ok(csv.csvText.includes("'=HYPERLINK"));

    // Tamper detection on chain
    const tampered=reloaded.snapshot().entries;
    tampered[0].feeCents=9999;
    assert.equal(verifyNotaryChain(tampered),false);

    // Tampered disk file fails closed on startup
    const filePath=path.join(dir,'state.protected.json');
    const envelope=JSON.parse(await readFile(filePath,'utf8'));
    const decoded=JSON.parse(await cipher.decrypt(envelope.ciphertext));
    decoded.entries[0].signerName='Tampered Name';
    envelope.ciphertext=await cipher.encrypt(JSON.stringify(decoded));
    await writeFile(filePath,JSON.stringify(envelope),'utf8');
    await assert.rejects(()=>createNotaryLogStore({directory:dir,cipher,restrictPermissions:false}),{code:'NOTARY_STORAGE_UNAVAILABLE'});
  }finally{
    await rm(dir,{recursive:true,force:true});
  }
});

test('Owner Recorded-Cost Gross Margin report calculates exact COGS, separates unknown costs, and respects restock vs damaged refunds',async()=>{
  const fixedNow=Date.parse('2026-06-15T19:00:00Z');
  const reg=await createRegisterStore({memory:true,now:()=>fixedNow});
  await reg.configure({requestId:randomUUID(),expectedRevision:0,taxRules:TAX_RULES,acceptChecks:true,receiptFooter:'Thanks'});
  const knownItemId=randomUUID(),noCostItemId=randomUUID();
  await reg.saveCatalog({
    requestId:randomUUID(),
    expectedRevision:0,
    items:[
      {id:knownItemId,name:'Bubble Roll',category:'packing',unitPriceCents:1000,unitCostCents:400,barcode:'BUB1',trackStock:true,stockQuantity:40,reorderPoint:5,active:true},
      {id:noCostItemId,name:'Mystery Novelty Box',category:'products',unitPriceCents:1200,barcode:'MYS1',trackStock:true,stockQuantity:20,reorderPoint:2,active:true},
    ],
  });

  // Sale: 3 Bubble Rolls ($30 rev, $12 COGS) + 1 Mystery Box ($12 rev, unknown cost) + $15 Service (unknown cost)
  let cart=await reg.createCart({requestId:randomUUID()});
  cart=await reg.addItem(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,itemId:knownItemId,quantity:3});
  cart=await reg.addItem(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,itemId:noCostItemId,quantity:1});
  cart=await reg.addService(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,name:'Faxing',amountCents:1500});
  const sale=await reg.pay(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,tenders:[{method:'cash',amountCents:10000}]});

  // Later catalog cost change to $9.00 MUST NOT retroactively change recorded COGS!
  const cat=reg.catalog({manager:true});
  await reg.saveCatalog({
    requestId:randomUUID(),
    expectedRevision:cat.revision,
    items:cat.items.map(i=>i.id===knownItemId?{...i,unitCostCents:900}:i),
  });

  // Refund 1 Bubble Roll RESTOCKED (reverses $10 rev and $4 COGS) and 1 Bubble Roll DAMAGED/NOT restocked (reverses $10 rev, keeps $4 COGS!)
  const bubLine=sale.lines.find(l=>l.itemId===knownItemId);
  await reg.refund(sale.id,{requestId:randomUUID(),method:'cash',reason:'Unused',restock:true,lines:[{lineId:bubLine.id,quantity:1}]});
  await reg.refund(sale.id,{requestId:randomUUID(),method:'cash',reason:'Crushed',restock:false,lines:[{lineId:bubLine.id,quantity:1}]});

  const report=buildRecordedMarginReport(reg.read(),{from:'2026-06-15',to:'2026-06-15',timeZone:'America/Los_Angeles',now:fixedNow});
  assert.equal(report.costBasis,'recorded_catalog_cost_only');
  // Known-cost revenue: $30 - $10 - $10 = $10 (1000c)
  // Known COGS: $12 - $4 (restocked) - $0 (damaged) = $8 (800c)
  // Known gross profit: $10 - $8 = $2 (200c) -> 20.00% (2000 bps)
  assert.equal(report.summary.knownCostRevenueCents,1000);
  assert.equal(report.summary.knownCogsCents,800);
  assert.equal(report.summary.knownGrossProfitCents,200);
  assert.equal(report.summary.knownMarginBasisPoints,2000);
  // Unknown-cost revenue: $12 (Mystery Box) + $15 (Faxing) = $27 (2700c)
  assert.equal(report.summary.unknownCostRevenueCents,2700);
  assert.equal(report.summary.netRevenueCents,3700);

  const csv=recordedMarginCsv(report);
  assert.ok(csv.csv.includes('Bubble Roll'));
  assert.ok(csv.csv.includes('20.00%'));

  // Verify HTTP endpoint enforces owner-only access (rejects non-owner)
  const store=createMemoryStore();
  const security=createSecurity({store,now:()=>fixedNow});
  const api=createApi({store,security,registerStore:reg,requireStaffIdentity:false,now:()=>fixedNow});
  const initRes=await makeHttpRes();
  const session=security.getSession({headers:{}},initRes);

  const callApi=async(method,pathWithQuery,bodyStr)=>{
    const res=await makeHttpRes();
    const url=new URL(pathWithQuery,'http://127.0.0.1:4173');
    const req=bodyStr===undefined
      ?{method,url:pathWithQuery,headers:{host:'127.0.0.1:4173'}}
      :{
        method,
        url:pathWithQuery,
        headers:{'content-type':'application/json','x-csrf-token':session.csrfToken,origin:'http://127.0.0.1:4173',host:'127.0.0.1:4173'},
        async *[Symbol.asyncIterator](){yield Buffer.from(bodyStr,'utf8');},
      };
    await api(req,res,url,{session});
    return res;
  };

  try{
    const resDenied=await callApi('GET','/api/reports/margin?from=2026-06-15&to=2026-06-15');
    assert.equal(resDenied.status,401);

    await security.setupManager('123456');
    await security.unlock(session,'123456');
    const resOk=await callApi('GET','/api/reports/margin?from=2026-06-15&to=2026-06-15');
    assert.equal(resOk.status,200);
    assert.equal(resOk.json().summary.knownGrossProfitCents,200);

    // Also test /api/notary-log HTTP endpoints through createApi
    const postBody=JSON.stringify({
      requestId:randomUUID(),
      actType:'acknowledgment',
      documentTitle:'Grant Deed',
      signerName:'Pat Customer',
      idMethod:'government_id',
      idType:'Passport',
      idLast4:'4321',
      actsCount:1,
      feeCents:1500,
      notaryName:'Store Owner',
    });
    const resNotaryCreate=await callApi('POST','/api/notary-log/entries',postBody);
    assert.equal(resNotaryCreate.status,200);
    assert.equal(resNotaryCreate.json().entry.entryNumber,1);

    const resNotaryList=await callApi('GET','/api/notary-log?query=Grant');
    assert.equal(resNotaryList.status,200);
    assert.equal(resNotaryList.json().total,1);

    const resNotaryExport=await callApi('GET','/api/notary-log/export');
    assert.equal(resNotaryExport.status,200);
    assert.ok(resNotaryExport.json().csvText.includes('Grant Deed'));
  }finally{
    await api.close();
  }
});

test('Customer A/R Aging allocates Current, 1-30, 31-60, 61-90, and 90+ day buckets accurately',()=>{
  const today='2026-06-15';
  const invoices=[
    {id:'1',status:'issued',customerId:'c1',customer:{name:'Acme Corp',company:'Acme'},dueDate:'2026-06-25',balanceCents:10000}, // Current (future due)
    {id:'2',status:'issued',customerId:'c1',customer:{name:'Acme Corp',company:'Acme'},dueDate:'',balanceCents:2500},           // Current (no due date)
    {id:'3',status:'issued',customerId:'c1',customer:{name:'Acme Corp',company:'Acme'},dueDate:'2026-06-01',balanceCents:5000}, // 14 days -> 1-30
    {id:'4',status:'issued',customerId:'c2',customer:{name:'Beta LLC',company:'Beta'},dueDate:'2026-05-01',balanceCents:8000},  // 45 days -> 31-60
    {id:'5',status:'issued',customerId:'c2',customer:{name:'Beta LLC',company:'Beta'},dueDate:'2026-04-01',balanceCents:6000},  // 75 days -> 61-90
    {id:'6',status:'issued',customerId:'c3',customer:{name:'Gamma Co',company:'Gamma'},dueDate:'2026-01-15',balanceCents:9000}, // 151 days -> 90+
    {id:'7',status:'issued',customerId:'c3',customer:{name:'Gamma Co',company:'Gamma'},dueDate:'2026-01-01',balanceCents:0},    // Paid -> excluded
    {id:'8',status:'void',customerId:'c3',customer:{name:'Gamma Co',company:'Gamma'},dueDate:'2026-01-01',balanceCents:4000},   // Void -> excluded
  ];

  const aging=buildArAging(invoices,today);
  assert.equal(aging.asOf,today);
  assert.equal(aging.openInvoiceCount,6);
  assert.equal(aging.overdueCount,4);
  assert.equal(aging.currentCents,12500);
  assert.equal(aging.days1To30Cents,5000);
  assert.equal(aging.days31To60Cents,8000);
  assert.equal(aging.days61To90Cents,6000);
  assert.equal(aging.days90PlusCents,9000);
  assert.equal(aging.totalOpenCents,40500);
  assert.equal(aging.byCustomer.length,3);
  assert.equal(aging.byCustomer[0].customerId,'c1');
  assert.equal(aging.byCustomer[0].totalOpenCents,17500);
});
