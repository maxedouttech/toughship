import {capabilityProof} from '../dist/staff-policy-core.mjs';
import path from 'node:path';
import {createRegisterStore} from './register-store.mjs';
import {RegisterError,bindRegisterReadAccess} from './register.mjs';
import {readShippingPaymentStatus,assertShippingPaymentRead} from './shipping-payment-reader.mjs';
import {assertPaymentReplyAccess} from './payment-access-context.mjs';
import {readSales,readSaleReceipt,readOriginalRefund,readTill,readTillRequest,readRegisterReport} from './financial-queries.mjs';
import {readSourcePayment,financialPoint} from './financial-proofs.mjs';
import {renderRegisterReceiptHtml} from './receipts.mjs';
import {receiptLogoFromStore} from './receipt-branding.mjs';
import {isReceiptPaper} from '../dist/receipt-paper.mjs';
import {createFastCheckout} from './fast-checkout.mjs';
import {createRetailInventory,assertCatalogOwnerNow} from './retail-inventory.mjs';
import {createRetailReportsApi} from './retail-reports-api.mjs';
import {RetailReportError} from './retail-reports.mjs';
import {createRetailComparisonApi} from './retail-comparison-api.mjs';
import {RETAIL_COMPARISON_PATH} from './retail-report-comparison.mjs';
import {stationFromSession} from './station-context.mjs';

const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};

async function replyWithSavedSales({res, url, sale, store, getRegister, session}) {
  // Bind before the first await. A register can change hands while history opens.
  const access = bindRegisterReadAccess(session);
  const options = {session: access.session, authorizeNow: access.check};
  const params = url.searchParams;
  try {
    const register = await getRegister();
    access.check();
    if (!sale) {
      const history = await readSales(register, {
        compact: params.get('compact') === '1',
        query: params.get('query') || '',
        stationId: params.get('stationId') || 'all',
      }, options);
      access.check();
      return send(res, 200, history);
    }

    const offset = params.get('refundOffset');
    if (offset !== null) {
      if (!/^(?:0|[1-9]\d*)$/.test(offset)) throw new RegisterError('REGISTER_READER_PAGE', 'Choose a valid refund history page.');
      options.refundOffset = Number(offset);
    }
    if (params.has('refundHead')) options.refundHead = params.get('refundHead');
    const receipt = await readSaleReceipt(register, sale[1], options);
    access.check();
    const logo = receiptLogoFromStore(store.read());
    const data = logo ? {...receipt, receiptLogo: logo} : receipt;
    if (!sale[2] || params.get('format') !== 'html') return send(res, 200, data);

    const paper = params.get('paper') || 'letter';
    if (!isReceiptPaper(paper)) throw new RegisterError('RECEIPT_PAPER_INVALID', 'Choose Letter, 4 × 6, 80 mm or 58 mm receipt paper.');
    const html = renderRegisterReceiptHtml(data, {paper});
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    });
    res.end(html);
    return true;
  } catch (error) {
    access.check();
    throw error;
  }
}

export function createRegisterApi({store,security,squareTerminal,stripeTerminal,stripeRegister,registerStore,memory=false,cipher,restrictPermissions=true,now=Date.now,verifyQuote,verifyShipment,getShipmentPaymentReadGuard,resolveSource,verifyManualShipping,withShipmentLock,assertPreparedCurrent,resumePreparedCart,withMailSourceAdmission}={}){
  let pending;
  const requireFinancial=async(session,permission)=>{if(typeof session?.counterPermissionCheck==='function')session.counterActor=await session.counterPermissionCheck(permission);if(capabilityProof(session?.counterActor,permission))return;security.requireManager(session);};
  const service=()=>registerStore||(pending??=createRegisterStore({directory:store.directory?path.join(store.directory,'register'):undefined,memory,cipher,restrictPermissions,now,business:()=>store.read().settings,verifyQuote,verifyShipment,resolveSource,verifyManualShipping}));
  const fastCheckout=createFastCheckout({store,security,getRegister:service,verifyQuote,verifyShipment,withShipmentLock,assertPreparedCurrent,now});
  const inventory=createRetailInventory({getRegister:service,security,now,reservedCodesNow:()=>store.read().counterData?.presets?.map(row=>row.barcode).filter(Boolean)||[]});
  const retailReports=createRetailReportsApi({getRegister:service,store,now,authorize:session=>requireFinancial(session,'reports')});
  const comparison=createRetailComparisonApi({getRegister:service,store,now,authorize:session=>requireFinancial(session,'reports')});
  return {getStore:service,publicState:async(session)=>{
    const register=await service(),state=register.publicState(session);
    const square=squareTerminal?.publicRegister(session)||{available:false},stripe=stripeTerminal?.publicRegister(session)||{available:false};
    const card=square.available||stripe.available?{cardStatus:'connected',paymentMethods:[...state.paymentMethods,'card']}:{};
    return {...state,...card,squareTerminal:square,stripeTerminal:stripe,catalog:register.catalog()};
  },async handle(req,res,url,session,payload={}){
    const route=url.pathname;if(!route.startsWith('/api/register'))return false;
    if(route===RETAIL_COMPARISON_PATH){try{return await comparison.handle(req,res,url,session);}catch(error){if(error instanceof RetailReportError)throw new RegisterError(error.code,error.message,error.status);throw error;}}
    if(route==='/api/register/retail-reports')return retailReports.handle(req,res,url,session);
    if (req.method === 'GET') {
      const sale = route.match(/^\/api\/register\/sales\/([a-f0-9-]{36})(?:\/(receipt))?$/i);
      if (sale || route === '/api/register/sales') {
        return replyWithSavedSales({res, url, sale, store, getRegister: service, session});
      }
    }
    const method=req.method,payment=method==='GET'&&route.match(/^\/api\/register\/shipping\/([a-f0-9-]{36})\/payment$/i),paymentAccess=payment?bindRegisterReadAccess(session,'counter'):null;
    let register;try{register=await service();}catch(error){paymentAccess?.check();throw error;}paymentAccess?.check();
    const cardRefund=route.match(/^\/api\/register\/sales\/([a-f0-9-]{36})\/refunds$/i);
    if(cardRefund&&(method==='GET'||method==='POST'&&payload.method==='card')){
      await requireFinancial(session,'refunds');
      if(register.sale(cardRefund[1],session).payment.provider==='stripe'){
        if(!stripeRegister)throw new RegisterError('STRIPE_UNAVAILABLE','Open the installed counter to check this Stripe refund.',503);
        return stripeRegister.refund(req,res,cardRefund[1],session,payload);
      }
      return squareTerminal.refund(req,res,cardRefund[1],session,payload);
    }
    if(route==='/api/register/history'){
      security.requireManager(session);
      if(method==='GET')return send(res,200,{...register.storageMetrics(),...register.historyArchiveStatus()});
      if(method!=='POST'||payload.confirmed!==true||Object.keys(payload).some(key=>!['requestId','expectedSequence','expectedHash','confirmed'].includes(key)))throw new RegisterError('REGISTER_ARCHIVE_INVALID','Review saved history, then choose Keep earlier history and make room.',400);
      const station=stationFromSession(session),actor=typeof session.historyActorNow==='function'?session.historyActorNow():session.counterActor;
      if(!actor||!['staff','owner'].includes(actor.kind))throw new RegisterError('REGISTER_ARCHIVE_OWNER_REQUIRED','Unlock owner settings to keep earlier history.',401);
      const identity=JSON.stringify(actor),stationIdentity=JSON.stringify([station.stationId,station.stationName]);
      const authorizeNow=()=>{security.requireManager(session);const current=stationFromSession(session);if(JSON.stringify([current.stationId,current.stationName])!==stationIdentity)throw new RegisterError('REGISTER_ARCHIVE_CHANGED','This register changed. Reopen saved history.',409);if(typeof session.counterPermissionCheckNow!=='function')throw new RegisterError('REGISTER_ARCHIVE_OWNER_REQUIRED','Reopen owner settings before keeping earlier history.',401);session.counterPermissionCheckNow('owner');const latest=typeof session.historyActorNow==='function'?session.historyActorNow():session.counterActor;if(JSON.stringify(latest)!==identity)throw new RegisterError('STAFF_SIGN_IN_CHANGED','The person using this register changed. Reopen saved history.',409);if(store.read().shippingHold||store.read().maintenanceRestorePending)throw new RegisterError('REGISTER_ARCHIVE_BUSY','Finish the current shipping or recovery action before keeping earlier history.',409);return true;};
      authorizeNow();return send(res,200,await register.archiveHistory({requestId:payload.requestId,expectedSequence:payload.expectedSequence,expectedHash:payload.expectedHash,actor,stationId:station.stationId,stationName:station.stationName},{authorizeNow}));
    }
    if(route.startsWith('/api/register/inventory/'))return inventory.handle(req,res,url,session,payload);
    if(method==='GET'){
      const approval=route.match(/^\/api\/register\/approvals\/([a-f0-9-]{36})$/);if(approval)return send(res,200,register.actionApproval(approval[1],session));
      if(route==='/api/register/state')return send(res,200,await this.publicState(session));
      if(route==='/api/register/catalog'){const manager=url.searchParams.get('costs')==='1';if(manager)await requireFinancial(session,'cost_view');return send(res,200,register.catalog({manager}));}
      if(route==='/api/register/carts')return send(res,200,register.carts(session));
      if(route==='/api/register/handoffs'){if(typeof session?.counterPermissionCheck==='function')await session.counterPermissionCheck('counter');else security.requireManager(session);const result=await register.handoffs(session);for(const cart of result.carts){const ids=[...new Set(cart.lines.filter(line=>line.shipping&&!line.shipping.manual).map(line=>line.shipping.shipmentId))];for(const id of ids){const job=await verifyShipment?.(id);if(!resumePreparedCart||!job||job.status!=='prepared'){cart.canResume=false;cart.resumeBlockedReason='This shipping sale needs its original register or a fresh price before it can continue here.';break;}}}return send(res,200,result);}
      if(route==='/api/register/reports'){await requireFinancial(session,'reports');return send(res,200,await readRegisterReport(register,{from:url.searchParams.get('from')||'',to:url.searchParams.get('to')||'',shiftId:url.searchParams.get('shiftId')||'',stationId:url.searchParams.get('stationId')||'all'},{session,timeZone:store.read().settings?.origin?.timeZone||'America/Los_Angeles'}));}
      if(route==='/api/register/till'){await requireFinancial(session,'cash_management');const raw=url.searchParams.get('movementOffset');if(raw!==null&&!/^(?:0|[1-9]\d*)$/.test(raw))throw new RegisterError('REGISTER_READER_PAGE','Choose a valid cash movement history page.');return send(res,200,await readTill(register,{shiftId:url.searchParams.get('shiftId')||undefined,stationId:url.searchParams.get('stationId')||'current',...(raw===null?{}:{movementOffset:Number(raw)}),...(url.searchParams.has('movementHead')?{movementHead:url.searchParams.get('movementHead')}:{})},{session}));}
      const tillRequest=route.match(/^\/api\/register\/till\/request\/([a-f0-9-]{36})$/i);if(tillRequest){await requireFinancial(session,'cash_management');const saved=await readTillRequest(register,{requestId:tillRequest[1]},{session});if(!saved)throw new RegisterError('REGISTER_TILL_REQUEST_NOT_FOUND','No saved cash drawer action matches this original request. Check the same original request before moving cash again.',404);return send(res,200,saved);}
      const source=route.match(/^\/api\/register\/source\/(mail-services|customer-accounts)\/([a-f0-9-]{36})\/payment$/i);if(source)return send(res,200,await readSourcePayment(register,{sourceType:source[1],sourceId:source[2]},{session}));
      if(payment){
        let jobGuard,review;const checkAccess=()=>{paymentAccess.check();assertShippingPaymentRead(assertPaymentReplyAccess);paymentAccess.check();return true;},checkJob=()=>{checkAccess();if(jobGuard)assertShippingPaymentRead(typeof jobGuard.assertCurrent==='function'?()=>jobGuard.assertCurrent():null);checkAccess();return true;},check=()=>{checkJob();if(review)assertShippingPaymentRead(review.assertCurrent);checkAccess();return true;};
        try{
          check();if(typeof getShipmentPaymentReadGuard!=='function')throw new RegisterError('REGISTER_SHIPPING_PAYMENT_INCOMPLETE','This saved shipment needs its supported original payment lookup. Review saved receipts before collecting payment again.',503);
          try{jobGuard=await getShipmentPaymentReadGuard(payment[1],{authorizeNow:checkAccess});}catch(error){check();if(error?.code==='SHIPMENT_NOT_FOUND')throw new RegisterError('REGISTER_SHIPMENT_NOT_FOUND','This saved shipment was not found.',404);throw error;}
          check();if(!jobGuard?.record||typeof jobGuard.assertCurrent!=='function'||typeof jobGuard.record.id!=='string'||jobGuard.record.id.toLowerCase()!==payment[1].toLowerCase())throw new RegisterError('REGISTER_SHIPPING_PAYMENT_INCOMPLETE','The original shipment could not be fully checked. Review saved receipts before collecting payment again.',503);
          review=await readShippingPaymentStatus(register,jobGuard.record,{session:paymentAccess.session,authorizeNow:checkJob});check();return send(res,200,review.payment);
        }catch(error){
          let currentError=error;try{check();}catch(current){currentError=current;}checkAccess();
          if(currentError?.name==='CapturedPrivateReadError'&&currentError.code==='SOURCE_SNAPSHOT_CHANGED'&&currentError.status===409)throw new RegisterError('REGISTER_SHIPPING_PAYMENT_SOURCE_CHANGED','This saved shipment changed during its payment check. Reopen the shipment and its saved receipt before collecting payment again.',409);
          throw currentError;
        }
      }
      const manual=route.match(/^\/api\/register\/manual-shipping\/([a-f0-9-]{36})\/payment$/i);if(manual)return send(res,200,register.manualShippingPayment(manual[1]));
      const cart=route.match(/^\/api\/register\/carts\/([a-f0-9-]{36})$/i);if(cart)return send(res,200,register.cart(cart[1],session));
      const refundRequest=route.match(/^\/api\/register\/sales\/([a-f0-9-]{36})\/refund-request\/([a-f0-9-]{36})$/i);if(refundRequest){const refund=await readOriginalRefund(register,{saleId:refundRequest[1],requestId:refundRequest[2]},{session});if(!refund)throw new RegisterError('REGISTER_REFUND_NOT_FOUND','No saved refund matches this original request. Keep the same request while checking its saved result.',404);return send(res,200,{refund});}
    }
    if(method!=='POST')throw new RegisterError('REGISTER_ROUTE_NOT_FOUND','This register action was not found.',404);
    if(route==='/api/register/approvals/review'){security.rateLimit(session,'register-action',{limit:180,windowMs:60000});return send(res,200,await register.reviewActionApproval(payload,session));}
    if(route==='/api/register/approvals'){security.rateLimit(session,'register-approval',{limit:30,windowMs:60000});if(!/^[a-f0-9]{64}$/.test(payload.expectedBindingHash||''))throw new RegisterError('REGISTER_APPROVAL_REVIEW_REQUIRED','Review the original amount before asking for approval.',409);return send(res,200,await register.grantActionApproval(payload,session));}
    security.rateLimit(session,'register-action',{limit:180,windowMs:60000});
    if(route.endsWith('/pay')&&store.read().restoreReviewRequired)throw new RegisterError('RESTORE_REVIEW_REQUIRED','A manager must review the restored receipts and carrier records before taking new register payments.',409);
    if(route==='/api/register/shipping-checkout')return send(res,200,await fastCheckout.execute(payload,session));
    if(route==='/api/register/manual-shipping/payment'){if(!payload.manualShipping||typeof payload.manualShipping!=='object'||Array.isArray(payload.manualShipping))throw new RegisterError('REGISTER_INVALID_MANUAL_SHIPPING','Enter the carrier website shipment to check its saved payment.');return send(res,200,await register.findManualShippingPayment(payload.manualShipping));}
    if(route==='/api/register/settings'){security.requireManager(session);await register.configure(payload);return send(res,200,await this.publicState(session));}
    if(route==='/api/register/catalog'){assertCatalogOwnerNow(security,session);const catalog=await register.saveCatalog(payload,{catalogAuthorizationCheckNow:()=>assertCatalogOwnerNow(security,session),catalogActorNow:()=>session.inventoryActor||session.counterActor});assertCatalogOwnerNow(security,session);return send(res,200,catalog);}
    if(route==='/api/register/carts')return send(res,200,await register.createCart(payload,session));
    const resume=route.match(/^\/api\/register\/carts\/([a-f0-9-]{36})\/resume$/i);if(resume){if(!payload||Object.keys(payload).some(key=>!['requestId','expectedRevision'].includes(key)))throw new RegisterError('REGISTER_HANDOFF_INPUT','Choose the current unfinished sale before continuing.',400);if(typeof session?.counterPermissionCheck==='function')await session.counterPermissionCheck('counter');else security.requireManager(session);return send(res,200,resumePreparedCart?await resumePreparedCart(resume[1],payload,session,register):await register.resumeUnpaidCart(resume[1],payload,session));}
    if(route==='/api/register/settlements'){await requireFinancial(session,'cash_management');return send(res,200,await register.settle(payload,session));}
    if(route==='/api/register/till/open'){await requireFinancial(session,'cash_management');return send(res,200,await register.openTill(payload,session));}
    if(route==='/api/register/till/movements'){await requireFinancial(session,'cash_management');return send(res,200,await register.moveCash(payload,session));}
    if(route==='/api/register/till/close'){await requireFinancial(session,'cash_management');return send(res,200,await register.closeTill(payload,session));}
    const transfer=route.match(/^\/api\/register\/carts\/([a-f0-9-]{36})\/transfer$/i);if(transfer){const existing=await financialPoint(register,'carts',transfer[1],{session});if(existing?.stationId&&existing.stationId!==session.stationId)await requireFinancial(session,'cash_management');return send(res,200,await register.transferUnpaidCart(transfer[1],payload,session));}
    const discount=route.match(/^\/api\/register\/carts\/([a-f0-9-]{36})\/lines\/([a-f0-9-]{36})\/discount$/i);if(discount){await requireFinancial(session,'discounts');return send(res,200,await register.discountLine(discount[1],discount[2],payload,session));}
    const refund=route.match(/^\/api\/register\/sales\/([a-f0-9-]{36})\/refunds$/i);if(refund){await requireFinancial(session,'refunds');return send(res,200,await register.refund(refund[1],payload,session));}
    const cart=route.match(/^\/api\/register\/carts\/([a-f0-9-]{36})\/(lines|service|shipping|manual-shipping|source|remove-shipping|pay|review|abandon)(?:\/([a-f0-9-]{36}))?$/i);
    if(cart){const [,id,action,lineId]=cart;const actions={service:()=>register.addService(id,payload,session),shipping:()=>register.addShipping(id,payload,session),'manual-shipping':()=>register.addManualShipping(id,payload,session),source:()=>register.addSource(id,payload,session),'remove-shipping':()=>register.removeShipping(id,payload,session),pay:()=>register.pay(id,payload,session),review:()=>register.reviewCart(id,payload,session),abandon:()=>register.cancelCart(id,payload,session),lines:()=>lineId?register.changeLine(id,lineId,payload,session):register.addItem(id,payload,session)};return send(res,200,await (withMailSourceAdmission&&['source','pay'].includes(action)?withMailSourceAdmission({register,cartId:id,action,payload,session},scoped=>action==='pay'?register.pay(id,payload,scoped):register.addSource(id,payload,scoped)):actions[action]()));}
    throw new RegisterError('REGISTER_ROUTE_NOT_FOUND','This register action was not found.',404);
  }};
}
