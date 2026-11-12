import {capabilityProof} from '../dist/staff-policy-core.mjs';
import {RetailReportError} from './retail-reports.mjs';
import {readRetailReport} from './retail-report-reader.mjs';
import {bindRegisterReadAccess} from './register.mjs';
import {stationFromSession} from './station-context.mjs';

const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));return true;};
export function createRetailReportsApi({getRegister,store,authorize,now=Date.now}={}){
 function fresh(session){stationFromSession(session);if(typeof session?.counterPermissionCheckNow==='function'){const proof=session.counterPermissionCheckNow('reports');if(proof&&typeof proof.then==='function'){proof.catch?.(()=>{});throw new RetailReportError('RETAIL_REPORT_ACCESS_REQUIRED','Sign in again before opening private reports.',401);}if(!capabilityProof(proof,'reports'))throw new RetailReportError('RETAIL_REPORT_ACCESS_REQUIRED','A supervisor or owner must open private reports.',403);}else if(typeof session?.counterPermissionCheck==='function')throw new RetailReportError('RETAIL_REPORT_ACCESS_REQUIRED','Reopen reports to check your current access.',401);}
 async function permission(session){await authorize(session);fresh(session);}
 function available(main=store.read()){if(main.maintenanceRestorePending||main.restoreReviewRequired)throw new RetailReportError('RETAIL_REPORT_RECOVERY_REQUIRED','Finish the owner’s recovery review before opening reports.',409);return main;}
 return {async handle(req,res,url,session){
  if(url.pathname!=='/api/register/retail-reports')return false;
  try{
   if(req.method!=='GET')throw new RetailReportError('RETAIL_REPORT_READ_ONLY','Reports only read saved records. Use the report filters on screen.',405);
   await permission(session);const access=bindRegisterReadAccess(session,'reports');
   const input={};for(const[key,value]of url.searchParams){if(Object.prototype.hasOwnProperty.call(input,key))throw new RetailReportError('RETAIL_REPORT_FILTER_INVALID','Use each report filter once.');input[key]=value;}
   const register=await getRegister();await permission(session);access.check();
   if(input.kind==='item-options'){
    if(Object.keys(input).length!==1)throw new RetailReportError('RETAIL_REPORT_FILTER_INVALID','Open the report to choose a saved item.');
    available();
    const catalog=register.catalog(),extraCodes=new Map();
    for(const {itemId,code,kind} of catalog.identifierLookup?.codes||[]){
     if(kind==='primary')continue;
     if(!extraCodes.has(itemId))extraCodes.set(itemId,[]);
     extraCodes.get(itemId).push(code);
    }
    const items=catalog.items.map(({id,name,barcode})=>({id,name,barcode,extraBarcodes:extraCodes.get(id)||[]}));
    access.check();fresh(session);available();return send(res,200,{items});
   }
   const settings=available().settings||{},active=access.station,result=await readRetailReport(register,input,{session:access.session,permission:'reports',authorizeNow:()=>{access.check();fresh(session);available();return true;},capturedAt:now(),timeZone:settings.origin?.timeZone||'America/Los_Angeles',businessName:settings.businessName||'ShipSimple',station:{id:active.stationId,name:active.stationName}});
   await permission(session);access.check();available();return send(res,200,result);
  }catch(error){if(error?.code==='REGISTER_FINANCIAL_ACCESS_REQUIRED')return send(res,403,{error:'A supervisor or owner must open private reports.',code:'RETAIL_REPORT_ACCESS_REQUIRED'});if(error instanceof RetailReportError||error?.name==='AccountingExportError')return send(res,error.status||400,{error:error.message,code:error.code});throw error;}
 }};
}
