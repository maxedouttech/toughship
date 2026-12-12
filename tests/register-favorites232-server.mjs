// Disposable full-app register favorites acceptance. Memory data and fake devices only.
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
await base.store.update(data=>{data.settings.businessName='Synthetic Favorites Counter';});
await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules:{products:{percent:'7.875'},packing:{percent:'7.875'},postage:{exempt:true},services:{exempt:true}}});
const retailCategories=[{id:randomUUID(),name:'Boxes & packing'},{id:randomUUID(),name:'Stamps'}];
const itemNames=["Gift Wrap - All Seasons (30 sq ft roll)","Gift Box - All Seasons (medium, each)","Gift Mailer - All Seasons (medium, each)","Gel Pen (each)","PopSockets - Basic Attach (each)","Cute Pen (each)","Lined Paper (100-sheet pack)","Chip Clips (3-pack)","Binder Clips - Small (12-pack)","Bubble Mailer - 6 x 10 inches","Bubble Mailer - 8.5 x 12 inches","Shipping Box - 12 x 12 x 12 inches","Shipping Box - 16 x 12 x 12 inches","Shipping Box - 18 x 18 x 16 inches","Padded Envelope - Letter size","Clear Packing Tape (55-yard roll)","Brown Kraft Paper (30-foot roll)","Shipping Label Sleeve - Clear","Bubble Cushion - 12-inch roll","Tissue Paper - Assorted colors","Thank You Greeting Card","Birthday Greeting Card","Gift Bag - Large","Gift Bag - Medium","Gift Bow - Assorted colors","Document Envelope - 9 x 12 inches","Legal Document Folder","Ballpoint Pen - Black ink","Permanent Marker - Fine point","Scissors - Office size","Tape Dispenser - Small","Shipping Tube - 24 inches","Fragile Handling Stickers (pack)","Packing Peanuts - Small bag","Bubble Pouch - Small","Photo Mailer - 9 x 12 inches","Book Wrap Mailer - Medium","Thank You Stickers (roll)","Document Copy Cover - Clear"];
const items=itemNames.map((name,index)=>({id:randomUUID(),name,category:'products',...(index===37?{}:{retailCategoryId:retailCategories[0].id}),unitPriceCents:index===0?599:index===1?249:index===2?349:149+index*25,unitCostCents:37,barcode:'000230'+String(index+1).padStart(2,'0'),trackStock:true,stockQuantity:20,reorderPoint:2,active:true}));
const inactiveItem={...items[0],id:randomUUID(),name:'Inactive synthetic product',barcode:'00023299',active:false};items.push(inactiveItem);await register.saveCatalog({requestId:randomUUID(),expectedRevision:0,retailCategories,items});let preservedCart=await register.createCart({requestId:randomUUID()});preservedCart=await register.addService(preservedCart.id,{requestId:randomUUID(),expectedRevision:preservedCart.revision,name:'Unrelated preserved service',amountCents:725});
const staffStore=await createStaffStore({memory:true}),staff=createStaffService(staffStore,{identityRequired:true}),people=[];
for(const[name,pin,role]of [['Synthetic Rebecca','246810','supervisor'],['Synthetic Counter Blair','135790','counter'],['Synthetic Supervisor Casey','369852','supervisor']]){const person=await staff.savePerson({managerUnlocked:true},{requestId:randomUUID(),name,pin,role,active:true});people.push({...person,pin});}
await staff.configure({managerUnlocked:true},{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:30});
const files=['server.mjs','package.json'];for(const root of ['dist','lib','windows'])for(const entry of await readdir(root,{recursive:true,withFileTypes:true}))if(entry.isFile())files.push((entry.parentPath+'/'+entry.name).replaceAll('\\','/'));files.sort();
const sources=async()=>Object.fromEntries(await Promise.all(files.map(async file=>[file,createHash('sha256').update(await readFile(file)).digest('hex')]))),startupSources=await sources(),original={cart:hash(register.read().carts[preservedCart.id]),store:hash(base.store.read()),settings:hash(register.read().settings),shipments:hash(await base.shipmentStore.listAll())};
const requests=[],responses=[];let external=0,loseDiscount=false,releaseWrite,losePayResponse=false,holdPaymentCheck=false;
const fetchImpl=async()=>{external++;throw Error('DISCOUNT QA BLOCKED OUTSIDE NETWORK');};
const api=createApi({requireStaffIdentity:true,staffStore,store:base.store,security:base.security,registerStore:register,shipmentStore:base.shipmentStore,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer:base.printer,fetchImpl});
const server=await createAppServer({store:base.store,security:base.security,fetchImpl,apiHandler:async(req,res,url,context)=>{
 const send=value=>{res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
 if(url.pathname==='/api/register-favorites232/category-count'&&req.method==='POST'){
  const saved=register.read().catalog,expand=url.searchParams.get('expand')==='true';
  const extra=expand?['Gift wrap','Pens','Postcards','Greeting cards','Tape'].map(name=>({id:randomUUID(),name})):[];
  const changed=saved.items.map((item,index)=>index<5?{...item,retailCategoryId:extra[index]?.id||retailCategories[0].id}:item);
  await register.saveCatalog({requestId:randomUUID(),expectedRevision:saved.revision,retailCategories:[...saved.retailCategories,...extra],items:changed});
  return send({memoryOnly:true,updated:true});
 }
 if(url.pathname==='/api/register-favorites232/lose-payment'&&req.method==='POST'){losePayResponse=true;holdPaymentCheck=false;return send({memoryOnly:true});}
 if(url.pathname==='/api/register-favorites232/release-payment-check'&&req.method==='POST'){holdPaymentCheck=false;return send({memoryOnly:true});}
 if(holdPaymentCheck&&req.method==='GET'&&/^\/api\/register\/carts\/[a-f0-9-]+$/.test(url.pathname)){res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'Synthetic saved-payment check is temporarily unavailable',code:'CONTROLLED_PAYMENT_READ_UNAVAILABLE'}));return true;}
 if(url.pathname==='/api/register-favorites232/catalog-update'&&req.method==='POST'){const saved=register.read().catalog,id=url.searchParams.get('id'),price=url.searchParams.get('price'),active=url.searchParams.get('active');if(!saved.items.some(item=>item.id===id))throw Error('Unknown fixture item');const changed=saved.items.map(item=>item.id===id?{...item,...(price!==null?{unitPriceCents:Number(price)}:{}),...(active!==null?{active:active==='true'}:{})}:item);await register.saveCatalog({requestId:randomUUID(),expectedRevision:saved.revision,retailCategories:saved.retailCategories,items:changed});return send({memoryOnly:true,updated:true});}
 if(url.pathname==='/api/register-favorites232/status')return send({memoryOnly:true,realStoreTouched:false,register:register.read(),original,preserved:{cart:hash(register.read().carts[preservedCart.id]),store:hash(base.store.read()),settings:hash(register.read().settings),shipments:hash(await base.shipmentStore.listAll())},external,counters:base.counters,requests,responses,staffShifts:staffStore.read().shifts,startupSources,currentSources:await sources()});
 if(url.pathname==='/api/register-favorites232/lose-reply'&&req.method==='POST'){loseDiscount=true;return send({memoryOnly:true});}
 if(url.pathname==='/api/register-favorites232/expire-owner'&&req.method==='POST'){context.session.managerUntil=Date.now()-1;return send({memoryOnly:true});}
 if(url.pathname==='/api/register-favorites232/hold-write'&&req.method==='POST'){void register.update(async()=>{await new Promise(resolve=>releaseWrite=resolve);});await new Promise(r=>setImmediate(r));return send({memoryOnly:true});}
 if(url.pathname==='/api/register-favorites232/release-write'&&req.method==='POST'){const done=releaseWrite;releaseWrite=null;done?.();return send({memoryOnly:true});}
 if(url.pathname==='/api/register-favorites232/shutdown'&&req.method==='POST'){send({memoryOnly:true});setTimeout(async()=>{releaseWrite?.();await api.close();server.closeAllConnections();server.close(()=>process.exit(0));},20);return true;}
 if(req.method!=='GET')requests.push({path:url.pathname,method:req.method});
 if(losePayResponse&&/\/pay$/.test(url.pathname)&&req.method==='POST'){const end=res.end.bind(res);res.end=(bytes,...rest)=>{if(res.statusCode===200){losePayResponse=false;holdPaymentCheck=true;return end('{unreadable-synthetic-payment-reply');}return end(bytes,...rest);};}
 if(/\/discount$/.test(url.pathname)&&req.method==='POST'){const end=res.end.bind(res);res.end=(bytes,...rest)=>{let value;try{value=JSON.parse(String(bytes));}catch{}responses.push({path:url.pathname,status:res.statusCode,data:value});if(loseDiscount&&res.statusCode===200){loseDiscount=false;res.destroy();return res;}return end(bytes,...rest);};}
 return api(req,res,url,context);
}});
server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;if([4173,4174,4175].includes(port))throw Error('Real counter ports forbidden');
console.log(JSON.stringify({memoryOnly:true,realStoreTouched:false,actualFullApp:true,requireStaffIdentity:true,pid:process.pid,port,origin:'http://127.0.0.1:'+port,people,ownerPin:'824691',items,retailCategories,lockedSourceId,preservedCartId:preservedCart.id}));
