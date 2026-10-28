// Actual main app + canonical local register; only synthetic provider/printer, no disk or external requests.
import {hashPin,createSecurity} from '../lib/security.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {createEasyPostFixture,settings,shipping,readyPrinter,liveKey,accountIds} from './easypost-fixture.mjs';
const ids={...accountIds,usps:'ca_uspsfixture0001',dhl:'ca_dhlfixture00001'},now=()=>Date.UTC(2099,0,2,16),store=createMemoryStore({settings,shipping:{...shipping,enabledCarriers:['fedex','ups','usps','dhl'],dhl4x6Validated:true},easypost:{apiKey:liveKey,environment:'production',carrierAccounts:ids,resaleConfirmed:true,optionalCarriers:{usps:true,dhl:true}},managerPinHash:await hashPin('824691')}),shipmentStore=createMemoryShipmentStore([],{now}),security=createSecurity({store,now});let prints=0;
const provider=createEasyPostFixture({accountIds:ids,services:{dhl:'DomesticExpress'},rateMutation(root,carrier){if(carrier==='usps')root.rates[0].service=['Letter','Flat'].includes(root.parcel?.predefined_package)?'First':'Priority';},purchaseMutation(root,carrier){for(const child of root.shipments||[root])if(carrier==='usps')child.selected_rate.service=['Letter','Flat'].includes(child.parcel?.predefined_package)?'First':'Priority';}});
const api=createApi({store,security,shipmentStore,fetchImpl:provider.fetchImpl,now,printer:{listPrinters:async()=>[readyPrinter],printZpl:async()=>({status:'queued',windowsJobId:++prints}),createTestLabel:()=>''}});
const handler=async(req,res,url,context)=>{if(url.pathname==='/api/optional-carriers-qa/status'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true,prints,buyCount:provider.buyCount(),calls:provider.calls,jobs:await Promise.all((await shipmentStore.listAll()).map(job=>shipmentStore.get(job.id)))}));return true;}return api(req,res,url,context);};
const server=await createAppServer({store,security,apiHandler:handler,fetchImpl:async()=>{throw Error('External requests forbidden in optional carrier QA');}});server.listen(4297,'127.0.0.1',()=>console.log('ISOLATED optional carriers QA4297: memory only, synthetic carrier/printer; no real accounts, postage or device access.'));
