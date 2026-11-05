// Synthetic canonical money in supported memory stores only. No HTTP, native
// file, carrier, payment-provider or printer operation occurs in this helper.
import {randomUUID} from 'node:crypto';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createRegister,validateRegisterState} from '../lib/register.mjs';
import {createLegacyFinancialReader} from '../lib/financial-reader.mjs';
import {normalizeShipment} from '../lib/shipment.mjs';
import {settings,packageDetails,boxes} from './easypost-fixture.mjs';
export const request=fields=>({requestId:randomUUID(),...fields});
export const trusted={authorizeNow:()=>true};
export const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
export async function paymentFixture({packing=false,retail=false,multi=false,tender='cash',paid=true}={}){
 const now=()=>Date.UTC(2099,0,2,16),packingLines=packing?[{itemId:'synthetic-small-box',name:'SYNTHETIC small box',quantity:1,unitPriceCents:250,lineTotalCents:250,unitCostCents:100,lineCostCents:100}]:[],shipment=normalizeShipment({...packageDetails,...(multi?{packages:boxes}:{})},settings,'2099-01-02'),job={id:randomUUID(),quoteId:randomUUID(),status:'prepared',carrier:'ups',serviceName:'SYNTHETIC Ground',shipment,customerTotalCents:12000+(packing?250:0),packingLines,packingCatalogRevision:0},quote={quote:{id:job.quoteId,carrier:'ups',serviceName:job.serviceName,totalCents:12000},shipment,totalCents:job.customerTotalCents,packing:{lines:packingLines,catalogRevision:0},expiresAt:now()+60000};
 const register=await createRegisterStore({memory:true,now,business:()=>settings,verifyQuote:async()=>quote,verifyShipment:async()=>structuredClone(job)});
 await register.configure(request({expectedRevision:0,acceptChecks:true,taxRules:{products:{percent:'8.375'},packing:{exempt:true},postage:{exempt:true},services:{exempt:true}}}));
 const item={id:randomUUID(),name:'SYNTHETIC unrelated retail',barcode:'SYNTHETIC-PAYMENT-R01',category:'products',unitPriceCents:199,active:true,trackStock:true,stockQuantity:100,reorderPoint:0};
 if(retail)await register.saveCatalog(request({expectedRevision:0,items:[item]}));
 let cart=await register.createCart(request());
 cart=await register.addShipping(cart.id,request({expectedRevision:cart.revision,quoteId:job.quoteId,shipmentId:job.id}));
 if(retail)cart=await register.addItem(cart.id,request({expectedRevision:cart.revision,itemId:item.id,quantity:3}));
 let sale=null,payPayload;
 if(paid){payPayload=request({expectedRevision:cart.revision,tenders:tender==='split'?[{method:'cash',amountCents:1000},{method:'check',amountCents:cart.totalCents-1000,reference:'SYNTHETIC CHECK'}]:[{method:tender,amountCents:cart.totalCents,...(tender==='check'?{reference:'SYNTHETIC CHECK'}:{})}]});sale=await register.pay(cart.id,payPayload);job.saleId=sale.id;}
 return {register,job,sale,cart,item,payPayload,now};
}
export function snapshotSource(state,{authorizeNow=()=>true,assertCurrent=()=>true}={}){
 validateRegisterState(state);
 return {financialSnapshot:async()=>createLegacyFinancialReader({state,head:{sequence:1,hash:'a'.repeat(64)},authorizeNow,assertCurrent}),read(){throw Error('Full financial projection forbidden');},snapshot(){throw Error('Full financial snapshot forbidden');},journal(){throw Error('Full financial journal forbidden');}};
}
export const oracle=(state,job)=>createRegister({read:()=>structuredClone(state)}).shippingPayment(job);
export const onlyReader=register=>({financialSnapshot:options=>register.financialSnapshot(options),read(){throw Error('Full financial projection forbidden');},shippingPayment(){throw Error('Legacy route fallback forbidden');}});
