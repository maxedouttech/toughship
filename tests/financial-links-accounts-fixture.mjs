import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createCustomerAccounts,allocateInvoiceInstallment,initialCustomerAccountsState,COUNTER_SERVICES,validateCustomerAccountsRegisterLinks} from '../lib/customer-accounts.mjs';
import {createCustomerAccountsStore,validateCustomerAccountsSnapshot,MAX_CUSTOMER_ACCOUNTS_PROTECTED_BYTES} from '../lib/customer-accounts-store.mjs';
import {createCustomerAccountsApi} from '../lib/customer-accounts-api.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createMemoryStore} from '../lib/store.mjs';

const baseTime=Date.UTC(2026,9,28,18),itemId='aaaaaaaa-1111-4111-8111-111111111111';
const customerInput=(extra={})=>({requestId:randomUUID(),staff:'QA',name:'Synthetic Customer',company:'QA Company',phone:'2095550100',email:'synthetic@example.test',address:'123 Example Avenue, Modesto CA95354',consentConfirmed:true,...extra});
const taxRules={products:{percent:'10'},packing:{percent:'5'},postage:{exempt:true},services:{percent:'8.25'}};
export async function accountLinksFixture({unitPriceCents=100,productTax='10',trackStock=false,inventory=false,stockHooks={},sourceGate}={}){
  let clock=baseTime,accounts;
  const register=await createRegisterStore({memory:true,now:()=>clock,business:()=>({businessName:'ISOLATED QA',origin:{timeZone:'America/Los_Angeles'}}),resolveSource:async payload=>{const result=await accounts.getChargeForSale(payload);await sourceGate?.(payload,result);return result;}});
  await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules:{...taxRules,products:{percent:productTax}}});
  await register.saveCatalog({requestId:randomUUID(),expectedRevision:0,items:[{id:itemId,name:'QA Product',category:'products',unitPriceCents,barcode:'ACCOUNT-QA',trackStock,stockQuantity:100,reorderPoint:2,active:true}]});
  const storage=await createCustomerAccountsStore({memory:true});
  accounts=createCustomerAccounts(storage,{now:()=>clock,timeZone:()=> 'America/Los_Angeles',business:()=>({businessName:'FROZEN QA BUSINESS',origin:{streetLines:['100 Original Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US'}}),getTaxRules:()=>({configured:register.publicState().configured,revision:register.publicState().settings.revision,taxRules:register.publicState().settings.taxRules}),getCatalog:()=>register.catalog(),lookupSourcePayment:payload=>register.sourcePayment(payload),validatePaidSource:payload=>register.verifyPaidSource(payload),...(inventory?{reserveInvoiceStock:(payload,session)=>stockHooks.reserve?stockHooks.reserve(payload,session,register):register.reserveInvoiceStock(payload,session),lookupInvoiceStock:payload=>register.lookupInvoiceStock(payload),releaseInvoiceStock:(payload,session)=>stockHooks.release?stockHooks.release(payload,session,register):register.releaseInvoiceStock(payload,session)}:{})});
  await accounts.saveServicePrices({requestId:randomUUID(),staff:'Manager',expectedRevision:0,services:COUNTER_SERVICES.map(service=>({id:service.id,enabled:service.id==='print-bw'||service.id==='scan',unitPriceCents:service.id==='print-bw'?25:service.id==='scan'?0:null}))});
  const customer=await accounts.saveCustomer(customerInput());
  const invoice=async(extra={})=>{const input={requestId:randomUUID(),staff:'QA',customerId:customer.id,items:[{catalogItemId:itemId,quantity:1},{serviceId:'print-bw',pages:3,copies:2}],dueDate:'2026-11-28',note:'Synthetic invoice',...extra},preview=await accounts.previewInvoice(input);return accounts.createInvoice({...input,expectedOptionsFingerprint:preview.optionsFingerprint});};
  const payment=(id,grossCents)=>accounts.prepareInvoicePayment(id,{requestId:randomUUID(),staff:'QA',grossCents});
  const cartFor=async charge=>{let cart=await register.createCart({requestId:randomUUID()});return register.addSource(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,sourceType:'customer-accounts',sourceId:charge.id,amountCents:1,sourceTax:{taxCents:0}});};
  const payCart=cart=>register.pay(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents});
  const pay=async charge=>payCart(await cartFor(charge));
  return {accounts,register,storage,customer,invoice,payment,cartFor,payCart,pay,advance:ms=>clock+=ms,now:()=>clock};
}
