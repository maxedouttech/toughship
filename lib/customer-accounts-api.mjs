import path from 'node:path';
import {createCustomerAccounts,CustomerAccountsError} from './customer-accounts.mjs';
import {createCustomerAccountsStore} from './customer-accounts-store.mjs';
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};

export function createCustomerAccountsApi({store,security,customerAccountsStore,memory=false,cipher,restrictPermissions=true,now=Date.now,getTaxRules,getCatalog,lookupSourcePayment,validatePaidSource,reserveInvoiceStock,lookupInvoiceStock,releaseInvoiceStock}={}){
  let pending;
  const getStore=()=>pending??=(async()=>createCustomerAccounts(customerAccountsStore||await createCustomerAccountsStore({directory:store.directory?path.join(store.directory,'customer-accounts'):undefined,memory,cipher,restrictPermissions}),{now,timeZone:()=>store.read().settings.origin?.timeZone||'America/Los_Angeles',business:()=>store.read().settings,getTaxRules,getCatalog,lookupSourcePayment,validatePaidSource,reserveInvoiceStock,lookupInvoiceStock,releaseInvoiceStock}))();
  return {getStore,publicState:async()=>(await getStore()).publicState(),getChargeForSale:async payload=>(await getStore()).getChargeForSale(payload),async handle(req,res,url,session,payload={}){
    if(!url.pathname.startsWith('/api/customer-accounts'))return false;
    const route=url.pathname,method=req.method,service=await getStore(),manager=session?.managerUnlocked===true;
    if(method==='GET'){
      if(route==='/api/customer-accounts/contact-lookup'){
        const keys=[...url.searchParams.keys()];if(keys.length!==1||!['query','id'].includes(keys[0]))throw new CustomerAccountsError('ACCOUNT_LOOKUP_INVALID','Search by one name or phone, or choose one saved sender.',400);
        security.rateLimit(session,'sender-lookup',{limit:120,windowMs:60000});
        const customers=service.lookupCustomers(Object.fromEntries(url.searchParams));
        if(typeof session?.counterPermissionCheckNow==='function'){const who=session.counterPermissionCheckNow('counter');if(who&&typeof who.then==='function'){who.catch?.(()=>{});throw new CustomerAccountsError('STAFF_SIGN_IN_REQUIRED','Sign in again before using saved contacts.',401);}if(!(who?.kind==='disabled'||who?.authenticated===true&&['owner','staff'].includes(who.kind)))throw new CustomerAccountsError('STAFF_SIGN_IN_REQUIRED','Sign in again before using saved contacts.',401);}else security.requireManager(session);
        return send(res,200,{customers});
      }
      if(route==='/api/customer-accounts')return send(res,200,{...service.dashboard({query:url.searchParams.get('query')||''}),manager});
      if(route==='/api/customer-accounts/options')return send(res,200,await service.options());
      const customer=route.match(/^\/api\/customer-accounts\/customers\/([a-f0-9-]{36})(?:\/(statement))?$/i);
      if(customer)return send(res,200,customer[2]?await service.statement(customer[1],{from:url.searchParams.get('from')||'',to:url.searchParams.get('to')||''}):await service.customerDetail(customer[1]));
      const invoice=route.match(/^\/api\/customer-accounts\/invoices\/([a-f0-9-]{36})$/i);if(invoice)return send(res,200,await service.invoiceDetail(invoice[1]));
      const job=route.match(/^\/api\/customer-accounts\/services\/([a-f0-9-]{36})$/i);if(job)return send(res,200,await service.serviceDetail(job[1]));
    }
    if(method!=='POST')throw new CustomerAccountsError('ACCOUNT_ROUTE_NOT_FOUND','This customer-account action was not found.',404);
    security.assertMutation(req,session);security.rateLimit(session,'customer-accounts-action',{limit:120,windowMs:60000});
    if(store.read().restoreReviewRequired&&!/^\/api\/customer-accounts\/charges\/[a-f0-9-]{36}\/confirm-payment$/i.test(route))throw new CustomerAccountsError('RESTORE_REVIEW_REQUIRED','A manager must review the restored customer balances and register receipts before changing account records.',409);
    if(route==='/api/customer-accounts/customers'){const customer=await service.saveCustomer(payload,session);if(typeof session.counterPermissionCheckNow==='function'){const proof=session.counterPermissionCheckNow('counter');if(proof&&typeof proof.then==='function'){proof.catch?.(()=>{});throw new CustomerAccountsError('STAFF_SIGN_IN_REQUIRED','Sign in again to view saved customer details.',401);}if(!(proof?.kind==='disabled'||proof?.authenticated===true&&['owner','staff'].includes(proof.kind)))throw new CustomerAccountsError('STAFF_SIGN_IN_REQUIRED','Sign in again to view saved customer details.',401);}else security.requireManager(session);return send(res,200,{customer});}
    if(route==='/api/customer-accounts/prices'){security.requireManager(session);return send(res,200,{settings:await service.saveServicePrices(payload)});}
    if(route==='/api/customer-accounts/invoices/preview')return send(res,200,{preview:await service.previewInvoice(payload)});
    if(route==='/api/customer-accounts/invoices')return send(res,200,{invoice:await service.createInvoice(payload,session)});
    if(route==='/api/customer-accounts/services/preview')return send(res,200,{preview:await service.previewService(payload)});
    if(route==='/api/customer-accounts/services')return send(res,200,{charge:await service.createServiceCharge(payload)});
    const archive=route.match(/^\/api\/customer-accounts\/customers\/([a-f0-9-]{36})\/archive$/i);if(archive){security.requireManager(session);return send(res,200,{customer:await service.archiveCustomer(archive[1],payload)});}
    const invoice=route.match(/^\/api\/customer-accounts\/invoices\/([a-f0-9-]{36})\/(payment|void|resume)$/i);if(invoice){if(invoice[2]==='void'){security.requireManager(session);return send(res,200,{invoice:await service.voidInvoice(invoice[1],payload,session)});}if(invoice[2]==='resume'){const saved=service.read().invoices.find(row=>row.id===invoice[1].toLowerCase());if(saved?.status==='voiding')security.requireManager(session);return send(res,200,{invoice:await service.resumeInvoice(invoice[1],payload,session)});}return send(res,200,{charge:await service.prepareInvoicePayment(invoice[1],payload)});}
    const charge=route.match(/^\/api\/customer-accounts\/charges\/([a-f0-9-]{36})\/(confirm-payment|complete)$/i);if(charge)return send(res,200,{charge:charge[2]==='confirm-payment'?await service.confirmChargePayment(charge[1],payload):await service.completeService(charge[1],payload)});
    throw new CustomerAccountsError('ACCOUNT_ROUTE_NOT_FOUND','This customer-account action was not found.',404);
  }};
}
