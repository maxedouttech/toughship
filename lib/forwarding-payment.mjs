import {openPaymentGuardReader,paymentSnapshot} from './financial-payment-guards.mjs';
import {readPaidSource} from './financial-proofs.mjs';
import {RegisterError,paidShipmentFromSnapshot,shippingFingerprint,packingFingerprint} from './register.mjs';
import {normalizeShipment} from './shipment.mjs';
const fail=()=>{throw new RegisterError('FORWARDING_PAID_SHIPMENT_REQUIRED','Choose the completed shipment for these exact packages and its original unrefunded ShipSimple receipt. Older or changed records may need manager review.',409);};
export function forwardingPaymentFromSnapshot({job,origin,settings,state}){
  if(!job||job.kind==='untracked_postage'||job.paymentSource!=='shipsimple_register'||!job.saleId||!['purchased','external_completed'].includes(job.status))fail();
  if(job.status==='purchased'){
    if(job.physicalLabelConfirmed!==true||job.documents?.length&&job.documentsConfirmed!==true)fail();
    const proof=paidShipmentFromSnapshot(state,job,job.saleId);if(!proof||typeof proof.then==='function')fail();return {job:structuredClone(job),proof,canonicalShipment:structuredClone(job.shipment)};
  }
  if(job.externalCompletionConfirmed!==true||!job.manualShippingId||!origin)fail();
  const fulfillment=state.fulfillments[job.manualShippingId],sale=state.sales[job.saleId],lines=sale?.lines.filter(line=>line.shipping?.manualId===job.manualShippingId)||[],group=lines[0]?.shipping;
  if(sale?.status!=='paid'||!fulfillment?.manual||fulfillment.status!=='completed'||fulfillment.saleId!==sale.id||fulfillment.fulfilledJobId!==job.id||!group||!group.manual||group.carrier!==job.carrier||group.serviceName!==job.serviceName||group.carrierCostCents!==job.staffReportedCarrierCostCents||fulfillment.customerTotalCents!==job.customerTotalCents||lines.reduce((sum,line)=>sum+line.subtotalCents,0)!==job.customerTotalCents||packingFingerprint(job.packingLines||[])!==fulfillment.packingFingerprint)fail();
  if(Object.values(state.refunds).filter(refund=>refund.saleId===sale.id).some(refund=>refund.lines.some(line=>lines.some(original=>original.id===line.lineId))))fail();
  let canonicalShipment,recordedShipment;
  try{const originalSettings={...settings,configured:true,origin:structuredClone(origin)};canonicalShipment=normalizeShipment(group.rawShipment,originalSettings,group.rawShipment.shipDate);recordedShipment=normalizeShipment({...job.shipment,...(job.recipientContact?{recipientContact:job.recipientContact}:{})},originalSettings,job.shipment.shipDate);}catch{fail();}
  if(shippingFingerprint(canonicalShipment)!==group.shipmentFingerprint||shippingFingerprint(recordedShipment)!==group.shipmentFingerprint||fulfillment.shipmentFingerprint!==group.shipmentFingerprint)fail();
  return {job:structuredClone(job),proof:{saleId:sale.id,receiptNumber:sale.receiptNumber,customerTotalCents:job.customerTotalCents,paymentSource:'shipsimple_register'},canonicalShipment};
}
export async function verifyForwardingPayment(options){
 const {reader,access}=await openPaymentGuardReader(options.register,options),job=structuredClone(options.job);if(!job?.saleId)fail();let state,result;try{state=await paymentSnapshot(reader,{saleId:job.saleId,fulfillmentId:job.status==='external_completed'?job.manualShippingId:job.id,group:line=>job.status==='external_completed'?line.shipping?.manualId===job.manualShippingId:line.shipping?.shipmentId===job.id});result=forwardingPaymentFromSnapshot({...options,job,state});}catch(error){access.authorizeNow();if(['REGISTER_SALE_NOT_FOUND','REGISTER_PAID_SALE_REQUIRED','REGISTER_READER_ID'].includes(error.code)||job.status==='external_completed'&&error.code==='REGISTER_SHIPPING_PAYMENT_REFUNDED')fail();throw error;}let prepared='[]',proofs=[];
 const current=()=>{access.authorizeNow();reader.checkCurrent();return true;};current();
 Object.defineProperties(result,{
  preparePayments:{value:async(charges=[])=>{if(!Array.isArray(charges)||charges.length>10000)fail();const values=[];for(const charge of charges){if(charge?.sourceType!=='mail-services')fail();values.push(await readPaidSource(options.register,charge,{...access,reader}));}current();prepared=JSON.stringify(charges);proofs=values;}},
  assertPaymentsCurrent:{value(charges=[]){current();if(JSON.stringify(charges)!==prepared)fail();for(let i=0;i<charges.length;i++){const charge=charges[i],proof=proofs[i];if(!proof||proof.paid!==true||proof.refunded!==false||proof.saleId!==charge.saleId||proof.sourceType!==charge.sourceType||proof.sourceId!==charge.sourceId||proof.amountCents!==charge.expectedCents)throw new RegisterError('MAIL_SERVICE_PAYMENT_REQUIRED','A storage or rental payment changed. Keep these packages in custody and review the original receipt.',409);}return true;}}
 });return result;
}
