import {randomUUID} from 'node:crypto';
import {CustomerImportError,MAX_CUSTOMER_CSV_BYTES,MAX_CUSTOMER_CSV_ROWS,customerImportTarget,customerImportId,previewCustomerImport,customerImportTemplate,exportCustomerContacts,findCustomerImportReceipt,applyCustomerImport,customerAccountsReportCsv,customerStatementCsv,validateCustomerImportData,importDigest} from './customer-import.mjs';

const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
const fail=(code,message,status=400)=>{throw new CustomerImportError(code,message,status);};
export function createCustomerImportApi({store,security,getCustomerAccounts,now=Date.now,authorizeOwner}={}){
  const previews=new Map(),inFlight=new Map(),ttl=15*60000;
  async function owner(session){session.privateOutputAssertNow?.();security.requireManager(session);const actor=authorizeOwner?await authorizeOwner(session):{name:'Owner'};security.requireManager(session);session.privateOutputAssertNow?.();return actor;}
  function writable(){if(store.read().restoreReviewRequired||store.read().maintenanceRestorePending)fail('RESTORE_REVIEW_REQUIRED','Finish restored-record review before importing contacts.',409);}
  async function commitOwner(session){writable();return owner(session);}
  const accounts=async session=>{session?.privateOutputAssertNow?.();if(typeof getCustomerAccounts!=='function')fail('CUSTOMER_IMPORT_NOT_CONNECTED','The protected customer account store is unavailable.',409);const engine=await getCustomerAccounts();session?.privateOutputAssertNow?.();return engine;};
  const contacts=async(target,session)=>target==='accounts'?(await accounts(session)).read().customers:(store.read().counterData?.contacts||[]);
  const receipt=async(target,id,payload,session)=>findCustomerImportReceipt(target==='accounts'?(await accounts(session)).read().imports:store.read().customerImportReceipts,id,payload);
  const prune=()=>{for(const[id,draft]of previews)if(draft.expiresAt<=now())previews.delete(id);while(previews.size>=8)previews.delete(previews.keys().next().value);};
  return {async handle(req,res,url,session,payload={}){
    if(!url.pathname.startsWith('/api/customer-import'))return false;
    try{
      const reply=(status,value)=>{session.privateOutputAssertNow?.();return send(res,status,value);};
      await owner(session);const route=url.pathname,method=req.method;
      if(method==='GET'){
        if(route==='/api/customer-import/state'){const engine=await accounts(session),data=store.read();await owner(session);return reply(200,{maxCsvBytes:MAX_CUSTOMER_CSV_BYTES,maxRows:MAX_CUSTOMER_CSV_ROWS,targets:[{id:'accounts',name:'Billing customers',count:engine.read().customers.length,description:'Customer accounts and invoices; billing address stays free text.'},{id:'recipients',name:'Shipping recipients',count:data.counterData?.contacts?.length||0,description:'Saved delivery recipients with separate street, city, state and postal fields.'}],notificationsConnected:false});}
        if(['/api/customer-import/template','/api/customer-import/export'].includes(route)){const target=customerImportTarget(url.searchParams.get('target')),rows=route.endsWith('/template')?null:await contacts(target,session);if(target==='recipients')validateCustomerImportData(store.read());const csvText=rows?exportCustomerContacts(target,rows):customerImportTemplate(target);await owner(session);return reply(200,{csvText,filename:`ShipSimple-${target}-${rows?'contacts':'template'}.csv`,rowCount:rows?.length||0});}
        if(route==='/api/customer-import/account-report'){const engine=await accounts(session);await engine.syncPayments();await owner(session);return reply(200,{csvText:customerAccountsReportCsv(engine.read()),filename:'ShipSimple-account-balances.csv'});}
        if(route==='/api/customer-import/statement'){const engine=await accounts(session),statement=await engine.statement(url.searchParams.get('customerId'),{from:url.searchParams.get('from')||'',to:url.searchParams.get('to')||''});await owner(session);return reply(200,{csvText:customerStatementCsv(statement),filename:'ShipSimple-account-statement.csv'});}
        const match=route.match(/^\/api\/customer-import\/receipts\/([a-f0-9-]{36})$/i);if(match){await inFlight.get(customerImportId(match[1]))?.catch(()=>{});const saved=await receipt(customerImportTarget(url.searchParams.get('target')),match[1],undefined,session);if(!saved)fail('CUSTOMER_IMPORT_RECEIPT_NOT_FOUND','No saved import matches this request. Preview the file before importing.',404);await owner(session);return reply(200,{receipt:saved});}
      }
      if(method!=='POST')fail('CUSTOMER_IMPORT_ROUTE','This customer import action was not found.',404);
      security.assertMutation(req,session);security.rateLimit(session,'customer-import',{limit:30,windowMs:60000});writable();
      if(route==='/api/customer-import/preview'){
        if(Object.keys(payload).some(key=>!['target','csvBase64'].includes(key)))fail('CUSTOMER_IMPORT_FIELDS','Upload only a contact CSV for the selected target. Financial records cannot be imported.');
        const target=customerImportTarget(payload.target),snapshot=target==='accounts'?(await accounts(session)).read():store.read(),rows=target==='accounts'?snapshot.customers:snapshot.counterData?.contacts||[],result=previewCustomerImport(payload,rows,{priorReceipts:target==='accounts'?snapshot.imports:snapshot.customerImportReceipts});await owner(session);prune();const id=randomUUID(),expiresAt=now()+ttl;previews.set(id,{id,session:session.privateOutputSessionIdentity??session,target,expiresAt,plan:result});return reply(200,{previewId:id,expiresAt,...result});
      }
      if(route==='/api/customer-import/commit'){
        if(Object.keys(payload).some(key=>!['target','requestId','previewId','contentFingerprint','planFingerprint','baseFingerprint','selectionFingerprint','reviewedRows','confirmed'].includes(key)))fail('CUSTOMER_IMPORT_FIELDS','Only the reviewed contact rows can be saved.');
        const target=customerImportTarget(payload.target);customerImportId(payload.requestId);for(const key of ['contentFingerprint','planFingerprint','baseFingerprint','selectionFingerprint'])if(typeof payload[key]!=='string'||!/^[a-f0-9]{64}$/.test(payload[key]))fail('CUSTOMER_IMPORT_CHANGED','The preview reference is incomplete. Preview again.',409);
        if(payload.confirmed!==true||!Array.isArray(payload.reviewedRows)||!payload.reviewedRows.length||payload.reviewedRows.length>500||new Set(payload.reviewedRows).size!==payload.reviewedRows.length||payload.reviewedRows.some(line=>!Number.isSafeInteger(line)||line<2)||payload.selectionFingerprint!==importDigest({planFingerprint:payload.planFingerprint,reviewedRows:[...payload.reviewedRows].sort((a,b)=>a-b)}))fail('CUSTOMER_IMPORT_REVIEW_REQUIRED','Review each selected row and its permission before saving.');
        const prior=await receipt(target,payload.requestId,payload,session);if(prior){await owner(session);return reply(200,{receipt:prior,recovered:true});}
        const draft=previews.get(customerImportId(payload.previewId));if(!draft||draft.session!==(session.privateOutputSessionIdentity??session)||draft.target!==target||draft.expiresAt<=now())fail('CUSTOMER_IMPORT_EXPIRED','This preview expired or the app restarted. Preview the file again before saving.',409);
        const authorizeCommit=async session=>{if(draft.expiresAt<=now())fail('CUSTOMER_IMPORT_EXPIRED','This preview expired while waiting. Preview the file again before saving.',409);return commitOwner(session);};
        const work=applyCustomerImport({storage:target==='accounts'?await accounts(session):store,plan:draft.plan,payload,session,authorizeOwner:authorizeCommit,now});inFlight.set(payload.requestId,work);try{const result=await work;await owner(session);return reply(200,{receipt:result,recovered:false});}finally{if(inFlight.get(payload.requestId)===work)inFlight.delete(payload.requestId);}
      }
      fail('CUSTOMER_IMPORT_ROUTE','This customer import action was not found.',404);
    }catch(error){if(error instanceof CustomerImportError)return send(res,error.status||400,{error:error.message,code:error.code});throw error;}
  }};
}
