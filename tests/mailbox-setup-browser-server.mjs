// Actual main app, isolated memory records. No live accounts, money or devices.
import {writeFile} from 'node:fs/promises';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createMailServicesStore} from '../lib/mail-services-store.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
const base=await createShippingBrowserFixture({log:()=>{}}),mailStore=await createMailServicesStore({memory:true});
const api=createApi({store:base.store,security:base.security,shipmentStore:base.shipmentStore,mailServicesStore:mailStore,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer:base.printer,fetchImpl:async()=>{throw Error('Mailbox setup QA blocks external network');}});
const server=await createAppServer({store:base.store,security:base.security,apiHandler:async(req,res,url,context)=>{if(url.pathname==='/api/mailbox-setup-qa'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true,mail:mailStore.snapshot(),counters:base.counters}));return true;}return api(req,res,url,context);}});
server.listen(Number(process.env.MAILBOX_QA_PORT||0),'127.0.0.1',async()=>{const port=server.address().port;await writeFile('output/mailbox-setup-fixture.json',JSON.stringify({port,pid:process.pid,isolated:true}));console.log('ISOLATED memory-only mailbox setup QA '+port+'; no accounts, payments or devices.');});
