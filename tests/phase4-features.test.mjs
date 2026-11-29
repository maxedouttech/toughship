import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {groupBatchDropoffs,renderConsolidatedDropoffReceiptHtml} from '../dist/batch-dropoff-core.mjs';
import {renderPackingBenchSlipHtml} from '../dist/packing-slip-core.mjs';
import {buildArReminderNotice} from '../dist/ar-reminder-core.mjs';
import {cmraQuarterlyRosterCsv,summarizeCmraReadiness,buildMailboxIdReport} from '../lib/mailbox-id-report.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';

async function makeHttpRes(){
  let status=0,headers={},body='';
  return {
    writeHead(s,h={}){status=s;headers=h;},
    setHeader(k,v){headers[k]=v;},
    end(chunk=''){body+=String(chunk);},
    get status(){return status;},
    json(){return JSON.parse(body);},
  };
}

test('Batch drop-off groups mixed carriers, rejects duplicates/overflow, and renders escaped consolidated receipt',()=>{
  const groups=groupBatchDropoffs([
    {carrier:'fedex',trackingNumber:'794644790138'},
    {carrier:'ups',trackingNumber:'1Z999AA10123456784'},
    {carrier:'usps',trackingNumber:'9400111899223344556677'},
    {carrier:'ups',trackingNumber:'1Z999AA10123456791'},
  ]);
  assert.equal(groups.length,3);
  assert.equal(groups[0].carrier,'ups');
  assert.equal(groups[0].packageCount,2);
  assert.equal(groups[1].carrier,'fedex');
  assert.equal(groups[2].carrier,'usps');

  assert.throws(()=>groupBatchDropoffs([
    {carrier:'ups',trackingNumber:'1Z999AA10123456784'},
    {carrier:'ups',trackingNumber:'1z999aa10123456784'},
  ]),/Duplicate/);

  const html=renderConsolidatedDropoffReceiptHtml({
    businessName:'Acme <Pack> & Ship',
    customerName:'Jane <script>alert(1)</script>',
    staffName:'Jamie',
    records:groups,
    paper:'thermal',
  });
  assert.ok(html.includes('Acme &lt;Pack&gt; &amp; Ship'));
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('Total packages received: 4 (3 carrier groups)'));
  assert.ok(html.includes('1Z999AA10123456784'));
  assert.ok(html.includes('794644790138'));
});

test('Packing bench work slip renders dimensions, live DIM weight warnings, packing materials, and escapes HTML',()=>{
  const html=renderPackingBenchSlipHtml({
    businessName:'Maple & Main',
    recipient:{name:'<b>VIP</b>',city:'Austin',state:'TX',postalCode:'78701'},
    packages:[{weightLb:'12',weightOz:'0',length:'50',width:'24',height:'24'}],
    packingLines:[{quantity:1,name:'Heavy-duty Double Wall Box'},{quantity:2,name:'Bubble Roll'}],
  });
  assert.ok(html.includes('&lt;b&gt;VIP&lt;/b&gt;'));
  assert.ok(html.includes('50 × 24 × 24 in'));
  assert.ok(html.includes('DIM: 208 lb'));
  assert.ok(html.includes('Heavy-duty Double Wall Box'));
  assert.ok(html.includes('Oversize'));
});

test('Customer A/R overdue reminder selects correct tier, exact balance, and escapes HTML',()=>{
  const base={
    business:{businessName:'Maple & Main',origin:{contact:{phone:'555-0100',email:'bill@example.test'}}},
    today:'2026-06-15',
  };
  const upcoming=buildArReminderNotice({...base,invoice:{number:'INV-1',issuedDate:'2026-06-01',dueDate:'2026-06-25',totalCents:10000,paidCents:0,balanceCents:10000,customer:{name:'Acme'}}});
  assert.equal(upcoming.tier,'upcoming');
  assert.equal(upcoming.daysPastDue,0);

  const friendly=buildArReminderNotice({...base,invoice:{number:'INV-2',issuedDate:'2026-05-01',dueDate:'2026-06-01',totalCents:10000,paidCents:2500,balanceCents:7500,customer:{name:'Beta'}}});
  assert.equal(friendly.tier,'friendly_30');
  assert.equal(friendly.daysPastDue,14);
  assert.ok(friendly.body.includes('$75.00'));

  const second=buildArReminderNotice({...base,invoice:{number:'INV-3',issuedDate:'2026-04-01',dueDate:'2026-05-01',totalCents:5000,paidCents:0,balanceCents:5000,customer:{name:'Gamma'}}});
  assert.equal(second.tier,'second_60');
  assert.equal(second.daysPastDue,45);

  const final=buildArReminderNotice({...base,invoice:{number:'INV-4',issuedDate:'2026-01-01',dueDate:'2026-03-01',totalCents:9900,paidCents:0,balanceCents:9900,customer:{name:'<Delta>'}}});
  assert.equal(final.tier,'final_90');
  assert.ok(final.daysPastDue>60);
  assert.ok(final.html.includes('&lt;Delta&gt;'));
});

test('USPS CMRA quarterly roster CSV summarizes compliance readiness and neutralizes spreadsheet formulas',()=>{
  const b1=randomUUID(),b2=randomUUID(),l1=randomUUID(),l2=randomUUID();
  const mailServices={
    mailboxes:[{id:b1,number:'101',active:true},{id:b2,number:'102',active:true}],
    leases:[
      {
        id:l1,mailboxId:b1,status:'active',endDate:'2027-01-01',
        customer:{name:'Alice Ready',phone:'555-1111',email:'alice@example.test'},
        identity:{reviewConfirmed:true,form1583Reference:'1583-001',form1583Date:'2026-01-10',primaryExpiry:'2029-05-01',secondaryExpiry:'2028-05-01'},
      },
      {
        id:l2,mailboxId:b2,status:'active',endDate:'2027-01-01',
        customer:{name:'=CMD() Expired',phone:'555-2222',email:'bob@example.test'},
        identity:{reviewConfirmed:true,form1583Reference:'1583-002',form1583Date:'2026-01-10',primaryExpiry:'2025-01-01',secondaryNoExpiry:true},
      },
    ],
  };
  const report=buildMailboxIdReport({mailServices,business:{businessName:'CMRA Test'},filters:{asOf:'2026-06-15',filter:'all'}});
  const summary=summarizeCmraReadiness(report);
  assert.equal(summary.totalLeases,2);
  assert.equal(summary.readyLeases,1);
  assert.equal(summary.needsReviewLeases,1);
  assert.equal(summary.expiredIdLeases,1);

  const roster=cmraQuarterlyRosterCsv({mailServices,business:{businessName:'CMRA Test'},asOf:'2026-06-15'});
  assert.equal(roster.filename,'ShipSimple-CMRA-quarterly-roster-2026-06-15.csv');
  assert.ok(roster.csvText.includes('Form 1583 Reference'));
  assert.ok(roster.csvText.includes('1583-001'));
  assert.ok(roster.csvText.includes("'=CMD() Expired"));
  assert.ok(roster.csvText.includes('Action required: Expired ID'));
});

test('Persistent QuickBooks & Xero GL account mappings save, reload in options, and apply to GL exports',async()=>{
  const fixedNow=Date.parse('2026-06-15T18:00:00Z');
  const reg=await createRegisterStore({memory:true,now:()=>fixedNow});
  await reg.configure({
    requestId:randomUUID(),
    expectedRevision:0,
    taxRules:{products:{percent:'8.00',exempt:false},packing:{percent:'8.00',exempt:false},postage:{exempt:true},services:{exempt:true}},
    acceptChecks:true,
    receiptFooter:'Thanks',
  });
  let cart=await reg.createCart({requestId:randomUUID()});
  cart=await reg.addService(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,name:'Notary',amountCents:1500});
  await reg.pay(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,tenders:[{method:'cash',amountCents:1500}]});

  const store=createMemoryStore();
  const security=createSecurity({store,now:()=>fixedNow});
  const api=createApi({store,security,registerStore:reg,requireStaffIdentity:false,now:()=>fixedNow});
  const session=security.getSession({headers:{}},await makeHttpRes());
  await security.setupManager('123456');
  await security.unlock(session,'123456');

  const call=async(method,route,payload)=>{
    const res=await makeHttpRes();
    const url=new URL(route,'http://127.0.0.1:4173');
    const body=payload===undefined?undefined:JSON.stringify(payload);
    const req=body===undefined
      ?{method,url:route,headers:{host:'127.0.0.1:4173'}}
      :{method,url:route,headers:{'content-type':'application/json','x-csrf-token':session.csrfToken,origin:'http://127.0.0.1:4173',host:'127.0.0.1:4173'},async *[Symbol.asyncIterator](){yield Buffer.from(body,'utf8');}};
    await api(req,res,url,{session});
    return res;
  };

  try{
    const saved=await call('POST','/api/accounting-export/gl-accounts',{
      qbo:{cash:'1010 Register Cash Drawer',serviceSales:'4050 Counter Service Income'},
      xero:{cash:'1010',serviceSales:'4050'},
    });
    assert.equal(saved.status,200);
    assert.equal(saved.json().glAccounts.qbo.cash,'1010 Register Cash Drawer');
    assert.equal(saved.json().glAccounts.xero.serviceSales,'4050');

    const opts=await call('GET','/api/accounting-export/options');
    assert.equal(opts.status,200);
    assert.equal(opts.json().glAccounts.qbo.cash,'1010 Register Cash Drawer');
    assert.equal(opts.json().glAccounts.xero.serviceSales,'4050');

    const preview=await call('POST','/api/accounting-export/preview',{from:'2026-06-15',to:'2026-06-15',includeStaff:false});
    assert.equal(preview.status,200);
    const prevData=preview.json();

    // GL export with no explicit accounts argument uses saved custom mapping!
    const glRes=await call('POST','/api/accounting-export/gl-export',{
      previewId:prevData.previewId,
      captureFingerprint:prevData.captureFingerprint,
      reviewed:true,
      format:'qbo',
    });
    assert.equal(glRes.status,200);
    const csv=Buffer.from(glRes.json().base64,'base64').toString('utf8');
    assert.ok(csv.includes('1010 Register Cash Drawer'));
    assert.ok(csv.includes('4050 Counter Service Income'));
  }finally{
    await api.close();
  }
});
