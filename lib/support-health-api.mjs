import {collectSupportHealth} from './support-health-sources.mjs';
import {exportSupportHealth} from './support-health.mjs';
export function createSupportHealthApi({sources,now=Date.now}={}){
 return {async handle(req,res,url,access){
  if(!['/api/owner-health','/api/owner-health/support'].includes(url.pathname))return false;
  access.check();if(req.method!=='GET'){res.writeHead(405,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Allow':'GET'});res.end(JSON.stringify({code:'SUPPORT_READ_ONLY',error:'Open the saved health view. It does not change store records.'}));return true;}
  const dependencies=await sources(access);access.check();const report=await collectSupportHealth({...dependencies,access,now});access.check();
  const exported=url.pathname.endsWith('/support'),result=exported?exportSupportHealth(report):report;access.check();
  res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...(exported?{'Content-Disposition':'attachment; filename="ShipSimple-support-'+new Date(result.checkedAt).toISOString().slice(0,10)+'.json"'}:{})});res.end(JSON.stringify(result));return true;
 }};
}
