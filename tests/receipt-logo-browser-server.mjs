// ISOLATED QA ONLY: invented receipts, memory stores and fake devices.
import {writeFile} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';

const base=await createShippingBrowserFixture({log:()=>{}});
const register=await createRegisterStore({memory:true,business:()=>base.store.read().settings});
await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}])),receiptFooter:'SYNTHETIC RECEIPT QA ONLY'});
const cart=await register.createCart({requestId:randomUUID()});
const priced=await register.addService(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,name:'Synthetic packing service',amountCents:500});
const sale=await register.pay(cart.id,{requestId:randomUUID(),expectedRevision:priced.revision,tenderType:'cash',tenderedCents:1000});
const shipment=await base.shipmentStore.create({id:randomUUID(),quoteId:'SYNTHETIC-RECEIPT-LOGO-QA',createdAt:Date.now(),carrier:'ups',serviceName:'Synthetic UPS service',source:'website',status:'external_completed',externalCompletionConfirmed:true,customerTotalCents:1200,shippingCustomerTotalCents:1200,packingTotalCents:0,packingLines:[],trackingNumber:'SYNTHETIC-ONLY-123',payment:{confirmed:false},shipment:{destinationStreet:'42 Example Street',destination:'10001',country:'US'},labels:[]});
const originalSaleHash=createHash('sha256').update(JSON.stringify(register.sale(sale.id))).digest('hex');
let externalRequests=0,brandingSaves=0;
const fetchImpl=async()=>{externalRequests++;throw Error('RECEIPT LOGO QA BLOCKED ALL EXTERNAL REQUESTS');};
const api=createApi({store:base.store,security:base.security,registerStore:register,shipmentStore:base.shipmentStore,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer:base.printer,fetchImpl});
const server=await createAppServer({store:base.store,security:base.security,apiHandler:async(req,res,url,context)=>{
  if(url.pathname==='/api/receipt-logo-qa'){
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
    res.end(JSON.stringify({isolated:true,saleId:sale.id,shipmentId:shipment.id,originalSaleHash,saleHash:createHash('sha256').update(JSON.stringify(register.sale(sale.id))).digest('hex'),saleCount:Object.keys(register.read().sales).length,branding:base.store.read().receiptBranding??null,counters:base.counters,externalRequests,brandingSaves}));return true;
  }
  if(url.pathname==='/api/receipt-logo-qa/shutdown'&&req.method==='POST'){
    res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true}));setTimeout(()=>server.close(()=>process.exit(0)),30);return true;
  }
  if(url.pathname==='/api/receipt-branding'&&req.method==='POST')brandingSaves++;
  return api(req,res,url,context);
},fetchImpl});
server.listen(0,'127.0.0.1',async()=>{
  const value={port:server.address().port,pid:process.pid,isolated:true};
  await writeFile('output/receipt-logo-fixture.json',JSON.stringify(value));
  console.log('ISOLATED receipt logo memory QA '+value.port+'; no installed store, carrier network or physical printer.');
});
