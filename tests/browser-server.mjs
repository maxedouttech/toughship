import {fixturePaymentLedger} from './register-test-ledger.mjs';
// Isolated browser QA server. No real credentials or carrier calls. Every returned rate is marked sandbox.
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createMemoryReportStore} from '../lib/reports.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';

const store=createMemoryStore();
const security=createSecurity({store});
const adapters=Object.fromEntries(['dhl','fedex','ups','usps'].map((id,index)=>[id,async()=>({rates:[{carrier:id,serviceCode:'QA_ONLY',serviceName:'Sandbox fixture service',baseCents:1000+index*125,currency:'USD',pricingBasis:'account',deliveryText:null,deliveryDate:null,warnings:['ISOLATED QA FIXTURE — not a real carrier quote.']}],warnings:[]})]));
const apiHandler=createApi({paymentLedger:fixturePaymentLedger,store,security,adapters,shipmentStore:createMemoryShipmentStore(),reportStore:createMemoryReportStore(),fetchImpl:async()=>{throw Error('External requests disabled in browser QA');}});
const server=await createAppServer({store,security,apiHandler});
server.listen(4187,'127.0.0.1',()=>console.log('QA only: http://127.0.0.1:4187 — all rates are sandbox fixtures'));
