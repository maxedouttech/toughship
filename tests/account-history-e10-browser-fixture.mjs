import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {createMultiRegister233Fixture} from './multi-register233-fixture.mjs';
import {createCustomerAccountsStore} from '../lib/customer-accounts-store.mjs';
import {createCustomerAccounts,validateCustomerAccountsSnapshot,validateCustomerAccountsRegisterLinks} from '../lib/customer-accounts.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {validateRegisterState} from '../lib/register.mjs';
import {requireTestStorageScope} from '../lib/test-storage-scope.mjs';

const req=value=>({requestId:randomUUID(),...value}),hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const financial=state=>Object.fromEntries(Object.entries(state).filter(([key])=>key!=='carts'));
export async function createAccountHistoryBrowserFixture({largeHistory=false}={}){
 requireTestStorageScope();assert.equal(typeof largeHistory,'boolean');let register,storage;
 const base=await createMultiRegister233Fixture({enforceRelease:true,requireStaffIdentity:true,initialServiceTaxRule:{percent:'8.375'},createMainAccountHistoryStores:async({store})=>{
  storage=await createCustomerAccountsStore({memory:true});let accounts;
  register=await createRegisterStore({memory:true,business:()=>store.read().settings,resolveSource:value=>accounts.getChargeForSale(value)});
  // Explicit constructor above selected memory. This immutable test metadata is
  // not a production option, source proof or permission and enters no record.
  Object.defineProperty(register,'memory',{value:true,enumerable:false,writable:false});
  accounts=createCustomerAccounts(storage,{business:()=>store.read().settings,timeZone:()=>store.read().settings.origin.timeZone,getTaxRules:()=>({configured:true,revision:register.publicState().settings.revision,taxRules:register.publicState().settings.taxRules}),getCatalog:()=>register.catalog(),lookupSourcePayment:value=>register.sourcePayment(value),validatePaidSource:value=>register.verifyPaidSource(value),reserveInvoiceStock:(value,session)=>register.reserveInvoiceStock(value,session),lookupInvoiceStock:value=>register.lookupInvoiceStock(value),releaseInvoiceStock:(value,session)=>register.releaseInvoiceStock(value,session)});
  return {registerStore:register,customerAccountsStore:storage};
 }});
 try{
  const call=(path,payload)=>base.request(0,path,payload);await call('/api/register/till/open',req({openingCashCents:10000}));
  const current=await call('/api/customer-accounts');await call('/api/customer-accounts/prices',req({staff:'Synthetic owner',expectedRevision:current.pricingRevision,services:['print-bw','print-color','copy-bw','copy-color','scan'].map(id=>({id,enabled:id==='print-bw',unitPriceCents:id==='print-bw'?101:null}))}));
  // The actual customer API accepts100 characters. An unbroken maximum-length
  // name exercises History heading wrapping without bypassing contact validation.
  const longCustomerName='SYNTHETIC'+'A'.repeat(91);assert.equal(longCustomerName.length,100);
  const customers=[];for(const name of [longCustomerName,'SYNTHETIC History Person B'])customers.push((await call('/api/customer-accounts/customers',req({staff:'Synthetic owner',name,company:'SYNTHETIC shared household',phone:'2095550100',email:'shared-history@example.test',address:'10 Synthetic Shared Street',consentConfirmed:true}))).customer);
  async function invoice(customerId,pages){const input={customerId,items:[{serviceId:'print-bw',pages,copies:1}]},preview=(await call('/api/customer-accounts/invoices/preview',input)).preview;return (await call('/api/customer-accounts/invoices',req({...input,staff:'Synthetic owner',expectedOptionsFingerprint:preview.optionsFingerprint}))).invoice;}
  const invoices=[await invoice(customers[0].id,3),await invoice(customers[1].id,2)],charges=[];for(const row of invoices)charges.push((await call('/api/customer-accounts/invoices/'+row.id+'/payment',req({staff:'Synthetic owner',grossCents:row.totalCents}))).charge);
  const serviceInput={customerId:customers[0].id,serviceId:'print-bw',pages:2,copies:1},servicePreview=(await call('/api/customer-accounts/services/preview',serviceInput)).preview,service=(await call('/api/customer-accounts/services',req({...serviceInput,staff:'Synthetic owner',expectedOptionsFingerprint:servicePreview.optionsFingerprint}))).charge;
  async function pay(sources,extra=false){let cart=await call('/api/register/carts',req());for(const charge of sources)cart=await call('/api/register/carts/'+cart.id+'/source',req({expectedRevision:cart.revision,sourceType:'customer-accounts',sourceId:charge.id}));if(extra)cart=await call('/api/register/carts/'+cart.id+'/service',req({expectedRevision:cart.revision,name:'SYNTHETIC unrelated mixed-receipt line',amountCents:99,taxCategory:'services'}));return call('/api/register/carts/'+cart.id+'/pay',req({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents}));}
  const mixed=await pay(charges,true),serviceSale=await pay([service]);for(const [charge,sale]of [[charges[0],mixed],[charges[1],mixed],[service,serviceSale]])await call('/api/customer-accounts/charges/'+charge.id+'/confirm-payment',{staff:'Synthetic owner',saleId:sale.id});
  const ownLine=mixed.lines.find(line=>line.sourceId===charges[0].id),refund=await call('/api/register/sales/'+mixed.id+'/refunds',req({lines:[{lineId:ownLine.id,quantity:1}],method:'cash',reason:'SYNTHETIC history original source refund'}));
  // The original session allows120 account actions per real60000ms. Initial
  // seeding uses14; the first50 extra invoices use100, then the final55 use110.
  const extraInvoices=[];if(largeHistory)for(let index=0;index<105;index++){if(index===50)await new Promise(resolve=>setTimeout(resolve,60000));extraInvoices.push(await invoice(customers[0].id,1));}
  const validate=()=>{validateRegisterState(register.read());validateCustomerAccountsSnapshot(storage.read());validateCustomerAccountsRegisterLinks(storage.read(),register.read());};validate();
  const binding=()=>base.nodes.map(node=>{const value=node.runtime.storage.read();return {mode:value.mode,hub:value.hub?{origin:value.hub.origin,fingerprint:value.hub.identity.fingerprintSha256}:null,client:value.client?{stationId:value.client.stationId,deviceId:value.client.deviceId,generation:value.client.deviceGeneration,fingerprint:value.client.fingerprintSha256,expiresAt:value.client.expiresAt,tokenHash:hash(value.client.token)}:null,devices:value.devices.map(device=>({id:device.id,stationId:device.stationId,generation:device.generation,expiresAt:device.expiresAt,revokedAt:device.revokedAt??null}))};});const bindingOriginal=hash(binding()),accountsHash=hash(storage.read()),financialHash=hash(financial(register.read())),stockHash=hash(register.catalog()),stationOriginal=await base.request(0,'/api/store-network/state'),events=[];for(const[index,node]of base.nodes.entries())node.server.on('request',request=>{if(request.url.startsWith('/api/')){events.push({station:index,method:request.method,path:request.url});if(events.length>2000)events.shift();}});
  const metadata={...base.metadata,kind:'E10-account-history-three-register',constructorBusiness:'explicit-memory-only',customers,invoices,charges,service,mixed:{id:mixed.id,receiptNumber:mixed.receiptNumber,totalCents:mixed.totalCents,ownLineId:ownLine.id,ownAmountCents:ownLine.totalCents},serviceSale:{id:serviceSale.id,totalCents:serviceSale.totalCents},refund:{id:refund.id,totalCents:refund.totalCents},extraInvoiceIds:extraInvoices.map(row=>row.id),expectedRows:6+extraInvoices.length};
  async function status(){validate();await base.request(0,'/api/staff/sign-in',{staffId:base.metadata.people[0].id,pin:base.metadata.people[0].pin});await base.request(0,'/api/unlock',{pin:base.metadata.ownerPin});const release=await fetch(base.metadata.controlOrigin+'/release-evidence').then(response=>response.json()),network=await fetch(base.metadata.nodes[0].origin+'/api/qa-network/status').then(response=>response.json()),stations=(await base.request(0,'/api/store-network/state')).stations;return {memoryOnly:true,actualTls:true,realStoreTouched:false,...release,unrelatedPreserved:release.businessPreserved,storePreserved:release.businessPreserved,events,network,stations,businessPreserved:release.businessPreserved&&accountsHash===hash(storage.read())&&financialHash===hash(financial(register.read()))&&stockHash===hash(register.catalog()),originalAccountRecordsPreserved:accountsHash===hash(storage.read()),originalFinancialFactsPreserved:financialHash===hash(financial(register.read())),stockPreserved:stockHash===hash(register.catalog()),effectCalls:{...base.fixture.accountHistoryEffects,spools:network.spools.length},stationBindingsPreserved:hash(binding())===bindingOriginal,stationBindingHash:hash(binding())};}
  return {...base,metadata,register,storage,status};
 }catch(error){await base.stop();throw error;}
}
