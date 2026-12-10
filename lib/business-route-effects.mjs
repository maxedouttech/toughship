import {isReadOnlyAddressRequest} from './address-request-policy.mjs';

// These POSTs keep personal search terms out of URLs or create only an
// in-memory review. They do not change the protected store. Keep exact paths:
// a future route, or another HTTP method, must retain normal write fencing.
const PROTECTED_POST_READS=new Set([
 '/api/contents-reviews/search',
 '/api/practice/start','/api/practice/local-authorization','/api/postage-prices/refresh',
 '/api/operations/search','/api/mail-services/search','/api/mail-services/pickups/review','/api/register/approvals/review',
 '/api/operations/pickups/preview','/api/register/inventory/preview',
 '/api/register/inventory/preview/amend','/api/register/inventory/stock/preview',
 '/api/register/inventory/barcode','/api/register/inventory/identifiers/import/preview'
]);
const POLLING_GETS=new Set(['/api/session','/api/store-network/changes','/api/register/catalog','/api/packing/catalog','/api/catalog-visuals','/api/easypost-services']);

export function isReadOnlyBusinessRequest(method,pathname){
 if(method==='GET'&&(/^\/api\/shipments\/[a-f0-9-]{36}\/label-preview\/[1-9]\d?$/.test(pathname)||/^\/api\/providers\/easypost\/test\/preview\/[a-f0-9-]{36}$/.test(pathname)))return true;
 if(method==='GET'&&/^\/api\/register\/sales\/[a-f0-9-]{36}\/refunds$/i.test(pathname))return true;
 if(method==='GET'&&pathname==='/api/store-day-closeout')return true;
 if(method==='GET'&&pathname==='/api/square-terminal/setup'||method==='POST'&&['/api/square-terminal/locations','/api/square-terminal/test','/api/square-terminal/pair'].includes(pathname))return true;
 // Test-mode Stripe creates sample objects on Stripe, but no store records.
 if(method==='GET'&&['/api/stripe-terminal/setup','/api/stripe-terminal/readers'].includes(pathname)||method==='POST'&&['/api/stripe-terminal/locations','/api/stripe-terminal/test'].includes(pathname))return true;
 // EasyPost test objects and keys are temporary. Only the physical print
 // action uses the normal durable register printer queue and write fencing.
 if(method==='GET'&&pathname==='/api/providers/easypost/test/status'||method==='POST'&&['/api/providers/easypost/test/rates','/api/providers/easypost/test/label'].includes(pathname)||method==='DELETE'&&pathname==='/api/providers/easypost/test/run')return true;
 if(method==='GET'&&(pathname==='/api/backups/offsite/status'||/^\/api\/operations\/pickups\/[a-f0-9-]{36}\/tracking$/.test(pathname)))return true;
 if(/^\/api\/mail-services\/leases\/[a-f0-9-]{36}\/square-billing$/.test(pathname)&&method==='GET'||/^\/api\/mail-services\/leases\/[a-f0-9-]{36}\/square-billing-(?:review|check)$/.test(pathname)&&method==='POST')return true;
 return method==='GET'&&(pathname==='/api/register/retail-reports/comparison'||pathname==='/api/shipments/tracking-issues'||/^\/api\/shipments\/[a-f0-9-]{36}\/tracking(?:\/requests\/[a-f0-9-]{36})?$/.test(pathname)||/^\/api\/shipments\/[a-f0-9-]{36}\/cancellation-checks\/[a-f0-9-]{36}$/.test(pathname)||/^\/api\/mail-services\/pickups\/requests\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(pathname)||/^\/api\/contents-reviews(?:\/(?:context|requests\/[a-f0-9-]{36}|[a-f0-9-]{36}(?:\/instructions)?))?$/.test(pathname)||pathname==='/api/practice/launch-context'||pathname==='/api/carrier-programs'||pathname==='/api/carrier-programs/shortcuts'||/^\/api\/carrier-programs\/receipts\/[a-f0-9-]{36}$/.test(pathname)||pathname==='/api/owner-health'||pathname==='/api/owner-health/support'||pathname.startsWith('/api/retail-tag-batches/')||pathname==='/api/staff/state'||/^\/api\/staff\/requests\/[a-f0-9-]{36}$/.test(pathname)||/^\/api\/staff\/clock\/requests\/[a-f0-9-]{36}$/.test(pathname)||pathname.startsWith('/api/stocktakes/')||/^\/api\/counter-workspaces(?:\/requests\/[a-f0-9-]{36})?$/.test(pathname)||/^\/api\/register\/inventory\/mappings(?:\/requests\/[a-f0-9-]{36})?$/.test(pathname)||/^\/api\/work-drafts\/(?:list|capacity|recovery|[a-f0-9-]{36}|requests\/[a-f0-9-]{36})$/.test(pathname)||/^\/api\/register\/inventory\/imports\/receipts\/[a-f0-9-]{36}$/.test(pathname))||isReadOnlyAddressRequest(method,pathname)||method==='POST'&&PROTECTED_POST_READS.has(pathname);
}

export function continuityRequestEffects(method,pathname){
 const readOnly=isReadOnlyBusinessRequest(method,pathname);
 return {recordIntent:!readOnly&&!['GET','HEAD'].includes(method),capture:!readOnly&&!(['GET','HEAD'].includes(method)&&POLLING_GETS.has(pathname))};
}

export function storeNetworkChangeDomains(method,pathname){
 if(method==='POST'&&/^\/api\/claims(?:\/[a-f0-9-]{36}\/update)?$/i.test(pathname))return ['claims'];
 if(!['POST','PUT','PATCH','DELETE'].includes(method)||isReadOnlyBusinessRequest(method,pathname)||/^\/api\/store-network\/(?:pair|firewall)$/.test(pathname)||!/^\/api\/(?:contents-reviews|carrier-programs|retail-tag-batches|stocktakes|work-drafts|owner-security|store-trial|store-network|register|square-terminal|stripe-terminal|staff|mail-services|mail-services-extras|customer-accounts|inventory-purchasing|operations|shipments|website-workflows|packing|carrier-billing|receipt-branding|store-appearance|settings|counter-workspaces)(?:\/|$)/.test(pathname))return [];
 if(/^\/api\/register\/inventory\/mappings\/(?:save|remove)$/.test(pathname))return ['inventory-mappings'];
 if(/^\/api\/counter-workspaces$/.test(pathname))return ['workspace-layouts'];
 const domain=pathname.split('/')[2],website=domain==='website-workflows';
 return [...new Set([domain==='owner-security'?'owner-access':['square-terminal','stripe-terminal'].includes(domain)?'register':website?'shipments':domain==='store-network'?'connection':['receipt-branding','store-appearance','settings'].includes(domain)?'appearance':domain,...(website||domain==='customer-accounts'||domain==='stocktakes'&&pathname.endsWith('/post')?['register']:[])])];
}
