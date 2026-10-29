// ISOLATED QA ONLY. Memory records, invented products and a fake printer only.
import {writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createHash} from 'node:crypto';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {validateZpl} from '../lib/printer.mjs';
const base=await createShippingBrowserFixture({log:()=>{}}),register=await createRegisterStore({memory:true}),spools=[];
const items=[
 {id:randomUUID(),name:'Synthetic packing tape',category:'products',unitPriceCents:499,unitCostCents:123,barcode:'001234567890',trackStock:true,stockQuantity:8,reorderPoint:3,active:true},
 {id:randomUUID(),name:'Synthetic long barcode item',category:'products',unitPriceCents:299,barcode:'ABCDEFGHIJKLMNOPQRSTUVWX',trackStock:true,stockQuantity:5,reorderPoint:1,active:true},
 {id:randomUUID(),name:'Synthetic greeting card',category:'products',unitPriceCents:299,barcode:'SSCARD12',trackStock:false,stockQuantity:0,reorderPoint:0,active:true},
];
await register.saveCatalog({requestId:randomUUID(),expectedRevision:0,items});
await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]))});
const originalCatalogHash=createHash('sha256').update(JSON.stringify(register.catalog({manager:true}))).digest('hex');
const printer={...base.printer,async printZpl(request,options){options?.assertCurrent?.();validateZpl(request.dataBase64,{retailQuantity:options?.retailQuantity});options?.assertCurrent?.();base.counters.prints++;const value={status:'queued',windowsJobId:9000+base.counters.prints};spools.push({printerName:request.printerName,documentName:request.documentName,zpl:Buffer.from(request.dataBase64,'base64').toString('ascii'),expectedDpi:options?.expectedDpi,sourceKind:options?.operation?.sourceKind,retailQuantity:options?.retailQuantity,windowsJobId:value.windowsJobId});return value;}};
const api=createApi({store:base.store,security:base.security,registerStore:register,shipmentStore:base.shipmentStore,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer,fetchImpl:async()=>{throw Error('RETAIL LABEL QUANTITY QA BLOCKED EXTERNAL REQUEST');}});
const server=await createAppServer({store:base.store,security:base.security,apiHandler:async(req,res,url,context)=>{
 if(url.pathname==='/api/retail-label-quantity-qa'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true,catalog:register.catalog({manager:true}),originalCatalogHash,catalogHash:createHash('sha256').update(JSON.stringify(register.catalog({manager:true}))).digest('hex'),shipping:base.store.read().shipping,sales:register.read().sales,counters:base.counters,spools}));return true;}
 if(url.pathname==='/api/retail-label-quantity-qa/shutdown'&&req.method==='POST'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true}));setTimeout(()=>server.close(()=>process.exit(0)),30);return true;}
 return api(req,res,url,context);
}});
server.listen(0,'127.0.0.1',async()=>{await writeFile('output/retail-label-quantity-fixture.json',JSON.stringify({port:server.address().port,pid:process.pid,isolated:true}));console.log('ISOLATED retail label-quantity memory QA '+server.address().port+'; no installed store, carrier network or Windows printer.');});
