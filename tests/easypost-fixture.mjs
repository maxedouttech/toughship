import {fixturePaymentLedger} from './register-test-ledger.mjs';
// Entirely synthetic provider/printer fixture. No network, disk or postage.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createAppServer} from '../server.mjs';
import {createApi} from '../lib/api.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createSecurity} from '../lib/security.mjs';

export const testKey='EZTK_SYNTHETIC_EASYPOST_TEST_KEY_ONLY';
export const liveKey='EZAK_SYNTHETIC_EASYPOST_LIVE_KEY_ONLY';
export const accountIds={fedex:'ca_fedexfixture0001',ups:'ca_upsfixture000001'};
export const settings={businessName:'ISOLATED TEST COUNTER',origin:{streetLines:['1 Test Store Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact:{name:'Test Store',company:'',phone:'2095550100',email:''}},markupPercent:'20',flatFee:'0.00',configured:true,pickupMethod:'dropoff'};
export const recipientContact={name:'Test Recipient',company:'',phone:'2125550101',email:''};
export const sender={name:'Test Customer',phone:'2095550102',address:{streetLines:['5 Test Return Street'],city:'Turlock',state:'CA',postalCode:'95380',countryCode:'US'}};
export const packageDetails={country:'US',destination:'10001',destinationCity:'New York',destinationState:'NY',destinationStreet:'2 Test Receiving Street',destinationStreet2:'',weightLb:'2',weightOz:'8',length:'12',width:'9',height:'6',shipDate:'2099-01-02',addressType:'residential',packaging:'own',declaredValue:'',signature:'none',contents:'',recipientContact,sender};
export const boxes=[{weightLb:'2',weightOz:'8',length:'12',width:'9',height:'6',declaredValue:''},{weightLb:'5',weightOz:'0',length:'18',width:'13',height:'10',declaredValue:''}];
export const readyPrinter={name:'ISOLATED Fixture ZD421',driverName:'ZDesigner ZD421-203dpi ZPL',portName:'TEST ONLY',dpi:203,isZebra:true,model:'ZD421'};
export const shipping={printerName:readyPrinter.name,dpi:203,widthInches:4,heightInches:6,enabledCarriers:['fedex','ups'],verifiedAt:'2099-01-01'};
const copy=v=>structuredClone(v);
const json=value=>new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});

export function createEasyPostFixture(options={}){
  const objects=new Map(),calls=[];let counter=0,buyCount=0,labelCount=0;
  const selectedAccounts=options.accountIds||accountIds,names={fedex:'FedEx',ups:'UPS',usps:'USPS',dhl:'DHLExpress'},types={fedex:'FedexAccount',ups:'UpsAccount',usps:'UspsAccount',dhl:'DhlExpressAccount'};
  const environment=options.environment||'production',providerMode=environment==='sandbox'?'test':'production';
  const service=carrier=>options.services?.[carrier]||({fedex:'FEDEX_GROUND',ups:'Ground',usps:'Priority',dhl:'ExpressWorldwide'}[carrier]);
  const rate=(carrier,index=0)=>({id:`rate_fixture${String(++counter).padStart(8,'0')}`,mode:providerMode,carrier:names[carrier],carrier_account_id:selectedAccounts[carrier],service:service(carrier),currency:'USD',rate:index?'40.00':'100.00',delivery_days:3});
  const fetchImpl=async(url,init={})=>{
    const target=new URL(url);calls.push({url:target.href,method:init.method||'GET',...(init.body?{body:JSON.parse(init.body)}:{})});
    if(target.hostname.startsWith('easypost-files.')){
      assert.equal(init.headers?.Authorization,undefined);assert.equal(init.redirect,'error');labelCount++;
      if(options.labelFailure)throw Error('Synthetic label download interruption');
      if(options.labelImages?.[target.pathname.split('/').at(-1)])return new Response(options.labelImages[target.pathname.split('/').at(-1)],{status:200,headers:{'content-type':'image/png'}});
      if(target.pathname.endsWith('.png')&&options.postagePng)return new Response(options.postagePng,{status:200,headers:{'content-type':'image/png'}});
      if(target.pathname.endsWith('.pdf')&&options.documentPdf)return new Response(options.documentPdf,{status:200,headers:{'content-type':'application/pdf'}});
      const box=target.pathname.match(/box(\d+)\.zpl$/)?.[1]||'1';return new Response(`^XA^PW812^LL1218^FO20,20^FDISOLATED TEST BOX ${box} - NOT POSTAGE^FS^PQ1^XZ`,{status:200});
    }
    assert.equal(target.origin,'https://api.easypost.com');assert.equal(init.redirect,'error');assert.equal(init.headers.Authorization,`Basic ${Buffer.from(`${environment==='sandbox'?testKey:liveKey}:`).toString('base64')}`);
    const route=target.pathname.replace(/^\/v2/,'');
    if(route.startsWith('/carrier_accounts')){
      const accounts=Object.entries(selectedAccounts).map(([carrier,id])=>({id,type:types[carrier],billing_type:'carrier',description:`Test ${carrier}`,credentials:{VERY_PRIVATE:'NEVER EXPOSE THIS'},test_credentials:{SECRET:'NO'}}));
      accounts.push({id:'ca_defaultfixture01',type:'UpsDapAccount',billing_type:'easypost',description:'UPS Default',credentials:{SECRET:'NO'}});
      if(options.accountMutation)accounts.forEach(options.accountMutation);
      const id=route.split('/')[2];return json(id?accounts.find(a=>a.id===id)||{}:accounts);
    }
    if(init.method==='POST'&&['/shipments','/orders'].includes(route)){
      const kind=route==='/orders'?'order':'shipment',body=JSON.parse(init.body)[kind],carrier=Object.keys(selectedAccounts).find(c=>selectedAccounts[c]===body.carrier_accounts[0]);assert.ok(carrier);
      const root={...copy(body),id:`${kind==='order'?'order':'shp'}_fixture${String(++counter).padStart(8,'0')}`,mode:providerMode};
      if(kind==='order')root.shipments=body.shipments.map(child=>({...copy(child),id:`shp_fixture${String(++counter).padStart(8,'0')}`,mode:providerMode,to_address:copy(body.to_address),from_address:copy(body.from_address),return_address:copy(body.return_address),rates:[],selected_rate:null,postage_label:null,tracking_code:null}));
      else Object.assign(root,{selected_rate:null,postage_label:null,tracking_code:null});
      root.rates=[rate(carrier)];
      if(options.rateMutation)options.rateMutation(root,carrier);
      objects.set(root.id,{root,carrier,kind});return json(root);
    }
    const objectId=route.split('/')[2],entry=objects.get(objectId);
    if(route.endsWith('/refund'))return json({id:route.split('/').at(-2),object:'Shipment',refund_status:options.refunded?'refunded':'submitted',...options.refundReply});
    if(!entry)throw Error('Unexpected synthetic provider URL '+target.pathname);
    if(route.endsWith('/buy')){
      buyCount++;if(options.buyGate)await options.buyGate;
      if(options.buyFailure)throw Error('Synthetic purchase response lost');
      const root=entry.root,children=entry.kind==='order'?root.shipments:[root];
      children.forEach((child,index)=>{child.selected_rate=entry.kind==='order'?{...rate(entry.carrier,index+1),rate:index?'60.00':'40.00'}:copy(root.rates[0]);child.tracking_code=`TEST-${entry.carrier.toUpperCase()}-BOX-${index+1}`;child.postage_label={label_size:'4x6',label_resolution:203,label_zpl_url:`https://easypost-files.s3.us-west-2.amazonaws.com/files/postage_label/20990102/box${index+1}.zpl`};});
      if(options.purchaseMutation)options.purchaseMutation(root,entry.carrier);
      if(options.buyFailureAfterAccepted)throw Error('Synthetic accepted purchase response lost');
      return json(root);
    }
    if(options.readMutation)options.readMutation(entry.root,entry.carrier);
    return json(entry.root);
  };
  return {fetchImpl,calls,objects,buyCount:()=>buyCount,labelCount:()=>labelCount};
}

export async function easyPostApiFixture(t,options={}){
  const network=createEasyPostFixture(options),clock={value:Date.UTC(2099,0,2,16)},store=createMemoryStore({settings:copy(settings),shipping:{...copy(shipping),...(options.enabledCarriers?{enabledCarriers:options.enabledCarriers}:{})}}),shipmentStore=createMemoryShipmentStore([], {now:()=>clock.value}),security=createSecurity({store,now:()=>clock.value});let prints=0;
  const api=createApi({paymentLedger:options.useRealRegister?undefined:fixturePaymentLedger,store,security,shipmentStore,now:()=>clock.value,fetchImpl:options.providerFetch?options.providerFetch(network):network.fetchImpl,printer:options.printer||{listPrinters:async()=>[readyPrinter],printZpl:async()=>({status:'queued',windowsJobId:++prints}),createTestLabel:()=>''},adapters:Object.fromEntries(['fedex','ups','dhl','usps'].map(carrier=>[carrier,async()=>{throw Error('Direct carrier fallback must never run for EasyPost');}]))});
  const server=await createAppServer({store,security,apiHandler:api});server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));const base=`http://127.0.0.1:${server.address().port}`;let cookie='',csrf='';
  const request=async(path,payload,overrides={})=>{const method=overrides.method||(payload===undefined?'GET':'POST'),response=await fetch(base+path,{method,headers:{cookie,...(method==='GET'?{}:{origin:base,'content-type':'application/json','x-csrf-token':csrf}),...overrides.headers},...(method==='GET'?{}:{body:JSON.stringify(payload??{})})});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const body=await response.json();if(body.csrfToken)csrf=body.csrfToken;return {status:response.status,body,headers:Object.fromEntries(response.headers)};};
  await request('/api/session');assert.equal((await request('/api/setup',{pin:'824691',settings})).status,200);
  const configuration={apiKey:options.environment==='sandbox'?testKey:liveKey,environment:options.environment||'production',carrierAccounts:options.accountIds||accountIds,resaleConfirmed:true,...(options.optionalCarriers?{optionalCarriers:options.optionalCarriers}:{})};
  const configure=()=>request('/api/providers/easypost',configuration);
  const quote=async(details=packageDetails)=>{const response=await request('/api/rates',details);assert.equal(response.status,200,JSON.stringify(response.body));return response;};
  const prepare=async({details=packageDetails,carrier='ups',payload={}}={})=>{const result=await quote(details),q=result.body.quotes.find(q=>q.carrier===carrier);assert.ok(q,JSON.stringify(result.body));const response=await request('/api/shipments/prepare',{quoteId:q.id,recipientContact,contentsAllowed:true,...payload});assert.equal(response.status,200,JSON.stringify(response.body));return response.body;};
  return {...network,store,shipmentStore,security,clock,base,request,configuration,configure,quote,prepare,api,authHeaders:()=>({cookie,csrf}),prints:()=>prints};
}
