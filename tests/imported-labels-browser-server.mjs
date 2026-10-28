/** ISOLATED QA ONLY. Memory stores; no real postage, networks or Windows printing. */
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createImportedLabelsStore} from '../lib/imported-labels-store.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {syntheticLabelPdf} from './imported-labels-fixtures.mjs';
const base=await createShippingBrowserFixture({log:()=>{}}),records=await createImportedLabelsStore({memory:true});
await base.store.update(data=>{data.carriers={};delete data.easypost;});
const handler=createApi({store:base.store,security:base.security,importedLabelsStore:records,shipmentStore:base.shipmentStore,printer:base.printer,fetchImpl:async()=>{throw Error('ISOLATED LABEL QA BLOCKED EXTERNAL NETWORK');}});
const server=await createAppServer({store:base.store,security:base.security,apiHandler:async(req,res,url,context)=>{if(url.pathname==='/api/imported-labels-qa'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true,counters:base.counters,records:records.list().map(record=>({id:record.id,filename:record.filename,attempts:record.attempts})),pdf:syntheticLabelPdf({pages:2}).toString('base64'),letter:syntheticLabelPdf({width:612,height:792}).toString('base64'),landscape:syntheticLabelPdf({width:432,height:288}).toString('base64')}));return true;}return handler(req,res,url,context);}});
server.listen(4214,'127.0.0.1',()=>console.log('ISOLATED LABEL IMPORT QA4214: memory only, fake Zebra, no external network.'));
