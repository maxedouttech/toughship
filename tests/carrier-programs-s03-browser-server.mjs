import {createCanonicalHealthFixture} from './owner-health-canonical240-fixture.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {createTestLabel} from '../lib/printer.mjs';
import {once} from 'node:events';
import http from 'node:http';
const fixture=await createCanonicalHealthFixture({shipments:0,tempPrefix:'shipsimple-carrier-programs-s03-',additionalTestFiles:['tests/carrier-programs-s03-browser-server.mjs','tests/carrier-programs-s03-browser-flow.mjs','tests/carrier-handoff-s03-browser-flow.mjs','tests/carrier-prerequisite-s03-browser-flow.mjs','tests/manager-unlock-s03-browser-flow.mjs','tests/manager-unlock-reply-s03-browser-flow.mjs','tests/carrier-programs-s03-run.mjs']});
let firstServer,firstApi,epochServer,epochApi,control,stopping;const close=async server=>{if(server?.listening){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}};
const stop=()=>stopping??=(async()=>{await close(firstServer);await firstApi?.close?.();await close(epochServer);await epochApi?.close?.();await close(control);await fixture.stop();})();
try{
 const firstStore=createMemoryStore({managerPinHash:fixture.store.read().managerPinHash,settings:fixture.store.read().settings}),security=createSecurity({store:firstStore}),calls={outside:0,printer:0};
 firstApi=createApi({store:firstStore,security,requireStaffIdentity:true,printer:{createTestLabel,listPrinters:async()=>[],printZpl:async()=>{calls.printer++;throw Error('Physical printing is forbidden');}},fetchImpl:async()=>{calls.outside++;throw Error('Outside network is forbidden');}});
 firstServer=await createAppServer({store:firstStore,security,apiHandler:firstApi,releaseOptions:{enforceBrowser:true}});firstServer.listen(0,'127.0.0.1');await once(firstServer,'listening');
 const epochStore=createMemoryStore({managerPinHash:fixture.store.read().managerPinHash,settings:fixture.store.read().settings}),epochSecurity=createSecurity({store:epochStore});
 epochApi=createApi({store:epochStore,security:epochSecurity,requireStaffIdentity:true,printer:{createTestLabel,listPrinters:async()=>[],printZpl:async()=>{calls.printer++;throw Error('Physical printing is forbidden');}},fetchImpl:async()=>{calls.outside++;throw Error('Outside network is forbidden');}});epochServer=await createAppServer({store:epochStore,security:epochSecurity,apiHandler:epochApi,releaseOptions:{enforceBrowser:true}});epochServer.listen(0,'127.0.0.1');await once(epochServer,'listening');
 const originalControl=fixture.metadata.controlOrigin;
 control=http.createServer(async(req,res)=>{try{if(req.url==='/shutdown'){res.end('{}');setTimeout(()=>stop().then(()=>process.exit(0)),30);return;}const response=await fetch(originalControl+req.url),value=await response.json();res.writeHead(response.status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({...value,firstSetupCalls:calls}));}catch(error){if(!res.headersSent)res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:error.message}));}});control.listen(0,'127.0.0.1');await once(control,'listening');
 console.log(JSON.stringify({...fixture.metadata,legacyControlOrigin:originalControl,controlOrigin:'http://127.0.0.1:'+control.address().port,firstSetup:{origin:'http://127.0.0.1:'+firstServer.address().port,memoryOnly:true,realStoreTouched:false,actualFullApp:true,staffPeople:0},epochSetup:{origin:'http://127.0.0.1:'+epochServer.address().port,memoryOnly:true,realStoreTouched:false,actualFullApp:true,staffPeople:0}}));
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>stop().then(()=>process.exit(0)));
}catch(error){await stop();throw error;}
