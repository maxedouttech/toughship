// Actual app, memory-only real cash ledger, synthetic provider/image/printer.
import {hashPin,createSecurity} from '../lib/security.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {createEasyPostFixture,settings,shipping,readyPrinter,liveKey} from './easypost-fixture.mjs';
import {postageAccountIds,testPostagePng,untrackedPurchase} from './usps-postage-fixture.mjs';
const now=()=>Date.UTC(2099,0,2,16),store=createMemoryStore({settings,shipping:{...shipping,enabledCarriers:['usps']},easypost:{apiKey:liveKey,environment:'production',carrierAccounts:postageAccountIds,resaleConfirmed:true,optionalCarriers:{usps:true,dhl:false}},managerPinHash:await hashPin('824691')}),shipmentStore=createMemoryShipmentStore([],{now}),security=createSecurity({store,now});let prints=0;
const provider=createEasyPostFixture({accountIds:postageAccountIds,services:{usps:'First'},postagePng:testPostagePng(),purchaseMutation:untrackedPurchase});
const api=createApi({store,security,shipmentStore,fetchImpl:provider.fetchImpl,now,printer:{listPrinters:async()=>[readyPrinter],printZpl:async(_payload,options)=>{options?.assertCurrent?.();return {status:'queued',windowsJobId:++prints};},createTestLabel:()=>''}});
const handler=async(req,res,url,context)=>{if(url.pathname==='/api/usps-postage-qa/status'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true,prints,buyCount:provider.buyCount(),calls:provider.calls,jobs:await Promise.all((await shipmentStore.listAll()).map(job=>shipmentStore.get(job.id)))}));return true;}return api(req,res,url,context);};
const server=await createAppServer({store,security,apiHandler:handler,fetchImpl:async()=>{throw Error('External access forbidden in postage QA');}});server.listen(4298,'127.0.0.1',()=>console.log('ISOLATED USPS postage4298: memory, synthetic image/carrier/printer; zero real postage/device access.'));
