import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {once} from 'node:events';
import {createStationPrintStore,MAX_STATION_PRINT_STATE_BYTES} from '../lib/station-print-store.mjs';
import {createStore} from '../lib/store.mjs';
import {createAppServer} from '../server.mjs';
const APP_VERSION=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8')).version;
const windows={skip:process.platform!=='win32'};
async function temporary(t,cleanup=true){const root=await mkdtemp(path.join(os.tmpdir(),'shipsimple-real-windows29-'));assert.ok(path.resolve(root).startsWith(path.resolve(os.tmpdir())+path.sep)&&path.basename(root).startsWith('shipsimple-real-windows29-'));if(cleanup)t.after(async()=>{await rm(root,{recursive:true,force:true});});return root;}
test('default Windows printer journals use a supported DPAPI size and round-trip actual protected bytes',windows,async t=>{
 const root=await temporary(t);assert.ok(MAX_STATION_PRINT_STATE_BYTES<=16*1024*1024);for(const kind of ['hub','agent']){const directory=path.join(root,kind),store=await createStationPrintStore({directory,kind}),id='00000000-0000-4000-8000-000000000002';await store.update(s=>{s.stations[id]={syntheticMarker:'SYNTHETIC Windows DPAPI '+kind};});await store.idle();const bytes=await readFile(path.join(directory,'state.protected.json'),'utf8');assert.equal(bytes.includes('SYNTHETIC Windows DPAPI'),false);await store.update(()=>{});assert.equal(await readFile(path.join(directory,'state.protected.json'),'utf8'),bytes);const reopened=await createStationPrintStore({directory,kind});assert.deepEqual(reopened.read(),store.read());}
});
test('the full native Windows counter starts with real protected storage and sharing disabled',windows,async t=>{
 const root=await temporary(t,false),store=await createStore({directory:path.join(root,'Business')}),calls={printers:0,firewall:0},server=await createAppServer({store,networkOptions:{directory:path.join(root,'Network'),hosts:()=>[],printer:{async listPrinters(){calls.printers++;return [];},async printZpl(){throw Error('A physical printer must not be used');}},async allowFirewall(){calls.firewall++;throw Error('A real firewall must not be used');}}});
 t.after(async()=>{await server.storeNetworkRuntime.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await rm(root,{recursive:true,force:true});});server.listen(0,'127.0.0.1');await once(server,'listening');await server.storeNetworkRuntime.onListening();const base='http://127.0.0.1:'+server.address().port;assert.notEqual(server.address().port,4173);assert.notEqual(server.address().port,4174);const health=await fetch(base+'/api/health').then(r=>r.json());assert.equal(health.version,APP_VERSION);const state=await fetch(base+'/api/session').then(r=>r.json());assert.equal(state.app,'shipsimple');assert.equal(state.station.name,'Register 1');assert.equal(state.station.shared,false);assert.equal(server.storeNetworkRuntime.service.publicState().mode,'standalone');assert.deepEqual(calls,{printers:0,firewall:0});
});
