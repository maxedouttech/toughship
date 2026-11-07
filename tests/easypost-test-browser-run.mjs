import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createQaRunner} from '../scripts/qa/runner.mjs';
import {createApi} from '../lib/api.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createMemoryReportStore} from '../lib/reports.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createAppServer} from '../server.mjs';
import {readyPrinter,settings,shipping,testKey} from './easypost-fixture.mjs';
import {fixturePaymentLedger} from './register-test-ledger.mjs';
import {pngImage} from './ups300-fixture.mjs';

const qa=await createQaRunner(import.meta.url),session='easypost-test-flow';
const checkedSources=['dist/index.html','dist/connected.mjs','dist/easypost-test-ui.mjs','lib/api.mjs','lib/easypost.mjs','lib/easypost-test-label.mjs'];
const sourceHashes=async()=>Object.fromEntries(await Promise.all(checkedSources.map(async file=>[file,createHash('sha256').update(await readFile(file)).digest('hex')])));
const startupSources=await sourceHashes();
const printer={...readyPrinter,dpi:300,driverName:'ZDesigner ZD421-300dpi ZPL'};
const store=createMemoryStore({settings,shipping:{...shipping,dpi:300}}),security=createSecurity({store});
await security.setupManager('824691');
const originalStore=store.read();
const shipmentStore=createMemoryShipmentStore(),reportStore=createMemoryReportStore();
const staffStore=await createStaffStore({memory:true}),staff=createStaffService(staffStore);
const fixtureOwner={managerUnlocked:true};
await staff.savePerson(fixtureOwner,{requestId:crypto.randomUUID(),name:'Sample Shipping Owner',pin:'246810',role:'supervisor',active:true});
await staff.configure(fixtureOwner,{requestId:crypto.randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:0});
const shipmentId='shp_isolatedtest00000001',rateId='rate_isolatedtest00000001';
const labelUrl='https://easypost-files.s3.us-west-2.amazonaws.com/files/postage_label/20260501/isolatedtestlabel.png';
const rate={id:rateId,mode:'test',shipment_id:shipmentId,carrier:'USPS',service:'GroundAdvantage',rate:'6.65',currency:'USD'};
const sample={id:shipmentId,mode:'test',rates:[rate],postage_label:null};
const png=pngImage({dpi:203,inches:6});
const calls=[],prints=[];
const assertTestKey=init=>assert.equal(new Headers(init.headers).get('Authorization'),'Basic '+Buffer.from(testKey+':').toString('base64'));
const provider=async(input,init={})=>{
 const url=new URL(input),method=init.method||'GET';
 calls.push(method+' '+url.pathname);
 if(url.href===labelUrl){
  assert.equal(method,'GET');
  assert.equal(new Headers(init.headers).has('Authorization'),false);
  return new Response(png,{headers:{'Content-Type':'image/png'}});
 }
 assert.equal(url.origin,'https://api.easypost.com');
 assertTestKey(init);
 if(url.pathname==='/v2/shipments'&&method==='POST'){
  const {shipment}=JSON.parse(init.body);
  assert.equal(shipment.parcel.weight,16);
  assert.equal(shipment.options.label_format,'PNG');
  assert.equal(shipment.options.label_size,'4x6');
  assert.equal(Object.hasOwn(shipment,'carrier_accounts'),false);
  return Response.json(sample);
 }
 assert.equal(url.pathname,'/v2/shipments/'+shipmentId+'/buy');
 assert.equal(method,'POST');
 assert.deepEqual(JSON.parse(init.body),{rate:{id:rateId}});
 return Response.json({...sample,selected_rate:rate,tracking_code:'TEST-SHIPMENT-0001',postage_label:{id:'pl_isolatedtest000000001',label_file_type:'image/png',label_resolution:203,label_size:'4x6',label_url:labelUrl}});
};
const api=createApi({store,security,shipmentStore,reportStore,staffStore,requireStaffIdentity:true,paymentLedger:fixturePaymentLedger,fetchImpl:provider,printer:{
 listPrinters:async()=>[printer],
 printZpl:async({printerName,dataBase64},options)=>{
  options.assertCurrent();
  prints.push({name:printerName,zpl:Buffer.from(dataBase64,'base64').toString('ascii'),options});
  return {status:'queued',windowsJobId:123};
 }
}});
const server=await createAppServer({store,security,apiHandler:async(req,res,url,context)=>{
 if(url.pathname==='/api/store-network/connection'&&req.method==='GET'){
  res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({mode:'standalone',connected:true,shared:false}));return true;
 }
 return api(req,res,url,context);
}});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const origin='http://127.0.0.1:'+server.address().port;
const cli=args=>qa.exec(session,args,{timeout:90000,maxBuffer:1024*1024});
const summary={toolchain:qa.evidence,memoryOnly:true,realStoreTouched:false,fixture:{port:server.address().port},stats:{startupSources},cleanup:{ownedResourcesOnly:true}};
let opened=false;
try{
 await cli(['open',origin,'--browser','chrome']);
 opened=true;
 const result=await cli(['run-code','--filename','tests/easypost-test-browser-flow.mjs']);
 assert.doesNotMatch(result.stdout,/### Error/);
 const output=JSON.parse(result.stdout.match(/### Result\s*\r?\n([^\r\n]+)/)[1]);
 assert.equal(output.passed,true,output.error);
 assert.deepEqual(calls,['POST /v2/shipments','POST /v2/shipments/'+shipmentId+'/buy','GET '+new URL(labelUrl).pathname]);
 assert.equal(prints.length,1);
 assert.equal(prints[0].name,printer.name);
 assert.match(prints[0].zpl,/\^PW1200/);
 assert.match(prints[0].zpl,/\^LL1800/);
 assert.match(prints[0].zpl,/TEST ONLY/);
 assert.equal(prints[0].options.operation.sourceKind,'test');
 assert.deepEqual(store.read(),originalStore);
 assert.equal((await shipmentStore.listAll()).length,0);
 const controlledChecks=['EasyPost test rates and a single test label are requested without a carrier-account call','One watermarked 1200 × 1800 dot test label is sent to the controlled Windows queue','The sample leaves store settings and shipment history unchanged'];
 const checks=[...output.checks,...controlledChecks];
 summary.browser={passed:checks.length,failed:0,checks,controlledChecks};
 summary.businessPreserved=true;
}finally{
 try{
  if(opened){await cli(['close']);summary.browserClosed=true;}
 }finally{
  server.closeAllConnections();
  await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  await server.closeResources();
  summary.cleanup.portClosed=await fetch(origin,{signal:AbortSignal.timeout(1500)}).then(()=>false,error=>error.cause?.code==='ECONNREFUSED');
  assert.equal(summary.cleanup.portClosed,true);
  summary.cleanup.exitCode=0;
  summary.stats.currentSources=await sourceHashes();
  assert.deepEqual(summary.stats.currentSources,startupSources);
  summary.sourceStable=true;
  await mkdir('output/playwright',{recursive:true});
  await writeFile('output/playwright/easypost-test-browser-summary.json',JSON.stringify(summary,null,2));
 }
}
console.log(JSON.stringify({passed:summary.browser.passed,fixtureProviderCalls:calls.length,simulatedWindowsPrints:prints.length,storeUnchanged:true}));
