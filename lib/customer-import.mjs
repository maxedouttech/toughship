import {randomUUID} from 'node:crypto';
import {normalizeCustomerProfile} from './customer-accounts.mjs';
import {normalizeRecipientContact,CONTACT_LIMIT} from './counter-data.mjs';
import {CUSTOMER_IMPORT_HEADERS,MAX_CUSTOMER_IMPORT_RECEIPTS,MAX_RECIPIENT_IMPORT_STATE_BYTES,customerImportTarget,customerImportId,customerContactsFingerprint,decodeCustomerCsv,parseCustomerCsv,importFail,importDigest,customerCsvDecode,customerCsvText,validateCustomerImportReceipts} from './customer-import-format.mjs';
export * from './customer-import-format.mjs';
const clone=value=>structuredClone(value),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const folded=value=>String(value||'').normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('en-US');
const phone=value=>{const digits=String(value||'').replace(/\D/g,'');return digits.length===11&&digits[0]==='1'?digits.slice(1):digits;};
const identity=row=>row.email&&row.phone?folded(row.email)+'\n'+phone(row.phone):'';
const details=(row,target)=>target==='accounts'?{name:row.name,company:row.company,phone:row.phone,email:row.email,address:row.address}:{name:row.name,company:row.company,phone:row.phone,email:row.email,address:clone(row.address)};
const knownTarget=target=>target==='accounts'?'billing customers':'shipping recipients';
const bool=value=>{if(!['true','false'].includes(value.toLowerCase()))importFail('CUSTOMER_CSV_BOOLEAN','Residential must be true or false.');return value.toLowerCase()==='true';};
function normalizeRow(raw,target){
  const base={name:raw.name,company:raw.company,phone:raw.phone,email:raw.email};
  const value=target==='accounts'?normalizeCustomerProfile({...base,address:raw.billing_address}):normalizeRecipientContact({...base,address:{streetLines:[raw.street_1,raw.street_2].filter(Boolean),city:raw.city,state:raw.state,postalCode:raw.postal_code,countryCode:raw.country_code,residential:bool(raw.residential)}});if(value.phone&&phone(value.phone).length<7)importFail('CUSTOMER_IMPORT_PHONE','Enter a real phone number with at least seven digits, or leave it blank.');return value;
}
export function customerImportTemplate(target){return customerCsvText([CUSTOMER_IMPORT_HEADERS[customerImportTarget(target)]]);}
export function exportCustomerContacts(target,contacts){
  customerImportTarget(target);const rows=[CUSTOMER_IMPORT_HEADERS[target]];
  for(const row of contacts){const common=[row.id,row.name,row.company||'',row.phone||'',row.email||''];rows.push(target==='accounts'?[...common,row.address||'',row.consent?.granted===true?'yes':row.consent?.granted===false?'stop':'']:[...common,row.address?.streetLines?.[0]||'',row.address?.streetLines?.[1]||'',row.address?.city||'',row.address?.state||'',row.address?.postalCode||'',row.address?.countryCode||'',String(row.address?.residential??''),row.consent?.granted===true?'yes':row.active===false?'stop':'']);}
  return customerCsvText(rows);
}

export function previewCustomerImport({target,csvBase64},contacts,{newId=randomUUID,priorReceipts=[]}={}){
  customerImportTarget(target);if(!Array.isArray(contacts))importFail('CUSTOMER_IMPORT_DATA_INVALID','Saved contacts are unavailable. Keep the original file and ask the owner.',500);
  const result={target,baseFingerprint:customerContactsFingerprint(contacts),contentFingerprint:'',planFingerprint:'',rows:[],alreadyImportedRows:[],errors:[],counts:{added:0,updated:0,stopped:0,unchanged:0},canSave:false};
  let parsed;try{const decoded=decodeCustomerCsv(csvBase64);result.contentFingerprint=importDigest({target,hash:decoded.contentHash});parsed=parseCustomerCsv(decoded.text);}catch(error){result.errors.push({line:1,message:error.message});return result;}
  const expected=CUSTOMER_IMPORT_HEADERS[target],header=parsed.shift()?.cells.map(value=>value.trim());
  if(!header||header.length!==expected.length||new Set(header).size!==header.length||expected.some(name=>!header.includes(name))){result.errors.push({line:1,message:'Use these exact columns once each: '+expected.join(', ')+'. Financial balances, receipts and shipment history are not imported.'});return result;}
  if(!parsed.length){result.errors.push({line:2,message:'Add at least one row to the template before previewing.'});return result;}
  const touched=new Set(),newIdentities=new Map();
  for(const row of parsed){try{
    const saved=priorReceipts.find(receipt=>receipt.target===target&&receipt.contentFingerprint===result.contentFingerprint&&receipt.rows.some(item=>item.line===row.line));if(saved){const previous=saved.rows.find(item=>item.line===row.line);result.alreadyImportedRows.push({line:row.line,id:previous.id,requestId:saved.requestId});continue;}
    if(row.cells.length!==header.length)importFail('CUSTOMER_CSV_COLUMNS',`Expected ${header.length} columns; found ${row.cells.length}.`);
    const raw=Object.fromEntries(header.map((name,index)=>[name,customerCsvDecode(row.cells[index].trim())]));if(!['yes','stop'].includes(raw.consent.toLowerCase()))importFail('CUSTOMER_IMPORT_CONSENT','Consent must be yes or stop. Ask the customer before saving permission.');const consent=raw.consent.toLowerCase(),suppliedId=raw.id?customerImportId(raw.id):null;
    let existing=suppliedId?contacts.find(value=>value.id===suppliedId):null;
    if(suppliedId&&!existing)importFail('CUSTOMER_IMPORT_UNKNOWN_ID','This ID is not in the selected local list. Use its local ID, or clear the ID only when intentionally adding a new contact.');
    if(consent==='stop'){
      if(!existing)importFail('CUSTOMER_IMPORT_STOP_ID','Stopping permission requires an existing explicit local ID. Existing history is retained.');
      if(touched.has(existing.id))importFail('CUSTOMER_IMPORT_DUPLICATE','A contact appears more than once. Keep one row per saved contact.');touched.add(existing.id);result.rows.push({line:row.line,id:existing.id,action:'stop',consent,permissionBefore:existing.active===false?'stop':existing.consent?.granted===true?'yes':'not_recorded',before:details(existing,target),after:details(existing,target),changedFields:['permission']});result.counts.stopped++;continue;
    }
    const normalized=normalizeRow(raw,target),key=identity(normalized),matches=key?contacts.filter(value=>identity(value)===key):[];
    if(!existing&&matches.length>1)importFail('CUSTOMER_IMPORT_AMBIGUOUS','Email and phone match more than one saved person. Use an explicit local ID after reviewing those records.');
    if(existing&&identity(existing)!==key&&matches.some(row=>row.id!==existing.id))importFail('CUSTOMER_IMPORT_MATCH_CONFLICT','The ID and email/phone pair belong to different saved contacts. Review them before importing.');
    if(!existing&&matches.length){if(folded(matches[0].name)!==folded(normalized.name))importFail('CUSTOMER_IMPORT_PERSON_CONFLICT','This email/phone pair has a different saved name. Do not merge household members; use an explicit local ID for an intended update or add the person manually.');existing=matches[0];}
    if(existing&&touched.has(existing.id)||!existing&&key&&newIdentities.has(key))importFail('CUSTOMER_IMPORT_DUPLICATE','This contact or email/phone pair appears more than once in the file.');
    const id=existing?.id||newId();if(existing)touched.add(id);else if(key)newIdentities.set(key,id);
    const before=existing?details(existing,target):null,permissionBefore=existing?.active===false?'stop':existing?.consent?.granted===true?'yes':'not_recorded',permissionChanged=!!existing&&permissionBefore!=='yes',action=!existing?'add':same(before,normalized)&&!permissionChanged?'unchanged':'update',changedFields=before?Object.keys(normalized).filter(key=>!same(before[key],normalized[key])):Object.keys(normalized);if(permissionChanged)changedFields.push('permission');
    result.rows.push({line:row.line,id,action,consent,permissionBefore,before,after:normalized,changedFields});result.counts[{add:'added',update:'updated',unchanged:'unchanged'}[action]]++;
  }catch(error){result.errors.push({line:row.line,message:error.message});}}
  const limit=target==='accounts'?5000:CONTACT_LIMIT;if(contacts.length+result.counts.added>limit)result.errors.push({line:1,message:`The selected local list holds ${limit} saved contacts, including inactive history. This file would exceed that limit.`});
  result.planFingerprint=importDigest({target,contentFingerprint:result.contentFingerprint,baseFingerprint:result.baseFingerprint,rows:result.rows});result.canSave=result.rows.length>0&&!result.errors.length;return result;
}

export function customerImportSelection(plan,reviewedRows){
  if(!Array.isArray(reviewedRows)||!reviewedRows.length||reviewedRows.length>500||new Set(reviewedRows).size!==reviewedRows.length||reviewedRows.some(line=>!Number.isSafeInteger(line)||!plan.rows.some(row=>row.line===line)))importFail('CUSTOMER_IMPORT_REVIEW_REQUIRED','Check each row whose details and permission you reviewed. Unchecked rows will be skipped.');
  const selected=plan.rows.filter(row=>reviewedRows.includes(row.line));return {selected,selectionFingerprint:importDigest({planFingerprint:plan.planFingerprint,reviewedRows:[...reviewedRows].sort((a,b)=>a-b)})};
}
export function customerImportReceiptFingerprint(payload){return importDigest({target:customerImportTarget(payload.target),contentFingerprint:payload.contentFingerprint,planFingerprint:payload.planFingerprint,baseFingerprint:payload.baseFingerprint,selectionFingerprint:payload.selectionFingerprint});}
export function makeCustomerImportReceipt(plan,payload,staff,at){
  const {selected,selectionFingerprint}=customerImportSelection(plan,payload.reviewedRows);if(selectionFingerprint!==payload.selectionFingerprint)importFail('CUSTOMER_IMPORT_CHANGED','The row selection changed. Review it again.',409);
  const counts={added:0,updated:0,stopped:0,unchanged:0,skipped:plan.rows.length-selected.length};for(const row of selected)counts[{add:'added',update:'updated',stop:'stopped',unchanged:'unchanged'}[row.action]]++;
  const receipt={requestId:customerImportId(payload.requestId),target:plan.target,contentFingerprint:plan.contentFingerprint,planFingerprint:plan.planFingerprint,baseFingerprint:plan.baseFingerprint,selectionFingerprint,fingerprint:customerImportReceiptFingerprint({...plan,selectionFingerprint}),at,staff,counts,rows:selected.map(row=>({line:row.line,id:row.id,action:row.action,consent:row.consent}))};return {receipt,selected};
}
export function validateCustomerImportData(data){
  const contacts=data.counterData?.contacts||[];
  if(!Array.isArray(contacts)||contacts.length>CONTACT_LIMIT)importFail('CUSTOMER_IMPORT_DATA_INVALID','Saved shipping recipients need owner review.',500);
  const ids=new Set();for(const contact of contacts){normalizeRecipientContact(contact);if(customerImportId(contact.id)!==contact.id||ids.has(contact.id)||!Number.isSafeInteger(contact.createdAt)||!Number.isSafeInteger(contact.updatedAt)||contact.createdAt<0||contact.updatedAt<contact.createdAt)importFail('CUSTOMER_IMPORT_DATA_INVALID','A saved recipient identity or date is invalid.',500);ids.add(contact.id);if(contact.active!==undefined&&(typeof contact.active!=='boolean'||contact.consent===undefined))importFail('CUSTOMER_IMPORT_DATA_INVALID','A recipient permission is invalid.',500);if(contact.consent!==undefined&&(!contact.consent||typeof contact.consent.granted!=='boolean'||contact.active!==contact.consent.granted||contact.consent.purpose!=='local-recipient-records'||!Number.isSafeInteger(contact.consent.at)||contact.consent.at<0||typeof contact.consent.staff!=='string'||!contact.consent.staff.trim()||contact.consent.staff.length>80||/[\u0000-\u001f<>]/.test(contact.consent.staff)))importFail('CUSTOMER_IMPORT_DATA_INVALID','A recipient consent record is invalid.',500);}
  validateCustomerImportReceipts(data.customerImportReceipts,'recipients',contacts);return data;
}
export function findCustomerImportReceipt(receipts,requestId,payload){
  requestId=customerImportId(requestId);const prior=(receipts||[]).find(row=>row.requestId===requestId);if(prior&&payload&&prior.fingerprint!==customerImportReceiptFingerprint(payload))importFail('CUSTOMER_IMPORT_REQUEST_CHANGED','This request already saved different rows. Open its saved import result instead of importing again.',409);return prior?clone(prior):null;
}
export async function applyCustomerImport({storage,plan,payload,session,authorizeOwner,now=Date.now}){
  const target=customerImportTarget(plan.target);if(payload.confirmed!==true||!plan.canSave||plan.errors.length)importFail('CUSTOMER_IMPORT_REVIEW_REQUIRED','Fix every file error, review the selected rows and confirm before saving.');
  const actor=await authorizeOwner(session),staff=String(actor?.name||'Owner').trim().slice(0,80);if(!staff)importFail('CUSTOMER_IMPORT_OWNER_REQUIRED','Unlock owner access before importing.',403);
  const actorKey=value=>JSON.stringify([value?.kind,value?.staffId,value?.name,value?.role,value?.signedInAt,value?.authGeneration]),originalActor=actorKey(actor);
  const mutate=async state=>{
    if(actorKey(await authorizeOwner(session))!==originalActor)importFail('STAFF_SIGN_IN_CHANGED','The signed-in employee changed. Sign back in and review your import before saving.',409);if(state.restoreReviewRequired||state.maintenanceRestorePending)importFail('RESTORE_REVIEW_REQUIRED','Finish restored-record review before importing.',409);
    const contacts=target==='accounts'?state.customers:state.counterData?.contacts||[],receipts=target==='accounts'?state.imports:state.customerImportReceipts,prior=findCustomerImportReceipt(receipts,payload.requestId,payload);if(prior)return prior;
    if((receipts||[]).length>=MAX_CUSTOMER_IMPORT_RECEIPTS)importFail('CUSTOMER_IMPORT_CAPACITY','The protected import audit is full. Keep the existing records and ask the setup person about safe archival.',409);
    if(target==='accounts'&&state.actions.some(row=>row.requestId===payload.requestId))importFail('CUSTOMER_IMPORT_REQUEST_CHANGED','This request number belongs to a different saved customer action.',409);
    if(customerContactsFingerprint(contacts)!==plan.baseFingerprint||payload.baseFingerprint!==plan.baseFingerprint||payload.planFingerprint!==plan.planFingerprint||payload.contentFingerprint!==plan.contentFingerprint)importFail('CUSTOMER_IMPORT_CHANGED','Contacts or permission changed after the preview. Preview the file again before saving.',409);
    const {receipt,selected}=makeCustomerImportReceipt(plan,payload,staff,now());
    for(const row of selected){const index=contacts.findIndex(value=>value.id===row.id),existing=index<0?null:contacts[index],granted=row.consent==='yes';if((row.action==='add')===!!existing)importFail('CUSTOMER_IMPORT_CHANGED','A matched contact changed. Preview again.',409);
      const normalized=target==='accounts'?normalizeCustomerProfile(row.after):normalizeRecipientContact(row.after),value={...existing,...normalized,id:row.id,active:granted,createdAt:existing?.createdAt??receipt.at,updatedAt:receipt.at,consent:{granted,purpose:target==='accounts'?'local-customer-records':'local-recipient-records',at:receipt.at,staff:staff.slice(0,target==='accounts'?40:80),source:'csv-import',requestId:receipt.requestId}};
      if(target==='accounts'){value.revision=(existing?.revision||0)+1;receipt.rows.find(item=>item.id===row.id).revision=value.revision;}
      if(index<0)contacts.push(value);else contacts[index]=value;
    }
    receipt.resultFingerprint=importDigest(receipt);
    if(target==='accounts'){state.imports??=[];state.imports.push(receipt);state.audit.push({id:randomUUID(),action:'customer_csv_imported',staff:staff.slice(0,40),recordId:null,at:receipt.at,note:`${receipt.rows.length} reviewed contact rows; no financial records imported.`});}
    else {if(!state.counterData)state.counterData={version:1,contacts,presets:[],preferences:{rememberSafeInputs:false,onlineAddressSuggestions:false,lastCountry:'US',lastAddressType:'residential',lastPackaging:'own'}};else state.counterData.contacts=contacts;state.customerImportReceipts??=[];state.customerImportReceipts.push(receipt);validateCustomerImportData(state);if(Buffer.byteLength(JSON.stringify(state))>MAX_RECIPIENT_IMPORT_STATE_BYTES)importFail('CUSTOMER_IMPORT_CAPACITY','The protected local settings are near their safe size limit. Existing records were kept; ask the setup person before importing more.',409);}
    validateCustomerImportReceipts(target==='accounts'?state.imports:state.customerImportReceipts,target,contacts);return receipt;
  };
  let saved;await storage.update(async state=>{saved=await mutate(state);if(target==='accounts')return saved;});return clone(saved);
}

export function customerAccountsReportCsv({customers,invoices,charges}){
  const rows=[['customer_id','customer_name','invoice_number','invoice_status','invoice_total_usd','verified_paid_usd','balance_usd','due_date']],usd=value=>(value/100).toFixed(2);
  for(const invoice of invoices){const paid=charges.filter(row=>row.invoiceId===invoice.id&&row.status==='paid').reduce((sum,row)=>sum+row.sourceTax.totalCents,0),issued=invoice.status==='issued'||invoice.status==='voiding'&&invoice.issuedAt!==undefined,balance=issued?invoice.totalCents-paid:0;rows.push([invoice.customerId,invoice.customer.name,invoice.number,invoice.status,usd(invoice.totalCents),usd(paid),usd(balance),invoice.dueDate||'']);}
  return customerCsvText(rows);
}
export function customerStatementCsv(statement){return customerCsvText([['date','reference','detail','charge_usd','payment_usd','balance_usd'],['','','Opening balance','','',(statement.openingBalanceCents/100).toFixed(2)],...statement.entries.map(row=>[row.date,row.reference,row.description,(row.debitCents/100).toFixed(2),(row.creditCents/100).toFixed(2),(row.balanceCents/100).toFixed(2)])]);}
