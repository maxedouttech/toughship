import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {lstat,open,readFile,rename,unlink} from 'node:fs/promises';
import {checkOwnedProfilePath,features,origin,port,readProfile,version} from './demo-profile-config.mjs';
import {requireTestStorageScope,testChildEnvironment} from './ShipSimple/lib/test-storage-scope.mjs';
import {createStripeRegisterFixture,demoStripeRegisterConfig} from './stripe-register-fixture.mjs';

const scope=requireTestStorageScope();
await readProfile();
testChildEnvironment();
const fixtureName='stripe-demo-reader.json',maxFixtureBytes=1024*1024;
async function readDemoReader(){
  try{
    const file=await checkOwnedProfilePath(scope,fixtureName,'file');
    if((await lstat(file)).size>maxFixtureBytes)throw Error('The demo reader history is too large.');
    return JSON.parse(await readFile(file,'utf8'));
  }catch(error){
    if(error.code!=='ENOENT')throw error;
  }
}
async function saveDemoReader(value){
  const content=JSON.stringify(value);
  if(Buffer.byteLength(content)>maxFixtureBytes)throw Error('The demo reader history is full.');
  const tempName='stripe-demo-'+randomUUID()+'.tmp';
  const temporary=await checkOwnedProfilePath(scope,tempName,'file',{allowMissing:true});
  const file=await open(temporary,'wx',0o600);
  try{
    try{await file.writeFile(content,'utf8');await file.sync();}
    finally{await file.close();}
    const target=await checkOwnedProfilePath(scope,fixtureName,'file',{allowMissing:true});
    await checkOwnedProfilePath(scope,tempName,'file');
    await rename(temporary,target);
  }finally{
    try{await unlink(await checkOwnedProfilePath(scope,tempName,'file'));}
    catch(error){if(error.code!=='ENOENT')throw error;}
  }
}
const {createAppServer,desktopStorageOptions}=await import('./ShipSimple/server.mjs');
const storage=desktopStorageOptions();
const server=await createAppServer({
  ...storage,
  apiOptions:{...storage.apiOptions,stripeTestOnly:true,stripeDemoRegisterConfig:demoStripeRegisterConfig,
    postageReferenceAutoRefresh:false,commissioningMode:'rehearsal'},
  securityOptions:{cookieName:'shipsimple_stripe_demo_2443'},
  fetchImpl:createStripeRegisterFixture({savedState:await readDemoReader(),save:saveDemoReader})
});
server.prependListener('request',(req,res)=>{
  if(req.method==='GET'&&req.url==='/api/health'){
    res.setHeader('X-ShipSimple-Test-Profile',scope.nonce);
    res.setHeader('X-ShipSimple-Test-Features',features);
  }
});
const listening=once(server,'listening');
server.listen(port,'127.0.0.1');
await listening;
console.log('Isolated ShipSimple '+version+' Stripe demo ready at '+origin+'.');
