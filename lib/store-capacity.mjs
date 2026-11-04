// Mirrors the checked persistence limits. Only counts and byte sizes leave this module.
import {MAX_CUSTOMER_ACCOUNTS_BYTES} from './customer-accounts.mjs';
import {MAX_CUSTOMER_IMPORT_RECEIPTS,MAX_RECIPIENT_IMPORT_STATE_BYTES} from './customer-import-format.mjs';
import {MAX_NOTIFICATIONS_BYTES,MAX_NOTIFICATION_MESSAGES,MAX_NOTIFICATION_CONSENTS} from './notifications-format.mjs';
import {MAX_MAIL_SERVICES_BYTES} from './mail-services.mjs';
import {CONTACT_LIMIT} from './counter-data.mjs';
import {WORK_DRAFT_LIMITS} from './work-drafts-format.mjs';
export const STORE_CAPACITY_DOMAINS=Object.freeze({
  drafts:{title:'Unfinished typing',fields:{drafts:WORK_DRAFT_LIMITS.active,closed:WORK_DRAFT_LIMITS.closed,requests:WORK_DRAFT_LIMITS.requests},bytes:WORK_DRAFT_LIMITS.bytes},
  accounts:{title:'Customers and invoices',fields:{customers:5000,invoices:10000,charges:30000,actions:50000,audit:100000,imports:MAX_CUSTOMER_IMPORT_RECEIPTS},bytes:MAX_CUSTOMER_ACCOUNTS_BYTES},
  recipients:{title:'Saved recipients and imports',fields:{contacts:CONTACT_LIMIT,imports:MAX_CUSTOMER_IMPORT_RECEIPTS},bytes:MAX_RECIPIENT_IMPORT_STATE_BYTES},
  mail:{title:'Mailboxes and held packages',fields:{packages:5000,mailboxes:1000,leases:5000,ratePlans:500,charges:10000,notifications:10000,audit:20000},bytes:MAX_MAIL_SERVICES_BYTES},
  notifications:{title:'Customer emails',fields:{messages:MAX_NOTIFICATION_MESSAGES,consents:MAX_NOTIFICATION_CONSENTS,actions:10000,audit:20000},bytes:MAX_NOTIFICATIONS_BYTES},
  importedLabels:{title:'Imported labels',fields:{records:1000},bytes:48*1024*1024}
});
const count=value=>Number.isSafeInteger(value)&&value>=0?value:null;
const status=(value,limit)=>value===null?'optional':value>=limit*.95?'review':value>=limit*.8?'attention':'ready';
export function normalizeStoreCapacity(input={}){
  const result={version:1,domains:{}};
  for(const [id,definition]of Object.entries(STORE_CAPACITY_DOMAINS)){
    const source=input.domains?.[id],fields={};
    for(const [field,limit]of Object.entries(definition.fields)){const used=count(source?.fields?.[field]?.count);fields[field]={count:used,limit,status:status(used,limit)};}
    const used=count(source?.bytes?.count);result.domains[id]={fields,bytes:{count:used,limit:definition.bytes,status:status(used,definition.bytes)},unavailable:source?.unavailable===true,archiveAvailable:false,originalHistoryDeletion:false};
  }
  return result;
}
export function measureStoreCapacity(states={},{unavailable=[]}={}){
  const input={domains:{}};
  for(const [id,definition]of Object.entries(STORE_CAPACITY_DOMAINS)){
    if(unavailable.includes(id)){input.domains[id]={unavailable:true};continue;}
    const state=states[id];if(state===undefined||state===null)continue;
    const collections=id==='recipients'?{contacts:state.counterData?.contacts,imports:state.customerImportReceipts}:state;
    const fields={};for(const key of Object.keys(definition.fields))fields[key]={count:Array.isArray(collections[key])?collections[key].length:0};
    // Imported labels are saved individually; only their serialized record bytes
    // count against their store's aggregate plaintext limit.
    const bytes=id==='importedLabels'?(state.records||[]).reduce((sum,record)=>sum+Buffer.byteLength(JSON.stringify(record)),0):Buffer.byteLength(JSON.stringify(state));
    input.domains[id]={fields,bytes:{count:bytes}};
  }
  return normalizeStoreCapacity(input);
}
