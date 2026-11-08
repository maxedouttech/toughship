import {resolveStorageTarget} from './storage-target.mjs';
import {assertTestStoragePath} from './test-storage-scope.mjs';
import path from 'node:path';
import {readFile as readBundledFile} from 'node:fs/promises';
import {readFile,mkdir,lstat,open,rename,unlink} from './storage-fs.mjs';
import {randomUUID} from 'node:crypto';
import {calculateShippingPrice} from '../dist/shipping-pricing-core.mjs';
export const POSTAGE_REFERENCE_URL='https://pe.usps.com/text/dmm300/Notice123.htm';
export const POSTAGE_REFRESH_MS=24*60*60*1000;
const MAX_HTML=2*1024*1024,MAX_CACHE=128*1024;
const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v),copy=v=>structuredClone(v);
const text=s=>String(s).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,'').replace(/<[^>]*>/g,' ').replace(/&(?:nbsp|#160);/gi,' ').replace(/&amp;/gi,'&').replace(/&#(?:8212|x2014);/gi,'—').replace(/\s+/g,' ').trim();
const price=s=>{const t=text(s).replace(/^\$/,'');if(!/^\d{1,3}\.\d{2}$/.test(t))throw Error('A published price could not be checked.');const n=Math.round(Number(t)*100);if(n<1||n>100000)throw Error('A published price is outside the checked range.');return n;};
const tables=s=>[...s.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)].map(t=>[...t[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(r=>[...r[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(c=>text(c[1]))).filter(r=>r.length));
function section(html,tag,label){const headings=[...html.matchAll(new RegExp('<'+tag+'\\b[^>]*>([\\s\\S]*?)<\\/'+tag+'>','gi'))],at=headings.findIndex(h=>text(h[1]).replace(/\s*\d+(?:,\d+)*$/,'')===label);if(at<0)throw Error('The USPS page layout changed.');const h=headings[at];return html.slice(h.index+h[0].length,headings[at+1]?.index||html.length);}
function row(id,group,label,priceCents,service,kind='postage',notes=''){return {id,group,label,priceCents,service,kind,notes};}
export function parseUspsReference(html,{checkedAt=Date.now()}={}){
 if(typeof html!=='string'||Buffer.byteLength(html)>MAX_HTML||!Number.isSafeInteger(checkedAt)||checkedAt<0)throw Error('The USPS price page could not be checked.');
 const date=text(html.slice(0,18000)).match(/Notice 123\s*[•·]\s*Effective\s+([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/),stamp=date&&Date.parse(date[1]+' '+date[2]+', '+date[3]+' 12:00:00 GMT');if(!Number.isFinite(stamp))throw Error('The USPS effective date is missing.');const effectiveDate=new Date(stamp).toISOString().slice(0,10),rows=[];
 for(const[label,prefix,weights]of [['Letters (Stamped)','letter',[1,2,3,3.5]],['Letters (Metered)','metered',[1,2,3,3.5]],['Large Envelopes (Flats)','flat',[1,2,3,4,5,6,7,8,9,10,11,12,13]]]){const data=tables(section(html,'h4',label))[0];if(!data||data.length!==weights.length)throw Error('The USPS letter price table changed.');data.forEach((r,i)=>{if(r.length!==2||Number(r[0])!==weights[i])throw Error('The USPS weight table changed.');rows.push(row(prefix+'-'+weights[i],'letters',(prefix==='metered'?'Metered letter':prefix==='flat'?'Large envelope':'Stamped letter')+' · up to '+weights[i]+' oz',price(r[1]),'First-Class Mail','postage',prefix==='flat'?'Flexible, rectangular and evenly thick. Rigid pieces use package prices.':prefix==='metered'?'Only eligible metered postage; not a regular stamp.':'Standard rectangular, machinable letter.'));});}
 const postcard=section(html,'h4','Postcards'),postcardPrice=postcard.match(/(?:\$)(\d+\.\d{2})/);if(!postcardPrice)throw Error('The USPS postcard price is missing.');rows.push(row('postcard','letters','Standard postcard',price(postcardPrice[0]),'First-Class Mail','postage','USPS postcard size and thickness limits apply.'));
 const domestic=tables(section(html,'h2','Flat Rate—Domestic'));if(domestic.length<2||domestic[0].length!==3||domestic[1].length!==7)throw Error('The USPS flat-rate table changed.');
 for(const[index,service]of ['Priority Mail Express','Priority Mail'].entries()){const ids=index===0?['express-envelope','express-legal','express-padded']:['priority-envelope','priority-legal','priority-padded','priority-small','priority-medium','priority-large','priority-military'],labels=index===0?['Express flat-rate envelope','Express legal flat-rate envelope','Express padded flat-rate envelope']:['Priority flat-rate envelope','Priority legal flat-rate envelope','Priority padded flat-rate envelope','Small flat-rate box','Medium flat-rate box','Large flat-rate box','APO/FPO/DPO large flat-rate box'];const expected=index===0?['Flat Rate Envelope','Legal Flat Rate Envelope','Padded Flat Rate Envelope']:['Flat Rate Envelope','Legal Flat Rate Envelope','Padded Flat Rate Envelope','Small Flat Rate Box','Medium Flat Rate Boxes','Large Flat Rate Box','APO/FPO/DPO Flat Rate Box'];domestic[index].forEach((r,i)=>{if(r.length!==3||r[0].replace(/\s+\d+(?:,\d+)*$/,'')!==expected[i])throw Error('The USPS package table changed.');rows.push(row(ids[i],'flat-rate',labels[i],price(r[2]),service,'postage','Use the matching USPS packaging. Eligibility, weight limits and destination restrictions apply.'));});}
 const fee=(heading,index,id,label,notes,expected)=>{const r=tables(section(html,'h4',heading))[0]?.[index];if(!r?.length||JSON.stringify(r.slice(0,-1))!==JSON.stringify(expected))throw Error('The USPS fee table changed.');rows.push(row(id,'extras',label,price(r.at(-1)),'','fee',notes));};
 fee('Certified Mail',0,'certified','Certified Mail','Extra fee added to eligible postage.',['Certified Mail']);fee('Return Receipt',0,'return-paper','Return Receipt · paper','Added to an eligible extra service and postage.',['Requested at time of mailing','(Hard copy PS Form 3811)']);fee('Return Receipt',1,'return-electronic','Return Receipt · electronic','Added to an eligible extra service and postage.',['','Electronic']);fee('Certificate of Mailing',0,'mailing-certificate','Certificate of Mailing · one piece','Proof of mailing; not delivery confirmation.',['Individual article (PS Form 3817)']);
 const first=text(section(html,'h2','First-Class Mail')),surcharge=first.match(/\$(\d+\.\d{2}) nonmachinable surcharge/i);if(!surcharge)throw Error('The USPS surcharge is missing.');rows.push(row('nonmachinable','extras','Nonmachinable letter surcharge',price(surcharge[1]),'','fee','Extra fee when a letter does not meet machinable requirements.'));
 const international=tables(section(html,'h5','Retail Letters'))[0]?.[0];if(!international||international.length!==5||international[0]!=='1'||international.slice(1).some(p=>price(p)!==price(international[1])))throw Error('The international 1 oz letter table changed.');rows.push(row('international-letter','international','International letter · up to 1 oz',price(international[1]),'First-Class Mail International','postage','Eligible destinations only. Other weights and goods need a destination-specific quote.'));
 return validatePostageReference({version:1,sourceUrl:POSTAGE_REFERENCE_URL,currency:'USD',effectiveDate,checkedAt,rows});
}
export function validatePostageReference(v){
 if(!plain(v)||v.version!==1||v.sourceUrl!==POSTAGE_REFERENCE_URL||v.currency!=='USD'||!/^\d{4}-\d{2}-\d{2}$/.test(v.effectiveDate)||!Number.isSafeInteger(v.checkedAt)||v.checkedAt<0||!Array.isArray(v.rows)||v.rows.length!==38)throw Error('The saved postage guide is invalid.');
 const ids=new Set();for(const r of v.rows){if(!plain(r)||!/[a-z]/.test(r.id)||!/^[a-z0-9.-]{1,50}$/.test(r.id)||ids.has(r.id)||!['letters','flat-rate','extras','international'].includes(r.group)||!['fee','postage'].includes(r.kind)||!Number.isSafeInteger(r.priceCents)||r.priceCents<1||r.priceCents>100000||['label','service','notes'].some(k=>typeof r[k]!=='string'||r[k].length>200||/[\u0000-\u001f<>]/u.test(r[k])))throw Error('The saved postage guide is invalid.');ids.add(r.id);}return copy(v);
}
const localDate=(now,timeZone)=>new Intl.DateTimeFormat('en-CA',{timeZone:timeZone||'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
export function postageReferenceView(snapshot,{settings,pricing,now=Date.now(),timeZone}={}){const s=validatePostageReference(snapshot),today=localDate(now,timeZone),future=s.effectiveDate>today;if(future)throw Error('This published price list is not effective yet.');return {...s,referenceOnly:true,stale:now-s.checkedAt>POSTAGE_REFRESH_MS,rows:s.rows.map(r=>{const p=r.kind==='postage'&&settings?.configured?calculateShippingPrice(r.priceCents,'usps',r.service,settings,pricing):null;return {...r,storePriceCents:p?.totalCents??null};})};}
async function noLink(file){try{assertTestStoragePath(file);const info=await lstat(file);assertTestStoragePath(file);if(info.isSymbolicLink())throw Error('A linked reference cache is not used.');}catch(e){if(e.code!=='ENOENT')throw e;}}
export async function createPostageReferenceService(options={}){
 if(!options||typeof options!=='object'||Array.isArray(options))throw TypeError('Use explicit postage cache options.');
 if('memory' in options)resolveStorageTarget(options,{name:'createPostageReferenceService',supportsMemory:false});
 const rawDirectory=options.directory,directory=rawDirectory===undefined||rawDirectory===null?null:resolveStorageTarget({directory:rawDirectory},{name:'createPostageReferenceService',supportsMemory:false}).directory;
 const {fetchImpl=fetch,now=Date.now,autoRefresh=true,bundled}=options;
 const initial=validatePostageReference(bundled||JSON.parse(await readBundledFile(new URL('./usps-retail-reference.json',import.meta.url),'utf8')));let activeTimeZone='America/Los_Angeles',current=initial,future=null,running=null,lastAttempt=null,lastError=null,controller=null,closed=false;const filename=directory&&path.join(directory,'usps-retail-v1.json');
 if(filename)try{await noLink(directory);await noLink(filename);assertTestStoragePath(filename);const bytes=await readFile(filename);assertTestStoragePath(filename);if(bytes.length>MAX_CACHE)throw Error();const cached=JSON.parse(bytes);const active=validatePostageReference(cached.current);if(active.checkedAt<=now()+120000)current=active;if(cached.future)future=validatePostageReference(cached.future);}catch{}
 async function save(current,future){if(!filename)return;assertTestStoragePath(directory);await noLink(directory);assertTestStoragePath(directory);await mkdir(directory,{recursive:true,mode:0o700});await noLink(filename);const temp=path.join(directory,'.postage-'+randomUUID()+'.tmp');let f;try{assertTestStoragePath(temp);f=await open(temp,'wx',0o600);assertTestStoragePath(temp);await f.writeFile(JSON.stringify({current,future}));assertTestStoragePath(temp);await f.sync();await f.close();f=null;await noLink(filename);assertTestStoragePath(temp);assertTestStoragePath(filename);await rename(temp,filename);}finally{await f?.close().catch(()=>{});try{assertTestStoragePath(temp);await unlink(temp);}catch{}}}
 function schedules(today){
  if(!future)return {active:current,scheduled:null};
  if(future.effectiveDate>today)return {active:current,scheduled:future};
  return {active:future.effectiveDate>=current.effectiveDate?future:current,scheduled:null};
 }
 async function refresh({timeZone=activeTimeZone}={}){
  if(filename)assertTestStoragePath(filename);
  if(closed)return;
  if(running)return running;
  if(lastAttempt!==null&&now()-lastAttempt<60000)return;
  lastAttempt=now();
  running=Promise.resolve().then(async()=>{
   if(closed){running=null;return;}
   controller=new AbortController();
   const timer=setTimeout(()=>controller.abort(),8000);
   try{
    const response=await fetchImpl(POSTAGE_REFERENCE_URL,{method:'GET',headers:{accept:'text/html'},redirect:'error',signal:controller.signal});
    if(!response.ok||!/text\/html|application\/xhtml\+xml/i.test(response.headers.get('content-type')||''))throw Error('Unexpected USPS response.');
    const chunks=[];let length=0;
    for await(const chunk of response.body){
     length+=chunk.length;
     if(length>MAX_HTML){controller.abort();throw Error('The USPS response is too large.');}
     chunks.push(chunk);
    }
    const checkedAt=now(),next=parseUspsReference(Buffer.concat(chunks).toString('utf8'),{checkedAt});
    const today=localDate(checkedAt,timeZone);
    const {active,scheduled}=schedules(today);
    if(next.effectiveDate<active.effectiveDate)throw Error('USPS returned an older price list.');
    const isFuture=next.effectiveDate>today;
    const nextCurrent=isFuture?active:next;
    const nextFuture=isFuture?next:scheduled;
    await save(nextCurrent,nextFuture);
    current=nextCurrent;future=nextFuture;lastError=null;
   }catch{
    lastError='USPS could not be checked just now. The saved prices are still shown. Try again in a minute.';
   }finally{
    clearTimeout(timer);controller=null;running=null;
   }
  });
  return running;
 }
 return {
  async view({settings,pricing}={}){
   if(filename)assertTestStoragePath(filename);
   activeTimeZone=settings?.origin?.timeZone||'America/Los_Angeles';
   const viewedAt=now(),{active,scheduled}=schedules(localDate(viewedAt,activeTimeZone));
   const view=postageReferenceView(active,{settings,pricing,now:viewedAt,timeZone:activeTimeZone});
   if(autoRefresh&&view.stale&&(lastAttempt===null||viewedAt-lastAttempt>=15*60000))void refresh();
   return {...view,refreshing:!!running,message:lastError,...(scheduled?{nextEffectiveDate:scheduled.effectiveDate}:{})};
  },
  refresh,
  async close(){closed=true;controller?.abort();await running;}
 };
}
