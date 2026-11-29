import {createHash,randomUUID} from 'node:crypto';
import path from 'node:path';
import {resolveStorageTarget} from './storage-target.mjs';
import {mkdir,readFile,open,unlink,lstat} from './storage-fs.mjs';
import {renameContinuityRecord as rename} from './continuity-context.mjs';
import {createWindowsCipher,restrictWindowsDirectory} from './store.mjs';
import {accountingCsv,accountingLocalDate,accountingMoney,accountingUtc} from './accounting-export-format.mjs';

export const NOTARY_LOG_FORMAT='shipsimple-notary-log-v1';
export const MAX_NOTARY_LOG_BYTES=16*1024*1024;
export const MAX_NOTARY_ENTRIES=25000;
export const NOTARY_ACT_TYPES=Object.freeze(['acknowledgment','jurat','oath_affirmation','copy_certification','signature_witnessing']);
export const NOTARY_ID_METHODS=Object.freeze(['government_id','personal_knowledge','credible_witness']);

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const ISO_DATE=/^\d{4}-\d{2}-\d{2}$/;
const copy=value=>structuredClone(value);

export class NotaryLogError extends Error{
  constructor(code,message,status=400){super(message);this.name='NotaryLogError';this.code=code;this.status=status;}
}
const fail=(code,message,status=400)=>{throw new NotaryLogError(code,message,status);};

function cleanText(value,label,max,required=false){
  if(value===undefined||value===null)value='';
  if(typeof value!=='string'||/[\u0000-\u001f\u007f-\u009f<>]/u.test(value))fail('NOTARY_INVALID_INPUT',`Enter ${label} using plain text.`);
  const trimmed=value.trim().normalize('NFC');
  if(required&&!trimmed)fail('NOTARY_INVALID_INPUT',`Enter ${label}.`);
  if(trimmed.length>max)fail('NOTARY_INVALID_INPUT',`${label} must be ${max} characters or fewer.`);
  return trimmed;
}

function cleanDate(value,label){
  if(value===undefined||value===null||value==='')return '';
  if(typeof value!=='string'||!ISO_DATE.test(value.trim()))fail('NOTARY_INVALID_DATE',`Enter ${label} as YYYY-MM-DD.`);
  const date=value.trim();
  const parsed=Date.parse(date+'T00:00:00Z');
  if(!Number.isFinite(parsed)||new Date(parsed).toISOString().slice(0,10)!==date)fail('NOTARY_INVALID_DATE',`Enter a valid calendar date for ${label}.`);
  return date;
}

function entryHash(record){
  const {hash: _ignored,...material}=record;
  return createHash('sha256').update(JSON.stringify(material)).digest('hex');
}

function normalizeEntryInput(payload={}){
  if(!payload||typeof payload!=='object'||Array.isArray(payload))fail('NOTARY_INVALID_INPUT','Enter the notarization details.');
  const allowed=['requestId','actType','documentTitle','documentDate','signerName','signerAddress','idMethod','idType','idLast4','idExpiry','thumbprintTaken','actsCount','feeCents','notaryName','commissionNumber','note'];
  if(Object.keys(payload).some(k=>!allowed.includes(k)))fail('NOTARY_INVALID_INPUT','Unsupported notary log field.');

  const requestId=payload.requestId===undefined?randomUUID():(typeof payload.requestId==='string'&&UUID.test(payload.requestId)?payload.requestId.toLowerCase():fail('NOTARY_INVALID_INPUT','Use a valid request ID.'));
  const actType=NOTARY_ACT_TYPES.includes(payload.actType)?payload.actType:fail('NOTARY_INVALID_ACT','Choose a supported notarial act type.');
  const documentTitle=cleanText(payload.documentTitle,'document title',160,true);
  const documentDate=cleanDate(payload.documentDate,'document date');
  const signerName=cleanText(payload.signerName,'signer name',120,true);
  const signerAddress=cleanText(payload.signerAddress,'signer address',200,false);
  const idMethod=NOTARY_ID_METHODS.includes(payload.idMethod)?payload.idMethod:fail('NOTARY_INVALID_ID','Choose how the signer was identified.');
  const idType=cleanText(payload.idType,'ID type',60,idMethod==='government_id');
  const idLast4Raw=cleanText(payload.idLast4,'last 4 characters of ID',4,false);
  if(idLast4Raw&&!/^[A-Za-z0-9]{1,4}$/.test(idLast4Raw))fail('NOTARY_INVALID_ID','Enter up to 4 letters or digits for ID last 4. Never record full ID numbers.');
  const idExpiry=cleanDate(payload.idExpiry,'ID expiration date');
  const thumbprintTaken=payload.thumbprintTaken===true;
  const actsCount=payload.actsCount===undefined?1:payload.actsCount;
  if(!Number.isSafeInteger(actsCount)||actsCount<1||actsCount>100)fail('NOTARY_INVALID_ACTS','Enter a whole number of notarized acts from 1 to 100.');
  const feeCents=payload.feeCents===undefined?0:payload.feeCents;
  if(!Number.isSafeInteger(feeCents)||feeCents<0||feeCents>10000000)fail('NOTARY_INVALID_FEE','Enter a valid notary fee in whole cents.');
  const notaryName=cleanText(payload.notaryName,'notary name',100,true);
  const commissionNumber=cleanText(payload.commissionNumber,'commission number',40,false);
  const note=cleanText(payload.note,'note',300,false);

  const body={actType,documentTitle,documentDate,signerName,signerAddress,idMethod,idType,idLast4:idLast4Raw.toUpperCase(),idExpiry,thumbprintTaken,actsCount,feeCents,notaryName,commissionNumber,note};
  const requestFingerprint=createHash('sha256').update(JSON.stringify({requestId,...body})).digest('hex');
  return {requestId,requestFingerprint,body};
}

export function verifyNotaryChain(entries=[]){
  let previousHash='';
  for(let i=0;i<entries.length;i++){
    const entry=entries[i];
    if(!entry||entry.entryNumber!==i+1||entry.previousHash!==previousHash)return false;
    if(entry.hash!==entryHash(entry))return false;
    previousHash=entry.hash;
  }
  return true;
}

async function noLinks(target){
  try{const info=await lstat(target);if(info.isSymbolicLink())fail('NOTARY_STORAGE_UNAVAILABLE','The protected notary logbook path is invalid.',500);}
  catch(error){if(error.code!=='ENOENT')throw error;}
}

async function atomicWrite(filename,value){
  const temp=path.join(path.dirname(filename),`.notary-${randomUUID()}.tmp`);
  let file;
  try{
    await noLinks(filename);
    file=await open(temp,'wx',0o600);
    await file.writeFile(value,'utf8');
    await file.sync();
    await file.close();
    file=null;
    await rename(temp,filename);
  }finally{
    await file?.close().catch(()=>{});
    await unlink(temp).catch(()=>{});
  }
}

export async function createNotaryLogStore(options={}){
  const {directory,memory}=resolveStorageTarget(options,{name:'Notary logbook storage',supportsMemory:true});
  const {restrictPermissions=true,now=Date.now}=options;
  let {cipher}=options;
  let state={format:NOTARY_LOG_FORMAT,entries:[]};
  let filePath=null;

  if(!memory){
    const dir=path.resolve(directory);
    filePath=path.join(dir,'state.protected.json');
    cipher??=createWindowsCipher({maxBytes:MAX_NOTARY_LOG_BYTES});
    if(!cipher?.id||typeof cipher.encrypt!=='function'||typeof cipher.decrypt!=='function')throw new Error('Notary logbook storage requires a secure cipher.');
    await noLinks(dir);
    await mkdir(dir,{recursive:true,mode:0o700});
    await noLinks(dir);
    if(restrictPermissions)await restrictWindowsDirectory(dir);
    try{
      await noLinks(filePath);
      const raw=await readFile(filePath,'utf8');
      const envelope=JSON.parse(raw);
      if(envelope.format!==NOTARY_LOG_FORMAT||envelope.cipher!==cipher.id||typeof envelope.ciphertext!=='string')fail('NOTARY_STORAGE_UNAVAILABLE','The protected notary logbook could not be verified.',500);
      const clear=JSON.parse(await cipher.decrypt(envelope.ciphertext));
      if(!clear||clear.format!==NOTARY_LOG_FORMAT||!Array.isArray(clear.entries)||!verifyNotaryChain(clear.entries))fail('NOTARY_STORAGE_UNAVAILABLE','The protected notary logbook integrity check failed.',500);
      state=clear;
    }catch(error){
      if(error.code!=='ENOENT'){
        if(error instanceof NotaryLogError)throw error;
        fail('NOTARY_STORAGE_UNAVAILABLE','The protected notary logbook could not be read.',500);
      }
    }
  }

  let queue=Promise.resolve();

  async function persist(next){
    const serialized=JSON.stringify(next);
    if(Buffer.byteLength(serialized)>MAX_NOTARY_LOG_BYTES)fail('NOTARY_STORAGE_FULL','The notary logbook reached its safe local file size limit. Export and archive older entries.',413);
    if(!memory){
      const ciphertext=await cipher.encrypt(serialized);
      await atomicWrite(filePath,JSON.stringify({format:NOTARY_LOG_FORMAT,cipher:cipher.id,ciphertext}));
    }
    state=next;
  }

  return {
    directory:memory?null:path.resolve(directory),
    memory:Boolean(memory),
    verifyChain:()=>verifyNotaryChain(state.entries),
    snapshot:()=>copy(state),

    async addEntry(payload,context={}){
      const {requestId,requestFingerprint,body}=normalizeEntryInput(payload);
      const op=queue.then(async()=>{
        const existing=state.entries.find(e=>e.requestId===requestId);
        if(existing){
          if(existing.requestFingerprint!==requestFingerprint)fail('NOTARY_REQUEST_CONFLICT','This request ID already belongs to a different notary entry.',409);
          return copy(existing);
        }
        if(state.entries.length>=MAX_NOTARY_ENTRIES)fail('NOTARY_STORAGE_FULL','The notary logbook reached its maximum entry limit. Export and archive older entries.',413);
        const previousHash=state.entries.length?state.entries[state.entries.length-1].hash:'';
        const entryNumber=state.entries.length+1;
        const performedAt=now();
        const actorName=cleanText(context.actor?.name||'','staff name',100,false);
        const stationName=cleanText(context.stationName||'','register name',60,false);
        const entry={
          id:randomUUID(),
          entryNumber,
          performedAt,
          ...body,
          ...(actorName?{recordedBy:actorName}:{}),
          ...(context.stationId?{stationId:String(context.stationId)}:{}),
          ...(stationName?{stationName}:{}),
          requestId,
          requestFingerprint,
          previousHash,
        };
        entry.hash=entryHash(entry);
        const next={format:NOTARY_LOG_FORMAT,entries:[...state.entries,entry]};
        await persist(next);
        return copy(entry);
      });
      queue=op.catch(()=>{});
      return op;
    },

    list({query='',from='',to='',limit=100,offset=0,timeZone='America/Los_Angeles'}={}){
      const q=cleanText(query,'search',100,false).toLowerCase();
      const f=cleanDate(from,'start date');
      const t=cleanDate(to,'end date');
      if(f&&t&&f>t)fail('NOTARY_INVALID_DATE','The start date must be on or before the end date.');
      const lim=Number.isSafeInteger(limit)&&limit>=1&&limit<=500?limit:100;
      const off=Number.isSafeInteger(offset)&&offset>=0?offset:0;
      const filtered=state.entries.filter(entry=>{
        const day=accountingLocalDate(entry.performedAt,timeZone);
        if(f&&day<f)return false;
        if(t&&day>t)return false;
        if(q){
          const hay=[entry.entryNumber,entry.signerName,entry.documentTitle,entry.notaryName,entry.commissionNumber,entry.actType,entry.idType,entry.note].join(' ').toLowerCase();
          if(!hay.includes(q))return false;
        }
        return true;
      });
      const totalActs=filtered.reduce((n,e)=>n+e.actsCount,0);
      const totalFeeCents=filtered.reduce((n,e)=>n+e.feeCents,0);
      const descending=[...filtered].reverse();
      const page=descending.slice(off,off+lim).map(copy);
      return {
        entries:page,
        total:filtered.length,
        offset:off,
        limit:lim,
        hasMore:off+page.length<filtered.length,
        summary:{
          totalEntries:filtered.length,
          totalActs,
          totalFeeCents,
          chainValid:verifyNotaryChain(state.entries),
        },
      };
    },

    exportCsv({from='',to='',timeZone='America/Los_Angeles'}={}){
      const f=cleanDate(from,'start date');
      const t=cleanDate(to,'end date');
      if(f&&t&&f>t)fail('NOTARY_INVALID_DATE','The start date must be on or before the end date.');
      const rows=state.entries.filter(entry=>{
        const day=accountingLocalDate(entry.performedAt,timeZone);
        return (!f||day>=f)&&(!t||day<=t);
      });
      const columns=[
        'entry_number','recorded_local_date','recorded_utc','act_type','document_title','document_date',
        'signer_name','signer_address','id_method','id_type','id_last4','id_expiry','thumbprint_taken',
        'acts_count','fee_usd','notary_name','commission_number','recorded_by','station_name','note','entry_sha256',
      ];
      const data=rows.map(e=>[
        e.entryNumber,
        accountingLocalDate(e.performedAt,timeZone),
        accountingUtc(e.performedAt),
        e.actType,
        e.documentTitle,
        e.documentDate||'',
        e.signerName,
        e.signerAddress||'',
        e.idMethod,
        e.idType||'',
        e.idLast4||'',
        e.idExpiry||'',
        e.thumbprintTaken?'yes':'no',
        e.actsCount,
        accountingMoney(e.feeCents),
        e.notaryName,
        e.commissionNumber||'',
        e.recordedBy||'',
        e.stationName||'',
        e.note||'',
        e.hash,
      ]);
      const bytes=accountingCsv(columns,data);
      const suffix=f||t?`${f||'start'}-to-${t||'latest'}`:'all';
      return {
        filename:`ShipSimple-notary-log-${suffix}.csv`,
        csvText:bytes.toString('utf8'),
        bytes,
        rowCount:rows.length,
        chainValid:verifyNotaryChain(state.entries),
      };
    },
  };
}
