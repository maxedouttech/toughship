import {ShippingError} from '../lib/shipping.mjs';

// Private dependency injection for pre-register shipping-adapter fixtures only.
// Production createApi always uses its protected register ledger. This module
// is never packaged, imported by runtime code, or selected by an HTTP flag.
function attest(job,_saleId,payload={}){
  if(payload.paymentConfirmed!==true||payload.customerTotalCents!==job.customerTotalCents)throw new ShippingError('PAYMENT_REQUIRED','Fixture payment is not confirmed for the exact total.',400);
  if(payload.ticketNumber!==undefined&&(typeof payload.ticketNumber!=='string'||payload.ticketNumber.length>64||/[\u0000-\u001f\u007f-\u009f<>]/.test(payload.ticketNumber)))throw new ShippingError('INVALID_RECORD_FIELD','Use a valid fixture ticket.',400);
  return {saleId:null,receiptNumber:payload.ticketNumber||job.ticketNumber||'',paymentSource:'test_fixture'};
}
export const fixturePaymentLedger={verifyPaidShipment:attest,reservePaidShipment:attest,fulfillmentResult:async()=>null,
  withUnpaidShipmentEdit:(_job,saveShipment)=>saveShipment(),
  async getPaidShipmentGuard(job){if(job.paymentSource!=='test_fixture')throw new ShippingError('REGISTER_PAID_SALE_REQUIRED','This private fixture can print only its explicit test payment source.');const proof={saleId:job.saleId??null,receiptNumber:job.receiptNumber||job.ticketNumber||'',paymentSource:'test_fixture'};return {proof,assertCurrent:()=>({...proof})};},
  async verifyPaidManualShipment(payload){if(payload.paymentConfirmed!==true||payload.externalCompletionConfirmed!==true)throw new ShippingError('MANUAL_CONFIRMATION_REQUIRED','Fixture payment and external completion must be confirmed.',400);return {saleId:null,receiptNumber:payload.ticketNumber||'',manualId:null,paymentSource:'test_fixture'};},reservePaidManualShipment:async()=>null,completePaidManualShipment:async()=>null,async getPaidManualShipmentGuard(payload){const proof=await fixturePaymentLedger.verifyPaidManualShipment(payload);return {proof,assertCurrent:()=>({...proof})};}};
