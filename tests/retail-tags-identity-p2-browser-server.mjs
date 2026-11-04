// Protected disposable full-app fixture. Every Windows/printer outcome is fake.
import {randomUUID,randomBytes,createHash,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import {createDisposableBrowserEvidence,confirmDisposableBrowserEvidence} from '../scripts/release/browser-isolation.mjs';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createStore} from '../lib/store.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createRetailTagBatchStore} from '../lib/retail-tag-batches-store.mjs';
import {createStationPrintStore} from '../lib/station-print-store.mjs';
import {createStationPrinter} from '../lib/station-print.mjs';
import {printerFingerprint} from '../lib/station-print-core.mjs';
import {validateZpl} from '../lib/printer.mjs';

const root=await mkdtemp(path.join(os.tmpdir(),'shipsimple-retail-tags-e20-')),isolation=await createDisposableBrowserEvidence(root),directory=path.join(root,'SYNTHETIC Data'),key=randomBytes(32);
const cipher={id:'synthetic-retail-tags-e20',async encrypt(text){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(text),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(text){const b=Buffer.from(text,'base64'),d=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));d.setAuthTag(b.subarray(-16));return Buffer.concat([d.update(b.subarray(12,-16)),d.final()]).toString();}};
const base=await createShippingBrowserFixture({log:()=>{}}),store=await createStore({directory,cipher,restrictPermissions:false});await store.update(()=>base.store.read());
const staffStore=await createStaffStore({directory:path.join(directory,'staff'),cipher,restrictPermissions:false}),staff=createStaffService(staffStore),people=[];
for(const[name,pin]of [['SYNTHETIC Alex','246810'],['SYNTHETIC Casey','369852']])people.push({...await staff.savePerson({managerUnlocked:true},{requestId:randomUUID(),name,pin,role:'supervisor',active:true}),pin});
await staff.configure({managerUnlocked:true},{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:0});
const register=await createRegisterStore({directory:path.join(directory,'register'),cipher,restrictPermissions:false});
const items=[2,3,1].map((copies,i)=>({id:randomUUID(),name:'SYNTHETIC Item '+(i+1),category:'products',unitPriceCents:199+i*100,unitCostCents:71+i,barcode:'00002'+i,trackStock:true,stockQuantity:10+i,reorderPoint:0,active:true,copies}));
await register.saveCatalog({requestId:randomUUID(),expectedRevision:0,items:items.map(({copies,...item})=>item)});
await register.saveIdentifiers({requestId:randomUUID(),expectedIdentifierFingerprint:register.identifierSummary().fingerprint,confirmed:true,operations:[{kind:'add',aliasId:randomUUID(),itemId:items[0].id,code:'CASE-E20',unitsPerScan:12,aliasKind:'case'}]});
let preserved=await register.createCart({requestId:randomUUID()});preserved=await register.addService(preserved.id,{requestId:randomUUID(),expectedRevision:preserved.revision,name:'SYNTHETIC preserved sale',amountCents:725});
const originalCart=JSON.stringify(register.read().carts[preserved.id]),originalStock=register.catalog().items.map(row=>row.stockQuantity),originalCosts=register.catalog({manager:true}).items.map(row=>row.unitCostCents),business=()=>{const{ownerSecurity,...data}=store.read();return JSON.stringify(data);};
const info={name:'SYNTHETIC E20 Zebra',driverName:'ZDesigner ZD421-203dpi ZPL',portName:'USB-SYNTHETIC-NOT-A-REAL-PORT',dpi:203,isZebra:true,model:'ZD421'},fingerprint=printerFingerprint(info);
await store.update(data=>{data.shipping={...data.shipping,printerName:info.name,dpi:203,widthInches:4,heightInches:6,verifiedAt:'2099-01-01',printerFingerprint:fingerprint,test:{id:randomUUID(),windowsJobId:1,printerFingerprint:fingerprint}};});
const originalBusiness=business(),queue=await createStationPrintStore({directory:path.join(root,'SYNTHETIC Printer Queue'),cipher,restrictPermissions:false}),tagStore=await createRetailTagBatchStore({directory:path.join(directory,'retail-tag-batches'),cipher,restrictPermissions:false});
let external=0,loseNext=false,holdNext=false,releaseNative,nativeWaiting=false;const spools=[];
const printer=createStationPrinter({store,queueStore:queue,nativePrinter:{listPrinters:async()=>[info],async printZpl(request,options){
 options.assertCurrent();validateZpl(request.dataBase64,{retailQuantity:options.retailQuantity});spools.push({printerName:request.printerName,documentName:request.documentName,zpl:Buffer.from(request.dataBase64,'base64').toString('ascii'),quantity:options.retailQuantity,operation:options.operation});
 if(holdNext){holdNext=false;nativeWaiting=true;await new Promise(resolve=>releaseNative=resolve);nativeWaiting=false;}
 if(loseNext){loseNext=false;throw Object.assign(Error('SYNTHETIC unknown native spool reply'),{code:'SYNTHETIC_SPOOL_UNKNOWN',needsManualCheck:true});}
 return {status:'queued',windowsJobId:9000+spools.length};
}}});await printer.ready;
const security=createSecurity({store}),api=createApi({store,security,storageCipher:cipher,registerStore:register,staffStore,retailTagBatchStore:tagStore,shipmentStore:base.shipmentStore,requireStaffIdentity:true,restrictPermissions:false,coordinatedBackground:true,printer,adapters:base.adapters,shippingAdapters:base.shippingAdapters,fetchImpl:async()=>{external++;throw Error('Outside services are disabled');}});
const files=['lib/retail-tag-batches.mjs','lib/retail-tag-batches-store.mjs','lib/retail-tag-batches-api.mjs','lib/retail-tag-batches-access.mjs','lib/station-print.mjs','lib/station-print-store.mjs','lib/api.mjs','lib/backups.mjs','lib/staff-permissions.mjs','lib/business-route-effects.mjs','dist/retail-tag-batches-ui.mjs','dist/private-view-scope.mjs','dist/retail-tag-batches-ui.css','dist/retail-inventory-ui.mjs','dist/counter.mjs','scripts/release/browser-isolation.mjs'];
const testFiles=['tests/retail-tags-identity-p2-browser-server.mjs','tests/retail-tags-identity-p2-browser-flow.mjs','tests/retail-tags-identity-p2-run.mjs'];
const hashes=async names=>Object.fromEntries(await Promise.all(names.map(async file=>[file,createHash('sha256').update(await readFile(file)).digest('hex')]))),startupSources=await hashes(files),startupTests=await hashes(testFiles),nodes=[];
const json=(res,value)=>{res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(value));};
for(let i=0;i<2;i++){
 const station={stationId:'00000000-0000-4000-8000-00000000000'+(i+1),stationName:'SYNTHETIC Register '+(i+1)},server=await createAppServer({store,security,releaseOptions:{enforceBrowser:true},storeNetworkRuntime:{localContext:()=>station,handleLocal:async()=>false,forwardIfClient:async()=>false},apiHandler:async(req,res,url,context)=>{
  if(url.pathname==='/api/e20/status'){await confirmDisposableBrowserEvidence(isolation);let encrypted=true;try{const raw=await readFile(path.join(directory,'retail-tag-batches','state.protected.json'),'utf8');encrypted=!raw.includes('SYNTHETIC Item')&&!raw.includes('unitPriceCents')&&!raw.includes('queueBinding');}catch(error){if(error.code!=='ENOENT')throw error;}json(res,{isolation,protectedFixtureOnly:true,realStoreTouched:false,memoryOnly:false,actualPairedTransport:false,fakeNativeOnly:true,physicalPrintersUsed:false,tags:tagStore.read(),queue:queue.read(),spools,nativeWaiting,external,counters:base.counters,register:register.read(),privateEncrypted:encrypted,unrelatedPreserved:business()===originalBusiness&&JSON.stringify(register.read().carts[preserved.id])===originalCart&&JSON.stringify(register.catalog().items.map(row=>row.stockQuantity))===JSON.stringify(originalStock)&&JSON.stringify(register.catalog({manager:true}).items.map(row=>row.unitCostCents))===JSON.stringify(originalCosts),startupSources,currentSources:await hashes(files),startupTests,currentTests:await hashes(testFiles)});return true;}
  if(url.pathname==='/api/e20/lose-native'&&req.method==='POST'){loseNext=true;json(res,{syntheticOnly:true});return true;}
  if(url.pathname==='/api/e20/hold-native'&&req.method==='POST'){holdNext=true;json(res,{syntheticOnly:true});return true;}
  if(url.pathname==='/api/e20/release-native'&&req.method==='POST'){releaseNative?.();releaseNative=null;json(res,{syntheticOnly:true});return true;}
  if(url.pathname==='/api/e20/change-price'&&req.method==='POST'){const current=register.catalog({manager:true});await register.saveCatalog({requestId:randomUUID(),expectedRevision:current.revision,items:current.items.map((row,index)=>index===1?{...row,unitPriceCents:599}:row)});json(res,{syntheticOnly:true});return true;}
  if(url.pathname==='/api/e20/shutdown'){json(res,{isolation});setTimeout(async()=>{releaseNative?.();await api.close();await printer.stop();for(const node of nodes){node.server.closeAllConnections();await new Promise(resolve=>node.server.close(resolve));}await confirmDisposableBrowserEvidence(isolation);if(path.dirname(path.resolve(root))!==path.resolve(os.tmpdir())||!path.basename(root).startsWith('shipsimple-retail-tags-e20-'))throw Error('Refuse cleanup outside owned E20 root');await rm(root,{recursive:true,force:true});process.exit(0);},20);return true;}
  if(['/api/store-network/local-state','/api/store-network/connection'].includes(url.pathname)){json(res,{mode:'standalone',connected:true,pendingPairing:false});return true;}
  return api(req,res,url,context);
 }});server.listen(0,'127.0.0.1');await once(server,'listening');nodes.push({server,origin:'http://127.0.0.1:'+server.address().port,station});
}
console.log(JSON.stringify({isolation,actualFullApp:true,protectedFixtureOnly:true,realStoreTouched:false,memoryOnly:false,actualPairedTransport:false,fakeNativeOnly:true,physicalPrintersUsed:false,root,pid:process.pid,port:nodes[0].server.address().port,origin:nodes[0].origin,nodes:nodes.map(({origin,station})=>({origin,...station})),people,items,ownerPin:'824691'}));
