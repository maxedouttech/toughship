import {once} from 'node:events';
import {origin,port,readProfile,version} from './demo-profile-config.mjs';
import {requireTestStorageScope,testChildEnvironment} from './ShipSimple/lib/test-storage-scope.mjs';
import {createStripeSandboxFetch} from './stripe-sandbox-transport.mjs';

const scope=requireTestStorageScope();
await readProfile();
testChildEnvironment();
const {createAppServer,desktopStorageOptions}=await import('./ShipSimple/server.mjs');
const storage=desktopStorageOptions();
const server=await createAppServer({
  ...storage,
  apiOptions:{...storage.apiOptions,stripeTestOnly:true,postageReferenceAutoRefresh:false},
  securityOptions:{cookieName:'shipsimple_stripe_demo_2442'},
  fetchImpl:createStripeSandboxFetch()
});
server.prependListener('request',(req,res)=>{
  if(req.method==='GET'&&req.url==='/api/health'){
    res.setHeader('X-ShipSimple-Test-Profile',scope.nonce);
    res.setHeader('X-ShipSimple-Test-Features','stripe-sandbox');
  }
});
const listening=once(server,'listening');
server.listen(port,'127.0.0.1');
await listening;
console.log('Isolated ShipSimple '+version+' Stripe demo ready at '+origin+'.');
