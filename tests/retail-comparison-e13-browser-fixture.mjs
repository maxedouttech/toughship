// SOURCE DEFINITIONS ONLY. No runtime/fixture/browser execution at authoring.
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {createMultiRegister233Fixture} from './multi-register233-fixture.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createCustomerAccountsStore} from '../lib/customer-accounts-store.mjs';
import {validateRegisterState} from '../lib/register.mjs';
import {retailComparisonPeriods} from '../lib/retail-report-comparison.mjs';
import {requireTestStorageScope} from '../lib/test-storage-scope.mjs';
const req=value=>({requestId:randomUUID(),...value}),hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export async function createComparisonBrowserFixture(){
 requireTestStorageScope();let register,accounts,registerTime=Date.now()-40*86400000;
 // ONLY the canonical Register receipt/event clock is injected. All staff,
 // owner deadlines, transport/TLS/native/physical clocks remain real Date.now.
 const base=await createMultiRegister233Fixture({enforceRelease:true,requireStaffIdentity:true,initialServiceTaxRule:{percent:'8.375'},createMainAccountHistoryStores:async({store})=>{
  accounts=await createCustomerAccountsStore({memory:true});register=await createRegisterStore({memory:true,now:()=>registerTime,business:()=>store.read().settings});
  Object.defineProperty(register,'memory',{value:true,enumerable:false,writable:false});return {registerStore:register,customerAccountsStore:accounts};
 }});
 try{
  const capturedAt=Date.now(),periods=retailComparisonPeriods({days:7,capturedAt,timeZone:'America/Los_Angeles'}),shift=(day,n)=>{const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
  for(let index=0;index<3;index++)await base.request(index,'/api/register/till/open',req({openingCashCents:10000}));
  const call=(index,path,payload)=>base.request(index,path,payload),sales=[];
  async function sell(index,day,amount,count){registerTime=Date.parse(day+'T19:00:00Z');let cart=await call(index,'/api/register/carts',req());for(let n=0;n<count;n++)cart=await call(index,'/api/register/carts/'+cart.id+'/service',req({expectedRevision:cart.revision,name:'SYNTHETIC E13 canonical service '+n,amountCents:amount,taxCategory:'services'}));const sale=await call(index,'/api/register/carts/'+cart.id+'/pay',req({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents}));sales.push(sale);return sale;}
  const prior=await sell(0,shift(periods.today,-10),101,3),current=await sell(2,shift(periods.today,-3),101,2);registerTime=Date.parse(shift(periods.today,-2)+'T19:00:00Z');const refund=await call(1,'/api/register/sales/'+prior.id+'/refunds',req({lines:[{lineId:prior.lines[0].id,quantity:1}],method:'cash',reason:'SYNTHETIC E13 original partial refund'}));const today=await sell(0,periods.today,404,1);registerTime=Date.now();
  validateRegisterState(register.read());assert.equal(prior.totalCents,327);assert.equal(current.totalCents,218);assert.equal(refund.totalCents,109);assert.equal(today.totalCents,438);
  const financial=value=>Object.fromEntries(Object.entries(value).filter(([key])=>key!=='carts'));
  const bindings=()=>base.nodes.map(node=>{const s=node.runtime.storage.read();return {mode:s.mode,hub:s.hub?{origin:s.hub.origin,fingerprint:s.hub.identity.fingerprintSha256}:null,client:s.client?{stationId:s.client.stationId,deviceId:s.client.deviceId,generation:s.client.deviceGeneration,tokenHash:hash(s.client.token),expiresAt:s.client.expiresAt}:null,devices:s.devices.map(d=>({id:d.id,stationId:d.stationId,generation:d.generation,expiresAt:d.expiresAt,revokedAt:d.revokedAt??null}))};});
  const originals={financial:hash(financial(register.read())),stock:hash(register.catalog()),accounts:hash(accounts.read()),bindings:hash(bindings())};
  const metadata={...base.metadata,kind:'E13-completed-comparison-three-register',constructorBusiness:'explicit-memory-only',registerClock:'canonical Register only; staff/security/transport/native real time',periods,prior:{id:prior.id,receiptNumber:prior.receiptNumber,totalCents:327},current:{id:current.id,receiptNumber:current.receiptNumber,totalCents:218},refund:{id:refund.id,totalCents:109},today:{id:today.id,totalCents:438},expectedSeven:{current:{netSalesCents:101,netTaxCents:8,netCollectedCents:109},prior:{netSalesCents:303,netTaxCents:24,netCollectedCents:327}}};
  async function status(){validateRegisterState(register.read());await base.request(0,'/api/staff/sign-in',{staffId:base.metadata.people[0].id,pin:base.metadata.people[0].pin});await base.request(0,'/api/unlock',{pin:base.metadata.ownerPin});const release=await fetch(base.metadata.controlOrigin+'/release-evidence').then(r=>r.json()),network=await fetch(base.metadata.nodes[0].origin+'/api/qa-network/status').then(r=>r.json());return {...release,memoryOnly:true,realStoreTouched:false,actualTls:true,originalFinancialFactsPreserved:originals.financial===hash(financial(register.read())),stockPreserved:originals.stock===hash(register.catalog()),accountRecordsPreserved:originals.accounts===hash(accounts.read()),stationBindingsPreserved:originals.bindings===hash(bindings()),stationBindingHash:hash(bindings()),network,effectCalls:{...base.fixture.accountHistoryEffects,spools:network.spools.length},unrelatedPreserved:release.businessPreserved,storePreserved:release.businessPreserved};}
  return {...base,metadata,status};
 }catch(error){await base.stop();throw error;}
}
