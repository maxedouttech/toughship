import {RegisterError,shippingFingerprint,packingFingerprint} from './register.mjs';
import {normalizeShipment} from './shipment.mjs';
const fail=()=>{throw new RegisterError('FORWARDING_PAID_SHIPMENT_REQUIRED','Choose the completed shipment for these exact packages and its original unrefunded ShipSimple receipt. Older or changed records may need manager review.',409);};
function readForwardingPayment({job,origin,settings,register}){
  if(!job||job.kind==='untracked_postage'||job.paymentSource!=='shipsimple_register'||!job.saleId||!['purchased','external_completed'].includes(job.status))fail();
  if(job.status==='purchased'){
    if(job.physicalLabelConfirmed!==true||job.documents?.length&&job.documentsConfirmed!==true)fail();
    const proof=register.verifyPaidShipment(job,job.saleId);if(!proof||typeof proof.then==='function')fail();return {job:structuredClone(job),proof,canonicalShipment:structuredClone(job.shipment)};
  }
  if(job.externalCompletionConfirmed!==true||!job.manualShippingId||!origin)fail();
  const state=register.read(),fulfillment=state.fulfillments[job.manualShippingId],sale=state.sales[job.saleId],lines=sale?.lines.filter(line=>line.shipping?.manualId===job.manualShippingId)||[],group=lines[0]?.shipping;
  if(sale?.status!=='paid'||!fulfillment?.manual||fulfillment.status!=='completed'||fulfillment.saleId!==sale.id||fulfillment.fulfilledJobId!==job.id||!group||!group.manual||group.carrier!==job.carrier||group.serviceName!==job.serviceName||group.carrierCostCents!==job.staffReportedCarrierCostCents||fulfillment.customerTotalCents!==job.customerTotalCents||lines.reduce((sum,line)=>sum+line.subtotalCents,0)!==job.customerTotalCents||packingFingerprint(job.packingLines||[])!==fulfillment.packingFingerprint)fail();
  if(Object.values(state.refunds).filter(refund=>refund.saleId===sale.id).some(refund=>refund.lines.some(line=>lines.some(original=>original.id===line.lineId))))fail();
  let canonicalShipment,recordedShipment;
  try{const originalSettings={...settings,configured:true,origin:structuredClone(origin)};canonicalShipment=normalizeShipment(group.rawShipment,originalSettings,group.rawShipment.shipDate);recordedShipment=normalizeShipment({...job.shipment,...(job.recipientContact?{recipientContact:job.recipientContact}:{})},originalSettings,job.shipment.shipDate);}catch{fail();}
  if(shippingFingerprint(canonicalShipment)!==group.shipmentFingerprint||shippingFingerprint(recordedShipment)!==group.shipmentFingerprint||fulfillment.shipmentFingerprint!==group.shipmentFingerprint)fail();
  return {job:structuredClone(job),proof:{saleId:sale.id,receiptNumber:sale.receiptNumber,customerTotalCents:job.customerTotalCents,paymentSource:'shipsimple_register'},canonicalShipment};
}
export async function verifyForwardingPayment(options){
  const result=readForwardingPayment(options);
  Object.defineProperty(result,'assertPaymentsCurrent',{enumerable:false,value(charges=[]){
    const current=readForwardingPayment(options);if(JSON.stringify(current.proof)!==JSON.stringify(result.proof)||shippingFingerprint(current.canonicalShipment)!==shippingFingerprint(result.canonicalShipment)||!Array.isArray(charges))fail();
    for(const charge of charges){if(charge?.sourceType!=='mail-services'||typeof options.register.verifyPaidSource!=='function')fail();const proof=options.register.verifyPaidSource(charge);if(!proof||typeof proof.then==='function'||proof.paid!==true||proof.refunded!==false||proof.saleId!==charge.saleId||proof.sourceType!==charge.sourceType||proof.sourceId!==charge.sourceId||proof.amountCents!==charge.expectedCents)throw new RegisterError('MAIL_SERVICE_PAYMENT_REQUIRED','A storage or rental payment changed. Keep these packages in custody and review the original receipt.',409);}
  }});return result;
}
