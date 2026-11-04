import {staffPrivateReadScope} from './staff-owner-read-scope.mjs';
import {stationFromSession} from './station-context.mjs';
import {bindOwnerAuthorization} from './owner-authorization.mjs';
import {carrierLocation} from './carrier-capabilities.mjs';
import {reviewFail} from '../dist/contents-review-core.mjs';
/** Capture at main API entry, before the first service, gate or body await. */
export function contentsReviewEntry({session,security,staffEngineNow,settingsNow,owner=false,directory}={}){
 const original=staffPrivateReadScope({session,security,staffEngineNow,owner}),location=carrierLocation(settingsNow()),station=stationFromSession(session);
 const check=()=>{original();const engine=staffEngineNow(),actor=engine?.authorize(session,owner?'owner':'counter',{touch:false});if(actor?.then){Promise.resolve(actor).catch(()=>{});reviewFail('CONTENTS_REVIEW_ACCESS_REQUIRED','Finish the original sign-in check before continuing.',401);}const person=engine?.publicState(session).current;if(!actor||!person)reviewFail('CONTENTS_REVIEW_EMPLOYEE_REQUIRED','Sign in with your employee PIN before saving or opening review notes.',401);original();if(carrierLocation(settingsNow()).fingerprint!==location.fingerprint)reviewFail('CONTENTS_REVIEW_LOCATION_CHANGED','The store address changed while this review was open. Show the current review context.',409);return true;};
 check();const person=staffEngineNow().publicState(session).current,author={staffId:person.id,name:person.name,role:person.role};
 if(owner)bindOwnerAuthorization(Symbol('contents-review-owner'),check,{directory});
 return {check,actor:author,station:{id:station.stationId,name:station.stationName},location,owner};
}
