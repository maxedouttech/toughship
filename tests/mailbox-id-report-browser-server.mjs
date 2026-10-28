// ISOLATED QA: actual main app/API, synthetic memory-only mail records.
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {mailboxIdFixture,ID_REVIEW_NOW} from './mailbox-id-report-fixtures.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {createSecurity} from '../lib/security.mjs';
const base=await createShippingBrowserFixture({log:()=>{}}),ids=await mailboxIdFixture(),security=createSecurity({store:base.store,now:()=>ID_REVIEW_NOW}),api=createApi({store:base.store,security,shipmentStore:base.shipmentStore,mailServicesStore:ids.raw,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer:base.printer,fetchImpl:async()=>{throw Error('ID REPORT QA BLOCKED ALL EXTERNAL NETWORK');},now:()=>ID_REVIEW_NOW});
const server=await createAppServer({store:base.store,security,apiHandler:async(req,res,url,context)=>{if(url.pathname==='/api/mailbox-id-report-qa'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true,mail:ids.mail.snapshot(),counters:base.counters}));return true;}return api(req,res,url,context);}});server.listen(4232,'127.0.0.1',()=>console.log('ISOLATED ID REPORT QA4232: memory-only synthetic dates, no accounts, no messages, no physical printer or funds.'));
