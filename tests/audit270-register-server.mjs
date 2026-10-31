// Disposable full-app discount acceptance. Memory data and fake devices only.
import {randomUUID,createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {once} from 'node:events';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';

const lockedSourceId=randomUUID(),base=await createShippingBrowserFixture({log:()=>{}}),hash=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex'),register=await createRegisterStore({memory:true,business:()=>base.store.read().settings,resolveSource:async()=>({sourceType:'mail-services',sourceId:lockedSourceId,name:'Synthetic locked charge',amountCents:500,taxCategory:'services',revision:1})});
await base.store.update(data=>{data.settings.businessName='Synthetic Neighborhood Pack & Ship';});
await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules:{products:{percent:'8.75'},packing:{percent:'8.75'},postage:{exempt:true},services:{exempt:true}},requireOpenTill:true});
const retailCategories=[{id:randomUUID(),name:'Boxes & packing'},{id:randomUUID(),name:'Stamps'}];
const items=[{id:randomUUID(),name:'Synthetic packing tape',category:'products',retailCategoryId:retailCategories[0].id,unitPriceCents:499,barcode:'00022601',trackStock:true,stockQuantity:20,reorderPoint:2,active:true},{id:randomUUID(),name:'Synthetic small shipping box',category:'packing',retailCategoryId:retailCategories[0].id,unitPriceCents:800,barcode:'00022602',trackStock:true,stockQuantity:12,reorderPoint:0,active:true},{id:randomUUID(),name:'Synthetic Forever stamp',category:'products',retailCategoryId:retailCategories[1].id,unitPriceCents:73,barcode:'00022603',trackStock:false,stockQuantity:0,reorderPoint:0,active:true}];
await register.saveCatalog({requestId:randomUUID(),expectedRevision:0,retailCategories,items});let preservedCart=await register.createCart({requestId:randomUUID()});preservedCart=await register.addService(preservedCart.id,{requestId:randomUUID(),expectedRevision:preservedCart.revision,name:'Unrelated preserved service',amountCents:725});
const staffStore=await createStaffStore({memory:true}),staff=createStaffService(staffStore,{identityRequired:true}),people=[];
for(const[name,pin,role]of [['Synthetic Discount Alex','246810','supervisor'],['Synthetic Counter Blair','135790','counter'],['Synthetic Discount Casey','369852','supervisor']]){const person=await staff.savePerson({managerUnlocked:true},{requestId:randomUUID(),name,pin,role,active:true});people.push({...person,pin});}
await staff.configure({managerUnlocked:true},{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:30});
const files=(await readdir('dist')).filter(name=>/\.(?:mjs|css)$/.test(name)).map(name=>'dist/'+name).concat(['lib/register.mjs','lib/register-api.mjs','lib/api.mjs','lib/staff-permissions.mjs','server.mjs','package.json']);
const sources=async()=>Object.fromEntries(await Promise.all(files.map(async file=>[file,createHash('sha256').update(await readFile(file)).digest('hex')]))),startupSources=await sources(),original={cart:hash(register.read().carts[preservedCart.id]),store:hash(base.store.read()),settings:hash(register.read().settings),shipments:hash(await base.shipmentStore.listAll())};
const requests=[],responses=[];let external=0,loseDiscount=false,losePayment=false,failPaymentLookup=false,releaseWrite;
const fetchImpl=async()=>{external++;throw Error('DISCOUNT QA BLOCKED OUTSIDE NETWORK');};
const api=createApi({requireStaffIdentity:true,staffStore,store:base.store,security:base.security,registerStore:register,shipmentStore:base.shipmentStore,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer:base.printer,fetchImpl});
const server=await createAppServer({store:base.store,security:base.security,fetchImpl,apiHandler:async(req,res,url,context)=>{
 const send=value=>{res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
 if(url.pathname==='/api/audit270-register/status')return send({memoryOnly:true,realStoreTouched:false,register:register.read(),original,preserved:{cart:hash(register.read().carts[preservedCart.id]),store:hash(base.store.read()),settings:hash(register.read().settings),shipments:hash(await base.shipmentStore.listAll())},external,counters:base.counters,requests,responses,staffShifts:staffStore.read().shifts,startupSources,currentSources:await sources()});
 if(url.pathname==='/api/audit270-register/lose-payment-reply'&&req.method==='POST'){losePayment=true;return send({memoryOnly:true});}
 if(failPaymentLookup&&req.method==='GET'&&/^\/api\/register\/carts\/[a-f0-9-]{36}$/.test(url.pathname)){failPaymentLookup=false;res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'Synthetic lost-payment reconciliation outage',code:'QA_RECONCILIATION_OFFLINE'}));return true;}
 if(losePayment&&req.method==='POST'&&/\/pay$/.test(url.pathname)){const end=res.end.bind(res);res.end=(bytes,...rest)=>{if(res.statusCode===200){losePayment=false;failPaymentLookup=true;return end(JSON.stringify({error:'Controlled unreadable payment reply'}));}return end(bytes,...rest);};}
 if(url.pathname==='/api/audit270-register/lose-reply'&&req.method==='POST'){loseDiscount=true;return send({memoryOnly:true});}
 if(url.pathname==='/api/audit270-register/expire-owner'&&req.method==='POST'){context.session.managerUntil=Date.now()-1;return send({memoryOnly:true});}
 if(url.pathname==='/api/audit270-register/hold-write'&&req.method==='POST'){void register.update(async()=>{await new Promise(resolve=>releaseWrite=resolve);});await new Promise(r=>setImmediate(r));return send({memoryOnly:true});}
 if(url.pathname==='/api/audit270-register/release-write'&&req.method==='POST'){const done=releaseWrite;releaseWrite=null;done?.();return send({memoryOnly:true});}
 if(url.pathname==='/api/audit270-register/shutdown'&&req.method==='POST'){send({memoryOnly:true});setTimeout(async()=>{releaseWrite?.();await api.close();server.closeAllConnections();server.close(()=>process.exit(0));},20);return true;}
 if(req.method!=='GET')requests.push({path:url.pathname,method:req.method});
 if(/\/discount$/.test(url.pathname)&&req.method==='POST'){const end=res.end.bind(res);res.end=(bytes,...rest)=>{let value;try{value=JSON.parse(String(bytes));}catch{}responses.push({path:url.pathname,status:res.statusCode,data:value});if(loseDiscount&&res.statusCode===200){loseDiscount=false;res.destroy();return res;}return end(bytes,...rest);};}
 return api(req,res,url,context);
}});
server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;if([4173,4174,4175].includes(port))throw Error('Real counter ports forbidden');
console.log(JSON.stringify({memoryOnly:true,realStoreTouched:false,actualFullApp:true,requireStaffIdentity:true,pid:process.pid,port,origin:'http://127.0.0.1:'+port,people,ownerPin:'824691',items,retailCategories,lockedSourceId,preservedCartId:preservedCart.id}));
