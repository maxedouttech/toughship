// Read-only projection for the owner export. Label bytes and shipping parties stay private.
import {accountingFail} from './accounting-export-format.mjs';
const FIELDS=['id','kind','status','source','carrier','serviceName','createdAt','updatedAt','saleId','manualShippingId','ticketNumber','packageCount','customerTotalCents','shippingCustomerTotalCents','packingTotalCents','packingCostCents','carrierEstimateCents','carrierChargeCents','staffReportedCarrierCostCents','paymentSource'];
export function accountingShipmentView(job){if(!job)return null;return {...Object.fromEntries(FIELDS.filter(key=>job[key]!==undefined).map(key=>[key,structuredClone(job[key])])),events:(job.events||[]).map(event=>Object.fromEntries(['at','action','status'].filter(key=>event[key]!==undefined).map(key=>[key,event[key]])))};}
export function createAccountingSources({getSettings,getRegister,getAccounts,getPurchasing,getStaff,getShipments}={}){
  return async function getSources(range,session){
    const [register,accounts,purchasing,staff,jobs]=await Promise.all([getRegister(),getAccounts(),getPurchasing(),range.includeStaff?getStaff():null,getShipments()]);
    const index=await jobs.listAll();if(index.length>10000)accountingFail('ACCOUNTING_TOO_LARGE','This export exceeds the supported shipment history. Ask the owner to review supported export capacity.',413);
    const shipments=[];for(let start=0;start<index.length;start+=32){const batch=await Promise.all(index.slice(start,start+32).map(row=>jobs.get(row.id)));for(const job of batch){if(!job)accountingFail('ACCOUNTING_SOURCE_INCONSISTENT','An original shipment record is unavailable. Finish recovery before exporting.',409);shipments.push(accountingShipmentView(job));}}
    const settings=getSettings();return {timeZone:settings.origin?.timeZone||'America/Los_Angeles',businessName:settings.businessName||'ShipSimple',registerState:register.read(),customerAccounts:accounts.read(),inventoryPurchasing:purchasing.snapshot(),shipments,...(range.includeStaff?{staffTime:staff.report(session,{from:range.from,to:range.to})}:{})};
  };
}
