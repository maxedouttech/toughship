// Disposable ACTUAL app fixture. Synthetic memory data only; no installed store.
import {randomUUID,createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {once} from 'node:events';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {receiptLogoCrc32} from '../lib/receipt-branding.mjs';
import {createPostageReferenceService,POSTAGE_REFERENCE_URL} from '../lib/postage-reference.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const base=await createShippingBrowserFixture({log:()=>{}}),hash=value=>createHash('sha256').update(typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(canonical(value))).digest('hex');
function chunk(type,data){const b=Buffer.alloc(data.length+12);b.writeUInt32BE(data.length);b.write(type,4);data.copy(b,8);b.writeUInt32BE(receiptLogoCrc32(b.subarray(4,-4)),b.length-4);return b;}
function syntheticLogo(){const width=96,height=36,head=Buffer.alloc(13),pixels=Buffer.alloc(height*(width*4+1));head.writeUInt32BE(width);head.writeUInt32BE(height,4);head[8]=8;head[9]=6;for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=y*(width*4+1)+1+x*4;pixels[i]=x<36?23:245;pixels[i+1]=x<36?110:246;pixels[i+2]=x<36?112:240;pixels[i+3]=255;}const bytes=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);return {dataUrl:'data:image/png;base64,'+bytes.toString('base64'),width,height};}
const branding={name:'Synthetic Neighborhood Pack & Ship',welcome:'Welcome to our friendly neighborhood counter',accent:'forest'};
await base.store.update(data=>{data.settings.businessName=branding.name;data.storeAppearance={version:1,revision:0,accent:branding.accent,welcomeMessage:branding.welcome};data.receiptBranding={revision:1,logo:syntheticLogo()};});
const register=await createRegisterStore({memory:true,business:()=>base.store.read().settings});await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(k=>[k,{exempt:true}]))});let cart=await register.createCart({requestId:randomUUID()});cart=await register.addService(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,name:'Synthetic preserved unpaid service',amountCents:500});
const staffStore=await createStaffStore({memory:true}),staff=createStaffService(staffStore,{identityRequired:true}),people=[];for(const[name,pin,role]of [['Synthetic Counter Alex','246810','supervisor'],['Synthetic Counter Blair','135790','counter']])people.push({...await staff.savePerson({managerUnlocked:true},{requestId:randomUUID(),name,pin,role,active:true}),pin});await staff.configure({managerUnlocked:true},{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:30});
const snapshot=JSON.parse(await readFile(new URL('../lib/usps-retail-reference.json',import.meta.url),'utf8'));
let postageClock=Date.now(),postageChecks=0,postageUnavailable=false;
snapshot.checkedAt=postageClock;
const updatedPostage=(await readFile(new URL('./fixtures/usps-reference223.html',import.meta.url),'utf8')).replace("DFXC0XXXXR00035'>$0.65","DFXC0XXXXR00035'>$0.66");
const reference=await createPostageReferenceService({bundled:snapshot,now:()=>postageClock,autoRefresh:false,fetchImpl:async(url,options)=>{
 if(url!==POSTAGE_REFERENCE_URL||options.method!=='GET'||options.redirect!=='error')throw Error('Only the public Notice 123 GET is permitted in this fixture.');
 postageChecks++;
 if(postageUnavailable)throw Error('Isolated fixture simulates USPS being offline.');
 return new Response(updatedPostage,{headers:{'content-type':'text/html'}});
}});
const files=['dist/store-identity-ui.mjs','dist/store-identity-ui.css','dist/postage-prices-ui.mjs','dist/postage-prices-ui.css','dist/counter.mjs','dist/counter-shell.css','dist/counter-icons.mjs','lib/store-appearance.mjs','lib/postage-reference.mjs','lib/staff-permissions.mjs','lib/api.mjs'],hashes=async()=>Object.fromEntries(await Promise.all(files.map(async name=>[name,hash(await readFile(name))]))),startupSources=await hashes();
const businessShape=()=>{const data=base.store.read();delete data.storeAppearance;data.settings={...data.settings,markupPercent:'TEST-EXCLUDED-ALLOWED-CHANGE'};return data;},registerShape=()=>{const data=register.read();return Object.fromEntries(['catalog','sales','refunds','tillShifts','tillClosures','settlements','cashMovements'].map(k=>[k,data[k]]).concat([['preservedCart',data.carts[cart.id]]]));},original={register:hash(registerShape()),business:hash(businessShape()),shipments:hash(await base.shipmentStore.listAll())},mutations=[],requests=[];let external=0,smtpSend=0,releaseUpdate,queued=false;
const fetchImpl=async()=>{external++;throw Error('IDENTITY QA BLOCKED OUTSIDE NETWORK');},api=createApi({requireStaffIdentity:true,store:base.store,security:base.security,registerStore:register,staffStore,shipmentStore:base.shipmentStore,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer:base.printer,fetchImpl,postageReferenceService:reference,notificationTransport:{mode:'test',async verify(){return {verified:true};},async send(){smtpSend++;throw Error('QA DOES NOT SEND EMAIL');}}});
const server=await createAppServer({store:base.store,security:base.security,fetchImpl,apiHandler:async(req,res,url,context)=>{const send=value=>{res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};if(['/api/store-network/connection','/api/store-network/local-state'].includes(url.pathname)&&req.method==='GET')return send({mode:'standalone',connected:true,pendingPairing:false,repairRequired:false});
 if(url.pathname==='/api/identity223/status')return send({memoryOnly:true,realStoreTouched:false,original,preserved:{register:hash(registerShape()),business:hash(businessShape()),shipments:hash(await base.shipmentStore.listAll())},appearance:base.store.read().storeAppearance,markup:base.store.read().settings.markupPercent,staffShifts:staffStore.read().shifts,postageChecks,external,smtpSend,counters:base.counters,mutations,requests,queued,startupSources,currentSources:await hashes()});
 if(url.pathname==='/api/identity223/postage-offline'&&req.method==='POST'){postageClock+=61000;postageUnavailable=true;return send({memoryOnly:true});}
 if(url.pathname==='/api/identity223/expire-owner'&&req.method==='POST'){context.session.managerUntil=Date.now()-1;return send({memoryOnly:true});}
 if(url.pathname==='/api/identity223/hold-appearance'&&req.method==='POST'){if(releaseUpdate)throw Error('A fixture update is already held');queued=true;void base.store.update(async()=>{await new Promise(resolve=>releaseUpdate=resolve);queued=false;});await new Promise(r=>setImmediate(r));return send({memoryOnly:true});}
 if(url.pathname==='/api/identity223/release-appearance'&&req.method==='POST'){const release=releaseUpdate;releaseUpdate=null;release?.();return send({memoryOnly:true});}
 if(url.pathname==='/api/identity223/shutdown'&&req.method==='POST'){send({memoryOnly:true});releaseUpdate?.();setTimeout(async()=>{await api.close();server.closeAllConnections();server.close(()=>process.exit(0));},20);return true;}
 requests.push({method:req.method,path:url.pathname});if(!['GET','HEAD'].includes(req.method))mutations.push(url.pathname);return api(req,res,url,context);}});
server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;if([4173,4174,4175].includes(port))throw Error('Protected store ports forbidden');const metadata={memoryOnly:true,realStoreTouched:false,actualFullApp:true,requireStaffIdentity:true,pid:process.pid,port,origin:'http://127.0.0.1:'+port,ownerPin:'824691',people:people.map(({id,name,pin,role})=>({id,name,pin,role})),branding,cartId:cart.id};await mkdir('output/playwright',{recursive:true});await writeFile('output/playwright/identity-postage223-fixture.json',JSON.stringify(metadata));console.log(JSON.stringify(metadata));
