import {createHash} from 'node:crypto';
import {RetailReportError} from './retail-reports.mjs';
import {bindRegisterReadAccess} from './register.mjs';
import {captureAccountingAuthority} from './accounting-capture-authority.mjs';
import {buildRetailComparisonReader,retailComparisonPeriods,RETAIL_COMPARISON_PATH} from './retail-report-comparison.mjs';
const fail=(code,message,status=409)=>{throw new RetailReportError(code,message,status);};
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const sync=work=>{const result=work();if(result===false||result?.then){result?.catch?.(()=>{});fail('RETAIL_COMPARISON_ACCESS_CHANGED','Reopen the comparison with the current employee and register.',401);}};
export function createRetailComparisonApi({getRegister,store,authorize,now=Date.now}={}){
 return {async handle(req,res,url,session){
  if(url.pathname!==RETAIL_COMPARISON_PATH)return false;
  if(req.method!=='GET')fail('RETAIL_COMPARISON_READ_ONLY','Comparisons only read saved receipts. Choose View comparison.',405);
  let original,access,authority;
  try{
   if(typeof session?.privateOutputAssertNow!=='function'||typeof store?.captureShippingOverviewReadGuard!=='function')fail('RETAIL_COMPARISON_SCOPE_REQUIRED','Reopen comparison through the protected report screen.',503);
   original=session.privateOutputAssertNow;sync(original);access=bindRegisterReadAccess(session,'reports');authority=captureAccountingAuthority();
   const assertOriginal=()=>{sync(original);access.check();authority.check();return true;};
   const settingsGuard=store.captureShippingOverviewReadGuard();if(!settingsGuard||!['assertCurrent','assertDeliveryCurrent'].every(k=>typeof settingsGuard[k]==='function'))fail('RETAIL_COMPARISON_SCOPE_REQUIRED','The original store settings cannot be checked.',503);
   const initial=store.read(),settings=initial.settings||{},settingsFingerprint=digest(settings),capturedAt=now(),timeZone=settings.origin?.timeZone||'America/Los_Angeles',calendarToday=retailComparisonPeriods({days:1,capturedAt,timeZone}).today;
   // Whole-settings revision/pending/ABA checks are cheap during reader folds.
   // Full settings serialization/restore flags/calendar are checked only at the
   // initial/lazy/delivery boundaries, not once per historical record.
   const check=()=>{assertOriginal();settingsGuard.assertCurrent();return true;};
   const boundary=()=>{check();const current=store.read();if(current.maintenanceRestorePending||current.restoreReviewRequired)fail('RETAIL_REPORT_RECOVERY_REQUIRED','Finish the owner recovery review before opening reports.');if(digest(current.settings||{})!==settingsFingerprint||retailComparisonPeriods({days:1,capturedAt:now(),timeZone}).today!==calendarToday)fail('RETAIL_COMPARISON_CHANGED','Store settings or the calendar day changed. View the comparison again.');return true;};
   const load=async work=>{boundary();let value;try{value=await work();}catch(error){boundary();throw error;}boundary();return value;};
   boundary();const input=Object.create(null);for(const[k,v]of url.searchParams){if(!['days','stationId','format','captureFingerprint'].includes(k)||Object.hasOwn(input,k))fail('RETAIL_COMPARISON_FILTER','Use only the comparison choices, once each.',400);input[k]=v;}
   await load(()=>authorize(session));const register=await load(getRegister);if(typeof register?.financialSnapshot!=='function')fail('RETAIL_COMPARISON_SOURCE_REQUIRED','This report needs its supported original receipt reader. Nothing was substituted.',503);
   const reader=await load(()=>register.financialSnapshot({session:access.session,permission:'reports',authorizeNow:check}));
   const value=await load(()=>buildRetailComparisonReader(reader,input,{authorizeNow:check,capturedAt,timeZone,businessName:settings.businessName||'ShipSimple',settingsFingerprint,station:{id:access.station.stationId,name:access.station.stationName}})),json=JSON.stringify(value);
   boundary();reader.checkCurrent();settingsGuard.assertDeliveryCurrent();boundary();res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(json);return true;
  }catch(error){
   if(error?.name==='CapturedPrivateReadError'&&error.code==='SOURCE_SNAPSHOT_CHANGED'&&error.status===409){
    // Revoke the original person/register/continuity scope before presenting a
    // contextual source error. Never capture a replacement identity here.
    if(typeof original!=='function'||!access||!authority)throw error;sync(original);access.check();authority.check();fail('RETAIL_COMPARISON_CHANGED','The original store settings changed. View the comparison again.');
   }
   throw error;
  }
 }};
}
