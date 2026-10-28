/** ISOLATED QA ONLY: memory default API/register; no carrier/device access. */
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createCustomerAccountsStore} from '../lib/customer-accounts-store.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
const base=await createShippingBrowserFixture({log:()=>{}});await base.store.update(state=>{state.carriers={};delete state.easypost;});
const raw=await createCustomerAccountsStore({memory:true}),network={attempts:0},fetchImpl=async()=>{network.attempts++;throw Error('ISOLATED customer import fixture blocks external network');};
const main=createApi({store:base.store,security:base.security,customerAccountsStore:raw,shipmentStore:base.shipmentStore,printer:base.printer,fetchImpl});
const handler=async(req,res,url,context)=>{if(url.pathname==='/api/customer-import-qa/status'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({isolated:true,network,printer:base.counters,accounts:raw.snapshot(),recipients:base.store.read().counterData?.contacts||[],recipientImports:base.store.read().customerImportReceipts||[]}));return true;}return main(req,res,url,context);};
const server=await createAppServer({store:base.store,security:base.security,apiHandler:handler,fetchImpl});server.listen(4210,'127.0.0.1',()=>console.log('ISOLATED IMPORT QA4210: memory-only actual main API, no providers or hardware.'));
