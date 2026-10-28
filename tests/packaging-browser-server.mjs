// Isolated QA: real main app/API/register, synthetic provider and printer, no disk records.
import {hashPin,createSecurity} from '../lib/security.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {createEasyPostFixture,settings,shipping,readyPrinter,liveKey,accountIds} from './easypost-fixture.mjs';
let prints=0;
const now=()=>Date.UTC(2099,0,2,16),store=createMemoryStore({settings,shipping,easypost:{apiKey:liveKey,environment:'production',carrierAccounts:accountIds,resaleConfirmed:true},managerPinHash:await hashPin('824691')}),shipmentStore=createMemoryShipmentStore([],{now}),security=createSecurity({store,now});
const provider=createEasyPostFixture({rateMutation(root,carrier){root.rates[0].service=carrier==='fedex'?'FEDEX_2_DAY':'Express';},purchaseMutation(root,carrier){for(const child of root.shipments||[root])child.selected_rate.service=carrier==='fedex'?'FEDEX_2_DAY':'Express';}});
const api=createApi({store,security,shipmentStore,fetchImpl:provider.fetchImpl,now,printer:{listPrinters:async()=>[readyPrinter],printZpl:async()=>({status:'queued',windowsJobId:++prints}),createTestLabel:()=>''}});
const handler=async(req,res,url,context)=>{if(url.pathname==='/api/packaging-qa/status'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true,prints,buyCount:provider.buyCount(),calls:provider.calls,jobs:await shipmentStore.listAll()}));return true;}return api(req,res,url,context);};
const server=await createAppServer({store,security,apiHandler:handler,fetchImpl:async()=>{throw Error('External requests are forbidden in packaging QA');}});server.listen(4294,'127.0.0.1',()=>console.log('ISOLATED PACKAGING QA4294: memory-only, synthetic provider/printing; no real accounts or devices.'));
