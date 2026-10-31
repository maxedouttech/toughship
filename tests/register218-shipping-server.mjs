// Shipping workflow QA only: actual application/API, synthetic accounts, memory records,
// trusted loopback station identities. Pairing/TLS and physical printers are separate tests.
import {once} from 'node:events';
import {randomUUID,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createCounterData} from '../lib/counter-data.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {currentStation,PRIMARY_STATION_ID,SECONDARY_STATION_ID} from '../lib/station-context.mjs';
import {createEasyPostFixture,settings,shipping,readyPrinter,liveKey,accountIds} from './easypost-fixture.mjs';
const nodes=[],bindings=new Map(),stations=[{id:PRIMARY_STATION_ID,name:'Front counter'},{id:SECONDARY_STATION_ID,name:'Packing desk'},{id:'00000000-0000-4000-8000-000000000003',name:'Side counter'}],store=createMemoryStore({settings,shipping,easypost:{apiKey:liveKey,environment:'production',carrierAccounts:accountIds,resaleConfirmed:true},managerPinHash:await hashPin('824691')}),shipmentStore=createMemoryShipmentStore(),staffStore=await createStaffStore({memory:true}),seed=createStaffService(staffStore),owner={managerUnlocked:true},people=[];
for(const [name,pin]of [['Shipping Alex','246810'],['Shipping Blair','135790'],['Shipping Casey','369852']])people.push(await seed.savePerson(owner,{requestId:randomUUID(),name,pin,role:name==='Shipping Alex'?'supervisor':'counter',active:true}));
await seed.configure(owner,{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:0});await createCounterData({store}).setPreferences({onlineAddressSuggestions:false});
const security=createSecurity({store}),getSession=security.getSession.bind(security);security.getSession=(req,res)=>{const station=bindings.get(req.socket.localPort);if(!station)throw Error('Unknown test station');return getSession(req,res,{stationId:station.id,stationName:station.name,sharedStore:true});};
let outside=0,nativeWrites=0;const provider=createEasyPostFixture(),spools=[],printer={shippingConfig:config=>({...config,printerName:currentStation().stationName+' Zebra'}),listPrinters:async()=>[{...readyPrinter,name:currentStation().stationName+' Zebra'}],createTestLabel:()=>'',printZpl:async payload=>{spools.push({station:currentStation().stationId,stationName:currentStation().stationName,printerName:payload.printerName,dataBase64:payload.dataBase64});return {status:'queued',windowsJobId:spools.length};}},fetchImpl=async(url,init)=>{if(!['https://api.easypost.com','https://easypost-files.s3.us-west-2.amazonaws.com'].includes(new URL(url).origin)){outside++;throw Error('External network forbidden');}return provider.fetchImpl(url,init);};
const api=createApi({store,security,shipmentStore,staffStore,requireStaffIdentity:true,printer,fetchImpl});let stopping=false;
const sourceFiles=['package.json','server.mjs','lib/api.mjs','dist/checkout.mjs','dist/fast-checkout-ui.mjs','dist/fast-checkout.css','dist/simple-counter.mjs','dist/staff-entry.mjs','dist/register-ui.mjs','dist/register-ui.css','dist/connected.mjs','dist/counter.mjs','dist/counter-guide.mjs','dist/counter-tools.mjs','dist/counter-shell.mjs','dist/fast-address-entry.mjs','dist/sender-ui.mjs','dist/operations.mjs','dist/operations.css'];const hashes=async()=>Object.fromEntries(await Promise.all(sourceFiles.map(async file=>[file,createHash('sha256').update(await readFile(file)).digest('hex')]))),startupSources=await hashes();
async function stop(){if(stopping)return;stopping=true;for(const {server}of nodes){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}await api.close();}
const send=(res,body,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body));return true;};
for(const station of stations){const handler=async(req,res,url,session)=>{
 if(url.pathname==='/api/qa-shipping218/status')return send(res,{memoryOnly:true,buys:provider.buyCount(),calls:provider.calls,spools,outside,nativeWrites,staff:staffStore.snapshot(),jobs:await Promise.all((await shipmentStore.listAll()).map(row=>shipmentStore.get(row.id))),startupSources,currentSources:await hashes()});
 if(url.pathname==='/api/qa-shipping218/shutdown'){send(res,{closing:true});setTimeout(()=>stop().then(()=>process.exit(0)),30);return true;}
 if(['/api/store-network/local-state','/api/store-network/connection'].includes(url.pathname))return send(res,{mode:'standalone',connected:true,joinAllowed:false,pendingPairing:false,repairRequired:false});
 if(url.pathname.startsWith('/api/store-network/')&&req.method!=='GET'){nativeWrites++;return send(res,{code:'QA_NATIVE_BLOCKED',error:'This fixture cannot change Windows networking.'},409);}
 return api(req,res,url,session);
 };Object.assign(handler,{emptyStoreGuard:api.emptyStoreGuard,close:api.close});const server=await createAppServer({store,security,apiHandler:handler,fetchImpl:async()=>{outside++;throw Error('No external assets');}});server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;if([4173,4174].includes(port))throw Error('Protected port forbidden');bindings.set(port,station);nodes.push({station,server,origin:'http://127.0.0.1:'+port});}
const metadata={memoryOnly:true,realStoreTouched:false,requireStaffIdentity:true,fixedTrustedStationIdentities:true,pairingTlsAcceptance:false,pid:process.pid,people:people.map(({id,name})=>({id,name})),nodes:nodes.map(({station,origin})=>({...station,origin}))};console.log(JSON.stringify(metadata));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>stop().then(()=>process.exit(0)));
