import {createAppServer} from '../server.mjs';
import {createApi} from '../lib/api.mjs';
import {createSecurity,hashPin,readJson} from '../lib/security.mjs';
import {createCarrierCloseoutApi} from '../lib/carrier-closeout-api.mjs';
import {closeoutFixture} from './carrier-closeout-fixture.mjs';
export async function closeoutServerFixture({port=0,seed=true,...options}={}){
  const f=await closeoutFixture(options);if(seed){await f.addJob({count:2});await f.addJob({carrier:'fedex'});}const pinHash=await hashPin('824691');await f.store.update(s=>{s.managerPinHash=pinHash;});
  const security=createSecurity({store:f.store,now:f.now}),closeout=createCarrierCloseoutApi({store:f.store,security,getShipmentStore:async()=>f.shipmentStore,withShipmentLock:f.withShipmentLock,verifyPaidShipment:f.verifyPaidShipment,closeoutStore:f.storage,memory:true,fetchImpl:f.fetchImpl,now:f.now}),api=createApi({store:f.store,security,now:f.now,fetchImpl:async()=>{throw Error('Unexpected provider request from QA main API');},printer:{listPrinters:async()=>[],printZpl:async()=>{throw Error('Physical printing is forbidden');},createTestLabel:()=>''}});
  const handler=async(req,res,url,context)=>{
    if(url.pathname==='/api/closeout-qa'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true,posts:f.posts(),pickupPosts:f.pickupPosts(),records:f.storage.snapshot(),calls:f.calls.map(c=>({url:c.url,method:c.method}))}));return true;}
    if(url.pathname.startsWith('/api/carrier-closeout')){context.session.counterPermissionCheck=async permission=>{if(permission==='owner')security.requireManager(context.session);return permission==='owner'?{kind:'owner',name:'Owner'}:{kind:'disabled'};};context.session.counterPermissionCheckNow=permission=>{if(permission==='owner')security.requireManager(context.session);return permission==='owner'?{kind:'owner',name:'Owner'}:{kind:'disabled'};};return closeout.handle(req,res,url,context.session,req.method==='POST'?await readJson(req):{});}
    return api(req,res,url,context);
  };
  const server=await createAppServer({store:f.store,security,apiHandler:handler,fetchImpl:async()=>{throw Error('External access forbidden in closeout QA');}});await new Promise(resolve=>server.listen(port,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;let cookie='',csrf='';
  const request=async(path,payload,{method=payload===undefined?'GET':'POST',headers={}}={})=>{const response=await fetch(base+path,{method,headers:{cookie,...(method==='GET'?{}:{origin:base,'Content-Type':'application/json','X-CSRF-Token':csrf}),...headers},...(method==='GET'?{}:{body:JSON.stringify(payload??{})})});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const body=(response.headers.get('content-type')||'').includes('application/pdf')?Buffer.from(await response.arrayBuffer()):await response.json();if(body.csrfToken)csrf=body.csrfToken;return {status:response.status,body,headers:response.headers};};await request('/api/session');return {...f,server,base,request,security,closeout};
}
