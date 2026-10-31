// Read-only projection for the owner export. Label bytes and shipping parties stay private.
import {accountingFail,accountingRange,accountingLocalDate} from './accounting-export-format.mjs';
const FIELDS=['id','kind','status','source','carrier','serviceName','createdAt','updatedAt','saleId','manualShippingId','ticketNumber','packageCount','customerTotalCents','shippingCustomerTotalCents','packingTotalCents','packingCostCents','carrierEstimateCents','carrierChargeCents','staffReportedCarrierCostCents','paymentSource'];
export function accountingShipmentView(job){if(!job)return null;return {...Object.fromEntries(FIELDS.filter(key=>job[key]!==undefined).map(key=>[key,structuredClone(job[key])])),events:(job.events||[]).map(event=>Object.fromEntries(['at','action','status'].filter(key=>event[key]!==undefined).map(key=>[key,event[key]])))};}
export function createAccountingSources({getSettings,getRegister,getAccounts,getPurchasing,getStaff,getShipments}={}){
  return async function getSources(range,session){
    range=accountingRange(range);
    const [register,accounts,purchasing,staff,jobs]=await Promise.all([getRegister(),getAccounts(),getPurchasing(),range.includeStaff?getStaff():null,getShipments()]);
    const settings=getSettings(),timeZone=settings.origin?.timeZone||'America/Los_Angeles',registerState=register.read(),dates=new Map(),day=value=>{const key=String(value);if(!dates.has(key))dates.set(key,accountingLocalDate(value,timeZone));return dates.get(key);},inRange=value=>{const date=day(value);return date>=range.from&&date<=range.to;},activitySaleIds=new Set(Object.values(registerState.sales||{}).filter(sale=>inRange(sale.createdAt)).map(sale=>sale.id));
    // Metadata can safely exclude records entirely before/after the range, but
    // updatedAt after the end must still be read: an earlier event may qualify.
    const index=await jobs.listAll(),candidates=index.filter(row=>activitySaleIds.has(row.saleId)||day(row.createdAt)<=range.to&&(row.updatedAt===undefined||day(row.updatedAt)>=range.from));
    const shipments=[];for(let start=0;start<candidates.length;start+=32){const rows=candidates.slice(start,start+32),batch=await Promise.all(rows.map(row=>jobs.get(row.id)));for(const [i,job]of batch.entries()){if(!job||job.id!==rows[i].id)accountingFail('ACCOUNTING_SOURCE_INCONSISTENT','An original shipment record is unavailable. Finish recovery before exporting.',409);if(!inRange(job.createdAt)&&!(job.events||[]).some(event=>inRange(event.at))&&!activitySaleIds.has(job.saleId))continue;if(shipments.length>=10000)accountingFail('ACCOUNTING_TOO_LARGE','More than 10,000 shipments match this export. Choose a shorter date range.',413);shipments.push(accountingShipmentView(job));}}
    return {timeZone,businessName:settings.businessName||'ShipSimple',registerState,customerAccounts:accounts.read(),inventoryPurchasing:purchasing.snapshot(),shipments,...(range.includeStaff?{staffTime:staff.report(session,{from:range.from,to:range.to})}:{})};
  };
}
