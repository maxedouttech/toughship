import path from 'node:path';
import {createCustomerAccounts,CustomerAccountsError} from './customer-accounts.mjs';
import {createCustomerAccountsStore} from './customer-accounts-store.mjs';
import {createAccountCustomerHistoryApi,isAccountCustomerHistoryRoute} from './account-customer-history-api.mjs';
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};

export function createCustomerAccountsApi({store,security,customerAccountsStore,memory=false,cipher,restrictPermissions=true,now=Date.now,getTaxRules,getCatalog,lookupSourcePayment,validatePaidSource,reserveInvoiceStock,lookupInvoiceStock,releaseInvoiceStock,cardInvoicePending,getFinancialReader}={}){
  let pending;
  const getStore=()=>pending??=(async()=>createCustomerAccounts(customerAccountsStore||await createCustomerAccountsStore({directory:store.directory?path.join(store.directory,'customer-accounts'):undefined,memory,cipher,restrictPermissions}),{now,timeZone:()=>store.read().settings.origin?.timeZone||'America/Los_Angeles',business:()=>store.read().settings,getTaxRules,getCatalog,lookupSourcePayment,validatePaidSource,reserveInvoiceStock,lookupInvoiceStock,releaseInvoiceStock}))();
  const history=createAccountCustomerHistoryApi({store,security,getAccounts:getStore,getFinancialReader,now});
  const overview=(service,session,options)=>service.readInvoiceOverview({
    ...options,openReader:getFinancialReader&&(()=>getFinancialReader({session,permission:'counter'}))
  });
  async function publicState(session){
    const service=await getStore();
    try{return await overview(service,session,{summaryOnly:true});}
    catch(error){
      // The station must still open when the register is locked, is changing
      // or needs receipt review. Never substitute a stale or zero balance.
      if(!error?.code)throw error;
      return {...service.publicState(),balanceCents:null,unpaidInvoiceCount:null,balancesUnavailable:true};
    }
  }
  return {getStore,publicState,getChargeForSale:async payload=>(await getStore()).getChargeForSale(payload),async handle(req,res,url,session,payload={}){
    if(!url.pathname.startsWith('/api/customer-accounts'))return false;
    if(isAccountCustomerHistoryRoute(url))return history.handle(req,res,url,session);
    session.privateOutputAssertNow?.();let ownerOutput=false;const requireOwner=()=>{session.privateOutputAssertNow?.(true);security.requireManager(session);ownerOutput=true;},reply=(status,value)=>{session.privateOutputAssertNow?.(ownerOutput);return send(res,status,value);};const route=url.pathname,method=req.method,service=await getStore(),manager=session?.managerUnlocked===true;session.privateOutputAssertNow?.();
    if(method==='GET'){
      if(route==='/api/customer-accounts/contact-lookup'){
        const keys=[...url.searchParams.keys()];if(keys.length!==1||!['query','id'].includes(keys[0]))throw new CustomerAccountsError('ACCOUNT_LOOKUP_INVALID','Search by one name or phone, or choose one saved sender.',400);
        security.rateLimit(session,'sender-lookup',{limit:120,windowMs:60000});
        const customers=service.lookupCustomers(Object.fromEntries(url.searchParams));
        if(typeof session?.counterPermissionCheckNow==='function'){const who=session.counterPermissionCheckNow('counter');if(who&&typeof who.then==='function'){who.catch?.(()=>{});throw new CustomerAccountsError('STAFF_SIGN_IN_REQUIRED','Sign in again before using saved contacts.',401);}if(!(who?.kind==='disabled'||who?.authenticated===true&&['owner','staff'].includes(who.kind)))throw new CustomerAccountsError('STAFF_SIGN_IN_REQUIRED','Sign in again before using saved contacts.',401);}else requireOwner();
        return reply(200,{customers});
      }
      if(route==='/api/customer-accounts/summary')return reply(200,await overview(service,session,{summaryOnly:true}));
      if(route==='/api/customer-accounts'){
        const view=url.searchParams.get('view'),query=url.searchParams.get('query')||'';
        const data=view===null?await overview(service,session,{query}):service.readWorkspace(view,query);
        return reply(200,{...data,manager});
      }
      if(route==='/api/customer-accounts/options')return reply(200,await service.options());
      const customer=route.match(/^\/api\/customer-accounts\/customers\/([a-f0-9-]{36})(?:\/(statement))?$/i);
      if(customer)return reply(200,customer[2]?await service.statement(customer[1],{from:url.searchParams.get('from')||'',to:url.searchParams.get('to')||''}):await service.customerDetail(customer[1]));
      const invoice=route.match(/^\/api\/customer-accounts\/invoices\/([a-f0-9-]{36})$/i);if(invoice)return reply(200,await service.invoiceDetail(invoice[1]));
      const job=route.match(/^\/api\/customer-accounts\/services\/([a-f0-9-]{36})$/i);if(job)return reply(200,await service.serviceDetail(job[1]));
    }
    if(method!=='POST')throw new CustomerAccountsError('ACCOUNT_ROUTE_NOT_FOUND','This customer-account action was not found.',404);
    security.assertMutation(req,session);security.rateLimit(session,'customer-accounts-action',{limit:120,windowMs:60000});
    if(store.read().restoreReviewRequired&&!/^\/api\/customer-accounts\/charges\/[a-f0-9-]{36}\/confirm-payment$/i.test(route))throw new CustomerAccountsError('RESTORE_REVIEW_REQUIRED','A manager must review the restored customer balances and register receipts before changing account records.',409);
    if(route==='/api/customer-accounts/customers'){const customer=await service.saveCustomer(payload,session);if(typeof session.counterPermissionCheckNow==='function'){const proof=session.counterPermissionCheckNow('counter');if(proof&&typeof proof.then==='function'){proof.catch?.(()=>{});throw new CustomerAccountsError('STAFF_SIGN_IN_REQUIRED','Sign in again to view saved customer details.',401);}if(!(proof?.kind==='disabled'||proof?.authenticated===true&&['owner','staff'].includes(proof.kind)))throw new CustomerAccountsError('STAFF_SIGN_IN_REQUIRED','Sign in again to view saved customer details.',401);}else requireOwner();return reply(200,{customer});}
    if(route==='/api/customer-accounts/prices'){requireOwner();return reply(200,{settings:await service.saveServicePrices(payload)});}
    if(route==='/api/customer-accounts/invoices/preview')return reply(200,{preview:await service.previewInvoice(payload)});
    if(route==='/api/customer-accounts/invoices')return reply(200,{invoice:await service.createInvoice(payload,session)});
    if(route==='/api/customer-accounts/services/preview')return reply(200,{preview:await service.previewService(payload)});
    if(route==='/api/customer-accounts/services')return reply(200,{charge:await service.createServiceCharge(payload)});
    const archive=route.match(/^\/api\/customer-accounts\/customers\/([a-f0-9-]{36})\/archive$/i);
    if(archive){
      const access=session.delegatedTaskAssertNow||(()=>{requireOwner();return {staff:payload.staff};});
      const {staff,delegated}=access();
      if(delegated&&!Number.isSafeInteger(payload.expectedRevision))throw new CustomerAccountsError('ACCOUNT_CHANGED','Reopen the customer record before archiving it.',409);
      const customer=await service.archiveCustomer(archive[1],{...payload,staff:typeof staff==='string'?staff.slice(0,40):staff},{authorizeNow:access});
      access();
      return reply(200,{customer});
    }
    const invoice=route.match(/^\/api\/customer-accounts\/invoices\/([a-f0-9-]{36})\/(payment|void|resume)$/i);if(invoice){if(invoice[2]==='void'){requireOwner();if(await cardInvoicePending?.(invoice[1].toLowerCase()))throw new CustomerAccountsError('REGISTER_SOURCE_PAYMENT_PENDING','Check the original card payment before cancelling this invoice.',409);return reply(200,{invoice:await service.voidInvoice(invoice[1],payload,session)});}if(invoice[2]==='resume'){const saved=service.read().invoices.find(row=>row.id===invoice[1].toLowerCase());if(saved?.status==='voiding')requireOwner();return reply(200,{invoice:await service.resumeInvoice(invoice[1],payload,session)});}return reply(200,{charge:await service.prepareInvoicePayment(invoice[1],payload)});}
    const charge=route.match(/^\/api\/customer-accounts\/charges\/([a-f0-9-]{36})\/(confirm-payment|complete)$/i);if(charge)return reply(200,{charge:charge[2]==='confirm-payment'?await service.confirmChargePayment(charge[1],payload):await service.completeService(charge[1],payload)});
    throw new CustomerAccountsError('ACCOUNT_ROUTE_NOT_FOUND','This customer-account action was not found.',404);
  }};
}
