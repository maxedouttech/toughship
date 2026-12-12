import {randomUUID} from 'node:crypto';
import {lstat,mkdtemp,mkdir,readFile,realpath,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {assertOriginalDirectoryProof,directoryIdentity} from './ShipSimple/lib/directory-acl-proof.mjs';
import {TEST_STORAGE_FORMAT,TEST_STORAGE_MODE,TEST_STORAGE_PREFIX,requireTestStorageScope} from './ShipSimple/lib/test-storage-scope.mjs';

export const version='3.7.2',port=4215,origin='http://127.0.0.1:'+port;
export const features='stripe-sandbox, stripe-register-fixture';
// The protected data and browser profile are bound to this original install path.
export const profileFolder='Test Profile '+version;
export const home=path.dirname(fileURLToPath(import.meta.url));
const preload=path.join(home,'demo-preload.mjs');
const profileFile=path.join(home,'profile.json');
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const same=(left,right)=>typeof left==='string'&&typeof right==='string'&&left.toLowerCase()===right.toLowerCase();

async function checkInstall(){
  if(process.platform!=='win32'||path.basename(home)!==profileFolder||!same(await realpath(home),home))throw Error('Open this launcher from the separate '+profileFolder+' folder.');
  const bundledRuntime=path.join(home,'ShipSimple','runtime','node.exe');
  if(!same(await realpath(bundledRuntime),bundledRuntime)||!same(bundledRuntime,process.execPath))throw Error('Use the runtime bundled with this demo.');
  const manifest=JSON.parse(await readFile(path.join(home,'ShipSimple','package.json'),'utf8'));
  if(manifest.name!=='shipsimple-counter'||manifest.version!==version)throw Error('The correct ShipSimple Windows release is required in this demo folder.');
}

export async function readProfile({initialize=false}={}){
  await checkInstall();
  let raw;
  try{
    const info=await lstat(profileFile);
    if(!info.isFile()||info.isSymbolicLink()||info.size>16384||!same(await realpath(profileFile),profileFile))throw Error('The Stripe demo profile file changed.');
    raw=await readFile(profileFile,'utf8');
  }
  catch(error){
    if(error.code!=='ENOENT'||!initialize)throw error;
    const homeIdentity=directoryIdentity(await lstat(home,{bigint:true}));
    assertOriginalDirectoryProof(home,homeIdentity);
    const root=await mkdtemp(path.join(home,TEST_STORAGE_PREFIX));
    const identity=directoryIdentity(await lstat(root,{bigint:true}));
    assertOriginalDirectoryProof(root,identity);
    const {restrictWindowsDirectory}=await import('./ShipSimple/lib/store.mjs');
    await restrictWindowsDirectory(root,{expectedIdentity:identity});
    assertOriginalDirectoryProof(root,identity);
    for(const folder of ['LocalAppData','Roaming','Temp']){
      await mkdir(path.join(root,folder),{mode:0o700});
      assertOriginalDirectoryProof(root,identity);
    }
    const descriptor={format:TEST_STORAGE_FORMAT,nonce:randomUUID(),root,identity,marker:path.join(root,'.shipsimple-test-scope.json'),preload};
    raw=JSON.stringify(descriptor);
    await writeFile(descriptor.marker,raw,{flag:'wx',mode:0o600});
    assertOriginalDirectoryProof(root,identity);
    await writeFile(profileFile,raw,{flag:'wx',mode:0o600});
  }
  const scope=JSON.parse(raw);
  if(scope.format!==TEST_STORAGE_FORMAT||!uuid.test(scope.nonce)||!same(path.dirname(scope.root),home)||
    !/^shipsimple-test-run-[a-z0-9]+$/i.test(path.basename(scope.root))||!same(scope.preload,preload)||
    !same(scope.marker,path.join(scope.root,'.shipsimple-test-scope.json')))throw Error('The Stripe demo profile is out of place.');
  assertOriginalDirectoryProof(scope.root,scope.identity);
  const marker=await checkOwnedProfilePath(scope,'.shipsimple-test-scope.json','file');
  if(await readFile(marker,'utf8')!==raw)throw Error('The Stripe demo profile marker does not match.');
  const inherited=process.env.SHIPSIMPLE_TEST_SCOPE;
  if(inherited!==undefined&&(inherited!==raw||requireTestStorageScope().nonce!==scope.nonce))throw Error('Start this demo from its own launcher.');
  return {raw,scope};
}

export async function checkOwnedProfilePath(scope,name,kind,{allowMissing=false}={}){
  assertOriginalDirectoryProof(scope.root,scope.identity);
  if(!/^[A-Za-z0-9.-]+$/.test(name)||name==='.'||name==='..')throw Error('The Stripe demo requires an owned path.');
  const target=path.join(scope.root,name);
  let info;
  try{info=await lstat(target);}catch(error){if(allowMissing&&error.code==='ENOENT')return target;throw error;}
  if(info.isSymbolicLink()||!same(await realpath(target),target)||
    (kind==='file'?!info.isFile():!info.isDirectory()))throw Error('The Stripe demo data path changed.');
  assertOriginalDirectoryProof(scope.root,scope.identity);
  return target;
}

export function demoEnvironment({raw,scope}){
  return {...process.env,SHIPSIMPLE_TEST_MODE:TEST_STORAGE_MODE,SHIPSIMPLE_TEST_SCOPE:raw,
    LOCALAPPDATA:path.join(scope.root,'LocalAppData'),APPDATA:path.join(scope.root,'Roaming'),
    TEMP:path.join(scope.root,'Temp'),TMP:path.join(scope.root,'Temp'),
    NODE_OPTIONS:'--import='+JSON.stringify(pathToFileURL(preload).href)};
}

export async function verifyHealth(scope){
  let response;
  try{response=await fetch(origin+'/api/health',{redirect:'error',signal:AbortSignal.timeout(1000)});}catch{return null;}
  if(response.headers.get('x-shipsimple-test-profile')!==scope.nonce||
    response.headers.get('x-shipsimple-test-features')!==features)throw Error('Port '+port+' is already in use by another app.');
  const details=await response.json();
  if(!response.ok||details.app!=='shipsimple'||details.version!==version)throw Error('The Stripe demo is not running ShipSimple '+version+'.');
  return details;
}
