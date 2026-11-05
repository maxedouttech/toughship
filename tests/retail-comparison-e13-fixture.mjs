import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {requireTestStorageScope} from '../lib/test-storage-scope.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {releaseToken} from '../lib/release-compatibility.mjs';
import {PRIMARY_STATION_ID as A,SECONDARY_STATION_ID as B} from '../lib/station-context.mjs';
export {A,B};
export const request=value=>({requestId:randomUUID(),...value});
export const gate=()=>{let enter,release;return {entered:new Promise(r=>enter=r),wait:new Promise(r=>release=r),enter:()=>enter(),release:()=>release()};};
export function trustedSession(id=A){const actor={kind:'owner',authenticated:true,name:'SYNTHETIC E13 operator'};return {stationId:id,stationName:id===A?'SYNTHETIC Front':'SYNTHETIC Back',counterActor:actor,counterPermissionCheckNow:()=>actor,counterPermissionCheck:async()=>actor,privateOutputAssertNow:()=>true};}
export async function comparisonFixture({capture='2026-03-15T19:00:00Z',seed=true}={}){
 requireTestStorageScope();let now=Date.parse(capture);const captureAt=now,register=await createRegisterStore({memory:true,now:()=>now}),a=trustedSession(A),b=trustedSession(B);await register.configure(request({expectedRevision:0,taxRules:{products:{exempt:true},packing:{exempt:true},postage:{exempt:true},services:{percent:'8.375'}}}));
 const sales=[],refunds=[];async function sell(when,amountCents=101,quantity=1,who=a){now=Date.parse(when);let cart=await register.createCart(request(),who);for(let n=0;n<quantity;n++)cart=await register.addService(cart.id,request({expectedRevision:cart.revision,name:'SYNTHETIC service '+n,amountCents,taxCategory:'services'}),who);const sale=await register.pay(cart.id,request({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents}),who);sales.push(sale);return sale;}
 async function refund(sale,when,who=b){now=Date.parse(when);const value=await register.refund(sale.id,request({lines:[{lineId:sale.lines[0].id,quantity:1}],method:'cash',reason:'SYNTHETIC original E13 refund'}),who);refunds.push(value);return value;}
 let prior,current,returned;if(seed){prior=await sell('2026-03-03T20:00:00Z',101,3,a);current=await sell('2026-03-10T20:00:00Z',101,2,a);returned=await refund(prior,'2026-03-11T20:00:00Z',b);await sell('2026-03-15T18:00:00Z',404,1,a);}now=captureAt;
 return {register,a,b,sales,refunds,prior,current,returned,captureAt,now:()=>now,setNow:value=>now=typeof value==='number'?value:Date.parse(value),sell,refund,options:{capturedAt:captureAt,timeZone:'America/Los_Angeles',businessName:'SYNTHETIC E13',settingsFingerprint:'1'.repeat(64),station:{id:A,name:a.stationName},authorizeNow:()=>true}};
}
export async function comparisonMainFixture(t){
 const f=await comparisonFixture(),store=createMemoryStore({settings:{configured:true,businessName:'SYNTHETIC E13',origin:{postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles'},markupPercent:20,flatFee:0}}),security=createSecurity({store,now:f.now});await security.setupManager('824691');
 const staffStore=await createStaffStore({memory:true}),staff=createStaffService(staffStore,{now:f.now}),people=[];for(const[name,pin,role]of [['SYNTHETIC A','246810','supervisor'],['SYNTHETIC B','357913','supervisor'],['SYNTHETIC Counter','468024','counter']])people.push({...await staff.savePerson({managerUnlocked:true},request({name,pin,role,active:true})),pin});await staff.configure({managerUnlocked:true},request({expectedRevision:0,enabled:true,autoLockMinutes:0}));
 const effects={outside:0,print:0,email:0};const api=createApi({store,security,now:f.now,registerStore:f.register,staffStore,shipmentStore:createMemoryShipmentStore(),requireStaffIdentity:true,coordinatedBackground:true,fetchImpl:async()=>{effects.outside++;throw Error('Outside E13 call forbidden');},printer:{listPrinters:async()=>[],printZpl:async()=>{effects.print++;throw Error('E13 print forbidden');}},notificationTransport:{mode:'test',verify:async()=>{effects.email++;throw Error('E13 email forbidden');},send:async()=>{effects.email++;throw Error('E13 email forbidden');}}});
 let ownedListener=null;const server=await createAppServer({store,security,apiHandler:api,releaseOptions:{enforceBrowser:true}});t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await api.close();assert.deepEqual(effects,{outside:0,print:0,email:0});if(ownedListener)t.diagnostic('E13_HTTP_CLOSED '+JSON.stringify(ownedListener));});server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;assert.ok(![4173,4174,4175].includes(port));ownedListener={pid:process.pid,address:'127.0.0.1',port,caseName:t.name};t.diagnostic('E13_HTTP_OPEN '+JSON.stringify(ownedListener));const origin='http://127.0.0.1:'+port,r=await fetch(origin+'/api/session'),state=await r.json(),headers={cookie:r.headers.get('set-cookie').split(';')[0],origin,'content-type':'application/json','x-csrf-token':state.csrfToken,'x-shipsimple-browser-release':releaseToken(server.releaseIdentity)};
 const call=async(path,payload,method=payload===undefined?'GET':'POST')=>{const r=await fetch(origin+path,{method,headers,...(payload===undefined?{}:{body:JSON.stringify(payload)}),signal:AbortSignal.timeout(15000)});return {status:r.status,body:await r.json()};};assert.equal((await call('/api/staff/sign-in',{staffId:people[0].id,pin:people[0].pin})).status,200);return {...f,store,security,staff,staffStore,people,effects,call,origin,headers,api};
}
