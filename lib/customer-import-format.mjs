import {createHash} from 'node:crypto';

export const MAX_CUSTOMER_CSV_BYTES=128*1024;
export const MAX_CUSTOMER_CSV_ROWS=500;
export const MAX_CUSTOMER_IMPORT_RECEIPTS=100;
export const MAX_RECIPIENT_IMPORT_STATE_BYTES=768*1024;
export const CUSTOMER_IMPORT_TARGETS=Object.freeze(['accounts','recipients']);
export const CUSTOMER_IMPORT_HEADERS=Object.freeze({
  accounts:Object.freeze(['id','name','company','phone','email','billing_address','consent']),
  recipients:Object.freeze(['id','name','company','phone','email','street_1','street_2','city','state','postal_code','country_code','residential','consent'])
});
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const HASH=/^[a-f0-9]{64}$/;
export class CustomerImportError extends Error{constructor(code,message,status=400){super(message);this.name='CustomerImportError';this.code=code;this.status=status;}}
export const importFail=(code,message,status)=>{throw new CustomerImportError(code,message,status);};
export const importDigest=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
export function customerImportTarget(value){if(!CUSTOMER_IMPORT_TARGETS.includes(value))importFail('CUSTOMER_IMPORT_TARGET','Choose billing customers or shipping recipients.');return value;}
export function customerImportId(value){if(typeof value!=='string'||!UUID.test(value.toLowerCase()))importFail('CUSTOMER_IMPORT_ID','Use a saved UUID ID or leave the ID empty for a new record.');return value.toLowerCase();}
export const customerContactsFingerprint=contacts=>importDigest(contacts);
export function validateCustomerImportReceipts(receipts,target,contacts){
  if(receipts===undefined)return;
  const bad=()=>importFail('CUSTOMER_IMPORT_DATA_INVALID','The saved customer import audit needs owner review. Existing records were kept.',500);
  if(!Array.isArray(receipts)||receipts.length>MAX_CUSTOMER_IMPORT_RECEIPTS)bad();
  const ids=new Set(),contactsById=new Map((contacts||[]).map(row=>[row.id,row]));
  for(const receipt of receipts){
    if(!receipt||Object.keys(receipt).some(key=>!['requestId','target','contentFingerprint','planFingerprint','baseFingerprint','selectionFingerprint','fingerprint','resultFingerprint','at','staff','counts','rows'].includes(key))||receipt.target!==target||!UUID.test(receipt.requestId||'')||ids.has(receipt.requestId)||!Number.isSafeInteger(receipt.at)||receipt.at<0||typeof receipt.staff!=='string'||!receipt.staff.trim()||receipt.staff.length>80||/[\u0000-\u001f<>]/.test(receipt.staff))bad();
    ids.add(receipt.requestId);for(const key of ['contentFingerprint','planFingerprint','baseFingerprint','selectionFingerprint','fingerprint','resultFingerprint'])if(!HASH.test(receipt[key]||''))bad();
    if(receipt.fingerprint!==importDigest({target,contentFingerprint:receipt.contentFingerprint,planFingerprint:receipt.planFingerprint,baseFingerprint:receipt.baseFingerprint,selectionFingerprint:receipt.selectionFingerprint}))bad();
    const keys=['added','updated','stopped','unchanged','skipped'];if(!receipt.counts||Object.keys(receipt.counts).length!==keys.length||keys.some(key=>!Number.isSafeInteger(receipt.counts[key])||receipt.counts[key]<0)||!Array.isArray(receipt.rows)||!receipt.rows.length||receipt.rows.length>MAX_CUSTOMER_CSV_ROWS)bad();
    const actual={added:0,updated:0,stopped:0,unchanged:0,skipped:receipt.counts.skipped},seenLines=new Set(),seenContacts=new Set();
    for(const row of receipt.rows){if(!row||Object.keys(row).some(key=>!['line','id','action','consent','revision'].includes(key))||!Number.isSafeInteger(row.line)||row.line<2||row.line>10000||seenLines.has(row.line)||!UUID.test(row.id||'')||seenContacts.has(row.id)||!['add','update','stop','unchanged'].includes(row.action)||!['yes','stop'].includes(row.consent)||row.action==='stop'&&row.consent!=='stop'||row.action!=='stop'&&row.consent!=='yes')bad();seenLines.add(row.line);seenContacts.add(row.id);const contact=contactsById.get(row.id);if(!contact)bad();if(target==='accounts'&&(!Number.isSafeInteger(row.revision)||row.revision<1||contact.revision<row.revision))bad();actual[{add:'added',update:'updated',stop:'stopped',unchanged:'unchanged'}[row.action]]++;}
    const {resultFingerprint,...saved}=receipt;if(resultFingerprint!==importDigest(saved)||receipt.selectionFingerprint!==importDigest({planFingerprint:receipt.planFingerprint,reviewedRows:receipt.rows.map(row=>row.line).sort((a,b)=>a-b)})||keys.some(key=>actual[key]!==receipt.counts[key]))bad();
  }
}

export function decodeCustomerCsv(base64){
  if(typeof base64!=='string'||!base64.length||base64.length>Math.ceil(MAX_CUSTOMER_CSV_BYTES/3)*4||base64.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(base64))importFail('CUSTOMER_CSV_FILE','Choose a UTF-8 CSV file up to 128 KiB.');
  const bytes=Buffer.from(base64,'base64');if(!bytes.length||bytes.length>MAX_CUSTOMER_CSV_BYTES||bytes.toString('base64')!==base64)importFail('CUSTOMER_CSV_FILE','The CSV file is incomplete or too large.');
  try{return {text:new TextDecoder('utf-8',{fatal:true,ignoreBOM:false}).decode(bytes),contentHash:importDigest(bytes.toString('base64'))};}catch{importFail('CUSTOMER_CSV_ENCODING','Save the file as CSV UTF-8. Its current character encoding is not supported.');}
}

export function parseCustomerCsv(text){
  if(typeof text!=='string'||Buffer.byteLength(text)>MAX_CUSTOMER_CSV_BYTES||/[\u0000\u000b\u000c\u007f]/.test(text))importFail('CUSTOMER_CSV_FILE','Use a bounded UTF-8 CSV without control characters.');
  if(text.charCodeAt(0)===0xfeff)text=text.slice(1);
  const rows=[];let cells=[],cell='',quoted=false,closed=false,line=1,start=1;
  const finish=()=>{if(start>10000)importFail('CUSTOMER_CSV_ROWS','Remove excess empty lines and use no more than 500 customer rows.');cells.push(cell);if(cells.some(value=>value!==''))rows.push({line:start,cells});cells=[];cell='';closed=false;start=line+1;if(rows.length>MAX_CUSTOMER_CSV_ROWS+1)importFail('CUSTOMER_CSV_ROWS','Use no more than 500 customer rows in one import.');};
  for(let i=0;i<text.length;i++){
    const ch=text[i];if(quoted){if(ch==='"'){if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else{cell+=ch;if(ch==='\n')line++;}continue;}
    if(closed&&!['\r','\n',','].includes(ch))importFail('CUSTOMER_CSV_SYNTAX',`Row ${start}: unexpected text after a quoted value.`);
    if(ch==='"'){if(cell)importFail('CUSTOMER_CSV_SYNTAX',`Row ${start}: a quote appears inside an unquoted value.`);quoted=true;continue;}
    if(ch===','){cells.push(cell);cell='';closed=false;continue;}
    if(ch==='\r'||ch==='\n'){if(ch==='\r'&&text[i+1]==='\n')i++;finish();line++;continue;}
    cell+=ch;
  }
  if(quoted)importFail('CUSTOMER_CSV_SYNTAX','The final quoted value was not closed.');if(cell||cells.length)finish();return rows;
}
export const customerCsvSafe=value=>/^(?:'|\s*[=+@-])/.test(String(value))?"'"+value:String(value);
export const customerCsvDecode=value=>/^'(?:'|\s*[=+@-])/.test(value)?value.slice(1):value;
export const customerCsvCell=value=>'"'+customerCsvSafe(value??'').replaceAll('"','""')+'"';
export const customerCsvText=rows=>'\uFEFF'+rows.map(row=>row.map(customerCsvCell).join(',')).join('\r\n')+'\r\n';
