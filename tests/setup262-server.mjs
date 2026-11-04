// Genuine first-run QA: production disk bootstrap, Windows DPAPI and default staff policy.
// The only replacements deny outside services, physical devices and address downloads.
import {mkdtemp,mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {requireTestStorageScope,assertTestStoragePath} from '../lib/test-storage-scope.mjs';
requireTestStorageScope();
const appRoot=path.resolve(process.env.STARTUP262_APP_ROOT||fileURLToPath(new URL('..',import.meta.url)));

if(process.platform!=='win32')throw Error('This regression needs the real Windows protected store.');
const root=await mkdtemp(path.join(tmpdir(),'ShipSimple-setup262-'));
assertTestStoragePath(root);process.env.LOCALAPPDATA=path.join(root,'LocalAppData');assertTestStoragePath(process.env.LOCALAPPDATA);await mkdir(process.env.LOCALAPPDATA,{recursive:true});
const {createAppServer,desktopStorageOptions}=await import(pathToFileURL(path.join(appRoot,'server.mjs')).href);
const {createWindowsCipher}=await import(pathToFileURL(path.join(appRoot,'lib/store.mjs')).href);
const cipher=createWindowsCipher(),nodes=[],requests=[],counts={external:0,printers:0,prints:0,firewall:0,addressDownloads:0};
const tracked=['server.mjs','lib/api.mjs','lib/setup-guide.mjs','lib/setup-guide-api.mjs','lib/staff.mjs','lib/staff-permissions.mjs','lib/store.mjs','dist/connected.mjs','dist/counter.mjs','dist/setup-guide-ui.mjs','dist/setup-guide-ui.css','dist/staff-entry.mjs','dist/staff-entry.css','dist/staff-ui.mjs','dist/staff-ui.css','dist/readiness-ui.mjs','dist/simple-counter.css','dist/checkout.mjs','dist/printer-choice-core.mjs','lib/printer.mjs'];
const hashes=async()=>Object.fromEntries(await Promise.all(tracked.map(async file=>[file,createHash('sha256').update(await readFile(path.join(appRoot,file))).digest('hex')]))),startupSources=await hashes();
const deniedFetch=async()=>{counts.external++;throw Error('First-run QA blocks outside services.');};
const printer={async listPrinters(){counts.printers++;return [
 {name:'Synthetic Zebra ZD421 ZPL 203',driverName:'ZDesigner ZD421 203 dpi ZPL',portName:'USB001',status:'Normal',dpi:203,isZebra:true,model:'ZD421'},
 {name:'Synthetic Zebra ZD421 ZPL 300',driverName:'ZDesigner ZD421 300 dpi ZPL',portName:'USB002',status:'Normal',dpi:300,isZebra:true,model:'ZD421'},
 {name:'Synthetic Zebra ZD421 EPL',driverName:'ZDesigner ZD421 203 dpi EPL',portName:'USB003',status:'Normal',dpi:203,isZebra:true,model:'ZD421'},
 {name:'Synthetic Zebra unknown DPI',driverName:'ZDesigner ZD421 ZPL',portName:'USB004',status:'Normal',dpi:null,isZebra:true,model:'ZD421'},
 {name:'Synthetic Microsoft Print to PDF',driverName:'Microsoft Print To PDF',portName:'PORTPROMPT:',status:'Normal',dpi:null,isZebra:false,model:null}
 ];},async printZpl(){counts.prints++;throw Error('First-run QA cannot print.');},async printRaw(){counts.prints++;throw Error('First-run QA cannot print.');}};
const apiOptions={fetchImpl:deniedFetch,postageReferenceAutoRefresh:false,localAddressDirectory:null,addressDatabaseSetupService:{status:async()=>({phase:'unavailable',message:'No downloads in first-run QA.'}),start(){counts.addressDownloads++;throw Error('No address download in first-run QA.');},close(){}}};
const networkOptions={printer,hosts:()=>[],allowFirewall:async()=>{counts.firewall++;throw Error('QA cannot change firewall rules.');}};
async function list(folder,prefix=''){let values=[];for(const entry of await readdir(folder,{withFileTypes:true})){const relative=path.join(prefix,entry.name),target=path.join(folder,entry.name);if(entry.isSymbolicLink())throw Error('A QA path contains a symlink.');if(entry.isDirectory())values.push(...await list(target,relative));else values.push(relative);}return values;}
async function settings(node){try{const envelope=JSON.parse(await readFile(path.join(node.directory,'settings.protected.json'),'utf8')),data=JSON.parse(await cipher.decrypt(envelope.ciphertext));return {configured:data.settings.configured,hasPin:!!data.managerPinHash,progress:data.setupGuide||null,settingsCipher:envelope.cipher};}catch(error){if(error.code==='ENOENT')return {configured:false,hasPin:false,progress:null,settingsCipher:null};throw error;}}
async function boot(node){
 const storage=desktopStorageOptions({localAppData:path.dirname(node.directory)});
 const server=await createAppServer({...storage,storeOptions:{...storage.storeOptions,directory:node.directory},fetchImpl:deniedFetch,apiOptions:{...storage.apiOptions,...apiOptions},networkOptions:{...storage.networkOptions,...networkOptions}});
 const original=server.listeners('request')[0];server.removeListener('request',original);
 server.on('request',async(req,res)=>{
  const route=req.url?.split('?')[0];
  if(route==='/api/setup262/status'){
   const value={diskProtected:true,realStoreTouched:false,defaultStaffPolicy:true,kind:node.kind,root,directory:node.directory,freshProof:node.freshProof,...await settings(node),files:await list(node.directory),counts,requests,startupSources,currentSources:await hashes()};res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(value));return;
  }
  if(req.method==='POST'&&['/api/setup262/shutdown','/api/setup262/restart'].includes(route)&&node.browserReleaseToken&&req.headers['x-shipsimple-browser-release']!==node.browserReleaseToken){res.writeHead(409,{'Content-Type':'application/json'});res.end(JSON.stringify({code:'QA_RELEASE_MISMATCH'}));return;}
  if(route==='/api/setup262/shutdown'&&req.method==='POST'){res.writeHead(200,{'Content-Type':'application/json'});res.end('{"stopping":true}');setTimeout(()=>stop().then(()=>process.exit(0)),50);return;}
  if(route==='/api/setup262/restart'&&req.method==='POST'){res.writeHead(200,{'Content-Type':'application/json'});res.end('{"reopeningProtectedStore":true}');setTimeout(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await server.closeResources();await boot(node);},75);return;}
  if(route.startsWith('/api/'))requests.push({kind:node.kind,method:req.method,path:route});return original(req,res);
 });
 server.listen(node.port||0,'127.0.0.1');await once(server,'listening');await server.startupPromise;
 const port=server.address().port;if([4173,4174,4175].includes(port))throw Error('Production ports are forbidden in QA.');
 Object.assign(node,{server,port,origin:'http://127.0.0.1:'+port});
 const html=await fetch(node.origin+'/').then(response=>response.text()),token=html.match(/<meta name="shipsimple-release" content="([^"]+)"/);if(server.releaseIdentity&&!token)throw Error('The strict production bootstrap did not stamp its original HTML release.');node.browserReleaseToken=token?.[1]||null;
}
for(const kind of ['fresh','recovery','failure','join']){
 const directory=kind==='fresh'?path.join(process.env.LOCALAPPDATA,'ShipSimple'):path.join(root,kind+'PC','ShipSimple');
 let before;try{before=await readdir(directory);}catch(error){if(error.code!=='ENOENT')throw error;before=null;}
 if(before!==null)throw Error('A first-run fixture must start from a nonexistent store.');
 const node={kind,directory,freshProof:{directoryAbsentBeforeBoot:true,staffSeeded:false,ownerSeeded:false,settingsSeeded:false,identityPolicyOverridden:false,customApi:false}};
 await boot(node);nodes.push(node);
}
async function stop(){for(const {server} of nodes){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await server.closeResources();}}
const metadata={actualFullApp:true,diskProtected:true,realStoreTouched:false,defaultStaffPolicy:true,root,appRoot,pid:process.pid,runtime:process.execPath,nodes:nodes.map(({server,...rest})=>rest),startupSources};
await mkdir('output/playwright',{recursive:true});await writeFile('output/playwright/setup262-fixture.json',JSON.stringify(metadata,null,2));console.log(JSON.stringify(metadata));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>stop().then(()=>process.exit(0)));
