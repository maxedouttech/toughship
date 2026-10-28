/** ISOLATED QA ONLY: memory stores, default API/register ledger, no provider or printer. */
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createCustomerAccountsStore} from '../lib/customer-accounts-store.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
const base=await createShippingBrowserFixture({log:()=>{}});
await base.store.update(state=>{state.carriers={};delete state.easypost;});
const rawAccounts=await createCustomerAccountsStore({memory:true}),network={attempts:0};
const fetchImpl=async()=>{network.attempts++;throw Error('ISOLATED customer QA blocks all external network');};
const generic=createApi({store:base.store,security:base.security,customerAccountsStore:rawAccounts,shipmentStore:base.shipmentStore,printer:base.printer,fetchImpl});
const handler=async(req,res,url,context)=>{if(url.pathname==='/api/customer-qa/status'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true,network,printer:base.counters,accounts:rawAccounts.snapshot()}));return true;}return generic(req,res,url,context);};
const server=await createAppServer({store:base.store,security:base.security,apiHandler:handler,fetchImpl});server.listen(4210,'127.0.0.1',()=>console.log('ISOLATED CUSTOMER ACCOUNTS QA4210: memory-only default API/register, no external network or devices.'));
