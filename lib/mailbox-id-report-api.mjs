import {buildMailboxIdReport,mailboxIdReportCsv,cmraQuarterlyRosterCsv,MailboxIdReportError,idReportFail} from './mailbox-id-report.mjs';
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
export function createMailboxIdReportApi({store,security,getMailService,authorizeOwner,now=Date.now}={}){
  async function owner(session){session?.privateOutputAssertNow?.(true);security.requireManager(session);if(!authorizeOwner&&typeof session?.counterPermissionCheck!=='function')idReportFail('MAILBOX_ID_OWNER_REQUIRED','Unlock owner access to view private document review dates.',401);const who=authorizeOwner?await authorizeOwner(session):await session.counterPermissionCheck('owner');security.requireManager(session);session?.privateOutputAssertNow?.(true);if(!who)idReportFail('MAILBOX_ID_OWNER_REQUIRED','Unlock owner access to view private document review dates.',401);return who;}
  function finalOwner(session){session?.privateOutputAssertNow?.(true);security.requireManager(session);if(typeof session?.counterPermissionCheckNow==='function'){const who=session.counterPermissionCheckNow('owner');if(who?.then){who.catch?.(()=>{});idReportFail('MAILBOX_ID_OWNER_REQUIRED','Sign in again before opening this private report.',503);}}}
  return {async handle(req,res,url,session){
    if(url.pathname!=='/api/mailbox-id-report'&&!url.pathname.startsWith('/api/mailbox-id-report/'))return false;
    try{
      if(req.method!=='GET'||!['/api/mailbox-id-report','/api/mailbox-id-report/export','/api/mailbox-id-report/cmra-roster'].includes(url.pathname))idReportFail('MAILBOX_ID_ROUTE_NOT_FOUND','That document review report was not found.',404);
      await owner(session);
      const query=Object.fromEntries(url.searchParams);if([...url.searchParams.keys()].some(key=>url.searchParams.getAll(key).length!==1)||Object.keys(query).some(key=>!['asOf','daysAhead','includeClosed','filter'].includes(key)))idReportFail('MAILBOX_ID_FILTER_INVALID','Choose only the listed report filters.');
      if(query.daysAhead!==undefined&&!/^(?:0|[1-9]\d{0,2})$/.test(query.daysAhead)||query.includeClosed!==undefined&&!['0','1'].includes(query.includeClosed))idReportFail('MAILBOX_ID_FILTER_INVALID','Choose whole days ahead and whether to include closed rentals.');
      const filters={...query,...(query.daysAhead!==undefined?{daysAhead:Number(query.daysAhead)}:{}),...(query.includeClosed!==undefined?{includeClosed:query.includeClosed==='1'}:{})};const service=await getMailService();finalOwner(session);const mailServices=await service.snapshot();finalOwner(session);
      let response;
      if(url.pathname.endsWith('/cmra-roster')){
        response=cmraQuarterlyRosterCsv({mailServices,business:store.read().settings,asOf:filters.asOf,daysAhead:filters.daysAhead,includeClosed:filters.includeClosed,now:now()});
      }else{
        const report=buildMailboxIdReport({mailServices,business:store.read().settings,filters,now:now()});
        response=url.pathname.endsWith('/export')?{filename:'ShipSimple-mailbox-ID-review-'+report.options.asOf+'.csv',csvText:mailboxIdReportCsv(report),notice:report.notice}:report;
      }
      await owner(session);finalOwner(session);return send(res,200,response);
    }catch(error){if(error instanceof MailboxIdReportError)return send(res,error.status||400,{error:error.message,code:error.code});throw error;}
  }};
}
