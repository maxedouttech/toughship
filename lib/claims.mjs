import {createHash,randomUUID} from 'node:crypto';
import path from 'node:path';
import {resolveStorageTarget} from './storage-target.mjs';
import {mkdir,readFile,open,unlink,lstat} from './storage-fs.mjs';
import {renameContinuityRecord as rename} from './continuity-context.mjs';
import {createWindowsCipher,restrictWindowsDirectory} from './store.mjs';

export const CLAIMS_FORMAT='shipsimple-claims-v1';
export const MAX_CLAIMS_BYTES=16*1024*1024;
export const MAX_CLAIMS=10000;
export const CLAIM_CARRIERS=Object.freeze(['ups','fedex','usps','dhl']);
export const CLAIM_REASONS=Object.freeze(['damaged','lost','missing_contents','late_guarantee']);
export const CLAIM_STATUSES=Object.freeze(['draft','filed','inspection_requested','approved','paid_to_store','reimbursed_customer','denied','closed']);
export const OPEN_CLAIM_STATUSES=new Set(['draft','filed','inspection_requested','approved','paid_to_store']);

export const CARRIER_DEADLINE_DAYS=Object.freeze({
  ups:{damaged:60,lost:60,missing_contents:60,late_guarantee:15},
  fedex:{damaged:60,lost:270,missing_contents:60,late_guarantee:15},
  usps:{damaged:60,lost:60,missing_contents:60,late_guarantee:30},
  dhl:{damaged:30,lost:30,missing_contents:30,late_guarantee:14},
});

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const ISO_DATE=/^\d{4}-\d{2}-\d{2}$/;
const DAY=86400000;
const copy=v=>structuredClone(v);

export class ClaimsError extends Error{
  constructor(code,message,status=400){super(message);this.name='ClaimsError';this.code=code;this.status=status;}
}
const fail=(code,message,status=400)=>{throw new ClaimsError(code,message,status);};

function csvCell(v){
  const s=String(v??'').replace(/\r?\n/g,' ');
  const safe=/^[=+\-@\t\r]/.test(s)?"'"+s:s;
  return /[",]/.test(safe)?'"'+safe.replace(/"/g,'""')+'"':safe;
}

function cleanText(value,label,max,required=false){
  if(value===undefined||value===null)value='';
  if(typeof value!=='string'||/[\u0000-\u001f\u007f-\u009f<>]/u.test(value))fail('CLAIMS_INVALID_INPUT',`Enter ${label} using plain text.`);
  const trimmed=value.trim().normalize('NFC');
  if(required&&!trimmed)fail('CLAIMS_INVALID_INPUT',`Enter ${label}.`);
  if(trimmed.length>max)fail('CLAIMS_INVALID_INPUT',`${label} must be ${max} characters or fewer.`);
  return trimmed;
}

function cleanDate(value,label,fallback=''){
  if(value===undefined||value===null||value==='')return fallback;
  if(typeof value!=='string'||!ISO_DATE.test(value.trim()))fail('CLAIMS_INVALID_DATE',`Enter ${label} as YYYY-MM-DD.`);
  const d=value.trim();
  const ms=Date.parse(d+'T00:00:00Z');
  if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==d)fail('CLAIMS_INVALID_DATE',`Enter a valid date for ${label}.`);
  return d;
}

function cleanCents(value,label,fallback=0){
  if(value===undefined||value===null||value==='')return fallback;
  if(!Number.isSafeInteger(value)||value<0||value>50000000)fail('CLAIMS_INVALID_AMOUNT',`Enter a valid ${label} in whole cents.`);
  return value;
}

export function calculateClaimDeadline(carrier,reason,shipDateIso){
  const c=CLAIM_CARRIERS.includes(carrier)?carrier:'ups';
  const r=CLAIM_REASONS.includes(reason)?reason:'damaged';
  const days=CARRIER_DEADLINE_DAYS[c]?.[r]??60;
  const baseMs=ISO_DATE.test(shipDateIso||'')?Date.parse(shipDateIso+'T12:00:00Z'):Date.now();
  if(!Number.isFinite(baseMs))return {deadlineDate:'',policyDays:days};
  const deadlineDate=new Date(baseMs+days*DAY).toISOString().slice(0,10);
  return {deadlineDate,policyDays:days};
}

async function noLinks(target){
  try{const info=await lstat(target);if(info.isSymbolicLink())fail('CLAIMS_STORAGE_UNAVAILABLE','The protected claims path is invalid.',500);}
  catch(error){if(error.code!=='ENOENT')throw error;}
}

async function writeAtomic(filePath,text){
  const tmp=`${filePath}.${randomUUID()}.tmp`;
  const handle=await open(tmp,'wx',0o600);
  try{await handle.writeFile(text,'utf8');await handle.sync();}
  finally{await handle.close();}
  try{await rename(tmp,filePath);}catch(error){await unlink(tmp).catch(()=>{});throw error;}
}

export async function createClaimsStore(options={}){
  let {directory,memory}=resolveStorageTarget(options,{name:'Carrier claims storage'});
  const {cipher:providedCipher,restrictPermissions=true,now=Date.now}=options;
  const cipher=memory?null:(providedCipher||createWindowsCipher({maxBytes:MAX_CLAIMS_BYTES}));
  const file=directory?path.join(path.resolve(directory),'state.protected.json'):null;
  let state={format:CLAIMS_FORMAT,nextSequence:1,claims:[]};
  let queue=Promise.resolve();

  if(!memory&&file){
    await mkdir(path.dirname(file),{recursive:true,mode:0o700});
    await noLinks(path.dirname(file));
    if(restrictPermissions)await restrictWindowsDirectory(path.dirname(file));
    await noLinks(file);
    try{
      const raw=await readFile(file,'utf8');
      const env=JSON.parse(raw);
      if(env?.format!==CLAIMS_FORMAT||env.cipher!==cipher.id||typeof env.ciphertext!=='string')throw Error('Invalid claims envelope');
      const parsed=JSON.parse(await cipher.decrypt(env.ciphertext));
      if(parsed?.format===CLAIMS_FORMAT&&Array.isArray(parsed.claims)){
        state={
          format:CLAIMS_FORMAT,
          nextSequence:Number.isSafeInteger(parsed.nextSequence)&&parsed.nextSequence>=1?parsed.nextSequence:parsed.claims.length+1,
          claims:parsed.claims,
        };
      }
    }catch(error){
      if(error.code!=='ENOENT')throw error;
    }
  }

  async function persist(next){
    if(!memory&&file){
      await noLinks(path.dirname(file));
      await noLinks(file);
      const envelope=JSON.stringify({format:CLAIMS_FORMAT,cipher:cipher.id,ciphertext:await cipher.encrypt(JSON.stringify(next))});
      await writeAtomic(file,envelope);
    }
    state=next;
  }

  function serialize(fn){
    const run=queue.then(fn);
    queue=run.catch(()=>{});
    return run;
  }

  function enrichClaim(claim){
    const todayMs=Date.parse(new Date(now()).toISOString().slice(0,10)+'T12:00:00Z');
    const deadlineMs=claim.deadlineDate?Date.parse(claim.deadlineDate+'T12:00:00Z'):NaN;
    const daysUntilDeadline=Number.isFinite(deadlineMs)?Math.round((deadlineMs-todayMs)/DAY):null;
    const isOpen=OPEN_CLAIM_STATUSES.has(claim.status);
    const deadlineUrgent=Boolean(isOpen&&daysUntilDeadline!==null&&daysUntilDeadline<=7&&claim.status==='draft');
    return {...claim,isOpen,daysUntilDeadline,deadlineUrgent};
  }

  function summarize(claims){
    let openCount=0,urgentDeadlineCount=0,totalClaimedCents=0,totalPayoutReceivedCents=0,totalCustomerReimbursedCents=0,pendingPayoutCents=0;
    for(const raw of claims){
      const c=enrichClaim(raw);
      totalClaimedCents+=c.claimAmountCents||0;
      totalPayoutReceivedCents+=c.payoutReceivedCents||0;
      totalCustomerReimbursedCents+=c.customerReimbursedCents||0;
      if(c.isOpen){
        openCount++;
        if(c.deadlineUrgent)urgentDeadlineCount++;
        pendingPayoutCents+=Math.max(0,(c.claimAmountCents||0)-(c.payoutReceivedCents||0));
      }
    }
    return {total:claims.length,openCount,urgentDeadlineCount,totalClaimedCents,totalPayoutReceivedCents,totalCustomerReimbursedCents,pendingPayoutCents};
  }

  return {
    read:()=>copy(state),
    list({status='',carrier='',query='',offset=0,limit=100}={}){
      if(status&&status!=='open'&&!CLAIM_STATUSES.includes(status))fail('CLAIMS_INVALID_FILTER','Choose a valid claim status.');
      if(carrier&&!CLAIM_CARRIERS.includes(carrier))fail('CLAIMS_INVALID_FILTER','Choose a valid carrier.');
      const q=String(query||'').trim().toLowerCase();
      const enriched=state.claims.map(enrichClaim);
      const filtered=enriched.filter(c=>{
        if(status==='open'&&!c.isOpen)return false;
        if(status&&status!=='open'&&c.status!==status)return false;
        if(carrier&&c.carrier!==carrier)return false;
        if(!q)return true;
        return [c.claimCode,c.trackingNumber,c.customerName,c.carrierClaimNumber,c.carrier,c.reason,c.description].join(' ').toLowerCase().includes(q);
      }).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
      const safeOffset=Math.max(0,Number.isInteger(offset)?offset:0);
      const safeLimit=Math.min(200,Math.max(1,Number.isInteger(limit)?limit:100));
      return {
        summary:summarize(state.claims),
        claims:filtered.slice(safeOffset,safeOffset+safeLimit),
        total:filtered.length,
        offset:safeOffset,
        limit:safeLimit,
      };
    },
    createClaim(payload={},{actor,stationId='',stationName=''}={}){
      return serialize(async()=>{
        if(!payload||typeof payload!=='object'||Array.isArray(payload))fail('CLAIMS_INVALID_INPUT','Enter the carrier claim details.');
        const requestId=payload.requestId===undefined?randomUUID():(typeof payload.requestId==='string'&&UUID.test(payload.requestId)?payload.requestId.toLowerCase():fail('CLAIMS_INVALID_INPUT','Invalid request ID.'));
        const existing=state.claims.find(c=>c.requestId===requestId);
        if(existing)return enrichClaim(copy(existing));
        if(state.claims.length>=MAX_CLAIMS)fail('CLAIMS_LIMIT_REACHED','Claim archive capacity reached.',409);

        const carrier=CLAIM_CARRIERS.includes(payload.carrier)?payload.carrier:fail('CLAIMS_INVALID_CARRIER','Choose UPS, FedEx, USPS, or DHL.');
        const reason=CLAIM_REASONS.includes(payload.reason)?payload.reason:fail('CLAIMS_INVALID_REASON','Choose damaged, lost, missing contents, or late guarantee.');
        const trackingNumber=cleanText(payload.trackingNumber,'tracking number',80,true);
        const customerName=cleanText(payload.customerName,'customer name',120,true);
        const customerContact=cleanText(payload.customerContact,'customer phone or email',120,false);
        const carrierClaimNumber=cleanText(payload.carrierClaimNumber,'carrier claim number',80,false);
        const shipmentId=payload.shipmentId&&UUID.test(String(payload.shipmentId))?String(payload.shipmentId).toLowerCase():null;
        const todayIso=new Date(now()).toISOString().slice(0,10);
        const shipDate=cleanDate(payload.shipDate,'ship date',todayIso);
        const claimAmountCents=cleanCents(payload.claimAmountCents,'claim amount',0);
        const description=cleanText(payload.description,'damage or loss notes',500,false);
        const initialStatus=carrierClaimNumber?'filed':(CLAIM_STATUSES.includes(payload.status)?payload.status:'draft');
        const {deadlineDate,policyDays}=calculateClaimDeadline(carrier,reason,shipDate);

        const ts=now();
        const seq=state.nextSequence;
        const claimCode=`CLM-${todayIso.replace(/-/g,'')}-${String(seq).padStart(3,'0')}`;
        const staffName=actor?.name||'Counter staff';
        const claim={
          id:randomUUID(),
          requestId,
          claimCode,
          carrier,
          reason,
          status:initialStatus,
          trackingNumber,
          shipmentId,
          customerName,
          customerContact,
          carrierClaimNumber,
          shipDate,
          deadlineDate,
          policyDays,
          claimAmountCents,
          payoutReceivedCents:0,
          customerReimbursedCents:0,
          description,
          stationId,
          stationName,
          createdBy:staffName,
          createdAt:ts,
          updatedAt:ts,
          history:[{at:ts,by:staffName,action:'created',note:`Claim ${claimCode} opened (${reason.replace(/_/g,' ')}) for ${carrier.toUpperCase()} tracking ${trackingNumber}.`}],
        };
        const next={...state,nextSequence:seq+1,claims:[...state.claims,claim]};
        await persist(next);
        return enrichClaim(copy(claim));
      });
    },
    updateClaim(id,payload={},{actor}={}){
      return serialize(async()=>{
        if(!UUID.test(String(id||'')))fail('CLAIMS_NOT_FOUND','Claim was not found.',404);
        const index=state.claims.findIndex(c=>c.id===id.toLowerCase());
        if(index<0)fail('CLAIMS_NOT_FOUND','Claim was not found.',404);
        const current=copy(state.claims[index]);
        const changes=[];
        if(payload.status!==undefined){
          if(!CLAIM_STATUSES.includes(payload.status))fail('CLAIMS_INVALID_STATUS','Choose a supported claim status.');
          if(payload.status!==current.status){
            changes.push(`Status → ${payload.status.replace(/_/g,' ')}`);
            current.status=payload.status;
          }
        }
        if(payload.carrierClaimNumber!==undefined){
          const num=cleanText(payload.carrierClaimNumber,'carrier claim number',80,false);
          if(num!==current.carrierClaimNumber){
            changes.push(num?`Carrier claim # ${num}`:'Cleared carrier claim #');
            current.carrierClaimNumber=num;
          }
        }
        if(payload.claimAmountCents!==undefined){
          const amt=cleanCents(payload.claimAmountCents,'claim amount',current.claimAmountCents);
          if(amt!==current.claimAmountCents){
            changes.push(`Claimed amount $${(amt/100).toFixed(2)}`);
            current.claimAmountCents=amt;
          }
        }
        if(payload.payoutReceivedCents!==undefined){
          const amt=cleanCents(payload.payoutReceivedCents,'carrier payout received',current.payoutReceivedCents);
          if(amt!==current.payoutReceivedCents){
            changes.push(`Carrier payout $${(amt/100).toFixed(2)}`);
            current.payoutReceivedCents=amt;
          }
        }
        if(payload.customerReimbursedCents!==undefined){
          const amt=cleanCents(payload.customerReimbursedCents,'customer reimbursement',current.customerReimbursedCents);
          if(amt!==current.customerReimbursedCents){
            changes.push(`Customer reimbursed $${(amt/100).toFixed(2)}`);
            current.customerReimbursedCents=amt;
          }
        }
        if(payload.description!==undefined){
          current.description=cleanText(payload.description,'damage or loss notes',500,false);
        }
        const noteText=cleanText(payload.note,'update note',400,false);
        const ts=now();
        const staffName=actor?.name||'Counter staff';
        if(changes.length||noteText){
          current.history=[...(current.history||[]),{at:ts,by:staffName,action:'updated',note:[changes.join(' · '),noteText].filter(Boolean).join(' — ')}].slice(-50);
        }
        current.updatedAt=ts;
        const claims=[...state.claims];
        claims[index]=current;
        await persist({...state,claims});
        return enrichClaim(copy(current));
      });
    },
    exportCsv(){
      const header=['Claim Code','Status','Carrier','Reason','Tracking Number','Carrier Claim #','Customer','Contact','Ship Date','Filing Deadline','Claimed USD','Carrier Payout USD','Customer Reimbursed USD','Notes','Updated At'];
      const lines=[header.map(csvCell).join(',')];
      for(const c of state.claims){
        lines.push([
          c.claimCode,
          c.status,
          (c.carrier||'').toUpperCase(),
          c.reason,
          c.trackingNumber,
          c.carrierClaimNumber||'',
          c.customerName,
          c.customerContact||'',
          c.shipDate||'',
          c.deadlineDate||'',
          ((c.claimAmountCents||0)/100).toFixed(2),
          ((c.payoutReceivedCents||0)/100).toFixed(2),
          ((c.customerReimbursedCents||0)/100).toFixed(2),
          c.description||'',
          c.updatedAt?new Date(c.updatedAt).toISOString():'',
        ].map(csvCell).join(','));
      }
      return {
        filename:`shipsimple-carrier-claims-${new Date(now()).toISOString().slice(0,10)}.csv`,
        csv:lines.join('\r\n')+'\r\n',
        rowCount:state.claims.length,
      };
    },
  };
}
