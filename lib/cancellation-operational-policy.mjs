import {cancellationOwnerReviewState,cancellationOwnerReviewSource} from './cancellation-owner-review.mjs';
import {shipmentActionRequestState,assertOwnerReviewPrintAttemptSeparation} from './shipment-action-reservation.mjs';

// Tracked printing uses the record policy/label-use check. Owner admission and
// request helpers remain unactivated. Never import this from cancellation-checks,
// tracking-observations, the independent V1 base, or the owner union/model.
// Those low-level modules remain independent and provider facts stay unchanged.
export class CancellationOperationalPolicyError extends Error{
 constructor(code,message,status=409){super(message);this.name='CancellationOperationalPolicyError';this.code=code;this.status=status;}
}
const fail=(code,message,status)=>{throw new CancellationOperationalPolicyError(code,message,status);};

/** Complete original record facts only, never a projection omitting reviews.
 * Fresh original source/actor guards remain the future caller's responsibility;
 * none of these booleans is live authorization, a payment/fulfillment result,
 * carrier approval, or a source-hold release.
 */
export function cancellationOperationalPolicy(job){
 const state=cancellationOwnerReviewState(job);
 return {version:1,hasCancellationOwnerReview:state.labelUseBlocked,
  permanentLabelUseBlocked:state.labelUseBlocked,
  ownerFollowupClosed:state.ownerFollowupClosed,
  ownerReviewRequired:state.reviewRequired,
  providerAllRefunded:state.providerAllRefunded,
  latestOwnerReviewId:state.latestOwnerReviewId,
  conflictingObservationIds:[...state.conflictingObservationIds],
  customerMoneyChanged:false,carrierInvoiceCreditConfirmed:false};
}

/** Applies to NEW operational use, never historical identity/FK validation or
 * retention of already accepted provider/native outcomes. Tracked print uses it.
 */
export function assertCancellationLabelUseAllowed(job){
 if(cancellationOperationalPolicy(job).permanentLabelUseBlocked)
  fail('CANCELLATION_ORIGINAL_LABEL_USE_BLOCKED','These original labels have an owner-recorded cancellation decision. Keep their saved history; do not buy, print, confirm, forward or hand over this postage again.');
 return true;
}

/** NEW review admission is stricter than retained receipt validation. The
 * original recipe alone must not turn arbitrary raw purchased/prepared work
 * into a current cancellation case. Unsupported raw-purchased direct cases
 * need a separately reviewed recognizable saved-result contract; no text/event
 * inference or adapter-error fallback is used here.
 */
export function cancellationOwnerReviewAdmission(job){
 cancellationOperationalPolicy(job); // malformed V2 always fails closed
 const source=cancellationOwnerReviewSource(job);
 if(source.version===1&&!['void_requested','voided'].includes(job.status))
  fail('CANCELLATION_OWNER_CURRENT_CASE_REQUIRED','Open an existing original cancellation case. A purchased shipment alone is not a terminal cancellation review.');
 return {version:1,caseKind:source.version===2?'saved_multi_box_group':'saved_modern_cancellation',
  sourceVersion:source.version,sourceBinding:source.sourceBinding,
  apiCheckSupported:source.version===1&&source.provider==='easypost'};
}

/** The normalized input fingerprint comes from the existing pure owner builder.
 * Exact accepted receipt recovery precedes new-case/print-entity admission. No
 * capacity/current credentials/profile/clock/UUID lookup is performed here.
 */
export function cancellationOwnerRequestState(job,{requestId,inputFingerprint}={}){
 const result=shipmentActionRequestState(job,{kind:'cancellation_owner_review',requestId,inputFingerprint});
 if(result.accepted)return result;
 assertOwnerReviewPrintAttemptSeparation(job,requestId);
 return {...result,admission:cancellationOwnerReviewAdmission(job)};
}
